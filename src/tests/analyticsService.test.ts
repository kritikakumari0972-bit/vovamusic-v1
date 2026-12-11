import { describe, it, expect } from 'vitest';
import {
  computeListeningAnalytics,
  computeStreakDays,
  exportAnalyticsCsv,
} from '../services/analytics/analyticsService';
import { AnalyticsListenEvent } from '../services/storage/indexedDbService';

describe('analyticsService', () => {
  const dayMs = 24 * 60 * 60 * 1000;
  const now = new Date('2026-12-10T15:00:00Z').getTime();

  const events: AnalyticsListenEvent[] = [
    {
      id: 'e1',
      trackId: 't1',
      title: 'Track One',
      artist: 'Artist Alpha',
      album: 'Album X',
      genre: 'Pop',
      timestamp: now - 3600 * 1000,
      listenedSeconds: 180,
      durationSeconds: 200,
      completed: true,
    },
    {
      id: 'e2',
      trackId: 't1',
      title: 'Track One',
      artist: 'Artist Alpha',
      album: 'Album X',
      genre: 'Pop',
      timestamp: now - dayMs,
      listenedSeconds: 120,
      durationSeconds: 200,
      completed: false,
    },
    {
      id: 'e3',
      trackId: 't2',
      title: 'Track Two',
      artist: 'Artist Beta',
      genre: 'Jazz',
      timestamp: now - 2 * dayMs,
      listenedSeconds: 240,
      durationSeconds: 240,
      completed: true,
    },
  ];

  it('computes multi-day streaks and range analytics accurately', () => {
    expect(computeStreakDays(events, now)).toBe(3);

    const summary = computeListeningAnalytics(events, 'weekly', new Set(['t1']), now);
    expect(summary.totalPlays).toBe(3);
    expect(summary.completedPlays).toBe(2);
    expect(summary.totalListeningSeconds).toBe(540);
    expect(summary.topTracks[0].name).toBe('Track One');
    expect(summary.topTracks[0].plays).toBe(2);
    expect(summary.topArtists[0].name).toBe('Artist Alpha');
    expect(summary.currentStreakDays).toBe(3);
  });

  it('exports valid CSV rows with escaped quotes', () => {
    const csv = exportAnalyticsCsv([
      {
        ...events[0],
        title: 'Track "Quoted"',
      },
    ]);
    expect(csv).toContain('"Track ""Quoted"""');
    expect(csv.split('\n')).toHaveLength(2);
  });
});
