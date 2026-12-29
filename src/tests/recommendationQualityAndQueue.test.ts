import { describe, it, expect } from 'vitest';
import type { Track } from '../types/music';
import {
  resolveRecommendationVibeSpec,
  matchesStrictRecommendationVibe,
  computeRecommendationCandidateScore,
  inferRecommendationSeedLanguage,
} from '../services/ai/recommendationVibeEngine';
import {
  classifyTrackVibe,
  areTracksTasteCompatible,
} from '../utils/vibeClassifier';
import {
  resolveAutoplayRecoveryTracks,
  buildEmergencyFeedFallbackCandidates,
} from '../services/player/autoNextResolver';
import {
  createEmptyInterestProfile,
  buildInterestRequestPayload,
} from '../services/player/userInterestEngine';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    durationSeconds: 215,
    artworkUrl: 'https://example.com/art.jpg',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: overrides.id,
        streamUrl: '/api/stream/audio?test=1',
        quality: '320kbps',
        format: 'mp3',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
    ...overrides,
  };
}

describe('recommendation vibe classification & false-positive immunity', () => {
  it('prevents substring false positives on South Indian, Western Pop, and Film artists', () => {
    // "Devi Sri Prasad" must NOT match "sad" -> South Indian, never Sad
    const dspSpec = resolveRecommendationVibeSpec('Pushpa Anthem Devi Sri Prasad', {
      title: 'Srivalli',
      artist: 'Javed Ali, Devi Sri Prasad',
      genre: 'Telugu',
    });
    expect(dspSpec?.genreTag).toBe('South Indian');
    expect(
      classifyTrackVibe(
        makeTrack({ id: 'dsp-1', title: 'Srivalli', artist: 'Devi Sri Prasad', genre: 'Music' })
      )
    ).toBe('South Indian');

    // "Mona Lisa" & Blackpink "LISA" must NOT match Anime LiSA
    const monaLisaVibe = resolveRecommendationVibeSpec('Mona Lisa Dominic Fike', {
      title: 'Mona Lisa',
      artist: 'Dominic Fike',
      genre: 'Pop',
    });
    expect(monaLisaVibe?.genreTag).not.toBe('Anime');
    expect(
      classifyTrackVibe(
        makeTrack({ id: 'ml-1', title: 'Mona Lisa', artist: 'Dominic Fike', genre: 'Pop' })
      )
    ).not.toBe('Anime');

    const blackpinkLisaSpec = resolveRecommendationVibeSpec('Money LISA Blackpink K-Pop', {
      title: 'MONEY',
      artist: 'LISA',
      genre: 'K-Pop',
    });
    expect(blackpinkLisaSpec?.genreTag).toBe('K-Pop');
    expect(
      classifyTrackVibe(
        makeTrack({ id: 'bp-1', title: 'Rockstar', artist: 'LISA', genre: 'K-Pop' })
      )
    ).toBe('K-Pop');

    // "Allu Arjun" must NOT trigger bare "arjun" Punjabi/Desi Urban false positive
    const alluArjunVibe = classifyTrackVibe(
      makeTrack({
        id: 'aa-1',
        title: 'Butta Bomma',
        artist: 'Armaan Malik, Thaman S',
        album: 'Ala Vaikunthapurramuloo Allu Arjun',
      })
    );
    expect(alluArjunVibe).toBe('South Indian');

    // "Sadhana Sargam" must NOT trigger Sad via "sadhana"
    expect(
      classifyTrackVibe(
        makeTrack({
          id: 'ss-1',
          title: 'Pehla Nasha',
          artist: 'Udit Narayan, Sadhana Sargam',
          releaseDate: '1992-05-01',
        })
      )
    ).toBe('90s Bollywood');
  });

  it('routes UK Desi Urban (Imran Khan - Bewafa) to Desi Urban & Punjabi Pop instead of Sad or generic Bollywood', () => {
    const spec = resolveRecommendationVibeSpec('Bewafa Imran Khan Unforgettable', {
      title: 'Bewafa',
      artist: 'Imran Khan',
      genre: 'Punjabi',
    });
    expect(spec?.genreTag).toBe('Punjabi');
    expect(spec?.clusterName).toBe('Desi Urban & Punjabi Pop');
    expect(spec?.pool.some((p) => /Bilal Saeed|Zack Knight|PropheC|Imran Khan/i.test(p))).toBe(true);
  });

  it('enforces strict isolation across Devotional, 90s Bollywood, 90s English, Phonk, Haryanvi, Sad vs Party, and English vs Hindi', () => {
    const devSpec = resolveRecommendationVibeSpec('Hanuman Chalisa Gulshan Kumar', {
      title: 'Hanuman Chalisa',
      artist: 'Hariharan, Gulshan Kumar',
      genre: 'Devotional',
    })!;
    expect(devSpec.genreTag).toBe('Devotional');
    expect(
      matchesStrictRecommendationVibe({
        title: 'Radha Kaise Na Jale',
        artist: 'Asha Bhosle, Udit Narayan',
        album: 'Lagaan',
        candLang: 'hindi',
        effectiveLang: 'hindi',
        vibeSpec: devSpec,
      })
    ).toBe(false);
    expect(
      matchesStrictRecommendationVibe({
        title: 'Achyutam Keshavam',
        artist: 'Shreya Ghoshal',
        album: 'Krishna Bhajan',
        candLang: 'hindi',
        effectiveLang: 'hindi',
        vibeSpec: devSpec,
      })
    ).toBe(true);

    const b90Spec = resolveRecommendationVibeSpec('Tujhe Dekha To Kumar Sanu', {
      title: 'Tujhe Dekha To',
      artist: 'Kumar Sanu, Lata Mangeshkar',
      genre: '90s Bollywood',
    })!;
    expect(b90Spec.genreTag).toBe('90s Bollywood');
    expect(
      matchesStrictRecommendationVibe({
        title: 'Kala Chashma (Remix)',
        artist: 'Badshah, Tanishk Bagchi',
        album: 'Baar Baar Dekho 2016 Remix',
        candLang: 'hindi',
        effectiveLang: 'hindi',
        vibeSpec: b90Spec,
      })
    ).toBe(false);
    expect(
      matchesStrictRecommendationVibe({
        title: 'Pehla Nasha',
        artist: 'Udit Narayan, Sadhana Sargam',
        album: 'Jo Jeeta Wohi Sikandar',
        candLang: 'hindi',
        effectiveLang: 'hindi',
        vibeSpec: b90Spec,
      })
    ).toBe(true);

    const e90Spec = resolveRecommendationVibeSpec('I Want It That Way Backstreet Boys', {
      title: 'I Want It That Way',
      artist: 'Backstreet Boys',
      genre: 'Pop',
    })!;
    expect(e90Spec.genreTag).toBe('90s English');
    expect(
      matchesStrictRecommendationVibe({
        title: 'Kesariya',
        artist: 'Arijit Singh',
        album: 'Brahmastra',
        candLang: 'hindi',
        effectiveLang: 'english',
        vibeSpec: e90Spec,
      })
    ).toBe(false);

    const phonkSpec = resolveRecommendationVibeSpec('Murder In My Mind Kordhell', {
      title: 'Murder In My Mind',
      artist: 'Kordhell',
      genre: 'Phonk',
    })!;
    expect(phonkSpec.genreTag).toBe('Phonk');
    expect(
      matchesStrictRecommendationVibe({
        title: 'Tum Hi Ho',
        artist: 'Arijit Singh',
        album: 'Aashiqui 2',
        candLang: 'hindi',
        effectiveLang: 'english',
        vibeSpec: phonkSpec,
      })
    ).toBe(false);

    const sadSpec = resolveRecommendationVibeSpec('Tum Hi Ho Arijit Singh heartbreak sad', {
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      genre: 'Romantic',
    })!;
    expect(sadSpec.genreTag).toBe('Sad');
    expect(
      matchesStrictRecommendationVibe({
        title: 'Abhi Toh Party Shuru Hui Hai',
        artist: 'Badshah',
        album: 'Khoobsurat',
        candLang: 'hindi',
        effectiveLang: 'hindi',
        vibeSpec: sadSpec,
      })
    ).toBe(false);

    // English rock seed (No Roots - Alice Merton) must stay in Rock/Indie/English, never Hindi
    const noRootsLang = inferRecommendationSeedLanguage('No Roots Alice Merton');
    expect(noRootsLang).toBe('english');
    const noRootsSpec = resolveRecommendationVibeSpec('No Roots Alice Merton', {
      title: 'No Roots',
      artist: 'Alice Merton',
      genre: 'Rock',
    })!;
    expect(noRootsSpec.genreTag).toBe('Rock');
    expect(
      matchesStrictRecommendationVibe({
        title: 'Tum Hi Ho',
        artist: 'Arijit Singh',
        album: 'Aashiqui 2',
        candLang: 'hindi',
        effectiveLang: 'english',
        vibeSpec: noRootsSpec,
      })
    ).toBe(false);
  });
});

