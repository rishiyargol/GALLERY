import { unzipSync, zipSync } from 'fflate';
import { SEED_PHOTOS } from '../data/seedPhotos';
import type { AlbumRecord, PhotoRecord, StorageQuotaInfo } from '../types/photo';
import {
  base64ToBytes,
  blobToBytes,
  bytesToBase64,
  clearPassphraseConfig,
  createEncryptedBackupEnvelope,
  decryptBlobWithIvHeader,
  decryptBackupEnvelope,
  decryptJsonEnvelope,
  encryptBlobWithIvHeader,
  encryptJsonEnvelope,
  isEncryptedBackupEnvelope,
  isEncryptedJsonEnvelope,
  setupPassphraseConfig,
  toArrayBuffer,
  type EncryptedJsonEnvelope,
} from './cryptoVault';
import {
  clearAllPhotoObjectUrls,
  clearOpfsOriginals,
  deleteBlobFromOpfs,
  isOpfsSupported,
  readBlobFromOpfs,
  reencryptAllOpfsOriginals,
  revokePhotoObjectUrls,
  thumbUrlCache,
  fullUrlCache,
  writeBlobToOpfs,
} from './opfsStorage';

const DB_NAME = 'gallery_vault_db_v2';
const DB_VERSION = 1;

const LEGACY_DB_NAME = 'localvault_media_db_v1';
const LEGACY_STORE_NAME = 'imported_photos';
const LEGACY_SEED_OVERRIDES_KEY = 'localvault_seed_overrides_v1';
const LEGACY_VIEW_PREFS_KEY = 'localvault_view_prefs_v1';

const STORE_PHOTOS = 'photos';
const STORE_THUMBS = 'thumbnails';
const STORE_ORIGINALS = 'original_blobs';
const STORE_ALBUMS = 'albums';
const STORE_META = 'meta';
const META_SEED_OVERRIDES_ID = 'seed_overrides';

export interface SeedOverride {
  favorite?: boolean;
  hasPeople?: boolean;
  peopleCount?: number;
  peopleLabels?: string[];
  detectionMethod?: string;
  deleted?: boolean;
  album?: string;
  tags?: string[];
}

export interface ViewPrefs {
  activeTab: 'all' | 'no-people' | 'favorites' | 'raw' | 'duplicates';
  selectedAlbum: string;
  sortBy: 'newest' | 'oldest' | 'name' | 'size';
  theme: 'dark' | 'light';
  layout: 'square' | 'aspect';
  gridZoom: 3 | 4 | 5 | 6;
}

interface StoredPhotoEntry {
  id: string;
  timestamp: number;
  record?: PhotoRecord;
  encrypted?: EncryptedJsonEnvelope;
}

interface StoredBlobEntry {
  id: string;
  mimeType: string;
  encrypted: boolean;
  blob?: Blob;
  bytes?: Uint8Array;
}

interface StoredAlbumEntry {
  id: string;
  record?: AlbumRecord;
  encrypted?: EncryptedJsonEnvelope;
}

interface StoredMetaEntry {
  id: string;
  value?: Record<string, SeedOverride>;
  encrypted?: EncryptedJsonEnvelope;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_THUMBS)) {
        db.createObjectStore(STORE_THUMBS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ORIGINALS)) {
        db.createObjectStore(STORE_ORIGINALS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
        db.createObjectStore(STORE_ALBUMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB.'));
    };
  });
  return dbPromise;
}

function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return openVaultDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      })
  );
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openVaultDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
      })
  );
}

