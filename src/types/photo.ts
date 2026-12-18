export interface PhotoRecord {
  id: string;
  filename: string;
  width: number;
  height: number;
  aspectRatio: number;
  timestamp: number;
  location: string;
  camera: string;
  iso: string;
  fileSize: number;
  isRaw: boolean;
  favorite: boolean;
  album: string;
  albumId?: string;
  tags: string[];
  hasPeople: boolean;
  peopleCount: number;
  peopleLabels?: string[];
  detectionMethod: string;
  dHash: string;
  sha256?: string;
  thumbnailUrl: string;
  fullUrl: string;
  source?: string;
  isSeed?: boolean;
  blobMimeType?: string;
  opfsKey?: string;
  hasBlobStorage?: boolean;
  exifVerified?: boolean;
  gpsLat?: number;
  gpsLng?: number;
}

export interface AlbumRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface StorageQuotaInfo {
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  opfsSupported: boolean;
}

export interface ImportErrorItem {
  filename: string;
  reason: string;
}

export interface ImportProgress {
  total: number;
  processed: number;
  added: number;
  skippedDuplicates: number;
  errors: ImportErrorItem[];
  currentFilename: string;
  running: boolean;
  cancelled: boolean;
}

export type FilterTab = 'all' | 'no-people' | 'favorites' | 'raw' | 'duplicates';

export type SortOption = 'newest' | 'oldest' | 'name' | 'size';

export type ThemeMode = 'dark' | 'light';

export type ViewLayout = 'square' | 'aspect';

export type GridZoom = 3 | 4 | 5 | 6;

export interface DuplicateGroup {
  primaryId: string;
  photoIds: string[];
  minDistance: number;
}
