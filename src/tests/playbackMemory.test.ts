import { describe, it, expect, beforeEach } from 'vitest';
import {
  savePlaybackSession,
  loadPlaybackSession,
  clearPlaybackSession,
  sanitizeRestorableSourceUrl,
  resolveResumeSeekTarget,
  shouldPreservePendingResumeSeek,
} from '../services/player/playbackMemory';
import { Track } from '../types/music';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => map.set(k, v),
    removeItem: (k: string) => map.delete(k),
  };
}

describe('playbackMemory', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    (globalThis as any).window = { localStorage: storage };
  });

  it('persists and restores playback session safely with clamped position and speed', () => {
    const track: Track = {
      id: 't-100',
      title: 'Midnight Song',
      artist: 'Nova Artist',
      durationSeconds: 240,
      artworkUrl: '/a.png',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [],
    };

    savePlaybackSession({
      track,
      positionSeconds: 84.34,
      queue: [track],
      queueIndex: 0,
      isShuffled: true,
      shuffleMode: 'smart',
      repeatMode: 'all',
      playbackSpeed: 1.25,
      playerLayout: 'glass',
      savedAt: Date.now(),
    });

    const loaded = loadPlaybackSession();
    expect(loaded).not.toBeNull();
    expect(loaded!.track.id).toBe('t-100');
    expect(loaded!.positionSeconds).toBe(84.3);
    expect(loaded!.shuffleMode).toBe('smart');
    expect(loaded!.repeatMode).toBe('all');
    expect(loaded!.playbackSpeed).toBe(1.25);
    expect(loaded!.playerLayout).toBe('glass');

    clearPlaybackSession();
    expect(loadPlaybackSession()).toBeNull();
  });

  it('filters expired blob URLs and 30s preview URLs when restoring track streams', () => {
    expect(sanitizeRestorableSourceUrl('blob:http://localhost:3000/dead-uuid')).toBe('');
    expect(sanitizeRestorableSourceUrl('https://cdns-preview-e.dzcdn.net/stream/c-123.mp3')).toBe('');
    expect(sanitizeRestorableSourceUrl('https://audio-ssl.itunes.apple.com/itunes-assets/test.m4a')).toBe('');
    expect(sanitizeRestorableSourceUrl('/api/stream/audio?title=Kesariya&artist=Arijit')).toBe(
      '/api/stream/audio?title=Kesariya&artist=Arijit'
    );
    expect(sanitizeRestorableSourceUrl('https://aac.saavncdn.com/123/master_320.mp4')).toBe(
      'https://aac.saavncdn.com/123/master_320.mp4'
    );
  });

  it('clamps resume seek target inside known track duration and preserves pending resume seek against early 0:00 resets', () => {
    expect(resolveResumeSeekTarget(0.1, 240)).toBe(0);
    expect(resolveResumeSeekTarget(62.5, 240)).toBe(62.5);
    expect(resolveResumeSeekTarget(239.9, 240)).toBe(239.25);

    expect(
      shouldPreservePendingResumeSeek({
        pendingTargetSeconds: 62.5,
        currentAudioTimeSeconds: 0,
      })
    ).toBe(true);
    expect(
      shouldPreservePendingResumeSeek({
        pendingTargetSeconds: 62.5,
        currentAudioTimeSeconds: 62.1,
      })
    ).toBe(false);
    expect(
      shouldPreservePendingResumeSeek({
        pendingTargetSeconds: null,
        currentAudioTimeSeconds: 0,
      })
    ).toBe(false);
  });
});

