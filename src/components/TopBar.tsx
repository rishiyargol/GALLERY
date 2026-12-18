import {
  CheckSquare,
  Download,
  FolderInput,
  LayoutGrid,
  Menu,
  Minus,
  Moon,
  Plus,
  RectangleHorizontal,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { GridZoom, SortOption, ThemeMode, ViewLayout } from '../types/photo';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  title: string;
  count: number;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  layout: ViewLayout;
  onToggleLayout: () => void;
  gridZoom: GridZoom;
  onZoomIn: () => void;
  onZoomOut: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isImporting: boolean;
  selectionMode: boolean;
  selectedCount: number;
  allSelected: boolean;
  availableAlbumNames: string[];
  onToggleSelectionMode: () => void;
  onToggleSelectAll: () => void;
  onMoveSelectedToAlbum: (albumName: string) => void;
  onDownloadSelected: () => void;
  onRequestDeleteSelected: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
  onOpenVaultModal: () => void;
  onOpenMobileSidebar: () => void;
}

export function TopBar({
  title,
  count,
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  layout,
  onToggleLayout,
  gridZoom,
  onZoomIn,
  onZoomOut,
  theme,
  onToggleTheme,
  isImporting,
  selectionMode,
  selectedCount,
  allSelected,
  availableAlbumNames,
  onToggleSelectionMode,
  onToggleSelectAll,
  onMoveSelectedToAlbum,
  onDownloadSelected,
  onRequestDeleteSelected,
  onFilesSelected,
  onOpenVaultModal,
  onOpenMobileSidebar,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showMobileOptions, setShowMobileOptions] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
    }
    e.target.value = '';
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E5EA] bg-white/90 backdrop-blur-xl transition-colors duration-200 dark:border-[#2C2C2E] dark:bg-[#141416]/90">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 md:gap-3 md:px-6">
        {/* Left: Sidebar trigger + Title */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open navigation sidebar"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#1D1D1F] hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] lg:hidden dark:text-[#F5F5F7] dark:hover:bg-white/10"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h1 className="truncate font-display text-base font-semibold tracking-tight text-[#1D1D1F] sm:text-lg dark:text-[#F5F5F7]">
                {selectionMode
                  ? selectedCount > 0
                    ? `${selectedCount} Selected`
                    : 'Select Photos'
                  : title}
              </h1>
              {!selectionMode && (
                <span className="shrink-0 font-mono text-xs tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                  {count}
                </span>
              )}
            </div>
          </div>
        </div>

        {selectionMode ? (
          /* Selection Mode Actions */
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleSelectAll}
              disabled={count === 0}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-3 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] disabled:opacity-40 sm:min-h-[34px] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
            >
              {allSelected ? 'Deselect All' : 'Select All'}
            </button>

            <div className="relative inline-flex items-center">
              <FolderInput className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
              <select
                value=""
                disabled={selectedCount === 0}
                onChange={(e) => {
                  if (e.target.value) {
                    onMoveSelectedToAlbum(e.target.value);
                  }
                }}
                aria-label="Move selected photos to album"
                className="min-h-[44px] rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] pl-8 pr-2.5 text-xs font-medium text-[#1D1D1F] outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] disabled:opacity-40 sm:min-h-[34px] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
              >
                <option value="" disabled>
                  Move to Album
                </option>
                {availableAlbumNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onDownloadSelected}
              disabled={selectedCount === 0}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-3 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] disabled:opacity-40 sm:min-h-[34px] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
            >
              <Download className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
              <span className="hidden sm:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={onRequestDeleteSelected}
              disabled={selectedCount === 0}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#FF3B30] px-3 text-xs font-medium text-white transition-colors hover:bg-[#E0352B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B30] disabled:opacity-40 sm:min-h-[34px] dark:bg-[#FF453A] dark:hover:bg-[#FF5B52]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{selectedCount > 0 ? `Delete (${selectedCount})` : 'Delete'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSelectionMode}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-lg bg-[#007AFF] px-3 text-xs font-medium text-white transition-colors hover:bg-[#0066D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[34px] dark:bg-[#0A84FF] dark:hover:bg-[#2390FF]"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Zoom, Aspect & Sort */}
            <div className="hidden items-center gap-2 md:flex">
              <div
                role="group"
                aria-label="Thumbnail size"
                className="inline-flex h-8 items-center rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-1 dark:border-[#2C2C2E] dark:bg-[#1C1C1E]"
              >
                <button
                  type="button"
                  onClick={onZoomOut}
                  disabled={gridZoom >= 6}
                  title="Smaller thumbnails"
                  aria-label="Zoom out thumbnails"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#6E6E73] transition-colors hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] disabled:opacity-35 dark:text-[#98989D] dark:hover:text-white"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                  {gridZoom} cols
                </span>
                <button
                  type="button"
                  onClick={onZoomIn}
                  disabled={gridZoom <= 3}
                  title="Larger thumbnails"
                  aria-label="Zoom in thumbnails"
                  className="flex h-6 w-6 items-center justify-center rounded text-[#6E6E73] transition-colors hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] disabled:opacity-35 dark:text-[#98989D] dark:hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleLayout}
                title={
                  layout === 'square'
                    ? 'Switch to original aspect ratio grid'
                    : 'Switch to square photo grid'
                }
                aria-label="Toggle square or aspect ratio grid"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
              >
                {layout === 'square' ? (
                  <>
                    <RectangleHorizontal className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
                    <span>Aspect</span>
                  </>
                ) : (
                  <>
                    <LayoutGrid className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
                    <span>Square</span>
                  </>
                )}
              </button>

              <select
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortOption)}
                aria-label="Sort photos"
                className="h-8 rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] outline-none transition-colors focus-visible:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="name">Filename</option>
                <option value="size">File Size</option>
              </select>
            </div>

            {/* Right: Search, Options (mobile), Select, Theme, Vault, Add */}
            <div className="flex flex-1 items-center justify-end gap-1.5 sm:flex-initial sm:gap-2">
              <div className="relative min-w-0 flex-1 sm:w-44 sm:flex-initial">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search"
                  aria-label="Search photos by filename, tags, location, or camera"
                  className="min-h-[44px] w-full rounded-lg border border-transparent bg-black/[0.06] pl-8 pr-8 text-xs text-[#1D1D1F] placeholder-[#6E6E73] outline-none transition-colors focus-visible:border-[#007AFF] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#007AFF]/40 sm:min-h-[34px] dark:bg-white/[0.09] dark:text-[#F5F5F7] dark:placeholder-[#98989D] dark:focus-visible:border-[#0A84FF] dark:focus-visible:bg-[#1C1C1E]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Clear search"
                    className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowMobileOptions((v) => !v)}
                aria-expanded={showMobileOptions}
                aria-label="Toggle sort and grid options"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] md:hidden dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              {count > 0 && (
                <button
                  type="button"
                  onClick={onToggleSelectionMode}
                  title="Select photos"
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[34px] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
                  <span className="hidden sm:inline">Select</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:min-h-[34px] sm:min-w-[34px] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-[#FFD60A] sm:h-3.5 sm:w-3.5" />
                ) : (
                  <Moon className="h-4 w-4 text-[#1D1D1F] sm:h-3.5 sm:w-3.5" />
                )}
              </button>

              <PWAInstallButton compact />

              <button
                type="button"
                onClick={onOpenVaultModal}
                title="Local Storage, Encryption & Backups"
                aria-label="Open local storage, encryption and backups"
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] sm:flex dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7] dark:hover:bg-[#2C2C2E]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
              </button>

              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#007AFF] px-3 text-xs font-medium text-white transition-colors hover:bg-[#0066D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-1 disabled:opacity-60 sm:min-h-[34px] dark:bg-[#0A84FF] dark:hover:bg-[#2390FF]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.4]" />
                <span>{isImporting ? 'Adding…' : 'Add'}</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.heic,.heif,.arw,.cr2,.cr3,.nef,.dng,.raf"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </>
        )}
      </div>

      {/* 360px Mobile Controls Drawer Row */}
      {showMobileOptions && !selectionMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5EA] bg-[#F5F5F7]/90 px-3 py-2 md:hidden dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/90">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onZoomOut}
              disabled={gridZoom >= 6}
              aria-label="Zoom out thumbnails"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E5E5EA] bg-white text-[#1D1D1F] disabled:opacity-40 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              disabled={gridZoom <= 3}
              aria-label="Zoom in thumbnails"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E5E5EA] bg-white text-[#1D1D1F] disabled:opacity-40 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleLayout}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E5E5EA] bg-white px-3 text-xs font-medium text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            >
              {layout === 'square' ? (
                <>
                  <RectangleHorizontal className="h-4 w-4 text-[#0066D6] dark:text-[#389BFF]" />
                  <span>Aspect</span>
                </>
              ) : (
                <>
                  <LayoutGrid className="h-4 w-4 text-[#0066D6] dark:text-[#389BFF]" />
                  <span>Square</span>
                </>
              )}
            </button>
          </div>

          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortOption)}
            aria-label="Sort photos"
            className="min-h-[44px] rounded-lg border border-[#E5E5EA] bg-white px-3 text-xs font-medium text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="name">Filename</option>
            <option value="size">File Size</option>
          </select>
        </div>
      )}
    </header>
  );
}
