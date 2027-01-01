import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Download, Trash2, CheckCircle2, Compass } from 'lucide-react';
import { AnalyticsListenEvent, dbService } from '../../services/storage/indexedDbService';
import {
  AnalyticsRange,
  computeListeningAnalytics,
  exportAnalyticsCsv,
} from '../../services/analytics/analyticsService';
import { saveBlobToDevice } from '../../utils/nativeSaveFile';
import { ActiveNavTab } from '../layout/Sidebar';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HEATMAP_LEGEND_STEPS = [0, 30, 52, 74, 96];

interface AnalyticsViewProps {
  onNavigate?: (tab: ActiveNavTab) => void;
  onOpenArtist?: (artistName: string) => void;
}

function parseMilestonePercent(progressText: string, achieved: boolean): number {
  if (achieved) return 100;
  const match = progressText.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const current = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(100, (current / total) * 100));
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ onNavigate, onOpenArtist }) => {
  const [events, setEvents] = useState<AnalyticsListenEvent[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [range, setRange] = useState<AnalyticsRange>('weekly');
  const [confirmClear, setConfirmClear] = useState(false);

  const loadAnalytics = useCallback(async () => {
    const [evs, favs] = await Promise.all([
      dbService.getAnalyticsEvents(2000),
      dbService.getFavorites(),
    ]);
    setEvents(evs);
    setFavoriteIds(new Set(favs.map((f) => f.id)));
  }, []);

  useEffect(() => {
    loadAnalytics();
    const sync = () => loadAnalytics();
    window.addEventListener('novamusic:analytics-changed', sync);
    window.addEventListener('novamusic:favorites-changed', sync);
    return () => {
      window.removeEventListener('novamusic:analytics-changed', sync);
      window.removeEventListener('novamusic:favorites-changed', sync);
    };
  }, [loadAnalytics]);

  const summary = useMemo(
    () => computeListeningAnalytics(events, range, favoriteIds),
    [events, range, favoriteIds]
  );

  const handleExportJson = () => {
    if (events.length === 0) return;
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
    void saveBlobToDevice(
      blob,
      `novamusic-analytics-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const handleExportCsv = () => {
    if (events.length === 0) return;
    const csv = exportAnalyticsCsv(events);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    void saveBlobToDevice(
      blob,
      `novamusic-analytics-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );
  };

  const handleClear = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    await dbService.clearAnalyticsEvents();
    loadAnalytics();
  };

  const formatDuration = (totalSecs: number) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins} min`;
  };

  const maxHeatmapVal = useMemo(() => {
    let max = 1;
    summary.weekdayHourlyMatrix.forEach((row) =>
      row.forEach((v) => {
        if (v > max) max = v;
      })
    );
    return max;
  }, [summary]);

  const achievedMilestonesCount = useMemo(
    () => summary.milestones.filter((m) => m.achieved).length,
    [summary.milestones]
  );

  const topLists = [
    { key: 'songs', title: 'Top songs', items: summary.topTracks, clickableArtist: false },
    { key: 'artists', title: 'Top artists', items: summary.topArtists, clickableArtist: true },
    { key: 'albums', title: 'Top albums', items: summary.topAlbums, clickableArtist: false },
  ] as const;

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Header + Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Listening Stats
          </h1>
          <p className="text-sm text-neutral-400">
            Private insights from your listening on this device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white whitespace-nowrap transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white whitespace-nowrap transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          {events.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              onMouseLeave={() => confirmClear && setConfirmClear(false)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                confirmClear
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/35'
                  : 'bg-white/[0.04] hover:bg-rose-500/10 text-neutral-300 hover:text-rose-400 border-white/10'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmClear ? 'Confirm Clear' : 'Clear'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified Time Range Switcher */}
      <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
        {[
          { id: 'daily' as const, label: '24h' },
          { id: 'weekly' as const, label: '7 Days' },
          { id: 'monthly' as const, label: '30 Days' },
          { id: 'all' as const, label: 'All Time' },
        ].map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRange(r.id)}
            className={`px-3.5 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              range === r.id ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Compact Empty-State Prompt */}
      {events.length === 0 && (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-neutral-300">
            Play a few songs to see your listening habits, top artists, and streaks here.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="nm-btn-cta inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Explore Music</span>
            </button>
          )}
        </div>
      )}

      {/* Single-Elevation KPI Strip */}
      <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] grid grid-cols-2 md:grid-cols-4 overflow-hidden">
        <div className="p-4 sm:p-5 space-y-1 border-b border-r md:border-b-0 border-[var(--nm-border)]">
          <span className="text-xs text-neutral-400">Listen time</span>
          <div className="text-2xl font-extrabold text-white tracking-tight tabular-nums">
            {formatDuration(summary.totalListeningSeconds)}
          </div>
          <span className="text-xs text-neutral-500 tabular-nums">
            {summary.completedPlays} completed
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1 border-b md:border-b-0 md:border-r border-[var(--nm-border)]">
          <span className="text-xs text-neutral-400">Tracks played</span>
          <div className="text-2xl font-extrabold text-white tracking-tight tabular-nums">
            {summary.totalPlays}
          </div>
          <span className="text-xs text-neutral-500 tabular-nums">
            {summary.uniqueTracksCount} unique
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1 border-r border-[var(--nm-border)]">
          <span className="text-xs text-neutral-400">Unique artists</span>
          <div className="text-2xl font-extrabold text-white tracking-tight tabular-nums">
            {summary.uniqueArtistsCount}
          </div>
          <span className="text-xs text-neutral-500 tabular-nums">
            {summary.totalPlays > 0
              ? `Peak at ${String(summary.peakHour).padStart(2, '0')}:00`
              : 'No peak hour yet'}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-neutral-400">Streak</span>
          <div className="text-2xl font-extrabold text-white tracking-tight tabular-nums">
            {summary.currentStreakDays} {summary.currentStreakDays === 1 ? 'day' : 'days'}
          </div>
          <span className="text-xs text-neutral-500">Consecutive days</span>
        </div>
      </div>

      {/* Discovery vs Familiar + Listening Clock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 sm:p-6 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-white">Discovery vs familiar</h2>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden flex">
              <div
                className="h-full transition-[width] duration-300"
                style={{
                  width: `${summary.discoveryRatioPercent}%`,
                  backgroundColor: 'var(--nm-accent-secondary)',
                }}
              />
              <div
                className="h-full transition-[width] duration-300"
                style={{
                  width: `${summary.familiarRatioPercent}%`,
                  backgroundColor: 'var(--nm-accent-primary)',
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <span className="inline-flex items-center gap-2 text-neutral-300">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--nm-accent-secondary)' }}
                />
                Discovery · {summary.discoveryRatioPercent}%
              </span>
              <span className="inline-flex items-center gap-2 text-neutral-300">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--nm-accent-primary)' }}
                />
                Familiar · {summary.familiarRatioPercent}%
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--nm-border)] space-y-3">
            <h3 className="text-xs font-semibold text-neutral-300">Genre breakdown</h3>
            {summary.genreBreakdown.length === 0 ? (
              <p className="text-xs text-neutral-500">Play songs to see your top genres.</p>
            ) : (
              <div className="space-y-2.5">
                {summary.genreBreakdown.slice(0, 6).map((g) => (
                  <div key={g.genre} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-white font-medium truncate">{g.genre}</span>
                      <span className="text-neutral-400 tabular-nums shrink-0">
                        {g.plays} · {g.percent}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${g.percent}%`,
                          backgroundColor: 'var(--nm-accent-primary)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 7x24 Listening Heatmap */}
        <div className="p-5 sm:p-6 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">Listening clock</h2>
            <div className="flex items-center gap-1 text-[10px] text-neutral-500">
              <span>Less</span>
              {HEATMAP_LEGEND_STEPS.map((pct) => (
                <span
                  key={pct}
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-[2px] border border-[var(--nm-border)]"
                  style={{
                    backgroundColor:
                      pct === 0
                        ? 'var(--nm-surface-subtle)'
                        : `color-mix(in srgb, var(--nm-accent-primary) ${pct}%, transparent)`,
                  }}
                />
              ))}
              <span>More</span>
            </div>
          </div>

          <div className="overflow-x-auto scrollbar-none">
            <div className="space-y-1.5 min-w-[300px]">
              {WEEKDAYS.map((day, dIdx) => (
                <div key={day} className="flex items-center gap-2">
                  <span className="text-[11px] text-neutral-400 w-7 shrink-0">{day}</span>
                  <div className="grid grid-cols-24 gap-1 flex-1">
                    {summary.weekdayHourlyMatrix[dIdx].map((count, hIdx) => {
                      const pct =
                        count > 0 ? Math.round(Math.max(24, (count / maxHeatmapVal) * 96)) : 0;
                      return (
                        <div
                          key={hIdx}
                          title={`${day} ${String(hIdx).padStart(2, '0')}:00 — ${count} ${count === 1 ? 'play' : 'plays'}`}
                          className="h-4 rounded-[3px] border border-[var(--nm-border)]"
                          style={{
                            backgroundColor:
                              pct > 0
                                ? `color-mix(in srgb, var(--nm-accent-primary) ${pct}%, transparent)`
                                : 'var(--nm-surface-subtle)',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-2 pt-1">
                <span className="w-7 shrink-0" aria-hidden="true" />
                <div className="flex items-center justify-between flex-1 text-[10px] text-neutral-500 tabular-nums">
                  <span>00</span>
                  <span>06</span>
                  <span>12</span>
                  <span>18</span>
                  <span>23</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Songs / Artists / Albums */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {topLists.map((card) => {
          const maxPlays = card.items[0]?.plays || 1;
          return (
            <div
              key={card.key}
              className="p-5 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4"
            >
              <h2 className="text-sm font-bold text-white">{card.title}</h2>
              {card.items.length === 0 ? (
                <p className="text-xs text-neutral-500">No listening data in this range yet.</p>
              ) : (
                <div className="space-y-3">
                  {card.items.map((row, idx) => {
                    const widthPct = Math.max(6, Math.round((row.plays / maxPlays) * 100));
                    const isClickable = card.clickableArtist && Boolean(onOpenArtist);
                    const content = (
                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <div className="flex items-baseline gap-2 min-w-0">
                            <span className="text-neutral-500 tabular-nums w-4 shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <span className="font-semibold text-white block truncate">
                                {row.name}
                              </span>
                              {row.subtitle && (
                                <span className="text-[11px] text-neutral-400 block truncate">
                                  {row.subtitle}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="text-[11px] text-neutral-400 tabular-nums whitespace-nowrap shrink-0">
                            {row.plays} {row.plays === 1 ? 'play' : 'plays'} · {row.minutes}m
                          </span>
                        </div>
                        <div className="pl-6">
                          <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${widthPct}%`,
                                backgroundColor: 'color-mix(in srgb, var(--nm-accent-primary) 72%, transparent)',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );

                    if (isClickable) {
                      return (
                        <button
                          key={`${row.name}-${idx}`}
                          type="button"
                          onClick={() => onOpenArtist?.(row.name)}
                          className="w-full text-left rounded-lg px-2 py-1 -mx-2 hover:bg-white/[0.04] transition-colors cursor-pointer block"
                        >
                          {content}
                        </button>
                      );
                    }

                    return <div key={`${row.name}-${idx}`}>{content}</div>;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Listening Milestones */}
      <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--nm-border)] flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Listening milestones</h2>
          <span className="text-xs text-neutral-400 tabular-nums">
            {achievedMilestonesCount} of {summary.milestones.length} reached
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2">
          {summary.milestones.map((m) => {
            const pct = parseMilestonePercent(m.progressText, m.achieved);
            return (
              <div
                key={m.id}
                className="px-5 py-4 space-y-2 border-t border-[var(--nm-border)] first:border-t-0 md:[&:nth-child(2)]:border-t-0 md:odd:border-r md:[&:last-child:nth-child(odd)]:col-span-2 md:[&:last-child:nth-child(odd)]:border-r-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        m.achieved ? 'text-emerald-400' : 'text-neutral-600'
                      }`}
                    />
                    <span className="text-xs sm:text-sm font-semibold text-white leading-snug">
                      {m.label}
                    </span>
                  </div>
                  <span className="text-xs text-neutral-400 tabular-nums whitespace-nowrap shrink-0">
                    {m.progressText}
                  </span>
                </div>
                <div className="pl-6">
                  <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: m.achieved
                          ? 'rgb(52, 211, 153)'
                          : 'var(--nm-accent-primary)',
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
