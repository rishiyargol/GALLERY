import {
  AlertTriangle,
  Copy,
  ImagePlus,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal } from './components/ConfirmModal';
import { DuplicatesCompareModal } from './components/DuplicatesCompareModal';
import { Lightbox } from './components/Lightbox';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { VaultLockScreen } from './components/VaultLockScreen';
import { VaultSecurityModal } from './components/VaultSecurityModal';
import { VirtualizedPhotoGrid } from './components/VirtualizedPhotoGrid';
import { SEED_PHOTOS } from './data/seedPhotos';
import type {
  AlbumRecord,
  FilterTab,
  GridZoom,
  ImportProgress,
  PhotoRecord,
  SortOption,
  StorageQuotaInfo,
  ThemeMode,
  ViewLayout,
} from './types/photo';
import { isVaultPassphraseEnabled } from './utils/cryptoVault';
import { findDuplicateClusters, runBatchedImport } from './utils/imageAnalyzer';
import { clearAllPhotoObjectUrls } from './utils/opfsStorage';
import { exportFixedStandaloneHtml } from './utils/standaloneExporter';
import {
  deleteAlbumFromDb,
  deleteAllLocalData,
  deleteImportedPhotosFromVault,
  getStorageQuotaInfo,
  loadAlbumsFromDb,
  loadAllImportedPhotos,
  loadOriginalBlobForPhoto,
  loadSeedOverridesFromDb,
  loadViewPrefs,
  mergeCatalogWithOverrides,
  migrateLegacyV1Data,
  requestPersistentStorage,
  saveAlbumToDb,
  saveImportedPhotoRecord,
  saveSeedOverridesToDb,
  saveViewPrefs,
  updatePhotoMetadataRecord,
  type SeedOverride,
} from './utils/vaultStorage';

interface UndoSnapshot {
  label: string;
  prevOverrides: Record<string, SeedOverride>;
  deletedImported: {
    record: PhotoRecord;
    origBlob?: Blob | null;
  }[];
}