describe('recommendation scoring diversity & mode differentiation', () => {
  it('rotates scores with sessionSeed and differentiates familiar vs balanced vs discover', () => {
    const scoreA = computeRecommendationCandidateScore({
      playCount: 5_000_000,
      source: 'related_artist',
      mode: 'balanced',
      isTasteArtist: false,
      isSeedArtist: false,
      sameLangMatch: true,
      adjacentLangMatch: false,
      langMismatch: false,
      durationSec: 220,
      sessionSeed: 'session-1',
      itemId: 'track-xyz',
    });
    const scoreB = computeRecommendationCandidateScore({
      playCount: 5_000_000,
      source: 'related_artist',
      mode: 'balanced',
      isTasteArtist: false,
      isSeedArtist: false,
      sameLangMatch: true,
      adjacentLangMatch: false,
      langMismatch: false,
      durationSec: 220,
      sessionSeed: 'session-2-different',
      itemId: 'track-xyz',
    });
    expect(scoreA).not.toBe(scoreB);

    const familiarScore = computeRecommendationCandidateScore({
      playCount: 1_000_000,
      source: 'taste',
      mode: 'familiar',
      isTasteArtist: true,
      isSeedArtist: true,
      sameLangMatch: true,
      adjacentLangMatch: false,
      langMismatch: false,
      sessionSeed: 'same',
      itemId: 'id-1',
    });
    const discoverScore = computeRecommendationCandidateScore({
      playCount: 1_000_000,
      source: 'taste',
      mode: 'discover',
      isTasteArtist: true,
      isSeedArtist: true,
      sameLangMatch: true,
      adjacentLangMatch: false,
      langMismatch: false,
      sessionSeed: 'same',
      itemId: 'id-1',
    });
    expect(familiarScore).toBeGreaterThan(discoverScore + 60);
  });
});

