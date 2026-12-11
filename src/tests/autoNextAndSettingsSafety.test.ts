import { describe, it, expect, vi, afterEach } from 'vitest';
import { Track } from '../types/music';
import {
  resolveQueueAdvance,
  resolveAutoplayRecoveryTracks,
  buildEmergencyFeedFallbackCandidates,
  isNearEndProgressStalled,
} from '../services/player/autoNextResolver';
import {
  DEFAULT_CUSTOMIZATION,
  computePerformanceProfileSettings,
} from '../services/player/playerCustomization';

function makeTrack(id: string, title: string, artist = 'Test Artist', extra?: Partial<Track>): Track {
  return {
    id,
    title,
    artist,
    album: 'Test Album',
    durationSeconds: 210,
    artworkUrl: 'https://example.com/art.jpg',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: id,
        streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
        quality: 'Original Master',
        format: 'mp3',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
    ...extra,
  };
}

describe('autoNextResolver & song-end continuity', () => {
  it('advances deterministically through queue and supports Repeat All including 1-song queues', () => {
    const t1 = makeTrack('1', 'Song One');
    const t2 = makeTrack('2', 'Song Two');

    expect(resolveQueueAdvance([t1, t2], 0, 'off')).toEqual({
      kind: 'queue',
      nextIndex: 1,
      track: t2,
    });
    expect(resolveQueueAdvance([t1, t2], 1, 'off')).toBeNull();
    expect(resolveQueueAdvance([t1, t2], 1, 'all')).toEqual({
      kind: 'repeat_all',
      nextIndex: 0,
      track: t1,
    });
    expect(resolveQueueAdvance([t1], 0, 'all')).toEqual({
      kind: 'repeat_all',
      nextIndex: 0,
      track: t1,
    });
  });

  it('never drops to an empty autoplay list when strict vibe filtering eliminates all returned tracks', () => {
    const seed = makeTrack('seed', 'Hanuman Chalisa', 'Gulshan Kumar', { genre: 'Devotional' });
    const candA = makeTrack('a', 'Kesariya', 'Arijit Singh', { genre: 'Bollywood' });
    const candB = makeTrack('b', 'Chaleya', 'Arijit Singh', { genre: 'Bollywood' });

    const recovered = resolveAutoplayRecoveryTracks({
      seedTrack: seed,
      rawTracks: [seed, candA, candB],
      applyVibeFilter: () => [],
      filterUnplayedFresh: (tracks) => tracks,
    });

    expect(recovered.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('reuses non-seed candidates if every returned track is in recentPlayedKeys', () => {
    const seed = makeTrack('seed', 'Starboy', 'The Weeknd');
    const cand = makeTrack('next', 'Blinding Lights', 'The Weeknd');

    const recovered = resolveAutoplayRecoveryTracks({
      seedTrack: seed,
      rawTracks: [cand],
      applyVibeFilter: (t) => t,
      filterUnplayedFresh: () => [],
    });

    expect(recovered).toHaveLength(1);
    expect(recovered[0].id).toBe('next');
  });

  it('builds prioritized emergency fallback candidates from home feed when recommendations fail', () => {
    const seed = makeTrack('seed', 'Current Hindi Song', 'Artist', { language: 'hindi', genre: 'Bollywood' });
    const eng = makeTrack('eng-1', 'Pop Hit', 'Pop Star', { language: 'english', genre: 'Pop' });
    const hinSeen = makeTrack('hin-seen', 'Seen Hindi Hit', 'Singer', { language: 'hindi', genre: 'Bollywood' });
    const hinFresh = makeTrack('hin-fresh', 'Fresh Hindi Hit', 'Singer 2', { language: 'hindi', genre: 'Bollywood' });

    const feedData = {
      englishPop: [eng],
      trendingBollywood: [seed, hinSeen, hinFresh],
    };

    const result = buildEmergencyFeedFallbackCandidates(feedData, seed, new Set(['hin-seen']));
    expect(result.map((t) => t.id)).toEqual(['hin-fresh', 'eng-1', 'hin-seen']);
  });

  it('detects near-end progress stall only when playback is active near EOF and stalled', () => {
    expect(
      isNearEndProgressStalled({
        currentTime: 209.75,
        duration: 210,
        isPlaying: true,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 3500,
      })
    ).toBe(true);

    expect(
      isNearEndProgressStalled({
        currentTime: 180,
        duration: 210,
        isPlaying: true,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 5000,
      })
    ).toBe(false);

    expect(
      isNearEndProgressStalled({
        currentTime: 209.8,
        duration: 210,
        isPlaying: false,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 5000,
      })
    ).toBe(false);
  });
});

describe('computePerformanceProfileSettings render safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes performance profiles purely without synchronous CustomEvent side effects', () => {
    const dispatchSpy = typeof window !== 'undefined' ? vi.spyOn(window, 'dispatchEvent') : null;

    const visual = computePerformanceProfileSettings(DEFAULT_CUSTOMIZATION, 'visual_experience');
    expect(visual.performanceProfile).toBe('visual_experience');
    expect(visual.particleRainEnabled).toBe(true);
    expect(visual.reduceAnimations).toBe(false);

    const saver = computePerformanceProfileSettings(visual, 'battery_saver');
    expect(saver.performanceProfile).toBe('battery_saver');
    expect(saver.particleRainEnabled).toBe(false);
    expect(saver.reduceAnimations).toBe(true);

    if (dispatchSpy) {
      expect(dispatchSpy).not.toHaveBeenCalled();
    }
  });
});
