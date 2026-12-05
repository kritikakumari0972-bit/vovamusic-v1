import { RepeatMode } from '../../types/music';

export const CROSSFADE_STORAGE_KEY = 'novamusic_crossfade_seconds';
export const DEFAULT_CROSSFADE_SECONDS = 0;
export const DEFAULT_ENABLED_CROSSFADE_SECONDS = 5;
export const MAX_CROSSFADE_SECONDS = 12;

export function clampCrossfadeSeconds(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_CROSSFADE_SECONDS, Math.round(value)));
}

export function loadPersistedCrossfadeSeconds(): number {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CROSSFADE_STORAGE_KEY);
      if (raw !== null) {
        return clampCrossfadeSeconds(Number(raw));
      }
    }
  } catch {}
  return DEFAULT_CROSSFADE_SECONDS;
}

export function savePersistedCrossfadeSeconds(seconds: number): number {
  const clamped = clampCrossfadeSeconds(seconds);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CROSSFADE_STORAGE_KEY, String(clamped));
    }
  } catch {}
  return clamped;
}

/**
 * Equal-power cosine/sine gain envelope keeps perceived loudness constant
 * throughout the transition instead of dipping in the middle.
 */
export function computeEqualPowerGains(progress: number): {
  outgoingGain: number;
  incomingGain: number;
} {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const angle = p * Math.PI * 0.5;
  return {
    outgoingGain: p >= 1 ? 0 : Math.cos(angle),
    incomingGain: p <= 0 ? 0 : Math.sin(angle),
  };
}

export function shouldTriggerAutoCrossfade(params: {
  currentTime: number;
  duration: number;
  playbackSpeed: number;
  crossfadeSeconds: number;
  repeatMode: RepeatMode;
  isPaused: boolean;
  alreadyTriggered: boolean;
  isVideoSuspended: boolean;
}): { trigger: boolean; fadeDurationMs: number } {
  const {
    currentTime,
    duration,
    playbackSpeed,
    crossfadeSeconds,
    repeatMode,
    isPaused,
    alreadyTriggered,
    isVideoSuspended,
  } = params;

  if (
    crossfadeSeconds <= 0 ||
    alreadyTriggered ||
    isPaused ||
    isVideoSuspended ||
    repeatMode === 'one'
  ) {
    return { trigger: false, fadeDurationMs: 0 };
  }

  if (!Number.isFinite(duration) || !Number.isFinite(currentTime)) {
    return { trigger: false, fadeDurationMs: 0 };
  }

  const minTrackLength = Math.max(20, crossfadeSeconds * 2 + 4);
  if (duration < minTrackLength) {
    return { trigger: false, fadeDurationMs: 0 };
  }

  const effectiveSpeed = Math.max(0.5, Number.isFinite(playbackSpeed) ? playbackSpeed : 1);
  const remainingSec = (duration - currentTime) / effectiveSpeed;

  if (remainingSec <= crossfadeSeconds && remainingSec > 0.25) {
    return {
      trigger: true,
      fadeDurationMs: Math.max(800, Math.round(Math.min(crossfadeSeconds, remainingSec) * 1000)),
    };
  }

  return { trigger: false, fadeDurationMs: 0 };
}
