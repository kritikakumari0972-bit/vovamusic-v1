import { Track } from '../../types/music';
import { ShuffleMode } from './playbackMemory';

export interface QueueBackupSnapshot {
  id: string;
  name: string;
  tracks: Track[];
  queueIndex: number;
  savedAt: number;
}

const QUEUE_BACKUP_KEY = 'novamusic_queue_backups_v1';

export function normalizeQueueTrackKey(track: Track): string {
  const cleanTitle = String(track.title || '')
    .toLowerCase()
    .replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanArtist = String(track.artist || '')
    .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return `${cleanTitle}::${cleanArtist}`;
}

function getArtistBucketKey(artist?: string): string {
  return String(artist || '')
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Fisher-Yates unbiased shuffle for Truly Random mode, OR Smart Shuffle that:
 * - avoids immediate repetition of recent tracks
 * - spaces out repeated artists so the same artist doesn't cluster
 * - balances familiar favorites/history with fresh discoveries
 * - gives subtle coherence to matching genre
 */
export function smartShuffleQueue(
  upcoming: Track[],
  options: {
    mode: ShuffleMode;
    seedTrack?: Track | null;
    recentTrackIds?: Set<string>;
    favoriteTrackIds?: Set<string>;
    avoidRepeatArtist?: boolean;
  }
): Track[] {
  if (upcoming.length <= 1) return [...upcoming];

  if (options.mode === 'random') {
    const copy = [...upcoming];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  const recentIds = options.recentTrackIds || new Set<string>();
  const favIds = options.favoriteTrackIds || new Set<string>();
  const seedGenre = (options.seedTrack?.genre || '').toLowerCase();
  const seedArtist = getArtistBucketKey(options.seedTrack?.artist);
  const avoidRepeatArtist = options.avoidRepeatArtist !== false;

  // Assign a smart jittered priority score blending familiarity, discovery, and genre affinity
  const scored = upcoming.map((track) => {
    const isRecent = recentIds.has(track.id);
    const isFav = favIds.has(track.id);
    const genreMatch =
      seedGenre && track.genre && track.genre.toLowerCase().includes(seedGenre) ? 1.5 : 0;

    // Balance familiar & discovery: both get fair odds, slightly penalize immediately-recent plays
    const familiarityBalance = isFav ? 0.8 + Math.random() * 1.4 : 0.6 + Math.random() * 1.6;
    const recencyPenalty = isRecent ? -2.2 : 0;
    const score = familiarityBalance + genreMatch + recencyPenalty + Math.random() * 1.2;
    return {
      track,
      artistKey: getArtistBucketKey(track.artist),
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  if (!avoidRepeatArtist) {
    return scored.map((s) => s.track);
  }

  // Greedy anti-cluster scheduler: avoid putting same artist back-to-back or adjacent to seedArtist
  const remaining = [...scored];
  const ordered: Track[] = [];
  let lastArtist = seedArtist;
  let prevArtist = '';

  while (remaining.length > 0) {
    let pickIdx = remaining.findIndex(
      (item) =>
        item.artistKey &&
        item.artistKey !== lastArtist &&
        item.artistKey !== prevArtist
    );
    if (pickIdx < 0) {
      pickIdx = remaining.findIndex((item) => item.artistKey !== lastArtist);
    }
    if (pickIdx < 0) pickIdx = 0;

    const [chosen] = remaining.splice(pickIdx, 1);
    ordered.push(chosen.track);
    prevArtist = lastArtist;
    lastArtist = chosen.artistKey;
  }

  return ordered;
}

export function findQueueDuplicateIndices(queue: Track[], currentIndex: number): number[] {
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();
  const duplicates: number[] = [];

  // Anchor items up through currentIndex as authoritative so active playback isn't disrupted
  const anchorEnd = Math.max(0, Math.min(queue.length, currentIndex + 1));
  for (let i = 0; i < anchorEnd; i++) {
    const t = queue[i];
    if (!t) continue;
    seenIds.add(t.id);
    const k = normalizeQueueTrackKey(t);
    if (k !== '::') seenKeys.add(k);
  }

  for (let i = anchorEnd; i < queue.length; i++) {
    const t = queue[i];
    if (!t) continue;
    const k = normalizeQueueTrackKey(t);
    if (seenIds.has(t.id) || (k !== '::' && seenKeys.has(k))) {
      duplicates.push(i);
    } else {
      seenIds.add(t.id);
      if (k !== '::') seenKeys.add(k);
    }
  }
  return duplicates;
}

export function deduplicateUpcomingQueue(
  queue: Track[],
  currentIndex: number
): { cleanedQueue: Track[]; removedCount: number } {
  const dupSet = new Set(findQueueDuplicateIndices(queue, currentIndex));
  if (dupSet.size === 0) {
    return { cleanedQueue: queue, removedCount: 0 };
  }
  const cleanedQueue = queue.filter((_, idx) => !dupSet.has(idx));
  return { cleanedQueue, removedCount: dupSet.size };
}

export function checkCrossfadeCompatibility(options: {
  inVideoMode: boolean;
  isCurrentPreviewOnly: boolean;
  gaplessPlayback: boolean;
  crossfadeSeconds: number;
}): { allowed: boolean; reason?: string; effectiveDurationMs: number } {
  if (options.inVideoMode) {
    return {
      allowed: false,
      reason: 'Crossfade automatically bypassed while video playback mode is active',
      effectiveDurationMs: 0,
    };
  }
  if (options.crossfadeSeconds <= 0) {
    return {
      allowed: false,
      reason: options.gaplessPlayback ? 'Gapless direct transition active' : 'Crossfade is turned off',
      effectiveDurationMs: 0,
    };
  }
  if (options.isCurrentPreviewOnly) {
    return {
      allowed: false,
      reason: 'Crossfade disabled for short preview clips',
      effectiveDurationMs: 0,
    };
  }
  const effectiveDurationMs = Math.max(800, Math.min(12000, Math.round(options.crossfadeSeconds * 1000)));
  return {
    allowed: true,
    effectiveDurationMs,
  };
}

export function loadQueueBackups(): QueueBackupSnapshot[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(QUEUE_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQueueBackup(
  name: string,
  tracks: Track[],
  queueIndex: number
): QueueBackupSnapshot | null {
  if (!tracks || tracks.length === 0) return null;
  const cleanName = name.trim() || `Queue ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  const snap: QueueBackupSnapshot = {
    id: `qbak-${Date.now()}`,
    name: cleanName.slice(0, 48),
    tracks: tracks.slice(0, 80),
    queueIndex: Math.max(0, Math.min(tracks.length - 1, queueIndex)),
    savedAt: Date.now(),
  };
  try {
    const prev = loadQueueBackups();
    const next = [snap, ...prev].slice(0, 12);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(QUEUE_BACKUP_KEY, JSON.stringify(next));
    }
  } catch {}
  return snap;
}

export function deleteQueueBackup(id: string): QueueBackupSnapshot[] {
  const next = loadQueueBackups().filter((b) => b.id !== id);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(QUEUE_BACKUP_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}
