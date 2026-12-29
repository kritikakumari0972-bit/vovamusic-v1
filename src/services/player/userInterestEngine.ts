/**
 * Persistent User-Interest & Automatic Radio Engine.
 * Pure, deterministic taste modeling with exponential time-decay, session momentum,
 * skip vs. completion signals, explicit dislikes with expiry, energy-flow sequencing,
 * and concise human-readable match reasons.
 */

import { Track } from '../../types/music';
import {
  areTracksTasteCompatible,
  classifyTrackVibe,
  inferTrackLanguage,
  STRICT_ISOLATED_VIBES,
} from '../../utils/vibeClassifier';
import {
  normalizeAutoNextArtistKey,
  normalizeAutoNextTitleKey,
} from './autoNextResolver';

export type AutoPlayMode = 'familiar' | 'balanced' | 'discover';
export type TimeOfDaySlot = 'morning' | 'afternoon' | 'evening' | 'late_night';
export type ExplicitFeedbackAction =
  | 'like'
  | 'unlike'
  | 'dislike'
  | 'undo_dislike'
  | 'dismiss_artist'
  | 'playlist_add'
  | 'search_pick';

export interface AffinityEntry {
  label: string;
  score: number;
  updatedAt: number;
  plays: number;
  skips: number;
  vibe?: string;
  language?: string;
}

export interface DismissedEntry {
  key: string;
  label: string;
  expiresAt: number;
}

export interface InterestProfile {
  version: number;
  artists: Record<string, AffinityEntry>;
  tracks: Record<string, AffinityEntry>;
  vibes: Record<string, AffinityEntry>;
  languages: Record<string, AffinityEntry>;
  timeOfDayVibes: Record<TimeOfDaySlot, Record<string, number>>;
  recentPlayedTitles: string[];
  recentPlayedKeys: string[];
  sessionTracks: Array<{ title: string; artist: string; vibe?: string; language?: string }>;
  dismissedTracks: Record<string, DismissedEntry>;
  dismissedArtists: Record<string, DismissedEntry>;
  updatedAt: number;
}

export interface AutoPlayPreferences {
  enabled: boolean;
  mode: AutoPlayMode;
}

export interface InterestRequestPayload {
  trackTitle: string;
  artist: string;
  genre: string;
  language: string;
  seedTrackId: string;
  mode: AutoPlayMode;
  timeOfDay: TimeOfDaySlot;
  anchorTitle: string;
  anchorArtist: string;
  tasteArtists: string[];
  tasteGenres: string[];
  tasteTracks: string[];
  sessionTracks: string[];
  avoidArtists: string[];
  dislikedTitles: string[];
  excludeTitles: string[];
  sessionSeed: string;
  refresh?: boolean;
}

export const INTEREST_PROFILE_STORAGE_KEY = 'novamusic_user_interest_v1';
export const AUTOPLAY_PREFS_STORAGE_KEY = 'novamusic_autoplay_prefs_v1';

const PROFILE_VERSION = 1;
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const TRACK_DISMISS_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ARTIST_DISMISS_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

const MAX_ARTISTS = 80;
const MAX_TRACKS = 120;
const MAX_RECENT = 80;
const MAX_DISMISSED = 48;

const GENERIC_ARTIST_RE =
  /^(?:various artists?|unknown artist|official artist|t-?series|zee music|sony music|saregama|tips|yrf)$/i;

export function getTimeOfDaySlot(nowMs = Date.now()): TimeOfDaySlot {
  const hour = new Date(nowMs).getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'late_night';
}

export function createEmptyInterestProfile(nowMs = Date.now()): InterestProfile {
  return {
    version: PROFILE_VERSION,
    artists: {},
    tracks: {},
    vibes: {},
    languages: {},
    timeOfDayVibes: {
      morning: {},
      afternoon: {},
      evening: {},
      late_night: {},
    },
    recentPlayedTitles: [],
    recentPlayedKeys: [],
    sessionTracks: [],
    dismissedTracks: {},
    dismissedArtists: {},
    updatedAt: nowMs,
  };
}

export function getPrimaryArtistLabel(artist?: string): string {
  return (
    String(artist || '')
      .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
      ?.trim() || ''
  );
}

