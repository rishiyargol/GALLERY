import {
  blobToBytes,
  decryptBlobWithIvHeader,
  encryptBlobWithIvHeader,
  toArrayBuffer,
} from './cryptoVault';

const OPFS_DIR_NAME = 'gallery_originals_v2';

export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

function sanitizeKey(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function getOriginalsDirectory(create = true): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR_NAME, { create });
  } catch {
    return null;
  }
}

export async function writeBlobToOpfs(
  id: string,
  blob: Blob,
  cryptoKey: CryptoKey | null
): Promise<string | null> {
  const dir = await getOriginalsDirectory(true);
  if (!dir) return null;
  const fileKey = sanitizeKey(id);
  try {
    const handle = await dir.getFileHandle(fileKey, { create: true });
    const writable = await handle.createWritable();
    if (cryptoKey) {
      const encrypted = await encryptBlobWithIvHeader(blob, cryptoKey);
      await writable.write(toArrayBuffer(encrypted));
    } else {
      await writable.write(blob);
    }
    await writable.close();
    return fileKey;
  } catch {
    return null;
  }
}

export async function readBlobFromOpfs(
  id: string,
  mimeType: string,
  cryptoKey: CryptoKey | null,
  isEncryptedStorage: boolean
): Promise<Blob | null> {
  const dir = await getOriginalsDirectory(false);
  if (!dir) return null;
  const fileKey = sanitizeKey(id);
  try {
    const handle = await dir.getFileHandle(fileKey, { create: false });
    const file = await handle.getFile();
    if (isEncryptedStorage) {
      if (!cryptoKey) return null;
      const bytes = await blobToBytes(file);
      return await decryptBlobWithIvHeader(bytes, mimeType, cryptoKey);
    }
    return new Blob([file], { type: mimeType || file.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

export async function deleteBlobFromOpfs(id: string): Promise<void> {
  const dir = await getOriginalsDirectory(false);
  if (!dir) return;
  try {
    await dir.removeEntry(sanitizeKey(id));
  } catch {
    // ignore missing entry
  }
}

export async function clearOpfsOriginals(): Promise<void> {
  if (!isOpfsSupported()) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OPFS_DIR_NAME, { recursive: true });
  } catch {
    // ignore missing directory
  }
}

export async function reencryptAllOpfsOriginals(
  entries: { id: string; mimeType: string }[],
  oldKey: CryptoKey | null,
  newKey: CryptoKey | null
): Promise<void> {
  const dir = await getOriginalsDirectory(false);
  if (!dir) return;
  for (const entry of entries) {
    const fileKey = sanitizeKey(entry.id);
    try {
      const handle = await dir.getFileHandle(fileKey, { create: false });
      const file = await handle.getFile();
      let plainBlob: Blob;
      if (oldKey) {
        const bytes = await blobToBytes(file);
        plainBlob = await decryptBlobWithIvHeader(bytes, entry.mimeType, oldKey);
      } else {
        plainBlob = new Blob([file], { type: entry.mimeType || 'image/jpeg' });
      }
      const writable = await handle.createWritable();
      if (newKey) {
        const encrypted = await encryptBlobWithIvHeader(plainBlob, newKey);
        await writable.write(toArrayBuffer(encrypted));
      } else {
        await writable.write(plainBlob);
      }
      await writable.close();
    } catch {
      // skip missing OPFS entry
    }
  }
}

class ObjectUrlLruCache {
  private map = new Map<string, string>();
  private maxEntries: number;

  constructor(maxEntries: number) {
    this.maxEntries = maxEntries;
  }

  get(key: string): string | undefined {
    const existing = this.map.get(key);
    if (!existing) return undefined;
    // Touch LRU order
    this.map.delete(key);
    this.map.set(key, existing);
    return existing;
  }

  set(key: string, blob: Blob): string {
    const prev = this.map.get(key);
    if (prev) {
      return prev;
    }
    while (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (!oldestKey) break;
      const oldestUrl = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldestUrl && oldestUrl.startsWith('blob:')) {
        URL.revokeObjectURL(oldestUrl);
      }
    }
    const url = URL.createObjectURL(blob);
    this.map.set(key, url);
    return url;
  }

  revoke(key: string): void {
    const url = this.map.get(key);
    if (url) {
      this.map.delete(key);
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    }
  }

  clear(): void {
    for (const url of this.map.values()) {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    }
    this.map.clear();
  }
}

export const thumbUrlCache = new ObjectUrlLruCache(280);
export const fullUrlCache = new ObjectUrlLruCache(24);

export function revokePhotoObjectUrls(id: string): void {
  thumbUrlCache.revoke(id);
  fullUrlCache.revoke(id);
}

export function clearAllPhotoObjectUrls(): void {
  thumbUrlCache.clear();
  fullUrlCache.clear();
}
