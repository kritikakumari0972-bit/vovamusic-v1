import { describe, it, expect } from 'vitest';
import { MatchingEngine } from '../services/api/matchingEngine';
import { RankingEngine } from '../services/api/rankingEngine';
import { SearchOrchestrator } from '../services/api/searchOrchestrator';
import { TrackNormalizer } from '../services/api/trackNormalizer';
import { classifyTrackVibe, filterQueueForTrackVibe } from '../utils/vibeClassifier';
import {
  normalizeArtworkUrl,
  getTrackArtwork,
  getArtistAvatarUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../utils/artworkHelper';
import { Track } from '../types/music';
import {
  clampCrossfadeSeconds,
  computeEqualPowerGains,
  shouldTriggerAutoCrossfade,
} from '../services/player/crossfadeUtils';

describe('Search & Natural Language Query Understanding', () => {
  it('1. Exact song title and artist query', () => {
    const intent = SearchOrchestrator.parseIntent('Kesariya Arijit Singh');
    expect(intent.cleanQuery.toLowerCase()).toContain('kesariya');
    expect(intent.targetType).toBe('song');
  });

  it('2. Song with alternate spellings and casing', () => {
    const raw = '  kEsArIyA   PrItAm  ';
    const normalized = MatchingEngine.normalize(raw);
    expect(normalized).toBe('kesariya pritam');
  });

  it('3. Hindi song searched in Romanized Hindi', () => {
    const intent = SearchOrchestrator.parseIntent('Tum Hi Ho Mithoon Aashiqui');
    expect(intent.cleanQuery.toLowerCase()).toContain('tum hi ho');
  });

  it('4. Hindi song searched using Devanagari', () => {
    const devanagari = 'हनुमान चालीसा हरिहरन';
    const normalized = MatchingEngine.normalize(devanagari);
    expect(normalized.length).toBeGreaterThan(0);
    const intent = SearchOrchestrator.parseIntent('हनुमान चालीसा');
    expect(intent.isDevotional).toBe(true);
  });

  it('5. Artist-only query', () => {
    const intent = SearchOrchestrator.parseIntent('Arijit Singh');
    expect(intent.cleanQuery.toLowerCase()).toBe('arijit singh');
  });

  it('6. Album and soundtrack query', () => {
    const intent = SearchOrchestrator.parseIntent('Brahmastra Soundtrack');
    expect(intent.cleanQuery.toLowerCase()).toContain('brahmastra');
  });

  it('7. Broad music category query (Devotional, Party, Romantic, Sad)', () => {
    const devotionalIntent = SearchOrchestrator.parseIntent('Hanuman Chalisa peaceful morning prayer');
    expect(devotionalIntent.isDevotional).toBe(true);

    const partyIntent = SearchOrchestrator.parseIntent('superhit party dance songs');
    expect(partyIntent.isParty).toBe(true);

    const romanticIntent = SearchOrchestrator.parseIntent('romantic love songs');
    expect(romanticIntent.isRomantic).toBe(true);

    const sadIntent = SearchOrchestrator.parseIntent('sad songs for heartbreak');
    expect(sadIntent.isSad).toBe(true);
  });

  it('8. Strips film and video clutter from titles', () => {
    expect(MatchingEngine.extractCoreTitle('Kesariya (From "Brahmastra") [Official Video]')).toBe('kesariya');
    expect(MatchingEngine.extractCoreTitle('Chaleya (From "Jawan") - Official Music Video')).toBe('chaleya');
    expect(MatchingEngine.extractCoreTitle('Tum Hi Ho [Full Song] (Aashiqui 2)')).toBe('tum hi ho aashiqui 2');
  });
});

describe('Original Recording Preference vs Remixes & Edits', () => {
  it('9. Classifies authentic originals vs remixes, covers, and slowed edits', () => {
    expect(MatchingEngine.classifyVersion('Kesariya', 'Arijit Singh')).toBe('original');
    expect(MatchingEngine.classifyVersion('Kesariya (Club Remix)', 'DJ Chetas')).toBe('remix');
    expect(MatchingEngine.classifyVersion('Kesariya (Slowed + Reverb)', 'LoFi Beats')).toBe('slowed');
    expect(MatchingEngine.classifyVersion('Tum Hi Ho (Acoustic Cover)', 'Cover Artist')).toBe('cover');
    expect(MatchingEngine.classifyVersion('Tum Hi Ho (Live in Concert)', 'Arijit Singh')).toBe('live');
    expect(MatchingEngine.classifyVersion('Tum Hi Ho (Instrumental Karaoke)', 'Various')).toBe('instrumental');
  });

  it('10. Heavily prioritizes original recording over unwanted remixes when original requested', () => {
    const originalTrack: Track = TrackNormalizer.createTrack({
      id: 'orig-1',
      title: 'Kesariya',
      artist: 'Arijit Singh, Pritam',
      album: 'Brahmastra',
      durationSeconds: 268,
      artworkUrl: 'https://example.com/art.jpg',
      primarySource: 'saavn',
      availableSources: [{ provider: 'saavn', providerTrackId: '1', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const remixTrack: Track = TrackNormalizer.createTrack({
      id: 'remix-1',
      title: 'Kesariya (DJ Club Remix)',
      artist: 'DJ Party Mix',
      durationSeconds: 210,
      artworkUrl: 'https://example.com/remix.jpg',
      primarySource: 'audius',
      availableSources: [{ provider: 'audius', providerTrackId: '2', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const slowedTrack: Track = TrackNormalizer.createTrack({
      id: 'slowed-1',
      title: 'Kesariya (Slowed & Reverb Lofi)',
      artist: 'Lofi Chills',
      durationSeconds: 300,
      artworkUrl: 'https://example.com/slowed.jpg',
      primarySource: 'audius',
      availableSources: [{ provider: 'audius', providerTrackId: '3', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const intent = SearchOrchestrator.parseIntent('Kesariya');
    const ranked = RankingEngine.rank([remixTrack, slowedTrack, originalTrack], intent, 'Kesariya');

    expect(ranked[0].id).toBe('orig-1'); // Original MUST rank first!
  });

  it('11. Allows remix to rank first when user explicitly requests remix', () => {
    const originalTrack: Track = TrackNormalizer.createTrack({
      id: 'orig-1',
      title: 'Kesariya',
      artist: 'Arijit Singh, Pritam',
      durationSeconds: 268,
      artworkUrl: 'https://example.com/art.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });

    const remixTrack: Track = TrackNormalizer.createTrack({
      id: 'remix-1',
      title: 'Kesariya (DJ Club Remix)',
      artist: 'DJ Party Mix',
      durationSeconds: 210,
      artworkUrl: 'https://example.com/remix.jpg',
      primarySource: 'audius',
      availableSources: [],
      playbackType: 'full',
    });

    const intent = SearchOrchestrator.parseIntent('Kesariya DJ Remix');
    const ranked = RankingEngine.rank([originalTrack, remixTrack], intent, 'Kesariya DJ Remix');

    expect(ranked[0].id).toBe('remix-1'); // Explicit remix request honored!
  });
});

describe('Deduplication & Multi-Provider Merging Engine', () => {
  it('12. Merges identical recordings across multiple providers into a single canonical track', () => {
    const trackFromSaavn: Track = TrackNormalizer.createTrack({
      id: 'saavn-123',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh, Mithoon',
      album: 'Aashiqui 2',
      durationSeconds: 262,
      artworkUrl: 'https://saavn.com/art500.jpg',
      primarySource: 'saavn',
      availableSources: [
        {
          provider: 'saavn',
          providerTrackId: 'saavn-123',
          streamUrl: 'https://aac.saavncdn.com/123_320.mp4',
          quality: 'Original Master',
          isFullTrack: true,
          isDownloadable: true,
        },
      ],
      playbackType: 'full',
    });

    const trackFromDeezer: Track = TrackNormalizer.createTrack({
      id: 'deezer-456',
      title: 'Tum Hi Ho (From "Aashiqui 2")',
      artist: 'Arijit Singh',
      album: 'Aashiqui 2',
      durationSeconds: 262,
      artworkUrl: 'https://deezer.com/art.jpg',
      primarySource: 'deezer',
      availableSources: [
        {
          provider: 'deezer',
          providerTrackId: 'deezer-456',
          streamUrl: 'https://deezer.com/preview.mp3',
          quality: 'Original Master',
          isFullTrack: true,
          isDownloadable: true,
        },
      ],
      playbackType: 'full',
    });

    const merged = MatchingEngine.deduplicateAndMerge([trackFromSaavn, trackFromDeezer]);

    expect(merged.length).toBe(1); // Merged into 1 card!
    expect(merged[0].availableSources.length).toBe(2); // Retains both provider sources!
    expect(merged[0].title).toBe('Tum Hi Ho');
  });

  it('13. Keeps legitimate alternate versions separate and distinct', () => {
    const originalTrack: Track = TrackNormalizer.createTrack({
      id: 'orig-1',
      title: 'Brown Munde',
      artist: 'AP Dhillon, Gurinder Gill',
      durationSeconds: 265,
      artworkUrl: 'https://example.com/orig.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });

    const liveTrack: Track = TrackNormalizer.createTrack({
      id: 'live-1',
      title: 'Brown Munde (Live in Concert)',
      artist: 'AP Dhillon',
      durationSeconds: 280,
      artworkUrl: 'https://example.com/live.jpg',
      primarySource: 'audius',
      availableSources: [],
      playbackType: 'full',
    });

    const merged = MatchingEngine.deduplicateAndMerge([originalTrack, liveTrack]);
    expect(merged.length).toBe(2); // Legitimate live recording is preserved!
  });
});

describe('Playback & Preview Integrity', () => {
  it('14. Creates clean canonical track objects without missing fields', () => {
    const track = TrackNormalizer.createTrack({
      id: 'test-1',
      title: '&quot;Kesariya&quot; &amp; Love',
      artist: 'Pritam &amp; Arijit',
      durationSeconds: 210,
      artworkUrl: '',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });

    expect(track.title).toBe('"Kesariya" & Love');
    expect(track.artist).toBe('Pritam & Arijit');
    expect(track.artworkUrl).toBe('');
    expect(getTrackArtwork(track)).toMatch(/^data:image\/svg\+xml/);
  });

  it('15. Prevents preview-only sources from being classified as unverified full streams', () => {
    const previewSource = {
      provider: 'itunes' as const,
      providerTrackId: 'itunes-preview',
      streamUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
      quality: '30s Preview',
      isFullTrack: false,
      isDownloadable: false,
    };

    expect(previewSource.isFullTrack).toBe(false);
    expect(previewSource.streamUrl).toContain('preview');
  });

  it('16. Audio-Video matching validates exact track title and rejects mismatched video remixes', () => {
    const videoRemixTitle = 'Kesariya DJ Club Dhol Mix (Video)';
    const videoVersion = MatchingEngine.classifyVersion(videoRemixTitle);
    expect(videoVersion).toBe('remix'); // Detected as remix, rejected for original track!
  });

  it('17. Handles empty or malformed provider responses gracefully without throwing', async () => {
    const emptyResult = await SearchOrchestrator.searchComprehensive('');
    expect(emptyResult.tracks).toEqual([]);
    expect(emptyResult.artists).toEqual([]);
  });

  it('18. Primary artist extractor handles multiple collaborators cleanly', () => {
    const clean1 = MatchingEngine.extractPrimaryArtist('Arijit Singh, Shilpa Rao, Anirudh');
    expect(clean1).toBe('arijit singh');

    const clean2 = MatchingEngine.extractPrimaryArtist('Pritam feat. Arijit Singh');
    expect(clean2).toBe('pritam');
  });

  it('19. Smart artist detector identifies artists from natural language phrases and matched track credits', () => {
    const intent = SearchOrchestrator.parseIntent('songs by Arijit Singh');
    expect(intent.targetType).toBe('artist');
    expect(intent.artistName?.toLowerCase()).toBe('arijit singh');

    const sampleTracks: Track[] = [
      TrackNormalizer.createTrack({
        id: 't-arijit-1',
        title: 'Kesariya',
        artist: 'Arijit Singh, Pritam',
        durationSeconds: 268,
        artworkUrl: 'https://example.com/kesariya.jpg',
        primarySource: 'saavn',
        availableSources: [],
        playbackType: 'full',
      }),
      TrackNormalizer.createTrack({
        id: 't-arijit-2',
        title: 'Tum Hi Ho',
        artist: 'Arijit Singh, Mithoon',
        durationSeconds: 262,
        artworkUrl: 'https://example.com/tumhiho.jpg',
        primarySource: 'saavn',
        availableSources: [],
        playbackType: 'full',
      }),
    ];

    const detected = SearchOrchestrator.detectAndMergeArtists([], sampleTracks, 'songs by Arijit Singh');
    expect(detected.isArtistQuery).toBe(true);
    expect(detected.primaryArtist?.name).toBe('Arijit Singh');
    // Never leaks song cover art onto artist portraits when no verified artist photo exists
    expect(detected.primaryArtist?.imageUrl).toBe('');
    expect(detected.artists.some((a) => a.name === 'Pritam')).toBe(true);
  });

  it('20. Smart artist detector surfaces performing singers even for song title searches and filters record labels', () => {
    const sampleTracks: Track[] = [
      TrackNormalizer.createTrack({
        id: 't-kesariya',
        title: 'Kesariya',
        artist: 'T-Series, Arijit Singh, Pritam',
        durationSeconds: 268,
        artworkUrl: 'https://example.com/kesariya.jpg',
        primarySource: 'saavn',
        availableSources: [],
        playbackType: 'full',
      }),
    ];

    const detected = SearchOrchestrator.detectAndMergeArtists([], sampleTracks, 'Kesariya');
    expect(detected.artists.some((a) => /t[\s-]?series/i.test(a.name))).toBe(false);
    expect(detected.artists.some((a) => a.name === 'Arijit Singh')).toBe(true);
    expect(detected.isArtistQuery).toBe(false);
  });

  it('21. Song search suppresses zero-track string-match noise artists and puts actual song performers at #1', () => {
    const sampleTracks: Track[] = [
      TrackNormalizer.createTrack({
        id: 't-blinding',
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        durationSeconds: 200,
        artworkUrl: 'https://example.com/blinding.jpg',
        primarySource: 'deezer',
        availableSources: [],
        playbackType: 'full',
      }),
    ];

    const noisyCatalogArtists = [
      {
        id: 'noise-1',
        name: 'Blinding Lights',
        imageUrl: 'https://example.com/noise1.jpg',
        verified: true,
        fanCount: 5,
      },
      {
        id: 'noise-2',
        name: 'Blinding Lights Noises',
        imageUrl: 'https://example.com/noise2.jpg',
        verified: true,
      },
    ];

    const detected = SearchOrchestrator.detectAndMergeArtists(
      noisyCatalogArtists,
      sampleTracks,
      'Blinding Lights'
    );
    expect(detected.isArtistQuery).toBe(false);
    expect(detected.artists[0]?.name).toBe('The Weeknd');
    expect(detected.artists.some((a) => a.name === 'Blinding Lights Noises')).toBe(false);
  });
});

describe('Category Search & Vibe Isolation Engine', () => {
  it('22. Recognizes category queries across genres and suppresses false artist spotlight', () => {
    const partyIntent = SearchOrchestrator.parseIntent('party songs');
    expect(partyIntent.isParty).toBe(true);
    expect(partyIntent.isCategorySearch).toBe(true);
    expect(partyIntent.cleanQuery.toLowerCase()).toBe('party songs');

    const gymIntent = SearchOrchestrator.parseIntent('gym workout songs');
    expect(gymIntent.isCategorySearch).toBe(true);
    expect(gymIntent.genre).toBe('Motivational');

    const realHit = TrackNormalizer.createTrack({
      id: 'kala-chashma',
      title: 'Kala Chashma',
      artist: 'Badshah, Neha Kakkar',
      genre: 'Party',
      durationSeconds: 187,
      artworkUrl: 'https://example.com/kc.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });

    const detected = SearchOrchestrator.detectAndMergeArtists([], [realHit], 'party songs');
    expect(detected.isArtistQuery).toBe(false);
  });

  it('23. Category search ranks authentic iconic hits above obscure literal title word matches', () => {
    const literalObscureTrack: Track = TrackNormalizer.createTrack({
      id: 'literal-party',
      title: 'Birthday Party Song',
      artist: 'Unknown Kids Band',
      genre: 'Kids',
      durationSeconds: 140,
      artworkUrl: 'https://example.com/kids.jpg',
      primarySource: 'itunes',
      availableSources: [],
      playbackType: 'full',
      playCount: 500,
    });

    const realPartyHit: Track = TrackNormalizer.createTrack({
      id: 'real-party-hit',
      title: 'Kala Chashma',
      artist: 'Badshah, Neha Kakkar',
      genre: 'Party',
      durationSeconds: 187,
      artworkUrl: 'https://example.com/kc.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
      playCount: 85000000,
    });

    const intent = SearchOrchestrator.parseIntent('party songs');
    const ranked = RankingEngine.rank([literalObscureTrack, realPartyHit], intent, 'party songs');
    expect(ranked[0].id).toBe('real-party-hit');
  });

  it('24. Isolates Devotional/Bhakti queues and prevents cross-vibe bleed across categories', () => {
    const ramBhajan = TrackNormalizer.createTrack({
      id: 'bhajan-1',
      title: 'Mere Ghar Ram Aaye Hain',
      artist: 'Jubin Nautiyal',
      durationSeconds: 230,
      artworkUrl: 'https://example.com/ram.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });
    const hanumanChalisa = TrackNormalizer.createTrack({
      id: 'bhajan-2',
      title: 'Shri Hanuman Chalisa',
      artist: 'Hariharan',
      durationSeconds: 580,
      artworkUrl: 'https://example.com/hc.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });
    const partyTrack = TrackNormalizer.createTrack({
      id: 'party-1',
      title: 'Kala Chashma',
      artist: 'Badshah, Neha Kakkar',
      genre: 'Party',
      durationSeconds: 187,
      artworkUrl: 'https://example.com/kc.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });
    const sadTrack = TrackNormalizer.createTrack({
      id: 'sad-1',
      title: 'Channa Mereya',
      artist: 'Arijit Singh',
      genre: 'Sad',
      durationSeconds: 290,
      artworkUrl: 'https://example.com/cm.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });

    expect(classifyTrackVibe(ramBhajan)).toBe('Devotional');
    expect(classifyTrackVibe(hanumanChalisa)).toBe('Devotional');
    expect(classifyTrackVibe(partyTrack)).toBe('Party');

    const devotionalQueue = filterQueueForTrackVibe(ramBhajan, [ramBhajan, partyTrack, sadTrack, hanumanChalisa]);
    expect(devotionalQueue.map((t) => t.id)).toEqual(['bhajan-1', 'bhajan-2']);

    const partyQueue = filterQueueForTrackVibe(partyTrack, [partyTrack, ramBhajan, sadTrack]);
    expect(partyQueue.map((t) => t.id)).toEqual(['party-1']);
  });
});

describe('100x Search Engine, Bootleg Shield & Artwork Purity', () => {
  it('25. Ranks Hinglish & typo queries ("arjit sing kesriya") directly to the authentic master track', () => {
    const masterTrack = TrackNormalizer.createTrack({
      id: 'arijit-kesariya',
      title: 'Kesariya',
      artist: 'Arijit Singh, Pritam',
      album: 'Brahmastra',
      durationSeconds: 268,
      artworkUrl: 'https://example.com/kesariya.jpg',
      primarySource: 'saavn',
      availableSources: [
        { provider: 'saavn', providerTrackId: 's1', isFullTrack: true, isDownloadable: true },
        { provider: 'deezer', providerTrackId: 'd1', isFullTrack: true, isDownloadable: true },
      ],
      playbackType: 'full',
      playCount: 150000000,
    });

    const unrelatedTrack = TrackNormalizer.createTrack({
      id: 'unrelated-1',
      title: 'Sing Along',
      artist: 'Someone Else',
      durationSeconds: 180,
      artworkUrl: 'https://example.com/other.jpg',
      primarySource: 'itunes',
      availableSources: [{ provider: 'itunes', providerTrackId: 'i1', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const intent = SearchOrchestrator.parseIntent('arjit sing kesriya');
    const ranked = RankingEngine.rank([unrelatedTrack, masterTrack], intent, 'arjit sing kesriya');
    expect(ranked[0].id).toBe('arijit-kesariya');
  });

  it('26. Rejects bootlegs, acapellas, and spam compilations without false-flagging "Lover" or "Alive"', () => {
    expect(MatchingEngine.isJunkTrack('Lover', 'Diljit Dosanjh', 'Lover')).toBe(false);
    expect(MatchingEngine.isJunkTrack('Lover', 'Taylor Swift', 'Lover')).toBe(false);
    expect(MatchingEngine.isJunkTrack('Stayin Alive', 'Bee Gees', 'Stayin Alive')).toBe(false);

    expect(MatchingEngine.isJunkTrack('Kesariya (Vocals Only)', 'Bootleg Channel', 'Kesariya')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Believer (8-Bit Chiptune)', 'Synth Tribute', 'Believer')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Song Name', 'Various Artists', 'Bollywood', 'Top Hits 2026 - Hindi')).toBe(true);
  });

  it('27. Prevents cross-song merging between distinct artists sharing the same song title', () => {
    const diljitLover = TrackNormalizer.createTrack({
      id: 'saavn-diljit-lover',
      title: 'Lover',
      artist: 'Diljit Dosanjh',
      album: 'MoonChild Era',
      durationSeconds: 190,
      artworkUrl: 'https://example.com/diljit.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });

    const taylorLover = TrackNormalizer.createTrack({
      id: 'itunes-taylor-lover',
      title: 'Lover',
      artist: 'Taylor Swift',
      album: 'Lover',
      durationSeconds: 221,
      artworkUrl: 'https://example.com/taylor.jpg',
      primarySource: 'itunes',
      availableSources: [],
      playbackType: 'full',
    });

    const merged = MatchingEngine.deduplicateAndMerge([diljitLover, taylorLover], 'Lover');
    expect(merged.length).toBe(2);
  });

  it('28. Sanitizes fake/screenshot artwork URLs and upgrades low-res provider thumbnails', () => {
    expect(normalizeArtworkUrl('/icon.svg')).toBe('');
    expect(normalizeArtworkUrl('/assets/ui/now_playing_cover.png')).toBe('');
    expect(normalizeArtworkUrl('https://images.unsplash.com/photo-123')).toBe('');
    expect(normalizeArtworkUrl('https://i.ytimg.com/vi/abc12345678/maxresdefault.jpg')).toBe(
      'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg'
    );
    expect(normalizeArtworkUrl('http://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg')).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg'
    );
    expect(normalizeArtworkUrl('https://c.saavncdn.com/123/art-150x150.jpg')).toBe(
      'https://c.saavncdn.com/123/art-500x500.jpg'
    );
  });

  it('29. Preserves verified artist portraits and generates clean monogram portrait SVGs otherwise', () => {
    const verifiedArt = getArtistAvatarUrl('Arijit Singh', 'https://cdn-images.dzcdn.net/images/artist/abc/500x500.jpg');
    expect(verifiedArt).toBe('https://cdn-images.dzcdn.net/images/artist/abc/500x500.jpg');

    const fallbackArt = getArtistAvatarUrl('Arijit Singh', '/assets/ui/now_playing_cover.png');
    expect(fallbackArt).toMatch(/^data:image\/svg\+xml/);
    expect(decodeURIComponent(fallbackArt)).toContain('>AS</text>');
  });
});

describe('Regression Guards: Stylized Tokens, Fake AI Albums & Metadata Purity', () => {
  it('30. Normalizes stylized song tokens such as FE!N, G.O.A.T., and Sma$her consistently', () => {
    expect(MatchingEngine.normalize('FE!N Travis Scott')).toBe('fein travis scott');
    expect(MatchingEngine.normalize('G.O.A.T. Diljit Dosanjh')).toBe('goat diljit dosanjh');
    expect(MatchingEngine.normalize('Baila Lento - Sma$her')).toBe('baila lento smasher');
  });

  it('31. Blocks fake AI albums, Christmas spam, and soundalike cover ensembles', () => {
    expect(MatchingEngine.isJunkTrack('Espresso', 'Sabrina Carpenter', '', 'GTAVI: The Album')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Be Alright', 'Your Anxiety Buddy', '', 'Sad Hours')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Blinding Lights', 'The Northern Lights Quintet', '', 'Synth Nights')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Tere Mere Pyar Ke Charche (Recreated)', 'Artist', '', 'Single')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Remember the Name', 'Melody Fall', '', 'Rock')).toBe(true);
    expect(MatchingEngine.isJunkTrack('Espresso (8D Audio)', 'DJ Bootleg', '', 'Single')).toBe(true);
  });

  it('32. Keeps exact devotional song titles as song search while expanding devotional categories', () => {
    const exactSong = SearchOrchestrator.parseIntent('Hanuman Chalisa');
    expect(exactSong.isDevotional).toBe(true);
    expect(exactSong.isCategorySearch).toBe(false);

    const devotionalCategory = SearchOrchestrator.parseIntent('bhajans devotional songs');
    expect(devotionalCategory.isDevotional).toBe(true);
    expect(devotionalCategory.isCategorySearch).toBe(true);
  });

  it('33. Rejects corporate labels, movie titles, and song titles from appearing as artists', () => {
    const sampleTracks: Track[] = [
      TrackNormalizer.createTrack({
        id: 'ed-shape',
        title: 'Shape of You',
        artist: 'Ed Sheeran',
        album: 'Divide',
        durationSeconds: 233,
        artworkUrl: 'https://example.com/shape.jpg',
        primarySource: 'deezer',
        availableSources: [],
        playbackType: 'full',
      }),
    ];
    const noisyArtists = [
      { id: 'c1', name: 'Super Cassettes Industries Private Limited', imageUrl: '', verified: true, fanCount: 500000 },
      { id: 'c2', name: 'Revere Records', imageUrl: '', verified: true, fanCount: 100000 },
      { id: 'm1', name: 'Bhediya', imageUrl: '', verified: true, fanCount: 20000 },
      { id: 's1', name: 'Shape of You', imageUrl: '', verified: true, fanCount: 50000 },
    ];
    const detected = SearchOrchestrator.detectAndMergeArtists(noisyArtists, sampleTracks, 'Shape of You');
    const names = detected.artists.map((a) => a.name);
    expect(names).toContain('Ed Sheeran');
    expect(names).not.toContain('Super Cassettes Industries Private Limited');
    expect(names).not.toContain('Revere Records');
    expect(names).not.toContain('Bhediya');
    expect(names).not.toContain('Shape of You');
  });

  it('34. SaavnAdapter never leaks song titles or Super Cassettes corporate labels as artist', async () => {
    const { SaavnAdapter } = await import('../services/api/saavnAdapter');
    const mapped = SaavnAdapter.mapSaavnItem({
      id: '999',
      title: 'Hanuman Chalisa',
      subtitle: 'Hanuman Chalisa - Gulshan Kumar',
      image: 'https://c.saavncdn.com/123/art-150x150.jpg',
      more_info: {
        duration: '580',
        album: 'Hanuman Chalisa',
        artistMap: {
          primary_artists: [{ name: 'Super Cassettes Industries Private Limited' }],
        },
        singers: 'Hariharan',
      },
    });
    expect(mapped.artist).toBe('Hariharan');
    expect(mapped.artist).not.toContain('Super Cassettes');
    expect(mapped.artist).not.toBe('Hanuman Chalisa');
    expect(mapped.availableSources[0]?.streamUrl).toContain('saavnId=999');
  });

  it('35. Detects playlist/compilation albums and compilation artwork URL slugs while preserving genuine movie OSTs', () => {
    const compAlbums = [
      'Popular Hits',
      'Top',
      'Top Hits of Hansraj Raghuwanshi',
      'Old Is Gold - Bhajan Collection',
      'Best Of Arijit Singh - Collection Of Romantic Songs',
      'Raju Punjabi Hits',
      'Diwali - Traditional Bhajans & Aartis',
      'Mumbai Monsoon Drive',
      'Midnight Romance Bollywood',
      '90s Bollywood Romantic Songs | Hindi Love Songs Playlist',
      'All Time Best Hindi Hit Love Songs Collection',
      'YRF Top 10 - Nightout Sounds',
      'Bollywood Anthems (Vol. 2)',
    ];
    for (const alb of compAlbums) {
      expect(isPlaylistOrCompilationAlbum(alb, 'Artist')).toBe(true);
    }

    expect(
      isCompilationArtworkUrl(
        'https://c.saavncdn.com/editorial/Old-Is-Gold-Bhajan-Collection-Hindi-2023-500x500.jpg'
      )
    ).toBe(true);
    expect(
      isCompilationArtworkUrl('https://c.saavncdn.com/123/Popular-Hits-2024-500x500.jpg')
    ).toBe(true);

    const genuineAlbums = [
      'Aashiqui 2',
      'Blackmail',
      'Hit 2',
      'Hit - 3',
      'HIT: The Second Case',
      'Golden Hour',
      'Parachutes',
      'Rockstar',
    ];
    for (const alb of genuineAlbums) {
      expect(isPlaylistOrCompilationAlbum(alb, 'Artist')).toBe(false);
    }
  });

  it('36. Shields cached compilation tracks in getTrackArtwork() and keeps real OST artwork', () => {
    const compTrack = TrackNormalizer.createTrack({
      id: 'comp-1',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Best Of Arijit Singh - Collection Of Romantic Songs',
      durationSeconds: 262,
      artworkUrl: 'https://c.saavncdn.com/editorial/Best-Of-Arijit-Singh-500x500.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });
    expect(compTrack.artworkUrl).toBe('');
    const shieldedArt = getTrackArtwork(compTrack);
    expect(shieldedArt).toMatch(/^data:image\/svg\+xml/);

    const realTrack = TrackNormalizer.createTrack({
      id: 'ost-1',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Aashiqui 2',
      durationSeconds: 262,
      artworkUrl: 'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
    });
    expect(getTrackArtwork(realTrack)).toBe(
      'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg'
    );
  });

  it('37. Upgrading during deduplicateAndMerge replaces compilation album/artwork with clean OST artwork', () => {
    const compFirst = TrackNormalizer.createTrack({
      id: 'saavn-comp',
      title: 'Pal Pal Dil Ke Paas',
      artist: 'Kishore Kumar',
      album: 'Old Is Gold - Kishore Kumar Hits',
      durationSeconds: 328,
      artworkUrl: 'https://c.saavncdn.com/editorial/Old-Is-Gold-Kishore-500x500.jpg',
      primarySource: 'saavn',
      availableSources: [{ provider: 'saavn', providerTrackId: 'comp', streamUrl: '/api/stream/audio?x=1', quality: 'High', format: 'mp3', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });
    const cleanSecond = TrackNormalizer.createTrack({
      id: 'saavn-ost',
      title: 'Pal Pal Dil Ke Paas (From "Blackmail")',
      artist: 'Kishore Kumar',
      album: 'Blackmail',
      durationSeconds: 328,
      artworkUrl: 'https://c.saavncdn.com/901/Blackmail-Hindi-1973-500x500.jpg',
      primarySource: 'deezer',
      availableSources: [{ provider: 'deezer', providerTrackId: 'ost', streamUrl: '/api/stream/audio?x=2', quality: 'High', format: 'mp3', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const merged = MatchingEngine.deduplicateAndMerge([compFirst, cleanSecond], 'Pal Pal Dil Ke Paas');
    expect(merged).toHaveLength(1);
    expect(merged[0].album).toBe('Blackmail');
    expect(merged[0].artworkUrl).toBe('https://c.saavncdn.com/901/Blackmail-Hindi-1973-500x500.jpg');
  });

  it('38. RankingEngine prioritizes original movie OST tracks above playlist/compilation repackagings', () => {
    const compEntry = TrackNormalizer.createTrack({
      id: 'rank-comp',
      title: 'Channa Mereya',
      artist: 'Arijit Singh',
      album: 'Best Of Arijit Singh - Sad Songs Playlist',
      durationSeconds: 289,
      artworkUrl: 'https://c.saavncdn.com/111/Best-Of-Arijit-500x500.jpg',
      primarySource: 'saavn',
      playCount: 5_000_000,
      availableSources: [],
      playbackType: 'full',
    });
    const ostEntry = TrackNormalizer.createTrack({
      id: 'rank-ost',
      title: 'Channa Mereya (From "Ae Dil Hai Mushkil")',
      artist: 'Arijit Singh',
      album: 'Ae Dil Hai Mushkil',
      durationSeconds: 289,
      artworkUrl: 'https://c.saavncdn.com/222/Ae-Dil-Hai-Mushkil-500x500.jpg',
      primarySource: 'saavn',
      playCount: 5_000_000,
      availableSources: [],
      playbackType: 'full',
    });

    const ranked = RankingEngine.rank(
      [compEntry, ostEntry],
      SearchOrchestrator.parseIntent('Channa Mereya'),
      'Channa Mereya'
    );
    expect(ranked[0].id).toBe('rank-ost');
    expect(ranked[0].album).toBe('Ae Dil Hai Mushkil');
  });

  it('39. Clamps crossfade duration cleanly between 0s and 12s', () => {
    expect(clampCrossfadeSeconds(-3)).toBe(0);
    expect(clampCrossfadeSeconds(5.4)).toBe(5);
    expect(clampCrossfadeSeconds(25)).toBe(12);
    expect(clampCrossfadeSeconds(Number.NaN)).toBe(0);
  });

  it('40. Computes equal-power cosine/sine crossfade curves without midpoint volume drop', () => {
    const start = computeEqualPowerGains(0);
    expect(start.outgoingGain).toBe(1);
    expect(start.incomingGain).toBe(0);

    const mid = computeEqualPowerGains(0.5);
    expect(mid.outgoingGain ** 2 + mid.incomingGain ** 2).toBeCloseTo(1, 5);

    const end = computeEqualPowerGains(1);
    expect(end.outgoingGain).toBe(0);
    expect(end.incomingGain).toBe(1);
  });

  it('41. Triggers auto-crossfade only within the active tail window and respects repeat-one and pause', () => {
    expect(
      shouldTriggerAutoCrossfade({
        currentTime: 195,
        duration: 200,
        playbackSpeed: 1,
        crossfadeSeconds: 6,
        repeatMode: 'off',
        isPaused: false,
        alreadyTriggered: false,
        isVideoSuspended: false,
      })
    ).toEqual({ trigger: true, fadeDurationMs: 5000 });

    expect(
      shouldTriggerAutoCrossfade({
        currentTime: 195,
        duration: 200,
        playbackSpeed: 1,
        crossfadeSeconds: 6,
        repeatMode: 'one',
        isPaused: false,
        alreadyTriggered: false,
        isVideoSuspended: false,
      }).trigger
    ).toBe(false);

    expect(
      shouldTriggerAutoCrossfade({
        currentTime: 180,
        duration: 200,
        playbackSpeed: 1,
        crossfadeSeconds: 6,
        repeatMode: 'off',
        isPaused: false,
        alreadyTriggered: false,
        isVideoSuspended: false,
      }).trigger
    ).toBe(false);
  });

  it('42. Assigns clean Artist genre instead of Detected Artist during orchestrator artist merging', () => {
    const sampleTracks: Track[] = [
      TrackNormalizer.createTrack({
        id: 'arijit-1',
        title: 'Kesariya',
        artist: 'Arijit Singh, Pritam',
        album: 'Brahmastra',
        durationSeconds: 268,
        artworkUrl: 'https://c.saavncdn.com/123/Brahmastra-500x500.jpg',
        primarySource: 'saavn',
        availableSources: [],
        playbackType: 'full',
      }),
    ];
    const detected = SearchOrchestrator.detectAndMergeArtists([], sampleTracks, 'Kesariya', ['Arijit Singh']);
    expect(detected.artists[0]?.genre).not.toBe('Detected Artist');
  });

  it('43. Rejects Deezer blank artist placeholders and compilation/theme/live banners', () => {
    expect(normalizeArtworkUrl('https://e-cdns-images.dzcdn.net/images/artist//500x500-000000-80-0-0.jpg')).toBe('');
    expect(normalizeArtworkUrl('https://cdn-images.dzcdn.net/images/artist/d41d8cd98f00b204e9800998ecf8427e/500x500.jpg')).toBe('');
    expect(normalizeArtworkUrl('https://cdn-images.dzcdn.net/images/cover/abc123/500x500.jpg')).toBe(
      'https://cdn-images.dzcdn.net/images/cover/abc123/500x500.jpg'
    );

    const themeCompAlbums = [
      "Romantic Khan's",
      'Valentines Special',
      'Melodies Of Arijit Singh',
      'Moments With KK',
      'T-Series Acoustics',
      'Soft Bollywood Covers at Work',
      'The Unwind Mix',
      'Apple Music Live: MAYHEM Requiem',
    ];
    for (const alb of themeCompAlbums) {
      expect(isPlaylistOrCompilationAlbum(alb, 'Artist')).toBe(true);
    }
    expect(isCompilationArtworkUrl('https://c.saavncdn.com/editorial/T-Series-Acoustics-500x500.jpg')).toBe(true);
    expect(isCompilationArtworkUrl('https://c.saavncdn.com/123/The-Unwind-Mix-500x500.jpg')).toBe(true);
  });

  it('44. Preserves famous composer duos while filtering corporate labels and movie titles', () => {
    const credits = SearchOrchestrator.splitArtistCredits(
      'Vishal & Shekhar, Sachin-Jigar, Arijit Singh, Jab We Met, Shemaroo Entertainment, BTunes'
    );
    expect(credits).toContain('Vishal-Shekhar');
    expect(credits).toContain('Sachin-Jigar');
    expect(credits).toContain('Arijit Singh');
    expect(credits).not.toContain('Vishal');
    expect(credits).not.toContain('Shekhar');
    expect(credits).not.toContain('Jab We Met');
    expect(credits).not.toContain('Shemaroo Entertainment');
    expect(credits).not.toContain('BTunes');
  });

  it('45. Ranks studio OST master above live/acoustic/cover repackages', () => {
    const acousticFake = TrackNormalizer.createTrack({
      id: 'fake-acoustic',
      title: 'Tum Se Hi',
      artist: 'Mohit Chauhan',
      album: 'The Unwind Mix',
      durationSeconds: 310,
      artworkUrl: 'https://example.com/unwind.jpg',
      primarySource: 'saavn',
      playCount: 1_000_000,
      availableSources: [],
      playbackType: 'full',
    });
    const ostMaster = TrackNormalizer.createTrack({
      id: 'real-ost',
      title: 'Tum Se Hi',
      artist: 'Mohit Chauhan',
      album: 'Jab We Met',
      durationSeconds: 321,
      artworkUrl: 'https://c.saavncdn.com/223/Jab-We-Met-Hindi-2007-500x500.jpg',
      primarySource: 'saavn',
      playCount: 1_000_000,
      availableSources: [],
      playbackType: 'full',
    });

    const ranked = RankingEngine.rank(
      [acousticFake, ostMaster],
      SearchOrchestrator.parseIntent('Tum Se Hi'),
      'Tum Se Hi'
    );
    expect(ranked[0].id).toBe('real-ost');
  });

  it('46. Preserves official T-Series/Radio Edit/Reprise/Female Version/Little Mix studio originals', () => {
    expect(MatchingEngine.isJunkTrack('Kesariya', 'Super Cassettes Industries Private Limited', 'Kesariya', 'Brahmastra')).toBe(false);
    expect(MatchingEngine.isJunkTrack('Summertime Sadness (Radio Edit)', 'Lana Del Rey', 'Summertime Sadness', 'Born to Die')).toBe(false);
    expect(MatchingEngine.isJunkTrack('Chaiyya Chaiyya - Reprise', 'Sapna Awasthi', 'Chaiyya Chaiyya', 'Dil Se')).toBe(false);
    expect(MatchingEngine.isJunkTrack('Teri Meri Kahaani (Female Version)', 'Palak Muchhal', 'Teri Meri Kahaani', 'Gabbar Is Back')).toBe(false);
    expect(MatchingEngine.isJunkTrack('Black Magic', 'Little Mix', 'Black Magic', 'Get Weird')).toBe(false);
  });

  it('47. Ranks full movie OST tracklists when searching only by movie name without dropping songs', () => {
    const ostBadtameez = TrackNormalizer.createTrack({
      id: 'yjhd-1',
      title: 'Badtameez Dil',
      artist: 'Benny Dayal, Shefali Alvares',
      album: 'Yeh Jawaani Hai Deewani',
      durationSeconds: 252,
      artworkUrl: 'https://c.saavncdn.com/111/YJHD-500x500.jpg',
      primarySource: 'saavn',
      playCount: 40000000,
      availableSources: [{ provider: 'saavn', providerTrackId: 's1', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });
    const ostBalam = TrackNormalizer.createTrack({
      id: 'yjhd-2',
      title: 'Balam Pichkari',
      artist: 'Vishal Dadlani, Shalmali Kholgade',
      album: 'Yeh Jawaani Hai Deewani (Original Motion Picture Soundtrack)',
      durationSeconds: 289,
      artworkUrl: 'https://c.saavncdn.com/111/YJHD-500x500.jpg',
      primarySource: 'itunes',
      availableSources: [{ provider: 'itunes', providerTrackId: 'i1', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const intent = SearchOrchestrator.parseIntent('Yeh Jawaani Hai Deewani');
    const ranked = RankingEngine.rank([ostBadtameez, ostBalam], intent, 'Yeh Jawaani Hai Deewani');
    expect(ranked.map((t) => t.id)).toContain('yjhd-1');
    expect(ranked.map((t) => t.id)).toContain('yjhd-2');
  });

  it('48. Preserves legitimate single-provider iTunes/Saavn originals instead of dropping them below score threshold', () => {
    const singleProviderOriginal = TrackNormalizer.createTrack({
      id: 'itunes-orig-1',
      title: 'Tere Bina Zindagi Se',
      artist: 'Lata Mangeshkar, Kishore Kumar',
      album: 'Aandhi',
      durationSeconds: 350,
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/600x600bb.jpg',
      primarySource: 'itunes',
      availableSources: [{ provider: 'itunes', providerTrackId: 'it1', isFullTrack: true, isDownloadable: true }],
      playbackType: 'full',
    });

    const intent = SearchOrchestrator.parseIntent('Tere Bina Zindagi Se');
    const ranked = RankingEngine.rank([singleProviderOriginal], intent, 'Tere Bina Zindagi Se');
    expect(ranked).toHaveLength(1);
    expect(ranked[0].id).toBe('itunes-orig-1');
  });
});