export function decayScore(score: number, updatedAt: number, nowMs = Date.now()): number {
  const age = Math.max(0, nowMs - (updatedAt || nowMs));
  if (age === 0 || !Number.isFinite(score)) return score || 0;
  const factor = Math.pow(0.5, age / HALF_LIFE_MS);
  return score * factor;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function upsertAffinity(
  map: Record<string, AffinityEntry>,
  key: string,
  label: string,
  delta: number,
  nowMs: number,
  extra?: { isPlay?: boolean; isSkip?: boolean; vibe?: string; language?: string }
): Record<string, AffinityEntry> {
  if (!key || !label) return map;
  const prev = map[key];
  const base = prev ? decayScore(prev.score, prev.updatedAt, nowMs) : 0;
  const nextScore = clamp(base + delta, -18, 40);
  return {
    ...map,
    [key]: {
      label: prev?.label || label,
      score: Number(nextScore.toFixed(3)),
      updatedAt: nowMs,
      plays: (prev?.plays || 0) + (extra?.isPlay ? 1 : 0),
      skips: (prev?.skips || 0) + (extra?.isSkip ? 1 : 0),
      vibe: extra?.vibe || prev?.vibe,
      language: extra?.language || prev?.language,
    },
  };
}

function trimAffinityMap(
  map: Record<string, AffinityEntry>,
  maxSize: number,
  nowMs: number
): Record<string, AffinityEntry> {
  const entries = Object.entries(map);
  if (entries.length <= maxSize) return map;
  entries.sort((a, b) => {
    const sa = Math.abs(decayScore(a[1].score, a[1].updatedAt, nowMs));
    const sb = Math.abs(decayScore(b[1].score, b[1].updatedAt, nowMs));
    return sb - sa;
  });
  return Object.fromEntries(entries.slice(0, maxSize));
}

export function pruneInterestProfile(profile: InterestProfile, nowMs = Date.now()): InterestProfile {
  const dismissedTracks: Record<string, DismissedEntry> = {};
  for (const [k, v] of Object.entries(profile.dismissedTracks || {})) {
    if (v && v.expiresAt > nowMs) dismissedTracks[k] = v;
  }
  const dismissedArtists: Record<string, DismissedEntry> = {};
  for (const [k, v] of Object.entries(profile.dismissedArtists || {})) {
    if (v && v.expiresAt > nowMs) dismissedArtists[k] = v;
  }

  const trimDismissed = (m: Record<string, DismissedEntry>) => {
    const list = Object.entries(m);
    if (list.length <= MAX_DISMISSED) return m;
    list.sort((a, b) => b[1].expiresAt - a[1].expiresAt);
    return Object.fromEntries(list.slice(0, MAX_DISMISSED));
  };

  return {
    ...profile,
    artists: trimAffinityMap(profile.artists || {}, MAX_ARTISTS, nowMs),
    tracks: trimAffinityMap(profile.tracks || {}, MAX_TRACKS, nowMs),
    vibes: trimAffinityMap(profile.vibes || {}, 32, nowMs),
    languages: trimAffinityMap(profile.languages || {}, 20, nowMs),
    recentPlayedTitles: (profile.recentPlayedTitles || []).slice(0, MAX_RECENT),
    recentPlayedKeys: (profile.recentPlayedKeys || []).slice(0, MAX_RECENT * 2),
    sessionTracks: (profile.sessionTracks || []).slice(0, 10),
    dismissedTracks: trimDismissed(dismissedTracks),
    dismissedArtists: trimDismissed(dismissedArtists),
    updatedAt: nowMs,
  };
}

export function recordTrackStarted(
  profile: InterestProfile,
  track: Track,
  source: 'search' | 'queue' | 'autoplay' | 'default' = 'default',
  nowMs = Date.now()
): InterestProfile {
  if (!track || !track.title) return profile;
  const titleKey = normalizeAutoNextTitleKey(track.title);
  const artistLabel = getPrimaryArtistLabel(track.artist);
  const vibe = classifyTrackVibe(track) || undefined;
  const language = inferTrackLanguage(track) || track.language?.toLowerCase() || undefined;

  const nextTitles = [
    track.title.trim(),
    ...profile.recentPlayedTitles.filter((t) => normalizeAutoNextTitleKey(t) !== titleKey),
  ].slice(0, MAX_RECENT);

  const nextKeys = [
    ...(track.id ? [track.id] : []),
    ...(titleKey ? [titleKey] : []),
    ...profile.recentPlayedKeys.filter((k) => k !== track.id && k !== titleKey),
  ].slice(0, MAX_RECENT * 2);

  const nextSession = [
    { title: track.title.trim(), artist: artistLabel || track.artist, vibe, language },
    ...profile.sessionTracks.filter((s) => normalizeAutoNextTitleKey(s.title) !== titleKey),
  ].slice(0, 8);

  let nextProfile: InterestProfile = {
    ...profile,
    recentPlayedTitles: nextTitles,
    recentPlayedKeys: nextKeys,
    sessionTracks: nextSession,
    updatedAt: nowMs,
  };

  if (source === 'search') {
    nextProfile = recordExplicitFeedback(nextProfile, track, 'search_pick', nowMs);
  }
  return nextProfile;
}

export function recordPlayEvent(
  profile: InterestProfile,
  track: Track,
  event: {
    listenedSec: number;
    durationSec: number;
    completed: boolean;
    source?: 'search' | 'queue' | 'autoplay' | 'default';
    nowMs?: number;
  }
): InterestProfile {
  if (!track || !track.title) return profile;
  const nowMs = event.nowMs ?? Date.now();
  const dur = Math.max(event.durationSec || track.durationSeconds || 180, 30);
  const ratio = clamp((event.listenedSec || 0) / dur, 0, 1);

  const artistLabel = getPrimaryArtistLabel(track.artist);
  const artistKey = normalizeAutoNextArtistKey(track.artist);
  const titleKey = normalizeAutoNextTitleKey(track.title);
  const vibe = classifyTrackVibe(track) || undefined;
  const vibeKey = vibe ? vibe.toLowerCase() : '';
  const language = (inferTrackLanguage(track) || track.language || '').trim().toLowerCase();

  let artistDelta = 0;
  let trackDelta = 0;
  let vibeDelta = 0;
  let isPlay = false;
  let isSkip = false;

  const isValidArtist = Boolean(artistKey && artistLabel.length >= 2 && !GENERIC_ARTIST_RE.test(artistLabel));
  const wasPriorPlayed = Boolean(titleKey && (profile.tracks[titleKey]?.plays || 0) >= 1);

  if (event.completed || ratio >= 0.72 || event.listenedSec >= 90) {
    isPlay = true;
    artistDelta = wasPriorPlayed ? 3.2 : 2.5;
    trackDelta = wasPriorPlayed ? 3.8 : 3.0;
    vibeDelta = 1.6;
  } else if (ratio >= 0.4 || event.listenedSec >= 40) {
    isPlay = true;
    artistDelta = 1.3;
    trackDelta = 1.5;
    vibeDelta = 0.8;
  } else if (
    !event.completed &&
    dur >= 45 &&
    event.listenedSec < 22 &&
    (event.listenedSec >= 1.5 || event.source === 'autoplay')
  ) {
    // Soft penalty on a single early skip; repeated skips accumulate cleanly
    isSkip = true;
    artistDelta = event.source === 'autoplay' ? -1.4 : -0.8;
    trackDelta = -2.2;
    vibeDelta = -0.35;
  } else {
    return profile;
  }

  let nextArtists = profile.artists;
  let nextTracks = profile.tracks;
  let nextVibes = profile.vibes;
  let nextLanguages = profile.languages;
  const nextTod = {
    morning: { ...profile.timeOfDayVibes.morning },
    afternoon: { ...profile.timeOfDayVibes.afternoon },
    evening: { ...profile.timeOfDayVibes.evening },
    late_night: { ...profile.timeOfDayVibes.late_night },
  };

  if (isValidArtist) {
    nextArtists = upsertAffinity(nextArtists, artistKey, artistLabel, artistDelta, nowMs, {
      isPlay,
      isSkip,
      vibe,
      language,
    });
  }
  if (titleKey) {
    nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), trackDelta, nowMs, {
      isPlay,
      isSkip,
      vibe,
      language,
    });
  }
  if (vibeKey && vibe) {
    nextVibes = upsertAffinity(nextVibes, vibeKey, vibe, vibeDelta, nowMs, { isPlay, isSkip });
    if (isPlay) {
      const slot = getTimeOfDaySlot(nowMs);
      nextTod[slot][vibe] = Number(clamp((nextTod[slot][vibe] || 0) + vibeDelta, 0, 25).toFixed(2));
    }
  }
  if (language) {
    nextLanguages = upsertAffinity(nextLanguages, language, language, vibeDelta * 0.8, nowMs, {
      isPlay,
      isSkip,
    });
  }

  return pruneInterestProfile(
    {
      ...profile,
      artists: nextArtists,
      tracks: nextTracks,
      vibes: nextVibes,
      languages: nextLanguages,
      timeOfDayVibes: nextTod,
      updatedAt: nowMs,
    },
    nowMs
  );
}

