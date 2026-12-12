import React, { useState, useEffect } from 'react';
import { Heart, Play, Shuffle, Search } from 'lucide-react';
import { Track } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';

interface FavoritesViewProps {
  onOpenArtist?: (artistName: string) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({ onOpenArtist }) => {
  const { playTrack } = usePlayer();
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const syncFavorites = () => {
      dbService.getFavorites().then(setFavorites);
    };
    syncFavorites();
    window.addEventListener('novamusic:favorites-changed', syncFavorites);
    return () => {
      window.removeEventListener('novamusic:favorites-changed', syncFavorites);
    };
  }, []);

  const filtered = favorites.filter((t) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q);
  });

  const handlePlayAll = () => {
    if (favorites.length > 0) {
      playTrack(favorites[0], favorites);
    }
  };

  const handleShuffle = () => {
    if (favorites.length > 0) {
      const shuffled = [...favorites].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Favorite Tracks</h2>
          </div>
          <p className="text-xs text-neutral-400">
            {favorites.length} saved songs
          </p>
        </div>

        {/* Search */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter favorites..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
            />
          </div>

          {favorites.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handlePlayAll}
                className="nm-keep-white nm-btn-accent flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-md shadow-rose-900/30 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Play All</span>
              </button>
              <button
                onClick={handleShuffle}
                className="nm-btn-glass p-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-200 transition cursor-pointer"
                title="Shuffle"
              >
                <Shuffle className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* List */}
      <div className="space-y-1">
        {filtered.length === 0 ? (
          <div className="text-center py-20 bg-white/[0.01] rounded-3xl border border-white/5 p-8 max-w-md mx-auto space-y-3">
            <Heart className="w-12 h-12 text-neutral-600 mx-auto" />
            <h4 className="font-bold text-white text-base">No Favorite Tracks</h4>
            <p className="text-xs text-neutral-400">
              Tap the heart icon on any track to add it to your favorites.
            </p>
          </div>
        ) : (
          filtered.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              onPlayQueue={filtered}
              onOpenArtist={onOpenArtist}
            />
          ))
        )}
      </div>
    </div>
  );
};
