import { describe, it, expect } from 'vitest';
import { evaluateSmartPlaylist, matchesSmartRule } from '../services/storage/smartPlaylists';
import { Playlist, Track } from '../types/music';

const tracks: Track[] = [
  {
    id: '1',
    title: 'Rock Anthem',
    artist: 'Arijit Singh',
    genre: 'Rock',
    durationSeconds: 260,
    releaseDate: '2023-05-01',
    artworkUrl: '/a.png',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [{ provider: 'saavn', providerTrackId: '1', isFullTrack: true, isDownloadable: true, format: 'mp3' }],
  },
  {
    id: '2',
    title: 'Soft Acoustic',
    artist: 'Shreya Ghoshal',
    genre: 'Acoustic',
    durationSeconds: 170,
    releaseDate: '2018-01-12',
    artworkUrl: '/b.png',
    primarySource: 'local',
    playbackType: 'local',
    audioSpecs: { format: 'FLAC', isLossless: true },
    availableSources: [],
  },
];

describe('smartPlaylists', () => {
  const ctx = {
    favoriteIds: new Set(['2']),
    playCounts: new Map([
      ['1', 5],
      ['2', 0],
    ]),
  };

  it('matches individual numeric, text, favorite, and format rules', () => {
    expect(matchesSmartRule(tracks[1], { id: 'r1', field: 'favorite', operator: 'isTrue', value: 'true' }, ctx)).toBe(true);
    expect(matchesSmartRule(tracks[0], { id: 'r2', field: 'playCount', operator: 'gt', value: '3' }, ctx)).toBe(true);
    expect(matchesSmartRule(tracks[1], { id: 'r3', field: 'format', operator: 'equals', value: 'flac' }, ctx)).toBe(true);
    expect(matchesSmartRule(tracks[0], { id: 'r4', field: 'year', operator: 'gt', value: '2020' }, ctx)).toBe(true);
  });

  it('evaluates smart playlists supporting all and any match modes', () => {
    const playlistAll: Playlist = {
      id: 'pl-smart-1',
      title: 'Favorites in FLAC',
      createdAt: 1,
      updatedAt: 1,
      trackIds: [],
      isSmart: true,
      smartMatch: 'all',
      smartRules: [
        { id: 'r1', field: 'favorite', operator: 'isTrue', value: 'true' },
        { id: 'r2', field: 'format', operator: 'equals', value: 'flac' },
      ],
    };

    const resAll = evaluateSmartPlaylist(playlistAll, tracks, ctx);
    expect(resAll.map((t) => t.id)).toEqual(['2']);

    const playlistAny: Playlist = {
      ...playlistAll,
      smartMatch: 'any',
      smartRules: [
        { id: 'r1', field: 'favorite', operator: 'isTrue', value: 'true' },
        { id: 'r2', field: 'genre', operator: 'contains', value: 'rock' },
      ],
    };
    const resAny = evaluateSmartPlaylist(playlistAny, tracks, ctx);
    expect(resAny).toHaveLength(2);
  });
});
