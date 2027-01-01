import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeCommonMusicTypos,
  matchesCanonicalAlbumAnchor,
} from '../services/ai/junkMusicFilter';
import { artistsShareVerifiedPerson } from '../services/ai/songDetectorGuardrails';
import {
  resolveCanonicalClassicTitleKey,
  matchesCanonicalOriginalArtist,
  CANONICAL_ORIGINAL_SEARCH_HINTS,
} from '../services/ai/classicCatalogRegistry';
import {
  getArtistAvatarUrl,
  generateArtistAvatarUrl,
  generateDistinctiveArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
  getTrackArtwork,
} from '../utils/artworkHelper';
import { buildTrackArtworkCandidates } from '../hooks/useResilientArtwork';

describe('Playback stability, artist guardrails, and fake banner elimination', () => {
  it('normalizes common artist typos such as "iran Khan" -> "imran khan"', () => {
    const normalized = normalizeCommonMusicTypos('Bewafa by iran Khan');
    expect(normalized.toLowerCase()).toContain('imran khan');
    expect(normalizeCommonMusicTypos('iran khan amplifier').toLowerCase()).toContain('imran khan');
  });

  it('resolves canonical aliases and original artists for jhol, aankhon mein teri, kalyani, namo namo, and jaan nisaar', () => {
    expect(resolveCanonicalClassicTitleKey('Aankhon Mein Teri')).toBe('ajab si');
    expect(matchesCanonicalOriginalArtist('Jhol', 'Maanu, Annural Khalid')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Jhol', 'Jaikant bhardwaj')).toBe(false);
    expect(matchesCanonicalOriginalArtist('Ajab Si', 'KK, Vishal-Shekhar', 'Om Shanti Om')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Aankhon Mein Teri', 'Yogesh Rawat')).toBe(false);
    expect(matchesCanonicalOriginalArtist('KALYANI (Remix)', 'ARJN, KDS, FIFTY4, Shreya Ghoshal')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Namo Namo', 'Amit Trivedi', 'Kedarnath')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Jaan Nisaar', 'Arijit Singh', 'Kedarnath')).toBe(true);
    expect(CANONICAL_ORIGINAL_SEARCH_HINTS['aankhon mein teri']).toBe('ajab si om shanti om kk');
    expect(matchesCanonicalAlbumAnchor('Namo Namo', 'Amit Trivedi', 'Kedarnath')).toBe(true);
    expect(matchesCanonicalAlbumAnchor('Pal Pal Dil Ke Paas', 'Arijit Singh', 'Pal Pal Dil Ke Paas')).toBe(true);
    expect(matchesCanonicalAlbumAnchor('Pal Pal Dil Ke Paas', 'Arijit Singh', 'Mohabbat Unlimited')).toBe(false);
  });

  it('rejects newly observed fake compilation, festival-special, and mood-anthology banners', () => {
    for (const albumName of [
      'Hit Songs Malayalam',
      'Mahashivratri Special 2026',
      'Chaand, Coffee Aur Tum',
      'Morning Bliss',
      'Mohabbat Unlimited',
      'Melody Moods',
    ]) {
      expect(isPlaylistOrCompilationAlbum(albumName, 'Artist', 'Song'), albumName).toBe(true);
    }

    expect(isPlaylistOrCompilationAlbum('HIT: The Second Case', 'M.M. Keeravaani', 'Song')).toBe(false);
    expect(isPlaylistOrCompilationAlbum('Kedarnath', 'Amit Trivedi', 'Namo Namo')).toBe(false);

    expect(isCompilationArtworkUrl('https://c.saavncdn.com/123/Hit-Songs-Malayalam-Hindi-2025-500x500.jpg')).toBe(true);
    expect(isCompilationArtworkUrl('https://c.saavncdn.com/123/Mahashivratri-Special-2026-500x500.jpg')).toBe(true);
    expect(isCompilationArtworkUrl('https://c.saavncdn.com/123/Morning-Bliss-Hindi-2025-500x500.jpg')).toBe(true);
    expect(isCompilationArtworkUrl('https://c.saavncdn.com/123/Mohabbat-Unlimited-Hindi-2025-500x500.jpg')).toBe(true);
    expect(isCompilationArtworkUrl('https://c.saavncdn.com/123/Melody-Moods-Hindi-2026-500x500.jpg')).toBe(true);

    const poisonedTrack = {
      id: 't-poison',
      title: 'Namo Namo',
      artist: 'Amit Trivedi',
      album: 'Mahashivratri Special 2026',
      artworkUrl: 'https://c.saavncdn.com/111/Generic-Cover-2026-500x500.jpg',
      highResArtworkUrl: 'https://c.saavncdn.com/111/Generic-Cover-2026-500x500.jpg',
      durationSeconds: 300,
      primarySource: 'saavn' as const,
      availableSources: [],
      playbackType: 'full' as const,
    };
    expect(getTrackArtwork(poisonedTrack)).toBe('');
    expect(buildTrackArtworkCandidates(poisonedTrack)).toEqual([]);

    const realTrack = {
      id: 't-real',
      title: 'Namo Namo',
      artist: 'Amit Trivedi',
      album: 'Kedarnath',
      artworkUrl: 'https://c.saavncdn.com/367/Kedarnath-Hindi-2018-500x500.jpg',
      highResArtworkUrl: 'https://c.saavncdn.com/367/Kedarnath-Hindi-2018-500x500.jpg',
      durationSeconds: 322,
      primarySource: 'saavn' as const,
      availableSources: [],
      playbackType: 'full' as const,
    };
    expect(getTrackArtwork(realTrack)).toBe('https://c.saavncdn.com/367/Kedarnath-Hindi-2018-500x500.jpg');
    expect(buildTrackArtworkCandidates(realTrack)).toEqual([
      'https://c.saavncdn.com/367/Kedarnath-Hindi-2018-500x500.jpg',
    ]);
  });

  it('prevents common single-name collisions like "Imran, Kiddie Beats" from matching "Imran Khan"', () => {
    expect(artistsShareVerifiedPerson('Imran, Kiddie Beats', 'Imran Khan').matched).toBe(false);
    expect(artistsShareVerifiedPerson('Imran Khan', 'Imran, Kiddie Beats').matched).toBe(false);
    expect(artistsShareVerifiedPerson('A.R. Rahman', 'Rahman').matched).toBe(true);
    expect(artistsShareVerifiedPerson('Imran Khan', 'Imran Khan, Bohemia').matched).toBe(true);
  });

  it('uses single-flight seekable audio materialization, parallel Saavn lookup, and server artwork resolve', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    expect(serverSrc).toContain('audioMaterializeInFlight');
    expect(serverSrc).toContain("'/api/artwork/resolve'");
    expect(serverSrc).toContain('Promise.all(');
  });

  it('eliminates all fake SVG banner and artist avatar generators completely', () => {
    expect(generateDistinctiveArtworkUrl('Jhol', 'Maanu')).toBe('');
    expect(generateArtistAvatarUrl('Shreya Ghoshal')).toBe('');
    expect(getArtistAvatarUrl('Shreya Ghoshal')).toBe('');
    expect(getArtistAvatarUrl('Shreya Ghoshal', 'data:image/svg+xml;utf8,<svg></svg>')).toBe('');
    expect(getArtistAvatarUrl('Shreya Ghoshal', 'https://i.scdn.co/image/abc123')).toBe(
      'https://i.scdn.co/image/abc123'
    );

    const checkedPaths = [
      'src/services/api/openMusicAdapter.ts',
      'src/hooks/useResilientArtwork.ts',
      'src/hooks/useTrackBannerPalette.ts',
      'src/components/common/TrackArtworkImage.tsx',
      'src/components/layout/Header.tsx',
      'src/components/layout/Sidebar.tsx',
      'src/components/views/HomeView.tsx',
      'src/components/views/SearchView.tsx',
      'src/components/views/ArtistDetailView.tsx',
      'src/components/views/FavoritesView.tsx',
      'src/components/views/SettingsView.tsx',
      'src/components/views/PlaylistsView.tsx',
      'src/components/views/PlaylistDetailView.tsx',
      'src/components/views/VideosView.tsx',
      'src/components/player/TrackAudioSpecsModal.tsx',
    ];
    for (const rel of checkedPaths) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, `${rel} should not call generateDistinctiveArtworkUrl`).not.toContain(
        'generateDistinctiveArtworkUrl('
      );
      expect(src, `${rel} should not call generateArtistAvatarUrl`).not.toContain(
        'generateArtistAvatarUrl('
      );
      expect(src, `${rel} should not contain data:image/svg`).not.toContain(
        'data:image/svg'
      );
    }
  });
});
