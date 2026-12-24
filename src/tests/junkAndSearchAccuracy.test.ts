import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseQueryEditAllowances,
  isUnrequestedJunkOrSlopTrack,
  isKnownCoverOrKnockoffArtist,
} from '../services/ai/junkMusicFilter';
import { MatchingEngine } from '../services/api/matchingEngine';
import { RankingEngine } from '../services/api/rankingEngine';
import { SearchOrchestrator } from '../services/api/searchOrchestrator';
import { Track } from '../types/music';

describe('Enhanced Junk Music Cleaner & Detector', () => {
  it('recognizes plural edit tokens without self-blocking ("phonks", "remixes", "covers", "acoustics")', () => {
    expect(parseQueryEditAllowances('phonks').allowPhonk).toBe(true);
    expect(parseQueryEditAllowances('brazilian phonk').allowPhonk).toBe(true);
    expect(parseQueryEditAllowances('gym phonk').allowPhonk).toBe(true);
    expect(parseQueryEditAllowances('montagems').allowPhonk).toBe(true);
    expect(parseQueryEditAllowances('bollywood remixes').allowRemix).toBe(true);
    expect(parseQueryEditAllowances('acoustic covers').allowCover).toBe(true);
    expect(parseQueryEditAllowances('acoustic covers').allowAcoustic).toBe(true);
    expect(parseQueryEditAllowances('lullabies').allowLullaby).toBe(true);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'MURDER IN MY MIND (Phonk)',
        artist: 'Kordhell',
        album: 'MURDER IN MY MIND',
        query: 'phonks',
      })
    ).toBe(false);
  });

  it('rejects CapCut/Reels/Shorts edits, AI slop, Jukeboxes, Top 50 spam, and DJ Tapori/Car Bass knockoffs', () => {
    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'Kesariya (CapCut Velocity Edit)',
        artist: 'Trending Reels',
        query: 'Kesariya',
      })
    ).toBe(true);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'Tum Hi Ho - YT Shorts Viral Audio',
        artist: 'Status Zone',
        query: 'Tum Hi Ho',
      })
    ).toBe(true);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'Arijit Singh Non-Stop Audio Jukebox | Top 50 Songs',
        artist: 'Music Hub',
        query: 'Arijit Singh',
      })
    ).toBe(true);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'Kala Chashma Car Bass Mix',
        artist: 'DJ Tapori',
        query: 'Kala Chashma',
      })
    ).toBe(true);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'Midnight Rain (AI Generated)',
        artist: 'Suno AI',
        query: 'Midnight Rain',
      })
    ).toBe(true);

    expect(isKnownCoverOrKnockoffArtist('Udio AI', 'Blinding Lights')).toBe(true);
    expect(isKnownCoverOrKnockoffArtist('Bass Club Official', 'Party')).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Top 20 Bollywood Songs Full Jukebox', 'Various Artists', 'Best Hits', 'Bollywood')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Close Eyes (Phonk)', 'DVRST', 'Close Eyes', 'phonks')
    ).toBe(false);
  });
});

