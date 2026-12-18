import { useCallback, useEffect, useState } from 'react';

const VERIFIED_CORE_PATHS = ['/', '/index.html', '/icon.svg', '/pwa-192x192.png'];
const VERIFIED_MODEL_PATHS = [
  '/mediapipe/models/blaze_face_short_range.tflite',
  '/mediapipe/wasm/vision_wasm_internal.js',
  '/mediapipe/wasm/vision_wasm_internal.wasm',
];

export interface OfflineStatusState {
  isOnline: boolean;
  isOfflineReady: boolean;
  verifiedAssetCount: number;
  verifiedCoreOffline: boolean;
  verifiedFaceModelOffline: boolean;
  recheckCache: () => void;
}

async function verifyCachedAssets(): Promise<{
  coreReady: boolean;
  modelReady: boolean;
  count: number;
}> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { coreReady: false, modelReady: false, count: 0 };
  }
  try {
    const cacheNames = await window.caches.keys();
    if (cacheNames.length === 0) {
      return { coreReady: false, modelReady: false, count: 0 };
    }

    let totalEntries = 0;
    for (const name of cacheNames) {
      const cache = await window.caches.open(name);
      const keys = await cache.keys();
      totalEntries += keys.length;
    }

    const coreMatches = await Promise.all(
      VERIFIED_CORE_PATHS.map((p) => window.caches.match(p, { ignoreSearch: true }))
    );
    const hasShell = Boolean(coreMatches[0] || coreMatches[1]);
    const hasIcons = Boolean(coreMatches[2] || coreMatches[3]);

    const modelMatches = await Promise.all(
      VERIFIED_MODEL_PATHS.map((p) => window.caches.match(p, { ignoreSearch: true }))
    );
    const modelReady = modelMatches.every(Boolean);

    return {
      coreReady: hasShell && hasIcons && 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller),
      modelReady,
      count: totalEntries,
    };
  } catch {
    return { coreReady: false, modelReady: false, count: 0 };
  }
}

export function useOnlineStatus(): OfflineStatusState {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [verifiedCoreOffline, setVerifiedCoreOffline] = useState(false);
  const [verifiedFaceModelOffline, setVerifiedFaceModelOffline] = useState(false);
  const [verifiedAssetCount, setVerifiedAssetCount] = useState(0);

  const checkCache = useCallback(() => {
    void verifyCachedAssets().then((res) => {
      setVerifiedCoreOffline(res.coreReady);
      setVerifiedFaceModelOffline(res.modelReady);
      setVerifiedAssetCount(res.count);
    });
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleOfflineReady = () => {
      checkCache();
    };

    checkCache();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', checkCache);
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('gallery-offline-ready', handleOfflineReady);

    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', checkCache);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('gallery-offline-ready', handleOfflineReady);
    };
  }, [checkCache]);

  return {
    isOnline,
    isOfflineReady: verifiedCoreOffline,
    verifiedAssetCount,
    verifiedCoreOffline,
    verifiedFaceModelOffline,
    recheckCache: checkCache,
  };
}
