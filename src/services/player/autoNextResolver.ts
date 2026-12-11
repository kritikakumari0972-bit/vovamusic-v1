import { RepeatMode, Track } from '../../types/music';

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
}

/**
 * Resolves usable recommendation candidates for continuous auto-play.
 * Never collapses to an empty array when the API returns playable non-seed tracks,
 * preventing strict vibe isolation from silently halting playback on song end.
 */
export function resolveAutoplayRecoveryTracks(
  params: AutoplayRecoveryParams
): Track[] {
  const { seedTrack, rawTracks, applyVibeFilter, filterUnplayedFresh } = params;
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

  const vibeFiltered = applyVibeFilter(nonSeedTracks).filter((t) => t && t.id !== seedTrack.id);
  const usableTracks = vibeFiltered.length > 0 ? vibeFiltered : nonSeedTracks;

  const fresh = filterUnplayedFresh(usableTracks);
  return fresh.length > 0 ? fresh : usableTracks;
}

/**
 * Builds emergency fallback tracks from cached or fetched /api/home/feed or library/history pools
 * when /api/recommendations/user-interest is empty, throttled, or fails.
 */
export function buildEmergencyFeedFallbackCandidates(
  feedData: Record<string, unknown> | null | undefined,
  seedTrack: Track | null | undefined,
  recentPlayedKeys?: Set<string>
): Track[] {
  if (!feedData || typeof feedData !== 'object') return [];

  const seedId = seedTrack?.id || '';
  const seedTitleKey = normalizeAutoNextTitleKey(seedTrack?.title);
  const seedLang = String(seedTrack?.language || '').trim().toLowerCase();
  const seedGenre = String(seedTrack?.genre || '').trim().toLowerCase();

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
      if (seenIds.has(track.id) || (titleKey && seenTitles.has(titleKey))) continue;
      seenIds.add(track.id);
      if (titleKey) seenTitles.add(titleKey);
      collected.push(track);
    }
  }

  return collected.sort((a, b) => {
    const score = (t: Track): number => {
      let s = 0;
      const tLang = String(t.language || '').trim().toLowerCase();
      const tGenre = String(t.genre || '').trim().toLowerCase();
      const tKey = normalizeAutoNextTitleKey(t.title);
      const isRecent = Boolean(
        recentPlayedKeys && (recentPlayedKeys.has(t.id) || (tKey && recentPlayedKeys.has(tKey)))
      );
      if (!isRecent) s += 60;
      if (seedLang && tLang && tLang === seedLang) s += 30;
      if (seedGenre && tGenre && tGenre === seedGenre) s += 15;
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
    lastAdvanceAtMs,
    nowMs,
    stallThresholdMs = 2200,
  } = input;
  if (!isPlaying || isVideoSuspended) return false;
  if (!Number.isFinite(duration) || duration < 10) return false;
  if (!Number.isFinite(currentTime) || currentTime <= 1) return false;
  if (duration - currentTime > 0.4) return false;
  return nowMs - lastAdvanceAtMs >= stallThresholdMs;
}
