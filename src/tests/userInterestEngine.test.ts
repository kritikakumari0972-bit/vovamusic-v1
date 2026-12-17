import { describe, it, expect } from 'vitest';
import type { Track } from '../types/music';
import {
  createEmptyInterestProfile,
  decayScore,
  recordPlayEvent,
  recordExplicitFeedback,
  isTrackDismissed,
  buildInterestRequestPayload,
  rankAndSequenceRecommendations,
  pickPersonalizedRadioSeed,
  loadInterestProfile,
  saveInterestProfile,
  loadAutoPlayPreferences,
  saveAutoPlayPreferences,
  getTimeOfDaySlot,
} from '../services/player/userInterestEngine';

function makeTrack(overrides: Partial<Track> & { id: string; title: string; artist: string }): Track {
  return {
    durationSeconds: 220,
    artworkUrl: 'https://example.com/art.jpg',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [],
    ...overrides,
  };
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
}

describe('userInterestEngine', () => {
  it('applies 14-day exponential decay accurately', () => {
    const t0 = 1_700_000_000_000;
    const fourteenDays = 14 * 24 * 60 * 60 * 1000;
    expect(decayScore(10, t0, t0)).toBe(10);
    expect(decayScore(10, t0, t0 + fourteenDays)).toBeCloseTo(5, 3);
    expect(decayScore(10, t0, t0 + fourteenDays * 2)).toBeCloseTo(2.5, 3);
  });

  it('distinguishes completions from soft early skips and tracks time-of-day vibes', () => {
    const morningMs = new Date(2026, 5, 10, 9, 0, 0).getTime();
    expect(getTimeOfDaySlot(morningMs)).toBe('morning');

    const trackA = makeTrack({ id: '1', title: 'Kesariya', artist: 'Arijit Singh', genre: 'Romantic', language: 'hindi' });
    const trackB = makeTrack({ id: '2', title: 'Random Track', artist: 'Skip Artist', genre: 'Pop', language: 'hindi' });

    let profile = createEmptyInterestProfile(morningMs);
    profile = recordPlayEvent(profile, trackA, {
      listenedSec: 200,
      durationSec: 220,
      completed: true,
      nowMs: morningMs,
    });
    expect(profile.artists['arijitsingh'].score).toBeGreaterThan(2);
    expect(profile.artists['arijitsingh'].plays).toBe(1);
    expect(Object.keys(profile.timeOfDayVibes.morning).length).toBeGreaterThan(0);

    // Single early skip gives soft negative score, not huge cliff
    profile = recordPlayEvent(profile, trackB, {
      listenedSec: 6,
      durationSec: 200,
      completed: false,
      source: 'autoplay',
      nowMs: morningMs + 1000,
    });
    expect(profile.artists['skipartist'].skips).toBe(1);
    expect(profile.artists['skipartist'].score).toBeLessThan(0);
    expect(profile.artists['skipartist'].score).toBeGreaterThan(-2.5);

    // Repeated early skips deepen penalty
    profile = recordPlayEvent(profile, trackB, {
      listenedSec: 5,
      durationSec: 200,
      completed: false,
      source: 'autoplay',
      nowMs: morningMs + 2000,
    });
    expect(profile.artists['skipartist'].skips).toBe(2);
    expect(profile.artists['skipartist'].score).toBeLessThan(-2.5);
  });

  it('handles explicit like, dislike, undo_dislike, and dismiss_artist feedback', () => {
    const now = 1_700_000_000_000;
    const t = makeTrack({ id: 't1', title: 'Song One', artist: 'Artist One' });
    const tSameArtist = makeTrack({ id: 't2', title: 'Song Two', artist: 'Artist One' });

    let p = createEmptyInterestProfile(now);
    p = recordExplicitFeedback(p, t, 'dislike', now);
    expect(isTrackDismissed(p, t, now)).toBe(true);
    expect(isTrackDismissed(p, tSameArtist, now)).toBe(false);

    p = recordExplicitFeedback(p, t, 'undo_dislike', now + 100);
    expect(isTrackDismissed(p, t, now + 100)).toBe(false);

    p = recordExplicitFeedback(p, t, 'dismiss_artist', now + 200);
    expect(isTrackDismissed(p, t, now + 200)).toBe(true);
    expect(isTrackDismissed(p, tSameArtist, now + 200)).toBe(true);

    p = recordExplicitFeedback(p, t, 'like', now + 300);
    expect(isTrackDismissed(p, t, now + 300)).toBe(false);
    expect(isTrackDismissed(p, tSameArtist, now + 300)).toBe(false);
  });

  it('builds strict-vibe compatible request payloads and includes dislikedTitles & anchor', () => {
    const now = 1_700_000_000_000;
    const seed = makeTrack({
      id: 's1',
      title: 'Tip Tip Barsa Paani',
      artist: 'Udit Narayan',
      genre: '90s Bollywood',
      language: 'hindi',
    });
    const peer90s = makeTrack({
      id: 's2',
      title: 'Tujhe Dekha To',
      artist: 'Kumar Sanu',
      genre: '90s Bollywood',
      language: 'hindi',
    });
    const phonk = makeTrack({
      id: 's3',
      title: 'Murder In My Mind',
      artist: 'Kordhell',
      genre: 'Phonk',
      language: 'english',
    });
    const disliked = makeTrack({ id: 's4', title: 'Skip Me', artist: 'Someone' });
    const anchor = makeTrack({ id: 's5', title: 'Pehla Nasha', artist: 'Udit Narayan', genre: '90s Bollywood' });

    let p = createEmptyInterestProfile(now);
    p = recordExplicitFeedback(p, peer90s, 'like', now);
    p = recordExplicitFeedback(p, phonk, 'like', now);
    p = recordExplicitFeedback(p, disliked, 'dislike', now);

    const payload = buildInterestRequestPayload(p, seed, {
      mode: 'balanced',
      anchorTrack: anchor,
      nowMs: now,
    });
    expect(payload.tasteArtists).toContain('Kumar Sanu');
    expect(payload.tasteArtists).not.toContain('Kordhell');
    expect(payload.dislikedTitles).toContain('Skip Me');
    expect(payload.excludeTitles).toContain('Skip Me');
    expect(payload.anchorTitle).toBe('Pehla Nasha');
    expect(payload.mode).toBe('balanced');
  });

  it('re-ranks familiar vs discover modes, excludes dismissed tracks, spaces artists/albums, and adds reasons', () => {
    const now = 1_700_000_000_000;
    const seed = makeTrack({
      id: 'seed',
      title: 'Seed Song',
      artist: 'Seed Artist',
      album: 'Album Z',
      genre: 'Bollywood',
      language: 'hindi',
      bpm: 100,
    });
    const fav1 = makeTrack({
      id: 'f1',
      title: 'Fav One',
      artist: 'Favorite Singer',
      album: 'Fav Album',
      genre: 'Bollywood',
      language: 'hindi',
      bpm: 102,
    });
    const fav2 = makeTrack({
      id: 'f2',
      title: 'Fav Two',
      artist: 'Favorite Singer',
      album: 'Fav Album',
      genre: 'Bollywood',
      language: 'hindi',
      bpm: 104,
    });
    const fresh1 = makeTrack({
      id: 'n1',
      title: 'Fresh One',
      artist: 'New Voice',
      album: 'Album A',
      genre: 'Bollywood',
      language: 'hindi',
      bpm: 98,
      recommendationSource: 'related_artist',
    });
    const fresh2 = makeTrack({
      id: 'n2',
      title: 'Fresh Two',
      artist: 'Indie Duo',
      album: 'Album B',
      genre: 'Bollywood',
      language: 'hindi',
      bpm: 101,
      recommendationSource: 'related_artist',
    });
    const dismissed = makeTrack({
      id: 'd1',
      title: 'Hidden Song',
      artist: 'Other Artist',
      genre: 'Bollywood',
      language: 'hindi',
    });

    let p = createEmptyInterestProfile(now);
    for (let i = 0; i < 3; i++) {
      p = recordPlayEvent(p, fav1, { listenedSec: 210, durationSec: 220, completed: true, nowMs: now + i * 10 });
    }
    p = recordExplicitFeedback(p, dismissed, 'dislike', now);

    const pool = [fav1, fav2, fresh1, fresh2, dismissed];
    const familiar = rankAndSequenceRecommendations(pool, seed, p, { mode: 'familiar', nowMs: now + 100 });
    const discover = rankAndSequenceRecommendations(pool, seed, p, { mode: 'discover', nowMs: now + 100 });

    expect(familiar.some((t) => t.id === 'd1')).toBe(false);
    expect(discover.some((t) => t.id === 'd1')).toBe(false);
    expect(familiar[0].artist).toBe('Favorite Singer');
    expect(discover[0].artist).not.toBe('Favorite Singer');
    // Familiar shouldn't put two Fav Album / Favorite Singer tracks back-to-back at slots 0 and 1
    expect(familiar[1].artist).not.toBe('Favorite Singer');
    expect(familiar[1].album).not.toBe('Fav Album');
    // Every track gets a readable recommendation reason
    for (const t of [...familiar, ...discover]) {
      expect(typeof t.recommendationReason).toBe('string');
      expect((t.recommendationReason || '').length).toBeGreaterThanOrEqual(4);
    }
  });

  it('picks personalized radio seed avoiding dismissed tracks and persists profile/prefs cleanly', () => {
    const now = Date.now();
    const t1 = makeTrack({ id: 'p1', title: 'Beloved', artist: 'Top Artist' });
    const t2 = makeTrack({ id: 'p2', title: 'Dismissed', artist: 'Bad Artist' });
    let p = createEmptyInterestProfile(now);
    p = recordExplicitFeedback(p, t1, 'like', now);
    p = recordExplicitFeedback(p, t2, 'dislike', now);

    const picked = pickPersonalizedRadioSeed(p, [t2, t1], [], [], now);
    expect(picked?.id).toBe('p1');

    const storage = createMemoryStorage();
    saveInterestProfile(p, storage);
    const loaded = loadInterestProfile(storage);
    expect(loaded.artists['topartist'].score).toBeGreaterThan(3);
    expect(isTrackDismissed(loaded, t2, now)).toBe(true);

    saveAutoPlayPreferences({ enabled: false, mode: 'discover' }, storage);
    expect(loadAutoPlayPreferences(storage)).toEqual({ enabled: false, mode: 'discover' });
  });
});
