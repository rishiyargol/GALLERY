import type {
  DuplicateGroup,
  ImportErrorItem,
  ImportProgress,
  PhotoRecord,
} from '../types/photo';
import type { WorkerImportResponse, WorkerImportSuccess } from '../workers/importWorker';
import { parseExifFromBuffer } from './exifParser';
import { detectPeopleFromBlob } from './peopleDetector';
import { saveImportedPhotoRecord } from './vaultStorage';

const RAW_EXTENSIONS = /\.(arw|cr2|cr3|nef|dng|raf|orf|rw2|pef|srw)$/i;

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatShotDate(timestamp: number): string {
  if (!timestamp) return 'Unknown Date';
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return 'Unknown Date';
  }
}

export function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    const n1 = parseInt(a[i], 16);
    const n2 = parseInt(b[i], 16);
    if (Number.isNaN(n1) || Number.isNaN(n2)) return 64;
    let xor = n1 ^ n2;
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

export function findDuplicateClusters(photos: PhotoRecord[], threshold = 4): Map<string, DuplicateGroup> {
  const clusterMap = new Map<string, DuplicateGroup>();

  for (let i = 0; i < photos.length; i++) {
    const p1 = photos[i];
    if (!p1.dHash || p1.dHash === '0000000000000000') continue;
    const matches: { id: string; dist: number }[] = [];

    for (let j = 0; j < photos.length; j++) {
      if (i === j) continue;
      const p2 = photos[j];
      if (!p2.dHash || p2.dHash === '0000000000000000') continue;
      const dist = hammingDistanceHex(p1.dHash, p2.dHash);
      if (dist <= threshold) {
        matches.push({ id: p2.id, dist });
      }
    }

    if (matches.length > 0) {
      const minDistance = Math.min(...matches.map((m) => m.dist));
      clusterMap.set(p1.id, {
        primaryId: p1.id,
        photoIds: [p1.id, ...matches.map((m) => m.id)],
        minDistance,
      });
    }
  }

  return clusterMap;
}