export function recordExplicitFeedback(
  profile: InterestProfile,
  track: Track,
  action: ExplicitFeedbackAction,
  nowMs = Date.now()
): InterestProfile {
  if (!track || !track.title) return profile;
  const artistLabel = getPrimaryArtistLabel(track.artist);
  const artistKey = normalizeAutoNextArtistKey(track.artist);
  const titleKey = normalizeAutoNextTitleKey(track.title);
  const vibe = classifyTrackVibe(track) || undefined;
  const vibeKey = vibe ? vibe.toLowerCase() : '';
  const language = (inferTrackLanguage(track) || track.language || '').trim().toLowerCase();
  const isValidArtist = Boolean(artistKey && artistLabel.length >= 2 && !GENERIC_ARTIST_RE.test(artistLabel));

  let nextArtists = profile.artists;
  let nextTracks = profile.tracks;
  let nextVibes = profile.vibes;
  const nextDismissedTracks = { ...profile.dismissedTracks };
  const nextDismissedArtists = { ...profile.dismissedArtists };

  switch (action) {
    case 'like':
      if (isValidArtist) {
        nextArtists = upsertAffinity(nextArtists, artistKey, artistLabel, 4.5, nowMs, { vibe, language });
        delete nextDismissedArtists[artistKey];
      }
      if (titleKey) {
        nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), 6, nowMs, { vibe, language });
        delete nextDismissedTracks[titleKey];
      }
      if (vibeKey && vibe) {
        nextVibes = upsertAffinity(nextVibes, vibeKey, vibe, 2, nowMs);
      }
      break;
    case 'unlike':
      if (titleKey) {
        nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), -3, nowMs);
      }
      break;
    case 'playlist_add':
      if (isValidArtist) {
        nextArtists = upsertAffinity(nextArtists, artistKey, artistLabel, 3.0, nowMs, { vibe, language });
      }
      if (titleKey) {
        nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), 4.0, nowMs, { vibe, language });
      }
      break;
    case 'search_pick':
      if (isValidArtist) {
        nextArtists = upsertAffinity(nextArtists, artistKey, artistLabel, 1.8, nowMs, { vibe, language });
      }
      if (titleKey) {
        nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), 2.0, nowMs, { vibe, language });
      }
      if (vibeKey && vibe) {
        nextVibes = upsertAffinity(nextVibes, vibeKey, vibe, 0.9, nowMs);
      }
      break;
    case 'dislike':
      if (titleKey) {
        nextDismissedTracks[titleKey] = {
          key: titleKey,
          label: track.title.trim(),
          expiresAt: nowMs + TRACK_DISMISS_TTL_MS,
        };
        nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), -8, nowMs, { isSkip: true });
      }
      if (isValidArtist) {
        nextArtists = upsertAffinity(nextArtists, artistKey, artistLabel, -1.6, nowMs);
      }
      break;
    case 'undo_dislike':
      if (titleKey) {
        delete nextDismissedTracks[titleKey];
        nextTracks = upsertAffinity(nextTracks, titleKey, track.title.trim(), 6, nowMs);
      }
      if (isValidArtist) {
        delete nextDismissedArtists[artistKey];
      }
      break;
    case 'dismiss_artist':
      if (isValidArtist) {
        nextDismissedArtists[artistKey] = {
          key: artistKey,
          label: artistLabel,
          expiresAt: nowMs + ARTIST_DISMISS_TTL_MS,
        };
        nextArtists = upsertAffinity(nextArtists, artistKey, artistLabel, -8, nowMs, { isSkip: true });
      }
      if (titleKey) {
        nextDismissedTracks[titleKey] = {
          key: titleKey,
          label: track.title.trim(),
          expiresAt: nowMs + TRACK_DISMISS_TTL_MS,
        };
      }
      break;
  }

  return pruneInterestProfile(
    {
      ...profile,
      artists: nextArtists,
      tracks: nextTracks,
      vibes: nextVibes,
      dismissedTracks: nextDismissedTracks,
      dismissedArtists: nextDismissedArtists,
      updatedAt: nowMs,
    },
    nowMs
  );
}

