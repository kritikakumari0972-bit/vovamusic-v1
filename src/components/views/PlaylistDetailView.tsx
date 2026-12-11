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
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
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

  useEffect(() => {
    setShowAddSongsPanel(!playlist.isSmart && (playlist.trackIds?.length || 0) === 0);
    setAddSearchQuery('');
    setSearchResults([]);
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
  const formatTotalTime = (sec: number) => `${Math.floor(sec / 60)} min`;

  const fallbackCover = generateDistinctiveArtworkUrl(livePlaylist.title, 'Playlist');
  const candidateSongsToPick = addSearchQuery.trim().length >= 2 ? searchResults : suggestedLibraryTracks;

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Playlists</span>
      </button>

      {/* Hero Header */}
      <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6 p-6 rounded-3xl bg-gradient-to-b from-white/[0.06] to-transparent border border-white/5">
        <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-neutral-900 shadow-2xl shrink-0">
          {livePlaylist.coverUrl ? (
            <img
              src={livePlaylist.coverUrl}
              alt={livePlaylist.title}
              referrerPolicy="no-referrer"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                if (target.src !== fallbackCover) target.src = fallbackCover;
              }}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-violet-950/40">
              <Music className="w-16 h-16 text-violet-400" />
            </div>
          )}
        </div>

        <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-violet-400">
              {livePlaylist.isSmart ? 'Smart Auto-Playlist' : 'Playlist'}
            </span>
            {livePlaylist.folderName && (
              <span className="inline-flex items-center gap-1 text-[10px] text-neutral-300 bg-white/5 px-2 py-0.5 rounded-md border border-white/10">
                <Folder className="w-3 h-3 text-violet-400" />
                {livePlaylist.folderName}
              </span>
            )}
          </div>
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight truncate">
            {livePlaylist.title}
          </h2>
          {livePlaylist.description && (
            <p className="text-xs text-neutral-300 max-w-xl">{livePlaylist.description}</p>
          )}
          <div className="flex items-center justify-center sm:justify-start gap-2 text-xs text-neutral-400 font-medium tabular-nums">
            <span>
              {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatTotalTime(totalDuration)}
            </span>
          </div>

          {livePlaylist.isSmart && livePlaylist.smartRules?.length ? (
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 pt-1">
              {livePlaylist.smartRules.map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-[10px] font-mono text-cyan-200"
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  {r.field} {r.operator} {r.operator === 'isTrue' || r.operator === 'isFalse' ? '' : r.value}
                </span>
              ))}
            </div>
          ) : null}

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-3">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
              className="nm-keep-white flex items-center gap-2 px-5 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-xs shadow-lg shadow-violet-900/40 transition hover:scale-105 active:scale-95"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Play All</span>
            </button>

            <button
              type="button"
              onClick={handleShufflePlay}
              disabled={tracks.length === 0}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/5 hover:bg-white/10 disabled:opacity-40 border border-white/10 text-white text-xs font-semibold transition"
            >
              <Shuffle className="w-4 h-4" />
              <span>Shuffle</span>
            </button>

            {livePlaylist.isSmart ? (
              <button
                type="button"
                onClick={() => loadPlaylistTracks()}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 text-xs font-semibold transition cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Refresh Rules</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddSongsPanel((prev) => !prev)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-full border text-xs font-semibold transition ${
                  showAddSongsPanel
                    ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>{showAddSongsPanel ? 'Hide Song Picker' : 'Add Songs'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Inline Real Song Finder & Adder (Manual playlists) */}
      {!livePlaylist.isSmart && showAddSongsPanel && (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Add Songs to "{livePlaylist.title}"</h3>
              <p className="text-[11px] text-neutral-400">
                Search any song or artist, or pick from your favorites, local music &amp; recent plays
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddSongsPanel(false)}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition"
              aria-label="Close song picker"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={addSearchQuery}
              onChange={(e) => setAddSearchQuery(e.target.value)}
              placeholder="Search songs or artists to add..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
            />
            {addSearchQuery && (
              <button
                type="button"
                onClick={() => setAddSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isSearchingAdd ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-neutral-400">
              <SonicBufferingIndicator size="xs" variant="dark" label="Searching tracks" />
              <span>Searching catalog...</span>
            </div>
          ) : candidateSongsToPick.length === 0 ? (
            <p className="text-xs text-neutral-500 py-3 text-center">
              {addSearchQuery.trim().length >= 2
                ? `No songs found for "${addSearchQuery.trim()}".`
                : 'Type a song title or artist name above to add tracks to this playlist.'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              {candidateSongsToPick.map((candidate) => {
                const alreadyAdded = (livePlaylist.trackIds || []).includes(candidate.id);
                const fb = generateDistinctiveArtworkUrl(candidate.title, candidate.artist);
                return (
                  <div
                    key={candidate.id}
                    className="flex items-center justify-between gap-3 p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 transition"
                  >
                    <div
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      onClick={() => playTrack(candidate, candidateSongsToPick)}
                    >
                      <img
                        src={getTrackArtwork(candidate)}
                        alt={candidate.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          if (target.src !== fb) target.src = fb;
                        }}
                        className="w-9 h-9 rounded-lg object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{candidate.title}</p>
                        <p className="text-[11px] text-neutral-400 truncate">{candidate.artist}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddTrackToPlaylist(candidate)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition ${
                        alreadyAdded
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 cursor-default'
                          : 'bg-violet-600 hover:bg-violet-500 text-white active:scale-95'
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
        </div>
      )}

      {/* Tracks List */}
      <div className="space-y-1.5">
        {loading ? (
          <SonicFetchingAnimation
            mode="songs"
            label={`Loading "${livePlaylist.title}"...`}
            sublabel="Evaluating playlist tracks"
            rowCount={5}
          />
        ) : tracks.length === 0 ? (
          <div className="text-center py-12 text-neutral-400 text-xs bg-white/[0.02] rounded-2xl border border-white/5 space-y-3">
            <p>
              {livePlaylist.isSmart
                ? 'No library songs currently match these Smart Rules. Like, import, or play matching tracks to populate automatically.'
                : 'This playlist has no songs yet.'}
            </p>
            {!livePlaylist.isSmart && !showAddSongsPanel && (
              <button
                type="button"
                onClick={() => setShowAddSongsPanel(true)}
                className="nm-keep-white inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Songs Now</span>
              </button>
            )}
          </div>
        ) : (
          tracks.map((track, idx) => (
            <div key={track.id} className="flex items-center gap-2">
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
                  className="p-2 rounded-xl text-neutral-400 hover:text-rose-400 hover:bg-white/5 transition shrink-0"
                  title="Remove from playlist"
                  aria-label={`Remove ${track.title} from playlist`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