function idbPut(storeName: string, value: unknown): Promise<void> {
  return openVaultDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function idbDelete(storeName: string, key: string): Promise<void> {
  return openVaultDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function idbClear(storeName: string): Promise<void> {
  return openVaultDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) return false;
  try {
    const already =
      typeof navigator.storage.persisted === 'function'
        ? await navigator.storage.persisted()
        : false;
    if (already) return true;
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
    return false;
  } catch {
    return false;
  }
}

export async function getStorageQuotaInfo(): Promise<StorageQuotaInfo> {
  const opfsSupported = isOpfsSupported();
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      persisted: false,
      usageBytes: 0,
      quotaBytes: 0,
      percentUsed: 0,
      opfsSupported,
    };
  }
  try {
    const [persisted, estimate] = await Promise.all([
      typeof navigator.storage.persisted === 'function'
        ? navigator.storage.persisted().catch(() => false)
        : Promise.resolve(false),
      typeof navigator.storage.estimate === 'function'
        ? navigator.storage.estimate().catch(() => ({ usage: 0, quota: 0 }))
        : Promise.resolve({ usage: 0, quota: 0 }),
    ]);
    const usageBytes = estimate.usage || 0;
    const quotaBytes = estimate.quota || 0;
    const percentUsed = quotaBytes > 0 ? Math.min(100, (usageBytes / quotaBytes) * 100) : 0;
    return {
      persisted,
      usageBytes,
      quotaBytes,
      percentUsed,
      opfsSupported,
    };
  } catch {
    return {
      persisted: false,
      usageBytes: 0,
      quotaBytes: 0,
      percentUsed: 0,
      opfsSupported,
    };
  }
}

export function loadViewPrefs(): ViewPrefs {
  try {
    const raw = window.localStorage.getItem(LEGACY_VIEW_PREFS_KEY);
    if (!raw) {
      return {
        activeTab: 'all',
        selectedAlbum: 'all',
        sortBy: 'newest',
        theme: 'dark',
        layout: 'square',
        gridZoom: 5,
      };
    }
    const parsed = JSON.parse(raw) as Partial<ViewPrefs>;
    const validZoom: 3 | 4 | 5 | 6 =
      parsed.gridZoom === 3 || parsed.gridZoom === 4 || parsed.gridZoom === 5 || parsed.gridZoom === 6
        ? parsed.gridZoom
        : 5;
    return {
      activeTab: parsed.activeTab || 'all',
      selectedAlbum: parsed.selectedAlbum || 'all',
      sortBy: parsed.sortBy || 'newest',
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      layout: parsed.layout === 'aspect' ? 'aspect' : 'square',
      gridZoom: validZoom,
    };
  } catch {
    return {
      activeTab: 'all',
      selectedAlbum: 'all',
      sortBy: 'newest',
      theme: 'dark',
      layout: 'square',
      gridZoom: 5,
    };
  }
}

