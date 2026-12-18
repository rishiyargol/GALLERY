import { Check, Heart, ImageOff, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DuplicateGroup, PhotoRecord, ViewLayout } from '../types/photo';
import { resolvePhotoThumbnailUrl } from '../utils/vaultStorage';

interface PhotoCardProps {
  photo: PhotoRecord;
  duplicateInfo?: DuplicateGroup;
  layout: ViewLayout;
  selectionMode: boolean;
  isSelected: boolean;
  cryptoKey: CryptoKey | null;
  onOpen: (id: string) => void;
  onToggleSelect: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onRequestDelete: (id: string) => void;
}

export function PhotoCard({
  photo,
  duplicateInfo,
  layout,
  selectionMode,
  isSelected,
  cryptoKey,
  onOpen,
  onToggleSelect,
  onToggleFavorite,
  onRequestDelete,
}: PhotoCardProps) {
  const [imgError, setImgError] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string>(photo.isSeed ? photo.thumbnailUrl : '');

  useEffect(() => {
    setImgError(false);
    if (photo.isSeed) {
      setResolvedSrc(photo.thumbnailUrl);
      return;
    }
    let mounted = true;
    void resolvePhotoThumbnailUrl(photo, cryptoKey).then((url) => {
      if (mounted && url) {
        setResolvedSrc(url);
      }
    });
    return () => {
      mounted = false;
    };
  }, [photo, cryptoKey]);

  const isAspect = layout === 'aspect';

  const handleCardClick = () => {
    if (selectionMode) {
      onToggleSelect(photo.id);
    } else {
      onOpen(photo.id);
    }
  };

  const altDescription = [
    photo.filename,
    photo.location || undefined,
    photo.peopleLabels && photo.peopleLabels.length > 0
      ? `People: ${photo.peopleLabels.join(', ')}`
      : photo.hasPeople
        ? 'Contains people'
        : undefined,
  ]
    .filter(Boolean)
    .join(' — ');

  return (
    <article
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardClick();
        }
      }}
      tabIndex={0}
      role="button"
      aria-pressed={selectionMode ? isSelected : undefined}
      aria-label={
        selectionMode
          ? `${isSelected ? 'Deselect' : 'Select'} ${photo.filename}`
          : `Open ${photo.filename}`
      }
      className={`group relative overflow-hidden bg-[#F2F2F7] outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-1 dark:bg-[#1C1C1E] dark:focus-visible:ring-[#0A84FF] ${
        isAspect
          ? 'flex aspect-square items-center justify-center rounded-md p-2'
          : 'aspect-square rounded-[3px]'
      } ${
        selectionMode && isSelected
          ? 'ring-2 ring-inset ring-[#007AFF] dark:ring-[#0A84FF]'
          : ''
      }`}
    >
      {!imgError && resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={altDescription}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={
            isAspect
              ? `max-h-full max-w-full rounded-[2px] object-contain shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  selectionMode && isSelected ? 'scale-[0.94]' : 'group-hover:scale-[1.02]'
                }`
              : `h-full w-full object-cover transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  selectionMode && isSelected ? 'opacity-90' : 'group-hover:scale-[1.03]'
                }`
          }
        />
      ) : imgError ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center">
          <ImageOff className="h-5 w-5 text-[#6E6E73] dark:text-[#98989D]" />
          <span className="line-clamp-1 font-mono text-[10px] text-[#6E6E73] dark:text-[#98989D]">
            {photo.filename}
          </span>
        </div>
      ) : (
        <div className="h-full w-full animate-pulse bg-[#E5E5EA]/60 motion-reduce:animate-none dark:bg-[#2C2C2E]/60" />
      )}

      {/* Subtle Apple Photos bottom contrast gradient */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none" />

      {/* Bottom-left RAW / Duplicate indicator */}
      {(photo.isRaw || duplicateInfo) && (
        <div className="pointer-events-none absolute bottom-1.5 left-2 flex items-center gap-1.5 rounded bg-black/45 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-white">
          {photo.isRaw && <span>RAW</span>}
          {duplicateInfo && (
            <span className="text-[#FFD60A]">
              {duplicateInfo.minDistance === 0 ? 'DUP' : `Δ${duplicateInfo.minDistance}`}
            </span>
          )}
        </div>
      )}

      {/* Hover location whisper */}
      <div className="pointer-events-none absolute bottom-1.5 left-2 right-12 truncate text-[11px] font-medium text-white opacity-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none">
        {!photo.isRaw && !duplicateInfo ? photo.location : ''}
      </div>

      {selectionMode ? (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border transition-all duration-150 ${
            isSelected
              ? 'border-white bg-[#007AFF] text-white shadow-md dark:bg-[#0A84FF]'
              : 'border-white/90 bg-black/35 text-transparent backdrop-blur-xs'
          }`}
        >
          <Check className="h-3.5 w-3.5 stroke-[2.8]" />
        </span>
      ) : (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestDelete(photo.id);
            }}
            aria-label={`Delete ${photo.filename}`}
            title="Delete photo"
            className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur-xs transition-all duration-150 hover:bg-[#FF3B30] group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-1.5 sm:top-1.5 sm:h-8 sm:w-8"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(photo.id);
            }}
            aria-label={
              photo.favorite
                ? `Remove ${photo.filename} from favorites`
                : `Favorite ${photo.filename}`
            }
            aria-pressed={photo.favorite}
            className={`absolute bottom-1 right-1 flex h-11 w-11 items-center justify-center rounded-full transition-all duration-150 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:bottom-1.5 sm:right-1.5 sm:h-8 sm:w-8 ${
              photo.favorite
                ? 'text-white opacity-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] hover:scale-110'
                : 'bg-black/40 text-white opacity-0 backdrop-blur-xs hover:bg-black/60 group-hover:opacity-100'
            }`}
          >
            <Heart
              className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${
                photo.favorite ? 'fill-[#FF3B30] text-[#FF3B30] dark:fill-[#FF453A] dark:text-[#FF453A]' : ''
              }`}
            />
          </button>
        </>
      )}
    </article>
  );
}