export default function App() {
  const initialPrefs = useMemo(() => loadViewPrefs(), []);

  const [encryptionEnabled, setEncryptionEnabled] = useState<boolean>(() =>
    isVaultPassphraseEnabled()
  );
  const [cryptoKey, setCryptoKey] = useState<CryptoKey | null>(null);
  const [vaultHydrated, setVaultHydrated] = useState<boolean>(() => !isVaultPassphraseEnabled());

  const [seedOverrides, setSeedOverrides] = useState<Record<string, SeedOverride>>({});
  const [importedPhotos, setImportedPhotos] = useState<PhotoRecord[]>([]);
  const [customAlbums, setCustomAlbums] = useState<AlbumRecord[]>([]);
  const [quotaInfo, setQuotaInfo] = useState<StorageQuotaInfo>({
    persisted: false,
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
    opfsSupported: false,
  });

  const [activeTab, setActiveTab] = useState<FilterTab>(initialPrefs.activeTab);
  const [selectedAlbum, setSelectedAlbum] = useState<string>(initialPrefs.selectedAlbum);
  const [sortBy, setSortBy] = useState<SortOption>(initialPrefs.sortBy);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [layout, setLayout] = useState<ViewLayout>(initialPrefs.layout);
  const [gridZoom, setGridZoom] = useState<GridZoom>(initialPrefs.gridZoom);
  const [dupThreshold, setDupThreshold] = useState<number>(4);

  const [searchQuery, setSearchQuery] = useState('');
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);

  const emptyFileInputRef = useRef<HTMLInputElement>(null);
  const importAbortRef = useRef<AbortController | null>(null);

  const showToast = useCallback((msg: string, withUndo = false) => {
    setToastMessage(msg);
    if (!withUndo) {
      setUndoSnapshot(null);
    }
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timeoutMs = undoSnapshot ? 9000 : 3600;
    const timer = window.setTimeout(() => {
      setToastMessage(null);
      setUndoSnapshot(null);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [toastMessage, undoSnapshot]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#000000' : '#ffffff');
    }
  }, [theme]);

  useEffect(() => {
    const onOfflineReady = () => {
      showToast('Gallery assets verified and cached for offline use.');
    };
    window.addEventListener('gallery-offline-ready', onOfflineReady);
    return () => window.removeEventListener('gallery-offline-ready', onOfflineReady);
  }, [showToast]);

  const refreshQuota = useCallback(() => {
    void getStorageQuotaInfo().then(setQuotaInfo);
  }, []);

  const hydrateVaultFromStorage = useCallback(
    async (activeKey: CryptoKey | null) => {
      await requestPersistentStorage();
      await migrateLegacyV1Data(activeKey);
      const [loadedPhotos, loadedOverrides, loadedAlbums] = await Promise.all([
        loadAllImportedPhotos(activeKey),
        loadSeedOverridesFromDb(activeKey),
        loadAlbumsFromDb(activeKey),
      ]);
      setImportedPhotos(loadedPhotos);
      setSeedOverrides(loadedOverrides);
      setCustomAlbums(loadedAlbums);
      setVaultHydrated(true);
      refreshQuota();
    },
    [refreshQuota]
  );

  useEffect(() => {
    if (encryptionEnabled && !cryptoKey) {
      setVaultHydrated(false);
      return;
    }
    void hydrateVaultFromStorage(cryptoKey);
  }, [encryptionEnabled, cryptoKey, hydrateVaultFromStorage]);

  useEffect(() => {
    saveViewPrefs({ activeTab, selectedAlbum, sortBy, theme, layout, gridZoom });
  }, [activeTab, selectedAlbum, sortBy, theme, layout, gridZoom]);

  const isLocked = encryptionEnabled && !cryptoKey;

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleToggleLayout = useCallback(() => {
    setLayout((prev) => (prev === 'square' ? 'aspect' : 'square'));
  }, []);

  const handleZoomIn = useCallback(() => {
    setGridZoom((prev) => (prev > 3 ? ((prev - 1) as GridZoom) : prev));
  }, []);

  const handleZoomOut = useCallback(() => {
    setGridZoom((prev) => (prev < 6 ? ((prev + 1) as GridZoom) : prev));
  }, []);

  const photos = useMemo(
    () => mergeCatalogWithOverrides(importedPhotos, seedOverrides),
    [importedPhotos, seedOverrides]
  );

  const duplicateClusters = useMemo(
    () => findDuplicateClusters(photos, dupThreshold),
    [photos, dupThreshold]
  );

  const albums = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; coverUrl: string; albumRecord?: AlbumRecord }
    >();

    for (const custom of customAlbums) {
      map.set(custom.name, {
        name: custom.name,
        count: 0,
        coverUrl: '',
        albumRecord: custom,
      });
    }

    for (const p of photos) {
      if (!p.album) continue;
      const existing = map.get(p.album);
      if (existing) {
        existing.count += 1;
        if (!existing.coverUrl && p.isSeed) {
          existing.coverUrl = p.thumbnailUrl;
        }
      } else {
        map.set(p.album, {
          name: p.album,
          count: 1,
          coverUrl: p.isSeed ? p.thumbnailUrl : '',
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [photos, customAlbums]);

  const availableAlbumNames = useMemo(
    () => Array.from(new Set([...albums.map((a) => a.name), 'Local Imports'])).sort(),
    [albums]
  );

  useEffect(() => {
    if (selectedAlbum !== 'all' && !albums.some((a) => a.name === selectedAlbum)) {
      setSelectedAlbum('all');
    }
  }, [albums, selectedAlbum]);

  const counts = useMemo(
    () => ({
      all: photos.length,
      noPeople: photos.filter((p) => !p.hasPeople).length,
      favorites: photos.filter((p) => p.favorite).length,
      raw: photos.filter((p) => p.isRaw).length,
      duplicates: duplicateClusters.size,
    }),
    [photos, duplicateClusters]
  );

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = photos.filter((p) => {
      if (activeTab === 'no-people' && p.hasPeople) return false;
      if (activeTab === 'favorites' && !p.favorite) return false;
      if (activeTab === 'raw' && !p.isRaw) return false;
      if (activeTab === 'duplicates' && !duplicateClusters.has(p.id)) return false;

      if (selectedAlbum !== 'all' && p.album !== selectedAlbum) return false;

      if (q) {
        const haystack = [
          p.filename,
          p.location,
          p.camera,
          p.album,
          p.iso,
          p.dHash,
          ...(p.tags || []),
          ...(p.peopleLabels || []),
          p.hasPeople ? 'people' : 'no-people',
          p.isRaw ? 'raw' : '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'newest') return b.timestamp - a.timestamp;
      if (sortBy === 'oldest') return a.timestamp - b.timestamp;
      if (sortBy === 'name') return a.filename.localeCompare(b.filename);
      if (sortBy === 'size') return b.fileSize - a.fileSize;
      return 0;
    });

    return sorted;
  }, [photos, activeTab, selectedAlbum, searchQuery, sortBy, duplicateClusters]);

  const handleImportFiles = useCallback(
    async (fileInput: FileList | File[]) => {
      if (isLocked) return;
      const files = Array.from(fileInput);
      if (files.length === 0) return;

      importAbortRef.current?.abort();
      const controller = new AbortController();
      importAbortRef.current = controller;

      const finalState = await runBatchedImport(files, {
        existingPhotos: photos,
        cryptoKey,
        targetAlbum: selectedAlbum !== 'all' ? selectedAlbum : undefined,
        signal: controller.signal,
        onProgress: (prog) => {
          setImportProgress(prog);
        },
        onBatchCommitted: (addedRecords) => {
          setImportedPhotos((prev) => [...addedRecords, ...prev]);
        },
      });

      refreshQuota();

      if (finalState.cancelled) {
        showToast(
          `Import cancelled (${finalState.added} added, ${finalState.skippedDuplicates} duplicates skipped).`
        );
      } else if (finalState.added > 0 || finalState.skippedDuplicates > 0) {
        const parts: string[] = [];
        if (finalState.added > 0) {
          parts.push(`Added ${finalState.added} photo${finalState.added === 1 ? '' : 's'}`);
        }
        if (finalState.skippedDuplicates > 0) {
          parts.push(
            `${finalState.skippedDuplicates} duplicate${finalState.skippedDuplicates === 1 ? '' : 's'} blocked`
          );
        }
        if (finalState.errors.length > 0) {
          parts.push(`${finalState.errors.length} failed`);
        }
        showToast(`${parts.join(' · ')}.`);
      } else if (finalState.errors.length > 0) {
        showToast(`Could not decode ${finalState.errors.length} selected file(s).`);
      }

      if (finalState.errors.length === 0) {
        setImportProgress(null);
      }
    },
    [isLocked, photos, cryptoKey, selectedAlbum, refreshQuota, showToast]
  );

  useEffect(() => {
    if (isLocked) return;
    let dragCounter = 0;
    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        dragCounter++;
        setIsDragOver(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDragLeave = () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setIsDragOver(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setIsDragOver(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void handleImportFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleImportFiles, isLocked]);

  const mutatePhotoMetadata = useCallback(
    (id: string, mutator: (target: PhotoRecord) => Partial<PhotoRecord>) => {
      const target = photos.find((p) => p.id === id);
      if (!target) return;
      const patch = mutator(target);

      if (target.isSeed) {
        setSeedOverrides((prev) => {
          const updated: Record<string, SeedOverride> = {
            ...prev,
            [id]: {
              ...prev[id],
              ...(patch.favorite !== undefined ? { favorite: patch.favorite } : {}),
              ...(patch.hasPeople !== undefined ? { hasPeople: patch.hasPeople } : {}),
              ...(patch.peopleCount !== undefined ? { peopleCount: patch.peopleCount } : {}),
              ...(patch.peopleLabels !== undefined ? { peopleLabels: patch.peopleLabels } : {}),
              ...(patch.detectionMethod !== undefined
                ? { detectionMethod: patch.detectionMethod }
                : {}),
              ...(patch.album !== undefined ? { album: patch.album } : {}),
              ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
            },
          };
          void saveSeedOverridesToDb(updated, cryptoKey);
          return updated;
        });
      } else {
        setImportedPhotos((prev) =>
          prev.map((item) => {
            if (item.id !== id) return item;
            const updated = { ...item, ...patch };
            void updatePhotoMetadataRecord(updated, cryptoKey);
            return updated;
          })
        );
      }
    },
    [photos, cryptoKey]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      mutatePhotoMetadata(id, (t) => ({ favorite: !t.favorite }));
    },
    [mutatePhotoMetadata]
  );

  const handleTogglePeople = useCallback(
    (id: string) => {
      mutatePhotoMetadata(id, (t) => {
        const nextHasPeople = !t.hasPeople;
        return {
          hasPeople: nextHasPeople,
          peopleCount: nextHasPeople ? Math.max(1, t.peopleCount || 1) : 0,
          detectionMethod: nextHasPeople
            ? 'Manual Correction (People Present)'
            : 'Manual Correction (No People)',
        };
      });
    },
    [mutatePhotoMetadata]
  );

  const handleUpdatePeopleLabels = useCallback(
    (id: string, labels: string[]) => {
      mutatePhotoMetadata(id, (t) => ({
        peopleLabels: labels,
        hasPeople: labels.length > 0 ? true : t.hasPeople,
        peopleCount: labels.length > 0 ? Math.max(labels.length, t.peopleCount) : t.peopleCount,
      }));
    },
    [mutatePhotoMetadata]
  );

  const handleUpdateTags = useCallback(
    (id: string, tags: string[]) => {
      mutatePhotoMetadata(id, () => ({ tags }));
    },
    [mutatePhotoMetadata]
  );

  const handleMoveToAlbum = useCallback(
    (id: string, albumName: string) => {
      mutatePhotoMetadata(id, () => ({ album: albumName }));
      showToast(`Moved photo to "${albumName}".`);
    },
    [mutatePhotoMetadata, showToast]
  );

  const handleCreateAlbum = useCallback(
    (name: string) => {
      const exists = availableAlbumNames.some((a) => a.toLowerCase() === name.toLowerCase());
      if (exists) {
        showToast(`Album "${name}" already exists.`);
        return;
      }
      const record: AlbumRecord = {
        id: `alb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setCustomAlbums((prev) => [...prev, record].sort((a, b) => a.name.localeCompare(b.name)));
      void saveAlbumToDb(record, cryptoKey);
      showToast(`Created album "${name}".`);
    },
    [availableAlbumNames, cryptoKey, showToast]
  );

  const handleRenameAlbum = useCallback(
    (album: AlbumRecord, newName: string) => {
      const updatedAlbum: AlbumRecord = { ...album, name: newName, updatedAt: Date.now() };
      setCustomAlbums((prev) =>
        prev
          .map((a) => (a.id === album.id ? updatedAlbum : a))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      void saveAlbumToDb(updatedAlbum, cryptoKey);

      for (const p of photos) {
        if (p.album === album.name) {
          mutatePhotoMetadata(p.id, () => ({ album: newName }));
        }
      }
      if (selectedAlbum === album.name) {
        setSelectedAlbum(newName);
      }
      showToast(`Renamed album to "${newName}".`);
    },
    [cryptoKey, photos, mutatePhotoMetadata, selectedAlbum, showToast]
  );

  const handleDeleteAlbum = useCallback(
    (album: AlbumRecord) => {
      setCustomAlbums((prev) => prev.filter((a) => a.id !== album.id));
      void deleteAlbumFromDb(album.id);
      for (const p of photos) {
        if (p.album === album.name) {
          mutatePhotoMetadata(p.id, () => ({ album: 'Local Imports' }));
        }
      }
      if (selectedAlbum === album.name) {
        setSelectedAlbum('all');
      }
      showToast(`Deleted album "${album.name}". Photos kept in Library.`);
    },
    [photos, mutatePhotoMetadata, selectedAlbum, showToast]
  );

  useEffect(() => {
    if (!selectionMode) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !pendingDeleteIds &&
        !resetModalOpen &&
        !activePhotoId &&
        !vaultModalOpen &&
        !compareModalOpen
      ) {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [selectionMode, pendingDeleteIds, resetModalOpen, activePhotoId, vaultModalOpen, compareModalOpen]);

  const handleToggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => {
      if (prev) setSelectedIds(new Set());
      return !prev;
    });
  }, []);

  const handleToggleSelectPhoto = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allFilteredSelected =
    filteredPhotos.length > 0 && filteredPhotos.every((p) => selectedIds.has(p.id));

  const handleToggleSelectAll = useCallback(() => {
    if (filteredPhotos.length === 0) return;
    setSelectedIds((prev) => {
      const allSelected = filteredPhotos.every((p) => prev.has(p.id));
      return allSelected ? new Set() : new Set(filteredPhotos.map((p) => p.id));
    });
  }, [filteredPhotos]);

  const handleMoveSelectedToAlbum = useCallback(
    (albumName: string) => {
      const ids = Array.from(selectedIds);
      if (ids.length === 0) return;
      for (const id of ids) {
        mutatePhotoMetadata(id, () => ({ album: albumName }));
      }
      setSelectionMode(false);
      setSelectedIds(new Set());
      showToast(`Moved ${ids.length} photo${ids.length === 1 ? '' : 's'} to "${albumName}".`);
    },
    [selectedIds, mutatePhotoMetadata, showToast]
  );

  const handleRequestDeletePhoto = useCallback((id: string) => {
    setPendingDeleteIds([id]);
  }, []);

  const handleRequestDeleteSelected = useCallback(() => {
    const ids = filteredPhotos.filter((p) => selectedIds.has(p.id)).map((p) => p.id);
    if (ids.length > 0) setPendingDeleteIds(ids);
  }, [filteredPhotos, selectedIds]);

  const handleDownloadSelected = useCallback(async () => {
    const targets = filteredPhotos.filter((p) => selectedIds.has(p.id));
    if (targets.length === 0) return;

    for (let idx = 0; idx < targets.length; idx++) {
      const photo = targets[idx];
      const blob = await loadOriginalBlobForPhoto(photo, cryptoKey);
      const url = blob ? URL.createObjectURL(blob) : photo.fullUrl || photo.thumbnailUrl;
      if (!url) continue;
      const link = document.createElement('a');
      link.href = url;
      link.download = photo.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (blob) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
      await new Promise((r) => window.setTimeout(r, 120));
    }

    showToast(
      targets.length === 1
        ? `Downloading ${targets[0].filename}.`
        : `Downloading ${targets.length} photos.`
    );
  }, [filteredPhotos, selectedIds, cryptoKey, showToast]);

  const executeDeleteIds = useCallback(
    async (idsToDelete: string[]) => {
      const idSet = new Set(idsToDelete);
      const targets = photos.filter((p) => idSet.has(p.id));
      if (targets.length === 0) return;

      if (activePhotoId && idSet.has(activePhotoId)) {
        const surviving = filteredPhotos.filter((p) => !idSet.has(p.id));
        if (surviving.length === 0) {
          setActivePhotoId(null);
        } else {
          const currentIdx = filteredPhotos.findIndex((p) => p.id === activePhotoId);
          const nextAfter = filteredPhotos.slice(currentIdx + 1).find((p) => !idSet.has(p.id));
          setActivePhotoId((nextAfter || surviving[surviving.length - 1]).id);
        }
      }

      const prevOverrides = { ...seedOverrides };
      const deletedImported: UndoSnapshot['deletedImported'] = [];

      const seedTargets = targets.filter((p) => p.isSeed);
      const importedTargets = targets.filter((p) => !p.isSeed);

      for (const imp of importedTargets) {
        const origBlob = await loadOriginalBlobForPhoto(imp, cryptoKey);
        deletedImported.push({ record: imp, origBlob });
      }

      if (seedTargets.length > 0) {
        setSeedOverrides((prev) => {
          const updated = { ...prev };
          for (const seed of seedTargets) {
            updated[seed.id] = { ...updated[seed.id], deleted: true };
          }
          void saveSeedOverridesToDb(updated, cryptoKey);
          return updated;
        });
      }

      if (importedTargets.length > 0) {
        const importedIdSet = new Set(importedTargets.map((i) => i.id));
        setImportedPhotos((prev) => prev.filter((item) => !importedIdSet.has(item.id)));
        await deleteImportedPhotosFromVault(importedTargets.map((i) => i.id));
      }

      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of idSet) next.delete(id);
        return next;
      });
      if (selectionMode) setSelectionMode(false);
      refreshQuota();

      const label =
        targets.length === 1
          ? `Deleted ${targets[0].filename}.`
          : `Deleted ${targets.length} photos.`;
      setUndoSnapshot({ label, prevOverrides, deletedImported });
      showToast(label, true);
    },
    [
      photos,
      filteredPhotos,
      activePhotoId,
      seedOverrides,
      cryptoKey,
      selectionMode,
      refreshQuota,
      showToast,
    ]
  );

  const handleConfirmDelete = useCallback(() => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) return;
    const ids = [...pendingDeleteIds];
    setPendingDeleteIds(null);
    void executeDeleteIds(ids);
  }, [pendingDeleteIds, executeDeleteIds]);

  const handleUndoDelete = useCallback(async () => {
    if (!undoSnapshot) return;
    const snap = undoSnapshot;
    setUndoSnapshot(null);

    setSeedOverrides(snap.prevOverrides);
    await saveSeedOverridesToDb(snap.prevOverrides, cryptoKey);

    if (snap.deletedImported.length > 0) {
      for (const item of snap.deletedImported) {
        await saveImportedPhotoRecord(
          item.record,
          item.origBlob || undefined,
          item.origBlob || undefined,
          cryptoKey
        );
      }
      setImportedPhotos((prev) => [...snap.deletedImported.map((d) => d.record), ...prev]);
    }
    refreshQuota();
    showToast('Restored deleted photo(s).');
  }, [undoSnapshot, cryptoKey, refreshQuota, showToast]);

  const handleRestoreSamplesOnly = useCallback(async () => {
    const cleanedOverrides: Record<string, SeedOverride> = {};
    for (const [key, val] of Object.entries(seedOverrides)) {
      const { deleted: _removed, ...rest } = val;
      if (Object.keys(rest).length > 0) {
        cleanedOverrides[key] = rest;
      }
    }
    setSeedOverrides(cleanedOverrides);
    await saveSeedOverridesToDb(cleanedOverrides, cryptoKey);
    showToast(`Restored ${SEED_PHOTOS.length} original sample photos.`);
  }, [seedOverrides, cryptoKey, showToast]);

  const handleDeleteAllLocalData = useCallback(async () => {
    await deleteAllLocalData();
    setCryptoKey(null);
    setEncryptionEnabled(false);
    setSeedOverrides({});
    setImportedPhotos([]);
    setCustomAlbums([]);
    setActivePhotoId(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setVaultHydrated(true);
    refreshQuota();
  }, [refreshQuota]);

  const activeIndex = useMemo(
    () => (activePhotoId ? filteredPhotos.findIndex((p) => p.id === activePhotoId) : -1),
    [filteredPhotos, activePhotoId]
  );

  const activePhoto = activeIndex >= 0 ? filteredPhotos[activeIndex] : null;

  const handlePrevLightbox = useCallback(() => {
    if (filteredPhotos.length === 0 || activeIndex < 0) return;
    const prevIdx = (activeIndex - 1 + filteredPhotos.length) % filteredPhotos.length;
    setActivePhotoId(filteredPhotos[prevIdx].id);
  }, [filteredPhotos, activeIndex]);

  const handleNextLightbox = useCallback(() => {
    if (filteredPhotos.length === 0 || activeIndex < 0) return;
    const nextIdx = (activeIndex + 1) % filteredPhotos.length;
    setActivePhotoId(filteredPhotos[nextIdx].id);
  }, [filteredPhotos, activeIndex]);

  const collectionTitle =
    selectedAlbum !== 'all'
      ? selectedAlbum
      : activeTab === 'favorites'
        ? 'Favorites'
        : activeTab === 'no-people'
          ? 'No People'
          : activeTab === 'raw'
            ? 'RAW Originals'
            : activeTab === 'duplicates'
              ? 'Duplicates'
              : 'All Photos';

  if (isLocked) {
    return (
      <VaultLockScreen
        onUnlocked={(key) => {
          setCryptoKey(key);
        }}
        onResetVault={async () => {
          await handleDeleteAllLocalData();
          showToast('Local encrypted vault reset.');
        }}
      />
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-white text-[#1D1D1F] transition-colors duration-200 dark:bg-black dark:text-[#F5F5F7]">
      <Sidebar
        activeTab={activeTab}
        selectedAlbum={selectedAlbum}
        onSelectCollection={(tab, album) => {
          setActiveTab(tab);
          setSelectedAlbum(album);
          setSelectionMode(false);
          setSelectedIds(new Set());
        }}
        counts={counts}
        albums={albums}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onExportHtml={() => {
          void exportFixedStandaloneHtml(photos, cryptoKey).then(() => {
            showToast('Saved self-contained offline HTML.');
          });
        }}
        onOpenVaultModal={() => setVaultModalOpen(true)}
        quotaInfo={quotaInfo}
        encryptionEnabled={encryptionEnabled}
        onCreateAlbum={handleCreateAlbum}
        onRenameAlbum={handleRenameAlbum}
        onDeleteAlbum={handleDeleteAlbum}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          title={collectionTitle}
          count={filteredPhotos.length}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortBy={sortBy}
          onSortChange={setSortBy}
          layout={layout}
          onToggleLayout={handleToggleLayout}
          gridZoom={gridZoom}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          isImporting={Boolean(importProgress?.running)}
          selectionMode={selectionMode}
          selectedCount={selectedIds.size}
          allSelected={allFilteredSelected}
          availableAlbumNames={availableAlbumNames}
          onToggleSelectionMode={handleToggleSelectionMode}
          onToggleSelectAll={handleToggleSelectAll}
          onMoveSelectedToAlbum={handleMoveSelectedToAlbum}
          onDownloadSelected={() => {
            void handleDownloadSelected();
          }}
          onRequestDeleteSelected={handleRequestDeleteSelected}
          onFilesSelected={(files) => {
            void handleImportFiles(files);
          }}
          onOpenVaultModal={() => setVaultModalOpen(true)}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Storage Quota Warning Banner (>= 80%) */}
          {quotaInfo.percentUsed >= 80 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FF9500]/30 bg-[#FF9500]/12 px-4 py-2 text-xs text-[#9A5B00] dark:text-[#FFD60A]">
              <span className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Browser storage is {quotaInfo.percentUsed.toFixed(0)}% full. Export a ZIP backup
                and remove duplicates.
              </span>
              <button
                type="button"
                onClick={() => setVaultModalOpen(true)}
                className="font-semibold underline"
              >
                Open Vault
              </button>
            </div>
          )}

          {/* Batched Import Progress & Error Summary */}
          {importProgress && (
            <div className="border-b border-[#E5E5EA] bg-[#F5F5F7]/90 px-4 py-2.5 text-xs dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/90">
              {importProgress.running ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span className="truncate">
                        Processing {importProgress.processed} of {importProgress.total} ·{' '}
                        {importProgress.currentFilename}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                        {Math.round((importProgress.processed / Math.max(1, importProgress.total)) * 100)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#2C2C2E]">
                      <div
                        className="h-full bg-[#007AFF] transition-all dark:bg-[#0A84FF]"
                        style={{
                          width: `${(importProgress.processed / Math.max(1, importProgress.total)) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => importAbortRef.current?.abort()}
                    className="min-h-[36px] rounded-lg border border-[#E5E5EA] bg-white px-3 font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  >
                    Cancel
                  </button>
                </div>
              ) : importProgress.errors.length > 0 ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-semibold text-[#D70015] dark:text-[#FF6961]">
                      {importProgress.errors.length} file
                      {importProgress.errors.length === 1 ? '' : 's'} could not be decoded locally:
                    </div>
                    <ul className="space-y-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      {importProgress.errors.slice(0, 4).map((err, i) => (
                        <li key={`${err.filename}-${i}`}>
                          <strong>{err.filename}</strong>: {err.reason}
                        </li>
                      ))}
                      {importProgress.errors.length > 4 && (
                        <li>And {importProgress.errors.length - 4} more…</li>
                      )}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportProgress(null)}
                    aria-label="Dismiss import error report"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/5 dark:text-[#98989D]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {/* Duplicates Threshold & Side-by-Side Compare Toolbar */}
          {activeTab === 'duplicates' && selectedAlbum === 'all' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5EA] bg-[#F5F5F7]/75 px-4 py-2.5 text-xs dark:border-[#2C2C2E] dark:bg-[#141416]/85">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1.5 font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                  <Copy className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
                  <span>dHash Threshold: Δ ≤ {dupThreshold}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={dupThreshold}
                  onChange={(e) => setDupThreshold(Number(e.target.value))}
                  aria-label="Duplicate perceptual hash distance threshold"
                  className="h-2 w-32 accent-[#007AFF] sm:w-40"
                />
              </div>

              <button
                type="button"
                onClick={() => setCompareModalOpen(true)}
                className="min-h-[40px] rounded-lg bg-[#007AFF] px-3.5 text-xs font-medium text-white hover:bg-[#0066D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:bg-[#0A84FF]"
              >
                Compare Side-by-Side ({counts.duplicates})
              </button>
            </div>
          )}

          {!vaultHydrated ? (
            <div className="flex flex-1 items-center justify-center p-8 text-xs text-[#6E6E73] dark:text-[#98989D]">
              Decrypting and loading local library…
            </div>
          ) : filteredPhotos.length > 0 ? (
            <VirtualizedPhotoGrid
              photos={filteredPhotos}
              duplicateClusters={duplicateClusters}
              gridZoom={gridZoom}
              layout={layout}
              selectionMode={selectionMode}
              selectedIds={selectedIds}
              cryptoKey={cryptoKey}
              onOpen={setActivePhotoId}
              onToggleSelect={handleToggleSelectPhoto}
              onToggleFavorite={handleToggleFavorite}
              onRequestDelete={handleRequestDeletePhoto}
              footerSummary={`${filteredPhotos.length} ${
                filteredPhotos.length === 1 ? 'Photo' : 'Photos'
              } · ${counts.favorites} Favorites · ${counts.raw} RAW · 100% Local · Zero Network Egress`}
            />
          ) : (
            /* Accessible Empty / Zero-Photos Onboarding State */
            <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-16 text-center">
              <div className="w-full max-w-md rounded-2xl border-2 border-dashed border-[#D1D1D6] bg-[#F5F5F7]/70 p-8 dark:border-[#3A3A3C] dark:bg-[#1C1C1E]/60">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#007AFF]/12 text-[#0066D6] dark:bg-[#0A84FF]/15 dark:text-[#389BFF]">
                  <ImagePlus className="h-6 w-6" />
                </div>

                <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#0066D6] dark:text-[#389BFF]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>100% Local</span>
                </div>

                <h2 className="mt-1 font-display text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {photos.length === 0 ? 'Your Private Archive is Empty' : 'No Matching Photos'}
                </h2>

                <p className="mt-2 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                  {photos.length === 0
                    ? 'Drag and drop photos anywhere here or add files from your device. Photos never leave your device.'
                    : 'Try clearing your search or choosing another filter in the sidebar.'}
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                  {photos.length === 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => emptyFileInputRef.current?.click()}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#007AFF] px-4 text-xs font-medium text-white hover:bg-[#0066D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:bg-[#0A84FF]"
                      >
                        <Upload className="h-4 w-4" />
                        <span>Add photos</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRestoreSamplesOnly()}
                        className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-white px-4 text-xs font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                      >
                        Restore Sample Photos
                      </button>
                      <input
                        ref={emptyFileInputRef}
                        type="file"
                        multiple
                        accept="image/*,.heic,.heif,.arw,.cr2,.cr3,.nef,.dng,.raf"
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            void handleImportFiles(e.target.files);
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('all');
                        setSelectedAlbum('all');
                        setSearchQuery('');
                      }}
                      className="min-h-[44px] rounded-xl bg-[#007AFF] px-4 text-xs font-medium text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
                    >
                      Show All Photos
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Drag & Drop Overlay */}
      {isDragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-white/80 p-6 backdrop-blur-md dark:bg-black/80">
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#007AFF] bg-white/95 px-12 py-14 text-center shadow-2xl dark:border-[#0A84FF] dark:bg-[#1C1C1E]/95">
            <Upload className="h-9 w-9 text-[#007AFF] dark:text-[#0A84FF]" />
            <p className="mt-3 font-display text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Drop to Add to Gallery
            </p>
            <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
              100% local · Photos never leave your device
            </p>
          </div>
        </div>
      )}

      <OfflineIndicator />

      {/* Non-blocking Toast HUD with optional Undo */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-3 rounded-xl border border-[#E5E5EA] bg-[#F5F5F7]/95 px-4 py-2.5 text-xs font-medium text-[#1D1D1F] shadow-lg backdrop-blur-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95 dark:text-[#F5F5F7]"
        >
          <span>{toastMessage}</span>
          {undoSnapshot && (
            <button
              type="button"
              onClick={() => void handleUndoDelete()}
              className="rounded-md bg-[#007AFF] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
            >
              Undo
            </button>
          )}
        </div>
      )}

      <Lightbox
        photo={activePhoto}
        photos={filteredPhotos}
        currentIndex={activeIndex}
        albums={customAlbums}
        availableAlbumNames={availableAlbumNames}
        duplicateInfo={activePhoto ? duplicateClusters.get(activePhoto.id) : undefined}
        cryptoKey={cryptoKey}
        onSelectPhoto={setActivePhotoId}
        onClose={() => setActivePhotoId(null)}
        onPrev={handlePrevLightbox}
        onNext={handleNextLightbox}
        onToggleFavorite={handleToggleFavorite}
        onTogglePeople={handleTogglePeople}
        onUpdatePeopleLabels={handleUpdatePeopleLabels}
        onUpdateTags={handleUpdateTags}
        onMoveToAlbum={handleMoveToAlbum}
        onDelete={handleRequestDeletePhoto}
        disableShortcuts={Boolean(
          pendingDeleteIds || resetModalOpen || vaultModalOpen || compareModalOpen
        )}
      />

      <DuplicatesCompareModal
        open={compareModalOpen}
        onClose={() => setCompareModalOpen(false)}
        photos={photos}
        threshold={dupThreshold}
        cryptoKey={cryptoKey}
        onDeletePhotoConfirmed={(id) => {
          void executeDeleteIds([id]);
        }}
      />

      <VaultSecurityModal
        open={vaultModalOpen}
        onClose={() => setVaultModalOpen(false)}
        quotaInfo={quotaInfo}
        onRefreshQuota={refreshQuota}
        cryptoKey={cryptoKey}
        encryptionEnabled={encryptionEnabled}
        onEncryptionChanged={async (newKey, lockNow) => {
          clearAllPhotoObjectUrls();
          if (lockNow) {
            setCryptoKey(null);
            setEncryptionEnabled(true);
            setImportedPhotos([]);
            setSeedOverrides({});
            setCustomAlbums([]);
            setVaultHydrated(false);
            return;
          }
          setCryptoKey(newKey);
          setEncryptionEnabled(Boolean(newKey));
          await hydrateVaultFromStorage(newKey);
        }}
        importedPhotos={importedPhotos}
        albums={customAlbums}
        seedOverrides={seedOverrides}
        onBackupRestored={(res) => {
          setImportedPhotos(res.importedPhotos);
          setCustomAlbums(res.albums);
          setSeedOverrides(res.seedOverrides);
          clearAllPhotoObjectUrls();
        }}
        onDeleteAllLocalData={handleDeleteAllLocalData}
        onNotify={(msg) => showToast(msg)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteIds && pendingDeleteIds.length > 0)}
        title={
          pendingDeleteIds && pendingDeleteIds.length > 1
            ? `Delete ${pendingDeleteIds.length} Photos?`
            : 'Delete Photo?'
        }
        description={
          pendingDeleteIds && pendingDeleteIds.length > 1
            ? `This removes the ${pendingDeleteIds.length} selected photos from your local Gallery storage.`
            : 'This removes the selected photo from your local Gallery storage.'
        }
        confirmLabel={
          pendingDeleteIds && pendingDeleteIds.length > 1
            ? `Delete ${pendingDeleteIds.length} Photos`
            : 'Delete Photo'
        }
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteIds(null)}
      />

      <ConfirmModal
        open={resetModalOpen}
        title="Delete All Local Data?"
        description="This permanently erases all local photos, thumbnails, albums, and encryption keys from this browser."
        confirmLabel="Delete All Local Data"
        destructive
        onConfirm={() => {
          setResetModalOpen(false);
          void handleDeleteAllLocalData().then(() => {
            showToast('Deleted all local Gallery data.');
          });
        }}
        onCancel={() => setResetModalOpen(false)}
      />
    </div>
  );
}
