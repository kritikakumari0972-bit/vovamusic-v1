import { describe, it, expect } from 'vitest';
import {
  isUnrequestedJunkOrSlopTrack,
  shouldSuppressSameTitleCoverTrack,
  shouldSuppressCoverAlbum,
  scoreSearchAlbum,
  matchesCanonicalAlbumAnchor,
  queryExplicitlyNamesArtist,
} from '../services/ai/junkMusicFilter';
import {
  artistsShareVerifiedPerson,
  matchesCanonicalOriginalArtist,
  isTributeOrImpostorArtist,
  extractTrackVariantTag,
} from '../services/ai/songDetectorGuardrails';
import { isPlaylistOrCompilationAlbum, normalizeArtworkUrl } from '../utils/artworkHelper';
import { MatchingEngine } from '../services/api/matchingEngine';
import { RankingEngine } from '../services/api/rankingEngine';
import type { Track, SearchIntent } from '../types/music';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: overrides.id || 't-1',
    title: overrides.title || 'Untitled',
    artist: overrides.artist || 'Unknown Artist',
    album: overrides.album,
    durationSeconds: overrides.durationSeconds ?? 210,
    artworkUrl: overrides.artworkUrl ?? 'https://example.com/art.jpg',
    highResArtworkUrl: overrides.highResArtworkUrl ?? overrides.artworkUrl ?? 'https://example.com/art.jpg',
    releaseDate: overrides.releaseDate,
    primarySource: overrides.primarySource || 'saavn',
    availableSources: overrides.availableSources || [
      { provider: 'saavn', providerTrackId: '1', isFullTrack: true, isDownloadable: true },
    ],
    playbackType: 'full',
    playCount: overrides.playCount,
    rank: overrides.rank,
  };
}

function makeIntent(rawQuery: string): SearchIntent {
  return {
    rawQuery,
    cleanQuery: rawQuery.toLowerCase().trim(),
    targetType: 'song',
  };
}