describe('Topic/Genre Search Detector & UI Structural Guarantees', () => {
  it('detects phonk, brazilian phonk, gym phonk, party, and dj topics reliably', () => {
    for (const q of ['phonk', 'phonks', 'drift phonk', 'brazilian phonk', 'gym phonk', 'montagem']) {
      const intent = SearchOrchestrator.parseIntent(q);
      expect(intent.isCategorySearch).toBe(true);
      expect(intent.genre).toBe('Phonk');
    }

    for (const q of ['party', 'party songs', 'dance club hits', 'dj songs', 'bhangra hits']) {
      const intent = SearchOrchestrator.parseIntent(q);
      expect(intent.isCategorySearch).toBe(true);
      expect(intent.isParty).toBe(true);
    }

    // Specific songs should stay track queries
    const songIntent = SearchOrchestrator.parseIntent('Kesariya');
    expect(Boolean(songIntent.isCategorySearch)).toBe(false);
  });

  it('renders detected Artist hero BEFORE Top result spotlight in SearchView.tsx', () => {
    const searchViewPath = path.resolve(process.cwd(), 'src/components/views/SearchView.tsx');
    const src = fs.readFileSync(searchViewPath, 'utf8');
    const artistHeroIdx = src.indexOf('Detected Artist Spotlight ON TOP');
    const topResultIdx = src.indexOf('Top Result Spotlight');
    expect(artistHeroIdx).toBeGreaterThan(-1);
    expect(topResultIdx).toBeGreaterThan(artistHeroIdx);
  });

  it('wires 12-hour personalized cache, Picked For You shelf, and Party Hits shelf in HomeView.tsx', () => {
    const homeViewPath = path.resolve(process.cwd(), 'src/components/views/HomeView.tsx');
    const src = fs.readFileSync(homeViewPath, 'utf8');
    expect(src).toContain('novamusic_home_feed_cache_v3');
    expect(src).toContain('getClient12HourCycleKey');
    expect(src).toContain('sectionId="cat-recommended"');
    expect(src).toContain('sectionId="cat-party"');
    expect(src).toContain('title="Party Hits"');
  });
});