export function isTrackDismissed(
  profile: InterestProfile,
  track: Track,
  nowMs = Date.now()
): boolean {
  if (!track) return false;
  const titleKey = normalizeAutoNextTitleKey(track.title);
  if (titleKey && profile.dismissedTracks[titleKey]?.expiresAt > nowMs) return true;
  const artistKey = normalizeAutoNextArtistKey(track.artist);
  if (artistKey && profile.dismissedArtists[artistKey]?.expiresAt > nowMs) return true;
  return false;
}

export function getDismissedKeysSet(profile: InterestProfile, nowMs = Date.now()): Set<string> {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(profile.dismissedTracks || {})) {
    if (v && v.expiresAt > nowMs) out.add(k);
  }
  return out;
}

export function getAvoidArtistKeysSet(
  profile: InterestProfile,
  seedArtistKey = '',
  nowMs = Date.now()
): Set<string> {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(profile.dismissedArtists || {})) {
    if (v && v.expiresAt > nowMs && k !== seedArtistKey) out.add(k);
  }
  for (const [k, entry] of Object.entries(profile.artists || {})) {
    if (k === seedArtistKey) continue;
    const decayed = decayScore(entry.score, entry.updatedAt, nowMs);
    if (decayed <= -2.5 || (entry.skips >= 2 && entry.plays === 0)) {
      out.add(k);
    }
  }
  return out;
}

/**
 * Estimates normalized track energy (0 = calm/ambient, 1 = high-energy dance/phonk)
 * for smooth radio sequencing.
 */
export function estimateTrackEnergy(track: Track | null | undefined): number {
  if (!track) return 0.5;
  if (typeof track.bpm === 'number' && track.bpm >= 50 && track.bpm <= 200) {
    return clamp((track.bpm - 60) / 110, 0.08, 0.98);
  }
  const vibe = classifyTrackVibe(track) || '';
  const meta = `${track.title || ''} ${track.genre || ''} ${track.album || ''}`.toLowerCase();
  if (vibe === 'Phonk') return 0.92;
  if (vibe === 'Party') return 0.86;
  if (vibe === 'Motivational') return 0.84;
  if (vibe === 'Electronic') return 0.8;
  if (vibe === 'Punjabi' || vibe === 'Haryanvi') return 0.72;
  if (vibe === 'Hip-Hop' || vibe === 'Rock' || vibe === 'Anime' || vibe === 'K-Pop') return 0.7;
  if (vibe === 'Pop') return 0.65;
  if (vibe === 'Bollywood' || vibe === 'South Indian') return 0.56;
  if (vibe === '90s Bollywood' || vibe === '90s English') return 0.48;
  if (vibe === 'Romantic') return 0.42;
  if (vibe === 'Sufi') return 0.36;
  if (vibe === 'Sad') return 0.28;
  if (vibe === 'Chill') return 0.25;
  if (vibe === 'Devotional') return 0.22;
  if (/\b(remix|dance|club|party|workout|bass|dj|trap)\b/.test(meta)) return 0.82;
  if (/\b(lofi|lo-fi|acoustic|unplugged|sleep|calm|sad|piano|ballad)\b/.test(meta)) return 0.26;
  return 0.52;
}

