import { Track, RepeatMode } from '../../types/music';

export type PlayerLayoutId =
  | 'classic'
  | 'minimal'
  | 'premium'
  | 'fullscreen'
  | 'glass'
  | 'amoled'
  | 'artwork_focused'
  | 'vinyl'
  | 'visualizer_focused'
  | 'compact'
  | 'custom';

export type ShuffleMode = 'smart' | 'random';

export interface SavedPlaybackSession {
  track: Track;
  positionSeconds: number;
  queue: Track[];
  queueIndex: number;
  isShuffled: boolean;
  shuffleMode: ShuffleMode;
  repeatMode: RepeatMode;
  playbackSpeed: number;
  playerLayout?: PlayerLayoutId;
  savedAt: number;
}

const SESSION_STORAGE_KEY = 'novamusic_playback_session_v1';
const MAX_QUEUE_PERSIST = 60;

export function savePlaybackSession(session: SavedPlaybackSession): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!session.track || !session.track.id) return;

    const trimmedQueue = (session.queue || []).slice(0, MAX_QUEUE_PERSIST);
    const clampedIdx =
      trimmedQueue.length > 0
        ? Math.max(0, Math.min(trimmedQueue.length - 1, session.queueIndex))
        : -1;

    const payload: SavedPlaybackSession = {
      track: session.track,
      positionSeconds:
        Number.isFinite(session.positionSeconds) && session.positionSeconds >= 0
          ? Math.round(session.positionSeconds * 10) / 10
          : 0,
      queue: trimmedQueue,
      queueIndex: clampedIdx,
      isShuffled: Boolean(session.isShuffled),
      shuffleMode: session.shuffleMode === 'random' ? 'random' : 'smart',
      repeatMode:
        session.repeatMode === 'all' || session.repeatMode === 'one' ? session.repeatMode : 'off',
      playbackSpeed:
        Number.isFinite(session.playbackSpeed) && session.playbackSpeed >= 0.5 && session.playbackSpeed <= 2.0
          ? session.playbackSpeed
          : 1.0,
      playerLayout: session.playerLayout,
      savedAt: Date.now(),
    };

    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}

export function loadPlaybackSession(): SavedPlaybackSession | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlaybackSession>;
    if (!parsed || !parsed.track || !parsed.track.id || !parsed.track.title) return null;

    // Drop stale sessions older than 14 days
    if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > 14 * 24 * 60 * 60 * 1000) {
      return null;
    }

    const queue = Array.isArray(parsed.queue) ? parsed.queue.filter((t) => t && t.id && t.title) : [];
    const queueIndex =
      typeof parsed.queueIndex === 'number' && parsed.queueIndex >= 0 && parsed.queueIndex < queue.length
        ? parsed.queueIndex
        : queue.findIndex((t) => t.id === parsed.track!.id);

    return {
      track: parsed.track,
      positionSeconds:
        typeof parsed.positionSeconds === 'number' &&
        Number.isFinite(parsed.positionSeconds) &&
        parsed.positionSeconds >= 0
          ? parsed.positionSeconds
          : 0,
      queue,
      queueIndex,
      isShuffled: Boolean(parsed.isShuffled),
      shuffleMode: parsed.shuffleMode === 'random' ? 'random' : 'smart',
      repeatMode:
        parsed.repeatMode === 'all' || parsed.repeatMode === 'one' ? parsed.repeatMode : 'off',
      playbackSpeed:
        typeof parsed.playbackSpeed === 'number' &&
        Number.isFinite(parsed.playbackSpeed) &&
        parsed.playbackSpeed >= 0.5 &&
        parsed.playbackSpeed <= 2.0
          ? parsed.playbackSpeed
          : 1.0,
      playerLayout: parsed.playerLayout,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearPlaybackSession(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {}
}

const PREVIEW_AUDIO_URL_REGEX =
  /dzcdn\.net|itunes\.apple\.com|audio-ssl\.itunes|apple\.com\/.*preview|_96\.mp4/i;

export function sanitizeRestorableSourceUrl(url?: string | null): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:')) return '';
  if (PREVIEW_AUDIO_URL_REGEX.test(trimmed)) return '';
  return trimmed;
}

export function resolveResumeSeekTarget(
  savedPositionSeconds: number,
  trackDurationSeconds?: number | null
): number {
  if (!Number.isFinite(savedPositionSeconds) || savedPositionSeconds <= 0.25) {
    return 0;
  }
  if (
    typeof trackDurationSeconds === 'number' &&
    Number.isFinite(trackDurationSeconds) &&
    trackDurationSeconds > 2
  ) {
    return Math.min(savedPositionSeconds, Math.max(0, trackDurationSeconds - 0.75));
  }
  return savedPositionSeconds;
}

export function shouldPreservePendingResumeSeek(params: {
  pendingTargetSeconds: number | null;
  currentAudioTimeSeconds: number;
}): boolean {
  const { pendingTargetSeconds, currentAudioTimeSeconds } = params;
  if (
    pendingTargetSeconds === null ||
    !Number.isFinite(pendingTargetSeconds) ||
    pendingTargetSeconds <= 0.25
  ) {
    return false;
  }
  if (!Number.isFinite(currentAudioTimeSeconds)) {
    return true;
  }
  return Math.abs(currentAudioTimeSeconds - pendingTargetSeconds) > 1.75;
}

