import { ArrowLeftRight, Check, CheckCircle2, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PhotoRecord } from '../types/photo';
import { formatFileSize, formatShotDate, hammingDistanceHex } from '../utils/imageAnalyzer';
import { resolvePhotoThumbnailUrl } from '../utils/vaultStorage';

export interface DuplicatePair {
  left: PhotoRecord;
  right: PhotoRecord;
  distance: number;
}

interface DuplicatesCompareModalProps {
  open: boolean;
  onClose: () => void;
  photos: PhotoRecord[];
  threshold: number;
  cryptoKey: CryptoKey | null;
  onDeletePhotoConfirmed: (photoId: string) => void;
}

export function DuplicatesCompareModal({
  open,
  onClose,
  photos,
  threshold,
  cryptoKey,
  onDeletePhotoConfirmed,
}: DuplicatesCompareModalProps) {
  const [pairIndex, setPairIndex] = useState(0);
  const [skippedPairs, setSkippedPairs] = useState<Set<string>>(() => new Set());
  const [leftUrl, setLeftUrl] = useState('');
  const [rightUrl, setRightUrl] = useState('');
  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<PhotoRecord | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const pairs = useMemo<DuplicatePair[]>(() => {
    const out: DuplicatePair[] = [];
    for (let i = 0; i < photos.length; i++) {
      const a = photos[i];
      if (!a.dHash || a.dHash === '0000000000000000') continue;
      for (let j = i + 1; j < photos.length; j++) {
        const b = photos[j];
        if (!b.dHash || b.dHash === '0000000000000000') continue;
        const distance = hammingDistanceHex(a.dHash, b.dHash);
        if (distance <= threshold) {
          const key = [a.id, b.id].sort().join('::');
          if (!skippedPairs.has(key)) {
            out.push({ left: a, right: b, distance });
          }
        }
      }
    }
    return out.sort((x, y) => x.distance - y.distance);
  }, [photos, threshold, skippedPairs]);

  const safeIndex = Math.min(pairIndex, Math.max(0, pairs.length - 1));
  const currentPair = pairs[safeIndex] || null;

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (pendingDeleteTarget) {
          setPendingDeleteTarget(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, pendingDeleteTarget]);

  useEffect(() => {
    let active = true;
    if (!open || !currentPair) {
      setLeftUrl('');
      setRightUrl('');
      return;
    }
    void resolvePhotoThumbnailUrl(currentPair.left, cryptoKey).then((url) => {
      if (active) setLeftUrl(url);
    });
    void resolvePhotoThumbnailUrl(currentPair.right, cryptoKey).then((url) => {
      if (active) setRightUrl(url);
    });
    return () => {
      active = false;
    };
  }, [open, currentPair, cryptoKey]);

  if (!open) return null;

  const leftScore = currentPair
    ? currentPair.left.width * currentPair.left.height + currentPair.left.fileSize
    : 0;
  const rightScore = currentPair
    ? currentPair.right.width * currentPair.right.height + currentPair.right.fileSize
    : 0;
  const recommendedSide: 'left' | 'right' = leftScore >= rightScore ? 'left' : 'right';

  const handleSkipPair = () => {
    if (!currentPair) return;
    const key = [currentPair.left.id, currentPair.right.id].sort().join('::');
    setSkippedPairs((prev) => new Set(prev).add(key));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dup-compare-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-6 dark:bg-black/80"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E5E5EA] bg-white shadow-2xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]"
      >
        <div className="flex items-center justify-between border-b border-[#E5E5EA] bg-[#F5F5F7]/90 px-5 py-3.5 dark:border-[#2C2C2E] dark:bg-[#141416]">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="h-5 w-5 text-[#007AFF] dark:text-[#0A84FF]" />
            <div>
              <h2
                id="dup-compare-title"
                className="font-display text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                Compare Near-Duplicates
              </h2>
              <p className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                {pairs.length > 0
                  ? `Pair ${safeIndex + 1} of ${pairs.length} · dHash distance Δ${currentPair?.distance ?? 0} (threshold ≤ ${threshold})`
                  : `No pairs within dHash threshold ≤ ${threshold}`}
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close duplicate comparison"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:text-[#98989D] dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {!currentPair ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <CheckCircle2 className="h-10 w-10 text-[#34C759]" />
              <h3 className="mt-3 font-display text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                All Near-Duplicates Reviewed
              </h3>
              <p className="mt-1 max-w-sm text-xs text-[#6E6E73] dark:text-[#98989D]">
                No unreviewed duplicate pairs remain at threshold ≤ {threshold}. Adjust the threshold
                slider or close to return to your gallery.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 min-h-[44px] rounded-xl bg-[#007AFF] px-5 text-xs font-medium text-white dark:bg-[#0A84FF]"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(['left', 'right'] as const).map((side) => {
                const item = side === 'left' ? currentPair.left : currentPair.right;
                const other = side === 'left' ? currentPair.right : currentPair.left;
                const src = side === 'left' ? leftUrl : rightUrl;
                const isRec = recommendedSide === side;

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col overflow-hidden rounded-xl border p-3 ${
                      isRec
                        ? 'border-[#007AFF]/50 bg-[#007AFF]/[0.03] dark:border-[#0A84FF]/50'
                        : 'border-[#E5E5EA] bg-[#F5F5F7]/60 dark:border-[#2C2C2E] dark:bg-[#2C2C2E]/40'
                    }`}
                  >
                    <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-black/5 dark:bg-black/40">
                      {src ? (
                        <img
                          src={src}
                          alt={item.filename}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-[#86868B]">Loading preview…</span>
                      )}
                    </div>

                    <div className="mt-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {item.filename}
                        </span>
                        {isRec && (
                          <span className="shrink-0 font-medium text-[#007AFF] dark:text-[#0A84FF]">
                            Recommended
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                        {item.width} × {item.height} · {formatFileSize(item.fileSize)} ·{' '}
                        {formatShotDate(item.timestamp)}
                      </div>
                      <div className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                        {item.camera || 'No EXIF camera'} · dHash {item.dHash}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPendingDeleteTarget(other)}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#007AFF] px-3 text-xs font-medium text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Keep This</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteTarget(item)}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#FF3B30]/40 bg-[#FF3B30]/10 px-3 text-xs font-medium text-[#D70015] hover:bg-[#FF3B30]/20 dark:text-[#FF6961]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pendingDeleteTarget && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF3B30]/40 bg-[#FF3B30]/10 p-3.5">
              <div className="text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">
                Confirm deleting <strong>{pendingDeleteTarget.filename}</strong>? (You can undo
                right after.)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDeleteTarget(null)}
                  className="min-h-[40px] rounded-lg border border-[#E5E5EA] bg-white px-3 text-xs font-medium text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeletePhotoConfirmed(pendingDeleteTarget.id);
                    setPendingDeleteTarget(null);
                  }}
                  className="min-h-[40px] rounded-lg bg-[#FF3B30] px-3 text-xs font-medium text-white hover:bg-[#E0352B]"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          )}
        </div>

        {currentPair && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5EA] bg-[#F5F5F7]/80 px-5 py-3 dark:border-[#2C2C2E] dark:bg-[#141416]">
            <button
              type="button"
              onClick={handleSkipPair}
              className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-white px-4 text-xs font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              Keep Both (Skip)
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIndex <= 0}
                onClick={() => setPairIndex((i) => Math.max(0, i - 1))}
                className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-white px-3 text-xs font-medium text-[#1D1D1F] disabled:opacity-40 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                Prev Pair
              </button>
              <button
                type="button"
                disabled={safeIndex >= pairs.length - 1}
                onClick={() => setPairIndex((i) => Math.min(pairs.length - 1, i + 1))}
                className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-white px-3 text-xs font-medium text-[#1D1D1F] disabled:opacity-40 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                Next Pair
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
