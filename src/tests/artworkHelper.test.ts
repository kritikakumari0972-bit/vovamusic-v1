import { describe, it, expect } from 'vitest';
import {
  getTrackArtwork,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
  generateDistinctiveArtworkUrl,
} from '../utils/artworkHelper';

describe('artworkHelper', () => {
  it('preserves authentic HTTPS artwork and avoids wiping covers to SVG discs', () => {
    const url = 'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg';
    const art = getTrackArtwork({
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Aashiqui 2',
      artworkUrl: url,
      highResArtworkUrl: url,
    });
    expect(art).toBe(url);
    expect(art.startsWith('data:image/svg')).toBe(false);
  });

  it('eliminates fake SVG generation and strips legacy SVG data URIs while falling back to HTTPS or YouTube thumbnail', () => {
    expect(generateDistinctiveArtworkUrl('Kesariya', 'Arijit Singh')).toBe('');
    const legacySvg = 'data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E';
    const realUrl = 'https://c.saavncdn.com/191/Brahmastra-Hindi-2022-500x500.jpg';

    expect(normalizeArtworkUrl(legacySvg)).toBe('');

    const art = getTrackArtwork({
      title: 'Kesariya',
      artist: 'Arijit Singh',
      customArtworkUrl: legacySvg,
      artworkUrl: realUrl,
    });
    expect(art).toBe(realUrl);

    const ytFallback = getTrackArtwork({
      title: 'Kesariya',
      artist: 'Arijit Singh',
      artworkUrl: legacySvg,
      youtubeVideoId: 'BddP6PYo2gs',
    });
    expect(ytFallback).toBe('https://i.ytimg.com/vi/BddP6PYo2gs/hqdefault.jpg');

    expect(
      getTrackArtwork({
        title: 'Kesariya',
        artist: 'Arijit Singh',
        artworkUrl: legacySvg,
      })
    ).toBe('');
  });

  it('preserves user-uploaded raster custom covers', () => {
    const raster = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(normalizeArtworkUrl(raster)).toBe(raster);
    expect(
      getTrackArtwork({
        title: 'Custom Song',
        artist: 'Me',
        customArtworkUrl: raster,
        artworkUrl: 'https://example.com/old.jpg',
      })
    ).toBe(raster);
  });

  it('detects newly caught compilation, bootleg, remastered, and dubbed covers', () => {
    const compAlbums = [
      'Fiesta de la Nieve',
      'Mehfil - E - Sangeet',
      'Heartbeat Diaries',
      'Yaadon Ka Safar',
      'Endless Love Tracks',
      'Konjam Paatu Konjam Kadhal',
      'Gujju Dance',
      'Soulful Voice - Arijit Singh',
      'Blackmail (Original Motion Picture Soundtrack / 2026 Remastered)',
      'Bhajan Sangrah',
      'Bhajan Amrit',
      'Janmotsav Bhajans',
      'Deezer Sessions',
    ];

    for (const album of compAlbums) {
      expect(isPlaylistOrCompilationAlbum(album, 'Artist', 'Track')).toBe(true);
    }

    expect(
      isPlaylistOrCompilationAlbum(
        'Konjam Paatu',
        'A. R. Rahman',
        'Innum Konjam Neram (From \'\'Maryan")'
      )
    ).toBe(true);

    expect(
      isCompilationArtworkUrl('https://c.saavncdn.com/123/Aashiqui-2-Bhojpuri-2013-500x500.jpg')
    ).toBe(true);
    expect(
      isCompilationArtworkUrl('https://c.saavncdn.com/123/Yaadon-Ka-Safar-Hindi-2026-500x500.jpg')
    ).toBe(true);

    expect(isPlaylistOrCompilationAlbum('Aashiqui 2', 'Arijit Singh', 'Tum Hi Ho')).toBe(false);
    expect(isPlaylistOrCompilationAlbum('Play', 'Ed Sheeran', 'Sapphire')).toBe(false);
    expect(isPlaylistOrCompilationAlbum('Half Girlfriend', 'Arijit Singh', 'Phir Bhi Tumko Chaahunga')).toBe(false);
    expect(isPlaylistOrCompilationAlbum('Maryan', 'A. R. Rahman', 'Innum Konjam Neram (From \'\'Maryan")')).toBe(false);
  });
});
