import { useEffect, useState } from 'react';
import { Track } from '../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../utils/artworkHelper';
import {
  ArtworkNeonPalette,
  DEFAULT_NEON_PALETTE,
  getCachedArtworkPalette,
  getFallbackPaletteForSeed,
  resolveArtworkNeonPalette,
} from '../utils/artworkPalette';
import { resolveApiUrl } from '../utils/apiBase';

/**
 * Extracts and caches the active song's banner neon color palette in real time
 * so every song drive-tints flowing progress bars, beat visualizers, and neon borders.
 */
export function useTrackBannerPalette(
  track: Track | null | undefined,
  imgError = false
): ArtworkNeonPalette {
  const artworkUrl = track
    ? imgError
      ? generateDistinctiveArtworkUrl(track.title, track.artist)
      : getTrackArtwork(track)
    : '';
  const seedKey = track ? `${track.id}:${track.title}:${track.artist}` : '';

  const [palette, setPalette] = useState<ArtworkNeonPalette>(() => {
    if (!track) return DEFAULT_NEON_PALETTE;
    const cached = getCachedArtworkPalette(artworkUrl || `seed:${seedKey}`);
    return cached || getFallbackPaletteForSeed(seedKey);
  });

  useEffect(() => {
    if (!track) {
      setPalette(DEFAULT_NEON_PALETTE);
      return;
    }

    const cacheKey = artworkUrl || `seed:${seedKey}`;
    const cached = getCachedArtworkPalette(cacheKey);
    if (cached) {
      setPalette(cached);
      return;
    }

    // Apply instant deterministic seed glow before async bitmap sampling completes
    setPalette(getFallbackPaletteForSeed(seedKey));

    let cancelled = false;
    resolveArtworkNeonPalette(
      artworkUrl,
      seedKey,
      (rawUrl) => resolveApiUrl(`/api/artwork/proxy?url=${encodeURIComponent(rawUrl)}`)
    ).then((resolved) => {
      if (!cancelled) {
        setPalette(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [track?.id, artworkUrl, seedKey]);

  return palette;
}