export function saveViewPrefs(prefs: ViewPrefs): void {
  try {
    window.localStorage.setItem(LEGACY_VIEW_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}

export async function migrateLegacyV1Data(cryptoKey: CryptoKey | null): Promise<void> {
  try {
    const rawOverrides = window.localStorage.getItem(LEGACY_SEED_OVERRIDES_KEY);
    if (rawOverrides) {
      const parsed = JSON.parse(rawOverrides) as Record<string, SeedOverride>;
      const existingMeta = await idbGet<StoredMetaEntry>(STORE_META, META_SEED_OVERRIDES_ID);
      if (!existingMeta && parsed && Object.keys(parsed).length > 0) {
        await saveSeedOverridesToDb(parsed, cryptoKey);
      }
      window.localStorage.removeItem(LEGACY_SEED_OVERRIDES_KEY);
    }
  } catch {
    // ignore
  }

  try {
    const legacyDb = await new Promise<IDBDatabase | null>((resolve) => {
      if (!('indexedDB' in window)) {
        resolve(null);
        return;
      }
      const req = window.indexedDB.open(LEGACY_DB_NAME, 1);
      req.onupgradeneeded = () => {
        // Did not previously exist; abort creating empty DB
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (!legacyDb) return;
    if (!legacyDb.objectStoreNames.contains(LEGACY_STORE_NAME)) {
      legacyDb.close();
      return;
    }

    const items = await new Promise<PhotoRecord[]>((resolve) => {
      const tx = legacyDb.transaction(LEGACY_STORE_NAME, 'readonly');
      const req = tx.objectStore(LEGACY_STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as PhotoRecord[]) || []);
      req.onerror = () => resolve([]);
    });
    legacyDb.close();

    if (items.length > 0) {
      for (const item of items) {
        const thumbBlob =
          item.thumbnailUrl && item.thumbnailUrl.startsWith('data:')
            ? await dataUrlToBlob(item.thumbnailUrl)
            : undefined;
        const fullBlob =
          item.fullUrl && item.fullUrl.startsWith('data:')
            ? await dataUrlToBlob(item.fullUrl)
            : thumbBlob;
        await saveImportedPhotoRecord(
          {
            ...item,
            thumbnailUrl: '',
            fullUrl: '',
            hasBlobStorage: true,
            blobMimeType: fullBlob?.type || 'image/jpeg',
          },
          thumbBlob,
          fullBlob,
          cryptoKey
        );
      }
      window.indexedDB.deleteDatabase(LEGACY_DB_NAME);
    }
  } catch {
    // Graceful skip if migration cannot read legacy store
  }
}

export async function saveImportedPhotoRecord(
  photo: PhotoRecord,
  thumbBlob: Blob | undefined,
  originalBlob: Blob | undefined,
  cryptoKey: CryptoKey | null
): Promise<void> {
  const mimeType = originalBlob?.type || photo.blobMimeType || 'image/jpeg';
  let opfsKey = photo.opfsKey;

  if (originalBlob) {
    const writtenKey = await writeBlobToOpfs(photo.id, originalBlob, cryptoKey);
    if (writtenKey) {
      opfsKey = writtenKey;
    } else {
      await saveBlobToIdbStore(STORE_ORIGINALS, photo.id, originalBlob, mimeType, cryptoKey);
    }
  }

  if (thumbBlob) {
    await saveBlobToIdbStore(STORE_THUMBS, photo.id, thumbBlob, thumbBlob.type || 'image/jpeg', cryptoKey);
  }

  const cleanRecord: PhotoRecord = {
    ...photo,
    opfsKey,
    blobMimeType: mimeType,
    hasBlobStorage: Boolean(originalBlob || thumbBlob || photo.hasBlobStorage),
    thumbnailUrl: photo.isSeed ? photo.thumbnailUrl : '',
    fullUrl: photo.isSeed ? photo.fullUrl : '',
  };

  const entry: StoredPhotoEntry = cryptoKey
    ? {
        id: cleanRecord.id,
        timestamp: cleanRecord.timestamp,
        encrypted: await encryptJsonEnvelope(cleanRecord, cryptoKey),
      }
    : {
        id: cleanRecord.id,
        timestamp: cleanRecord.timestamp,
        record: cleanRecord,
      };

  await idbPut(STORE_PHOTOS, entry);
}

export async function updatePhotoMetadataRecord(
  photo: PhotoRecord,
  cryptoKey: CryptoKey | null
): Promise<void> {
  const cleanRecord: PhotoRecord = {
    ...photo,
    thumbnailUrl: photo.isSeed ? photo.thumbnailUrl : '',
    fullUrl: photo.isSeed ? photo.fullUrl : '',
  };
  const entry: StoredPhotoEntry = cryptoKey
    ? {
        id: cleanRecord.id,
        timestamp: cleanRecord.timestamp,
        encrypted: await encryptJsonEnvelope(cleanRecord, cryptoKey),
      }
    : {
        id: cleanRecord.id,
        timestamp: cleanRecord.timestamp,
        record: cleanRecord,
      };
  await idbPut(STORE_PHOTOS, entry);
}

async function saveBlobToIdbStore(
  storeName: string,
  id: string,
  blob: Blob,
  mimeType: string,
  cryptoKey: CryptoKey | null
): Promise<void> {
  if (cryptoKey) {
    const encryptedBytes = await encryptBlobWithIvHeader(blob, cryptoKey);
    const entry: StoredBlobEntry = {
      id,
      mimeType,
      encrypted: true,
      bytes: encryptedBytes,
    };
    await idbPut(storeName, entry);
  } else {
    const entry: StoredBlobEntry = {
      id,
      mimeType,
      encrypted: false,
      blob,
    };
    await idbPut(storeName, entry);
  }
}

async function readBlobFromIdbStore(
  storeName: string,
  id: string,
  cryptoKey: CryptoKey | null
): Promise<Blob | null> {
  const entry = await idbGet<StoredBlobEntry>(storeName, id);
  if (!entry) return null;
  if (entry.encrypted) {
    if (!cryptoKey || !entry.bytes) return null;
    return await decryptBlobWithIvHeader(entry.bytes, entry.mimeType, cryptoKey);
  }
  if (entry.blob) return entry.blob;
  if (entry.bytes) {
    return new Blob([toArrayBuffer(entry.bytes)], { type: entry.mimeType || 'image/jpeg' });
  }
  return null;
}

export async function loadAllImportedPhotos(cryptoKey: CryptoKey | null): Promise<PhotoRecord[]> {
  const rows = await idbGetAll<StoredPhotoEntry>(STORE_PHOTOS);
  const out: PhotoRecord[] = [];
  for (const row of rows) {
    if (row.encrypted) {
      if (!cryptoKey) continue;
      try {
        const dec = await decryptJsonEnvelope<PhotoRecord>(row.encrypted, cryptoKey);
        out.push(dec);
      } catch {
        // skip undecryptable record
      }
    } else if (row.record) {
      out.push(row.record);
    }
  }
  out.sort((a, b) => b.timestamp - a.timestamp);
  return out;
}

export async function resolvePhotoThumbnailUrl(
  photo: PhotoRecord,
  cryptoKey: CryptoKey | null
): Promise<string> {
  if (photo.isSeed) return photo.thumbnailUrl;
  const cached = thumbUrlCache.get(photo.id);
  if (cached) return cached;

  const thumbBlob = await readBlobFromIdbStore(STORE_THUMBS, photo.id, cryptoKey);
  if (thumbBlob) {
    return thumbUrlCache.set(photo.id, thumbBlob);
  }
  const fullBlob = await loadOriginalBlobForPhoto(photo, cryptoKey);
  if (fullBlob) {
    return thumbUrlCache.set(photo.id, fullBlob);
  }
  return photo.thumbnailUrl || '';
}

export async function loadOriginalBlobForPhoto(
  photo: PhotoRecord,
  cryptoKey: CryptoKey | null
): Promise<Blob | null> {
  if (photo.isSeed) {
    try {
      const res = await fetch(photo.fullUrl || photo.thumbnailUrl);
      return res.ok ? await res.blob() : null;
    } catch {
      return null;
    }
  }
  const mime = photo.blobMimeType || 'image/jpeg';
  if (photo.opfsKey || isOpfsSupported()) {
    const opfsBlob = await readBlobFromOpfs(photo.id, mime, cryptoKey, Boolean(cryptoKey));
    if (opfsBlob) return opfsBlob;
  }
  const idbOrig = await readBlobFromIdbStore(STORE_ORIGINALS, photo.id, cryptoKey);
  if (idbOrig) return idbOrig;
  return await readBlobFromIdbStore(STORE_THUMBS, photo.id, cryptoKey);
}

export async function resolvePhotoFullUrl(
  photo: PhotoRecord,
  cryptoKey: CryptoKey | null
): Promise<string> {
  if (photo.isSeed) return photo.fullUrl || photo.thumbnailUrl;
  const cached = fullUrlCache.get(photo.id);
  if (cached) return cached;
  const blob = await loadOriginalBlobForPhoto(photo, cryptoKey);
  if (blob) {
    return fullUrlCache.set(photo.id, blob);
  }
  return await resolvePhotoThumbnailUrl(photo, cryptoKey);
}

export async function deleteImportedPhotosFromVault(ids: string[]): Promise<void> {
  for (const id of ids) {
    revokePhotoObjectUrls(id);
    await Promise.all([
      idbDelete(STORE_PHOTOS, id),
      idbDelete(STORE_THUMBS, id),
      idbDelete(STORE_ORIGINALS, id),
      deleteBlobFromOpfs(id),
    ]);
  }
}

export async function loadSeedOverridesFromDb(
  cryptoKey: CryptoKey | null
): Promise<Record<string, SeedOverride>> {
  try {
    const entry = await idbGet<StoredMetaEntry>(STORE_META, META_SEED_OVERRIDES_ID);
    if (!entry) return {};
    if (entry.encrypted) {
      if (!cryptoKey) return {};
      return await decryptJsonEnvelope<Record<string, SeedOverride>>(entry.encrypted, cryptoKey);
    }
    return entry.value || {};
  } catch {
    return {};
  }
}

export async function saveSeedOverridesToDb(
  overrides: Record<string, SeedOverride>,
  cryptoKey: CryptoKey | null
): Promise<void> {
  const entry: StoredMetaEntry = cryptoKey
    ? {
        id: META_SEED_OVERRIDES_ID,
        encrypted: await encryptJsonEnvelope(overrides, cryptoKey),
      }
    : {
        id: META_SEED_OVERRIDES_ID,
        value: overrides,
      };
  await idbPut(STORE_META, entry);
}

export async function loadAlbumsFromDb(cryptoKey: CryptoKey | null): Promise<AlbumRecord[]> {
  try {
    const rows = await idbGetAll<StoredAlbumEntry>(STORE_ALBUMS);
    const list: AlbumRecord[] = [];
    for (const row of rows) {
      if (row.encrypted) {
        if (!cryptoKey) continue;
        list.push(await decryptJsonEnvelope<AlbumRecord>(row.encrypted, cryptoKey));
      } else if (row.record) {
        list.push(row.record);
      }
    }
    return list.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function saveAlbumToDb(album: AlbumRecord, cryptoKey: CryptoKey | null): Promise<void> {
  const entry: StoredAlbumEntry = cryptoKey
    ? {
        id: album.id,
        encrypted: await encryptJsonEnvelope(album, cryptoKey),
      }
    : {
        id: album.id,
        record: album,
      };
  await idbPut(STORE_ALBUMS, entry);
}

export async function deleteAlbumFromDb(albumId: string): Promise<void> {
  await idbDelete(STORE_ALBUMS, albumId);
}

export function mergeCatalogWithOverrides(
  importedPhotos: PhotoRecord[],
  overrides: Record<string, SeedOverride>
): PhotoRecord[] {
  const hydratedSeeds = SEED_PHOTOS.filter((p) => !overrides[p.id]?.deleted).map((seed) => {
    const ov = overrides[seed.id];
    if (!ov) return seed;
    return {
      ...seed,
      favorite: ov.favorite !== undefined ? ov.favorite : seed.favorite,
      hasPeople: ov.hasPeople !== undefined ? ov.hasPeople : seed.hasPeople,
      peopleCount: ov.peopleCount !== undefined ? ov.peopleCount : seed.peopleCount,
      peopleLabels: ov.peopleLabels !== undefined ? ov.peopleLabels : seed.peopleLabels,
      detectionMethod: ov.detectionMethod !== undefined ? ov.detectionMethod : seed.detectionMethod,
      album: ov.album !== undefined ? ov.album : seed.album,
      tags: ov.tags !== undefined ? ov.tags : seed.tags,
    };
  });

  const userPhotos = [...importedPhotos].sort((a, b) => b.timestamp - a.timestamp);
  return [...userPhotos, ...hydratedSeeds];
}

export async function enableVaultPassphrase(
  passphrase: string
): Promise<CryptoKey> {
  const { key } = await setupPassphraseConfig(passphrase);

  const photos = await loadAllImportedPhotos(null);
  const albums = await loadAlbumsFromDb(null);
  const overrides = await loadSeedOverridesFromDb(null);

  // Re-encrypt blobs in OPFS + IDB
  const opfsEntries = photos.map((p) => ({
    id: p.id,
    mimeType: p.blobMimeType || 'image/jpeg',
  }));
  await reencryptAllOpfsOriginals(opfsEntries, null, key);

  const thumbEntries = await idbGetAll<StoredBlobEntry>(STORE_THUMBS);
  for (const t of thumbEntries) {
    if (!t.encrypted && t.blob) {
      await saveBlobToIdbStore(STORE_THUMBS, t.id, t.blob, t.mimeType, key);
    }
  }

  const origEntries = await idbGetAll<StoredBlobEntry>(STORE_ORIGINALS);
  for (const o of origEntries) {
    if (!o.encrypted && o.blob) {
      await saveBlobToIdbStore(STORE_ORIGINALS, o.id, o.blob, o.mimeType, key);
    }
  }

  for (const photo of photos) {
    await updatePhotoMetadataRecord(photo, key);
  }
  for (const album of albums) {
    await saveAlbumToDb(album, key);
  }
  await saveSeedOverridesToDb(overrides, key);
  clearAllPhotoObjectUrls();

  return key;
}

export async function disableVaultPassphrase(activeKey: CryptoKey): Promise<void> {
  const photos = await loadAllImportedPhotos(activeKey);
  const albums = await loadAlbumsFromDb(activeKey);
  const overrides = await loadSeedOverridesFromDb(activeKey);

  const opfsEntries = photos.map((p) => ({
    id: p.id,
    mimeType: p.blobMimeType || 'image/jpeg',
  }));
  await reencryptAllOpfsOriginals(opfsEntries, activeKey, null);

  const thumbEntries = await idbGetAll<StoredBlobEntry>(STORE_THUMBS);
  for (const t of thumbEntries) {
    if (t.encrypted && t.bytes) {
      const plain = await decryptBlobWithIvHeader(t.bytes, t.mimeType, activeKey);
      await saveBlobToIdbStore(STORE_THUMBS, t.id, plain, t.mimeType, null);
    }
  }

  const origEntries = await idbGetAll<StoredBlobEntry>(STORE_ORIGINALS);
  for (const o of origEntries) {
    if (o.encrypted && o.bytes) {
      const plain = await decryptBlobWithIvHeader(o.bytes, o.mimeType, activeKey);
      await saveBlobToIdbStore(STORE_ORIGINALS, o.id, plain, o.mimeType, null);
    }
  }

  for (const photo of photos) {
    await updatePhotoMetadataRecord(photo, null);
  }
  for (const album of albums) {
    await saveAlbumToDb(album, null);
  }
  await saveSeedOverridesToDb(overrides, null);
  clearPassphraseConfig();
  clearAllPhotoObjectUrls();
}

export async function deleteAllLocalData(): Promise<void> {
  clearAllPhotoObjectUrls();
  clearPassphraseConfig();
  try {
    window.localStorage.removeItem(LEGACY_SEED_OVERRIDES_KEY);
    window.localStorage.removeItem(LEGACY_VIEW_PREFS_KEY);
  } catch {
    // ignore
  }
  await Promise.all([
    idbClear(STORE_PHOTOS).catch(() => undefined),
    idbClear(STORE_THUMBS).catch(() => undefined),
    idbClear(STORE_ORIGINALS).catch(() => undefined),
    idbClear(STORE_ALBUMS).catch(() => undefined),
    idbClear(STORE_META).catch(() => undefined),
    clearOpfsOriginals(),
  ]);
  try {
    window.indexedDB.deleteDatabase(LEGACY_DB_NAME);
  } catch {
    // ignore
  }
}

export interface VaultBackupManifest {
  version: 2;
  exportedAt: number;
  importedPhotos: PhotoRecord[];
  albums: AlbumRecord[];
  seedOverrides: Record<string, SeedOverride>;
}

interface JsonBackupPayload {
  manifest: VaultBackupManifest;
  blobs: Record<string, { mimeType: string; thumbBase64?: string; originalBase64?: string }>;
}

export async function buildBackupZipBytes(
  importedPhotos: PhotoRecord[],
  albums: AlbumRecord[],
  seedOverrides: Record<string, SeedOverride>,
  activeKey: CryptoKey | null,
  backupPassphrase?: string
): Promise<Uint8Array> {
  const manifest: VaultBackupManifest = {
    version: 2,
    exportedAt: Date.now(),
    importedPhotos,
    albums,
    seedOverrides,
  };

  const files: Record<string, Uint8Array> = {
    'manifest.json': new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
  };

  for (const photo of importedPhotos) {
    const thumbBlob = await readBlobFromIdbStore(STORE_THUMBS, photo.id, activeKey);
    if (thumbBlob) {
      files[`thumbs/${photo.id}`] = await blobToBytes(thumbBlob);
    }
    const origBlob = await loadOriginalBlobForPhoto(photo, activeKey);
    if (origBlob) {
      files[`originals/${photo.id}`] = await blobToBytes(origBlob);
    }
  }

  const zipped = zipSync(files, { level: 0 }); // Images are already compressed; level 0 is ultra-fast for 5,000+ photos
  if (backupPassphrase && backupPassphrase.length > 0) {
    return await createEncryptedBackupEnvelope(zipped, backupPassphrase);
  }
  return zipped;
}

export async function buildBackupJsonBytes(
  importedPhotos: PhotoRecord[],
  albums: AlbumRecord[],
  seedOverrides: Record<string, SeedOverride>,
  activeKey: CryptoKey | null,
  backupPassphrase?: string
): Promise<Uint8Array> {
  const blobs: JsonBackupPayload['blobs'] = {};
  for (const photo of importedPhotos) {
    const thumbBlob = await readBlobFromIdbStore(STORE_THUMBS, photo.id, activeKey);
    const origBlob = await loadOriginalBlobForPhoto(photo, activeKey);
    blobs[photo.id] = {
      mimeType: photo.blobMimeType || origBlob?.type || 'image/jpeg',
      thumbBase64: thumbBlob ? bytesToBase64(await blobToBytes(thumbBlob)) : undefined,
      originalBase64: origBlob ? bytesToBase64(await blobToBytes(origBlob)) : undefined,
    };
  }

  const payload: JsonBackupPayload = {
    manifest: {
      version: 2,
      exportedAt: Date.now(),
      importedPhotos,
      albums,
      seedOverrides,
    },
    blobs,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  if (backupPassphrase && backupPassphrase.length > 0) {
    return await createEncryptedBackupEnvelope(jsonBytes, backupPassphrase);
  }
  return jsonBytes;
}

export async function restoreFromBackupFile(
  file: File,
  activeKey: CryptoKey | null,
  backupPassphrase?: string
): Promise<{
  importedCount: number;
  albumCount: number;
  importedPhotos: PhotoRecord[];
  albums: AlbumRecord[];
  seedOverrides: Record<string, SeedOverride>;
}> {
  let rawBytes: Uint8Array = new Uint8Array(await file.arrayBuffer());

  if (isEncryptedBackupEnvelope(rawBytes)) {
    if (!backupPassphrase) {
      throw new Error('PASSPHRASE_REQUIRED');
    }
    try {
      rawBytes = await decryptBackupEnvelope(rawBytes, backupPassphrase);
    } catch {
      throw new Error('Incorrect backup passphrase.');
    }
  }

  // Detect ZIP magic header (PK\x03\x04) vs JSON
  const isZip =
    rawBytes.byteLength >= 4 &&
    rawBytes[0] === 0x50 &&
    rawBytes[1] === 0x4b;

  let manifest: VaultBackupManifest;
  const restoredThumbs = new Map<string, Blob>();
  const restoredOriginals = new Map<string, Blob>();

  if (isZip) {
    const extracted = unzipSync(rawBytes);
    const manifestBytes = extracted['manifest.json'];
    if (!manifestBytes) {
      throw new Error('Invalid backup ZIP: missing manifest.json.');
    }
    manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as VaultBackupManifest;
    for (const photo of manifest.importedPhotos || []) {
      const mime = photo.blobMimeType || 'image/jpeg';
      const thumbBytes = extracted[`thumbs/${photo.id}`];
      const origBytes = extracted[`originals/${photo.id}`];
      if (thumbBytes) {
        restoredThumbs.set(photo.id, new Blob([toArrayBuffer(thumbBytes)], { type: 'image/jpeg' }));
      }
      if (origBytes) {
        restoredOriginals.set(photo.id, new Blob([toArrayBuffer(origBytes)], { type: mime }));
      }
    }
  } else {
    const text = new TextDecoder().decode(rawBytes);
    const parsed = JSON.parse(text) as unknown;
    if (isEncryptedJsonEnvelope(parsed)) {
      if (!activeKey) {
        throw new Error('Unlock your vault or provide the passphrase to restore this backup.');
      }
      const decrypted = await decryptJsonEnvelope<JsonBackupPayload>(parsed, activeKey);
      manifest = decrypted.manifest;
      for (const photo of manifest.importedPhotos || []) {
        const entry = decrypted.blobs?.[photo.id];
        if (entry?.thumbBase64) {
          restoredThumbs.set(
            photo.id,
            new Blob([toArrayBuffer(base64ToBytes(entry.thumbBase64))], { type: 'image/jpeg' })
          );
        }
        if (entry?.originalBase64) {
          restoredOriginals.set(
            photo.id,
            new Blob([toArrayBuffer(base64ToBytes(entry.originalBase64))], {
              type: entry.mimeType || 'image/jpeg',
            })
          );
        }
      }
    } else {
      const payload = parsed as Partial<JsonBackupPayload>;
      if (!payload.manifest) {
        throw new Error('Invalid JSON backup file.');
      }
      manifest = payload.manifest;
      for (const photo of manifest.importedPhotos || []) {
        const entry = payload.blobs?.[photo.id];
        if (entry?.thumbBase64) {
          restoredThumbs.set(
            photo.id,
            new Blob([toArrayBuffer(base64ToBytes(entry.thumbBase64))], { type: 'image/jpeg' })
          );
        }
        if (entry?.originalBase64) {
          restoredOriginals.set(
            photo.id,
            new Blob([toArrayBuffer(base64ToBytes(entry.originalBase64))], {
              type: entry.mimeType || 'image/jpeg',
            })
          );
        }
      }
    }
  }

  for (const album of manifest.albums || []) {
    await saveAlbumToDb(album, activeKey);
  }

  for (const photo of manifest.importedPhotos || []) {
    await saveImportedPhotoRecord(
      photo,
      restoredThumbs.get(photo.id),
      restoredOriginals.get(photo.id),
      activeKey
    );
  }

  const existingOverrides = await loadSeedOverridesFromDb(activeKey);
  const mergedOverrides = { ...existingOverrides, ...(manifest.seedOverrides || {}) };
  await saveSeedOverridesToDb(mergedOverrides, activeKey);

  const [allImported, allAlbums] = await Promise.all([
    loadAllImportedPhotos(activeKey),
    loadAlbumsFromDb(activeKey),
  ]);

  return {
    importedCount: (manifest.importedPhotos || []).length,
    albumCount: (manifest.albums || []).length,
    importedPhotos: allImported,
    albums: allAlbums,
    seedOverrides: mergedOverrides,
  };
}
