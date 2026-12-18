import {
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  ImageOff,
  Info,
  Plus,
  RotateCcw,
  Trash2,
  UserCheck,
  UserX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AlbumRecord, DuplicateGroup, PhotoRecord } from '../types/photo';
import { formatFileSize, formatShotDate } from '../utils/imageAnalyzer';
import {
  loadOriginalBlobForPhoto,
  resolvePhotoFullUrl,
  resolvePhotoThumbnailUrl,
} from '../utils/vaultStorage';

interface LightboxProps {
  photo: PhotoRecord | null;
  photos: PhotoRecord[];
  currentIndex: number;
  albums: AlbumRecord[];
  availableAlbumNames: string[];
  duplicateInfo?: DuplicateGroup;
  cryptoKey: CryptoKey | null;
  onSelectPhoto: (id: string) => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (id: string) => void;
  onTogglePeople: (id: string) => void;
  onUpdatePeopleLabels: (id: string, labels: string[]) => void;
  onUpdateTags: (id: string, tags: string[]) => void;
  onMoveToAlbum: (id: string, albumName: string) => void;
  onDelete: (id: string) => void;
  disableShortcuts?: boolean;
}

export function Lightbox({
  photo,
  photos,
  currentIndex,
  availableAlbumNames,
  duplicateInfo,
  cryptoKey,
  onSelectPhoto,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onTogglePeople,
  onUpdatePeopleLabels,
  onUpdateTags,
  onMoveToAlbum,
  onDelete,
  disableShortcuts = false,
}: LightboxProps) {
  const [imgError, setImgError] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [fullSrc, setFullSrc] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [newTagInput, setNewTagInput] = useState('');
  const [newPersonInput, setNewPersonInput] = useState('');

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const activeThumbRef = useRef<HTMLButtonElement>(null);
  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    startDist: number;
    startZoom: number;
    panStartX: number;
    panStartY: number;
    lastTap: number;
    isPinch: boolean;
  }>({
    startX: 0,
    startY: 0,
    startDist: 0,
    startZoom: 1,
    panStartX: 0,
    panStartY: 0,
    lastTap: 0,
    isPinch: false,
  });

  useEffect(() => {
    if (!photo) return;
    const prevActive = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();
    return () => {
      prevActive?.focus?.();
    };
  }, [Boolean(photo)]);

  useEffect(() => {
    setImgError(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setNewTagInput('');
    setNewPersonInput('');

    if (!photo) {
      setFullSrc('');
      return;
    }

    if (photo.isSeed) {
      setFullSrc(photo.fullUrl || photo.thumbnailUrl);
    } else {
      let active = true;
      void resolvePhotoFullUrl(photo, cryptoKey).then((url) => {
        if (active && url) setFullSrc(url);
      });
      return () => {
        active = false;
      };
    }

    activeThumbRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [photo?.id, cryptoKey]);

  useEffect(() => {
    if (!photo || disableShortcuts) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (zoom > 1) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        } else {
          onClose();
        }
        return;
      }

      if (isTyping) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onToggleFavorite(photo.id);
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setShowInfo((prev) => !prev);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onDelete(photo.id);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.5).toFixed(2)));
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [photo, disableShortcuts, zoom, onClose, onPrev, onNext, onToggleFavorite, onDelete]);

  if (!photo) return null;

  const totalCount = photos.length;
  const visibleFilmstripPhotos =
    totalCount <= 35
      ? photos
      : photos.slice(Math.max(0, currentIndex - 15), Math.min(totalCount, currentIndex + 16));

  const handleDownload = async () => {
    const blob = await loadOriginalBlobForPhoto(photo, cryptoKey);
    if (blob) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = photo.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      return;
    }
    const src = fullSrc || photo.fullUrl || photo.thumbnailUrl;
    if (!src) return;
    const link = document.createElement('a');
    link.href = src;
    link.download = photo.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchStateRef.current.isPinch = true;
      touchStateRef.current.startDist = Math.hypot(dx, dy);
      touchStateRef.current.startZoom = zoom;
    } else if (e.touches.length === 1) {
      touchStateRef.current.isPinch = false;
      touchStateRef.current.startX = e.touches[0].clientX;
      touchStateRef.current.startY = e.touches[0].clientY;
      touchStateRef.current.panStartX = pan.x;
      touchStateRef.current.panStartY = pan.y;

      const now = Date.now();
      if (now - touchStateRef.current.lastTap < 280) {
        if (zoom > 1) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        } else {
          setZoom(2.2);
        }
      }
      touchStateRef.current.lastTap = now;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchStateRef.current.isPinch) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (touchStateRef.current.startDist > 0) {
        const nextZoom = Math.min(
          4,
          Math.max(1, touchStateRef.current.startZoom * (dist / touchStateRef.current.startDist))
        );
        setZoom(nextZoom);
        if (nextZoom <= 1.02) setPan({ x: 0, y: 0 });
      }
    } else if (e.touches.length === 1 && zoom > 1) {
      const dx = e.touches[0].clientX - touchStateRef.current.startX;
      const dy = e.touches[0].clientY - touchStateRef.current.startY;
      setPan({
        x: touchStateRef.current.panStartX + dx,
        y: touchStateRef.current.panStartY + dy,
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStateRef.current.isPinch && zoom <= 1.05 && e.changedTouches.length === 1) {
      const dx = e.changedTouches[0].clientX - touchStateRef.current.startX;
      const dy = e.changedTouches[0].clientY - touchStateRef.current.startY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4 && totalCount > 1) {
        if (dx > 0) onPrev();
        else onNext();
      }
    }
    if (e.touches.length < 2) {
      touchStateRef.current.isPinch = false;
    }
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTagInput.trim().toLowerCase();
    if (!cleaned) return;
    if (!photo.tags.includes(cleaned)) {
      onUpdateTags(photo.id, [...photo.tags, cleaned]);
    }
    setNewTagInput('');
  };

  const handleAddPersonLabel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPersonInput.trim();
    if (!cleaned) return;
    const current = photo.peopleLabels || [];
    if (!current.includes(cleaned)) {
      onUpdatePeopleLabels(photo.id, [...current, cleaned]);
    }
    setNewPersonInput('');
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Inspecting ${photo.filename}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col bg-white transition-colors duration-200 dark:bg-black"
    >
      {/* Top Viewer Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-2 border-b border-[#E5E5EA] bg-[#F5F5F7]/90 px-2.5 py-2 backdrop-blur-xl sm:px-4 dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/90"
      >
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#0066D6] transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[36px] dark:text-[#389BFF] dark:hover:bg-white/10"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Library</span>
        </button>

        <div className="min-w-0 text-center">
          <div className="truncate text-xs font-semibold text-[#1D1D1F] sm:text-sm dark:text-[#F5F5F7]">
            {photo.location || photo.filename}
          </div>
          <div className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            {formatShotDate(photo.timestamp)}
            {totalCount > 0 ? ` · ${currentIndex + 1} of ${totalCount}` : ''}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
            aria-label="Zoom in photo"
            title="Zoom in (+)"
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:flex dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          {zoom > 1 && (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label="Reset zoom"
              title="Reset zoom (0)"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#007AFF] hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[36px] sm:min-w-[36px] dark:text-[#0A84FF] dark:hover:bg-white/10"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleFavorite(photo.id)}
            aria-label={photo.favorite ? 'Remove favorite' : 'Favorite photo'}
            aria-pressed={photo.favorite}
            title="Favorite (F)"
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[36px] sm:min-w-[36px] ${
              photo.favorite
                ? 'bg-[#FF3B30]/12 text-[#D70015] dark:bg-[#FF453A]/15 dark:text-[#FF6961]'
                : 'text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white'
            }`}
          >
            <Heart className={`h-4 w-4 ${photo.favorite ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onTogglePeople(photo.id)}
            title={
              photo.hasPeople
                ? 'Has People (click to mark No People)'
                : 'No People (click to mark Has People)'
            }
            className={`hidden h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:inline-flex ${
              photo.hasPeople
                ? 'bg-black/5 text-[#1D1D1F] hover:bg-black/10 dark:bg-white/10 dark:text-[#F5F5F7] dark:hover:bg-white/15'
                : 'bg-emerald-500/12 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300'
            }`}
          >
            {photo.hasPeople ? (
              <>
                <UserCheck className="h-3.5 w-3.5" />
                <span>People</span>
              </>
            ) : (
              <>
                <UserX className="h-3.5 w-3.5" />
                <span>No People</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowInfo((prev) => !prev)}
            aria-pressed={showInfo}
            aria-label="Toggle photo info"
            title="Info (I)"
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[36px] sm:min-w-[36px] ${
              showInfo
                ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                : 'text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white'
            }`}
          >
            <Info className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleDownload()}
            aria-label="Download photo"
            title="Save original"
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-[#6E6E73] transition-colors hover:bg-black/5 hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:flex dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(photo.id)}
            aria-label="Delete photo"
            title="Delete (Backspace)"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#6E6E73] transition-colors hover:bg-red-500/10 hover:text-[#D70015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B30] sm:min-h-[36px] sm:min-w-[36px] dark:text-[#98989D] dark:hover:text-[#FF6961]"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Viewer + Inspector */}
      <div className="relative flex flex-1 overflow-hidden">
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="relative flex flex-1 touch-none items-center justify-center overflow-hidden px-4 py-4 md:px-14"
        >
          {totalCount > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPrev();
              }}
              aria-label="Previous photo"
              className="absolute left-2 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-[#E5E5EA] bg-white/90 text-[#1D1D1F] shadow-sm backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:left-5 sm:h-10 sm:w-10 dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/90 dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-full max-w-full items-center justify-center"
          >
            {!imgError && fullSrc ? (
              <img
                src={fullSrc}
                alt={photo.filename}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
                className="max-h-[70vh] max-w-full select-none object-contain transition-transform duration-150 motion-reduce:transition-none"
              />
            ) : imgError ? (
              <div className="flex h-64 w-80 flex-col items-center justify-center gap-2 rounded-xl bg-[#F5F5F7] text-center dark:bg-[#1C1C1E]">
                <ImageOff className="h-8 w-8 text-[#6E6E73]" />
                <p className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                  Unable to load full-resolution image
                </p>
              </div>
            ) : (
              <div className="h-64 w-64 animate-pulse rounded-xl bg-[#F2F2F7] motion-reduce:animate-none dark:bg-[#1C1C1E]" />
            )}
          </div>

          {totalCount > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNext();
              }}
              aria-label="Next photo"
              className="absolute right-2 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-[#E5E5EA] bg-white/90 text-[#1D1D1F] shadow-sm backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:right-5 sm:h-10 sm:w-10 dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/90 dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Info Inspector Panel */}
        {showInfo && (
          <aside
            onClick={(e) => e.stopPropagation()}
            aria-label="Photo metadata inspector"
            className="absolute inset-y-3 right-3 z-20 w-72 overflow-y-auto rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7]/95 p-4 shadow-xl backdrop-blur-xl md:static md:inset-auto md:h-full md:w-80 md:rounded-none md:border-y-0 md:border-r-0 md:border-l md:shadow-none dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95"
          >
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-3 dark:border-[#2C2C2E]">
              <h3 className="text-xs font-semibold tracking-wide text-[#1D1D1F] dark:text-[#F5F5F7]">
                Info & Labels
              </h3>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                aria-label="Close info panel"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-[#6E6E73] hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:text-[#98989D] dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div>
                <div className="break-all font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {photo.filename}
                </div>
                <div className="mt-0.5 text-[#6E6E73] dark:text-[#98989D]">
                  {formatShotDate(photo.timestamp)}
                </div>
              </div>

              {/* Mobile quick actions inside inspector */}
              <div className="flex flex-wrap gap-2 sm:hidden">
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E5E5EA] bg-white px-3 font-medium text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[#E5E5EA] bg-white px-3 font-medium text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  {zoom > 1 ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                  <span>{zoom > 1 ? '1x' : '2x'}</span>
                </button>
              </div>

              {/* Album Assignment */}
              <div>
                <label
                  htmlFor="inspector-album-select"
                  className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]"
                >
                  Album
                </label>
                <select
                  id="inspector-album-select"
                  value={photo.album}
                  onChange={(e) => onMoveToAlbum(photo.id, e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E5E5EA] bg-white px-2.5 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  {Array.from(new Set([...availableAlbumNames, photo.album, 'Local Imports'])).map(
                    (name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    )
                  )}
                </select>
              </div>

              {/* Camera & EXIF Card (Truthful) */}
              <div className="rounded-xl border border-[#E5E5EA] bg-white p-3 dark:border-[#2C2C2E] dark:bg-[#2C2C2E]/60">
                <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {photo.camera || 'No EXIF camera metadata'}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  {photo.iso || 'Exposure / ISO not recorded'}
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-[#E5E5EA] pt-2 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:border-[#3A3A3C] dark:text-[#98989D]">
                  <span>
                    {photo.width} × {photo.height}
                  </span>
                  <span>
                    {formatFileSize(photo.fileSize)}
                    {photo.isRaw ? ' · RAW' : ''}
                  </span>
                </div>
              </div>

              {/* Location & People */}
              <div className="space-y-3 border-t border-[#E5E5EA] pt-3 dark:border-[#2C2C2E]">
                <div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">Location</div>
                  <div className="mt-0.5 text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {photo.location || 'No GPS EXIF recorded'}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">People</div>
                    <div className="mt-0.5 text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {photo.hasPeople
                        ? `${photo.peopleCount || 1} detected`
                        : 'No people detected'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTogglePeople(photo.id)}
                    className="min-h-[36px] rounded-md bg-[#007AFF]/12 px-3 text-[11px] font-medium text-[#0066D6] hover:bg-[#007AFF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#389BFF]"
                  >
                    Switch
                  </button>
                </div>

                {/* Editable People Labels */}
                <div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    People Labels
                  </div>
                  {(photo.peopleLabels || []).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(photo.peopleLabels || []).map((person) => (
                        <button
                          key={person}
                          type="button"
                          onClick={() =>
                            onUpdatePeopleLabels(
                              photo.id,
                              (photo.peopleLabels || []).filter((p) => p !== person)
                            )
                          }
                          aria-label={`Remove person label ${person}`}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#E5E5EA] bg-white px-2 text-[11px] text-[#1D1D1F] hover:border-[#FF3B30] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                        >
                          <span>{person}</span>
                          <X className="h-3 w-3 opacity-60" />
                        </button>
                      ))}
                    </div>
                  )}
                  <form onSubmit={handleAddPersonLabel} className="mt-1.5 flex gap-1.5">
                    <input
                      type="text"
                      value={newPersonInput}
                      onChange={(e) => setNewPersonInput(e.target.value)}
                      placeholder="Add person name…"
                      aria-label="Add person name"
                      className="min-h-[36px] flex-1 rounded-lg border border-[#E5E5EA] bg-white px-2.5 text-[11px] text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                    />
                    <button
                      type="submit"
                      aria-label="Save person label"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#007AFF] text-white dark:bg-[#0A84FF]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>

                <div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    Detection Method
                  </div>
                  <div className="mt-0.5 text-[#6E6E73] dark:text-[#98989D]">
                    {photo.detectionMethod}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    Perceptual dHash
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#0066D6] dark:text-[#389BFF]">
                    {photo.dHash}
                    {duplicateInfo ? ` (${duplicateInfo.photoIds.length - 1} similar)` : ''}
                  </div>
                </div>

                {/* Editable Keywords / Tags */}
                <div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">Keywords</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {photo.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          onUpdateTags(
                            photo.id,
                            photo.tags.filter((t) => t !== tag)
                          )
                        }
                        aria-label={`Remove tag ${tag}`}
                        className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#E5E5EA] bg-white px-2 text-[11px] text-[#6E6E73] hover:border-[#FF3B30] hover:text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                      >
                        <span>{tag}</span>
                        <X className="h-3 w-3 opacity-60" />
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleAddTag} className="mt-1.5 flex gap-1.5">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      placeholder="Add tag…"
                      aria-label="Add keyword tag"
                      className="min-h-[36px] flex-1 rounded-lg border border-[#E5E5EA] bg-white px-2.5 text-[11px] text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                    />
                    <button
                      type="submit"
                      aria-label="Save tag"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#007AFF] text-white dark:bg-[#0A84FF]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Windowed Filmstrip Scrubber (capped for 5,000+ photos) */}
      {totalCount > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="border-t border-[#E5E5EA] bg-[#F5F5F7]/90 px-4 py-2 backdrop-blur-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/90"
        >
          <div className="mx-auto flex max-w-4xl items-center justify-start gap-1 overflow-x-auto py-0.5 sm:justify-center">
            {visibleFilmstripPhotos.map((item) => {
              const isSelected = item.id === photo.id;
              return (
                <FilmstripThumb
                  key={item.id}
                  item={item}
                  isSelected={isSelected}
                  cryptoKey={cryptoKey}
                  activeThumbRef={isSelected ? activeThumbRef : undefined}
                  onSelect={() => onSelectPhoto(item.id)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function FilmstripThumb({
  item,
  isSelected,
  cryptoKey,
  activeThumbRef,
  onSelect,
}: {
  item: PhotoRecord;
  isSelected: boolean;
  cryptoKey: CryptoKey | null;
  activeThumbRef?: React.RefObject<HTMLButtonElement | null>;
  onSelect: () => void;
}) {
  const [src, setSrc] = useState(item.isSeed ? item.thumbnailUrl : '');

  useEffect(() => {
    if (item.isSeed) {
      setSrc(item.thumbnailUrl);
      return;
    }
    let active = true;
    void resolvePhotoThumbnailUrl(item, cryptoKey).then((u) => {
      if (active && u) setSrc(u);
    });
    return () => {
      active = false;
    };
  }, [item, cryptoKey]);

  return (
    <button
      ref={activeThumbRef}
      type="button"
      onClick={onSelect}
      aria-label={`Select ${item.filename}`}
      aria-current={isSelected ? 'true' : undefined}
      className={`relative h-10 shrink-0 overflow-hidden rounded-[3px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
        isSelected
          ? 'mx-1.5 w-12 ring-2 ring-[#007AFF] opacity-100 dark:ring-[#0A84FF]'
          : 'w-7 opacity-65 hover:opacity-95'
      }`}
    >
      {src ? (
        <img
          src={src}
          alt={item.filename}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="h-full w-full bg-[#E5E5EA] dark:bg-[#2C2C2E]" />
      )}
    </button>
  );
}
