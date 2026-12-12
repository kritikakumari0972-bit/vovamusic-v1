import { Track } from '../../types/music';
import { SavedPlaybackSession } from './playbackMemory';

export interface HistorySessionEntry {
  id: string;
  track: Track;
  timestamp: number;
}

export interface ActiveSessionDisplay {
  track: Track;
  positionSeconds: number;
  durationSeconds: number;
  progressPercent: number;
  isLive: boolean;
  savedAt?: number;
}

export function formatSessionDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatRelativeSessionTime(timestampMs: number, nowMs = Date.now()): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return 'Recently';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return `${mins}m ago`;
  }
  if (diffSec < 86400) {
    const hrs = Math.floor(diffSec / 3600);
    return `${hrs}h ago`;
  }
  const days = Math.floor(diffSec / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(timestampMs).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function resolveActiveSessionDisplay(params: {
  currentTrack: Track | null;
  liveTimeSeconds: number;
  liveDurationSeconds: number;
  savedSession: SavedPlaybackSession | null;
}): ActiveSessionDisplay | null {
  const { currentTrack, liveTimeSeconds, liveDurationSeconds, savedSession } = params;

  if (currentTrack && currentTrack.id) {
    const duration =
      liveDurationSeconds > 0 && Number.isFinite(liveDurationSeconds)
        ? liveDurationSeconds
        : currentTrack.durationSeconds && currentTrack.durationSeconds > 0
        ? currentTrack.durationSeconds
        : 200;
    const clampedPos = Math.max(
      0,
      Math.min(duration, Number.isFinite(liveTimeSeconds) ? liveTimeSeconds : 0)
    );
    const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (clampedPos / duration) * 100)) : 0;

    return {
      track: currentTrack,
      positionSeconds: clampedPos,
      durationSeconds: duration,
      progressPercent,
      isLive: true,
      savedAt: savedSession?.track?.id === currentTrack.id ? savedSession.savedAt : undefined,
    };
  }

  if (savedSession && savedSession.track && savedSession.track.id) {
    const duration =
      savedSession.track.durationSeconds && savedSession.track.durationSeconds > 0
        ? savedSession.track.durationSeconds
        : 200;
    const clampedPos = Math.max(
      0,
      Math.min(duration, Number.isFinite(savedSession.positionSeconds) ? savedSession.positionSeconds : 0)
    );
    const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (clampedPos / duration) * 100)) : 0;

    return {
      track: savedSession.track,
      positionSeconds: clampedPos,
      durationSeconds: duration,
      progressPercent,
      isLive: false,
      savedAt: savedSession.savedAt,
    };
  }

  return null;
}

export function buildRecentSessionCards(
  historyItems: HistorySessionEntry[],
  activeTrackId?: string | null,
  limit = 6
): HistorySessionEntry[] {
  if (!Array.isArray(historyItems) || historyItems.length === 0) return [];
  const sorted = [...historyItems].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  const seenIds = new Set<string>();
  const out: HistorySessionEntry[] = [];

  for (const item of sorted) {
    if (!item?.track?.id || !item.track.title) continue;
    if (activeTrackId && item.track.id === activeTrackId) continue;
    if (seenIds.has(item.track.id)) continue;
    seenIds.add(item.track.id);
    out.push(item);
    if (out.length >= limit) break;
  }

  return out;
}
