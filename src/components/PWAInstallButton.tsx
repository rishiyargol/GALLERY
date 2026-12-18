import { Download, Share, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        title="Install Gallery as a standalone offline desktop or mobile app"
        className={
          compact
            ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#007AFF]/30 bg-[#007AFF]/10 px-2.5 text-xs font-medium text-[#007AFF] transition-colors hover:bg-[#007AFF]/20 dark:border-[#0A84FF]/40 dark:bg-[#0A84FF]/15 dark:text-[#0A84FF]'
            : 'flex w-full items-center justify-center gap-2 rounded-lg bg-[#007AFF] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0066D6] dark:bg-[#0A84FF] dark:hover:bg-[#2390FF]'
        }
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#E5E5EA] bg-[#F5F5F7] px-2.5 text-xs font-medium text-[#1D1D1F] dark:border-[#2C2C2E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]'
              : 'flex w-full items-center justify-center gap-2 rounded-lg border border-[#E5E5EA] bg-white px-3 py-2 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] dark:border-[#2C2C2E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]'
          }
        >
          <Smartphone className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7]/95 p-6 shadow-2xl backdrop-blur-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95"
            >
              <h3 className="font-display text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Install Gallery Offline
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                1. Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-[#007AFF]" />{' '}
                <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">Share</strong> button in Safari.
                <br />
                2. Tap <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">Add to Home Screen</strong> to launch Gallery offline as an independent app.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-9 w-full rounded-lg bg-[#007AFF] text-xs font-medium text-white dark:bg-[#0A84FF]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
