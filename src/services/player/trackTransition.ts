import { RepeatMode } from '../../types/music';

export type TrackTransitionPhase = 'idle' | 'ending' | 'starting';

export const SONG_ENDING_WINDOW_SECONDS = 1.6;
export const SONG_ENDING_TRANSITION_MS = 440;
export const SONG_STARTING_TRANSITION_MS = 740;

export interface NearEndCheckInput {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isPausedForVideo?: boolean;
  repeatMode: RepeatMode;
}

/**
 * Determines whether the currently playing track has entered its final wind-down
 * window right before ending naturally (skipped when Repeat One is active or duration is unknown).
 */
export function shouldEnterNearEndPhase(input: NearEndCheckInput): boolean {
  const { currentTime, duration, isPlaying, isPausedForVideo, repeatMode } = input;
  if (!isPlaying || isPausedForVideo || repeatMode === 'one') {
    return false;
  }
  if (!Number.isFinite(duration) || duration < 12) {
    return false;
  }
  if (!Number.isFinite(currentTime) || currentTime < 0) {
    return false;
  }
  const remaining = duration - currentTime;
  return remaining > 0.02 && remaining <= SONG_ENDING_WINDOW_SECONDS;
}

export interface TransitionResolveInput {
  currentPhase: TrackTransitionPhase;
  isNearEnd: boolean;
  justStartedTrack: boolean;
  reducedMotion?: boolean;
}

/**
 * Pure state-transition resolver for track ending and starting animation phases.
 */
export function resolveNextTransitionPhase(
  input: TransitionResolveInput
): TrackTransitionPhase {
  if (input.reducedMotion) {
    return 'idle';
  }
  if (input.justStartedTrack) {
    return 'starting';
  }
  if (input.isNearEnd) {
    return 'ending';
  }
  return input.currentPhase === 'ending' ? 'idle' : input.currentPhase;
}