async function computeSha256MainThread(buffer: ArrayBuffer): Promise<string> {
  const digest = await window.crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function computeDHashMainThread(img: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '0000000000000000';
  ctx.drawImage(img, 0, 0, 9, 8);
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

async function mainThreadFallbackProcess(file: File): Promise<WorkerImportSuccess> {
  const buffer = await file.arrayBuffer();
  const [sha256, exif] = await Promise.all([
    computeSha256MainThread(buffer),
    Promise.resolve(parseExifFromBuffer(buffer)),
  ]);

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unsupported or corrupt image file'));
      el.src = url;
    });

    const width = img.naturalWidth || 1;
    const height = img.naturalHeight || 1;
    const dHash = computeDHashMainThread(img);

    const maxEdge = 640;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable.');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const thumbBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode thumbnail'))),
        'image/jpeg',
        0.82
      );
    });

    return {
      jobId: 'main-fallback',
      ok: true,
      sha256,
      dHash,
      width,
      height,
      exif,
      thumbBlob,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface BatchedImportOptions {
  existingPhotos: PhotoRecord[];
  cryptoKey: CryptoKey | null;
  targetAlbum?: string;
  signal: AbortSignal;
  onProgress: (progress: ImportProgress) => void;
  onBatchCommitted: (addedRecords: PhotoRecord[]) => void;
}

export async function runBatchedImport(
  files: File[],
  options: BatchedImportOptions
): Promise<ImportProgress> {
  const { existingPhotos, cryptoKey, targetAlbum, signal, onProgress, onBatchCommitted } = options;

  const knownSha256 = new Set<string>(
    existingPhotos.map((p) => p.sha256).filter((s): s is string => Boolean(s))
  );
  const knownSignatures = new Set<string>(
    existingPhotos.map((p) => `${p.filename.toLowerCase()}::${p.fileSize}`)
  );

  const errors: ImportErrorItem[] = [];
  let processed = 0;
  let added = 0;
  let skippedDuplicates = 0;

  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('../workers/importWorker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    worker = null;
  }

  const processSingleViaWorker = (file: File): Promise<WorkerImportResponse> => {
    if (!worker) {
      return Promise.resolve({
        jobId: 'no-worker',
        ok: false,
        needsMainThreadFallback: true,
        reason: 'Web Worker unavailable.',
      });
    }
    return new Promise((resolve) => {
      const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const onMessage = (e: MessageEvent<WorkerImportResponse>) => {
        if (e.data.jobId !== jobId) return;
        worker?.removeEventListener('message', onMessage);
        worker?.removeEventListener('error', onError);
        resolve(e.data);
      };
      const onError = () => {
        worker?.removeEventListener('message', onMessage);
        worker?.removeEventListener('error', onError);
        resolve({
          jobId,
          ok: false,
          needsMainThreadFallback: true,
          reason: 'Worker decode error.',
        });
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({ jobId, file });
    });
  };

  const BATCH_SIZE = 4;

  try {
    for (let i = 0; i < files.length; i += BATCH_SIZE) {
      if (signal.aborted) break;
      const chunk = files.slice(i, i + BATCH_SIZE);
      const batchAdded: PhotoRecord[] = [];

      for (const file of chunk) {
        if (signal.aborted) break;

        onProgress({
          total: files.length,
          processed,
          added,
          skippedDuplicates,
          errors: [...errors],
          currentFilename: file.name,
          running: true,
          cancelled: false,
        });

        const fileSig = `${file.name.toLowerCase()}::${file.size}`;
        if (knownSignatures.has(fileSig)) {
          skippedDuplicates++;
          processed++;
          continue;
        }

        let decoded: WorkerImportSuccess;
        const workerRes = await processSingleViaWorker(file);
        if (workerRes.ok) {
          decoded = workerRes;
        } else if (workerRes.needsMainThreadFallback) {
          try {
            decoded = await mainThreadFallbackProcess(file);
          } catch (err) {
            const isRaw = RAW_EXTENSIONS.test(file.name);
            const isHeic = /\.(heic|heif)$/i.test(file.name);
            errors.push({
              filename: file.name,
              reason: isRaw
                ? 'RAW camera file cannot be decoded natively by this browser.'
                : isHeic
                  ? 'HEIC/HEIF file is not supported by this browser codec.'
                  : err instanceof Error
                    ? err.message
                    : 'Unsupported or corrupt image file.',
            });
            processed++;
            continue;
          }
        } else {
          errors.push({ filename: file.name, reason: workerRes.reason });
          processed++;
          continue;
        }

        if (knownSha256.has(decoded.sha256)) {
          skippedDuplicates++;
          processed++;
          continue;
        }

        knownSha256.add(decoded.sha256);
        knownSignatures.add(fileSig);

        const people = await detectPeopleFromBlob(decoded.thumbBlob);
        const isRaw = RAW_EXTENSIONS.test(file.name);
        const id = `imp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const tags = ['imported', isRaw ? 'raw' : 'local', people.hasPeople ? 'people' : 'no-people'];
        const record: PhotoRecord = {
          id,
          filename: file.name,
          width: decoded.width,
          height: decoded.height,
          aspectRatio: decoded.width / decoded.height,
          timestamp: decoded.exif.timestamp || file.lastModified || Date.now(),
          location: decoded.exif.location || '',
          camera: decoded.exif.camera || '',
          iso: decoded.exif.iso || '',
          fileSize: file.size,
          isRaw,
          favorite: false,
          album: targetAlbum && targetAlbum !== 'all' ? targetAlbum : 'Local Imports',
          tags,
          hasPeople: people.hasPeople,
          peopleCount: people.peopleCount,
          peopleLabels: [],
          detectionMethod: people.detectionMethod,
          dHash: decoded.dHash,
          sha256: decoded.sha256,
          thumbnailUrl: '',
          fullUrl: '',
          source: 'Local Device Import',
          isSeed: false,
          blobMimeType: file.type || 'image/jpeg',
          hasBlobStorage: true,
          exifVerified: decoded.exif.exifVerified,
          gpsLat: decoded.exif.gpsLat,
          gpsLng: decoded.exif.gpsLng,
        };

        await saveImportedPhotoRecord(record, decoded.thumbBlob, file, cryptoKey);
        batchAdded.push(record);
        added++;
        processed++;
      }

      if (batchAdded.length > 0) {
        onBatchCommitted(batchAdded);
      }

      // Yield briefly to UI between batches
      await new Promise((r) => window.setTimeout(r, 0));
    }
  } finally {
    worker?.terminate();
  }

  const finalState: ImportProgress = {
    total: files.length,
    processed,
    added,
    skippedDuplicates,
    errors,
    currentFilename: '',
    running: false,
    cancelled: signal.aborted,
  };
  onProgress(finalState);
  return finalState;
}
