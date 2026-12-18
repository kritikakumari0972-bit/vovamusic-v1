import React, { useState, useEffect, useMemo } from 'react';
import { Trash2, Clock, Play, Shuffle, Search, X, Compass } from 'lucide-react';
import { Track } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';
import { ActiveNavTab } from '../layout/Sidebar';

interface HistoryItem {
  id: string;
  track: Track;
  timestamp: number;
}

interface HistoryViewProps {
  onOpenArtist?: (artistName: string) => void;
  onNavigate?: (tab: ActiveNavTab) => void;
}

type HistoryBucket = 'Today' | 'Yesterday' | 'This Week' | 'Earlier';

const DAY_MS = 24 * 60 * 60 * 1000;

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const HistoryView: React.FC<HistoryViewProps> = ({ onOpenArtist, onNavigate }) => {
  const { playTrack } = usePlayer();
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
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
    setSearchQuery('');
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return historyItems;
    return historyItems.filter(
      (item) =>
        item.track.title.toLowerCase().includes(q) ||
        item.track.artist.toLowerCase().includes(q) ||
        (item.track.album || '').toLowerCase().includes(q)
    );
  }, [historyItems, searchQuery]);

  const tracks = useMemo(() => filteredItems.map((h) => h.track), [filteredItems]);

  const groupedItems = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - DAY_MS;
    const startOfWeek = startOfToday - 6 * DAY_MS;

    const buckets: Record<HistoryBucket, Array<{ item: HistoryItem; flatIndex: number }>> = {
      Today: [],
      Yesterday: [],
      'This Week': [],
      Earlier: [],
    };

    filteredItems.forEach((item, flatIndex) => {
      if (item.timestamp >= startOfToday) {
        buckets.Today.push({ item, flatIndex });
      } else if (item.timestamp >= startOfYesterday) {
        buckets.Yesterday.push({ item, flatIndex });
      } else if (item.timestamp >= startOfWeek) {
        buckets['This Week'].push({ item, flatIndex });
      } else {
        buckets.Earlier.push({ item, flatIndex });
      }
    });

    return (['Today', 'Yesterday', 'This Week', 'Earlier'] as HistoryBucket[])
      .map((label) => ({ label, entries: buckets[label] }))
      .filter((group) => group.entries.length > 0);
  }, [filteredItems]);

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    playTrack(tracks[0], tracks);
  };

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    playTrack(shuffled[0], shuffled);
  };

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">History</h1>
          <p className="text-sm text-neutral-400">
            Recently played songs on this device.
          </p>
        </div>

        {historyItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
              className="nm-btn-cta inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All</span>
            </button>
            <button
              type="button"
              onClick={handleShuffle}
              disabled={tracks.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-full bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white whitespace-nowrap transition cursor-pointer disabled:opacity-40"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
            <button
              type="button"
              onClick={handleClearHistory}
              onMouseLeave={() => setConfirmClear(false)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-full text-xs font-semibold border whitespace-nowrap transition cursor-pointer ${
                confirmClear
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/35'
                  : 'bg-white/[0.04] hover:bg-rose-500/10 text-neutral-300 hover:text-rose-400 border-white/10'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmClear ? 'Confirm Clear' : 'Clear'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Filter Bar */}
      {historyItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter history..."
              className="w-full pl-9 pr-8 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <span className="text-xs text-neutral-400 tabular-nums">
            {filteredItems.length} {filteredItems.length === 1 ? 'song' : 'songs'}
          </span>
        </div>
      )}

      {/* Grouped History List */}
      {historyItems.length === 0 ? (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] py-20 px-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-[var(--nm-border)] flex items-center justify-center mx-auto text-neutral-300">
            <Clock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-bold text-white">No listening history yet</h2>
            <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
              Songs you play will show up here so you can jump back in anytime.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="nm-btn-cta inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer"
            >
              <Compass className="w-4 h-4" />
              <span>Discover Music</span>
            </button>
          )}
        </div>
      ) : groupedItems.length === 0 ? (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] py-12 px-6 text-center space-y-1.5">
          <p className="text-sm font-semibold text-white">No matching songs</p>
          <p className="text-xs text-neutral-400">Try a different title, artist, or album.</p>
        </div>
      ) : (
        <div className="space-y-7">
          {groupedItems.map((group) => (
            <section key={group.label} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 pb-1 border-b border-[var(--nm-border)]">
                <h2 className="text-sm font-bold text-white">{group.label}</h2>
                <span className="text-xs text-neutral-500 tabular-nums">{group.entries.length}</span>
              </div>
              <div className="space-y-0.5">
                {group.entries.map(({ item, flatIndex }) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <TrackRow
                        track={item.track}
                        index={flatIndex}
                        onPlayQueue={tracks}
                        onOpenArtist={onOpenArtist}
                      />
                    </div>
                    <span className="hidden sm:inline text-[11px] text-neutral-500 tabular-nums whitespace-nowrap shrink-0 pr-2">
                      {formatRelativeTime(item.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
