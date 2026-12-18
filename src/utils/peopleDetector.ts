import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

export interface PeopleDetectionResult {
  hasPeople: boolean;
  peopleCount: number;
  detectionMethod: string;
}

export type PeopleEngineMode = 'mediapipe-ready' | 'mediapipe-idle' | 'fallback-canvas';

let detectorPromise: Promise<FaceDetector | null> | null = null;
let engineMode: PeopleEngineMode = 'mediapipe-idle';
let lastInitNote = 'MediaPipe BlazeFace WASM + .tflite bundled locally at /mediapipe/';

export function getPeopleDetectorStatus(): { mode: PeopleEngineMode; note: string } {
  return { mode: engineMode, note: lastInitNote };
}

async function getOrInitFaceDetector(): Promise<FaceDetector | null> {
  if (detectorPromise) return detectorPromise;

  detectorPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      try {
        const gpuDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/blaze_face_short_range.tflite',
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          minDetectionConfidence: 0.45,
        });
        engineMode = 'mediapipe-ready';
        lastInitNote = 'MediaPipe BlazeFace (Local WASM + GPU delegate)';
        return gpuDetector;
      } catch {
        const cpuDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/blaze_face_short_range.tflite',
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          minDetectionConfidence: 0.45,
        });
        engineMode = 'mediapipe-ready';
        lastInitNote = 'MediaPipe BlazeFace (Local WASM + CPU delegate)';
        return cpuDetector;
      }
    } catch (err) {
      engineMode = 'fallback-canvas';
      lastInitNote =
        err instanceof Error
          ? `Local Canvas Fallback (MediaPipe unavailable: ${err.message})`
          : 'Local Canvas Fallback (MediaPipe WASM/WebGL unavailable)';
      return null;
    }
  })();

  return detectorPromise;
}

function runLocalSkinChromaFallback(img: HTMLImageElement | ImageBitmap): PeopleDetectionResult {
  const natW = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const natH = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const maxSide = 128;
  const scale = Math.min(1, maxSide / Math.max(natW || 1, natH || 1));
  const w = Math.max(16, Math.round((natW || 128) * scale));
  const h = Math.max(16, Math.round((natH || 128) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      hasPeople: false,
      peopleCount: 0,
      detectionMethod: 'Local Canvas Fallback (0 Faces/People)',
    };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;

  let skinCenterPixels = 0;
  let centerSampleCount = 0;

  const minX = Math.floor(w * 0.15);
  const maxX = Math.ceil(w * 0.85);
  const minY = Math.floor(h * 0.1);
  const maxY = Math.ceil(h * 0.78);

  for (let y = minY; y < maxY; y++) {
    for (let x = minX; x < maxX; x++) {
      centerSampleCount++;
      const idx = (y * w + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];

      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      if (yVal > 75 && cb >= 80 && cb <= 126 && cr >= 134 && cr <= 172 && r > g && r > b) {
        skinCenterPixels++;
      }
    }
  }

  const ratio = centerSampleCount > 0 ? skinCenterPixels / centerSampleCount : 0;
  const hasPeople = ratio >= 0.14;

  return {
    hasPeople,
    peopleCount: hasPeople ? 1 : 0,
    detectionMethod: 'Local Canvas Fallback (MediaPipe unavailable)',
  };
}

export async function detectPeopleFromBlob(blob: Blob): Promise<PeopleDetectionResult> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for people detection'));
      el.src = url;
    });

    const detector = await getOrInitFaceDetector();
    if (detector) {
      try {
        const result = detector.detect(img);
        const count = result?.detections?.length || 0;
        return {
          hasPeople: count > 0,
          peopleCount: count,
          detectionMethod:
            count > 0
              ? `MediaPipe BlazeFace On-Device (${count} ${count === 1 ? 'Face' : 'Faces'})`
              : 'MediaPipe BlazeFace On-Device (0 Faces)',
        };
      } catch {
        return runLocalSkinChromaFallback(img);
      }
    }

    return runLocalSkinChromaFallback(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}
