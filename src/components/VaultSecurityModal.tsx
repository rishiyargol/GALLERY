import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { AlbumRecord, PhotoRecord, StorageQuotaInfo } from '../types/photo';
import { verifyPassphrase } from '../utils/cryptoVault';
import { formatFileSize } from '../utils/imageAnalyzer';
import { getPeopleDetectorStatus } from '../utils/peopleDetector';
import {
  buildBackupJsonBytes,
  buildBackupZipBytes,
  disableVaultPassphrase,
  enableVaultPassphrase,
  requestPersistentStorage,
  restoreFromBackupFile,
  type SeedOverride,
} from '../utils/vaultStorage';

interface VaultSecurityModalProps {
  open: boolean;
  onClose: () => void;
  quotaInfo: StorageQuotaInfo;
  onRefreshQuota: () => void;
  cryptoKey: CryptoKey | null;
  encryptionEnabled: boolean;
  onEncryptionChanged: (newKey: CryptoKey | null, lockNow?: boolean) => Promise<void>;
  importedPhotos: PhotoRecord[];
  albums: AlbumRecord[];
  seedOverrides: Record<string, SeedOverride>;
  onBackupRestored: (result: {
    importedPhotos: PhotoRecord[];
    albums: AlbumRecord[];
    seedOverrides: Record<string, SeedOverride>;
    importedCount: number;
    albumCount: number;
  }) => void;
  onDeleteAllLocalData: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function VaultSecurityModal({
  open,
  onClose,
  quotaInfo,
  onRefreshQuota,
  cryptoKey,
  encryptionEnabled,
  onEncryptionChanged,
  importedPhotos,
  albums,
  seedOverrides,
  onBackupRestored,
  onDeleteAllLocalData,
  onNotify,
}: VaultSecurityModalProps) {
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [disablePass, setDisablePass] = useState('');
  const [backupPass, setBackupPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null);
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const { isOfflineReady, verifiedCoreOffline, verifiedFaceModelOffline, verifiedAssetCount } =
    useOnlineStatus();
  const detectorStatus = getPeopleDetectorStatus();

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setBusyAction(null);
    setPendingRestoreFile(null);
    setRestorePass('');
    setWipeConfirmText('');
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const triggerDownload = (bytes: Uint8Array, filename: string, mime: string) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleRequestPersist = async () => {
    setBusyAction('persist');
    const granted = await requestPersistentStorage();
    onRefreshQuota();
    setBusyAction(null);
    onNotify(
      granted
        ? 'Browser persistent storage granted.'
        : 'Browser kept best-effort storage (persistent permission declined or unsupported).'
    );
  };

  const handleEnablePassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (newPass.length < 4) {
      setErrorMsg('Passphrase must be at least 4 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setErrorMsg('Passphrases do not match.');
      return;
    }
    setBusyAction('encrypt');
    try {
      const key = await enableVaultPassphrase(newPass);
      setNewPass('');
      setConfirmPass('');
      await onEncryptionChanged(key, false);
      onRefreshQuota();
      onNotify('Local AES-GCM passphrase encryption enabled.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to enable encryption.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisablePassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!cryptoKey) {
      setErrorMsg('Vault key missing.');
      return;
    }
    if (!disablePass) {
      setErrorMsg('Enter your current passphrase to decrypt stored data.');
      return;
    }
    setBusyAction('decrypt');
    try {
      const verified = await verifyPassphrase(disablePass);
      if (!verified) {
        setErrorMsg('Incorrect passphrase.');
        setBusyAction(null);
        return;
      }
      await disableVaultPassphrase(verified);
      setDisablePass('');
      await onEncryptionChanged(null, false);
      onRefreshQuota();
      onNotify('Local passphrase lock removed and data decrypted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to disable encryption.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportZip = async () => {
    setBusyAction('zip');
    setErrorMsg('');
    try {
      const bytes = await buildBackupZipBytes(
        importedPhotos,
        albums,
        seedOverrides,
        cryptoKey,
        backupPass || undefined
      );
      const stamp = new Date().toISOString().slice(0, 10);
      const name = backupPass
        ? `gallery-backup-${stamp}.encrypted.zip`
        : `gallery-backup-${stamp}.zip`;
      triggerDownload(bytes, name, 'application/zip');
      onNotify(`Exported ${name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ZIP export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportJson = async () => {
    setBusyAction('json');
    setErrorMsg('');
    try {
      const bytes = await buildBackupJsonBytes(
        importedPhotos,
        albums,
        seedOverrides,
        cryptoKey,
        backupPass || undefined
      );
      const stamp = new Date().toISOString().slice(0, 10);
      const name = backupPass
        ? `gallery-backup-${stamp}.encrypted.json`
        : `gallery-backup-${stamp}.json`;
      triggerDownload(bytes, name, 'application/json');
      onNotify(`Exported ${name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'JSON export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const runRestore = async (file: File, pass?: string) => {
    setBusyAction('restore');
    setErrorMsg('');
    try {
      const res = await restoreFromBackupFile(file, cryptoKey, pass);
      setPendingRestoreFile(null);
      setRestorePass('');
      onBackupRestored(res);
      onRefreshQuota();
      onNotify(
        `Restored ${res.importedCount} photo${res.importedCount === 1 ? '' : 's'} and ${res.albumCount} album${res.albumCount === 1 ? '' : 's'}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup restore failed.';
      if (msg === 'PASSPHRASE_REQUIRED') {
        setPendingRestoreFile(file);
        setErrorMsg('This backup is encrypted. Enter the backup passphrase below to restore.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleWipeAll = async () => {
    if (wipeConfirmText.trim().toUpperCase() !== 'DELETE') {
      setErrorMsg('Type DELETE in the box to confirm wiping all local data.');
      return;
    }
    setBusyAction('wipe');
    try {
      await onDeleteAllLocalData();
      onClose();
      onNotify('All local photos, albums, thumbnails, and keys deleted.');
    } finally {
      setBusyAction(null);
    }
  };

  const quotaWarning = quotaInfo.percentUsed >= 80;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-5 dark:bg-black/80"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E5EA] bg-white shadow-2xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]"
      >
        <div className="flex items-center justify-between border-b border-[#E5E5EA] bg-[#F5F5F7]/90 px-5 py-3.5 dark:border-[#2C2C2E] dark:bg-[#141416]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#007AFF] dark:text-[#0A84FF]" />
            <div>
              <h2
                id="vault-modal-title"
                className="font-display text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                Local Storage, Privacy & Backups
              </h2>
              <p className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                100% on-device · Zero server auth · Zero photo network egress
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close storage and privacy settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#6E6E73] hover:bg-black/5 hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5 text-xs">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#FF3B30]/35 bg-[#FF3B30]/10 px-3.5 py-2.5 font-medium text-[#D70015] dark:text-[#FF6961]"
            >
              {errorMsg}
            </div>
          )}

          {/* 1. Storage Quota & Persistence */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                <HardDrive className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />
                <span>Device Storage Quota</span>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#98989D]">
                {formatFileSize(quotaInfo.usageBytes)} used of{' '}
                {quotaInfo.quotaBytes > 0 ? formatFileSize(quotaInfo.quotaBytes) : 'Unknown'} (
                {quotaInfo.percentUsed.toFixed(1)}%)
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#2C2C2E]">
              <div
                className={`h-full transition-all ${
                  quotaWarning
                    ? 'bg-[#FF3B30] dark:bg-[#FF453A]'
                    : 'bg-[#007AFF] dark:bg-[#0A84FF]'
                }`}
                style={{ width: `${Math.max(2, Math.min(100, quotaInfo.percentUsed))}%` }}
              />
            </div>

            {quotaWarning && (
              <div className="flex items-start gap-2 rounded-xl border border-[#FF9500]/40 bg-[#FF9500]/10 p-3 text-[#9A5B00] dark:text-[#FFD60A]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Browser storage is above 80% capacity. Export a backup and delete duplicates or
                  unused photos to avoid eviction.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
              <div>
                IndexedDB + {quotaInfo.opfsSupported ? 'OPFS Original Blobs' : 'IndexedDB Blobs'} ·{' '}
                {quotaInfo.persisted ? 'Persistent storage active' : 'Best-effort storage'}
              </div>
              {!quotaInfo.persisted && (
                <button
                  type="button"
                  disabled={busyAction === 'persist'}
                  onClick={() => void handleRequestPersist()}
                  className="min-h-[36px] rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-3 font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  Request Persistent Storage
                </button>
              )}
            </div>
          </section>

          <hr className="border-[#E5E5EA] dark:border-[#2C2C2E]" />

          {/* 2. Web Crypto Passphrase Lock */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {encryptionEnabled ? (
                  <Lock className="h-4 w-4 text-[#34C759]" />
                ) : (
                  <Unlock className="h-4 w-4 text-[#6E6E73] dark:text-[#98989D]" />
                )}
                <span>Local Passphrase Lock (Web Crypto AES-GCM)</span>
              </div>
              <span className="font-mono text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                {encryptionEnabled ? 'Encrypted at Rest' : 'Unencrypted Local'}
              </span>
            </div>

            <p className="leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              Encrypts imported photos, thumbnails, albums, and overrides on this device with
              PBKDF2-SHA256 + AES-GCM. This is strictly local device encryption and not a cloud
              account.
            </p>

            {!encryptionEnabled ? (
              <form
                onSubmit={(e) => void handleEnablePassphrase(e)}
                className="grid gap-2.5 sm:grid-cols-3"
              >
                <input
                  type="password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="New passphrase (4+ chars)"
                  aria-label="New local vault passphrase"
                  className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
                <input
                  type="password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="Confirm passphrase"
                  aria-label="Confirm local vault passphrase"
                  className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                />
                <button
                  type="submit"
                  disabled={busyAction === 'encrypt'}
                  className="min-h-[44px] rounded-xl bg-[#007AFF] px-4 font-medium text-white hover:bg-[#0066D6] disabled:opacity-60 dark:bg-[#0A84FF]"
                >
                  {busyAction === 'encrypt' ? 'Encrypting…' : 'Enable Passphrase Lock'}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void onEncryptionChanged(null, true);
                      onClose();
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#007AFF] px-4 font-medium text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Lock Vault Now</span>
                  </button>
                </div>
                <form
                  onSubmit={(e) => void handleDisablePassphrase(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="password"
                    value={disablePass}
                    onChange={(e) => setDisablePass(e.target.value)}
                    placeholder="Current passphrase to decrypt"
                    aria-label="Current passphrase to remove encryption"
                    className="min-h-[44px] flex-1 rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'decrypt'}
                    className="min-h-[44px] rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-4 font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  >
                    {busyAction === 'decrypt' ? 'Decrypting…' : 'Remove Lock'}
                  </button>
                </form>
              </div>
            )}
          </section>

          <hr className="border-[#E5E5EA] dark:border-[#2C2C2E]" />

          {/* 3. ZIP / JSON Backup & Restore */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              <Archive className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />
              <span>Full Backup & Restore (ZIP / JSON)</span>
            </div>

            <div className="space-y-2.5">
              <input
                type="password"
                value={backupPass}
                onChange={(e) => setBackupPass(e.target.value)}
                placeholder="Optional passphrase to encrypt exported backup (leave blank for plain)"
                aria-label="Optional backup encryption passphrase"
                className="min-h-[44px] w-full rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-3 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              />

              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleExportZip()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-3 font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] disabled:opacity-60 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  <Download className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>{busyAction === 'zip' ? 'Packing…' : 'Export ZIP'}</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleExportJson()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E5E5EA] bg-[#F5F5F7] px-3 font-medium text-[#1D1D1F] hover:bg-[#EAEAEF] disabled:opacity-60 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  <Download className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>{busyAction === 'json' ? 'Packing…' : 'Export JSON'}</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#007AFF] px-3 font-medium text-white hover:bg-[#0066D6] disabled:opacity-60 dark:bg-[#0A84FF]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{busyAction === 'restore' ? 'Restoring…' : 'Import Backup'}</span>
                </button>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".zip,.json,application/zip,application/json"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void runRestore(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              {pendingRestoreFile && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#007AFF]/30 bg-[#007AFF]/8 p-3">
                  <input
                    type="password"
                    value={restorePass}
                    onChange={(e) => setRestorePass(e.target.value)}
                    placeholder={`Passphrase for ${pendingRestoreFile.name}`}
                    aria-label="Backup decryption passphrase"
                    className="min-h-[40px] flex-1 rounded-lg border border-[#E5E5EA] bg-white px-3 text-xs text-[#1D1D1F] outline-none dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                  />
                  <button
                    type="button"
                    onClick={() => void runRestore(pendingRestoreFile, restorePass)}
                    className="min-h-[40px] rounded-lg bg-[#007AFF] px-4 font-medium text-white dark:bg-[#0A84FF]"
                  >
                    Decrypt & Restore
                  </button>
                </div>
              )}
            </div>
          </section>

          <hr className="border-[#E5E5EA] dark:border-[#2C2C2E]" />

          {/* 4. Offline & On-Device Vision Dependencies */}
          <section className="space-y-2 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              <Cpu className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />
              <span>Verified Offline & On-Device Vision Engine</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${
                  isOfflineReady ? 'text-[#34C759]' : 'text-[#86868B]'
                }`}
              />
              <span>
                App shell & local fonts:{' '}
                {verifiedCoreOffline
                  ? `Verified cached (${verifiedAssetCount} service worker entries)`
                  : 'Waiting for service worker precache'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${
                  verifiedFaceModelOffline ? 'text-[#34C759]' : 'text-[#86868B]'
                }`}
              />
              <span>
                People recognition: {detectorStatus.note} ·{' '}
                {verifiedFaceModelOffline ? 'Model precached offline' : 'Served from local /mediapipe/'}
              </span>
            </div>
          </section>

          <hr className="border-[#E5E5EA] dark:border-[#2C2C2E]" />

          {/* 5. Danger Zone: Delete All Local Data */}
          <section className="space-y-2.5 rounded-xl border border-[#FF3B30]/35 bg-[#FF3B30]/6 p-4">
            <div className="flex items-center gap-2 font-semibold text-[#D70015] dark:text-[#FF6961]">
              <Trash2 className="h-4 w-4" />
              <span>Delete All Local Data</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              Permanently erases IndexedDB photos, thumbnails, albums, OPFS original files, local
              overrides, and passphrase keys. Type <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">DELETE</strong> to confirm.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={wipeConfirmText}
                onChange={(e) => setWipeConfirmText(e.target.value)}
                placeholder="Type DELETE"
                aria-label="Type DELETE to confirm wiping all local data"
                className="min-h-[44px] flex-1 rounded-xl border border-[#E5E5EA] bg-white px-3 text-xs text-[#1D1D1F] outline-none focus-visible:border-[#FF3B30] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              />
              <button
                type="button"
                disabled={wipeConfirmText.trim().toUpperCase() !== 'DELETE' || busyAction === 'wipe'}
                onClick={() => void handleWipeAll()}
                className="min-h-[44px] rounded-xl bg-[#FF3B30] px-4 font-medium text-white transition-colors hover:bg-[#E0352B] disabled:opacity-45"
              >
                Delete All Local Data
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
