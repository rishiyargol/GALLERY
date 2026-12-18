export interface ParsedExifMetadata {
  timestamp?: number;
  camera: string;
  iso: string;
  location: string;
  orientation?: number;
  gpsLat?: number;
  gpsLng?: number;
  exifVerified: boolean;
}

function readAscii(view: DataView, offset: number, length: number): string {
  if (offset < 0 || offset + length > view.byteLength) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function readUint16(view: DataView, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 2 > view.byteLength) return 0;
  return view.getUint16(offset, littleEndian);
}

function readUint32(view: DataView, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 4 > view.byteLength) return 0;
  return view.getUint32(offset, littleEndian);
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | undefined {
  if (offset < 0 || offset + 8 > view.byteLength) return undefined;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return undefined;
  return num / den;
}

function parseExifDateString(str: string): number | undefined {
  // Format: "YYYY:MM:DD HH:MM:SS"
  const m = /^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(str.trim());
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const min = Number(m[5]);
  const sec = Number(m[6]);
  const ts = new Date(year, month, day, hour, min, sec).getTime();
  return Number.isFinite(ts) && ts > 0 ? ts : undefined;
}

interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  valueOffset: number;
  rawInlineOffset: number;
}

function readIfdEntries(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean
): IfdEntry[] {
  const absOffset = tiffStart + ifdOffset;
  if (absOffset < tiffStart || absOffset + 2 > view.byteLength) return [];
  const count = readUint16(view, absOffset, littleEndian);
  const entries: IfdEntry[] = [];
  for (let i = 0; i < count; i++) {
    const entryOffset = absOffset + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = readUint16(view, entryOffset, littleEndian);
    const type = readUint16(view, entryOffset + 2, littleEndian);
    const valueCount = readUint32(view, entryOffset + 4, littleEndian);
    const rawInlineOffset = entryOffset + 8;
    const valueOffset = readUint32(view, rawInlineOffset, littleEndian);
    entries.push({ tag, type, count: valueCount, valueOffset, rawInlineOffset });
  }
  return entries;
}

function readEntryString(view: DataView, tiffStart: number, entry: IfdEntry): string {
  if (entry.type !== 2 || entry.count <= 0) return '';
  const offset = entry.count <= 4 ? entry.rawInlineOffset : tiffStart + entry.valueOffset;
  return readAscii(view, offset, Math.min(entry.count, 128));
}

function readEntryShort(
  view: DataView,
  entry: IfdEntry,
  littleEndian: boolean
): number | undefined {
  if (entry.type !== 3 || entry.count < 1) return undefined;
  return readUint16(view, entry.rawInlineOffset, littleEndian);
}

function readEntryRational(
  view: DataView,
  tiffStart: number,
  entry: IfdEntry,
  littleEndian: boolean
): number | undefined {
  if (entry.type !== 5 || entry.count < 1) return undefined;
  return readRational(view, tiffStart + entry.valueOffset, littleEndian);
}

function readEntryGpsCoord(
  view: DataView,
  tiffStart: number,
  entry: IfdEntry,
  littleEndian: boolean
): number | undefined {
  if (entry.type !== 5 || entry.count < 3) return undefined;
  const base = tiffStart + entry.valueOffset;
  const deg = readRational(view, base, littleEndian);
  const min = readRational(view, base + 8, littleEndian);
  const sec = readRational(view, base + 16, littleEndian);
  if (deg === undefined || min === undefined || sec === undefined) return undefined;
  return deg + min / 60 + sec / 3600;
}