function buildTrackMatchReason(
  candidate: Track,
  seedTrack: Track | null | undefined,
  profile: InterestProfile,
  mode: AutoPlayMode,
  slot: TimeOfDaySlot,
  nowMs: number,
  skipServerReason = false
): string {
  // Preserve explicit curated server reason (e.g. from AI or Deezer related graph) when already crisp and not repeated too often
  if (!skipServerReason && candidate.recommendationReason && candidate.recommendationReason.trim().length >= 4) {
    return candidate.recommendationReason.trim();
  }

  const candArtist = getPrimaryArtistLabel(candidate.artist);
  const candArtistKey = normalizeAutoNextArtistKey(candidate.artist);
  const seedArtist = getPrimaryArtistLabel(seedTrack?.artist);
  const seedArtistKey = normalizeAutoNextArtistKey(seedTrack?.artist);
  const candVibe = classifyTrackVibe(candidate);
  const seedVibe = classifyTrackVibe(seedTrack);

  if (seedArtistKey && candArtistKey === seedArtistKey && candArtist) {
    return `More from ${candArtist}`;
  }

  const artistAff = candArtistKey ? profile.artists[candArtistKey] : undefined;
  const decayedArtist = artistAff ? decayScore(artistAff.score, artistAff.updatedAt, nowMs) : 0;
  if (decayedArtist >= 3.2 && candArtist) {
    return `Because you like ${candArtist}`;
  }

  if (
    seedTrack?.album &&
    candidate.album &&
    normalizeAutoNextTitleKey(seedTrack.album) === normalizeAutoNextTitleKey(candidate.album)
  ) {
    return `From ${seedTrack.album}`;
  }

  if (mode === 'discover' && decayedArtist < 0.8 && candVibe) {
    return `Fresh ${candVibe} pick`;
  }

  const todScore = candVibe ? profile.timeOfDayVibes[slot]?.[candVibe] || 0 : 0;
  if (todScore >= 3.5 && candVibe) {
    const slotLabel =
      slot === 'morning'
        ? 'morning'
        : slot === 'afternoon'
        ? 'afternoon'
        : slot === 'evening'
        ? 'evening'
        : 'late-night';
    return `Fits your ${slotLabel} vibe`;
  }

  if (seedVibe && candVibe === seedVibe && seedVibe !== 'Bollywood') {
    return `Same ${seedVibe} vibe`;
  }

  if (seedArtist && candidate.recommendationSource === 'related_artist') {
    return `Similar to ${seedArtist}`;
  }

  if (seedTrack?.title) {
    const shortSeed = seedTrack.title.replace(/\s*[\(\[][^)\]]*[\)\]]/g, '').trim().slice(0, 28);
    if (shortSeed) return `Similar to ${shortSeed}`;
  }

  return candVibe ? `${candVibe} pick` : 'Picked for you';
}

/**
 * Re-ranks and sequences recommendations using the listener's persisted taste profile,
 * active AutoPlayMode, smooth energy-flow transitions, and strict artist/album spacing.
 */
