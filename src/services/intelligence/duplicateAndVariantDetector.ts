import { Track } from '../../types/music';

export type TrackVariantLabel =
  | 'Original'
  | 'Remix'
  | 'Live'
  | 'Cover'
  | 'Acoustic'
  | 'Instrumental'
  | 'Slowed / Reverb'
  | 'Extended / Club'
  | 'Radio / Edit'
  | 'Remaster / Deluxe';

export interface DuplicateGroup {
  key: string;
  reason: 'Same Song & Artist' | 'Identical Audio File (SHA-256)' | 'Duplicate Track ID';
  tracks: Track[];
}

export function classifyTrackVariant(track: Pick<Track, 'title' | 'album' | 'artist'>): TrackVariantLabel {
  const combined = `${track.title || ''} ${track.album || ''}`.toLowerCase();

  if (/\b(?:slowed|reverb|sped\s*up|nightcore|8d\s*audio)\b/i.test(combined)) {
    return 'Slowed / Reverb';
  }
  if (/\b(?:remix|rework|vip\s*mix|bootleg|mashup|flip|dj\s*mix)\b/i.test(combined)) {
    return 'Remix';
  }
  if (/\b(?:live|concert|tour\s*version|at\s+wembley|at\s+madison|session)\b/i.test(combined)) {
    return 'Live';
  }
  if (/\b(?:cover|tribute|rendered\s*by)\b/i.test(combined)) {
    return 'Cover';
  }
  if (/\b(?:acoustic|unplugged|stripped|piano\s*version)\b/i.test(combined)) {
    return 'Acoustic';
  }
  if (/\b(?:instrumental|karaoke|minus\s*one|acapella)\b/i.test(combined)) {
    return 'Instrumental';
  }
  if (/\b(?:extended\s*mix|club\s*mix|original\s*mix)\b/i.test(combined)) {
    return 'Extended / Club';
  }
  if (/\b(?:radio\s*edit|single\s*edit|clean\s*version)\b/i.test(combined)) {
    return 'Radio / Edit';
  }
  if (/\b(?:remaster|remastered|anniversary\s*edition|deluxe)\b/i.test(combined)) {
    return 'Remaster / Deluxe';
  }
  return 'Original';
}

export function normalizeDuplicateSignature(track: Track): string {
  const coreTitle = String(track.title || '')
    .toLowerCase()
    .replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ')
    .replace(/\b(?:from|feat\.?|ft\.?|official|audio|video|hd|4k|lyrics?)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const primaryArtist = String(track.artist || '')
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  return `${coreTitle}::${primaryArtist}`;
}

export function findLibraryDuplicates(
  tracks: Track[],
  sha256ByTrackId?: Map<string, string>
): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const hashBuckets = new Map<string, Track[]>();
  const sigBuckets = new Map<string, Track[]>();

  for (const t of tracks) {
    if (!t) continue;
    const hash = sha256ByTrackId?.get(t.id);
    if (hash) {
      const list = hashBuckets.get(hash) || [];
      list.push(t);
      hashBuckets.set(hash, list);
    }

    const sig = normalizeDuplicateSignature(t);
    if (sig && sig !== '::') {
      const list = sigBuckets.get(sig) || [];
      list.push(t);
      sigBuckets.set(sig, list);
    }
  }

  const reportedTrackSets = new Set<string>();

  hashBuckets.forEach((list, hash) => {
    if (list.length >= 2) {
      const idsKey = list.map((x) => x.id).sort().join('|');
      reportedTrackSets.add(idsKey);
      groups.push({
        key: `sha-${hash}`,
        reason: 'Identical Audio File (SHA-256)',
        tracks: list,
      });
    }
  });

  sigBuckets.forEach((list, sig) => {
    if (list.length < 2) return;
    const idsKey = list.map((x) => x.id).sort().join('|');
    if (reportedTrackSets.has(idsKey)) return;

    // Check if there are duplicate IDs or close durations within 8s
    const uniqueIds = new Set(list.map((t) => t.id));
    if (uniqueIds.size < list.length) {
      groups.push({
        key: `dup-id-${sig}`,
        reason: 'Duplicate Track ID',
        tracks: list,
      });
      return;
    }

    const durs = list.map((t) => t.durationSeconds || 0).filter((d) => d > 0);
    const closeDuration =
      durs.length < 2 || Math.max(...durs) - Math.min(...durs) <= 10;
    if (closeDuration) {
      groups.push({
        key: `sig-${sig}`,
        reason: 'Same Song & Artist',
        tracks: list,
      });
    }
  });

  return groups;
}
