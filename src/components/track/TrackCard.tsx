import React, { useState, useEffect } from 'react';
import { Play, Pause, Heart, ListEnd, Check } from 'lucide-react';
import { Track } from '../../types/music';
import { usePlayer } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';

interface TrackCardProps {
  track: Track;
  onPlayQueue?: Track[];
}

export const TrackCard: React.FC<TrackCardProps> = ({ track, onPlayQueue }) => {
  const { currentTrack, isPlaying, isBuffering, playTrack, togglePlayPause, addToQueue } = usePlayer();
  const [imgError, setImgError] = useState(false);
  const [isFav, setIsFav] = useState(false);
  const [justQueued, setJustQueued] = useState(false);

  const isCurrent = currentTrack?.id === track.id;
  const isThisPlaying = isCurrent && isPlaying;
  const isThisBuffering = isCurrent && isBuffering;

  useEffect(() => {
    setImgError(false);
  }, [track.id, track.artworkUrl, track.highResArtworkUrl]);

  useEffect(() => {
    let cancelled = false;
    const syncFav = () => {
      dbService.isFavorite(track.id).then((fav) => {
        if (!cancelled) setIsFav(fav);
      });
    };
    syncFav();

    const handleFavChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.cleared) {
        if (!cancelled) setIsFav(false);
        return;
      }
      if (!detail?.trackId || detail.trackId === track.id) {
        if (typeof detail?.isFavorite === 'boolean') {
          if (!cancelled) setIsFav(detail.isFavorite);
        } else {
          syncFav();
        }
      }
    };

    window.addEventListener('novamusic:favorites-changed', handleFavChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', handleFavChanged);
    };
  }, [track.id]);

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = await dbService.toggleFavorite(track);
    setIsFav(next);
  };

  const handlePlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCurrent) {
      togglePlayPause();
    } else {
      playTrack(track, onPlayQueue);
    }
  };

  const handleAddToQueue = (e: React.MouseEvent) => {
    e.stopPropagation();
    addToQueue(track);
    setJustQueued(true);
    setTimeout(() => setJustQueued(false), 1400);
  };

  const formatDuration = (sec: number) => {
    if (!sec || !isFinite(sec) || sec <= 0) return '0:00';
    const total = Math.floor(sec);
    const mins = Math.floor(total / 60);
    const s = total % 60;
    return `${mins}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      onClick={handlePlayClick}
      className={`group relative p-3 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between hover:-translate-y-0.5 ${
        isCurrent
          ? 'border-cyan-400/50 bg-[var(--nm-surface-card-active)] shadow-lg'
          : 'bg-[var(--nm-surface-card)] hover:bg-[var(--nm-surface-card-hover)] border-[var(--nm-border)] hover:border-[var(--nm-border-strong)]'
      }`}
    >
      {/* Artwork Container */}
      <div className="nm-keep-dark relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-900 mb-3 shadow-md">
        <img
          src={imgError ? generateDistinctiveArtworkUrl(track.title, track.artist) : getTrackArtwork(track)}
          alt={track.title}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent opacity-70 group-hover:opacity-90 transition-opacity" />

        <button
          type="button"
          onClick={handleAddToQueue}
          aria-label={`Add ${track.title} to queue`}
          title={justQueued ? 'Added to queue' : 'Add to queue'}
          className={`absolute top-2 right-11 w-8 h-8 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            justQueued
              ? 'bg-black/80 text-cyan-300 opacity-100 scale-100'
              : 'bg-black/65 text-white/85 hover:text-cyan-300 hover:bg-black/80 opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          {justQueued ? <Check className="w-4 h-4" /> : <ListEnd className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={isFav ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
          title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          className={`absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
            isFav
              ? 'bg-black/75 text-rose-500 opacity-100 scale-100'
              : 'bg-black/65 text-white/85 hover:text-rose-400 hover:bg-black/80 opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
        </button>

        {(isThisPlaying || isThisBuffering) && (
          <div className="absolute top-2 left-2 h-6 flex items-center bg-black/80 px-2 rounded-md">
            {isThisBuffering ? (
              <SonicBufferingIndicator size="xs" variant="dark" label={`Loading ${track.title}`} />
            ) : (
              <div className="h-3.5 flex items-end gap-0.5">
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-1" />
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-2" />
                <span className="w-1 h-full bg-violet-400 rounded-full eq-bar-3" />
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handlePlayClick}
          aria-label={isThisBuffering ? `Loading ${track.title}` : isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className={`absolute bottom-2 right-2 w-10 h-10 rounded-full flex items-center justify-center shadow-xl transition-all duration-200 cursor-pointer ${
            isThisBuffering || isThisPlaying
              ? 'nm-btn-accent bg-cyan-400 text-black opacity-100 scale-100'
              : 'nm-btn-cta bg-white text-black opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0 hover:scale-105'
          }`}
        >
          {isThisBuffering ? (
            <SonicBufferingIndicator size="sm" variant="light" label={`Loading ${track.title}`} />
          ) : isThisPlaying ? (
            <Pause className="w-4 h-4 fill-black" />
          ) : (
            <Play className="w-4 h-4 fill-black translate-x-0.5" />
          )}
        </button>
      </div>

      {/* Track Meta */}
      <div className="space-y-1">
        <h4
          className={`font-bold text-sm truncate transition-colors ${
            isCurrent ? 'text-cyan-300' : 'text-white group-hover:text-violet-200'
          }`}
          title={track.title}
        >
          {track.title}
        </h4>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-neutral-400 truncate" title={track.artist}>
            {track.artist}
          </p>
          <span className="text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
            {formatDuration(track.durationSeconds)}
          </span>
        </div>
      </div>
    </div>
  );
};