export function rankAndSequenceRecommendations(
  candidates: Track[],
  seedTrack: Track | null | undefined,
  profile: InterestProfile,
  options?: {
    mode?: AutoPlayMode;
    nowMs?: number;
    recentArtistKeys?: string[];
  }
): Track[] {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const mode = options?.mode ?? 'balanced';
  const nowMs = options?.nowMs ?? Date.now();
  const slot = getTimeOfDaySlot(nowMs);
  const seedArtistKey = normalizeAutoNextArtistKey(seedTrack?.artist);
  const seedTitleKey = normalizeAutoNextTitleKey(seedTrack?.title);
  const seedVibe = classifyTrackVibe(seedTrack);
  const seedEnergy = estimateTrackEnergy(seedTrack);
  const recentArtistSet = new Set((options?.recentArtistKeys || []).slice(0, 2));

  // Filter out explicitly dismissed tracks/artists and exact seed duplicates
  const filtered: Track[] = [];
  const seen = new Set<string>();
  for (const t of candidates) {
    if (!t || !t.id || !t.title) continue;
    const tk = normalizeAutoNextTitleKey(t.title);
    if (seedTrack?.id && t.id === seedTrack.id) continue;
    if (seedTitleKey && tk && tk === seedTitleKey) continue;
    if (seen.has(t.id) || (tk && seen.has(tk))) continue;
    if (isTrackDismissed(profile, t, nowMs)) continue;
    seen.add(t.id);
    if (tk) seen.add(tk);
    filtered.push(t);
  }

  if (filtered.length === 0) return [];

  const scored = filtered.map((track, idx) => {
    const aKey = normalizeAutoNextArtistKey(track.artist);
    const tKey = normalizeAutoNextTitleKey(track.title);
    const vibe = classifyTrackVibe(track);
    const artistAff = aKey ? profile.artists[aKey] : undefined;
    const trackAff = tKey ? profile.tracks[tKey] : undefined;
    const artistScore = artistAff ? decayScore(artistAff.score, artistAff.updatedAt, nowMs) : 0;
    const trackScore = trackAff ? decayScore(trackAff.score, trackAff.updatedAt, nowMs) : 0;
    const todBoost = vibe ? Math.min(8, (profile.timeOfDayVibes[slot]?.[vibe] || 0) * 1.1) : 0;

    // Start with subtle preference for server's initial ordering (quality & graph rank)
    let score = Math.max(0, 40 - idx * 1.2);

    if (seedVibe && vibe === seedVibe) score += 26;
    else if (
      (seedVibe === 'Sad' && (vibe === 'Party' || vibe === 'Motivational' || vibe === 'Devotional')) ||
      (seedVibe === 'Party' && (vibe === 'Sad' || vibe === 'Devotional' || vibe === 'Chill')) ||
      (seedVibe === 'Chill' && (vibe === 'Party' || vibe === 'Phonk' || vibe === 'Motivational'))
    ) {
      score -= 28;
    } else if (seedTrack && areTracksTasteCompatible(seedTrack, track)) {
      score += 10;
    }

    if (track.recommendationSource === 'related_artist' || track.recommendationSource === 'graph') {
      score += mode === 'familiar' ? 0 : mode === 'discover' ? 14 : 6;
    } else if (track.recommendationSource === 'ai') {
      score += 14;
    }

    if (mode === 'familiar') {
      score += clamp(artistScore * 5.2, -35, 55);
      score += clamp(trackScore * 3.0, -30, 30);
      if (seedArtistKey && aKey === seedArtistKey) score += 14;
    } else if (mode === 'discover') {
      // Reward fresh, unheard artists and penalize over-played heavy favorites
      if (artistScore <= 0.5 && (artistAff?.plays || 0) === 0) score += 28;
      else if (artistScore > 2.5) score -= clamp(artistScore * 3.8, 0, 38);
      if ((trackAff?.plays || 0) === 0) score += 10;
      else score -= 18;
      if (seedArtistKey && aKey === seedArtistKey) score -= 22;
      if (artistScore < -1) score += artistScore * 6;
    } else {
      // Balanced: reward taste alignment moderately while keeping room for fresh related artists
      score += clamp(artistScore * 2.6, -32, 28);
      score += clamp(trackScore * 1.2, -28, 12);
      if (artistScore === 0 && track.recommendationSource === 'related_artist') score += 10;
    }

    // Soft penalty for artists with a single skip (not yet hard-banned)
    if (artistAff && artistAff.skips >= 1 && artistAff.plays === 0 && aKey !== seedArtistKey) {
      score -= 14 * Math.min(3, artistAff.skips);
    }

    // Avoid immediate repeat of current or just-played artist at slot 0
    if (seedArtistKey && aKey === seedArtistKey) score -= 10;
    if (recentArtistSet.has(aKey)) score -= 8;

    score += todBoost;

    return {
      track,
      baseScore: score,
      energy: estimateTrackEnergy(track),
      artistKey: aKey,
      albumKey: normalizeAutoNextTitleKey(track.album || ''),
    };
  });

  // Greedy sequence with energy-flow continuity + artist spacing (gap >= 2) + album spacing
  const remaining = [...scored];
  const sequenced: Track[] = [];
  let prevEnergy = seedEnergy;
  const recentOutArtists: string[] = seedArtistKey ? [seedArtistKey] : [];
  let prevAlbumKey = normalizeAutoNextTitleKey(seedTrack?.album || '');
  const artistCounts = new Map<string, number>();
  const serverReasonCounts = new Map<string, number>();
  const maxPerArtist = mode === 'discover' ? 1 : mode === 'familiar' ? 3 : 2;

  while (remaining.length > 0 && sequenced.length < 24) {
    let bestIdx = 0;
    let bestVal = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i];
      let val = item.baseScore;
      const count = item.artistKey ? artistCounts.get(item.artistKey) || 0 : 0;

      if (item.artistKey && count >= maxPerArtist) val -= 55;
      if (item.artistKey && recentOutArtists.slice(-2).includes(item.artistKey)) val -= 34;
      if (item.albumKey && prevAlbumKey && item.albumKey === prevAlbumKey) val -= 24;

      // Smooth energy transition penalty
      const energyDiff = Math.abs(item.energy - prevEnergy);
      val -= energyDiff * (mode === 'discover' ? 10 : 18);

      if (val > bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    const rawSrvReason = (picked.track.recommendationReason || '').trim().toLowerCase();
    const skipServerReason = Boolean(rawSrvReason && (serverReasonCounts.get(rawSrvReason) || 0) >= 2);
    if (rawSrvReason && !skipServerReason) {
      serverReasonCounts.set(rawSrvReason, (serverReasonCounts.get(rawSrvReason) || 0) + 1);
    }
    const reason = buildTrackMatchReason(picked.track, seedTrack, profile, mode, slot, nowMs, skipServerReason);
    sequenced.push({
      ...picked.track,
      recommendationReason: reason,
    });
    prevEnergy = picked.energy;
    if (picked.artistKey) {
      recentOutArtists.push(picked.artistKey);
      artistCounts.set(picked.artistKey, (artistCounts.get(picked.artistKey) || 0) + 1);
    }
    if (picked.albumKey) prevAlbumKey = picked.albumKey;
  }

  return sequenced;
}