describe('Junk & Knockoff Music Filter', () => {
  it('blocks unrequested covers, lullabies, renditions, knockoffs, and mashups', () => {
    const junkCases = [
      { title: 'APT.', artist: 'The Lullabeats', album: 'K-Pop for Babies', query: 'APT.' },
      { title: 'Blue Bird', artist: 'John Goldblum.Piano', album: 'Blue Bird', query: 'Blue Bird' },
      { title: 'Gurenge', artist: 'Geek Music', album: 'Anime Hits', query: 'Gurenge' },
      { title: 'Night Changes (Arr. Moccio for Piano)', artist: 'Stephan Moccio', album: 'Piano Chill', query: 'Night Changes' },
      { title: 'Kesariya (Flute Fusion)', artist: 'Random Flutist', query: 'Kesariya' },
      { title: 'Tum Hi Ho - English Rendition', artist: 'Emma Heesters', query: 'Tum Hi Ho' },
      { title: 'Tu Hai Kahan (Female Reply)', artist: 'Indie Singer', query: 'Tu Hai Kahan' },
      { title: 'Heeriye (Punjabi Female Version)', artist: 'Indie Singer', query: 'Heeriye' },
      { title: 'Chaleya (Arabic Version)', artist: 'Grini', query: 'Chaleya' },
      { title: 'Blinding Lights (Future Bass)', artist: 'EDM Guy', query: 'Blinding Lights' },
      { title: 'Espresso (Trending Version)', artist: 'Reels Mix', query: 'Espresso' },
      { title: 'Hanuman Chalisa With Beats', artist: 'DJ Bhakti', query: 'Hanuman Chalisa' },
      { title: 'Lose Yourself Type Beat', artist: 'ProdX', query: 'Lose Yourself' },
      { title: 'Mockingbird (ULTRAFUNK)', artist: 'Phonk Guy', query: 'Mockingbird' },
      { title: 'See You Again', artist: 'Bongo Cat', query: 'See You Again' },
      { title: 'APT. x Ainvayi Ainvayi', artist: 'Mashup DJ', query: 'APT.' },
      { title: 'Shape of You (Unplugged)', artist: 'Ed Sheeran', query: 'Shape of You' },
      { title: 'Believer (Acoustic)', artist: 'Imagine Dragons', query: 'Believer' },
      { title: 'I Want It That Way (Live in Vegas)', artist: 'Backstreet Boys', query: 'I Want It That Way' },
      { title: 'The Nights (Restrung)', artist: 'Avicii', query: 'The Nights' },
      { title: 'I Want It That Way (2023 Version)', artist: 'Backstreet Boys', query: 'I Want It That Way' },
      { title: 'Mere Sapno Ki Rani', artist: 'SANAM (Band)', query: 'Mere Sapno Ki Rani' },
      { title: 'Levitating', artist: 'Coverz', query: 'Levitating' },
      { title: 'Tum Hi Ho (Soprano Saxophone Version)', artist: 'Sax Girl', query: 'Tum Hi Ho' },
      { title: 'Gurenge', artist: 'DreamWorks Animation [AMV] LiSA', query: 'Gurenge' },
      { title: 'APT(Dance Rmix)', artist: 'Random DJ', query: 'APT.' },
      { title: 'Lose Yourself', artist: 'The Academy Allstars', album: 'Loose Yourself - Music From: 8 Mile', query: 'Lose Yourself' },
    ];
    for (const c of junkCases) {
      expect(isUnrequestedJunkOrSlopTrack(c), `Expected junk: ${JSON.stringify(c)}`).toBe(true);
    }
  });

  it('preserves explicit user edit/variant/artist intent and never false-positives on real titles', () => {
    const allowedCases = [
      { title: 'Blinding Lights (Remix)', artist: 'The Weeknd', query: 'Blinding Lights remix' },
      { title: 'Kesariya (Slowed + Reverb)', artist: 'Arijit Singh', query: 'Kesariya slowed' },
      { title: 'APT. x Ainvayi Ainvayi', artist: 'DJ', query: 'APT x Ainvayi Ainvayi' },
      { title: 'Shape of You (Acoustic)', artist: 'Ed Sheeran', query: 'Shape of You acoustic' },
      { title: 'Believer (Live in Vegas)', artist: 'Imagine Dragons', query: 'Believer live' },
      { title: 'Blue Bird (Piano Version)', artist: 'Animenz', query: 'Blue Bird piano animenz' },
      { title: 'Mere Sapno Ki Rani', artist: 'SANAM (Band)', query: 'Sanam Mere Sapno Ki Rani' },
      { title: 'Sanam Teri Kasam', artist: 'Ankit Tiwari', album: 'Sanam Teri Kasam', query: 'Sanam Teri Kasam' },
      { title: 'Alive', artist: 'Sia', album: 'This Is Acting', query: 'Alive' },
      { title: 'Lover', artist: 'Taylor Swift', album: 'Lover', query: 'Lover' },
      { title: 'Mixed Nuts (From "Spy x Family")', artist: 'Official HIGE DANdism', query: 'Mixed Nuts' },
      { title: 'Just Lose It', artist: 'Eminem', album: 'Just Lose It', query: 'Just Lose It' },
      { title: 'Lose Yourself', artist: 'Eminem', album: '8 Mile (Music From and Inspired by the Motion Picture)', query: 'Lose Yourself' },
      { title: 'Tum Hi Ho', artist: 'Arijit Singh', album: 'Aashiqui 2', query: 'Tum Hi Ho' },
    ];
    for (const c of allowedCases) {
      expect(isUnrequestedJunkOrSlopTrack(c), `Expected allowed: ${JSON.stringify(c)}`).toBe(false);
    }
    expect(isTributeOrImpostorArtist('Super Cassettes Industries')).toBe(false);
    expect(isTributeOrImpostorArtist('John Goldblum.Piano')).toBe(true);
    expect(extractTrackVariantTag('Mockingbird (ULTRAFUNK)')).toBeTruthy();
  });
});

