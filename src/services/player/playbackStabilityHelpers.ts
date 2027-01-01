export interface TransientPauseCheckInput {
  isTrackLoading: boolean;
  isManualPause: boolean;
  nowPerfMs: number;
  suppressPauseUntilPerfMs: number;
  activeAudioSessionId: number;
  playbackSessionId: number;
}

export function shouldIgnoreMediaPauseEvent(input: TransientPauseCheckInput): boolean {
  if (input.activeAudioSessionId !== input.playbackSessionId) {
    return true;
  }
  if (input.isManualPause) {
    return false;
  }
  if (input.isTrackLoading) {
    return true;
  }
  return input.nowPerfMs < input.suppressPauseUntilPerfMs;
}

export interface PlayPauseIntentInput {
  isPlaying: boolean;
  isTrackLoading: boolean;
  audioPaused: boolean;
  audioEnded: boolean;
  audioReadyState: number;
}

export function resolveTogglePlayPauseIntent(input: PlayPauseIntentInput): 'pause' | 'cancel_loading' | 'play' {
  if (input.isTrackLoading) {
    return 'cancel_loading';
  }
  const isAudioActivelyPlaying = !input.audioPaused && !input.audioEnded && input.audioReadyState > 0;
  if (input.isPlaying && isAudioActivelyPlaying) {
    return 'pause';
  }
  return 'play';
}

export interface DuplicatePlayTapInput {
  nextTrackId: string;
  currentTrackId: string | null | undefined;
  isTrackLoading: boolean;
  nowPerfMs: number;
  lastActivationPerfMs: number;
  windowMs?: number;
}

export function shouldSkipDuplicateTrackTap(input: DuplicatePlayTapInput): boolean {
  const windowMs = input.windowMs ?? 380;
  if (!input.nextTrackId || input.currentTrackId !== input.nextTrackId) {
    return false;
  }
  if (!input.isTrackLoading) {
    return false;
  }
  return input.nowPerfMs - input.lastActivationPerfMs < windowMs;
}
