import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Plus, Check, ListMusic } from 'lucide-react';
import { Track, Playlist } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { getTrackArtwork, normalizeArtworkUrl } from '../../utils/artworkHelper';

interface AddToPlaylistModalProps {
  track: Track | null;
  onClose: () => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({ track, onClose }) => {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [successId, setSuccessId] = useState<string | null>(null);
  const [failedCoverIds, setFailedCoverIds] = useState<Set<string>>(() => new Set());
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadPlaylists = useCallback(() => {
    dbService.getPlaylists().then((list) => {
      setPlaylists([...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
    });
  }, []);

  useEffect(() => {
    loadPlaylists();
    const handleSync = () => loadPlaylists();
    window.addEventListener('novamusic:playlists-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:playlists-changed', handleSync);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [loadPlaylists]);

  useEffect(() => {
    if (!track) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [track, onClose]);

  if (!track) return null;

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, 550);
  };

  const handleAddToPlaylist = async (playlist: Playlist) => {
    const existingIds = Array.isArray(playlist.trackIds) ? playlist.trackIds : [];
    const updatedTrackIds = existingIds.includes(track.id)
      ? existingIds
      : [...existingIds, track.id];

    const existingTracks = Array.isArray(playlist.tracks) ? playlist.tracks : [];
    const updatedTracks = existingTracks.some((t) => t.id === track.id)
      ? existingTracks
      : [...existingTracks, track];

    const updated: Playlist = {
      ...playlist,
      trackIds: updatedTrackIds,
      tracks: updatedTracks,
      updatedAt: Date.now(),
      coverUrl: normalizeArtworkUrl(playlist.coverUrl) || normalizeArtworkUrl(getTrackArtwork(track)) || undefined,
    };

    await dbService.savePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSuccessId(playlist.id);
    scheduleClose();
  };

  const handleCreateNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newPlaylist: Playlist = {
      id: `playlist-${Date.now()}`,
      title: newTitle.trim(),
      trackIds: [track.id],
      tracks: [track],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      coverUrl: normalizeArtworkUrl(getTrackArtwork(track)) || undefined,
      isCustom: true,
    };

    await dbService.savePlaylist(newPlaylist);
    setPlaylists((prev) => [newPlaylist, ...prev]);
    setNewTitle('');
    setIsCreating(false);
    setSuccessId(newPlaylist.id);
    scheduleClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] shadow-2xl p-6 relative"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        <h3 className="text-lg font-bold text-white mb-1">Add to Playlist</h3>
        <p className="text-xs text-neutral-400 mb-4 truncate pr-6">
          Adding: <span className="text-violet-300 font-semibold">{track.title}</span> by {track.artist}
        </p>

        {/* Create new playlist toggle */}
        {!isCreating ? (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-xs font-semibold text-violet-300 mb-4 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Playlist</span>
          </button>
        ) : (
          <form onSubmit={handleCreateNew} className="mb-4 space-y-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Enter playlist name..."
              className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
              autoFocus
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                Create &amp; Add
              </button>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-400 text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Existing Playlists list */}
        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
          {playlists.length === 0 ? (
            <div className="text-center py-6 text-xs text-neutral-500">
              No playlists yet. Create your first playlist above!
            </div>
          ) : (
            playlists.map((pl) => {
              const trackIds = Array.isArray(pl.trackIds) ? pl.trackIds : [];
              const containsTrack = trackIds.includes(track.id);
              const isAddedJustNow = successId === pl.id;
              return (
                <button
                  type="button"
                  key={pl.id}
                  onClick={() => handleAddToPlaylist(pl)}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 transition text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-neutral-800 overflow-hidden flex items-center justify-center shrink-0">
                      {normalizeArtworkUrl(pl.coverUrl) && !failedCoverIds.has(pl.id) ? (
                        <img
                          key={`atp-${pl.id}-${pl.coverUrl}`}
                          src={normalizeArtworkUrl(pl.coverUrl)}
                          alt={pl.title}
                          referrerPolicy="no-referrer"
                          onError={() => {
                            setFailedCoverIds((prev) => new Set(prev).add(pl.id));
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ListMusic className="w-4 h-4 text-neutral-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{pl.title}</div>
                      <div className="text-[10px] font-mono tabular-nums text-neutral-400">
                        {trackIds.length} {trackIds.length === 1 ? 'song' : 'songs'}
                      </div>
                    </div>
                  </div>

                  {isAddedJustNow ? (
                    <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-400 shrink-0">
                      <Check className="w-3.5 h-3.5" /> Added
                    </span>
                  ) : containsTrack ? (
                    <span className="text-[10px] text-neutral-400 shrink-0">Already in playlist</span>
                  ) : (
                    <Plus className="w-4 h-4 text-neutral-400 hover:text-white shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