export function parseExifFromBuffer(buffer: ArrayBuffer): ParsedExifMetadata {
  const empty: ParsedExifMetadata = {
    camera: '',
    iso: '',
    location: '',
    exifVerified: false,
  };

  if (buffer.byteLength < 12) return empty;
  const view = new DataView(buffer);

  let tiffStart = -1;

  // Check JPEG SOI (0xFFD8)
  if (view.getUint16(0, false) === 0xffd8) {
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffda || marker === 0xffd9) break;
      if ((marker & 0xff00) !== 0xff00) break;
      const segLen = view.getUint16(offset, false);
      if (segLen < 2 || offset + segLen > view.byteLength) break;
      if (marker === 0xffe1 && segLen >= 8) {
        const header = readAscii(view, offset + 2, 6);
        if (header === 'Exif') {
          tiffStart = offset + 8;
          break;
        }
      }
      offset += segLen;
    }
  } else {
    // Direct TIFF header (DNG, CR2, NEF, ARW, TIFF)
    const byteOrder = view.getUint16(0, false);
    if (byteOrder === 0x4949 || byteOrder === 0x4d4d) {
      tiffStart = 0;
    }
  }

  if (tiffStart < 0 || tiffStart + 8 > view.byteLength) {
    return empty;
  }

  const orderMarker = view.getUint16(tiffStart, false);
  const littleEndian = orderMarker === 0x4949;
  if (!littleEndian && orderMarker !== 0x4d4d) {
    return empty;
  }

  const magic = readUint16(view, tiffStart + 2, littleEndian);
  if (magic !== 42) return empty;

  const ifd0Offset = readUint32(view, tiffStart + 4, littleEndian);
  const ifd0Entries = readIfdEntries(view, tiffStart, ifd0Offset, littleEndian);

  let make = '';
  let model = '';
  let lens = '';
  let dateTimeStr = '';
  let orientation: number | undefined;
  let exifIfdPtr: number | undefined;
  let gpsIfdPtr: number | undefined;

  for (const e of ifd0Entries) {
    if (e.tag === 0x010f) make = readEntryString(view, tiffStart, e);
    else if (e.tag === 0x0110) model = readEntryString(view, tiffStart, e);
    else if (e.tag === 0x0112) orientation = readEntryShort(view, e, littleEndian);
    else if (e.tag === 0x0132) dateTimeStr = readEntryString(view, tiffStart, e);
    else if (e.tag === 0x8769) exifIfdPtr = e.valueOffset;
    else if (e.tag === 0x8825) gpsIfdPtr = e.valueOffset;
  }

  let exposureTime: number | undefined;
  let fNumber: number | undefined;
  let isoSpeed: number | undefined;
  let focalLength: number | undefined;
  let dateOriginalStr = '';

  if (exifIfdPtr !== undefined) {
    const exifEntries = readIfdEntries(view, tiffStart, exifIfdPtr, littleEndian);
    for (const e of exifEntries) {
      if (e.tag === 0x829a) exposureTime = readEntryRational(view, tiffStart, e, littleEndian);
      else if (e.tag === 0x829d) fNumber = readEntryRational(view, tiffStart, e, littleEndian);
      else if (e.tag === 0x8827) isoSpeed = readEntryShort(view, e, littleEndian);
      else if (e.tag === 0x9003) dateOriginalStr = readEntryString(view, tiffStart, e);
      else if (e.tag === 0x920a) focalLength = readEntryRational(view, tiffStart, e, littleEndian);
      else if (e.tag === 0xa434) lens = readEntryString(view, tiffStart, e);
    }
  }

  let gpsLat: number | undefined;
  let gpsLng: number | undefined;
  let gpsLatRef = 'N';
  let gpsLngRef = 'E';

  if (gpsIfdPtr !== undefined) {
    const gpsEntries = readIfdEntries(view, tiffStart, gpsIfdPtr, littleEndian);
    for (const e of gpsEntries) {
      if (e.tag === 0x0001) gpsLatRef = readEntryString(view, tiffStart, e) || 'N';
      else if (e.tag === 0x0002) gpsLat = readEntryGpsCoord(view, tiffStart, e, littleEndian);
      else if (e.tag === 0x0003) gpsLngRef = readEntryString(view, tiffStart, e) || 'E';
      else if (e.tag === 0x0004) gpsLng = readEntryGpsCoord(view, tiffStart, e, littleEndian);
    }
  }

  if (gpsLat !== undefined && gpsLatRef.toUpperCase() === 'S') gpsLat = -gpsLat;
  if (gpsLng !== undefined && gpsLngRef.toUpperCase() === 'W') gpsLng = -gpsLng;

  const cameraParts: string[] = [];
  if (make && model) {
    cameraParts.push(model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`);
  } else if (model || make) {
    cameraParts.push(model || make);
  }
  if (lens) {
    cameraParts.push(lens);
  } else if (focalLength) {
    cameraParts.push(`${Math.round(focalLength)}mm`);
  }

  const isoParts: string[] = [];
  if (isoSpeed) isoParts.push(`ISO ${isoSpeed}`);
  if (fNumber) isoParts.push(`f/${Number(fNumber.toFixed(1))}`);
  if (exposureTime) {
    isoParts.push(
      exposureTime < 1 ? `1/${Math.round(1 / exposureTime)}s` : `${Number(exposureTime.toFixed(1))}s`
    );
  }

  const location =
    gpsLat !== undefined && gpsLng !== undefined
      ? `${Math.abs(gpsLat).toFixed(4)}° ${gpsLat >= 0 ? 'N' : 'S'}, ${Math.abs(gpsLng).toFixed(4)}° ${gpsLng >= 0 ? 'E' : 'W'}`
      : '';

  const timestamp = parseExifDateString(dateOriginalStr || dateTimeStr);
  const camera = cameraParts.join(' · ');
  const iso = isoParts.join(' · ');

  return {
    timestamp,
    camera,
    iso,
    location,
    orientation,
    gpsLat,
    gpsLng,
    exifVerified: Boolean(timestamp || camera || iso || location),
  };
}
