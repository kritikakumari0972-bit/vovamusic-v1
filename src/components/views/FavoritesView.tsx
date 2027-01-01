import React, { useState, useEffect, useMemo } from 'react';
import { Heart, Play, Shuffle, Search, X, Clock, Compass } from 'lucide-react';
import { Track } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';
import { ActiveNavTab } from '../layout/Sidebar';
import { getTrackArtwork } from '../../utils/artworkHelper';

interface FavoritesViewProps {
  onOpenArtist?: (artistName: string) => void;
  onNavigate?: (tab: ActiveNavTab) => void;
}

type SortOption = 'recent' | 'title' | 'artist' | 'duration';

function formatTotalDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  onOpenArtist,
  onNavigate,
}) => {
  const { playTrack } = usePlayer();
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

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

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? favorites.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            (t.album || '').toLowerCase().includes(q)
        )
      : [...favorites];

    if (sortBy === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'artist') {
      list.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
    } else if (sortBy === 'duration') {
      list.sort((a, b) => (b.durationSeconds || 0) - (a.durationSeconds || 0));
    }
    return list;
  }, [favorites, searchQuery, sortBy]);

  const totalSeconds = useMemo(
    () => favorites.reduce((sum, t) => sum + (t.durationSeconds || 0), 0),
    [favorites]
  );

  const handlePlayAll = () => {
    const queue = filtered.length > 0 ? filtered : favorites;
    if (queue.length > 0) {
      playTrack(queue[0], queue);
    }
  };

  const handleShuffle = () => {
    const queue = filtered.length > 0 ? filtered : favorites;
    if (queue.length > 0) {
      const shuffled = [...queue].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  const heroArt = favorites.length > 0 ? getTrackArtwork(favorites[0]) : '';

  useEffect(() => {
    setHeroImgFailed(false);
  }, [heroArt]);

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Ambient Editorial Hero */}
      <section className="nm-keep-dark relative isolate overflow-hidden rounded-3xl bg-[#180a12] border border-white/10 p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-rose-700/45 via-fuchsia-900/25 to-[#0b0910]"
        />
        {heroArt && !heroImgFailed && (
          <img
            key={`fav-bg-${heroArt}`}
            src={heroArt}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 opacity-14 [transform:translateZ(0)]"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090d]/85 via-transparent to-white/[0.04]"
        />

        <div className="relative z-10 w-36 h-36 sm:w-44 sm:h-44 rounded-2xl bg-gradient-to-br from-rose-500 via-pink-600 to-fuchsia-900 border border-white/20 shadow-2xl flex items-center justify-center shrink-0">
          <Heart className="w-16 h-16 sm:w-20 sm:h-20 text-white fill-white drop-shadow-md" />
        </div>

        <div className="relative z-10 space-y-2 text-center sm:text-left min-w-0 flex-1">
          <p className="text-xs font-medium text-white/75">Playlist</p>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-none">
            Liked Songs
          </h1>
          <p className="text-xs sm:text-sm text-white/75 tabular-nums pt-0.5">
            {favorites.length} {favorites.length === 1 ? 'song' : 'songs'}
            {totalSeconds > 0 ? ` · ${formatTotalDuration(totalSeconds)}` : ''}
          </p>

          <div className="pt-3 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            {favorites.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={handlePlayAll}
                  className="nm-keep-white inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 text-xs font-bold shadow-lg transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  onClick={handleShuffle}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>Shuffle</span>
                </button>
              </>
            ) : onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('discover')}
                className="nm-keep-white inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 text-xs font-bold shadow-lg transition cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Explore Music</span>
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Filter & Sort Toolbar */}
      {favorites.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter liked songs..."
              aria-label="Filter liked songs"
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-neutral-400 self-end sm:self-auto">
            <span>Sort by</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-9 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-medium text-white focus:outline-none focus:border-[var(--nm-accent-primary)] cursor-pointer"
            >
              <option value="recent" className="bg-neutral-900">Recently added</option>
              <option value="title" className="bg-neutral-900">Title (A–Z)</option>
              <option value="artist" className="bg-neutral-900">Artist (A–Z)</option>
              <option value="duration" className="bg-neutral-900">Longest first</option>
            </select>
          </label>
        </div>
      )}

      {/* Track List */}
      {favorites.length === 0 ? (
        <div className="text-center py-16 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] px-6 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/12 flex items-center justify-center mx-auto">
            <Heart className="w-6 h-6 text-rose-400" />
          </div>
          <div className="space-y-1">
            <h2 className="font-bold text-white text-base">Songs you like will appear here</h2>
            <p className="text-xs text-neutral-400 max-w-sm mx-auto">
              Tap the heart icon on any track while browsing or listening to save it to your collection.
            </p>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-14 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] px-6 space-y-2.5">
          <p className="text-sm font-semibold text-white">No matches for &ldquo;{searchQuery.trim()}&rdquo;</p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer"
          >
            Clear filter
          </button>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between px-3 pb-2 text-xs text-neutral-500 border-b border-[var(--nm-border)]">
            <span className="flex items-center gap-4">
              <span className="w-5 text-right tabular-nums">#</span>
              <span>Title</span>
            </span>
            <Clock className="w-3.5 h-3.5 mr-2" aria-label="Duration" />
          </div>
          <div className="pt-1 space-y-0.5">
            {filtered.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                onPlayQueue={filtered}
                onOpenArtist={onOpenArtist}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
