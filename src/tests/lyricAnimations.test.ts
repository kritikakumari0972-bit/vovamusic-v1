import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LYRIC_ANIMATION_ID,
  LYRIC_ANIMATIONS,
  LYRIC_ANIMATION_CATEGORIES,
  getLyricAnimationById,
  resolveLyricAnimationId,
} from '../services/player/lyricAnimations';
import { DEFAULT_CUSTOMIZATION } from '../services/player/playerCustomization';
import { MatchingEngine } from '../services/api/matchingEngine';
import { mergeSearchSuggestions } from '../services/ai/searchIntelligence';
import {
  isCompilationArtworkUrl,
  isPlaylistOrCompilationAlbum,
} from '../utils/artworkHelper';
import type { Track } from '../types/music';

const ROOT = process.cwd();

function makeTrack(overrides: Partial<Track>): Track {
  const source = overrides.primarySource ?? 'saavn';
  return {
    id: overrides.id ?? `${source}-track-1`,
    title: overrides.title ?? 'Tum Hi Ho',
    artist: overrides.artist ?? 'Arijit Singh, Mithoon',
    album: overrides.album ?? 'Aashiqui 2',
    durationSeconds: overrides.durationSeconds ?? 262,
    artworkUrl:
      overrides.artworkUrl ??
      'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg',
    primarySource: source,
    availableSources: overrides.availableSources ?? [
      {
        provider: source,
        providerTrackId: overrides.id ?? `${source}-track-1`,
        streamUrl: 'https://aac.saavncdn.com/430/sample.mp4',
        isFullTrack: source === 'saavn',
        isDownloadable: source === 'saavn',
      },
    ],
    playbackType: overrides.playbackType ?? (source === 'saavn' ? 'full' : 'preview'),
    ...overrides,
  };
}

