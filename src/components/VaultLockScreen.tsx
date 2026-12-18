import { Lock, ShieldAlert, Unlock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { verifyPassphrase } from '../utils/cryptoVault';

interface VaultLockScreenProps {
  onUnlocked: (key: CryptoKey) => void;
  onResetVault: () => Promise<void>;
}

export function VaultLockScreen({ onUnlocked, onResetVault }: VaultLockScreenProps) {
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) {
      setError('Enter your local vault passphrase.');
      return;
    }
    setChecking(true);
    setError('');
    try {
      const key = await verifyPassphrase(passphrase);
      if (!key) {
        setError('Incorrect passphrase. Your local key could not unlock this vault.');
      } else {
        setPassphrase('');
        onUnlocked(key);
      }
    } catch {
      setError('Unable to verify passphrase in this browser.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-white p-4 text-[#1D1D1F] dark:bg-black dark:text-[#F5F5F7]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7]/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8 dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#0A84FF]">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-semibold tracking-tight">
              Gallery Vault Locked
            </h1>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              100% local Web Crypto encryption · Zero network access
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
          Your local archive is protected with a device-only AES-GCM passphrase. Enter your
          passphrase to decrypt your photos and albums in memory.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3">
          <div>
            <label htmlFor="vault-unlock-pass" className="sr-only">
              Vault passphrase
            </label>
            <input
              ref={inputRef}
              id="vault-unlock-pass"
              type="password"
              autoComplete="current-password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Enter local passphrase"
              className="min-h-[44px] w-full rounded-xl border border-[#E5E5EA] bg-white px-3.5 text-sm text-[#1D1D1F] placeholder-[#6E6E73] outline-none focus-visible:border-[#007AFF] focus-visible:ring-2 focus-visible:ring-[#007AFF]/40 dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:placeholder-[#98989D] dark:focus-visible:border-[#0A84FF]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#D70015] dark:text-[#FF6961]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={checking}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#007AFF] px-4 text-sm font-medium text-white transition-colors hover:bg-[#0066D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-2 disabled:opacity-60 dark:bg-[#0A84FF] dark:hover:bg-[#2390FF]"
          >
            <Unlock className="h-4 w-4" />
            <span>{checking ? 'Decrypting…' : 'Unlock Local Gallery'}</span>
          </button>
        </form>

        <div className="mt-6 border-t border-[#E5E5EA] pt-4 dark:border-[#2C2C2E]">
          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="min-h-[44px] w-full rounded-lg text-xs font-medium text-[#6E6E73] transition-colors hover:text-[#D70015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B30] dark:text-[#98989D] dark:hover:text-[#FF6961]"
            >
              Forgot passphrase? Delete all local encrypted data
            </button>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-[#FF3B30]/30 bg-[#FF3B30]/8 p-3">
              <div className="flex items-start gap-2 text-xs text-[#D70015] dark:text-[#FF6961]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Passphrases cannot be recovered. Deleting local data permanently erases all
                  encrypted photos and albums from this browser.
                </span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmWipe(false)}
                  className="min-h-[40px] rounded-lg border border-[#E5E5EA] bg-white px-3 text-xs font-medium text-[#1D1D1F] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onResetVault();
                  }}
                  className="min-h-[40px] rounded-lg bg-[#FF3B30] px-3 text-xs font-medium text-white hover:bg-[#E0352B]"
                >
                  Confirm Wipe
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
