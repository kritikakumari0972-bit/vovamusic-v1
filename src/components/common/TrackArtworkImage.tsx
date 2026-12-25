import React from 'react';
import { Music } from 'lucide-react';
import { Track } from '../../types/music';
import { useResilientArtwork } from '../../hooks/useResilientArtwork';

type TrackArtworkInput = Pick<Track, 'id' | 'title' | 'artist'> & Partial<Track>;

interface TrackArtworkImageProps {
  track: TrackArtworkInput;
  alt?: string;
  overrideUrl?: string | null;
  className?: string;
  placeholderClassName?: string;
  iconClassName?: string;
  hidePlaceholder?: boolean;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  ariaHidden?: boolean;
}

export const TrackArtworkImage: React.FC<TrackArtworkImageProps> = ({
  track,
  alt = track.title,
  overrideUrl,
  className = 'w-full h-full object-cover',
  placeholderClassName = 'w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black',
  iconClassName = 'w-5 h-5 text-white/35',
  hidePlaceholder = false,
  loading = 'lazy',
  decoding = 'async',
  ariaHidden = false,
}) => {
  const { src, handleError } = useResilientArtwork(track as Track, overrideUrl);

  if (!src) {
    if (hidePlaceholder) return null;
    return (
      <div aria-hidden="true" className={placeholderClassName}>
        <Music className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      key={`${track.id}-${src}`}
      src={src}
      alt={ariaHidden ? '' : alt}
      aria-hidden={ariaHidden || undefined}
      referrerPolicy="no-referrer"
      loading={loading}
      decoding={decoding}
      onError={handleError}
      className={className}
    />
  );
};