describe('Recording Deduplication & Person Verification', () => {
  it('never merges unrelated artists sharing a self-titled single or common surname', () => {
    const heeriyeReal = makeTrack({
      id: 's1',
      title: 'Heeriye (feat. Arijit Singh)',
      artist: 'Jasleen Royal, Arijit Singh',
      album: 'Heeriye',
      durationSeconds: 194,
      artworkUrl: 'https://cdn.example/heeriye-real.jpg',
      playCount: 180_000_000,
    });
    const heeriyeFake = makeTrack({
      id: 'd1',
      title: 'Heeriye',
      artist: 'Bazzotorous',
      album: 'Heeriye - Single',
      durationSeconds: 192,
      artworkUrl: 'https://cdn.example/bazz.jpg',
    });
    expect(MatchingEngine.isSameRecording(heeriyeReal, heeriyeFake)).toBe(false);

    const tuHaiReal = makeTrack({
      id: 's2',
      title: 'Tu Hai Kahan',
      artist: 'AUR',
      album: 'Tu Hai Kahan',
      durationSeconds: 263,
      artworkUrl: 'https://cdn.example/aur.jpg',
    });
    const tuHaiOther = makeTrack({
      id: 'd2',
      title: 'Tu Hai Kahan',
      artist: 'Strings',
      album: 'Tu Hai Kahan - Single',
      durationSeconds: 265,
      artworkUrl: 'https://cdn.example/strings.jpg',
    });
    expect(MatchingEngine.isSameRecording(tuHaiReal, tuHaiOther)).toBe(false);

    const seeYouWiz = makeTrack({
      id: 'd3',
      title: 'See You Again (feat. Charlie Puth)',
      artist: 'Wiz Khalifa, Charlie Puth',
      album: 'Furious 7',
      durationSeconds: 229,
      artworkUrl: 'https://cdn.example/wiz.jpg',
    });
    const seeYouDavies = makeTrack({
      id: 'i3',
      title: 'See You Again',
      artist: 'Davies',
      album: 'See You Again',
      durationSeconds: 228,
      artworkUrl: 'https://cdn.example/davies.jpg',
    });
    expect(MatchingEngine.isSameRecording(seeYouWiz, seeYouDavies)).toBe(false);

    const singhA = makeTrack({
      id: 's4',
      title: 'Intezaar',
      artist: 'Arijit Singh',
      album: 'Intezaar',
      artworkUrl: 'https://cdn.example/a.jpg',
    });
    const singhB = makeTrack({
      id: 's5',
      title: 'Intezaar',
      artist: 'Neha Singh',
      album: 'Intezaar',
      artworkUrl: 'https://cdn.example/b.jpg',
    });
    expect(MatchingEngine.isSameRecording(singhA, singhB)).toBe(false);
  });

  it('still merges composer/singer credit splits on the same authentic movie album', () => {
    const pehlaSinger = makeTrack({
      id: 's1',
      title: 'Pehla Nasha',
      artist: 'Udit Narayan, Sadhana Sargam',
      album: 'Jo Jeeta Wohi Sikandar',
      durationSeconds: 294,
    });
    const pehlaComposer = makeTrack({
      id: 'i1',
      title: 'Pehla Nasha',
      artist: 'Jatin-Lalit',
      album: 'Jo Jeeta Wohi Sikandar (Original Motion Picture Soundtrack)',
      durationSeconds: 295,
    });
    expect(MatchingEngine.isSameRecording(pehlaSinger, pehlaComposer)).toBe(true);

    const apnaSinger = makeTrack({
      id: 's2',
      title: 'Apna Bana Le',
      artist: 'Arijit Singh',
      album: 'Bhediya',
      durationSeconds: 261,
    });
    const apnaComposer = makeTrack({
      id: 'i2',
      title: 'Apna Bana Le',
      artist: 'Sachin-Jigar',
      album: 'Bhediya',
      durationSeconds: 262,
    });
    expect(MatchingEngine.isSameRecording(apnaSinger, apnaComposer)).toBe(true);
  });

  it('verifies real artists without substring or surname false positives', () => {
    expect(artistsShareVerifiedPerson('King', 'Sing King').matched).toBe(false);
    expect(artistsShareVerifiedPerson('Amit', 'Amitabh').matched).toBe(false);
    expect(artistsShareVerifiedPerson('Arijit Singh', 'Neha Singh').matched).toBe(false);
    expect(artistsShareVerifiedPerson('Atif Aslam', 'Aatif Rehman').matched).toBe(false);
    expect(artistsShareVerifiedPerson('A.R. Rahman', 'Rahman').matched).toBe(true);
    expect(artistsShareVerifiedPerson('Yo Yo Honey Singh', 'Honey Singh').matched).toBe(true);
  });
});

