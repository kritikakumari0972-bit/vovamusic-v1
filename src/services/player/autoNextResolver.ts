import { RepeatMode, Track } from '../../types/music';
import {
  areTracksTasteCompatible,
  classifyTrackVibe,
  inferTrackLanguage,
  STRICT_ISOLATED_VIBES,
} from '../../utils/vibeClassifier';

export interface QueueAdvanceResult {
  kind: 'queue' | 'repeat_all';
  nextIndex: number;
  track: Track;
}

export function normalizeAutoNextTitleKey(title?: string): string {
  return String(title || '')
    .toLowerCase()
    .replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ')
    .replace(/\b(feat\.?|ft\.?|from|lofi|slowed|reverb|remix|version)\b/gi, ' ')
    .replace(/[^a-z0-9]/g, '');
}

export function normalizeAutoNextArtistKey(artist?: string): string {
  return String(artist || '')
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '') || '';
}

export interface SelectNextInterestOptions {
  recentPlayedKeys?: Set<string>;
  recentArtistKeys?: string[];
  skippedArtistCounts?: Map<string, number>;
  dislikedTrackKeys?: Set<string>;
}

/**
 * Deterministic Auto Radio selector aligned with visible Up Next[0] and pre-warmer[0].
 * Picks the first eligible unplayed, non-skipped candidate rather than a random element from [0..4].
 */
export function selectNextInterestCandidate(
  pool: Track[],
  seedTrack?: Track | null,
  options?: SelectNextInterestOptions
): { nextSong: Track | null; remaining: Track[] } {
  if (!Array.isArray(pool) || pool.length === 0) {
    return { nextSong: null, remaining: [] };
  }

  const curId = seedTrack?.id;
  const curTitleKey = normalizeAutoNextTitleKey(seedTrack?.title);
  const curArtistKey = normalizeAutoNextArtistKey(seedTrack?.artist);
  const recentPlayed = options?.recentPlayedKeys;
  const recentArtistSet = new Set(options?.recentArtistKeys?.slice(0, 2) || []);
  if (curArtistKey) recentArtistSet.add(curArtistKey);
  const skippedMap = options?.skippedArtistCounts;
  const dislikedKeys = options?.dislikedTrackKeys;

  const isDisliked = (t: Track): boolean => {
    if (!dislikedKeys || dislikedKeys.size === 0) return false;
    const tk = normalizeAutoNextTitleKey(t.title);
    return dislikedKeys.has(t.id) || Boolean(tk && dislikedKeys.has(tk));
  };

  const notDisliked = pool.filter((t) => t && t.id && !isDisliked(t));
  const unseen = notDisliked.filter((t) => {
    if (t.id === curId) return false;
    const tk = normalizeAutoNextTitleKey(t.title);
    if (curTitleKey && tk === curTitleKey) return false;
    if (!recentPlayed) return true;
    return !recentPlayed.has(t.id) && (!tk || !recentPlayed.has(tk));
  });

  const usable = unseen.length > 0 ? unseen : notDisliked.filter((t) => t.id !== curId);
  if (usable.length === 0) return { nextSong: null, remaining: [] };

  const nonSkipped = skippedMap
    ? usable.filter((t) => (skippedMap.get(normalizeAutoNextArtistKey(t.artist)) || 0) < 1)
    : usable;
  const eligible = nonSkipped.length > 0 ? nonSkipped : usable;

  // Keep queue order deterministic whenever the top track is eligible & doesn't immediately repeat the current artist,
  // so QueueDrawer index 0 and audio pre-warming at 72% always match what plays next.
  const firstEligibleArtist = normalizeAutoNextArtistKey(eligible[0].artist);
  const nonRepeatSeedArtist = curArtistKey
    ? eligible.find((t) => normalizeAutoNextArtistKey(t.artist) !== curArtistKey)
    : undefined;
  const freshArtist = eligible.find(
    (t) => !recentArtistSet.has(normalizeAutoNextArtistKey(t.artist))
  );

  let chosen = eligible[0];
  if (curArtistKey && firstEligibleArtist === curArtistKey) {
    chosen = freshArtist || nonRepeatSeedArtist || eligible[0];
  } else if (
    recentArtistSet.has(firstEligibleArtist) &&
    freshArtist &&
    eligible.indexOf(freshArtist) <= 2
  ) {
    // Only jump over index 0 if the recent artist is sitting right at the front and a fresh artist is immediately behind
    chosen = freshArtist;
  }

  const remaining = pool.filter((t) => t && t.id !== chosen.id);
  return { nextSong: chosen, remaining };
}

/**
 * Deterministic queue progression when advancing past the current track.
 */
