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
  Filter,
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
import { generateDistinctiveArtworkUrl, normalizeArtworkUrl } from '../../utils/artworkHelper';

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

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({ onOpenPlaylist }) => {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFolder, setActiveFolder] = useState<string>('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);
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

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ListMusic className="w-6 h-6 text-violet-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Playlists &amp; Smart Mixes</h2>
          </div>
          <p className="text-xs text-neutral-400">
            Organize playlists into folders or build rule-driven Smart Playlists that auto-sync with your library
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetModal();
              setIsSmartMode(true);
              setShowCreateModal(true);
            }}
            className="nm-btn-glass flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-200 text-xs font-bold transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>New Smart Playlist</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetModal();
              setIsSmartMode(false);
              setShowCreateModal(true);
            }}
            className="nm-keep-white nm-btn-accent flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-lg shadow-violet-900/30 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Playlist</span>
          </button>
        </div>
      </div>

      {/* Quick Smart Templates + Folder Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveFolder('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              activeFolder === 'ALL'
                ? 'bg-violet-600 text-white shadow'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            All ({playlists.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveFolder('SMART_ONLY')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              activeFolder === 'SMART_ONLY'
                ? 'bg-cyan-600 text-white shadow'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Smart ({playlists.filter((p) => p.isSmart).length})</span>
          </button>
          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setActiveFolder(folder)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeFolder === folder
                  ? 'bg-violet-600 text-white shadow'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>{folder}</span>
            </button>
          ))}
        </div>

        {/* One-Click Smart Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-neutral-500 flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3" /> Quick Smart:
          </span>
          {SMART_PLAYLIST_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleApplyTemplate(tpl.id)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] text-neutral-300 hover:text-white transition cursor-pointer"
            >
              + {tpl.title}
            </button>
          ))}
        </div>
      </div>

      {/* Real Playlists Grid */}
      {!loading && visiblePlaylists.length === 0 ? (
        <div className="text-center py-16 bg-white/[0.02] rounded-3xl border border-white/8 p-8 max-w-md mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-violet-600/15 border border-violet-500/25 flex items-center justify-center mx-auto">
            <ListMusic className="w-7 h-7 text-violet-400" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-bold text-white text-base">No Playlists Found</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Create a standard playlist or build a rule-based Smart Playlist to organize your library.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="nm-keep-white nm-btn-accent inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Playlist</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {visiblePlaylists.map((pl) => {
            const fallbackCover = generateDistinctiveArtworkUrl(pl.title, 'Playlist');
            return (
              <div
                key={pl.id}
                onClick={() => onOpenPlaylist(pl)}
                className="nm-card-tactile group relative rounded-2xl bg-[var(--nm-surface-card)] hover:bg-[var(--nm-surface-card-hover)] border border-[var(--nm-border)] hover:border-violet-500/35 p-3.5 transition cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-900 mb-3 shadow-md">
                    {normalizeArtworkUrl(pl.coverUrl) ? (
                      <img
                        src={normalizeArtworkUrl(pl.coverUrl)}
                        alt={pl.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          if (target.src !== fallbackCover) target.src = fallbackCover;
                        }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-tr from-violet-900/30 to-indigo-900/30">
                        <Music className="w-12 h-12 text-violet-500/40" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="w-12 h-12 rounded-full bg-violet-600 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                        <Play className="w-5 h-5 fill-white translate-x-0.5" />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <h4 className="font-bold text-sm text-white truncate group-hover:text-violet-300 transition-colors">
                      {pl.title}
                    </h4>
                    {pl.isSmart && (
                      <span title="Smart Auto-Playlist" className="inline-flex shrink-0">
                        <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 font-mono tabular-nums truncate mt-0.5">
                    {pl.isSmart
                      ? `${pl.smartRules?.length || 0} rules · ${pl.trackIds?.length || 0} tracks`
                      : `${pl.trackIds?.length || 0} ${(pl.trackIds?.length || 0) === 1 ? 'song' : 'songs'}`}
                  </p>
                  {pl.folderName && (
                    <p className="text-[10px] text-violet-300/80 flex items-center gap-1 mt-1 truncate">
                      <Folder className="w-3 h-3 shrink-0" />
                      <span>{pl.folderName}</span>
                    </p>
                  )}
                </div>

                <div
                  className="mt-3 pt-2 border-t border-white/5 flex items-center justify-between text-neutral-400"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => handleShare(pl, e)}
                    className="p-1.5 hover:text-white transition"
                    title="Copy playlist link"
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
                    className={`p-1.5 rounded-lg transition flex items-center gap-1 text-[11px] font-semibold ${
                      confirmDeleteId === pl.id
                        ? 'bg-rose-500/20 text-rose-300 px-2'
                        : 'hover:text-rose-400'
                    }`}
                    title={confirmDeleteId === pl.id ? 'Click again to confirm delete' : 'Delete playlist'}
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

      {/* Create Standard / Smart Playlist Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                {isSmartMode ? (
                  <>
                    <Sparkles className="w-5 h-5 text-cyan-400" />
                    <span>Create Smart Playlist</span>
                  </>
                ) : (
                  <span>Create New Playlist</span>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switch */}
            <div className="flex items-center gap-2 p-1 rounded-xl bg-white/5 border border-white/10">
              <button
                type="button"
                onClick={() => setIsSmartMode(false)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  !isSmartMode ? 'bg-violet-600 text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                Manual Playlist
              </button>
              <button
                type="button"
                onClick={() => setIsSmartMode(true)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  isSmartMode ? 'bg-cyan-600 text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                Smart Rule-Based Playlist
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1">Playlist Name</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Late Night Acoustic"
                  className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1">
                  Folder (Optional)
                </label>
                <input
                  type="text"
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                  placeholder="e.g. Workout, Chill, 2025"
                  className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-neutral-300 block mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="What's the vibe of this playlist?"
                className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
              />
            </div>

            {isSmartMode && (
              <div className="rounded-xl bg-black/25 border border-cyan-500/20 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-neutral-300">
                    <span>Match</span>
                    <select
                      value={smartMatch}
                      onChange={(e) => setSmartMatch(e.target.value as 'all' | 'any')}
                      className="px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-xs text-white"
                    >
                      <option value="all" className="bg-neutral-900">ALL rules (AND)</option>
                      <option value="any" className="bg-neutral-900">ANY rule (OR)</option>
                    </select>
                  </div>

                  <span className="text-xs font-mono text-cyan-300">
                    {previewSmartCount} matching {previewSmartCount === 1 ? 'track' : 'tracks'} in library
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
                          className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
                        />
                      )}

                      {smartRules.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSmartRules((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400"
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
                    className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Rule
                  </button>

                  <label className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                    <span>Limit:</span>
                    <input
                      type="number"
                      min={5}
                      max={250}
                      value={smartLimit}
                      onChange={(e) => setSmartLimit(Math.max(5, Number(e.target.value) || 50))}
                      className="w-16 px-2 py-1 rounded bg-white/5 border border-white/10 text-xs text-white font-mono"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="nm-btn-glass px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="nm-keep-white nm-btn-accent px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white shadow-md shadow-violet-900/30 cursor-pointer"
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