describe('autoNextResolver & client queue payload guarantees', () => {
  it('never leaks mismatched tracks on strict seeds in resolveAutoplayRecoveryTracks', () => {
    const seed = makeTrack({
      id: 'dev-1',
      title: 'Hanuman Chalisa',
      artist: 'Gulshan Kumar',
      genre: 'Devotional',
      language: 'hindi',
    });
    const offVibeParty = makeTrack({
      id: 'p-1',
      title: 'DJ Waley Babu',
      artist: 'Badshah',
      genre: 'Party',
      language: 'hindi',
    });

    const recovered = resolveAutoplayRecoveryTracks({
      seedTrack: seed,
      rawTracks: [offVibeParty],
      applyVibeFilter: (tracks) => tracks.filter((t) => areTracksTasteCompatible(seed, t)),
      filterUnplayedFresh: (tracks) => tracks,
    });
    expect(recovered).toEqual([]);
  });

  it('filters incompatible languages and respects dislikes in buildEmergencyFeedFallbackCandidates', () => {
    const englishSeed = makeTrack({
      id: 'en-seed',
      title: 'No Roots',
      artist: 'Alice Merton',
      genre: 'Indie Rock',
      language: 'english',
    });
    const hindiTrack = makeTrack({
      id: 'hi-1',
      title: 'Badan Pe Sitare',
      artist: 'Mohammed Rafi',
      genre: 'Bollywood',
      language: 'hindi',
    });
    const engPeer = makeTrack({
      id: 'en-2',
      title: 'Riptide',
      artist: 'Vance Joy',
      genre: 'Indie',
      language: 'english',
    });
    const dislikedEng = makeTrack({
      id: 'en-bad',
      title: 'Disliked Song',
      artist: 'Someone',
      language: 'english',
    });

    const candidates = buildEmergencyFeedFallbackCandidates(
      { trending: [hindiTrack, dislikedEng, engPeer] },
      englishSeed,
      new Set<string>(),
      new Set<string>(['en-bad']),
      'seed-1'
    );
    expect(candidates.map((t) => t.id)).toEqual(['en-2']);
  });

  it('passes refresh: true in buildInterestRequestPayload when forceRefresh is enabled', () => {
    const profile = createEmptyInterestProfile(1_700_000_000_000);
    const seed = makeTrack({ id: 's1', title: 'Channa Mereya', artist: 'Arijit Singh' });

    const normalPayload = buildInterestRequestPayload(profile, seed, { mode: 'balanced' });
    expect(normalPayload.refresh).toBeUndefined();

    const refreshPayload = buildInterestRequestPayload(profile, seed, {
      mode: 'discover',
      forceRefresh: true,
    });
    expect(refreshPayload.refresh).toBe(true);
    expect(refreshPayload.mode).toBe('discover');
  });
});
