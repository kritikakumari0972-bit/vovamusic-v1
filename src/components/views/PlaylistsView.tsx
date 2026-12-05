import React, { useState, useEffect, useCallback } from 'react';
import { ListMusic, Plus, Play, Trash2, Share2, Music, Check, X } from 'lucide-react';
import { Playlist } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { generateDistinctiveArtworkUrl, normalizeArtworkUrl } from '../../utils/artworkHelper';

interface PlaylistsViewProps {
  onOpenPlaylist: (playlist: Playlist) => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({ onOpenPlaylist }) => {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadPlaylists = useCallback(async () => {
    try {
      const list = await dbService.getPlaylists();
      setPlaylists([...list].sort((a, b) => b.updatedAt - a.updatedAt));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlaylists();
    const handleSync = () => {
      loadPlaylists();
    };
    window.addEventListener('novamusic:playlists-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:playlists-changed', handleSync);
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newPl: Playlist = {
      id: `playlist-${Date.now()}`,
      title: newTitle.trim(),
      description: newDesc.trim() || undefined,
      trackIds: [],
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      isCustom: true,
    };

    await dbService.savePlaylist(newPl);
    setNewTitle('');
    setNewDesc('');
    setShowCreateModal(false);
    onOpenPlaylist(newPl);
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
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ListMusic className="w-6 h-6 text-violet-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Your Playlists</h2>
          </div>
          <p className="text-xs text-neutral-400">
            Create playlists, add songs directly, and organize your personal library
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-lg shadow-violet-900/30 transition hover:scale-105 active:scale-95 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Playlist</span>
        </button>
      </div>

      {/* Real Playlists Grid or Clean Empty State */}
      {!loading && playlists.length === 0 ? (
        <div className="text-center py-16 bg-white/[0.02] rounded-3xl border border-white/8 p-8 max-w-md mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-violet-600/15 border border-violet-500/25 flex items-center justify-center mx-auto">
            <ListMusic className="w-7 h-7 text-violet-400" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-bold text-white text-base">No Playlists Created Yet</h3>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Create your first playlist to collect your favorite tracks and build custom queues.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-lg shadow-violet-950/40 transition active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Create Playlist</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {playlists.map((pl) => {
            const fallbackCover = generateDistinctiveArtworkUrl(pl.title, 'Playlist');
            return (
              <div
                key={pl.id}
                onClick={() => onOpenPlaylist(pl)}
                className="group relative rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 hover:border-violet-500/30 p-3.5 transition cursor-pointer flex flex-col justify-between"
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
                          if (target.src !== fallbackCover) {
                            target.src = fallbackCover;
                          }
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

                  <h4 className="font-bold text-sm text-white truncate group-hover:text-violet-300 transition-colors">
                    {pl.title}
                  </h4>
                  <p className="text-xs text-neutral-400 font-mono tabular-nums truncate mt-0.5">
                    {pl.trackIds?.length || 0} {(pl.trackIds?.length || 0) === 1 ? 'song' : 'songs'}
                  </p>
                  {pl.description && (
                    <p className="text-[11px] text-neutral-500 line-clamp-2 mt-1 leading-snug">
                      {pl.description}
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

      {/* Create Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Create New Playlist</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1">Playlist Name</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Late Night Acoustic"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1">
                  Description (Optional)
                </label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="What's the vibe of this playlist?"
                  className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500 h-20 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white shadow-md shadow-violet-900/30"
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
