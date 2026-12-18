import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const { isOnline } = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl border border-[#E5E5EA] bg-[#F5F5F7]/95 px-3.5 py-2 text-xs font-medium text-[#1D1D1F] shadow-lg backdrop-blur-xl dark:border-[#2C2C2E] dark:bg-[#1C1C1E]/95 dark:text-[#F5F5F7]"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#FF9500]" />
      <span>Offline Mode — Running locally from device cache</span>
    </div>
  );
}
