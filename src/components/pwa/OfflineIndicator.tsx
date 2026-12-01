import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-0 inset-x-0 z-50 bg-[#0B1220] text-white pt-safe border-b border-white/10"
    >
      <div className="px-4 py-2 flex items-center justify-center gap-2 text-xs font-medium">
        <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span>You are offline — showing cached data where available</span>
      </div>
    </div>
  );
}