describe('Compilation & Anthology Album Detection', () => {
  it('flags anthology/mood-soundtrack/artist-colon compilations and protects real studio albums', () => {
    const compilations: Array<[string, string?, string?]> = [
      ['Love Dose : Arijit Singh', 'Arijit Singh', 'Tum Hi Ho'],
      ['Summer Days Soundtrack', 'One Direction', 'Night Changes'],
      ['NKOTBSB', 'Backstreet Boys', 'I Want It That Way'],
      ['Vision Board Frequencies 2026', 'Dua Lipa', 'Levitating'],
      ['Pump Up Songs', 'Eminem', 'Lose Yourself'],
      ['Kishore Da - All Rounder', 'Kishore Kumar', 'Mere Sapno Ki Rani'],
      ['Classic Hindi Soundtracks : Dhobi Doctor (1954), Dil Apna Aur Preet Parai (1960), Volume 31', 'Lata Mangeshkar', 'Ajeeb Dastan Hai Yeh'],
      ["Parichay - An Inroduction To India'S Musical Geniuses - Shankar Jaikishan", 'Lata Mangeshkar', 'Ajeeb Dastan Hai Yeh'],
      ['Just Lose It', 'Eminem', 'Lose Yourself'],
    ];
    for (const [alb, art, title] of compilations) {
      expect(isPlaylistOrCompilationAlbum(alb, art, title), `Expected compilation: ${alb}`).toBe(true);
    }

    const authentic: Array<[string, string?, string?]> = [
      ['Aashiqui 2', 'Arijit Singh', 'Tum Hi Ho'],
      ['Ek Tha Tiger', 'Mohit Chauhan', 'Saiyaara'],
      ['Millennium', 'Backstreet Boys', 'I Want It That Way'],
      ['FOUR', 'One Direction', 'Night Changes'],
      ['Just Lose It', 'Eminem', 'Just Lose It'],
      ['HIT: The Second Case', 'Adivi Sesh', 'Poratame'],
      ['Pushpa: The Rise', 'Devi Sri Prasad', 'Srivalli'],
      ['8 Mile (Music From and Inspired by the Motion Picture)', 'Eminem', 'Lose Yourself'],
    ];
    for (const [alb, art, title] of authentic) {
      expect(isPlaylistOrCompilationAlbum(alb, art, title), `Expected authentic: ${alb}`).toBe(false);
    }

    expect(matchesCanonicalAlbumAnchor('Saiyaara', 'Mohit Chauhan', 'Ek Tha Tiger')).toBe(true);
    expect(matchesCanonicalAlbumAnchor('Lose Yourself', 'Eminem', '8 Mile')).toBe(true);
  });
});

