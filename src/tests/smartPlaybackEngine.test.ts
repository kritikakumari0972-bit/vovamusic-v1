import { describe, it, expect } from 'vitest';
import {
  smartShuffleQueue,
  deduplicateUpcomingQueue,
  checkCrossfadeCompatibility,
} from '../services/player/smartPlaybackEngine';
import { Track } from '../types/music';

function makeTrack(id: string, title: string, artist: string, genre = 'Pop'): Track {
  return {
    id,
    title,
    artist,
    genre,
    durationSeconds: 200,
    artworkUrl: '/cover.png',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [],
  };
}

describe('smartPlaybackEngine', () => {
  it('spaces out repeated artists in smart shuffle mode', () => {
    const tracks: Track[] = [
      makeTrack('1', 'Song A1', 'Artist A'),
      makeTrack('2', 'Song A2', 'Artist A'),
      makeTrack('3', 'Song A3', 'Artist A'),
      makeTrack('4', 'Song B1', 'Artist B'),
      makeTrack('5', 'Song C1', 'Artist C'),
      makeTrack('6', 'Song D1', 'Artist D'),
    ];
    const seed = makeTrack('0', 'Seed', 'Artist A');
    const shuffled = smartShuffleQueue(tracks, {
      mode: 'smart',
      seedTrack: seed,
      avoidRepeatArtist: true,
    });

    expect(shuffled).toHaveLength(6);
    expect(shuffled[0].artist).not.toBe('Artist A');
  });

  it('preserves all elements in truly random shuffle mode', () => {
    const tracks = [
      makeTrack('1', 'T1', 'A1'),
      makeTrack('2', 'T2', 'A2'),
      makeTrack('3', 'T3', 'A3'),
      makeTrack('4', 'T4', 'A4'),
    ];
    const shuffled = smartShuffleQueue(tracks, { mode: 'random' });
    expect(shuffled.map((t) => t.id).sort()).toEqual(['1', '2', '3', '4']);
  });

  it('removes duplicate tracks after currentIndex while preserving played/current songs', () => {
    const queue: Track[] = [
      makeTrack('t1', 'Sunflower', 'Post Malone'),
      makeTrack('t2', 'Believer', 'Imagine Dragons'),
      makeTrack('t1-dup', 'Sunflower (Official Audio)', 'Post Malone'),
      makeTrack('t3', 'Starboy', 'The Weeknd'),
      makeTrack('t2', 'Believer', 'Imagine Dragons'),
    ];

    const { cleanedQueue, removedCount } = deduplicateUpcomingQueue(queue, 0);
    expect(removedCount).toBe(2);
    expect(cleanedQueue.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
  });

  it('disables crossfade safely during video playback or preview-only clips', () => {
    expect(
      checkCrossfadeCompatibility({
        inVideoMode: true,
        isCurrentPreviewOnly: false,
        gaplessPlayback: true,
        crossfadeSeconds: 4,
      }).allowed
    ).toBe(false);

    expect(
      checkCrossfadeCompatibility({
        inVideoMode: false,
        isCurrentPreviewOnly: true,
        gaplessPlayback: true,
        crossfadeSeconds: 4,
      }).allowed
    ).toBe(false);

    const ok = checkCrossfadeCompatibility({
      inVideoMode: false,
      isCurrentPreviewOnly: false,
      gaplessPlayback: true,
      crossfadeSeconds: 5,
    });
    expect(ok.allowed).toBe(true);
    expect(ok.effectiveDurationMs).toBe(5000);
  });
});