export function resolveQueueAdvance(
  queue: Track[],
  queueIndex: number,
  repeatMode: RepeatMode
): QueueAdvanceResult | null {
  if (!Array.isArray(queue) || queue.length === 0) return null;

  const safeIdx = queueIndex >= 0 ? queueIndex : 0;
  const nextIdx = safeIdx + 1;

  if (nextIdx < queue.length && queue[nextIdx]) {
    return {
      kind: 'queue',
      nextIndex: nextIdx,
      track: queue[nextIdx],
    };
  }

  if (repeatMode === 'all' && queue[0]) {
    return {
      kind: 'repeat_all',
      nextIndex: 0,
      track: queue[0],
    };
  }

  return null;
}

export interface AutoplayRecoveryParams {
  seedTrack: Track;
  rawTracks: Track[];
  applyVibeFilter: (tracks: Track[]) => Track[];
  filterUnplayedFresh: (tracks: Track[]) => Track[];
  allowUnfilteredFallback?: boolean;
}

/**
 * Resolves usable recommendation candidates for continuous auto-play.
 * Preserves strict vibe and language compatibility instead of silently
 * falling back to off-vibe tracks when compatible candidates are empty.
 */
export function resolveAutoplayRecoveryTracks(
  params: AutoplayRecoveryParams
): Track[] {
  const {
    seedTrack,
    rawTracks,
    applyVibeFilter,
    filterUnplayedFresh,
    allowUnfilteredFallback = false,
  } = params;
  if (!Array.isArray(rawTracks) || rawTracks.length === 0) return [];

  const seedTitleKey = normalizeAutoNextTitleKey(seedTrack.title);
  const nonSeedTracks = rawTracks.filter((t) => {
    if (!t || !t.id || !t.title) return false;
    if (t.id === seedTrack.id) return false;
    const key = normalizeAutoNextTitleKey(t.title);
    if (seedTitleKey && key && key === seedTitleKey) return false;
    return true;
  });

  if (nonSeedTracks.length === 0) return [];

  const seedVibe = classifyTrackVibe(seedTrack);
  const seedLang = inferTrackLanguage(seedTrack);
  const hasStrictIsolation = Boolean(
    (seedVibe && STRICT_ISOLATED_VIBES.has(seedVibe)) || seedLang
  );

  const vibeFiltered = applyVibeFilter(nonSeedTracks).filter((t) => t && t.id !== seedTrack.id);
  const usableTracks =
    vibeFiltered.length > 0
      ? vibeFiltered
      : allowUnfilteredFallback && !hasStrictIsolation
      ? nonSeedTracks
      : [];

  if (usableTracks.length === 0) return [];

  const fresh = filterUnplayedFresh(usableTracks);
  return fresh.length > 0 ? fresh : usableTracks;
}

function hashEmergencySeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Builds emergency fallback tracks from cached or fetched /api/home/feed or library/history pools
 * when /api/recommendations/user-interest is empty, throttled, or fails.
 */
export function buildEmergencyFeedFallbackCandidates(
  feedData: Record<string, unknown> | null | undefined,
  seedTrack: Track | null | undefined,
  recentPlayedKeys?: Set<string>,
  dislikedTrackKeys?: Set<string>,
  randomSeed?: string
): Track[] {
  if (!feedData || typeof feedData !== 'object') return [];

  const seedId = seedTrack?.id || '';
  const seedTitleKey = normalizeAutoNextTitleKey(seedTrack?.title);
  const seedLang = inferTrackLanguage(seedTrack) || String(seedTrack?.language || '').trim().toLowerCase();
  const seedGenre = String(seedTrack?.genre || '').trim().toLowerCase();
  const seedVibe = classifyTrackVibe(seedTrack);
  const isStrictSeed = Boolean(
    (seedVibe && STRICT_ISOLATED_VIBES.has(seedVibe)) || seedLang === 'english'
  );

  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const collected: Track[] = [];

  for (const val of Object.values(feedData)) {
    if (!Array.isArray(val)) continue;
    for (const item of val) {
      if (!item || typeof item !== 'object') continue;
      const track = item as Track;
      if (!track.id || !track.title || !Array.isArray(track.availableSources)) continue;
      if (track.id === seedId) continue;
      const titleKey = normalizeAutoNextTitleKey(track.title);
      if (seedTitleKey && titleKey === seedTitleKey) continue;
      if (dislikedTrackKeys && (dislikedTrackKeys.has(track.id) || (titleKey && dislikedTrackKeys.has(titleKey)))) continue;
      if (seedTrack && isStrictSeed && !areTracksTasteCompatible(seedTrack, track)) continue;
      if (seenIds.has(track.id) || (titleKey && seenTitles.has(titleKey))) continue;
      seenIds.add(track.id);
      if (titleKey) seenTitles.add(titleKey);
      collected.push(track);
    }
  }

  return collected.sort((a, b) => {
    const score = (t: Track): number => {
      let s = 0;
      const tLang = inferTrackLanguage(t) || String(t.language || '').trim().toLowerCase();
      const tGenre = String(t.genre || '').trim().toLowerCase();
      const tKey = normalizeAutoNextTitleKey(t.title);
      const tVibe = classifyTrackVibe(t);
      const isRecent = Boolean(
        recentPlayedKeys && (recentPlayedKeys.has(t.id) || (tKey && recentPlayedKeys.has(tKey)))
      );
      if (!isRecent) s += 60;
      if (seedLang && tLang) {
        if (tLang === seedLang) {
          s += 30;
        } else {
          const hindiPunjabiPair =
            (seedLang === 'hindi' && tLang === 'punjabi') ||
            (seedLang === 'punjabi' && tLang === 'hindi');
          if (!hindiPunjabiPair) s -= 65;
        }
      }
      if (seedGenre && tGenre && tGenre === seedGenre) s += 15;
      if (seedVibe && tVibe && tVibe === seedVibe) s += 20;
      else if (
        seedVibe &&
        tVibe &&
        tVibe !== seedVibe &&
        (STRICT_ISOLATED_VIBES.has(tVibe) || STRICT_ISOLATED_VIBES.has(seedVibe))
      ) {
        s -= 90;
      }
      if (randomSeed) {
        s += hashEmergencySeed(`${randomSeed}:${t.id}`) % 18;
      }
      return s;
    };
    return score(b) - score(a);
  });
}

