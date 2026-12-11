import { AnalyticsListenEvent } from '../storage/indexedDbService';

export type AnalyticsRange = 'daily' | 'weekly' | 'monthly' | 'all';

export interface RankedStatItem {
  name: string;
  subtitle?: string;
  plays: number;
  minutes: number;
}

export interface AnalyticsMilestone {
  id: string;
  label: string;
  achieved: boolean;
  progressText: string;
}

export interface ListeningAnalyticsSummary {
  range: AnalyticsRange;
  totalPlays: number;
  completedPlays: number;
  totalListeningSeconds: number;
  uniqueTracksCount: number;
  uniqueArtistsCount: number;
  topTracks: RankedStatItem[];
  topArtists: RankedStatItem[];
  topAlbums: RankedStatItem[];
  genreBreakdown: Array<{ genre: string; plays: number; percent: number }>;
  hourlyDistribution: number[]; // 24 slots
  weekdayHourlyMatrix: number[][]; // 7 (Sun..Sat) x 24
  peakHour: number;
  discoveryRatioPercent: number;
  familiarRatioPercent: number;
  currentStreakDays: number;
  milestones: AnalyticsMilestone[];
}

export function filterEventsByRange(
  events: AnalyticsListenEvent[],
  range: AnalyticsRange,
  nowMs = Date.now()
): AnalyticsListenEvent[] {
  if (range === 'all') return events;
  const msWindow =
    range === 'daily'
      ? 24 * 60 * 60 * 1000
      : range === 'weekly'
      ? 7 * 24 * 60 * 60 * 1000
      : 30 * 24 * 60 * 60 * 1000;
  const cutoff = nowMs - msWindow;
  return events.filter((ev) => ev.timestamp >= cutoff);
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeStreakDays(events: AnalyticsListenEvent[], nowMs = Date.now()): number {
  if (events.length === 0) return 0;
  const activeDays = new Set(events.map((e) => dayKey(e.timestamp)));
  const oneDay = 24 * 60 * 60 * 1000;

  let streak = 0;
  let cursor = nowMs;
  // Allow streak starting today OR yesterday if today hasn't started yet
  if (!activeDays.has(dayKey(cursor))) {
    cursor -= oneDay;
  }
  while (activeDays.has(dayKey(cursor))) {
    streak++;
    cursor -= oneDay;
    if (streak > 3650) break;
  }
  return streak;
}

export function computeListeningAnalytics(
  allEvents: AnalyticsListenEvent[],
  range: AnalyticsRange,
  favoriteIds: Set<string> = new Set(),
  nowMs = Date.now()
): ListeningAnalyticsSummary {
  const events = filterEventsByRange(allEvents, range, nowMs);

  let totalListeningSeconds = 0;
  let completedPlays = 0;
  const trackMap = new Map<string, RankedStatItem>();
  const artistMap = new Map<string, RankedStatItem>();
  const albumMap = new Map<string, RankedStatItem>();
  const genreMap = new Map<string, number>();
  const trackOccurrences = new Map<string, number>();

  for (const ev of allEvents) {
    trackOccurrences.set(ev.trackId, (trackOccurrences.get(ev.trackId) || 0) + 1);
  }

  const hourlyDistribution = new Array<number>(24).fill(0);
  const weekdayHourlyMatrix = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));

  let discoveryPlays = 0;

  for (const ev of events) {
    const secs = Math.max(0, Number(ev.listenedSeconds || 0));
    totalListeningSeconds += secs;
    if (ev.completed) completedPlays++;

    const dt = new Date(ev.timestamp);
    const hr = dt.getHours();
    const dow = dt.getDay();
    hourlyDistribution[hr] = (hourlyDistribution[hr] || 0) + 1;
    weekdayHourlyMatrix[dow][hr] = (weekdayHourlyMatrix[dow][hr] || 0) + 1;

    const tk = `${ev.trackId}`;
    const prevT = trackMap.get(tk) || {
      name: ev.title || 'Unknown Track',
      subtitle: ev.artist || 'Unknown Artist',
      plays: 0,
      minutes: 0,
    };
    prevT.plays += 1;
    prevT.minutes += secs / 60;
    trackMap.set(tk, prevT);

    const ak = (ev.artist || 'Unknown Artist').trim();
    const prevA = artistMap.get(ak) || { name: ak, plays: 0, minutes: 0 };
    prevA.plays += 1;
    prevA.minutes += secs / 60;
    artistMap.set(ak, prevA);

    if (ev.album) {
      const albK = ev.album.trim();
      const prevAlb = albumMap.get(albK) || { name: albK, subtitle: ak, plays: 0, minutes: 0 };
      prevAlb.plays += 1;
      prevAlb.minutes += secs / 60;
      albumMap.set(albK, prevAlb);
    }

    const gk = (ev.genre || 'Uncategorized').trim() || 'Uncategorized';
    genreMap.set(gk, (genreMap.get(gk) || 0) + 1);

    const occ = trackOccurrences.get(ev.trackId) || 1;
    if (!favoriteIds.has(ev.trackId) && occ <= 2) {
      discoveryPlays++;
    }
  }

  const sortRanked = (map: Map<string, RankedStatItem>) =>
    Array.from(map.values())
      .map((x) => ({ ...x, minutes: Number(x.minutes.toFixed(1)) }))
      .sort((a, b) => b.plays - a.plays || b.minutes - a.minutes)
      .slice(0, 8);

  const totalPlays = events.length;
  const genreBreakdown = Array.from(genreMap.entries())
    .map(([genre, plays]) => ({
      genre,
      plays,
      percent: totalPlays > 0 ? Math.round((plays / totalPlays) * 100) : 0,
    }))
    .sort((a, b) => b.plays - a.plays)
    .slice(0, 8);

  let peakHour = 0;
  let peakVal = -1;
  for (let h = 0; h < 24; h++) {
    if (hourlyDistribution[h] > peakVal) {
      peakVal = hourlyDistribution[h];
      peakHour = h;
    }
  }

  const discoveryRatioPercent =
    totalPlays > 0 ? Math.round((discoveryPlays / totalPlays) * 100) : 0;
  const familiarRatioPercent = totalPlays > 0 ? Math.max(0, 100 - discoveryRatioPercent) : 0;
  const currentStreakDays = computeStreakDays(allEvents, nowMs);

  const allHours = allEvents.reduce((acc, e) => acc + (e.listenedSeconds || 0), 0) / 3600;
  const allUniqueArtists = new Set(allEvents.map((e) => e.artist)).size;

  const milestones: AnalyticsMilestone[] = [
    {
      id: 'first-play',
      label: 'First Session Logged',
      achieved: allEvents.length >= 1,
      progressText: `${Math.min(1, allEvents.length)}/1 play`,
    },
    {
      id: 'twenty-five-plays',
      label: 'Dedicated Listener (25 Plays)',
      achieved: allEvents.length >= 25,
      progressText: `${Math.min(25, allEvents.length)}/25 plays`,
    },
    {
      id: 'ten-artists',
      label: 'Explorer (10 Unique Artists)',
      achieved: allUniqueArtists >= 10,
      progressText: `${Math.min(10, allUniqueArtists)}/10 artists`,
    },
    {
      id: 'five-hours',
      label: '5 Hours Audio Immersed',
      achieved: allHours >= 5,
      progressText: `${allHours.toFixed(1)}/5.0 hrs`,
    },
    {
      id: 'seven-day-streak',
      label: '7-Day Listening Streak',
      achieved: currentStreakDays >= 7,
      progressText: `${Math.min(7, currentStreakDays)}/7 days`,
    },
  ];

  return {
    range,
    totalPlays,
    completedPlays,
    totalListeningSeconds: Math.round(totalListeningSeconds),
    uniqueTracksCount: trackMap.size,
    uniqueArtistsCount: artistMap.size,
    topTracks: sortRanked(trackMap),
    topArtists: sortRanked(artistMap),
    topAlbums: sortRanked(albumMap),
    genreBreakdown,
    hourlyDistribution,
    weekdayHourlyMatrix,
    peakHour,
    discoveryRatioPercent,
    familiarRatioPercent,
    currentStreakDays,
    milestones,
  };
}

export function exportAnalyticsCsv(events: AnalyticsListenEvent[]): string {
  const header = 'timestamp,iso_date,track_id,title,artist,album,genre,listened_seconds,duration_seconds,completed,source';
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = events.map((e) =>
    [
      e.timestamp,
      new Date(e.timestamp).toISOString(),
      e.trackId,
      e.title,
      e.artist,
      e.album || '',
      e.genre || '',
      Math.round(e.listenedSeconds || 0),
      Math.round(e.durationSeconds || 0),
      e.completed ? 'true' : 'false',
      e.source || 'stream',
    ]
      .map(escape)
      .join(',')
  );
  return [header, ...rows].join('\n');
}
