import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart3,
  Clock,
  Flame,
  Music,
  User,
  Disc3,
  Download,
  Trash2,
  Award,
  CheckCircle2,
} from 'lucide-react';
import { AnalyticsListenEvent, dbService } from '../../services/storage/indexedDbService';
import {
  AnalyticsRange,
  computeListeningAnalytics,
  exportAnalyticsCsv,
} from '../../services/analytics/analyticsService';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const AnalyticsView: React.FC = () => {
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
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `novamusic-analytics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleExportCsv = () => {
    const csv = exportAnalyticsCsv(events);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `novamusic-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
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

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-violet-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Personal Listening Analytics</h2>
          </div>
          <p className="text-xs text-neutral-400">
            Private, on-device insights derived strictly from your real playback sessions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="nm-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="nm-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-violet-400" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            onMouseLeave={() => confirmClear && setConfirmClear(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
              confirmClear
                ? 'nm-keep-white nm-btn-accent bg-rose-600 text-white border-rose-400/50'
                : 'nm-btn-danger bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/25'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{confirmClear ? 'Confirm Wipe' : 'Clear Data'}</span>
          </button>
        </div>
      </div>

      {/* Time Range Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'daily' as const, label: 'Today (24h)' },
          { id: 'weekly' as const, label: 'Past 7 Days' },
          { id: 'monthly' as const, label: 'Past 30 Days' },
          { id: 'all' as const, label: 'All-Time' },
        ].map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRange(r.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              range === r.id
                ? 'nm-keep-white bg-violet-600 text-white shadow'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-1">
          <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-cyan-400" /> Total Listen Time
          </span>
          <div className="text-2xl font-extrabold text-white font-mono">
            {formatDuration(summary.totalListeningSeconds)}
          </div>
          <span className="text-[10px] text-neutral-500">{summary.completedPlays} completed tracks</span>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-1">
          <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-violet-400" /> Tracks Played
          </span>
          <div className="text-2xl font-extrabold text-white font-mono">{summary.totalPlays}</div>
          <span className="text-[10px] text-neutral-500">{summary.uniqueTracksCount} unique songs</span>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-1">
          <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-emerald-400" /> Unique Artists
          </span>
          <div className="text-2xl font-extrabold text-white font-mono">{summary.uniqueArtistsCount}</div>
          <span className="text-[10px] text-neutral-500">Peak hour: {summary.peakHour}:00</span>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-1">
          <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400" /> Listening Streak
          </span>
          <div className="text-2xl font-extrabold text-white font-mono">
            {summary.currentStreakDays} {summary.currentStreakDays === 1 ? 'day' : 'days'}
          </div>
          <span className="text-[10px] text-neutral-500">Consecutive days</span>
        </div>
      </div>

      {/* Discovery vs Familiar Split + Genre Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
          <h3 className="text-sm font-bold text-white">Discovery vs Familiar Ratio</h3>
          <div className="space-y-2">
            <div className="h-3 rounded-full bg-white/10 overflow-hidden flex">
              <div
                className="bg-cyan-400 transition-all"
                style={{ width: `${summary.discoveryRatioPercent}%` }}
              />
              <div
                className="bg-violet-500 transition-all"
                style={{ width: `${summary.familiarRatioPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-neutral-300 font-mono">
              <span className="text-cyan-300">Discovery: {summary.discoveryRatioPercent}%</span>
              <span className="text-violet-300">Familiar / Favorites: {summary.familiarRatioPercent}%</span>
            </div>
          </div>

          <h4 className="text-xs font-bold text-neutral-300 pt-2">Genre Breakdown</h4>
          {summary.genreBreakdown.length === 0 ? (
            <p className="text-xs text-neutral-500">Play songs to populate genre statistics.</p>
          ) : (
            <div className="space-y-2">
              {summary.genreBreakdown.map((g) => (
                <div key={g.genre} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-white font-semibold">{g.genre}</span>
                    <span className="text-neutral-400 font-mono">{g.plays} ({g.percent}%)</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-violet-500" style={{ width: `${g.percent}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 7x24 Listening Heatmap */}
        <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Listening Clock (Day × Hour)</h3>
            <span className="text-[10px] font-mono text-neutral-400">00:00 — 23:00</span>
          </div>
          <div className="space-y-1 overflow-x-auto">
            {WEEKDAYS.map((day, dIdx) => (
              <div key={day} className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono text-neutral-400 w-7 shrink-0">{day}</span>
                <div className="grid grid-cols-24 gap-0.5 flex-1 min-w-[260px]">
                  {summary.weekdayHourlyMatrix[dIdx].map((count, hIdx) => {
                    const intensity = count > 0 ? Math.max(0.25, count / maxHeatmapVal) : 0;
                    return (
                      <div
                        key={hIdx}
                        title={`${day} ${hIdx}:00 — ${count} plays`}
                        className="h-4 rounded-[3px] border border-white/5"
                        style={{
                          backgroundColor:
                            intensity > 0
                              ? `rgba(34, 211, 238, ${intensity.toFixed(2)})`
                              : 'rgba(255, 255, 255, 0.03)',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Tracks / Artists / Albums */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'Top Songs', icon: Music, items: summary.topTracks },
          { title: 'Top Artists', icon: User, items: summary.topArtists },
          { title: 'Top Albums', icon: Disc3, items: summary.topAlbums },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3"
            >
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Icon className="w-4 h-4 text-cyan-400" />
                <span>{card.title}</span>
              </h3>
              {card.items.length === 0 ? (
                <p className="text-xs text-neutral-500">No session history in this range yet.</p>
              ) : (
                <div className="space-y-2">
                  {card.items.map((row, idx) => (
                    <div key={`${row.name}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="text-neutral-500 font-mono mr-1.5">{idx + 1}.</span>
                        <span className="font-semibold text-white truncate">{row.name}</span>
                        {row.subtitle && (
                          <span className="text-neutral-500 block pl-4 truncate">{row.subtitle}</span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                        {row.plays}p · {row.minutes}m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Milestones */}
      <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-400" />
          <span>Listening Milestones</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {summary.milestones.map((m) => (
            <div
              key={m.id}
              className={`p-3 rounded-2xl border space-y-1 ${
                m.achieved
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : 'bg-white/[0.02] border-white/10'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    m.achieved ? 'text-emerald-400' : 'text-neutral-600'
                  }`}
                />
                <span className="truncate">{m.label}</span>
              </div>
              <p className="text-[11px] font-mono text-neutral-400">{m.progressText}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
