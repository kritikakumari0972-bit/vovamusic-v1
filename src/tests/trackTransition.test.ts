import { describe, it, expect } from 'vitest';
import {
  shouldEnterNearEndPhase,
  resolveNextTransitionPhase,
  SONG_ENDING_WINDOW_SECONDS,
} from '../services/player/trackTransition';

describe('trackTransition', () => {
  it('detects near-end wind-down window only for actively playing non-repeating tracks', () => {
    expect(
      shouldEnterNearEndPhase({
        currentTime: 179.0,
        duration: 180,
        isPlaying: true,
        repeatMode: 'off',
      })
    ).toBe(true);

    expect(
      shouldEnterNearEndPhase({
        currentTime: 170.0,
        duration: 180,
        isPlaying: true,
        repeatMode: 'off',
      })
    ).toBe(false);

    expect(
      shouldEnterNearEndPhase({
        currentTime: 180 - SONG_ENDING_WINDOW_SECONDS + 0.2,
        duration: 180,
        isPlaying: true,
        repeatMode: 'one',
      })
    ).toBe(false);

    expect(
      shouldEnterNearEndPhase({
        currentTime: 179.0,
        duration: 180,
        isPlaying: false,
        repeatMode: 'all',
      })
    ).toBe(false);

    expect(
      shouldEnterNearEndPhase({
        currentTime: 7.2,
        duration: 8,
        isPlaying: true,
        repeatMode: 'off',
      })
    ).toBe(false);
  });

  it('resolves starting, ending, idle, and reduced-motion states cleanly', () => {
    expect(
      resolveNextTransitionPhase({
        currentPhase: 'ending',
        isNearEnd: false,
        justStartedTrack: true,
      })
    ).toBe('starting');

    expect(
      resolveNextTransitionPhase({
        currentPhase: 'idle',
        isNearEnd: true,
        justStartedTrack: false,
      })
    ).toBe('ending');

    expect(
      resolveNextTransitionPhase({
        currentPhase: 'ending',
        isNearEnd: false,
        justStartedTrack: false,
      })
    ).toBe('idle');

    expect(
      resolveNextTransitionPhase({
        currentPhase: 'starting',
        isNearEnd: true,
        justStartedTrack: true,
        reducedMotion: true,
      })
    ).toBe('idle');
  });
});
