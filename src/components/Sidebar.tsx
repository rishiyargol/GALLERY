import {
  AlertTriangle,
  Aperture,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  Images,
  Lock,
  Pencil,
  ShieldCheck,
  Trash2,
  UserX,
  WifiOff,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { AlbumRecord, FilterTab, StorageQuotaInfo } from '../types/photo';
import { formatFileSize } from '../utils/imageAnalyzer';
import { PWAInstallButton } from './PWAInstallButton';

interface AlbumSummary {
  name: string;
  count: number;
  coverUrl: string;
  albumRecord?: AlbumRecord;
}

interface SidebarProps {
  activeTab: FilterTab;
  selectedAlbum: string;
  onSelectCollection: (tab: FilterTab, album: string) => void;
  counts: {
    all: number;
    noPeople: number;
    favorites: number;
    raw: number;
    duplicates: number;
  };
  albums: AlbumSummary[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onExportHtml?: () => void;
  onOpenVaultModal: () => void;
  quotaInfo: StorageQuotaInfo;
  encryptionEnabled: boolean;
  onCreateAlbum: (name: string) => void;
  onRenameAlbum: (album: AlbumRecord, newName: string) => void;
  onDeleteAlbum: (album: AlbumRecord) => void;
}

export function Sidebar({
  activeTab,
  selectedAlbum,
  onSelectCollection,
  counts,
  albums,
  mobileOpen,
  onCloseMobile,
  onExportHtml,
  onOpenVaultModal,
  quotaInfo,
  encryptionEnabled,
  onCreateAlbum,
  onRenameAlbum,
  onDeleteAlbum,
}: SidebarProps) {
  const { isOnline, isOfflineReady } = useOnlineStatus();
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [editingAlbumId, setEditingAlbumId] = useState<string | null>(null);
  const [editingAlbumName, setEditingAlbumName] = useState('');

  const libraryItems: {
    id: FilterTab;
    label: string;
    count: number;
    icon: typeof Images;
    iconColor?: string;
  }[] = [
    { id: 'all', label: 'All Photos', count: counts.all, icon: Images },
    {
      id: 'favorites',
      label: 'Favorites',
      count: counts.favorites,
      icon: Heart,
      iconColor: 'text-[#D70015] dark:text-[#FF453A]',
    },
    { id: 'no-people', label: 'No People', count: counts.noPeople, icon: UserX },
    { id: 'raw', label: 'RAW Originals', count: counts.raw, icon: Aperture },
    { id: 'duplicates', label: 'Duplicates', count: counts.duplicates, icon: Copy },
  ];

  const handleSelect = (tab: FilterTab, album: string) => {
    onSelectCollection(tab, album);
    onCloseMobile();
  };

  const submitCreateAlbum = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAlbumName.trim();
    if (!trimmed) return;
    onCreateAlbum(trimmed);
    setNewAlbumName('');
    setCreatingAlbum(false);
  };

  const submitRenameAlbum = (album: AlbumRecord, e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editingAlbumName.trim();
    if (trimmed && trimmed !== album.name) {
      onRenameAlbum(album, trimmed);
    }
    setEditingAlbumId(null);
    setEditingAlbumName('');
  };

  const quotaWarning = quotaInfo.percentUsed >= 80;

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-y-auto px-3 py-4 select-none">
      {/* Header */}
      <div className="mb-3 flex items-center justify-between px-2">
        <div>
          <span className="font-display text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            Gallery
          </span>
          <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
            100% Local Archive
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] lg:hidden dark:text-[#98989D] dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Photos Section */}
      <div className="mb-5">
        <div className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-[#6E6E73] dark:text-[#98989D]">
          Photos
        </div>
        <nav aria-label="Library collections" className="space-y-0.5">
          {libraryItems.map((item) => {
            const Icon = item.icon;
            const isSelected = selectedAlbum === 'all' && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id, 'all')}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] lg:min-h-[36px] ${
                  isSelected
                    ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                    : 'text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.07]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isSelected
                        ? 'text-white'
                        : item.iconColor || 'text-[#0066D6] dark:text-[#389BFF]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isSelected ? 'text-white/90' : 'text-[#6E6E73] dark:text-[#98989D]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Albums CRUD Section */}
      <div className="flex-1">
        <div className="mb-1.5 flex items-center justify-between px-2.5">
          <span className="text-[11px] font-semibold tracking-wide text-[#6E6E73] dark:text-[#98989D]">
            My Albums
          </span>
          <button
            type="button"
            onClick={() => setCreatingAlbum((v) => !v)}
            aria-label="Create new album"
            title="New Album"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#0066D6] hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:text-[#389BFF] dark:hover:bg-white/10"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>

        {creatingAlbum && (
          <form onSubmit={submitCreateAlbum} className="mb-2 flex items-center gap-1 px-1">
            <input
              type="text"
              value={newAlbumName}
              onChange={(e) => setNewAlbumName(e.target.value)}
              placeholder="Album name…"
              aria-label="New album name"
              autoFocus
              className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[#E5E5EA] bg-white px-2.5 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
            />
            <button
              type="submit"
              aria-label="Confirm new album"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#007AFF] text-white dark:bg-[#0A84FF]"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          </form>
        )}

        <nav aria-label="Albums" className="space-y-0.5">
          {albums.map((album) => {
            const isSelected = selectedAlbum === album.name;
            const customRec = album.albumRecord;
            const isEditing = customRec && editingAlbumId === customRec.id;

            if (isEditing && customRec) {
              return (
                <form
                  key={album.name}
                  onSubmit={(e) => submitRenameAlbum(customRec, e)}
                  className="flex items-center gap-1 px-1 py-1"
                >
                  <input
                    type="text"
                    value={editingAlbumName}
                    onChange={(e) => setEditingAlbumName(e.target.value)}
                    aria-label="Rename album"
                    autoFocus
                    className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[#007AFF] bg-white px-2 text-xs text-[#1D1D1F] outline-none dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  />
                  <button
                    type="submit"
                    aria-label="Save album name"
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#007AFF] text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div key={album.name} className="group flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => handleSelect('all', album.name)}
                  className={`flex min-h-[44px] min-w-0 flex-1 items-center justify-between rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] lg:min-h-[36px] ${
                    isSelected
                      ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                      : 'text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {album.coverUrl ? (
                      <img
                        src={album.coverUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-6 w-6 shrink-0 rounded-[4px] object-cover ring-1 ring-black/10 dark:ring-white/15"
                      />
                    ) : (
                      <FolderOpen
                        className={`h-4 w-4 shrink-0 ${
                          isSelected ? 'text-white' : 'text-[#0066D6] dark:text-[#389BFF]'
                        }`}
                      />
                    )}
                    <span className="truncate">{album.name}</span>
                  </span>
                  <span
                    className={`ml-2 shrink-0 font-mono text-[11px] tabular-nums ${
                      isSelected ? 'text-white/90' : 'text-[#6E6E73] dark:text-[#98989D]'
                    }`}
                  >
                    {album.count}
                  </span>
                </button>

                {customRec && (
                  <div className="flex shrink-0 items-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAlbumId(customRec.id);
                        setEditingAlbumName(customRec.name);
                      }}
                      aria-label={`Rename album ${customRec.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:text-[#98989D] dark:hover:bg-white/10"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAlbum(customRec)}
                      aria-label={`Delete album ${customRec.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded text-[#6E6E73] hover:bg-red-500/10 hover:text-[#D70015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B30] dark:text-[#98989D] dark:hover:text-[#FF6961]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Vault Security, Storage Quota, Offline & Install Footer */}
      <div className="mt-4 space-y-2 border-t border-[#E5E5EA] pt-3 dark:border-[#2C2C2E]">
        <button
          type="button"
          onClick={() => {
            onOpenVaultModal();
            onCloseMobile();
          }}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-[#E5E5EA] bg-white/85 px-2.5 py-2 text-left transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:border-[#2C2C2E] dark:bg-[#2C2C2E]/70 dark:hover:bg-[#3A3A3C]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              {encryptionEnabled ? (
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#34C759]" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0066D6] dark:text-[#389BFF]" />
              )}
              <span className="truncate">Vault & Backups</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[10px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
              {formatFileSize(quotaInfo.usageBytes)} /{' '}
              {quotaInfo.quotaBytes > 0 ? formatFileSize(quotaInfo.quotaBytes) : 'Local'}
              {encryptionEnabled ? ' · Encrypted' : ''}
            </div>
          </div>
          {quotaWarning && (
            <AlertTriangle
              aria-label="Storage quota warning"
              className="h-4 w-4 shrink-0 text-[#FF9500]"
            />
          )}
        </button>

        <div className="flex items-center gap-2 px-2 py-1 text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
          {!isOnline ? (
            <>
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#FF9500]" />
              <span>Offline Mode Active</span>
            </>
          ) : isOfflineReady ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34C759]" />
              <span>Verified Offline Ready</span>
            </>
          ) : (
            <>
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-[#0066D6] dark:text-[#389BFF]" />
              <span>Photos Stay on Device</span>
            </>
          )}
        </div>

        <PWAInstallButton />

        {onExportHtml && (
          <button
            type="button"
            onClick={() => {
              onExportHtml();
              onCloseMobile();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#E5E5EA] bg-white/80 px-3 py-2 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] lg:min-h-[36px] dark:border-[#2C2C2E] dark:bg-[#2C2C2E]/70 dark:text-[#F5F5F7] dark:hover:bg-[#3A3A3C]"
          >
            <Download className="h-3.5 w-3.5 text-[#0066D6] dark:text-[#389BFF]" />
            <span>Save Offline HTML</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-[#E5E5EA] bg-[#F5F5F7]/90 backdrop-blur-xl lg:block dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/85">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
          />
          <aside
            aria-label="Mobile navigation sidebar"
            className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[#E5E5EA] bg-[#F5F5F7]/95 backdrop-blur-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95"
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