describe('Canonical Originals, Cover Suppression & Ranking', () => {
  it('resolves aliases and diacritics without leaking short prefixes', () => {
    expect(matchesCanonicalOriginalArtist('Mere Sapnon Ki Rani', 'Kishore Kumar')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Mere Sapnon Ki Rani', 'SANAM')).toBe(false);
    expect(matchesCanonicalOriginalArtist('Blue Bird', 'Ikimonogakari')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Gurenge', 'LiSA')).toBe(true);
    expect(matchesCanonicalOriginalArtist('APT.', 'ROSÉ & Bruno Mars')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Tum Se Hi', 'Varun Jain')).toBe(false);
    expect(matchesCanonicalOriginalArtist('Zara Zara', 'Omkar Singh', 'Zara Zara (From "Rehnaa Hai Terre Dil Mein")')).toBe(false);
    expect(matchesCanonicalOriginalArtist('Zara Zara', 'Bombay Jayashri', 'Rehnaa Hai Terre Dil Mein (Original Motion Picture Soundtrack)')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Gurenge', 'Elisa Allart', 'Gurenge')).toBe(false);
    expect(matchesCanonicalOriginalArtist('Ajib Dastan Hai Yeh', 'Lata Mangeshkar', 'Dil Apna Aur Preet Parai')).toBe(true);
    expect(matchesCanonicalOriginalArtist('Pahli Nazar Mein', 'Atif Aslam', 'Race')).toBe(true);
    expect(queryExplicitlyNamesArtist('See You Again', 'See You Again', 'See You Again')).toBe(false);
    expect(queryExplicitlyNamesArtist('Lose Yourself', 'You Better Lose Yourself', 'Lose Yourself')).toBe(false);
    expect(extractTrackVariantTag('Gurenge -TV version-')).toBe('alt-version');
    expect(extractTrackVariantTag('Gurenge - From THE FIRST TAKE')).toBe('live');
    expect(extractTrackVariantTag('Lose Yourself (Soundtrack Version) [Edited Version]')).toBe('alt-version');
    expect(extractTrackVariantTag('APT(Dance Rmix)')).toBe('remix');
  });

  it('suppresses lower-tier same-title covers while keeping famous distinct originals and explicit searches', () => {
    const weeknd = {
      coreTitle: 'blinding lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      playCount: 0,
      effRank: 950_000,
      sourceCount: 3,
      isCanonical: true,
      hasRegistry: true,
      variantTag: '',
    };
    const loi = {
      coreTitle: 'blinding lights',
      artist: 'Loi',
      album: 'Blinding Lights',
      playCount: 0,
      effRank: 598_000,
      sourceCount: 2,
      isCanonical: false,
      hasRegistry: false,
      variantTag: '',
    };
    expect(shouldSuppressSameTitleCoverTrack({ candidate: loi, other: weeknd, query: 'Blinding Lights' })).toBe(true);
    expect(shouldSuppressSameTitleCoverTrack({ candidate: loi, other: weeknd, query: 'Loi Blinding Lights' })).toBe(false);

    expect(
      shouldSuppressSameTitleCoverTrack({
        candidate: {
          coreTitle: 'night changes',
          artist: 'Deep Chills',
          album: 'Night Changes',
          playCount: 0,
          effRank: 420_000,
          sourceCount: 1,
          isCanonical: false,
          hasRegistry: false,
          variantTag: '',
        },
        other: {
          coreTitle: 'night changes',
          artist: 'One Direction',
          album: 'FOUR',
          playCount: 0,
          effRank: 910_000,
          sourceCount: 3,
          isCanonical: true,
          hasRegistry: true,
          variantTag: '',
        },
        query: 'Night Changes',
      })
    ).toBe(true);

    expect(
      shouldSuppressSameTitleCoverTrack({
        candidate: {
          coreTitle: 'espresso',
          artist: 'Laza Bossa',
          album: 'Breeze of Bossa',
          playCount: 0,
          effRank: 300_000,
          sourceCount: 1,
          isCanonical: false,
          hasRegistry: false,
          variantTag: '',
        },
        other: {
          coreTitle: 'espresso',
          artist: 'Sabrina Carpenter',
          album: "Short n' Sweet",
          playCount: 0,
          effRank: 940_000,
          sourceCount: 3,
          isCanonical: true,
          hasRegistry: true,
          variantTag: '',
        },
        query: 'Espresso',
      })
    ).toBe(true);

    // Distinct mega-hit "See You Again" by Tyler, The Creator must survive alongside Wiz Khalifa
    expect(
      shouldSuppressSameTitleCoverTrack({
        candidate: {
          coreTitle: 'see you again',
          artist: 'Tyler, The Creator',
          album: 'Flower Boy',
          playCount: 0,
          effRank: 885_000,
          sourceCount: 3,
          isCanonical: false,
          hasRegistry: false,
          variantTag: '',
        },
        other: {
          coreTitle: 'see you again',
          artist: 'Wiz Khalifa',
          album: 'Furious 7',
          playCount: 0,
          effRank: 862_000,
          sourceCount: 3,
          isCanonical: true,
          hasRegistry: true,
          variantTag: '',
        },
        query: 'See You Again',
      })
    ).toBe(false);
  });

  it('ranks exact-title matches above longer titles and compilation-album mismatches and hides hard-junk', () => {
    const tumSe = makeTrack({
      id: 'tum-se',
      title: 'Tum Se',
      artist: 'Varun Jain, Raghav Chaitanya, Sachin-Jigar',
      album: 'Teri Baaton Mein Aisa Uljha Jiya',
      playCount: 51_000_000,
      rank: 720_000,
    });
    const tumSeHi = makeTrack({
      id: 'tum-se-hi',
      title: 'Tum Se Hi',
      artist: 'Mohit Chauhan, Pritam',
      album: 'Jab We Met',
      playCount: 250_000_000,
      rank: 860_000,
    });
    const tumSeRanked = RankingEngine.rank([tumSeHi, tumSe], makeIntent('Tum Se'), 'Tum Se');
    expect(tumSeRanked[0].id).toBe('tum-se');

    const loveDose = makeTrack({
      id: 'love-dose',
      title: 'Love Dose',
      artist: 'Yo Yo Honey Singh',
      album: 'Desi Kalakaar',
      playCount: 160_000_000,
      rank: 790_000,
    });
    const tumHiHoComp = makeTrack({
      id: 'tum-hi-ho-comp',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Love Dose : Arijit Singh',
      playCount: 300_000_000,
      rank: 880_000,
    });
    const loveDoseRanked = RankingEngine.rank([tumHiHoComp, loveDose], makeIntent('Love Dose'), 'Love Dose');
    expect(loveDoseRanked[0].id).toBe('love-dose');

    const onlyJunk = makeTrack({
      id: 'junk-1',
      title: 'Gurenge',
      artist: 'Geek Music',
      album: 'Anime Covers',
      playCount: 100,
    });
    const junkOnlyRanked = RankingEngine.rank([onlyJunk], makeIntent('Gurenge'), 'Gurenge');
    expect(junkOnlyRanked.some((t) => t.id === 'junk-1')).toBe(false);
  });

  it('suppresses cover albums and ranks the authentic studio album first', () => {
    const topTracks = [
      { coreTitle: 'blinding lights', artist: 'The Weeknd', album: 'After Hours' },
    ];
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'Blinding Lights', artist: 'Marianne', totalTracks: 1 },
        query: 'Blinding Lights',
        topTracks,
        topArtistName: 'The Weeknd',
      })
    ).toBe(true);
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'Blinding Lights', artist: 'Coverz', totalTracks: 1 },
        query: 'Blinding Lights',
        topTracks,
        topArtistName: 'The Weeknd',
      })
    ).toBe(true);
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'After Hours', artist: 'The Weeknd', totalTracks: 14 },
        query: 'Blinding Lights',
        topTracks,
        topArtistName: 'The Weeknd',
      })
    ).toBe(false);
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'Love Dose: Armaan Malik', artist: 'Armaan Malik', totalTracks: 12 },
        query: 'Love Dose',
        topTracks: [{ coreTitle: 'love dose', artist: 'Yo Yo Honey Singh', album: 'Desi Kalakaar' }],
        topArtistName: 'Yo Yo Honey Singh',
      })
    ).toBe(true);
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'Tip Tip Barsa Pani - Single', artist: 'UJ Music India', totalTracks: 1 },
        query: 'Tip Tip Barsa Paani',
        topTracks: [{ coreTitle: 'tip tip barsa paani', artist: 'Alka Yagnik, Udit Narayan', album: 'Mohra' }],
        topArtistName: 'Alka Yagnik',
      })
    ).toBe(true);

    const afterHoursScore = scoreSearchAlbum({
      album: { title: 'After Hours', artist: 'The Weeknd', totalTracks: 14 },
      query: 'Blinding Lights',
      topTrack: topTracks[0],
      topArtistName: 'The Weeknd',
    });
    const singleScore = scoreSearchAlbum({
      album: { title: 'Blinding Lights', artist: 'The Weeknd', totalTracks: 1 },
      query: 'Blinding Lights',
      topTrack: topTracks[0],
      topArtistName: 'The Weeknd',
    });
    expect(afterHoursScore).toBeGreaterThan(singleScore);
  });

  it('blocks SEO spam-farm tracks, voice parodies, unrelated song-query albums, and bad placeholder artworks', () => {
    const seoSpamCases = [
      { title: 'Atif Aslam Songs', artist: 'Dreamy Dynamics', album: 'Smells Like Teen Spirit Guitar', query: 'Atif Aslam' },
      { title: 'atif aslam', artist: 'Ambient Aura', album: 'club ambition', query: 'Atif Aslam' },
      { title: 'laundry room organization', artist: 'Calming Cadence', album: 'atif aslam songs', query: 'Atif Aslam' },
      { title: 'Pasoori in Shinchan Voice', artist: 'Akanksha Sharma', album: 'Pasoori in Shinchan Voice', query: 'Pasoori' },
      { title: 'Pasoorii', artist: 'VANZ Artiste', album: 'Pasoorii', query: 'Pasoori' },
      { title: 'Pasoori 2.0', artist: 'Max Box Official', album: 'Pasoori 2.0', query: 'Pasoori' },
      { title: 'Jeena Yahan Marna Yahan - With Dialogue', artist: 'Mukesh', album: 'Mera Naam Joker', query: 'Jeena Jeena' },
    ];
    for (const c of seoSpamCases) {
      expect(isUnrequestedJunkOrSlopTrack(c), `Expected junk: ${JSON.stringify(c)}`).toBe(true);
    }

    expect(normalizeArtworkUrl('https://c.saavncdn.com/966/Pasoorii-Unknown-2022-20220610094909-500x500.jpg')).toBe('');
    expect(normalizeArtworkUrl('https://www.jiosaavn.com/_i/3.0/artist-default-film.png')).toBe('');
    expect(normalizeArtworkUrl('undefined')).toBe('');
    expect(normalizeArtworkUrl('https://c.saavncdn.com/038/Bones-English-2022-20250618201126-500x500.jpg')).toContain('Bones-English-2022');

    // Unrelated rapper album on Imagine Dragons "Bones" search & jazz feat album on "Espresso"
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'PublicBroadcast', artist: 'Bones', totalTracks: 10 },
        query: 'Bones',
        topTracks: [{ coreTitle: 'bones', artist: 'Imagine Dragons', album: 'Mercury - Acts 1 & 2' }],
        topArtistName: 'Imagine Dragons',
        isArtistQuery: false,
      })
    ).toBe(true);
    expect(
      shouldSuppressCoverAlbum({
        album: { title: 'Espresso (feat. Billy Kilson & Michael Palazzolo)', artist: 'Bob James', totalTracks: 1 },
        query: 'Espresso',
        topTracks: [{ coreTitle: 'espresso', artist: 'Sabrina Carpenter', album: "Short n' Sweet" }],
        topArtistName: 'Sabrina Carpenter',
        isArtistQuery: false,
      })
    ).toBe(true);
  });
});