export interface NearEndStallInput {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isVideoSuspended?: boolean;
  isTrackLoading?: boolean;
  readyState?: number;
  lastAdvanceAtMs: number;
  nowMs: number;
  stallThresholdMs?: number;
}

/**
 * Detects when an active audio stream reaches EOF/tail and stops advancing
 * without emitting a native browser `ended` event.
 */
export function isNearEndProgressStalled(input: NearEndStallInput): boolean {
  const {
    currentTime,
    duration,
    isPlaying,
    isVideoSuspended,
    isTrackLoading,
    readyState = 4,
    lastAdvanceAtMs,
    nowMs,
    stallThresholdMs = 3400,
  } = input;
  if (!isPlaying || isVideoSuspended || isTrackLoading) return false;
  if (readyState < 1) return false;
  if (!Number.isFinite(duration) || duration < 10) return false;
  if (!Number.isFinite(currentTime) || currentTime <= 2) return false;
  if (duration - currentTime > 0.35) return false;
  return nowMs - lastAdvanceAtMs >= stallThresholdMs;
}

export interface TrackEndGuardInput {
  isStaleElement: boolean;
  isVideoSuspended: boolean;
  isTrackLoading: boolean;
  activeAudioSessionId: number;
  playbackSessionId: number;
  endedHandledSessionId: number;
  readyState: number;
}

/**
 * Prevents stale `<audio>` ended/pause events from an outgoing track from triggering
 * while the next track is resolving IndexedDB or buffering asynchronously.
 */
export function shouldAcceptTrackEndTrigger(input: TrackEndGuardInput): boolean {
  if (input.isStaleElement || input.isVideoSuspended || input.isTrackLoading) {
    return false;
  }
  if (input.playbackSessionId <= 0 || input.activeAudioSessionId !== input.playbackSessionId) {
    return false;
  }
  if (input.endedHandledSessionId === input.playbackSessionId) {
    return false;
  }
  if (input.readyState < 1) {
    return false;
  }
  return true;
}

/**
 * Extracts a direct HTTPS CDN audio URL when backend `/api/stream/audio` fails or is offline,
 * including CDN links embedded in `/api/stream/audio?...&streamUrl=https%3A%2F%2F...`.
 */
export function pickDirectAudioFallbackUrl(track: Track | null | undefined): string {
  if (!track || !Array.isArray(track.availableSources)) return '';

  const extractCdnUrl = (raw?: string): string => {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed) && !trimmed.includes('/api/stream/audio')) {
      return trimmed;
    }
    const qIdx = trimmed.indexOf('?');
    if (qIdx !== -1 && trimmed.includes('/api/stream/audio')) {
      try {
        const params = new URLSearchParams(trimmed.slice(qIdx + 1));
        const inner = params.get('streamUrl') || '';
        if (
          inner &&
          /^https?:\/\//i.test(inner) &&
          !/^https?:\/\/(?:localhost|127\.0\.0\.1)/i.test(inner) &&
          !inner.includes('/api/')
        ) {
          return inner;
        }
      } catch {}
    }
    return '';
  };

  const isPreviewUrl = (url: string): boolean => {
    const lower = url.toLowerCase();
    return (
      lower.includes('dzcdn.net') ||
      lower.includes('itunes.apple.com') ||
      lower.includes('audio-ssl.itunes') ||
      lower.includes('/preview') ||
      lower.includes('preview.')
    );
  };

  for (const s of track.availableSources) {
    if (s.isFullTrack !== false) {
      const candidate = extractCdnUrl(s.streamUrl);
      if (candidate && !isPreviewUrl(candidate)) return candidate;
    }
  }

  return '';
}

