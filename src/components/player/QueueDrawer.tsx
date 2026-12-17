import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Trash2,
  ListMusic,
  Play,
  Pause,
  Heart,
  Plus,
  Shuffle,
  ListPlus,
  Sparkles,
  ChevronUp,
  ChevronDown,
  ListStart,
  RefreshCw,
  Bookmark,
  Layers,
  Check,
  ThumbsDown,
  Radio,
} from 'lucide-react';
import { usePlayer } from '../../services/player/playerContext';
import { AutoPlayMode, getPrimaryArtistLabel } from '../../services/player/userInterestEngine';
import { dbService } from '../../services/storage/indexedDbService';
import { Track } from '../../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { AddToPlaylistModal } from '../track/AddToPlaylistModal';
import { checkCrossfadeCompatibility } from '../../services/player/smartPlaybackEngine';

function formatDuration(sec?: number): string {
  if (!sec || !isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const s = total % 60;
  return `${mins}:${s.toString().padStart(2, '0')}`;
}

export const QueueDrawer: React.FC = () => {
  const {
    queue,
    queueIndex,
    showQueueDrawer,
    setShowQueueDrawer,
    playTrack,
    playQueueIndex,
    togglePlayPause,
    addToQueue,
    playNext,
    moveQueueItem,
    removeFromQueue,
    clearQueue,
    refreshUserInterestUpcoming,
    isShuffled,
    shuffleMode,
    setShuffleMode,
    dedupeQueue,
    listQueueSnapshots,
    createQueueSnapshot,
    restoreQueueSnapshot,
    removeQueueSnapshot,
    gaplessPlayback,
    setGaplessPlayback,
    crossfadeSeconds,
    inPlayerVideoMode,
    toggleShuffle,
    currentTrack,
    isPlaying,
    userInterestCluster,
    userInterestUpcoming,
    autoPlayEnabled,
    setAutoPlayEnabled,
    autoPlayMode,
    setAutoPlayMode,
    isLoadingInterest,
    dismissRecommendation,
    undoDismissRecommendation,
    startInterestRadio,
  } = usePlayer();

  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | null>(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);
  const [dismissNotice, setDismissNotice] = useState<{ track: Track; scope: 'track' | 'artist' } | null>(null);
  const [showBackups, setShowBackups] = useState(false);
  const [snapshots, setSnapshots] = useState(() => listQueueSnapshots());

  useEffect(() => {
    if (!dismissNotice) return;
    const timer = setTimeout(() => setDismissNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [dismissNotice]);

  useEffect(() => {
    let mounted = true;
    const syncFavorites = () => {
      dbService.getFavorites().then((list) => {
        if (!mounted) return;
        setFavoriteIds(new Set(list.map((t) => t.id)));
      });
    };

    syncFavorites();
    setSnapshots(listQueueSnapshots());
    window.addEventListener('novamusic:favorites-changed', syncFavorites);
    return () => {
      mounted = false;
      window.removeEventListener('novamusic:favorites-changed', syncFavorites);
    };
  }, [showQueueDrawer]);

  useEffect(() => {
    if (!showQueueDrawer) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowQueueDrawer(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showQueueDrawer, setShowQueueDrawer]);

  const upcomingQueueEntries = useMemo(() => {
    const startIndex = queueIndex >= 0 ? queueIndex + 1 : 0;
    const entries: { track: Track; actualIndex: number }[] = [];
    for (let i = startIndex; i < queue.length; i++) {
      entries.push({ track: queue[i], actualIndex: i });
    }
    return entries;
  }, [queue, queueIndex]);

  const crossfadeCompat = checkCrossfadeCompatibility({
    inVideoMode: inPlayerVideoMode,
    isCurrentPreviewOnly: currentTrack?.playbackType === 'preview',
    gaplessPlayback,
    crossfadeSeconds,
  });

  const handleToggleFavorite = async (track: Track, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = await dbService.toggleFavorite(track);
    setFavoriteIds((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(track.id);
      else copy.delete(track.id);
      return copy;
    });
  };

  if (!showQueueDrawer) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm select-none"
        onClick={() => setShowQueueDrawer(false)}
      >
        <div
          className="w-full max-w-md h-full bg-[var(--nm-surface-modal)] border-l border-[var(--nm-border-strong)] shadow-2xl flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="p-4 border-b border-white/10 space-y-2.5 bg-black/25">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ListMusic className="w-4 h-4 text-violet-400" />
                <h3 className="font-bold text-sm text-white">Play Queue</h3>
                <span className="text-xs text-neutral-400 font-mono tabular-nums">
                  ({upcomingQueueEntries.length} up next)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  className={`p-1.5 rounded-lg transition text-xs flex items-center gap-1 ${
                    isShuffled
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                      : 'hover:bg-white/10 text-neutral-400 hover:text-white'
                  }`}
                  title={isShuffled ? 'Shuffle Active' : 'Enable Shuffle'}
                  aria-label="Toggle Shuffle"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>

                {upcomingQueueEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="p-1.5 px-2 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-rose-400 transition text-xs flex items-center gap-1"
                    title="Clear upcoming queue"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowQueueDrawer(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition"
                  aria-label="Close Play Queue"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Smart Playback Control Strip: Shuffle Mode, Gapless, Dedupe, Queue Backups */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShuffleMode(shuffleMode === 'smart' ? 'random' : 'smart')}
                  className={`px-2 py-1 rounded-lg border font-semibold transition cursor-pointer ${
                    shuffleMode === 'smart'
                      ? 'bg-violet-500/20 text-violet-200 border-violet-400/35'
                      : 'bg-white/5 text-slate-300 border-white/10'
                  }`}
                  title="Switch between Smart Shuffle (artist diversity & discovery balance) and Pure Random"
                >
                  {shuffleMode === 'smart' ? 'Smart Shuffle' : 'True Random'}
                </button>
                <button
                  type="button"
                  onClick={() => setGaplessPlayback(!gaplessPlayback)}
                  className={`px-2 py-1 rounded-lg border font-semibold transition cursor-pointer ${
                    gaplessPlayback
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/30'
                      : 'bg-white/5 text-slate-400 border-white/10'
                  }`}
                  title={crossfadeCompat.reason || 'Pre-warms upcoming stream for gapless playback'}
                >
                  {gaplessPlayback ? 'Gapless ON' : 'Gapless OFF'}
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const removed = dedupeQueue();
                    setQueueNotice(
                      removed > 0
                        ? `Removed ${removed} duplicate track${removed > 1 ? 's' : ''} from queue.`
                        : 'No duplicate tracks found in upcoming queue.'
                    );
                    setTimeout(() => setQueueNotice(null), 2600);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                  title="Remove duplicate tracks from upcoming queue"
                >
                  <Layers className="w-3 h-3" />
                  <span>Dedupe</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBackups((p) => !p)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border transition cursor-pointer ${
                    showBackups
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/30'
                      : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                  }`}
                  title="Backup and restore playback queues"
                >
                  <Bookmark className="w-3 h-3" />
                  <span>Backups</span>
                </button>
              </div>
            </div>

            {queueNotice && (
              <div className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                <span>{queueNotice}</span>
              </div>
            )}

            {showBackups && (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-200">
                    Saved Queue Backups ({snapshots.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      createQueueSnapshot();
                      setSnapshots(listQueueSnapshots());
                    }}
                    disabled={queue.length === 0}
                    className="px-2 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-black font-bold text-[10px] cursor-pointer"
                  >
                    + Save Current Queue
                  </button>
                </div>
                {snapshots.length === 0 ? (
                  <p className="text-[11px] text-slate-400">No queue backups saved yet.</p>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex items-center justify-between gap-2 text-[11px] bg-black/30 rounded-lg px-2 py-1"
                      >
                        <button
                          type="button"
                          onClick={() => restoreQueueSnapshot(snap)}
                          className="text-left text-slate-200 hover:text-cyan-300 truncate flex-1 cursor-pointer"
                        >
                          {snap.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            removeQueueSnapshot(snap.id);
                            setSnapshots(listQueueSnapshots());
                          }}
                          className="p-1 text-slate-400 hover:text-rose-400"
                          aria-label={`Delete backup ${snap.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Scrollable Queue Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
            {/* 1. Now Playing */}
            {currentTrack && (
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 px-1">
                  Now Playing
                </span>
                <div
                  onClick={togglePlayPause}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-violet-600/20 border border-violet-500/35 text-white cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-xl bg-neutral-900 overflow-hidden shrink-0 relative border border-white/10">
                      <img
                        src={getTrackArtwork(currentTrack)}
                        alt={currentTrack.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = generateDistinctiveArtworkUrl(
                            currentTrack.title,
                            currentTrack.artist
                          );
                          if ((e.target as HTMLImageElement).src !== fb) {
                            (e.target as HTMLImageElement).src = fb;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-white" />
                        ) : (
                          <Play className="w-4 h-4 fill-white translate-x-0.5" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h5 className="font-bold text-xs sm:text-sm text-white truncate">
                        {currentTrack.title}
                      </h5>
                      <p className="text-[11px] text-neutral-300 truncate">{currentTrack.artist}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleToggleFavorite(currentTrack, e)}
                      className={`p-1.5 rounded-lg transition ${
                        favoriteIds.has(currentTrack.id)
                          ? 'text-rose-500 hover:bg-rose-500/10'
                          : 'text-neutral-300 hover:text-rose-400 hover:bg-white/10'
                      }`}
                      title={
                        favoriteIds.has(currentTrack.id)
                          ? 'Remove from Liked Songs'
                          : 'Save to Liked Songs'
                      }
                      aria-label="Toggle favorite"
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          favoriteIds.has(currentTrack.id) ? 'fill-rose-500' : ''
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlaylistModalTrack(currentTrack);
                      }}
                      className="p-1.5 rounded-lg text-neutral-300 hover:text-violet-300 hover:bg-white/10 transition"
                      title="Add to Playlist"
                      aria-label="Add to Playlist"
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. Up Next in Queue */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Up Next in Queue
                </span>
                <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                  {upcomingQueueEntries.length}
                </span>
              </div>

              {upcomingQueueEntries.length === 0 ? (
                <div className="text-center py-5 px-4 rounded-2xl bg-white/[0.02] border border-white/5 text-neutral-400 text-xs">
                  {currentTrack
                    ? 'No manual queue tracks after this song. Personalized auto-play picks will continue automatically below.'
                    : 'Your playback queue is empty. Play any song or pick a suggestion below.'}
                </div>
              ) : (
                upcomingQueueEntries.map(({ track, actualIndex }, displayIdx) => {
                  const isFav = favoriteIds.has(track.id);
                  const fb = generateDistinctiveArtworkUrl(track.title, track.artist);
                  return (
                    <div
                      key={`${track.id}-${actualIndex}`}
                      onClick={() => playQueueIndex(actualIndex)}
                      className="group flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-white/[0.06] text-neutral-300 cursor-pointer transition border border-transparent hover:border-white/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-5 text-center text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
                          {displayIdx + 1}
                        </span>
                        <div className="w-9 h-9 rounded-lg bg-neutral-900 overflow-hidden shrink-0 relative border border-white/5">
                          <img
                            src={getTrackArtwork(track)}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              if (target.src !== fb) target.src = fb;
                            }}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                            <Play className="w-3.5 h-3.5 fill-white translate-x-0.5" />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <h5 className="font-semibold text-xs text-white truncate">
                            {track.title}
                          </h5>
                          <p className="text-[11px] text-neutral-400 truncate">{track.artist}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-[11px] font-mono tabular-nums text-neutral-500 mr-1 hidden sm:inline">
                          {formatDuration(track.durationSeconds)}
                        </span>
                        {displayIdx > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playNext(track);
                            }}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-cyan-300 hover:bg-white/10 transition opacity-80 sm:opacity-0 sm:group-hover:opacity-100"
                            title="Play Next"
                            aria-label={`Play ${track.title} next`}
                          >
                            <ListStart className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={displayIdx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveQueueItem(actualIndex, actualIndex - 1);
                          }}
                          className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 disabled:opacity-25 disabled:pointer-events-none transition"
                          title="Move up"
                          aria-label={`Move ${track.title} up`}
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={displayIdx === upcomingQueueEntries.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveQueueItem(actualIndex, actualIndex + 1);
                          }}
                          className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 disabled:opacity-25 disabled:pointer-events-none transition"
                          title="Move down"
                          aria-label={`Move ${track.title} down`}
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleToggleFavorite(track, e)}
                          className={`p-1.5 rounded-lg transition ${
                            isFav
                              ? 'text-rose-500 hover:bg-rose-500/10'
                              : 'text-neutral-400 hover:text-rose-400 hover:bg-white/10'
                          }`}
                          title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                          aria-label="Toggle favorite"
                        >
                          <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-rose-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFromQueue(actualIndex);
                          }}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-white/10 transition"
                          title="Remove from queue"
                          aria-label={`Remove ${track.title} from queue`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* 3. Up Next: Auto-Play Radio */}
            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  aria-pressed={autoPlayEnabled}
                  onClick={() => setAutoPlayEnabled(!autoPlayEnabled)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                    autoPlayEnabled
                      ? 'bg-violet-500/20 text-violet-200 border-violet-400/35'
                      : 'bg-white/5 text-neutral-400 border-white/10 hover:text-white'
                  }`}
                  title={autoPlayEnabled ? 'Turn Auto-Play off' : 'Turn Auto-Play on'}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{autoPlayEnabled ? 'Auto-Play ON' : 'Auto-Play OFF'}</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                    {userInterestUpcoming.length}
                  </span>
                  <button
                    type="button"
                    onClick={refreshUserInterestUpcoming}
                    disabled={isLoadingInterest || !currentTrack}
                    className="nm-btn-glass inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-violet-500/20 text-neutral-300 hover:text-violet-200 border border-white/10 text-[10px] font-semibold transition cursor-pointer disabled:opacity-45"
                    title="Refresh upcoming picks"
                    aria-label="Refresh upcoming picks"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingInterest ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {/* Mix Mode Selector */}
              <div
                role="group"
                aria-label="Auto-play mix style"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10"
              >
                {(
                  [
                    { id: 'familiar', label: 'Familiar' },
                    { id: 'balanced', label: 'Balanced' },
                    { id: 'discover', label: 'Discover' },
                  ] as Array<{ id: AutoPlayMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={autoPlayMode === opt.id}
                    onClick={() => setAutoPlayMode(opt.id)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      autoPlayMode === opt.id
                        ? 'bg-violet-600/80 text-white shadow-sm'
                        : 'text-neutral-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {userInterestCluster && (
                <p className="text-[11px] text-neutral-400 px-1 truncate">
                  {userInterestCluster}
                </p>
              )}

              {dismissNotice && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-[11px] text-neutral-200">
                  <span className="truncate">
                    {dismissNotice.scope === 'artist'
                      ? `Less from ${getPrimaryArtistLabel(dismissNotice.track.artist) || dismissNotice.track.artist}`
                      : `Removed "${dismissNotice.track.title}"`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {dismissNotice.scope === 'track' && getPrimaryArtistLabel(dismissNotice.track.artist) && (
                      <button
                        type="button"
                        onClick={() => {
                          dismissRecommendation(dismissNotice.track, 'artist');
                          setDismissNotice({ track: dismissNotice.track, scope: 'artist' });
                        }}
                        className="text-neutral-300 hover:text-rose-300 font-semibold underline-offset-2 hover:underline cursor-pointer"
                      >
                        Less from {getPrimaryArtistLabel(dismissNotice.track.artist)}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        undoDismissRecommendation(dismissNotice.track);
                        setDismissNotice(null);
                      }}
                      className="text-cyan-300 hover:text-cyan-200 font-bold cursor-pointer"
                    >
                      Undo
                    </button>
                  </div>
                </div>
              )}

              {!autoPlayEnabled ? (
                <p className="text-xs text-neutral-400 px-2 py-3 rounded-xl bg-white/[0.02] border border-white/5 text-center">
                  Auto-play is paused. Turn it on to keep similar songs playing.
                </p>
              ) : userInterestUpcoming.length === 0 ? (
                <div className="text-center py-5 px-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-2.5">
                  <p className="text-xs text-neutral-400">
                    {isLoadingInterest
                      ? 'Building recommendations for your taste...'
                      : 'Start a personalized mix that adapts to what you play.'}
                  </p>
                  {!isLoadingInterest && (
                    <button
                      type="button"
                      onClick={() => void startInterestRadio()}
                      className="nm-btn-cta inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Start Interest Radio</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  {userInterestUpcoming.slice(0, 10).map((track, idx) => {
                    const isFav = favoriteIds.has(track.id);
                    const fb = generateDistinctiveArtworkUrl(track.title, track.artist);
                    return (
                      <div
                        key={`interest-${track.id}-${idx}`}
                        className="group flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-white/[0.06] text-neutral-300 transition border border-transparent hover:border-violet-500/20"
                      >
                        <button
                          type="button"
                          onClick={() => playTrack(track, undefined, 'autoplay')}
                          aria-label={`Play ${track.title} by ${track.artist}`}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-lg bg-neutral-900 overflow-hidden shrink-0 relative border border-white/5">
                            <img
                              src={getTrackArtwork(track)}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                if (target.src !== fb) target.src = fb;
                              }}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                              <Play className="w-3.5 h-3.5 fill-white translate-x-0.5" />
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <h5 className="font-semibold text-xs text-white truncate group-hover:text-violet-300 transition">
                              {track.title}
                            </h5>
                            <p className="text-[11px] text-neutral-400 truncate">{track.artist}</p>
                            {track.recommendationReason && (
                              <p className="text-[10px] text-violet-300/80 truncate mt-0.5">
                                {track.recommendationReason}
                              </p>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => playNext(track)}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-cyan-300 hover:bg-white/10 transition cursor-pointer"
                            title="Play Next"
                            aria-label={`Play ${track.title} next`}
                          >
                            <ListStart className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => addToQueue(track)}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-cyan-300 hover:bg-white/10 transition cursor-pointer"
                            title="Add to Queue"
                            aria-label={`Add ${track.title} to queue`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => handleToggleFavorite(track, e)}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              isFav
                                ? 'text-rose-500 hover:bg-rose-500/10'
                                : 'text-neutral-400 hover:text-rose-400 hover:bg-white/10'
                            }`}
                            title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                            aria-label={`Toggle favorite for ${track.title}`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-rose-500' : ''}`} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              dismissRecommendation(track, 'track');
                              setDismissNotice({ track, scope: 'track' });
                            }}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-white/10 transition cursor-pointer"
                            title="Not interested"
                            aria-label={`Not interested in ${track.title}`}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {playlistModalTrack && (
        <AddToPlaylistModal
          track={playlistModalTrack}
          onClose={() => setPlaylistModalTrack(null)}
        />
      )}
    </>
  );
};
