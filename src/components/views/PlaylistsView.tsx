import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ListMusic,
  Plus,
  Play,
  Trash2,
  Share2,
  Music,
  Check,
  X,
  Folder,
  Sparkles,
  Heart,
  Flame,
  Clock,
} from 'lucide-react';
import {
  Playlist,
  SmartPlaylistOperator,
  SmartPlaylistRule,
  SmartPlaylistRuleField,
  Track,
} from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import {
  evaluateSmartPlaylist,
  SMART_PLAYLIST_TEMPLATES,
} from '../../services/storage/smartPlaylists';
import { usePlayer } from '../../services/player/playerContext';
import {
  getTrackArtwork,
  normalizeArtworkUrl,
} from '../../utils/artworkHelper';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';

interface PlaylistsViewProps {
  onOpenPlaylist: (playlist: Playlist) => void;
}

const RULE_FIELDS: Array<{ value: SmartPlaylistRuleField; label: string }> = [
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
  { value: 'genre', label: 'Genre' },
  { value: 'year', label: 'Release Year' },
  { value: 'bpm', label: 'BPM' },
  { value: 'durationSeconds', label: 'Duration (sec)' },
  { value: 'playCount', label: 'Play Count' },
  { value: 'favorite', label: 'Is Liked' },
  { value: 'format', label: 'Audio Format' },
  { value: 'rating', label: 'Rating' },
];

const RULE_OPERATORS: Array<{ value: SmartPlaylistOperator; label: string }> = [
  { value: 'contains', label: 'Contains' },
  { value: 'equals', label: 'Equals' },
  { value: 'startsWith', label: 'Starts with' },
  { value: 'gt', label: 'Greater than' },
  { value: 'lt', label: 'Less than' },
  { value: 'isTrue', label: 'Is True' },
  { value: 'isFalse', label: 'Is False' },
];

