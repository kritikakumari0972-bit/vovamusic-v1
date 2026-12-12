import React, { useState, useEffect } from 'react';
import { History, Trash2, Clock } from 'lucide-react';
import { Track } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { TrackRow } from '../track/TrackRow';

interface HistoryItem {
  id: string;
  track: Track;
  timestamp: number;
}

interface HistoryViewProps {
  onOpenArtist?: (artistName: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({ onOpenArtist }) => {
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadHistory = async () => {
    const list = await dbService.getHistory(100);
    setHistoryItems(list);
  };

  useEffect(() => {
    loadHistory();
    const handleSync = () => {
      loadHistory();
    };
    window.addEventListener('novamusic:history-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:history-changed', handleSync);
    };
  }, []);

  const handleClearHistory = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    await dbService.clearHistory();
    setHistoryItems([]);
  };

  const tracks = historyItems.map((h) => h.track);

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <History className="w-6 h-6 text-violet-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Listening History</h2>
          </div>
          <p className="text-xs text-neutral-400">
            Recently played songs recorded across your local sessions
          </p>
        </div>

        {historyItems.length > 0 && (
          <button
            onClick={handleClearHistory}
            onMouseLeave={() => setConfirmClear(false)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              confirmClear
                ? 'nm-btn-danger bg-rose-500/20 text-rose-300 border-rose-500/30'
                : 'nm-btn-glass bg-white/5 hover:bg-rose-500/20 text-neutral-300 hover:text-rose-300 border-white/10'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{confirmClear ? 'Confirm Clear' : 'Clear History'}</span>
          </button>
        )}
      </div>

      {/* History Items List */}
      <div className="space-y-1">
        {historyItems.length === 0 ? (
          <div className="text-center py-20 bg-white/[0.01] rounded-3xl border border-white/5 p-8 max-w-md mx-auto space-y-3">
            <Clock className="w-10 h-10 text-neutral-500 mx-auto" />
            <h4 className="font-bold text-white text-base">No Listening History Yet</h4>
            <p className="text-xs text-neutral-400">
              When you play songs, they will automatically appear here so you can easily replay your favorites.
            </p>
          </div>
        ) : (
          historyItems.map((item, idx) => (
            <div key={item.id} className="relative">
              <TrackRow
                track={item.track}
                index={idx}
                onPlayQueue={tracks}
                onOpenArtist={onOpenArtist}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
};
