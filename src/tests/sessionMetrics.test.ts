import { describe, it, expect } from 'vitest';
import {
  formatSessionDuration,
  formatRelativeSessionTime,
  resolveActiveSessionDisplay,
  buildRecentSessionCards,
} from '../services/player/sessionMetrics';
import { Track } from '../types/music';

function makeTrack(id: string, title = `Track ${id}`, durationSeconds = 210): Track {
  return {
    id,
    title,
    artist: 'Artist',
    artworkUrl: 'https://example.com/art.jpg',
    durationSeconds,
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [
      { provider: 'saavn', providerTrackId: id, isFullTrack: true, isDownloadable: false },
    ],
  };
}

describe('sessionMetrics', () => {
  it('formats durations cleanly with zero-padded seconds and optional hours', () => {
    expect(formatSessionDuration(0)).toBe('0:00');
    expect(formatSessionDuration(65)).toBe('1:05');
    expect(formatSessionDuration(3672)).toBe('1:01:12');
  });

  it('formats relative session timestamps accurately', () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeSessionTime(now - 10_000, now)).toBe('Just now');
    expect(formatRelativeSessionTime(now - 5 * 60_000, now)).toBe('5m ago');
    expect(formatRelativeSessionTime(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(formatRelativeSessionTime(now - 24 * 3_600_000, now)).toBe('Yesterday');
    expect(formatRelativeSessionTime(now - 4 * 86_400_000, now)).toBe('4d ago');
  });

  it('prefers live currentTrack over saved playback session and clamps progress', () => {
    const liveTrack = makeTrack('live-1', 'Live Song', 200);
    const savedTrack = makeTrack('saved-1', 'Saved Song', 180);

    const active = resolveActiveSessionDisplay({
      currentTrack: liveTrack,
      liveTimeSeconds: 50,
      liveDurationSeconds: 200,
      savedSession: {
        track: savedTrack,
        positionSeconds: 90,
        queue: [savedTrack],
        queueIndex: 0,
        isShuffled: false,
        shuffleMode: 'smart',
        repeatMode: 'off',
        playbackSpeed: 1,
        savedAt: 1000,
      },
    });

    expect(active).not.toBeNull();
    expect(active?.track.id).toBe('live-1');
    expect(active?.isLive).toBe(true);
    expect(active?.positionSeconds).toBe(50);
    expect(active?.progressPercent).toBe(25);
  });

  it('falls back to saved playback session when no track is loaded in player state', () => {
    const savedTrack = makeTrack('saved-2', 'Paused Session', 240);
    const active = resolveActiveSessionDisplay({
      currentTrack: null,
      liveTimeSeconds: 0,
      liveDurationSeconds: 0,
      savedSession: {
        track: savedTrack,
        positionSeconds: 120,
        queue: [savedTrack],
        queueIndex: 0,
        isShuffled: false,
        shuffleMode: 'smart',
        repeatMode: 'off',
        playbackSpeed: 1,
        savedAt: 123456,
      },
    });

    expect(active).not.toBeNull();
    expect(active?.track.id).toBe('saved-2');
    expect(active?.isLive).toBe(false);
    expect(active?.progressPercent).toBe(50);
    expect(active?.savedAt).toBe(123456);
  });

  it('deduplicates recent history sessions and excludes active track', () => {
    const t1 = makeTrack('t1');
    const t2 = makeTrack('t2');
    const t3 = makeTrack('t3');

    const cards = buildRecentSessionCards(
      [
        { id: 'h1', track: t1, timestamp: 100 },
        { id: 'h2', track: t2, timestamp: 300 },
        { id: 'h3', track: t2, timestamp: 200 },
        { id: 'h4', track: t3, timestamp: 250 },
      ],
      't1',
      6
    );

    expect(cards.map((c) => c.track.id)).toEqual(['t2', 't3']);
    expect(cards[0].timestamp).toBe(300);
  });
});
