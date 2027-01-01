import React from 'react';
import { WifiOff, Download } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-500/12 border-b border-amber-500/25 px-4 py-2 flex items-center justify-between gap-2 text-xs text-amber-200"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
        <span className="truncate">
          <strong>Offline Mode:</strong> Showing saved library and downloaded tracks.
        </span>
      </div>
      <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-amber-300/85 shrink-0">
        <Download className="w-3 h-3" />
        Downloads Ready
      </span>
    </div>
  );
};
