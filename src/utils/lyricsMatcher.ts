export interface RawLyricsCandidate {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export interface ScoredLyricsCandidate<T extends RawLyricsCandidate = RawLyricsCandidate> {
  candidate: T;
  score: number;
  hasSynced: boolean;
  titleRecall: number;
  artistMatched: boolean;
  durationDiffSec: number | null;
}

const VARIANT_TAG_PATTERNS: Array<{ tag: string; re: RegExp }> = [
  { tag: 'slowed', re: /\bslowed\b/i },
  { tag: 'reverb', re: /\breverb\b/i },
  { tag: 'sped_up', re: /\bsped[\s_-]*up\b/i },
  { tag: 'nightcore', re: /\bnightcore\b/i },
  { tag: '8d', re: /\b8d\b/i },
  { tag: 'karaoke', re: /\bkaraoke\b/i },
  { tag: 'instrumental', re: /\binstrumental\b/i },
  { tag: 'remix', re: /\bremix\b|\bflip\b|\bedit\b/i },
  { tag: 'lofi', re: /\blo[\s-]?fi\b/i },
  { tag: 'reprise', re: /\breprise\b/i },
  { tag: 'unplugged', re: /\bunplugged\b/i },
  { tag: 'acoustic', re: /\bacoustic\b/i },
  { tag: 'live', re: /\blive(?:\s+(?:at|in|from|version|session|performance))?\b/i },
  { tag: 'cover', re: /\bcover\b|\btribute\b/i },
  { tag: 'mashup', re: /\bmashup\b|\bmedley\b/i },
];

const WATERMARK_LINE_RE =
  /(?:lyrics?\s*(?:powered|provided|licensed)\s*by|copyright\s*©|all\s*rights\s*reserved|www\.[a-z0-9.-]+\.[a-z]{2,}|azlyrics|genius\.com|musixmatch|lrclib|lyricsmint)/i;

const GENERIC_ARTIST_NOISE_RE = /^(?:various artists?|unknown artist?|soundtrack|bollywood|t-series|zee music|sony music|saregama|tips)$/i;

export function normalizeMatchString(input: string): string {
  return String(input || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’`´]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeNormalized(input: string): string[] {
  const norm = normalizeMatchString(input);
  if (!norm) return [];
  return norm.split(' ').filter((t) => t.length > 0);
}

export function extractVariantTags(text: string): Set<string> {
  const tags = new Set<string>();
  const s = String(text || '');
  for (const { tag, re } of VARIANT_TAG_PATTERNS) {
    if (re.test(s)) tags.add(tag);
  }
  return tags;
}

export function sanitizeLyricsText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '')
    .replace(/^paroles de la chanson\b[^\n]*\n+/i, '')
    .replace(/^.*(?:lyrics?\s*(?:powered|provided|licensed)\s*by|copyright\s*©|all\s*rights\s*reserved|www\.[a-z0-9.-]+\.[a-z]{2,}|azlyrics|genius\.com|musixmatch|lyricsmint).*$/gim, '')
    .replace(/\byou might also like\b/gi, '')
    .replace(/\d*Embed$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function sanitizeSyncedLrc(rawLrc: string, preserveWordTimestamps = true): string {
  if (!rawLrc) return '';
  return rawLrc
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed || /^\[(?:ti|ar|al|au|by|length|re|ve|id):/i.test(trimmed)) return false;
      const textOnly = trimmed.replace(/\[[^\]]*\]/g, '').replace(/<[^>]*>/g, '').trim();
      return !WATERMARK_LINE_RE.test(textOnly);
    })
    .map((line) =>
      preserveWordTimestamps
        ? line.trim()
        : line.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim()
    )
    .join('\n')
    .trim();
}

export function extractCleanTitleAndArtists(
  rawTitle: string,
  rawArtist: string
): {
  cleanTitle: string;
  baseTitleNoVariants: string;
  primaryArtist: string;
  artists: string[];
  artistSearchQueries: string[];
} {
  const originalTitle = String(rawTitle || '').trim();
  const strippedParen = originalTitle
    .replace(/\s*\(\s*from\s+["']?[^)"']+["']?\s*\)/gi, '')
    .replace(/\s*\[\s*from\s+["']?[^\]"']+["']?\s*\]/gi, '')
    .replace(/\s*-\s*from\s+["']?[^"'\-]+["']?/gi, '')
    .replace(/\s*\([^)]*(?:official|audio|video|lyrical|lyrics|full\s*song|hd|4k|motion\s*picture|soundtrack|original)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*(?:official|audio|video|lyrical|lyrics|full\s*song|hd|4k|motion\s*picture|soundtrack|original)[^\]]*\]/gi, '')
    .replace(/\s*\((?:feat\.|ft\.|with)\s+[^)]+\)/gi, '')
    .replace(/\s*-\s*(?:single|ep|official\s*(?:music\s*)?video|official\s*audio|lyric(?:al)?\s*video|full\s*song)\b.*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanTitle = strippedParen || originalTitle;

  const baseTitleNoVariants = (
    cleanTitle
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s*\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim() || cleanTitle
  );

  // Also grab featured artists inside title `(feat. X)` before stripping
  const featMatches: string[] = [];
  const featParen = originalTitle.match(/\((?:feat\.|ft\.|with)\s+([^)]+)\)/i);
  if (featParen?.[1]) featMatches.push(featParen[1]);

  const combinedArtistSource = [String(rawArtist || '').trim(), ...featMatches].filter(Boolean).join(', ');
  const splitArtists = combinedArtistSource
    .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\band\b|\/|\|)\s*/i)
    .map((a) => a.trim())
    .filter((a) => a.length >= 2 && !GENERIC_ARTIST_NOISE_RE.test(a));

  const seenArtists = new Set<string>();
  const artists: string[] = [];
  for (const a of splitArtists) {
    const key = normalizeMatchString(a);
    if (!key || seenArtists.has(key)) continue;
    seenArtists.add(key);
    artists.push(a);
  }

  const primaryArtist = artists[0] || String(rawArtist || '').trim();
  const artistSearchQueries: string[] = [];
  for (const a of artists.slice(0, 3)) {
    artistSearchQueries.push(a);
  }
  if (artists.length > 1) {
    const combinedTwo = `${artists[0]} ${artists[1]}`;
    if (!artistSearchQueries.includes(combinedTwo)) {
      artistSearchQueries.push(combinedTwo);
    }
  }

  return {
    cleanTitle,
    baseTitleNoVariants,
    primaryArtist,
    artists,
    artistSearchQueries: artistSearchQueries.slice(0, 4),
  };
}

function hasValidSyncedLines(syncedLyrics?: string | null): boolean {
  if (!syncedLyrics || typeof syncedLyrics !== 'string') return false;
  const trimmed = syncedLyrics.trim();
  if (trimmed.length < 20) return false;
  const lineTags = trimmed.match(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g);
  return Boolean(lineTags && lineTags.length >= 2);
}

function hasValidPlainText(plainLyrics?: string | null): boolean {
  if (!plainLyrics || typeof plainLyrics !== 'string') return false;
  const cleaned = sanitizeLyricsText(plainLyrics);
  return cleaned.length >= 25;
}

export function scoreLyricsCandidate<T extends RawLyricsCandidate>(
  candidate: T,
  targetTitle: string,
  targetArtist: string,
  targetDurationSec?: number
): ScoredLyricsCandidate<T> {
  const { cleanTitle, baseTitleNoVariants, artists } = extractCleanTitleAndArtists(
    targetTitle,
    targetArtist
  );

  const candTitleRaw = String(candidate.trackName || '').trim();
  const candArtistRaw = String(candidate.artistName || '').trim();
  const { baseTitleNoVariants: candBaseTitle, artists: candArtists } =
    extractCleanTitleAndArtists(candTitleRaw, candArtistRaw);

  const normTarget = normalizeMatchString(baseTitleNoVariants || cleanTitle);
  const normTargetFull = normalizeMatchString(cleanTitle);
  const normCand = normalizeMatchString(candBaseTitle || candTitleRaw);
  const normCandFull = normalizeMatchString(candTitleRaw);

  const targetTokens = tokenizeNormalized(baseTitleNoVariants || cleanTitle);
  const candTokens = tokenizeNormalized(candBaseTitle || candTitleRaw);
  const candTokenSet = new Set(candTokens);
  const targetTokenSet = new Set(targetTokens);

  let titleOverlap = 0;
  for (const t of targetTokenSet) {
    if (candTokenSet.has(t)) titleOverlap++;
  }
  const titleRecall = targetTokenSet.size > 0 ? titleOverlap / targetTokenSet.size : 0;
  const titlePrecision = candTokenSet.size > 0 ? titleOverlap / candTokenSet.size : 0;

  let score = 0;

  if (!normCand || !normTarget) {
    score -= 100;
  } else if (normCandFull === normTargetFull || normCand === normTarget) {
    score += 85;
  } else if (
    (normCand.includes(normTarget) || normTarget.includes(normCand)) &&
    titleRecall >= 0.75 &&
    titlePrecision >= 0.45
  ) {
    score += 62;
  } else if (titleRecall >= 0.65) {
    score += Math.round(titleRecall * 45 + titlePrecision * 18);
  } else if (titleRecall > 0) {
    score += Math.round(titleRecall * 22) - 45;
  } else {
    score -= 120;
  }

  // Sequel / trailing number parity guard (e.g. "80 Lakh" vs "80 Lakh 2")
  const targetNums = new Set((normTarget.match(/\b\d+\b/g) || []));
  const candNums = new Set((normCand.match(/\b\d+\b/g) || []));
  if (targetNums.size !== candNums.size || [...targetNums].some((n) => !candNums.has(n))) {
    score -= 35;
  }

  // Multi-artist matching (credits can list composer first or singers in any order)
  let artistMatched = false;
  if (artists.length > 0 && candArtistRaw) {
    const normCandArtistAll = normalizeMatchString(candArtistRaw);
    const candArtistTokenSet = new Set(tokenizeNormalized(candArtistRaw));

    let bestArtistScore = 0;
    for (let i = 0; i < artists.length; i++) {
      const aNorm = normalizeMatchString(artists[i]);
      if (!aNorm) continue;
      if (
        normCandArtistAll === aNorm ||
        candArtists.some((ca) => normalizeMatchString(ca) === aNorm) ||
        (aNorm.length >= 4 && normCandArtistAll.includes(aNorm))
      ) {
        artistMatched = true;
        // Slightly higher reward for primary/vocal match, strong reward for any credited artist
        bestArtistScore = Math.max(bestArtistScore, i === 0 ? 52 : 44);
      } else {
        const aTokens = tokenizeNormalized(aNorm);
        const hits = aTokens.filter((t) => t.length >= 3 && candArtistTokenSet.has(t)).length;
        if (aTokens.length > 0 && hits / aTokens.length >= 0.5) {
          artistMatched = true;
          bestArtistScore = Math.max(bestArtistScore, 30);
        }
      }
    }

    if (artistMatched) {
      score += bestArtistScore;
    } else {
      // Candidate has completely different artist(s)
      score -= 48;
    }
  }

  // Variant tag parity guard (remix, slowed, reverb, acoustic, reprise, karaoke, cover, etc.)
  const targetTags = extractVariantTags(`${targetTitle} ${targetArtist}`);
  const candTags = extractVariantTags(`${candTitleRaw} ${candArtistRaw} ${candidate.albumName || ''}`);
  for (const tag of candTags) {
    if (!targetTags.has(tag)) {
      score -= tag === 'version' ? 18 : 135;
    } else {
      score += 22;
    }
  }
  for (const tag of targetTags) {
    if (!candTags.has(tag) && ['remix', 'reprise', 'unplugged', 'acoustic', 'lofi', 'live'].includes(tag)) {
      score -= 22;
    }
  }

  // Duration proximity scoring & mismatch rejection
  let durationDiffSec: number | null = null;
  if (
    targetDurationSec &&
    targetDurationSec >= 30 &&
    typeof candidate.duration === 'number' &&
    candidate.duration >= 30
  ) {
    const diff = Math.abs(candidate.duration - targetDurationSec);
    durationDiffSec = diff;
    if (diff <= 3) score += 36;
    else if (diff <= 8) score += 22;
    else if (diff <= 15) score += 6;
    else if (diff <= 26) score -= 14;
    else score -= 58 + Math.min(80, Math.round((diff - 26) * 2));
  }

  const hasSynced = hasValidSyncedLines(candidate.syncedLyrics);
  if (hasSynced) {
    score += 14;
  }

  return {
    candidate,
    score,
    hasSynced,
    titleRecall,
    artistMatched,
    durationDiffSec,
  };
}

export function selectBestLyricsCandidate<T extends RawLyricsCandidate>(
  candidates: T[],
  targetTitle: string,
  targetArtist: string,
  targetDurationSec?: number
): { synced: ScoredLyricsCandidate<T> | null; plain: ScoredLyricsCandidate<T> | null; best: ScoredLyricsCandidate<T> | null } {
  const scored = candidates
    .filter(
      (c) =>
        c &&
        !c.instrumental &&
        (hasValidSyncedLines(c.syncedLyrics) || hasValidPlainText(c.plainLyrics))
    )
    .map((c) => scoreLyricsCandidate(c, targetTitle, targetArtist, targetDurationSec))
    .filter((s) => s.titleRecall >= 0.5 && s.score >= 38)
    .sort((a, b) => b.score - a.score);

  const synced = scored.find((s) => s.hasSynced) ?? null;
  const plain = scored.find((s) => hasValidPlainText(s.candidate.plainLyrics)) ?? null;

  // Prefer synced unless a plain candidate is overwhelmingly closer in artist/duration than a bad sync
  const best = synced ?? plain ?? null;
  return { synced, plain, best };
}
