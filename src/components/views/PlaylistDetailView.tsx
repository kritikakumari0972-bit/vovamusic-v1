import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Play,
  Shuffle,
  Trash2,
  Music,
  Clock,
  Plus,
  Search,
  Check,
  X,
  Sparkles,
  RefreshCw,
  Folder,
} from 'lucide-react';
import { Playlist, Track } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { evaluateSmartPlaylist } from '../../services/storage/smartPlaylists';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';
import { SearchEngine } from '../../services/api/searchEngine';
import { getTrackArtwork, normalizeArtworkUrl } from '../../utils/artworkHelper';
import { TrackArtworkImage } from '../common/TrackArtworkImage';
import { SonicFetchingAnimation, SonicBufferingIndicator } from '../common/SonicFetchingAnimation';

interface PlaylistDetailViewProps {
  playlist: Playlist;
  onBack: () => void;
  onOpenArtist?: (artistName: string) => void;
}

export const PlaylistDetailView: React.FC<PlaylistDetailViewProps> = ({
  playlist,
  onBack,
  onOpenArtist,
}) => {
  const { playTrack } = usePlayer();
  const [livePlaylist, setLivePlaylist] = useState<Playlist>(playlist);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);

  // Inline song picker / search-to-add state (standard playlists)
  const [showAddSongsPanel, setShowAddSongsPanel] = useState(
    !playlist.isSmart && (playlist.trackIds?.length || 0) === 0
  );
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [suggestedLibraryTracks, setSuggestedLibraryTracks] = useState<Track[]>([]);
  const [isSearchingAdd, setIsSearchingAdd] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [ambientFailed, setAmbientFailed] = useState(false);
  const [failedCollageIndexes, setFailedCollageIndexes] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    setShowAddSongsPanel(!playlist.isSmart && (playlist.trackIds?.length || 0) === 0);
    setAddSearchQuery('');
    setSearchResults([]);
    setCoverFailed(false);
    setAmbientFailed(false);
    setFailedCollageIndexes(new Set());
  }, [playlist.id, playlist.isSmart, playlist.trackIds?.length]);

  const loadPlaylistTracks = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true);
      try {
        const [storedPlaylists, favs, downloads, historyItems, localTracks, analytics] =
          await Promise.all([
            dbService.getPlaylists(),
            dbService.getFavorites(),
            dbService.getDownloads(),
            dbService.getHistory(100),
            dbService.getLocalTracks(),
            dbService.getAnalyticsEvents(1000),
          ]);

        if (isCancelled?.()) return;

        const activePl = storedPlaylists.find((p) => p.id === playlist.id) || playlist;
        setLivePlaylist(activePl);

        // Unified library pool including imported local tracks
        const poolMap = new Map<string, Track>();
        const addPool = (t: Track) => {
          if (t?.id && !poolMap.has(t.id)) {
            poolMap.set(t.id, dbService.applyMetadataOverride(t));
          }
        };

        (Array.isArray(activePl.tracks) ? activePl.tracks : []).forEach(addPool);
        favs.forEach(addPool);
        localTracks.forEach((lr) => addPool(lr.track));
        historyItems.forEach((h) => addPool(h.track));
        downloads.forEach((d) =>
          addPool({
            id: d.trackId,
            title: d.title,
            artist: d.artist,
            album: d.album,
            durationSeconds: d.durationSeconds,
            artworkUrl: d.artworkUrl,
            primarySource: d.sourceProvider,
            playbackType: 'downloaded',
            audioSpecs: d.audioSpecs,
            availableSources: [
              {
                provider: d.sourceProvider,
                providerTrackId: d.trackId,
                isFullTrack: true,
                isDownloadable: false,
              },
            ],
          })
        );

        const pool = Array.from(poolMap.values());

        if (activePl.isSmart && activePl.smartRules?.length) {
          const favoriteIds = new Set(favs.map((f) => f.id));
          const playCounts = new Map<string, number>();
          historyItems.forEach((h) => {
            playCounts.set(h.track.id, (playCounts.get(h.track.id) || 0) + 1);
          });
          analytics.forEach((ev) => {
            playCounts.set(ev.trackId, Math.max(playCounts.get(ev.trackId) || 0, 1));
          });

          const smartResolved = evaluateSmartPlaylist(activePl, pool, {
            favoriteIds,
            playCounts,
          });
          setTracks(smartResolved);
        } else {
          const resolved: Track[] = [];
          for (const id of activePl.trackIds || []) {
            const match = poolMap.get(id);
            if (match && !resolved.some((r) => r.id === match.id)) {
              resolved.push(match);
            }
          }
          setTracks(resolved);
        }

        const suggestions: Track[] = [];
        const seenSuggestionIds = new Set<string>();
        for (const candidate of [
          ...favs,
          ...localTracks.map((lr) => lr.track),
          ...historyItems.map((h) => h.track),
        ]) {
          if (!candidate || seenSuggestionIds.has(candidate.id)) continue;
          seenSuggestionIds.add(candidate.id);
          suggestions.push(candidate);
        }
        setSuggestedLibraryTracks(suggestions.slice(0, 12));
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [playlist]
  );

  useEffect(() => {
    let cancelled = false;
    const checkCancelled = () => cancelled;
    loadPlaylistTracks(checkCancelled);
    const handleSync = () => {
      if (!cancelled) loadPlaylistTracks(checkCancelled);
    };
    window.addEventListener('novamusic:playlists-changed', handleSync);
    window.addEventListener('novamusic:favorites-changed', handleSync);
    window.addEventListener('novamusic:local-tracks-changed', handleSync);
    window.addEventListener('novamusic:metadata-changed', handleSync);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:playlists-changed', handleSync);
      window.removeEventListener('novamusic:favorites-changed', handleSync);
      window.removeEventListener('novamusic:local-tracks-changed', handleSync);
      window.removeEventListener('novamusic:metadata-changed', handleSync);
    };
  }, [loadPlaylistTracks]);

  // Search catalog directly inside playlist detail to add real songs
  useEffect(() => {
    const q = addSearchQuery.trim();
    if (!q || q.length < 2) {
      setSearchResults([]);
      setIsSearchingAdd(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingAdd(true);
      try {
        const data = await SearchEngine.searchComprehensive(q, controller.signal, {
          skipAiDetect: true,
        });
        if (!controller.signal.aborted) {
          setSearchResults(data.tracks.slice(0, 12));
        }
      } catch {
        if (!controller.signal.aborted) {
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingAdd(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [addSearchQuery]);

  const handleAddTrackToPlaylist = async (track: Track) => {
    const existingIds = livePlaylist.trackIds || [];
    if (existingIds.includes(track.id)) return;

    const existingTracks = Array.isArray(livePlaylist.tracks) ? livePlaylist.tracks : [];
    const updated: Playlist = {
      ...livePlaylist,
      trackIds: [...existingIds, track.id],
      tracks: existingTracks.some((t) => t.id === track.id)
        ? existingTracks
        : [...existingTracks, track],
      coverUrl: livePlaylist.coverUrl || getTrackArtwork(track),
      updatedAt: Date.now(),
      isCustom: true,
    };

    await dbService.savePlaylist(updated);
    setLivePlaylist(updated);
    setTracks((prev) => (prev.some((t) => t.id === track.id) ? prev : [...prev, track]));
  };

  const handleRemoveTrack = async (trackId: string) => {
    const nextIds = (livePlaylist.trackIds || []).filter((id) => id !== trackId);
    const nextTracks = (livePlaylist.tracks || []).filter((t) => t.id !== trackId);
    const updated: Playlist = {
      ...livePlaylist,
      trackIds: nextIds,
      tracks: nextTracks,
      updatedAt: Date.now(),
    };
    await dbService.savePlaylist(updated);
    setLivePlaylist(updated);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
  };

  const handlePlayAll = () => {
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks);
    }
  };

  const handleShufflePlay = () => {
    if (tracks.length > 0) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  const totalDuration = tracks.reduce((acc, t) => acc + (t.durationSeconds || 0), 0);
  const formatTotalTime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
  };

  const candidateSongsToPick = addSearchQuery.trim().length >= 2 ? searchResults : suggestedLibraryTracks;
  const explicitCover = normalizeArtworkUrl(livePlaylist.coverUrl);
  const collageCovers = Array.from(
    new Set(tracks.map((t) => normalizeArtworkUrl(getTrackArtwork(t))).filter(Boolean))
  ).slice(0, 4);
  const useCollage =
    failedCollageIndexes.size === 0 &&
    collageCovers.length >= 4 &&
    (!explicitCover || collageCovers.includes(explicitCover));
  const ambientArt = (!coverFailed ? explicitCover : '') || collageCovers[0] || '';

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Playlists</span>
      </button>

      {/* Ambient Blurred Hero */}
      <section className="nm-keep-dark relative isolate overflow-hidden rounded-3xl bg-[#10111b] border border-white/10 p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-6">
        {ambientArt && !ambientFailed ? (
          <img
            key={`pld-bg-${livePlaylist.id}-${ambientArt}`}
            src={ambientArt}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setAmbientFailed(true)}
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 opacity-18 [transform:translateZ(0)]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-violet-900/40 via-neutral-900/60 to-[#09090f]"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090f]/92 via-[#09090f]/60 to-[#09090f]/35"
        />

        <div className="relative z-10 w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-neutral-900 border border-white/15 shadow-2xl shrink-0">
          {useCollage ? (
            <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-px bg-black/40">
              {collageCovers.map((src, i) => (
                <img
                  key={`hero-c-${i}`}
                  src={src}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedCollageIndexes((prev) => {
                      const next = new Set(prev);
                      next.add(i);
                      return next;
                    })
                  }
                  className="w-full h-full object-cover"
                />
              ))}
            </div>
          ) : explicitCover && !coverFailed ? (
            <img
              key={`pld-cov-${livePlaylist.id}-${explicitCover}`}
              src={explicitCover}
              alt={livePlaylist.title}
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
              {livePlaylist.isSmart ? (
                <Sparkles className="w-14 h-14 text-white/40" />
              ) : (
                <Music className="w-14 h-14 text-white/40" />
              )}
            </div>
          )}
        </div>

        <div className="relative z-10 space-y-2 text-center sm:text-left min-w-0 flex-1">
          <p className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-medium text-white/75">
            {livePlaylist.isSmart && <Sparkles className="w-3.5 h-3.5" />}
            <span>{livePlaylist.isSmart ? 'Smart playlist' : 'Playlist'}</span>
            {livePlaylist.folderName && (
              <>
                <span>·</span>
                <Folder className="w-3 h-3" />
                <span>{livePlaylist.folderName}</span>
              </>
            )}
          </p>

          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight truncate">
            {livePlaylist.title}
          </h1>

          {livePlaylist.description && (
            <p className="text-xs sm:text-sm text-white/75 max-w-xl">{livePlaylist.description}</p>
          )}

          <p className="text-xs text-white/70 font-medium tabular-nums">
            {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
            {totalDuration > 0 ? ` · ${formatTotalTime(totalDuration)}` : ''}
          </p>

          {livePlaylist.isSmart && livePlaylist.smartRules?.length ? (
            <p className="text-xs text-white/60 pt-0.5 line-clamp-2">
              Matches {livePlaylist.smartMatch === 'any' ? 'any' : 'all'} rule:{' '}
              {livePlaylist.smartRules
                .map((r) =>
                  `${r.field} ${r.operator}${r.operator === 'isTrue' || r.operator === 'isFalse' ? '' : ` ${r.value}`}`
                )
                .join(' · ')}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-3">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
              className="nm-keep-white inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 disabled:opacity-40 font-bold text-xs shadow-lg transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play All</span>
            </button>

            <button
              type="button"
              onClick={handleShufflePlay}
              disabled={tracks.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>Shuffle</span>
            </button>

            {livePlaylist.isSmart ? (
              <button
                type="button"
                onClick={() => loadPlaylistTracks()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Refresh</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddSongsPanel((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{showAddSongsPanel ? 'Done Adding' : 'Add Songs'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Inline Song Finder (Manual playlists) */}
      {!livePlaylist.isSmart && showAddSongsPanel && (
        <section className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">Add songs</h2>
              <p className="text-xs text-neutral-400">
                Search any song or pick from your liked songs and recent plays.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddSongsPanel(false)}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              aria-label="Close song picker"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={addSearchQuery}
              onChange={(e) => setAddSearchQuery(e.target.value)}
              placeholder="Search songs or artists to add..."
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
            />
            {addSearchQuery && (
              <button
                type="button"
                onClick={() => setAddSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isSearchingAdd ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-neutral-400">
              <SonicBufferingIndicator size="xs" variant="dark" label="Searching tracks" />
              <span>Searching...</span>
            </div>
          ) : candidateSongsToPick.length === 0 ? (
            <p className="text-xs text-neutral-400 py-4 text-center">
              {addSearchQuery.trim().length >= 2
                ? `No songs found for "${addSearchQuery.trim()}".`
                : 'Type a song title or artist name above to add tracks.'}
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-72 overflow-y-auto">
              {candidateSongsToPick.map((candidate) => {
                const alreadyAdded = (livePlaylist.trackIds || []).includes(candidate.id);
                return (
                  <div
                    key={candidate.id}
                    className="flex items-center justify-between gap-3 py-2.5 px-1.5 hover:bg-white/[0.04] rounded-lg transition"
                  >
                    <button
                      type="button"
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      onClick={() => playTrack(candidate, candidateSongsToPick)}
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-neutral-900 shrink-0">
                        <TrackArtworkImage
                          track={candidate}
                          alt={candidate.title}
                          className="w-full h-full object-cover"
                          iconClassName="w-4 h-4 text-white/35"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{candidate.title}</p>
                        <p className="text-[11px] text-neutral-400 truncate">{candidate.artist}</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddTrackToPlaylist(candidate)}
                      className={`min-h-[34px] px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition cursor-pointer ${
                        alreadyAdded
                          ? 'bg-emerald-500/15 text-emerald-400 cursor-default'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      {alreadyAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Added</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tracks List */}
      <div className="space-y-1">
        {loading ? (
          <SonicFetchingAnimation
            mode="songs"
            label={`Loading "${livePlaylist.title}"...`}
            sublabel="Evaluating playlist tracks"
            rowCount={5}
          />
        ) : tracks.length === 0 ? (
          <div className="text-center py-14 text-neutral-400 text-xs bg-[var(--nm-surface-card)] rounded-2xl border border-[var(--nm-border)] space-y-3 px-6">
            <p className="max-w-sm mx-auto">
              {livePlaylist.isSmart
                ? 'No library songs currently match these rules. Like, import, or play matching tracks to fill this mix.'
                : 'This playlist has no songs yet.'}
            </p>
            {!livePlaylist.isSmart && !showAddSongsPanel && (
              <button
                type="button"
                onClick={() => setShowAddSongsPanel(true)}
                className="nm-btn-cta inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Songs</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-3 pb-2 text-xs text-neutral-500 border-b border-[var(--nm-border)]">
              <span className="flex items-center gap-4">
                <span className="w-5 text-right tabular-nums">#</span>
                <span>Title</span>
              </span>
              <Clock className={`w-3.5 h-3.5 ${livePlaylist.isSmart ? 'mr-2' : 'mr-12'}`} aria-label="Duration" />
            </div>
            <div className="pt-1 space-y-0.5">
              {tracks.map((track, idx) => (
                <div key={track.id} className="flex items-center gap-1">
                  <div className="flex-1 min-w-0">
                    <TrackRow
                      track={track}
                      index={idx}
                      onPlayQueue={tracks}
                      onOpenArtist={onOpenArtist}
                    />
                  </div>
                  {!livePlaylist.isSmart && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTrack(track.id)}
                      className="w-10 h-10 flex items-center justify-center rounded-xl text-neutral-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0 cursor-pointer"
                      title="Remove from playlist"
                      aria-label={`Remove ${track.title} from playlist`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