function isArtistEntryCompatibleWithSeed(
  entry: AffinityEntry,
  seedTrack: Track | null | undefined
): boolean {
  if (!seedTrack) return true;
  const seedVibe = classifyTrackVibe(seedTrack);
  if (!seedVibe) return true;
  if (STRICT_ISOLATED_VIBES.has(seedVibe)) {
    // Allow personalized taste even on strict vibes when the stored artist shares the exact strict vibe!
    return Boolean(entry.vibe && entry.vibe === seedVibe);
  }
  if (entry.vibe && STRICT_ISOLATED_VIBES.has(entry.vibe as Parameters<typeof STRICT_ISOLATED_VIBES.has>[0])) {
    return false;
  }
  const seedLang = inferTrackLanguage(seedTrack);
  if (seedLang && entry.language && seedLang !== entry.language) {
    const allowedPair =
      (seedLang === 'hindi' && entry.language === 'punjabi') ||
      (seedLang === 'punjabi' && entry.language === 'hindi');
    if (!allowedPair) return false;
  }
  return true;
}

export function buildInterestRequestPayload(
  profile: InterestProfile,
  seedTrack: Track,
  options: {
    mode: AutoPlayMode;
    anchorTrack?: Track | null;
    queueTracks?: Track[];
    extraTasteArtists?: Array<{ name: string; weight: number }>;
    extraTasteGenres?: Array<{ name: string; weight: number }>;
    extraTasteTracks?: string[];
    extraAvoidArtistKeys?: string[];
    forceRefresh?: boolean;
    nowMs?: number;
  }
): InterestRequestPayload {
  const nowMs = options.nowMs ?? Date.now();
  const seedArtistKey = normalizeAutoNextArtistKey(seedTrack.artist);
  const avoidSet = getAvoidArtistKeysSet(profile, seedArtistKey, nowMs);
  for (const k of options.extraAvoidArtistKeys || []) {
    if (k && k !== seedArtistKey) avoidSet.add(k);
  }

  const artistWeights = new Map<string, number>();
  const addArtist = (name: string, weight: number) => {
    const clean = getPrimaryArtistLabel(name);
    if (!clean || clean.length < 2 || GENERIC_ARTIST_RE.test(clean)) return;
    const key = normalizeAutoNextArtistKey(clean);
    if (!key || avoidSet.has(key)) return;
    artistWeights.set(clean, (artistWeights.get(clean) || 0) + weight);
  };

  if (seedTrack.artist) addArtist(seedTrack.artist, options.mode === 'discover' ? 1 : 2.5);

  for (const entry of Object.values(profile.artists || {})) {
    if (!isArtistEntryCompatibleWithSeed(entry, seedTrack)) continue;
    const decayed = decayScore(entry.score, entry.updatedAt, nowMs);
    if (decayed > 0.4) {
      addArtist(entry.label, decayed * (options.mode === 'familiar' ? 2.2 : 1.3));
    }
  }
  for (const extra of options.extraTasteArtists || []) {
    if (extra.weight > 0) addArtist(extra.name, extra.weight);
  }

  const tasteArtists = Array.from(artistWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 8);

  const genreWeights = new Map<string, number>();
  const addGenre = (g: string, w: number) => {
    const clean = String(g || '')
      .replace(/\s*flow$/i, '')
      .replace(/\s*·\s*personalized$/i, '')
      .trim();
    if (!clean || clean.length < 2 || /^music$/i.test(clean)) return;
    genreWeights.set(clean, (genreWeights.get(clean) || 0) + w);
  };
  const activeVibe = classifyTrackVibe(seedTrack);
  if (seedTrack.genre) addGenre(seedTrack.genre, 2);
  if (activeVibe) addGenre(activeVibe, 2.5);
  for (const extra of options.extraTasteGenres || []) {
    addGenre(extra.name, extra.weight);
  }

  const tasteTrackSet = new Set<string>();
  for (const st of profile.sessionTracks.slice(0, 5)) {
    if (!st.title || normalizeAutoNextTitleKey(st.title) === normalizeAutoNextTitleKey(seedTrack.title)) continue;
    if (activeVibe && STRICT_ISOLATED_VIBES.has(activeVibe) && st.vibe !== activeVibe) continue;
    tasteTrackSet.add(st.title);
  }
  for (const tt of options.extraTasteTracks || []) {
    if (tt && tt.trim()) tasteTrackSet.add(tt.trim());
  }

  const sessionTracks = profile.sessionTracks
    .slice(0, 5)
    .map((s) => (s.artist ? `${s.title} - ${s.artist}` : s.title))
    .filter(Boolean);

  const dislikedTitles = Object.values(profile.dismissedTracks || {})
    .filter((d) => d && d.expiresAt > nowMs && d.label)
    .map((d) => d.label)
    .slice(0, 40);

  const excludeSet = new Set<string>(profile.recentPlayedTitles.slice(0, 60));
  for (const qt of options.queueTracks || []) {
    if (qt?.title) excludeSet.add(qt.title.trim());
  }
  for (const dt of dislikedTitles) excludeSet.add(dt);
  if (seedTrack.title) excludeSet.add(seedTrack.title.trim());

  const anchor = options.anchorTrack;
  const resolvedGenre =
    String(seedTrack.genre || '').replace(/\s*flow$/i, '').trim() || activeVibe || '';

  return {
    trackTitle: seedTrack.title || '',
    artist: seedTrack.artist || '',
    genre: resolvedGenre,
    language: seedTrack.language || inferTrackLanguage(seedTrack) || '',
    seedTrackId: seedTrack.id || '',
    mode: options.mode,
    timeOfDay: getTimeOfDaySlot(nowMs),
    anchorTitle: anchor && anchor.id !== seedTrack.id ? anchor.title || '' : '',
    anchorArtist: anchor && anchor.id !== seedTrack.id ? anchor.artist || '' : '',
    tasteArtists,
    tasteGenres: Array.from(genreWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([g]) => g)
      .slice(0, 4),
    tasteTracks: Array.from(tasteTrackSet).slice(0, 10),
    sessionTracks,
    avoidArtists: Array.from(avoidSet).slice(0, 14),
    dislikedTitles,
    excludeTitles: Array.from(excludeSet).slice(0, 75),
    sessionSeed: `${nowMs}-${Math.random().toString(36).slice(2, 8)}`,
    ...(options.forceRefresh ? { refresh: true } : {}),
  };
}

