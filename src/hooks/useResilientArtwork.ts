import { useCallback, useEffect, useMemo, useState } from 'react';
import { Track } from '../types/music';
import {
  getTrackArtwork,
  isCompilationArtworkUrl,
  isLiveConcertAlbum,
  isPlaylistOrCompilationAlbum,
  normalizeArtworkUrl,
} from '../utils/artworkHelper';
import {
  isNativeMobileRuntime,
  isRemoteBackendReachable,
  resolveApiUrl,
} from '../utils/apiBase';

const remoteArtworkCache = new Map<string, string>();
const remoteArtworkInFlight = new Map<string, Promise<string>>();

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
  const rejectCompilationOrLive =
    isPlaylistOrCompilationAlbum(track.album, track.artist, track.title) ||
    isLiveConcertAlbum(track.album);
  if (!rejectCompilationOrLive) {
    if (!isCompilationArtworkUrl(track.highResArtworkUrl)) {
      pushUnique(track.highResArtworkUrl);
    }
    if (!isCompilationArtworkUrl(track.artworkUrl)) {
      pushUnique(track.artworkUrl);
    }
  }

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

export async function fetchResolvedTrackArtwork(
  title: string,
  artist: string,
  youtubeVideoId?: string
): Promise<string> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return '';
  const cleanT = String(title || '').trim();
  const cleanA = String(artist || '').trim();
  if (!cleanT) return '';

  const key = `${cleanT.toLowerCase()}:::${cleanA.toLowerCase()}`;
  const cached = remoteArtworkCache.get(key);
  if (cached !== undefined) return cached;

  const existing = remoteArtworkInFlight.get(key);
  if (existing) return existing;

  const reqPromise = (async () => {
    try {
      const params = new URLSearchParams({ title: cleanT, artist: cleanA });
      if (youtubeVideoId) params.set('youtubeId', youtubeVideoId);
      const res = await fetch(`/api/artwork/resolve?${params.toString()}`);
      if (!res.ok) return '';
      const data = await res.json();
      const resolved = normalizeArtworkUrl(data?.artworkUrl || '');
      remoteArtworkCache.set(key, resolved);
      return resolved;
    } catch {
      return '';
    } finally {
      remoteArtworkInFlight.delete(key);
    }
  })();

  remoteArtworkInFlight.set(key, reqPromise);
  return reqPromise;
}

interface FailureState {
  scopeKey: string;
  candidateIndex: number;
  stage: 'direct' | 'retry' | 'proxy';
  failed: boolean;
}

/**
 * Synchronous, zero-flash resilient artwork selector:
 * - Never emits fake synthetic SVG banners onto UI tracks.
 * - Cascades across direct -> retry param -> /api/artwork/proxy -> secondary URLs -> YouTube thumbnail -> /api/artwork/resolve.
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
      track?.album,
      track?.customArtworkUrl,
      track?.highResArtworkUrl,
      track?.artworkUrl,
      track?.youtubeVideoId,
      overrideUrl,
    ]
  );

  const trackTitle = track?.title || '';
  const trackArtist = track?.artist || '';
  const trackYtId = track?.youtubeVideoId;
  const remoteScopeKey = `${trackTitle.toLowerCase()}:::${trackArtist.toLowerCase()}`;

  const [resolvedRemote, setResolvedRemote] = useState<{ scope: string; url: string }>({
    scope: remoteScopeKey,
    url: remoteArtworkCache.get(remoteScopeKey) || '',
  });

  const cachedRemoteUrl =
    resolvedRemote.scope === remoteScopeKey
      ? resolvedRemote.url
      : remoteArtworkCache.get(remoteScopeKey) || '';

  const allCandidates = useMemo(() => {
    if (cachedRemoteUrl && !candidates.includes(cachedRemoteUrl)) {
      return [...candidates, cachedRemoteUrl];
    }
    return candidates;
  }, [candidates, cachedRemoteUrl]);

  const scopeKey = `${track?.id || 'none'}::${candidates.join('|')}`;

  const [failureState, setFailureState] = useState<FailureState>({
    scopeKey,
    candidateIndex: 0,
    stage: 'direct',
    failed: false,
  });

  const activeState: FailureState =
    failureState.scopeKey === scopeKey
      ? failureState
      : {
          scopeKey,
          candidateIndex: 0,
          stage: 'direct',
          failed: false,
        };

  const remoteIndex = cachedRemoteUrl ? allCandidates.indexOf(cachedRemoteUrl) : -1;
  const recoveredFromRemote = Boolean(
    activeState.failed && remoteIndex >= 0 && activeState.candidateIndex < remoteIndex
  );
  const effectiveState: FailureState = recoveredFromRemote
    ? {
        scopeKey,
        candidateIndex: remoteIndex,
        stage: 'direct',
        failed: false,
      }
    : activeState;

  useEffect(() => {
    if (!trackTitle) return;
    if (candidates.length > 0 && !activeState.failed) return;
    if (remoteArtworkCache.has(remoteScopeKey)) {
      const cached = remoteArtworkCache.get(remoteScopeKey) || '';
      setResolvedRemote({ scope: remoteScopeKey, url: cached });
      return;
    }

    let cancelled = false;
    void fetchResolvedTrackArtwork(trackTitle, trackArtist, trackYtId).then((url) => {
      if (!cancelled && url) {
        setResolvedRemote({ scope: remoteScopeKey, url });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [trackTitle, trackArtist, trackYtId, remoteScopeKey, candidates.length, activeState.failed]);

  const canUseRemoteImageProxy = !isNativeMobileRuntime() || isRemoteBackendReachable();
  const currentCandidate = allCandidates[effectiveState.candidateIndex];
  const src =
    effectiveState.failed || !currentCandidate
      ? ''
      : effectiveState.stage === 'proxy' && canUseRemoteImageProxy && /^https:\/\//i.test(currentCandidate)
      ? resolveApiUrl(`/api/artwork/proxy?url=${encodeURIComponent(currentCandidate)}`)
      : effectiveState.stage === 'retry'
      ? appendArtworkRetryParam(currentCandidate)
      : currentCandidate;

  const handleError = useCallback(() => {
    setFailureState((prev) => {
      let base: FailureState =
        prev.scopeKey === scopeKey
          ? prev
          : {
              scopeKey,
              candidateIndex: 0,
              stage: 'direct',
              failed: false,
            };

      if (base.failed && remoteIndex >= 0 && base.candidateIndex < remoteIndex) {
        base = {
          scopeKey,
          candidateIndex: remoteIndex,
          stage: 'direct',
          failed: false,
        };
      }

      if (base.failed) return base;

      const curUrl = allCandidates[base.candidateIndex];
      if (curUrl && base.stage === 'direct' && /^https?:\/\//i.test(curUrl)) {
        return {
          ...base,
          stage: 'retry',
        };
      }

      if (curUrl && base.stage === 'retry' && canUseRemoteImageProxy && /^https:\/\//i.test(curUrl)) {
        return {
          ...base,
          stage: 'proxy',
        };
      }

      if (base.candidateIndex + 1 < allCandidates.length) {
        return {
          scopeKey,
          candidateIndex: base.candidateIndex + 1,
          stage: 'direct',
          failed: false,
        };
      }

      return {
        ...base,
        failed: true,
      };
    });
  }, [scopeKey, allCandidates, remoteIndex, canUseRemoteImageProxy]);

  return {
    src,
    hasError: effectiveState.failed || !src,
    handleError,
  };
}
