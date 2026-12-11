import { describe, it, expect } from 'vitest';
import {
  classifyTrackVariant,
  findLibraryDuplicates,
} from '../services/intelligence/duplicateAndVariantDetector';
import { Track } from '../types/music';

function track(id: string, title: string, artist: string, durationSeconds = 210): Track {
  return {
    id,
    title,
    artist,
    durationSeconds,
    artworkUrl: '/a.png',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [],
  };
}

describe('duplicateAndVariantDetector', () => {
  it('classifies original vs remix, live, slowed/reverb, cover, acoustic, and instrumental variants', () => {
    expect(classifyTrackVariant({ title: 'Kesariya', artist: 'Pritam' })).toBe('Original');
    expect(classifyTrackVariant({ title: 'Kesariya (Slowed + Reverb)', artist: 'X' })).toBe('Slowed / Reverb');
    expect(classifyTrackVariant({ title: 'Levitate (DJ Remix)', artist: 'X' })).toBe('Remix');
    expect(classifyTrackVariant({ title: 'Yellow (Live at Wembley)', artist: 'Coldplay' })).toBe('Live');
    expect(classifyTrackVariant({ title: 'Tera Ban Jaunga - Acoustic', artist: 'X' })).toBe('Acoustic');
    expect(classifyTrackVariant({ title: 'Tum Hi Ho (Karaoke Instrumental)', artist: 'X' })).toBe('Instrumental');
  });

  it('groups duplicate songs by SHA-256 hash and normalized title+artist', () => {
    const t1 = track('a', 'Tum Hi Ho', 'Arijit Singh', 260);
    const t2 = track('b', 'Tum Hi Ho (Official Audio)', 'Arijit Singh', 261);
    const t3 = track('c', 'Local Copy 1', 'Local Artist', 180);
    const t4 = track('d', 'Local Copy Renamed', 'Different Label', 180);

    const hashes = new Map<string, string>([
      ['c', 'deadbeef1234'],
      ['d', 'deadbeef1234'],
    ]);

    const groups = findLibraryDuplicates([t1, t2, t3, t4], hashes);
    expect(groups).toHaveLength(2);
    expect(groups.some((g) => g.reason === 'Identical Audio File (SHA-256)' && g.tracks.length === 2)).toBe(true);
    expect(groups.some((g) => g.reason === 'Same Song & Artist' && g.tracks.length === 2)).toBe(true);
  });
});
