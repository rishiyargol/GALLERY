import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DuplicateGroup, GridZoom, PhotoRecord, ViewLayout } from '../types/photo';
import { PhotoCard } from './PhotoCard';

interface VirtualizedPhotoGridProps {
  photos: PhotoRecord[];
  duplicateClusters: Map<string, DuplicateGroup>;
  gridZoom: GridZoom;
  layout: ViewLayout;
  selectionMode: boolean;
  selectedIds: Set<string>;
  cryptoKey: CryptoKey | null;
  onOpen: (id: string) => void;
  onToggleSelect: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onRequestDelete: (id: string) => void;
  footerSummary: string;
}

function getColumnCountForWidth(width: number, zoom: GridZoom): number {
  if (width >= 1024) {
    return zoom;
  }
  if (width >= 640) {
    if (zoom === 3 || zoom === 4) return 3;
    if (zoom === 5) return 4;
    return 5;
  }
  return zoom <= 4 ? 2 : 3;
}

export function VirtualizedPhotoGrid({
  photos,
  duplicateClusters,
  gridZoom,
  layout,
  selectionMode,
  selectedIds,
  cryptoKey,
  onOpen,
  onToggleSelect,
  onToggleFavorite,
  onRequestDelete,
  footerSummary,
}: VirtualizedPhotoGridProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    update();

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const columnCount = getColumnCountForWidth(containerWidth, gridZoom);
  const gapPx = containerWidth >= 640 ? 6 : 4;
  const horizontalPad = containerWidth >= 640 ? 32 : 16;
  const usableWidth = Math.max(200, containerWidth - horizontalPad);
  const cellSize = Math.floor((usableWidth - gapPx * (columnCount - 1)) / columnCount);
  const rowEstimate = Math.max(96, cellSize + gapPx);

  const rowCount = useMemo(
    () => Math.ceil(photos.length / columnCount),
    [photos.length, columnCount]
  );

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => rowEstimate,
    overscan: 3,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [rowEstimate, columnCount, virtualizer]);

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-y-auto px-2 py-2 sm:px-4 sm:py-4"
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: '100%',
          position: 'relative',
        }}
      >
        {virtualRows.map((virtualRow) => {
          const startIdx = virtualRow.index * columnCount;
          const rowItems = photos.slice(startIdx, startIdx + columnCount);

          return (
            <div
              key={virtualRow.key}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${virtualRow.start}px)`,
                display: 'grid',
                gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                gap: `${gapPx}px`,
              }}
            >
              {rowItems.map((photo) => (
                <PhotoCard
                  key={photo.id}
                  photo={photo}
                  duplicateInfo={duplicateClusters.get(photo.id)}
                  layout={layout}
                  selectionMode={selectionMode}
                  isSelected={selectedIds.has(photo.id)}
                  cryptoKey={cryptoKey}
                  onOpen={onOpen}
                  onToggleSelect={onToggleSelect}
                  onToggleFavorite={onToggleFavorite}
                  onRequestDelete={onRequestDelete}
                />
              ))}
            </div>
          );
        })}
      </div>

      <div className="py-8 text-center text-xs text-[#6E6E73] dark:text-[#98989D]">
        {footerSummary}
      </div>
    </div>
  );
}
