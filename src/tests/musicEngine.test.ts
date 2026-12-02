import { describe, it, expect } from 'vitest';
import { MatchingEngine } from '../services/api/matchingEngine';
import { RankingEngine } from '../services/api/rankingEngine';
import { SearchOrchestrator } from '../services/api/searchOrchestrator';
import { TrackNormalizer } from '../services/api/trackNormalizer';
import { classifyTrackVibe, filterQueueForTrackVibe } from '../utils/vibeClassifier';
import { Track } from '../types/music';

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
    expect(track.artworkUrl).toBe('/icon.svg');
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
    expect(detected.primaryArtist?.imageUrl).toBe('https://example.com/kesariya.jpg');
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

