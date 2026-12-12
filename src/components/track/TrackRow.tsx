import React, { useState, useEffect } from 'react';
import { Play, Pause, Heart, ListPlus, ListEnd, Check } from 'lucide-react';
import { Track } from '../../types/music';
import { usePlayer } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { AddToPlaylistModal } from './AddToPlaylistModal';

interface TrackRowProps {
  track: Track;
  index?: number;
  onPlayQueue?: Track[];
  onOpenAddToPlaylist?: (track: Track) => void;
  onOpenArtist?: (artistName: string) => void;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  onPlayQueue,
  onOpenAddToPlaylist,
  onOpenArtist,
}) => {
  const { currentTrack, isPlaying, isBuffering, playTrack, togglePlayPause, addToQueue } = usePlayer();
  const [imgError, setImgError] = useState(false);
  const [isFav, setIsFav] = useState(false);
  const [justQueued, setJustQueued] = useState(false);
  const [localAddToPlaylistTrack, setLocalAddToPlaylistTrack] = useState<Track | null>(null);

  const isCurrent = currentTrack?.id === track.id;
  const isThisPlaying = isCurrent && isPlaying;
  const isThisBuffering = isCurrent && isBuffering;

  useEffect(() => {
    setImgError(false);
  }, [track.id, track.artworkUrl, track.highResArtworkUrl]);

  useEffect(() => {
    let cancelled = false;
    const syncFavorite = () => {
      dbService.isFavorite(track.id).then((fav) => {
        if (!cancelled) setIsFav(fav);
      });
    };

    syncFavorite();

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
          syncFavorite();
        }
      }
    };

    window.addEventListener('novamusic:favorites-changed', handleFavChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', handleFavChanged);
    };
  }, [track.id]);

  const handleRowClick = () => {
    if (isCurrent) {
      togglePlayPause();
    } else {
      playTrack(track, onPlayQueue);
    }
  };

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = await dbService.toggleFavorite(track);
    setIsFav(next);
  };

  const handleAddToPlaylistClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onOpenAddToPlaylist) {
      onOpenAddToPlaylist(track);
    } else {
      setLocalAddToPlaylistTrack(track);
    }
  };

  const handleAddToQueueClick = (e: React.MouseEvent) => {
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
    <>
      <div
        onClick={handleRowClick}
        className={`group relative flex items-center justify-between gap-3 px-3 md:px-4 py-2.5 rounded-xl transition-all duration-200 cursor-pointer ${
          isCurrent
            ? 'bg-violet-600/15 border border-violet-500/35 text-white shadow-sm'
            : 'hover:bg-white/[0.05] text-neutral-300 border border-transparent'
        }`}
      >
        {/* Left section: Index / Hover Play & Artwork + Metadata */}
        <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
          <div className="w-6 flex items-center justify-center text-xs font-mono tabular-nums text-neutral-400 shrink-0">
            {isThisBuffering ? (
              <SonicBufferingIndicator size="xs" variant="dark" label={`Loading ${track.title}`} />
            ) : isThisPlaying ? (
              <div className="flex items-end justify-center gap-0.5 h-3.5 group-hover:hidden">
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-1" />
                <span className="w-1 h-full bg-violet-400 rounded-full eq-bar-2" />
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-3" />
              </div>
            ) : (
              <span className="group-hover:hidden">{index !== undefined ? index + 1 : '•'}</span>
            )}
            {!isThisBuffering && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRowClick();
                }}
                aria-label={isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                className="hidden group-hover:flex items-center justify-center text-white hover:text-cyan-300 transition-colors"
              >
                {isThisPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white" />}
              </button>
            )}
          </div>

          <div className="w-10 h-10 rounded-lg overflow-hidden bg-neutral-900 shrink-0 relative shadow-sm border border-white/5">
            <img
              src={imgError ? generateDistinctiveArtworkUrl(track.title, track.artist) : getTrackArtwork(track)}
              alt={track.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
            />
          </div>

          <div className="min-w-0 flex-1 pr-2">
            <h4
              className={`font-semibold text-xs md:text-sm truncate transition-colors ${
                isCurrent ? 'text-cyan-300 font-bold' : 'text-white group-hover:text-violet-200'
              }`}
            >
              {track.title}
            </h4>

            <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 truncate mt-0.5">
              <span
                onClick={(e) => {
                  if (onOpenArtist) {
                    e.stopPropagation();
                    onOpenArtist(track.artist);
                  }
                }}
                className="hover:underline hover:text-white transition cursor-pointer truncate"
              >
                {track.artist}
              </span>
              {track.album && (
                <>
                  <span className="hidden sm:inline text-neutral-600">•</span>
                  <span className="hidden sm:inline truncate text-neutral-500">{track.album}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right section: Favorite Heart + Add to Playlist + Aligned Duration */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label={isFav ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
            title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            className={`nm-btn-transport p-1.5 rounded-lg border border-transparent transition cursor-pointer ${
              isFav
                ? 'text-rose-500 border-rose-500/25 bg-rose-500/10'
                : 'text-neutral-400 hover:text-rose-400 hover:border-white/10'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleAddToQueueClick}
            aria-label={`Add ${track.title} to queue`}
            title={justQueued ? 'Added to queue' : 'Add to queue'}
            className={`nm-btn-transport p-1.5 rounded-lg border border-transparent transition cursor-pointer ${
              justQueued
                ? 'text-cyan-300 bg-cyan-500/15 border-cyan-400/25'
                : 'text-neutral-400 hover:text-cyan-300 hover:border-white/10'
            }`}
          >
            {justQueued ? <Check className="w-4 h-4" /> : <ListEnd className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleAddToPlaylistClick}
            aria-label={`Add ${track.title} to playlist`}
            title="Add to playlist"
            className="nm-btn-transport p-1.5 rounded-lg border border-transparent text-neutral-400 hover:text-violet-300 hover:border-white/10 transition cursor-pointer"
          >
            <ListPlus className="w-4 h-4" />
          </button>

          <span className="text-xs font-mono tabular-nums text-neutral-400 w-10 text-right shrink-0">
            {formatDuration(track.durationSeconds)}
          </span>
        </div>
      </div>

      {localAddToPlaylistTrack && (
        <AddToPlaylistModal
          track={localAddToPlaylistTrack}
          onClose={() => setLocalAddToPlaylistTrack(null)}
        />
      )}
    </>
  );
};