describe('Lyric animations registry & settings-only guarantee', () => {
  it('defines 56 unique presets with valid categories and matching CSS keyframes', () => {
    expect(LYRIC_ANIMATIONS.length).toBeGreaterThanOrEqual(50);
    expect(LYRIC_ANIMATIONS.length).toBe(56);

    const categoryIds = new Set(LYRIC_ANIMATION_CATEGORIES.map((c) => c.id));
    const ids = new Set<string>();
    const names = new Set<string>();
    const classes = new Set<string>();

    const indexCss = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');

    for (const preset of LYRIC_ANIMATIONS) {
      expect(categoryIds.has(preset.category)).toBe(true);
      expect(ids.has(preset.id)).toBe(false);
      expect(names.has(preset.name)).toBe(false);
      expect(classes.has(preset.activeClass)).toBe(false);
      ids.add(preset.id);
      names.add(preset.name);
      classes.add(preset.activeClass);

      expect(indexCss).toContain(`.${preset.activeClass}`);
      expect(indexCss).toContain(`@keyframes nm-la-${preset.id}`);
    }

    expect(resolveLyricAnimationId('unknown')).toBe(DEFAULT_LYRIC_ANIMATION_ID);
    expect(resolveLyricAnimationId(null)).toBe(DEFAULT_LYRIC_ANIMATION_ID);
    expect(getLyricAnimationById('unknown').id).toBe(DEFAULT_LYRIC_ANIMATION_ID);
    expect(DEFAULT_CUSTOMIZATION.lyricAnimation).toBe('silk-rise');
  });

  it('exposes the lyric animation picker strictly inside SettingsView (never inside LyricsModal)', () => {
    const lyricsModal = fs.readFileSync(
      path.join(ROOT, 'src/components/player/LyricsModal.tsx'),
      'utf8'
    );
    const settingsView = fs.readFileSync(
      path.join(ROOT, 'src/components/views/SettingsView.tsx'),
      'utf8'
    );

    expect(lyricsModal).toContain('lyricAnimation');
    expect(lyricsModal).not.toContain('LyricAnimationPicker');
    expect(lyricsModal).not.toContain('LYRIC_ANIMATIONS');

    expect(settingsView).toMatch(/import\s+.*LyricAnimationPicker/);
    expect(settingsView).toContain('<LyricAnimationPicker');
  });

  it('invokes all React hooks unconditionally before any early return null in LyricsModal', () => {
    const lyricsModal = fs.readFileSync(
      path.join(ROOT, 'src/components/player/LyricsModal.tsx'),
      'utf8'
    );
    const earlyReturnIdx = lyricsModal.indexOf('if ((!showLyricsModal && !isClosing) || !currentTrack) return null;');
    expect(earlyReturnIdx).toBeGreaterThan(-1);
    const afterEarlyReturn = lyricsModal.slice(earlyReturnIdx);
    expect(afterEarlyReturn).not.toMatch(/\buse(?:State|Effect|LayoutEffect|Memo|Callback|Ref|Context)\s*\(/);
  });
});

describe('Song banner consistency & compilation guards', () => {
  it('flags compilation album titles even when the query matches the compilation phrase', () => {
    expect(
      isPlaylistOrCompilationAlbum(
        'Romantic Classics Hits',
        'Arijit Singh',
        'Apna Bana Le (From "Bhediya")',
        'romantic classics hits'
      )
    ).toBe(true);
  });

  it('flags Hot-Hits, Soulful-Hits, and Dreamlight-Concerts artwork URLs as compilations', () => {
    expect(
      isCompilationArtworkUrl(
        'https://c.saavncdn.com/editorial/Hot-Hits-Bollywood-2026-20260101-500x500.jpg'
      )
    ).toBe(true);
    expect(
      isCompilationArtworkUrl(
        'https://c.saavncdn.com/editorial/Soulful-Hits-Hindi-20250501-500x500.jpg'
      )
    ).toBe(true);
    expect(
      isCompilationArtworkUrl(
        'https://c.saavncdn.com/112/Dreamlight-Concerts-Instrumental-2025-500x500.jpg'
      )
    ).toBe(true);
    expect(
      isCompilationArtworkUrl(
        'https://c.saavncdn.com/584/Canciones-De-Hace-Un-Tiempo-Pop-English-2023-20230907053954-500x500.jpg'
      )
    ).toBe(true);
  });

  it('prefers standard album artwork over unrequested Deluxe Edition and preserves same-base-album Saavn art when a co-singer credit is omitted', () => {
    const stdArt = 'https://c.saavncdn.com/257/Ae-Dil-Hai-Mushkil-Hindi-2016-500x500.jpg';
    const dlxArt = 'https://c.saavncdn.com/608/Ae-Dil-Hai-Mushkil-Deluxe-Edition-Hindi-2016-500x500.jpg';
    const dlx = makeTrack({
      id: 'saavn-dlx',
      title: 'Channa Mereya',
      artist: 'Pritam, Arijit Singh',
      album: 'Ae Dil Hai Mushkil [Deluxe Edition]',
      artworkUrl: dlxArt,
      highResArtworkUrl: dlxArt,
      playCount: 158_348_648,
    });
    const std = makeTrack({
      id: 'saavn-std',
      title: 'Channa Mereya',
      artist: 'Pritam, Arijit Singh',
      album: 'Ae Dil Hai Mushkil',
      artworkUrl: stdArt,
      highResArtworkUrl: stdArt,
      playCount: 158_327_323,
    });
    expect(MatchingEngine.shouldReplaceTrackArtwork(dlx, std, 'Channa Mereya')).toBe(true);
    expect(MatchingEngine.shouldReplaceTrackArtwork(std, dlx, 'Channa Mereya')).toBe(false);

    const saavnKesariya = makeTrack({
      id: 'saavn-kesariya',
      title: 'Kesariya',
      artist: 'Pritam',
      album: 'Brahmastra',
      artworkUrl: 'https://c.saavncdn.com/871/Brahmastra-Original-Motion-Picture-Soundtrack-Hindi-2022-500x500.jpg',
    });
    const itunesKesariya = makeTrack({
      id: 'itunes-kesariya',
      primarySource: 'itunes',
      title: 'Kesariya',
      artist: 'Pritam, Arijit Singh & Amitabh Bhattacharya',
      album: 'Brahmastra (Original Motion Picture Soundtrack)',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/aa/bb/cc/196589554871.jpg/600x600bb.jpg',
    });
    expect(MatchingEngine.shouldReplaceTrackArtwork(saavnKesariya, itunesKesariya, 'Kesariya')).toBe(false);
  });

  it('preserves clean Saavn artwork over iTunes same-album soundtrack suffix in both input orders', () => {
    const saavnArt = 'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg';
    const itunesArt =
      'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/aa/bb/cc/aabbcc/600x600bb.jpg';

    const saavn = makeTrack({
      id: 'saavn-tumhiho',
      primarySource: 'saavn',
      album: 'Aashiqui 2',
      artworkUrl: saavnArt,
      highResArtworkUrl: saavnArt,
      playCount: 95_000_000,
    });
    const itunes = makeTrack({
      id: 'itunes-tumhiho',
      primarySource: 'itunes',
      album: 'Aashiqui 2 (Original Motion Picture Soundtrack)',
      artworkUrl: itunesArt,
      highResArtworkUrl: itunesArt,
    });

    const mergedForward = MatchingEngine.deduplicateAndMerge([saavn, itunes], 'Tum Hi Ho');
    const mergedReverse = MatchingEngine.deduplicateAndMerge([itunes, saavn], 'Tum Hi Ho');

    expect(mergedForward).toHaveLength(1);
    expect(mergedReverse).toHaveLength(1);
    expect(mergedForward[0].artworkUrl).toBe(saavnArt);
    expect(mergedReverse[0].artworkUrl).toBe(saavnArt);
  });

  it('still upgrades compilation Saavn artwork when Deezer/iTunes has the authentic album cover', () => {
    const compArt =
      'https://c.saavncdn.com/editorial/Hot-Hits-Bollywood-2026-20260101-500x500.jpg';
    const deezerArt = 'https://cdn-images.dzcdn.net/images/cover/aashiqui2real/500x500.jpg';

    const saavnComp = makeTrack({
      id: 'saavn-comp',
      primarySource: 'saavn',
      album: 'Hot Hits Bollywood 2026',
      artworkUrl: compArt,
      highResArtworkUrl: compArt,
      playCount: 500_000,
    });
    const deezerReal = makeTrack({
      id: 'deezer-real',
      primarySource: 'deezer',
      album: 'Aashiqui 2',
      artworkUrl: deezerArt,
      highResArtworkUrl: deezerArt,
    });

    const merged = MatchingEngine.deduplicateAndMerge([saavnComp, deezerReal], 'Tum Hi Ho');
    expect(merged).toHaveLength(1);
    expect(merged[0].artworkUrl).toBe(deezerArt);
  });

  it('rejects reprise/cover quick picks like Pasoori (Reprise) or JalRaj unless explicitly queried', () => {
    const defaultResult = mergeSearchSuggestions({
      query: 'Pasoori',
      saavnSongs: [
        {
          id: '1',
          title: 'Pasoori (Reprise)',
          subtitle: 'JalRaj',
          image: 'https://c.saavncdn.com/111/Pasoori-Reprise-500x500.jpg',
        },
        {
          id: '2',
          title: 'Pasoori',
          subtitle: 'Ali Sethi, Shae Gill',
          image: 'https://c.saavncdn.com/663/Pasoori-Punjabi-2022-500x500.jpg',
        },
        {
          id: '3',
          title: 'Pasoori',
          subtitle: 'JalRaj',
          image: 'https://c.saavncdn.com/222/Pasoori-JalRaj-500x500.jpg',
        },
      ],
    });

    const titles = defaultResult.quickPicks.map((p) => `${p.title} - ${p.subtitle}`);
    expect(titles).toEqual(['Pasoori - Ali Sethi, Shae Gill']);

    const explicitReprise = mergeSearchSuggestions({
      query: 'Pasoori Reprise JalRaj',
      saavnSongs: [
        {
          id: '1',
          title: 'Pasoori (Reprise)',
          subtitle: 'JalRaj',
          image: 'https://c.saavncdn.com/111/Pasoori-Reprise-500x500.jpg',
        },
      ],
    });
    expect(explicitReprise.quickPicks.length).toBe(1);
  });
});
