import { parseExifFromBuffer, type ParsedExifMetadata } from '../utils/exifParser';

export interface WorkerImportRequest {
  jobId: string;
  file: File;
}

export interface WorkerImportSuccess {
  jobId: string;
  ok: true;
  sha256: string;
  dHash: string;
  width: number;
  height: number;
  exif: ParsedExifMetadata;
  thumbBlob: Blob;
}

export interface WorkerImportFailure {
  jobId: string;
  ok: false;
  needsMainThreadFallback: boolean;
  reason: string;
}

export type WorkerImportResponse = WorkerImportSuccess | WorkerImportFailure;

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await self.crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function computeDHashFromCanvas(ctx: OffscreenCanvasRenderingContext2D): string {
  const data = ctx.getImageData(0, 0, 9, 8).data;
  let binaryBits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const leftIdx = (y * 9 + x) * 4;
      const rightIdx = (y * 9 + (x + 1)) * 4;
      const leftLuma = 0.299 * data[leftIdx] + 0.587 * data[leftIdx + 1] + 0.114 * data[leftIdx + 2];
      const rightLuma = 0.299 * data[rightIdx] + 0.587 * data[rightIdx + 1] + 0.114 * data[rightIdx + 2];
      binaryBits += leftLuma > rightLuma ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(binaryBits.slice(i, i + 4), 2).toString(16).toUpperCase();
  }
  return hex;
}

self.onmessage = async (event: MessageEvent<WorkerImportRequest>) => {
  const { jobId, file } = event.data;
  try {
    const buffer = await file.arrayBuffer();
    const [sha256, exif] = await Promise.all([
      computeSha256Hex(buffer),
      Promise.resolve(parseExifFromBuffer(buffer)),
    ]);

    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
      const response: WorkerImportFailure = {
        jobId,
        ok: false,
        needsMainThreadFallback: true,
        reason: 'OffscreenCanvas unavailable in worker.',
      };
      self.postMessage(response);
      return;
    }

    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      const isRaw = /\.(arw|cr2|cr3|nef|dng|raf|orf|rw2|pef|srw)$/i.test(file.name);
      const isHeic = /\.(heic|heif)$/i.test(file.name);
      const reason = isRaw
        ? 'RAW sensor file could not be decoded natively by this browser.'
        : isHeic
          ? 'HEIC/HEIF image codec is not supported by this browser.'
          : 'Corrupt or unsupported image format.';
      const response: WorkerImportFailure = {
        jobId,
        ok: false,
        needsMainThreadFallback: !isRaw,
        reason,
      };
      self.postMessage(response);
      return;
    }

    const width = bitmap.width || 1;
    const height = bitmap.height || 1;

    const hashCanvas = new OffscreenCanvas(9, 8);
    const hashCtx = hashCanvas.getContext('2d');
    if (!hashCtx) {
      bitmap.close();
      throw new Error('Failed to create dHash context.');
    }
    hashCtx.drawImage(bitmap, 0, 0, 9, 8);
    const dHash = computeDHashFromCanvas(hashCtx);

    const maxEdge = 640;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const thumbW = Math.max(1, Math.round(width * scale));
    const thumbH = Math.max(1, Math.round(height * scale));
    const thumbCanvas = new OffscreenCanvas(thumbW, thumbH);
    const thumbCtx = thumbCanvas.getContext('2d');
    if (!thumbCtx) {
      bitmap.close();
      throw new Error('Failed to create thumbnail context.');
    }
    thumbCtx.drawImage(bitmap, 0, 0, thumbW, thumbH);
    bitmap.close();

    const thumbBlob = await thumbCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });

    const success: WorkerImportSuccess = {
      jobId,
      ok: true,
      sha256,
      dHash,
      width,
      height,
      exif,
      thumbBlob,
    };
    self.postMessage(success);
  } catch (error) {
    const response: WorkerImportFailure = {
      jobId,
      ok: false,
      needsMainThreadFallback: false,
      reason: error instanceof Error ? error.message : 'Worker processing failed.',
    };
    self.postMessage(response);
  }
};
