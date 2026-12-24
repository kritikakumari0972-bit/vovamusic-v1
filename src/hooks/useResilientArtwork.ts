import { useCallback, useMemo, useState } from 'react';
import { Track } from '../types/music';
import {
  generateDistinctiveArtworkUrl,
  getTrackArtwork,
  normalizeArtworkUrl,
} from '../utils/artworkHelper';

export function buildTrackArtworkCandidates(
  track: Track | null | undefined,
  overrideUrl?: string | null
): string[] {
  if (!track) return [];
  const list: string[] = [];
  const pushUnique = (raw?: string | null) => {
    const clean = normalizeArtworkUrl(raw || undefined);
    if (clean && !list.includes(clean)) {
      list.push(clean);
    }
  };

  if (overrideUrl) {
    pushUnique(overrideUrl);
  }
  pushUnique(track.customArtworkUrl);
  pushUnique(getTrackArtwork(track));
  pushUnique(track.highResArtworkUrl);
  pushUnique(track.artworkUrl);

  if (
    track.youtubeVideoId &&
    /^[a-zA-Z0-9_-]{8,16}$/.test(track.youtubeVideoId)
  ) {
    pushUnique(`https://i.ytimg.com/vi/${track.youtubeVideoId}/hqdefault.jpg`);
  }

  return list;
}

export function appendArtworkRetryParam(url: string): string {
  if (!/^https?:\/\//i.test(url)) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('nm_retry', '1');
    return parsed.toString();
  } catch {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}nm_retry=1`;
  }
}

interface FailureState {
  scopeKey: string;
  candidateIndex: number;
  retriedCurrent: boolean;
  failed: boolean;
}

/**
 * Synchronous, zero-flash resilient artwork selector:
 * - Never leaves stale `imgError` for 1 frame when switching tracks.
 * - Cascades across secondary artwork URLs + 1 clean transient retry before falling back to SVG.
 */
export function useResilientArtwork(
  track: Track | null | undefined,
  overrideUrl?: string | null
) {
  const candidates = useMemo(
    () => buildTrackArtworkCandidates(track, overrideUrl),
    [
      track?.id,
      track?.title,
      track?.artist,
      track?.customArtworkUrl,
      track?.highResArtworkUrl,
      track?.artworkUrl,
      track?.youtubeVideoId,
      overrideUrl,
    ]
  );

  const scopeKey = `${track?.id || 'none'}::${candidates[0] || ''}`;

  const [failureState, setFailureState] = useState<FailureState>({
    scopeKey,
    candidateIndex: 0,
    retriedCurrent: false,
    failed: false,
  });

  const activeState: FailureState =
    failureState.scopeKey === scopeKey
      ? failureState
      : {
          scopeKey,
          candidateIndex: 0,
          retriedCurrent: false,
          failed: false,
        };

  const fallbackSvg = useMemo(
    () =>
      track
        ? generateDistinctiveArtworkUrl(track.title, track.artist)
        : generateDistinctiveArtworkUrl('Nova Music', 'Studio'),
    [track?.title, track?.artist]
  );

  const currentCandidate = candidates[activeState.candidateIndex];
  const src =
    activeState.failed || !currentCandidate
      ? fallbackSvg
      : activeState.retriedCurrent
      ? appendArtworkRetryParam(currentCandidate)
      : currentCandidate;

  const handleError = useCallback(() => {
    setFailureState((prev) => {
      const base: FailureState =
        prev.scopeKey === scopeKey
          ? prev
          : {
              scopeKey,
              candidateIndex: 0,
              retriedCurrent: false,
              failed: false,
            };

      if (base.failed) return base;

      const curUrl = candidates[base.candidateIndex];
      if (curUrl && !base.retriedCurrent && /^https?:\/\//i.test(curUrl)) {
        return {
          ...base,
          retriedCurrent: true,
        };
      }

      if (base.candidateIndex + 1 < candidates.length) {
        return {
          scopeKey,
          candidateIndex: base.candidateIndex + 1,
          retriedCurrent: false,
          failed: false,
        };
      }

      return {
        ...base,
        failed: true,
      };
    });
  }, [scopeKey, candidates]);

  return {
    src,
    hasError: activeState.failed,
    handleError,
  };
}