describe('Collaborative Artist Version Matching & Ambient Backdrop Privacy', () => {
  it('preserves artist-matched studio "(Remix)" releases and ranks them #1 for collaborative queries', () => {
    const q = 'Kalyani with shreya gosal hindi version';

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'KALYANI (Remix)',
        artist: 'ARJN, KDS, FIFTY4, Shreya Ghoshal',
        album: 'KALYANI (Remix)',
        query: q,
      })
    ).toBe(false);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'KALYANI (Remix)',
        artist: 'ARJN, KDS, FIFTY4, Shreya Ghoshal',
        album: 'KALYANI (Remix)',
        query: 'Kalyani Shreya Ghoshal',
      })
    ).toBe(false);

    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'Kesariya (DJ Remix)',
        artist: 'DJ Shadow',
        album: 'Bollywood Club Mix',
        query: 'Kesariya',
      })
    ).toBe(true);

    const soloTrack: Track = {
      id: 'saavn_kalyani_solo',
      title: 'KALYANI',
      artist: 'ARJN, ronn',
      album: 'KALYANI',
      durationSeconds: 185,
      artworkUrl: 'https://example.com/solo.jpg',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [
        { provider: 'saavn', providerTrackId: 'saavn_kalyani_solo', isFullTrack: true, isDownloadable: true },
      ],
      playCount: 12000000,
    };
    const shreyaRemix: Track = {
      id: 'saavn_kalyani_shreya',
      title: 'KALYANI (Remix)',
      artist: 'ARJN, KDS, FIFTY4, Shreya Ghoshal',
      album: 'KALYANI (Remix)',
      durationSeconds: 215,
      artworkUrl: 'https://example.com/shreya.jpg',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [
        { provider: 'saavn', providerTrackId: 'saavn_kalyani_shreya', isFullTrack: true, isDownloadable: true },
      ],
      playCount: 8500000,
    };

    const ranked = RankingEngine.rank(
      [soloTrack, shreyaRemix],
      SearchOrchestrator.parseIntent(q),
      q
    );
    expect(ranked[0]?.id).toBe('saavn_kalyani_shreya');
  });

  it('uses AmbientBlurredBackdrop without exposing raw cover <img> elements in full player or lyrics', () => {
    const ambientPath = path.resolve(process.cwd(), 'src/components/player/AmbientBlurredBackdrop.tsx');
    const fullPlayerPath = path.resolve(process.cwd(), 'src/components/player/FullPlayerModal.tsx');
    const lyricsPath = path.resolve(process.cwd(), 'src/components/player/LyricsModal.tsx');

    const ambientSrc = fs.readFileSync(ambientPath, 'utf8');
    const ambientCodeOnly = ambientSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const fullPlayerSrc = fs.readFileSync(fullPlayerPath, 'utf8');
    const lyricsSrc = fs.readFileSync(lyricsPath, 'utf8');

    expect(ambientCodeOnly).not.toMatch(/<img\b/i);
    expect(ambientSrc).toContain('<canvas');
    expect(fullPlayerSrc).toContain('<AmbientBlurredBackdrop');
    expect(lyricsSrc).toContain('<AmbientBlurredBackdrop');
  });

  it('keeps KALYANI (Remix) with Shreya Ghoshal visible on bare query "kalyani" while blocking DJ/Club remixes and TikTok Classics remakes', () => {
    // Bare query "kalyani": Shreya Ghoshal featured studio remix on self-titled remix album MUST survive
    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'KALYANI (Remix)',
        artist: 'ARJN, KDS, FIFTY4, Shreya Ghoshal',
        album: 'KALYANI (Remix)',
        query: 'kalyani',
      })
    ).toBe(false);

    // High-authority studio remix ranks right alongside original KALYANI
    const soloTrack: Track = {
      id: 'saavn_kalyani_solo',
      title: 'KALYANI',
      artist: 'ARJN, KDS, FIFTY4, ronn',
      album: 'KALYANI',
      durationSeconds: 185,
      artworkUrl: 'https://example.com/solo.jpg',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [
        { provider: 'saavn', providerTrackId: 'saavn_kalyani_solo', isFullTrack: true, isDownloadable: true },
      ],
      playCount: 12000000,
    };
    const shreyaRemix: Track = {
      id: 'saavn_kalyani_shreya',
      title: 'KALYANI (Remix)',
      artist: 'ARJN, KDS, FIFTY4, Shreya Ghoshal',
      album: 'KALYANI (Remix)',
      durationSeconds: 215,
      artworkUrl: 'https://example.com/shreya.jpg',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [
        { provider: 'saavn', providerTrackId: 'saavn_kalyani_shreya', isFullTrack: true, isDownloadable: true },
      ],
      playCount: 8508630,
    };
    const djSpam: Track = {
      id: 'saavn_dj_spam',
      title: 'Kesariya (DJ Remix)',
      artist: 'DJ Shadow',
      album: 'Bollywood Club Mix',
      durationSeconds: 200,
      artworkUrl: 'https://example.com/dj.jpg',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [
        { provider: 'saavn', providerTrackId: 'saavn_dj_spam', isFullTrack: true, isDownloadable: true },
      ],
      playCount: 900000,
    };

    const kalyaniRanked = RankingEngine.rank(
      [soloTrack, shreyaRemix],
      SearchOrchestrator.parseIntent('kalyani'),
      'kalyani'
    );
    expect(kalyaniRanked.map((t) => t.id)).toEqual(['saavn_kalyani_solo', 'saavn_kalyani_shreya']);

    // Generic DJ remix spam stays blocked
    expect(
      isUnrequestedJunkOrSlopTrack({
        title: djSpam.title,
        artist: djSpam.artist,
        album: djSpam.album,
        query: 'kesariya',
      })
    ).toBe(true);

    // Orchestral / TikTok Classics remakes like "No Roots (TikTok Classics Version)" MUST be rejected
    expect(
      isUnrequestedJunkOrSlopTrack({
        title: 'No Roots (TikTok Classics Version)',
        artist: 'Alice Merton, Deutsches Filmorchester Babelsberg',
        album: 'TikTok Classics - memes & viral hits',
        query: 'No Roots',
      })
    ).toBe(true);

    expect(
      MatchingEngine.isJunkTrack(
        'No Roots (TikTok Classics Version)',
        'Alice Merton, Deutsches Filmorchester Babelsberg',
        'TikTok Classics - memes & viral hits',
        'No Roots'
      )
    ).toBe(true);
  });
});