const TEMPLATE_VISUALS: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; gradient: string }
> = {
  'tpl-favorites': {
    icon: Heart,
    gradient: 'from-rose-700/80 via-pink-800/75 to-stone-950',
  },
  'tpl-most-played': {
    icon: Flame,
    gradient: 'from-orange-700/80 via-amber-800/75 to-stone-950',
  },
  'tpl-long-cuts': {
    icon: Clock,
    gradient: 'from-indigo-700/80 via-violet-900/80 to-slate-950',
  },
  'tpl-unplayed': {
    icon: Sparkles,
    gradient: 'from-teal-700/80 via-cyan-900/80 to-slate-950',
  },
};

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({ onOpenPlaylist }) => {
  const { playTrack } = usePlayer();
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFolder, setActiveFolder] = useState<string>('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const createModalPresence = useAnimatedPresence(showCreateModal, 200);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newFolder, setNewFolder] = useState('');
  const [isSmartMode, setIsSmartMode] = useState(false);
  const [smartMatch, setSmartMatch] = useState<'all' | 'any'>('all');
  const [smartLimit, setSmartLimit] = useState<number>(50);
  const [smartRules, setSmartRules] = useState<SmartPlaylistRule[]>([
    { id: 'r-init', field: 'favorite', operator: 'isTrue', value: 'true' },
  ]);

  const [libraryPool, setLibraryPool] = useState<Track[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [playCounts, setPlayCounts] = useState<Map<string, number>>(new Map());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [failedCoverIds, setFailedCoverIds] = useState<Set<string>>(() => new Set());

  const loadPlaylists = useCallback(async () => {
    try {
      const [list, favs, localTracks, downloads, history, analytics] = await Promise.all([
        dbService.getPlaylists(),
        dbService.getFavorites(),
        dbService.getLocalTracks(),
        dbService.getDownloads(),
        dbService.getHistory(100),
        dbService.getAnalyticsEvents(1000),
      ]);
      setPlaylists([...list].sort((a, b) => b.updatedAt - a.updatedAt));

      const favSet = new Set(favs.map((f) => f.id));
      setFavoriteIds(favSet);

      const counts = new Map<string, number>();
      for (const h of history) {
        counts.set(h.track.id, (counts.get(h.track.id) || 0) + 1);
      }
      for (const ev of analytics) {
        counts.set(ev.trackId, Math.max(counts.get(ev.trackId) || 0, 1));
      }
      setPlayCounts(counts);

      const map = new Map<string, Track>();
      const push = (t: Track) => {
        if (t?.id && !map.has(t.id)) {
          map.set(t.id, dbService.applyMetadataOverride(t));
        }
      };
      favs.forEach(push);
      localTracks.forEach((lr) => push(lr.track));
      history.forEach((h) => push(h.track));
      list.forEach((p) => (p.tracks || []).forEach(push));
      downloads.forEach((d) =>
        push({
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
      setLibraryPool(Array.from(map.values()));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlaylists();
    const handleSync = () => loadPlaylists();
    window.addEventListener('novamusic:playlists-changed', handleSync);
    window.addEventListener('novamusic:local-tracks-changed', handleSync);
    window.addEventListener('novamusic:favorites-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:playlists-changed', handleSync);
      window.removeEventListener('novamusic:local-tracks-changed', handleSync);
      window.removeEventListener('novamusic:favorites-changed', handleSync);
    };
  }, [loadPlaylists]);

  useEffect(() => {
    if (!showCreateModal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreateModal(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showCreateModal]);

  const previewSmartCount = useMemo(() => {
    if (!isSmartMode) return 0;
    const draft: Playlist = {
      id: 'draft',
      title: 'draft',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      trackIds: [],
      isSmart: true,
      smartMatch,
      smartRules,
      smartLimit,
    };
    return evaluateSmartPlaylist(draft, libraryPool, { favoriteIds, playCounts }).length;
  }, [isSmartMode, smartMatch, smartRules, smartLimit, libraryPool, favoriteIds, playCounts]);

  const folders = useMemo(() => {
    const set = new Set<string>();
    playlists.forEach((p) => {
      if (p.folderName?.trim()) set.add(p.folderName.trim());
    });
    return Array.from(set).sort();
  }, [playlists]);

  const visiblePlaylists = useMemo(() => {
    if (activeFolder === 'ALL') return playlists;
    if (activeFolder === 'SMART_ONLY') return playlists.filter((p) => p.isSmart);
    return playlists.filter((p) => (p.folderName || '').trim() === activeFolder);
  }, [playlists, activeFolder]);

  const resetModal = () => {
    setNewTitle('');
    setNewDesc('');
    setNewFolder('');
    setIsSmartMode(false);
    setSmartMatch('all');
    setSmartLimit(50);
    setSmartRules([{ id: `r-${Date.now()}`, field: 'favorite', operator: 'isTrue', value: 'true' }]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const draft: Playlist = {
      id: `playlist-${Date.now()}`,
      title: newTitle.trim(),
      description: newDesc.trim() || undefined,
      folderName: newFolder.trim() || undefined,
      trackIds: [],
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      isCustom: true,
      isSmart: isSmartMode,
      smartMatch: isSmartMode ? smartMatch : undefined,
      smartRules: isSmartMode ? smartRules : undefined,
      smartLimit: isSmartMode ? smartLimit : undefined,
    };

    if (isSmartMode) {
      const matched = evaluateSmartPlaylist(draft, libraryPool, { favoriteIds, playCounts });
      draft.tracks = matched;
      draft.trackIds = matched.map((t) => t.id);
      if (matched[0]?.artworkUrl) {
        draft.coverUrl = matched[0].artworkUrl;
      }
    }

    await dbService.savePlaylist(draft);
    resetModal();
    setShowCreateModal(false);
    onOpenPlaylist(draft);
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = SMART_PLAYLIST_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setIsSmartMode(true);
    setNewTitle(tpl.title);
    setNewDesc(tpl.description);
    setSmartMatch(tpl.match);
    setSmartRules(tpl.rules.map((r, i) => ({ ...r, id: `tpl-${Date.now()}-${i}` })));
    setSmartLimit(tpl.limit);
    setShowCreateModal(true);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    await dbService.deletePlaylist(id);
    loadPlaylists();
  };

  const handleShare = async (pl: Playlist, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard?.writeText(`${window.location.origin}/#playlist=${pl.id}`);
      setCopiedId(pl.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {}
  };

  const handleQuickPlay = (pl: Playlist, e: React.MouseEvent) => {
    e.stopPropagation();
    if (pl.tracks && pl.tracks.length > 0) {
      playTrack(pl.tracks[0], pl.tracks);
    } else {
      onOpenPlaylist(pl);
    }
  };

  const smartCount = playlists.filter((p) => p.isSmart).length;

  return (
    <div className="space-y-8 pb-10 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Playlists</h1>
          <p className="text-sm text-neutral-400">
            Custom collections, folders, and smart mixes synced with your library.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              resetModal();
              setIsSmartMode(true);
              setShowCreateModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/6 hover:bg-white/12 border border-white/10 text-neutral-200 hover:text-white text-xs font-semibold transition whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Smart Playlist</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetModal();
              setIsSmartMode(false);
              setShowCreateModal(true);
            }}
            className="nm-btn-cta inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold shadow-md transition whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Playlist</span>
          </button>
        </div>
      </div>

      {/* Segmented Filter */}
      {playlists.length > 0 && (
        <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveFolder('ALL')}
            className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeFolder === 'ALL' ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
            }`}
          >
            All <span className="opacity-70 ml-0.5">{playlists.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveFolder('SMART_ONLY')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-[9px] text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeFolder === 'SMART_ONLY' ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Smart</span>
            <span className="opacity-70">{smartCount}</span>
          </button>
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setActiveFolder(folder)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeFolder === folder ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Folder className="w-3 h-3" />
              <span>{folder}</span>
            </button>
          ))}
        </div>
      )}

      {/* Playlists Grid or Clean Empty State */}
      {!loading && visiblePlaylists.length === 0 ? (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] px-6 py-14 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto">
            <ListMusic className="w-6 h-6 text-neutral-300" />
          </div>
          <div className="space-y-1">
            <h2 className="font-bold text-white text-base">
              {playlists.length === 0 ? 'Create your first playlist' : 'No playlists in this view'}
            </h2>
            <p className="text-xs text-neutral-400 max-w-sm mx-auto leading-relaxed">
              {playlists.length === 0
                ? 'Group your favorite tracks manually or pick a smart mix below that updates on its own.'
                : 'Try switching back to All or create a new playlist for this folder.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            {playlists.length > 0 && activeFolder !== 'ALL' ? (
              <button
                type="button"
                onClick={() => setActiveFolder('ALL')}
                className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
              >
                Show all playlists
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  resetModal();
                  setShowCreateModal(true);
                }}
                className="nm-btn-cta inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Playlist</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {visiblePlaylists.map((pl) => {
            const explicitCover = normalizeArtworkUrl(pl.coverUrl);
            const collageCovers = Array.from(
              new Set((pl.tracks || []).map((t) => normalizeArtworkUrl(getTrackArtwork(t))).filter(Boolean))
            ).slice(0, 4);
            const hasFailedCollage = collageCovers.some((_, i) => failedCoverIds.has(`${pl.id}-c-${i}`));
            const useCollage =
              !hasFailedCollage &&
              collageCovers.length >= 4 &&
              (!explicitCover || collageCovers.includes(explicitCover));
            const count = pl.trackIds?.length || 0;

            return (
              <div
                key={pl.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenPlaylist(pl)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenPlaylist(pl);
                  }
                }}
                className="group relative rounded-2xl bg-[var(--nm-surface-card)] hover:bg-[var(--nm-surface-card-hover)] border border-[var(--nm-border)] hover:border-[var(--nm-border-strong)] p-3 transition cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-900 mb-3 shadow-md">
                    {useCollage ? (
                      <div className="grid grid-cols-2 grid-rows-2 w-full h-full gap-px bg-black/40">
                        {collageCovers.map((src, i) => (
                          <img
                            key={`${pl.id}-c-${i}`}
                            src={src}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedCoverIds((prev) => {
                                const next = new Set(prev);
                                next.add(`${pl.id}-c-${i}`);
                                return next;
                              })
                            }
                            className="w-full h-full object-cover"
                          />
                        ))}
                      </div>
                    ) : explicitCover && !failedCoverIds.has(pl.id) ? (
                      <img
                        key={`pls-cov-${pl.id}-${explicitCover}`}
                        src={explicitCover}
                        alt={pl.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedCoverIds((prev) => {
                            const next = new Set(prev);
                            next.add(pl.id);
                            return next;
                          })
                        }
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="nm-keep-dark w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
                        {pl.isSmart ? (
                          <Sparkles className="w-10 h-10 text-white/35" />
                        ) : (
                          <Music className="w-10 h-10 text-white/35" />
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => handleQuickPlay(pl, e)}
                      aria-label={`Play ${pl.title}`}
                      className="nm-keep-white absolute right-2.5 bottom-2.5 w-11 h-11 rounded-full bg-white text-neutral-950 hover:scale-105 flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 focus-visible:opacity-100 focus-visible:translate-y-0 transition-[opacity,transform] duration-200 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current translate-x-0.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="font-bold text-sm text-white truncate">{pl.title}</h3>
                    {pl.isSmart && (
                      <Sparkles
                        className="w-3.5 h-3.5 text-[var(--nm-accent-primary)] shrink-0"
                        aria-label="Smart playlist"
                      />
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 tabular-nums truncate mt-0.5">
                    {pl.isSmart
                      ? `Smart · ${count} ${count === 1 ? 'song' : 'songs'}`
                      : `${count} ${count === 1 ? 'song' : 'songs'}`}
                    {pl.folderName ? ` · ${pl.folderName}` : ''}
                  </p>
                </div>

                <div
                  className="mt-3 pt-2 border-t border-white/[0.06] flex items-center justify-between text-neutral-400"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => handleShare(pl, e)}
                    className="p-1.5 rounded-lg hover:bg-white/8 hover:text-white transition cursor-pointer"
                    title="Copy playlist link"
                    aria-label={`Copy link to ${pl.title}`}
                  >
                    {copiedId === pl.id ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => handleDelete(pl.id, e)}
                    onMouseLeave={() => {
                      if (confirmDeleteId === pl.id) setConfirmDeleteId(null);
                    }}
                    className={`p-1.5 rounded-lg transition inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                      confirmDeleteId === pl.id
                        ? 'bg-rose-500/20 text-rose-400 px-2.5'
                        : 'hover:bg-rose-500/10 hover:text-rose-400'
                    }`}
                    title={confirmDeleteId === pl.id ? 'Click again to delete' : 'Delete playlist'}
                    aria-label={`Delete ${pl.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                    {confirmDeleteId === pl.id && <span>Confirm</span>}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Smart Mix Starter Templates */}
      <section className="space-y-3.5">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-white tracking-tight">Start with a smart mix</h2>
          <p className="text-xs text-neutral-400">
            Ready-made rules that automatically pull matching tracks from your library.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {SMART_PLAYLIST_TEMPLATES.map((tpl) => {
            const visual = TEMPLATE_VISUALS[tpl.id] || {
              icon: Sparkles,
              gradient: 'from-violet-700/80 via-indigo-900/80 to-slate-950',
            };
            const Icon = visual.icon;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyTemplate(tpl.id)}
                className="nm-keep-dark group relative isolate overflow-hidden rounded-2xl bg-[#0d0e18] border border-white/10 hover:border-white/25 p-4 text-left flex flex-col justify-between gap-4 min-h-[132px] transition hover:brightness-110 active:scale-[0.985] cursor-pointer"
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${visual.gradient}`}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-white/[0.04]"
                />
                <div className="relative z-10 flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-white">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-white/75 group-hover:text-white transition">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Use</span>
                  </span>
                </div>
                <div className="relative z-10">
                  <div className="text-sm font-bold text-white leading-snug">{tpl.title}</div>
                  <p className="text-xs text-white/70 mt-1 leading-relaxed line-clamp-2">{tpl.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Create Standard / Smart Playlist Modal */}
      {createModalPresence.mounted && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 ${
            createModalPresence.exiting ? 'nm-backdrop-exit' : 'nm-backdrop-enter'
          }`}
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-6 shadow-2xl space-y-5 ${
              createModalPresence.exiting ? 'nm-modal-exit' : 'nm-modal-enter'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white tracking-tight">
                {isSmartMode ? 'New Smart Playlist' : 'New Playlist'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switch */}
            <div className="nm-segmented flex items-center p-0.5 rounded-xl gap-0.5">
              <button
                type="button"
                onClick={() => setIsSmartMode(false)}
                className={`flex-1 py-2 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer ${
                  !isSmartMode ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                }`}
              >
                Manual
              </button>
              <button
                type="button"
                onClick={() => setIsSmartMode(true)}
                className={`flex-1 py-2 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer ${
                  isSmartMode ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                }`}
              >
                Smart rules
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-xs font-medium text-neutral-300 block mb-1.5">Name</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Late Night Acoustic"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-neutral-300 block mb-1.5">
                  Folder <span className="text-neutral-500">(optional)</span>
                </label>
                <input
                  type="text"
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                  placeholder="Workout, Chill..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-neutral-300 block mb-1.5">
                Description <span className="text-neutral-500">(optional)</span>
              </label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="What's the vibe of this playlist?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
              />
            </div>

            {isSmartMode && (
              <div className="rounded-xl bg-black/25 border border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-neutral-300">
                    <span>Match</span>
                    <select
                      value={smartMatch}
                      onChange={(e) => setSmartMatch(e.target.value as 'all' | 'any')}
                      className="px-2.5 py-1 rounded-lg bg-white/8 border border-white/10 text-xs text-white"
                    >
                      <option value="all" className="bg-neutral-900">all rules</option>
                      <option value="any" className="bg-neutral-900">any rule</option>
                    </select>
                  </div>

                  <span className="text-xs text-neutral-400 tabular-nums">
                    {previewSmartCount} matching {previewSmartCount === 1 ? 'track' : 'tracks'}
                  </span>
                </div>

                <div className="space-y-2">
                  {smartRules.map((rule, idx) => (
                    <div key={rule.id} className="flex flex-wrap items-center gap-2">
                      <select
                        value={rule.field}
                        onChange={(e) => {
                          const next = [...smartRules];
                          next[idx] = { ...rule, field: e.target.value as SmartPlaylistRuleField };
                          setSmartRules(next);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white"
                      >
                        {RULE_FIELDS.map((f) => (
                          <option key={f.value} value={f.value} className="bg-neutral-900">
                            {f.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={rule.operator}
                        onChange={(e) => {
                          const next = [...smartRules];
                          next[idx] = { ...rule, operator: e.target.value as SmartPlaylistOperator };
                          setSmartRules(next);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white"
                      >
                        {RULE_OPERATORS.map((op) => (
                          <option key={op.value} value={op.value} className="bg-neutral-900">
                            {op.label}
                          </option>
                        ))}
                      </select>

                      {rule.operator !== 'isTrue' && rule.operator !== 'isFalse' && (
                        <input
                          type="text"
                          value={rule.value}
                          onChange={(e) => {
                            const next = [...smartRules];
                            next[idx] = { ...rule, value: e.target.value };
                            setSmartRules(next);
                          }}
                          placeholder="Value..."
                          className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                        />
                      )}

                      {smartRules.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSmartRules((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 cursor-pointer"
                          aria-label="Remove rule"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSmartRules((prev) => [
                        ...prev,
                        { id: `r-${Date.now()}`, field: 'genre', operator: 'contains', value: '' },
                      ])
                    }
                    className="text-xs font-semibold text-white hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add rule
                  </button>

                  <label className="text-xs text-neutral-400 flex items-center gap-1.5">
                    <span>Limit</span>
                    <input
                      type="number"
                      min={5}
                      max={250}
                      value={smartLimit}
                      onChange={(e) => setSmartLimit(Math.max(5, Number(e.target.value) || 50))}
                      className="w-16 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white tabular-nums"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="nm-btn-cta px-4 py-2 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold transition cursor-pointer"
              >
                Create &amp; Open
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
