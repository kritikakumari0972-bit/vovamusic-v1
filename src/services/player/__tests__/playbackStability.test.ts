import { describe, expect, it } from 'vitest';
import {
  shouldIgnoreMediaPauseEvent,
  resolveTogglePlayPauseIntent,
  shouldSkipDuplicateTrackTap,
} from '../playbackStabilityHelpers';

describe('playbackStabilityHelpers', () => {
  it('suppresses transient browser pause events right after assigning src or calling reset pause', () => {
    expect(
      shouldIgnoreMediaPauseEvent({
        isTrackLoading: false,
        isManualPause: false,
        nowPerfMs: 1120,
        suppressPauseUntilPerfMs: 1500,
        activeAudioSessionId: 4,
        playbackSessionId: 4,
      })
    ).toBe(true);

    expect(
      shouldIgnoreMediaPauseEvent({
        isTrackLoading: false,
        isManualPause: true,
        nowPerfMs: 1120,
        suppressPauseUntilPerfMs: 1500,
        activeAudioSessionId: 4,
        playbackSessionId: 4,
      })
    ).toBe(false);

    expect(
      shouldIgnoreMediaPauseEvent({
        isTrackLoading: false,
        isManualPause: false,
        nowPerfMs: 1650,
        suppressPauseUntilPerfMs: 1500,
        activeAudioSessionId: 4,
        playbackSessionId: 4,
      })
    ).toBe(false);
  });

  it('ignores pause events from stale audio sessions', () => {
    expect(
      shouldIgnoreMediaPauseEvent({
        isTrackLoading: false,
        isManualPause: true,
        nowPerfMs: 5000,
        suppressPauseUntilPerfMs: 0,
        activeAudioSessionId: 3,
        playbackSessionId: 4,
      })
    ).toBe(true);
  });

  it('resolves togglePlayPause intent without colliding with active track loading', () => {
    expect(
      resolveTogglePlayPauseIntent({
        isPlaying: true,
        isTrackLoading: true,
        audioPaused: true,
        audioEnded: false,
        audioReadyState: 0,
      })
    ).toBe('cancel_loading');

    expect(
      resolveTogglePlayPauseIntent({
        isPlaying: true,
        isTrackLoading: false,
        audioPaused: false,
        audioEnded: false,
        audioReadyState: 3,
      })
    ).toBe('pause');

    expect(
      resolveTogglePlayPauseIntent({
        isPlaying: false,
        isTrackLoading: false,
        audioPaused: true,
        audioEnded: false,
        audioReadyState: 4,
      })
    ).toBe('play');
  });

  it('ignores rapid duplicate taps on the exact same loading track inside the debounce window', () => {
    expect(
      shouldSkipDuplicateTrackTap({
        nextTrackId: 'track-1',
        currentTrackId: 'track-1',
        isTrackLoading: true,
        nowPerfMs: 1200,
        lastActivationPerfMs: 1000,
      })
    ).toBe(true);

    expect(
      shouldSkipDuplicateTrackTap({
        nextTrackId: 'track-2',
        currentTrackId: 'track-1',
        isTrackLoading: true,
        nowPerfMs: 1200,
        lastActivationPerfMs: 1000,
      })
    ).toBe(false);
  });
});