export function pickPersonalizedRadioSeed(
  profile: InterestProfile,
  favorites: Track[],
  history: Track[],
  feedTracks: Track[],
  nowMs = Date.now()
): Track | null {
  const pool = [...favorites, ...history, ...feedTracks].filter(
    (t) => t && t.id && t.title && !isTrackDismissed(profile, t, nowMs)
  );
  if (pool.length === 0) return null;

  const slot = getTimeOfDaySlot(nowMs);
  const recentTop = new Set(profile.recentPlayedTitles.slice(0, 5).map((t) => normalizeAutoNextTitleKey(t)));
  const seen = new Set<string>();
  const ranked: Array<{ track: Track; score: number }> = [];

  for (const track of pool) {
    const tk = normalizeAutoNextTitleKey(track.title);
    if (seen.has(track.id) || (tk && seen.has(tk))) continue;
    seen.add(track.id);
    if (tk) seen.add(tk);

    const aKey = normalizeAutoNextArtistKey(track.artist);
    const vibe = classifyTrackVibe(track);
    const aEntry = aKey ? profile.artists[aKey] : undefined;
    const tEntry = tk ? profile.tracks[tk] : undefined;

    let s = 10;
    if (aEntry) s += decayScore(aEntry.score, aEntry.updatedAt, nowMs) * 4;
    if (tEntry) s += decayScore(tEntry.score, tEntry.updatedAt, nowMs) * 2.5;
    if (vibe && profile.timeOfDayVibes[slot]?.[vibe]) {
      s += profile.timeOfDayVibes[slot][vibe] * 2;
    }
    if (favorites.some((f) => f.id === track.id)) s += 12;
    if (tk && recentTop.has(tk)) s -= 15; // Prefer fresh seed over the exact song just heard
    ranked.push({ track, score: s });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked[0]?.track || pool[0];
}

export function buildTasteSummary(
  profile: InterestProfile,
  nowMs = Date.now()
): { topArtists: string[]; topVibe: string | null } {
  const topArtists = Object.values(profile.artists || {})
    .map((e) => ({ label: e.label, score: decayScore(e.score, e.updatedAt, nowMs) }))
    .filter((e) => e.score > 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((e) => e.label);

  const topVibe =
    Object.values(profile.vibes || {})
      .map((e) => ({ label: e.label, score: decayScore(e.score, e.updatedAt, nowMs) }))
      .filter((e) => e.score > 1)
      .sort((a, b) => b.score - a.score)[0]?.label || null;

  return { topArtists, topVibe };
}

// ============================================================================
// Safe localStorage persistence helpers (no-op gracefully when unavailable)
// ============================================================================

export function loadInterestProfile(storage?: Pick<Storage, 'getItem'> | null): InterestProfile {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return createEmptyInterestProfile();
    const raw = store.getItem(INTEREST_PROFILE_STORAGE_KEY);
    if (!raw) return createEmptyInterestProfile();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== PROFILE_VERSION) {
      return createEmptyInterestProfile();
    }
    const base = createEmptyInterestProfile();
    return pruneInterestProfile({
      ...base,
      ...parsed,
      timeOfDayVibes: {
        ...base.timeOfDayVibes,
        ...(parsed.timeOfDayVibes || {}),
      },
      // Session tracks start fresh per browser tab load, while long-term tastes & recent plays persist
      sessionTracks: [],
    });
  } catch {
    return createEmptyInterestProfile();
  }
}

export function saveInterestProfile(
  profile: InterestProfile,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    const pruned = pruneInterestProfile(profile);
    store.setItem(INTEREST_PROFILE_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function loadAutoPlayPreferences(
  storage?: Pick<Storage, 'getItem'> | null
): AutoPlayPreferences {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return { enabled: true, mode: 'balanced' };
    const raw = store.getItem(AUTOPLAY_PREFS_STORAGE_KEY);
    if (!raw) return { enabled: true, mode: 'balanced' };
    const parsed = JSON.parse(raw);
    const mode: AutoPlayMode =
      parsed?.mode === 'familiar' || parsed?.mode === 'discover' ? parsed.mode : 'balanced';
    return {
      enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : true,
      mode,
    };
  } catch {
    return { enabled: true, mode: 'balanced' };
  }
}

export function saveAutoPlayPreferences(
  prefs: AutoPlayPreferences,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    store.setItem(AUTOPLAY_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}
