import { useEffect, useRef } from 'react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Tab') {
        const focusables = [cancelBtnRef.current, confirmBtnRef.current].filter(
          (el): el is HTMLButtonElement => Boolean(el)
        );
        if (focusables.length === 2) {
          if (e.shiftKey && document.activeElement === focusables[0]) {
            e.preventDefault();
            focusables[1].focus();
          } else if (!e.shiftKey && document.activeElement === focusables[1]) {
            e.preventDefault();
            focusables[0].focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      onClick={onCancel}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm dark:bg-black/80"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7]/95 p-6 shadow-2xl backdrop-blur-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95"
      >
        <h3
          id="confirm-modal-title"
          className="font-display text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
        >
          {title}
        </h3>
        <p
          id="confirm-modal-desc"
          className="mt-2 text-sm leading-relaxed text-[#6E6E73] dark:text-[#98989D]"
        >
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-lg border border-[#E5E5EA] bg-white px-4 text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-[#EAEAEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] dark:border-[#3A3A3C] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:hover:bg-[#3A3A3C]"
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-medium text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              destructive
                ? 'bg-[#FF3B30] hover:bg-[#E0352B] focus-visible:ring-[#FF3B30] dark:bg-[#FF453A] dark:hover:bg-[#FF5B52]'
                : 'bg-[#007AFF] hover:bg-[#0066D6] focus-visible:ring-[#007AFF] dark:bg-[#0A84FF] dark:hover:bg-[#2390FF]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
