import { describe, it, expect, vi, afterEach } from 'vitest';
import { Track } from '../types/music';
import {
  resolveQueueAdvance,
  resolveAutoplayRecoveryTracks,
  buildEmergencyFeedFallbackCandidates,
  isNearEndProgressStalled,
  shouldAcceptTrackEndTrigger,
  pickDirectAudioFallbackUrl,
  selectNextInterestCandidate,
} from '../services/player/autoNextResolver';
import { classifyTrackVibe, areTracksTasteCompatible } from '../utils/vibeClassifier';
import {
  DEFAULT_CUSTOMIZATION,
  computePerformanceProfileSettings,
} from '../services/player/playerCustomization';

function makeTrack(id: string, title: string, artist = 'Test Artist', extra?: Partial<Track>): Track {
  return {
    id,
    title,
    artist,
    album: 'Test Album',
    durationSeconds: 210,
    artworkUrl: 'https://example.com/art.jpg',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: id,
        streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
        quality: 'Original Master',
        format: 'mp3',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
    ...extra,
  };
}

describe('autoNextResolver & song-end continuity', () => {
  it('advances deterministically through queue and supports Repeat All including 1-song queues', () => {
    const t1 = makeTrack('1', 'Song One');
    const t2 = makeTrack('2', 'Song Two');

    expect(resolveQueueAdvance([t1, t2], 0, 'off')).toEqual({
      kind: 'queue',
      nextIndex: 1,
      track: t2,
    });
    expect(resolveQueueAdvance([t1, t2], 1, 'off')).toBeNull();
    expect(resolveQueueAdvance([t1, t2], 1, 'all')).toEqual({
      kind: 'repeat_all',
      nextIndex: 0,
      track: t1,
    });
    expect(resolveQueueAdvance([t1], 0, 'all')).toEqual({
      kind: 'repeat_all',
      nextIndex: 0,
      track: t1,
    });
  });

  it('never drops to an empty autoplay list when strict vibe filtering eliminates all returned tracks', () => {
    const seed = makeTrack('seed', 'Hanuman Chalisa', 'Gulshan Kumar', { genre: 'Devotional' });
    const candA = makeTrack('a', 'Kesariya', 'Arijit Singh', { genre: 'Bollywood' });
    const candB = makeTrack('b', 'Chaleya', 'Arijit Singh', { genre: 'Bollywood' });

    const recovered = resolveAutoplayRecoveryTracks({
      seedTrack: seed,
      rawTracks: [seed, candA, candB],
      applyVibeFilter: () => [],
      filterUnplayedFresh: (tracks) => tracks,
    });

    expect(recovered.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('reuses non-seed candidates if every returned track is in recentPlayedKeys', () => {
    const seed = makeTrack('seed', 'Starboy', 'The Weeknd');
    const cand = makeTrack('next', 'Blinding Lights', 'The Weeknd');

    const recovered = resolveAutoplayRecoveryTracks({
      seedTrack: seed,
      rawTracks: [cand],
      applyVibeFilter: (t) => t,
      filterUnplayedFresh: () => [],
    });

    expect(recovered).toHaveLength(1);
    expect(recovered[0].id).toBe('next');
  });

  it('builds prioritized emergency fallback candidates from home feed when recommendations fail', () => {
    const seed = makeTrack('seed', 'Current Hindi Song', 'Artist', { language: 'hindi', genre: 'Bollywood' });
    const eng = makeTrack('eng-1', 'Pop Hit', 'Pop Star', { language: 'english', genre: 'Pop' });
    const hinSeen = makeTrack('hin-seen', 'Seen Hindi Hit', 'Singer', { language: 'hindi', genre: 'Bollywood' });
    const hinFresh = makeTrack('hin-fresh', 'Fresh Hindi Hit', 'Singer 2', { language: 'hindi', genre: 'Bollywood' });

    const feedData = {
      englishPop: [eng],
      trendingBollywood: [seed, hinSeen, hinFresh],
    };

    const result = buildEmergencyFeedFallbackCandidates(feedData, seed, new Set(['hin-seen']));
    expect(result.map((t) => t.id)).toEqual(['hin-fresh', 'eng-1', 'hin-seen']);
  });

  it('detects near-end progress stall only when playback is active near EOF and stalled beyond threshold', () => {
    expect(
      isNearEndProgressStalled({
        currentTime: 209.75,
        duration: 210,
        isPlaying: true,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 3500,
      })
    ).toBe(false);

    expect(
      isNearEndProgressStalled({
        currentTime: 209.75,
        duration: 210,
        isPlaying: true,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 4600,
      })
    ).toBe(true);

    expect(
      isNearEndProgressStalled({
        currentTime: 209.75,
        duration: 210,
        isPlaying: true,
        isTrackLoading: true,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 5000,
      })
    ).toBe(false);

    expect(
      isNearEndProgressStalled({
        currentTime: 180,
        duration: 210,
        isPlaying: true,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 5000,
      })
    ).toBe(false);

    expect(
      isNearEndProgressStalled({
        currentTime: 209.8,
        duration: 210,
        isPlaying: false,
        isVideoSuspended: false,
        lastAdvanceAtMs: 1000,
        nowMs: 5000,
      })
    ).toBe(false);
  });

  it('rejects stale/loading/duplicate ended triggers while allowing genuine current-track completion', () => {
    expect(
      shouldAcceptTrackEndTrigger({
        isStaleElement: true,
        isVideoSuspended: false,
        isTrackLoading: false,
        activeAudioSessionId: 5,
        playbackSessionId: 5,
        endedHandledSessionId: 0,
        readyState: 4,
      })
    ).toBe(false);

    expect(
      shouldAcceptTrackEndTrigger({
        isStaleElement: false,
        isVideoSuspended: false,
        isTrackLoading: true,
        activeAudioSessionId: 5,
        playbackSessionId: 5,
        endedHandledSessionId: 0,
        readyState: 4,
      })
    ).toBe(false);

    expect(
      shouldAcceptTrackEndTrigger({
        isStaleElement: false,
        isVideoSuspended: false,
        isTrackLoading: false,
        activeAudioSessionId: 4,
        playbackSessionId: 5,
        endedHandledSessionId: 0,
        readyState: 4,
      })
    ).toBe(false);

    expect(
      shouldAcceptTrackEndTrigger({
        isStaleElement: false,
        isVideoSuspended: false,
        isTrackLoading: false,
        activeAudioSessionId: 5,
        playbackSessionId: 5,
        endedHandledSessionId: 5,
        readyState: 4,
      })
    ).toBe(false);

    expect(
      shouldAcceptTrackEndTrigger({
        isStaleElement: false,
        isVideoSuspended: false,
        isTrackLoading: false,
        activeAudioSessionId: 5,
        playbackSessionId: 5,
        endedHandledSessionId: 4,
        readyState: 0,
      })
    ).toBe(false);

    expect(
      shouldAcceptTrackEndTrigger({
        isStaleElement: false,
        isVideoSuspended: false,
        isTrackLoading: false,
        activeAudioSessionId: 5,
        playbackSessionId: 5,
        endedHandledSessionId: 4,
        readyState: 2,
      })
    ).toBe(true);
  });

  it('picks a full direct HTTPS audio fallback URL ahead of previews and excludes proxy URLs', () => {
    const track = makeTrack('fb1', 'Fallback Song', 'Artist', {
      availableSources: [
        {
          provider: 'saavn',
          providerTrackId: '1',
          streamUrl: '/api/stream/audio?title=Fallback',
          quality: 'Proxy',
          format: 'mp3',
          isFullTrack: true,
          isDownloadable: true,
        },
        {
          provider: 'itunes',
          providerTrackId: '2',
          streamUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
          quality: 'Preview',
          format: 'm4a',
          isFullTrack: false,
          isDownloadable: false,
        },
        {
          provider: 'openmusic',
          providerTrackId: '3',
          streamUrl: 'https://mp3d.jamendo.com/download/track/123/mp32/',
          quality: '320kbps MP3',
          format: 'mp3',
          isFullTrack: true,
          isDownloadable: true,
        },
      ],
    });

    expect(pickDirectAudioFallbackUrl(track)).toBe(
      'https://mp3d.jamendo.com/download/track/123/mp32/'
    );

    const saavnWrapped = makeTrack('fb2', 'Kesariya', 'Arijit Singh', {
      availableSources: [
        {
          provider: 'saavn',
          providerTrackId: 's99',
          streamUrl:
            '/api/stream/audio?title=Kesariya&artist=Arijit%20Singh&saavnId=s99&streamUrl=https%3A%2F%2Faac.saavncdn.com%2Fkesariya_320.mp4',
          quality: 'Original Master',
          format: 'mp3',
          isFullTrack: true,
          isDownloadable: true,
        },
      ],
    });
    expect(pickDirectAudioFallbackUrl(saavnWrapped)).toBe(
      'https://aac.saavncdn.com/kesariya_320.mp4'
    );

    const previewOnlyTrack = makeTrack('fb3_preview_only', 'No Roots', 'Alice Merton', {
      availableSources: [
        {
          provider: 'itunes',
          providerTrackId: 'it_1',
          streamUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/preview.m4a',
          quality: '30s Preview',
          format: 'm4a',
          isFullTrack: false,
          isDownloadable: false,
        },
        {
          provider: 'deezer',
          providerTrackId: 'dz_1',
          streamUrl: 'https://cdnt-preview.dzcdn.net/api/1/1/preview.mp3',
          quality: '30s Preview',
          format: 'mp3',
          isFullTrack: false,
          isDownloadable: false,
        },
      ],
    });
    expect(pickDirectAudioFallbackUrl(previewOnlyTrack)).toBe('');
  });

  it('picks Auto Radio next track deterministically aligned with index 0 while avoiding skipped and immediate-repeat artists', () => {
    const seed = makeTrack('seed', 'Tujhe Dekha To', 'Kumar Sanu');
    const c1 = makeTrack('1', 'Chura Ke Dil Mera', 'Kumar Sanu');
    const c2 = makeTrack('2', 'Pehla Nasha', 'Udit Narayan');
    const c3 = makeTrack('3', 'Tip Tip Barsa Paani', 'Alka Yagnik');

    // Skips c1 (same immediate artist as seed) and selects c2 deterministically
    const pick1 = selectNextInterestCandidate([c1, c2, c3], seed, {
      skippedArtistCounts: new Map([['uditnarayan', 1]]),
    });
    expect(pick1.nextSong?.id).toBe('3');

    // When c2 is not skipped and comes first with a distinct artist, index 0 is preserved consistently
    const pick2 = selectNextInterestCandidate([c2, c3, c1], seed, {});
    expect(pick2.nextSong?.id).toBe('2');
  });

  it('isolates 90s Bollywood, 90s English, and Sufi tracks cleanly from remakes and cross-genre pollution', () => {
    const ninetyHinSeed = makeTrack('s90', 'Pehla Nasha', 'Udit Narayan, Sadhana Sargam', {
      language: 'hindi',
      releaseDate: '1992-05-22',
    });
    const valid90sCand = makeTrack('c90', 'Tip Tip Barsa Paani', 'Alka Yagnik, Udit Narayan', {
      language: 'hindi',
      releaseDate: '1994-07-01',
    });
    const remakeCand = makeTrack('remake', 'Dilbar', 'Tanishk Bagchi, Neha Kakkar', {
      album: 'Satyameva Jayate',
      language: 'hindi',
      releaseDate: '2018-07-04',
    });
    const haryanviCand = makeTrack('har', 'Solid Body', 'Raju Punjabi', {
      language: 'haryanvi',
      genre: 'Haryanvi',
    });

    expect(classifyTrackVibe(ninetyHinSeed)).toBe('90s Bollywood');
    expect(areTracksTasteCompatible(ninetyHinSeed, valid90sCand)).toBe(true);
    expect(areTracksTasteCompatible(ninetyHinSeed, remakeCand)).toBe(false);
    expect(areTracksTasteCompatible(ninetyHinSeed, haryanviCand)).toBe(false);

    const ninetyEngSeed = makeTrack('e90', 'I Want It That Way', 'Backstreet Boys', {
      language: 'english',
      releaseDate: '1999-04-12',
    });
    const validEng90s = makeTrack('e90b', 'My Heart Will Go On', 'Celine Dion', {
      language: 'english',
      releaseDate: '1997-11-18',
    });
    expect(classifyTrackVibe(ninetyEngSeed)).toBe('90s English');
    expect(areTracksTasteCompatible(ninetyEngSeed, validEng90s)).toBe(true);
    expect(areTracksTasteCompatible(ninetyEngSeed, valid90sCand)).toBe(false);
  });

  it('never misclassifies secular film songs or artist names like Udit Narayan as Devotional', () => {
    const pehlaNashaNoMeta = makeTrack('pn', 'Pehla Nasha', 'Udit Narayan, Sadhana Sargam');
    const ramJaane = makeTrack('rj', 'Ram Jaane', 'Udit Narayan, Alka Yagnik');
    const radhaSong = makeTrack('rk', 'Radha Kaise Na Jale', 'Udit Narayan, Asha Bhosle');
    const realBhajan = makeTrack('bh', 'Hanuman Chalisa', 'Gulshan Kumar');
    const shivaBhajan = makeTrack('sb', 'Mera Bhola Hai Bhandari', 'Hansraj Raghuwanshi');

    expect(classifyTrackVibe(pehlaNashaNoMeta)).toBe('90s Bollywood');
    expect(classifyTrackVibe(ramJaane)).toBe('90s Bollywood');
    expect(classifyTrackVibe(radhaSong)).toBe('90s Bollywood');
    expect(classifyTrackVibe(realBhajan)).toBe('Devotional');
    expect(classifyTrackVibe(shivaBhajan)).toBe('Devotional');
  });

  it('prevents Hindi Sad/Romantic seeds from mixing Punjabi club or English/Party tracks, and isolates English Pop', () => {
    const sadHindi = makeTrack('sad1', 'Channa Mereya', 'Arijit Singh');
    const romHindi = makeTrack('rom1', 'Tum Hi Ho', 'Arijit Singh, Mithoon');
    const punjabiClub = makeTrack('pun1', 'Brown Munde', 'AP Dhillon');
    const partyTrack = makeTrack('pty1', 'Kala Chashma', 'Badshah, Neha Kakkar');
    const weeknd = makeTrack('wk1', 'Blinding Lights', 'The Weeknd');

    expect(classifyTrackVibe(sadHindi)).toBe('Sad');
    expect(areTracksTasteCompatible(sadHindi, romHindi)).toBe(true);
    expect(areTracksTasteCompatible(sadHindi, punjabiClub)).toBe(false);
    expect(areTracksTasteCompatible(sadHindi, partyTrack)).toBe(false);
    expect(areTracksTasteCompatible(weeknd, romHindi)).toBe(false);
    expect(areTracksTasteCompatible(weeknd, punjabiClub)).toBe(false);
  });
});

describe('computePerformanceProfileSettings render safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes performance profiles purely without synchronous CustomEvent side effects', () => {
    const dispatchSpy = typeof window !== 'undefined' ? vi.spyOn(window, 'dispatchEvent') : null;

    const visual = computePerformanceProfileSettings(DEFAULT_CUSTOMIZATION, 'visual_experience');
    expect(visual.performanceProfile).toBe('visual_experience');
    expect(visual.particleRainEnabled).toBe(true);
    expect(visual.reduceAnimations).toBe(false);

    const saver = computePerformanceProfileSettings(visual, 'battery_saver');
    expect(saver.performanceProfile).toBe('battery_saver');
    expect(saver.particleRainEnabled).toBe(false);
    expect(saver.reduceAnimations).toBe(true);

    if (dispatchSpy) {
      expect(dispatchSpy).not.toHaveBeenCalled();
    }
  });
});

