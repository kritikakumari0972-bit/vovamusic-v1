export * from './classicCatalogRegistry.ts';
import {
  CANONICAL_CLASSIC_TITLE_ALIASES,
  canonicalClassicTitleKey,
} from './classicCatalogRegistry.ts';
import {
  COMMON_NON_DISTINCTIVE_ARTIST_TOKENS,
  isKnownCoverOrKnockoffArtist,
  hasWholeWordToken,
} from './junkMusicFilter.ts';

export function decodeBasicHtmlEntities(text: string): string {
  return String(text || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function normalizeTextForMatch(t: unknown): string {
  if (!t) return '';
  if (typeof t === 'object' && t !== null) {
    const obj = t as { name?: string; title?: string };
    t = obj.name || obj.title || '';
  }
  return String(t)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\b([a-z])\.([a-z])\.([a-z])(?:\.([a-z]))?\.?\b/g, '$1$2$3$4')
    .replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2')
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/([a-z0-9])@([a-z0-9])/g, '$1a$2')
    .replace(/[\(\)\[\]\{\}\-–—_\.:,"'’“”!\\\/|?#*~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanTitleForLookupStrict(raw: string): string {
  if (!raw) return '';
  return decodeBasicHtmlEntities(raw)
    .toLowerCase()
    .replace(/\b([a-z])\.([a-z])\.([a-z])(?:\.([a-z]))?\.?\b/g, '$1$2$3$4')
    .replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2')
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/\s*[\(\[].*?[\)\]]/g, '')
    .replace(/\s*[-–—]\s*(official|music|video|audio|lyrics|hd|4k|remastered).*$/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripFeaturedCredits(raw: string): string {
  return String(raw || '')
    .replace(/[\(\[]\s*(?:feat|ft|featuring|with)\.?\s+[^)\]]+[\)\]]/gi, ' ')
    .replace(/\s+(?:feat|ft|featuring)\.?\s+[^(\[\-|•]+$/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractCoreTitleStrict(title: unknown): string {
  if (!title) return '';
  if (typeof title === 'object' && title !== null) {
    const obj = title as { title?: string; name?: string };
    title = obj.title || obj.name || '';
  }
  let clean = decodeBasicHtmlEntities(String(title));
  clean = stripFeaturedCredits(clean);
  clean = clean.replace(
    /[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(s|al)?(\s*video)?|audio|video|4k|8k|hd|1080p|remaster(?:ed)?(?:\s*\d{4})?|visualizer|acoustic(\s*version)?|live|unplugged|mashup|remix|album\s*version|original\s*version|single\s*version|film\s*version|indian\s*version|hindi\s*version|coke\s*studio[^)\]]*)\s*[\)\]]/gi,
    ''
  );
  clean = clean.replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, '');
  clean = clean.replace(/\s+by\s+.*$/i, '');
  clean = clean.replace(
    /\s*[-–—]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(al)?\s*video|4k|8k|hd|audio|video|phonk|remix|lofi|lo[\s-]?fi|slowed(?:\s*\+?\s*reverb)?).*$/gi,
    ''
  );
  clean = clean.split('|')[0].trim();
  clean = clean.replace(/\b(full\s*(video|song)|official\s*(music\s*)?video|lyric(al)?\s*video|4k|8k|1080p|uhd)\b/gi, '');
  return normalizeTextForMatch(clean);
}

export function damerauLevenshteinDist(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  if (Math.abs(la - lb) > 6) return Math.abs(la - lb) + 4;

  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[la][lb];
}

export function phoneticToken(raw: string): string {
  let t = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!t) return '';
  t = t
    .replace(/ight/g, 'it')
    .replace(/igh/g, 'i')
    .replace(/cch|chh/g, 'ch')
    .replace(/ph/g, 'f')
    .replace(/gh/g, 'g')
    .replace(/kh/g, 'k')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/sh/g, 's')
    .replace(/zh/g, 'z')
    .replace(/q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/z/g, 's')
    .replace(/ck/g, 'k')
    .replace(/aa+/g, 'a')
    .replace(/au|aw/g, 'o')
    .replace(/ee+|ea|ie|ei|iy/g, 'i')
    .replace(/eh|ae|ay/g, 'e')
    .replace(/oo+|ou/g, 'u')
    .replace(/([aeiou][bcdfghjklmnpqrstvwxyz])e(s?)$/g, '$1$2')
    .replace(/(.)\1+/g, '$1');
  return t;
}

export function phoneticPhrase(raw: string): string {
  return normalizeTextForMatch(raw)
    .split(/\s+/)
    .filter(Boolean)
    .map(phoneticToken)
    .filter(Boolean)
    .join(' ');
}

export function tokenFuzzySim(rawA: string, rawB: string): number {
  const a = normalizeTextForMatch(rawA).replace(/\s+/g, '');
  const b = normalizeTextForMatch(rawB).replace(/\s+/g, '');
  if (!a || !b) return 0;
  if (a === b) return 1;

  const pa = phoneticToken(a);
  const pb = phoneticToken(b);
  if (pa && pb && pa === pb) return 0.96;

  const distRaw = damerauLevenshteinDist(a, b);
  const simRaw = Math.max(0, 1 - distRaw / Math.max(a.length, b.length));

  let simPhonetic = 0;
  if (pa && pb) {
    const distPhon = damerauLevenshteinDist(pa, pb);
    simPhonetic = Math.max(0, 1 - distPhon / Math.max(pa.length, pb.length)) * 0.95;
  }

  let prefixBonus = 0;
  if (Math.min(a.length, b.length) >= 5 && Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.72 && (a.startsWith(b) || b.startsWith(a))) {
    prefixBonus = 0.85;
  }

  return Math.max(simRaw, simPhonetic, prefixBonus);
}

export function areSpacelessEqual(a: string, b: string): boolean {
  const ca = normalizeTextForMatch(a).replace(/\s+/g, '');
  const cb = normalizeTextForMatch(b).replace(/\s+/g, '');
  return Boolean(ca && cb && ca === cb);
}

export function areTitleEquivalent(a: string, b: string): boolean {
  if (areSpacelessEqual(a, b)) return true;
  const na = normalizeTextForMatch(a).replace(/^the\s+/, '').trim();
  const nb = normalizeTextForMatch(b).replace(/^the\s+/, '').trim();
  return Boolean(na && nb && (na === nb || na.replace(/\s+/g, '') === nb.replace(/\s+/g, '')));
}

export function hasUnrequestedFeatVariant(rawTitle: string, rawQuery: string): boolean {
  const m = String(rawTitle || '').match(/[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[\)\]]/i);
  if (!m?.[1]) return false;
  const guestTokens = normalizeTextForMatch(m[1]).split(/\s+/).filter((w) => w.length >= 3);
  if (guestTokens.length === 0) return false;
  const qNorm = normalizeTextForMatch(rawQuery || '');
  return !guestTokens.some((tok) => qNorm.includes(tok));
}

const ROMAN_TO_DIGIT: Record<string, string> = {
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
};

function normalizeSequelToken(rawTok: string): string {
  const t = String(rawTok || '').toLowerCase().trim();
  if (!t) return '';
  if (ROMAN_TO_DIGIT[t]) return ROMAN_TO_DIGIT[t];
  return t.replace(/\.0$/, '');
}

/**
 * Extracts explicit sequel / part marker (e.g. "2" from "80 LAKH 2" or "Part 2", "2.0" -> "2"),
 * while never confusing leading title numbers (e.g. "80 Lakh", "52 Bars", "295", "505").
 */
export function extractSequelMarker(rawTitle: string): string {
  const core = extractCoreTitleStrict(rawTitle || '');
  if (!core) return '';

  const partMatch = core.match(/\b(?:part|pt|vol|volume|chapter|ch|season)\s*\.?\s*([2-9]|1[0-5]|ii|iii|iv|v|vi)\b/i);
  if (partMatch?.[1]) {
    return normalizeSequelToken(partMatch[1]);
  }

  const decMatch = String(rawTitle || '')
    .toLowerCase()
    .replace(/[\(\[]\s*(?:feat|ft|featuring|from)\b[^)\]]*[\)\]]/gi, ' ')
    .match(/[a-z].*?\b([2-9]\.0)\b/);
  if (decMatch?.[1]) {
    return normalizeSequelToken(decMatch[1]);
  }

  const tokens = core.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const last = tokens[tokens.length - 1];
    const prev = tokens[tokens.length - 2];
    const hasAlphabeticPrev = /[a-z]/.test(tokens.slice(0, -1).join(' '));
    // Match trailing "2..9" or Roman "ii..vi", ignoring dates/years or "1" unless Part 1
    if (
      hasAlphabeticPrev &&
      !/^(?:part|pt|vol|volume|chapter|ch|season)$/.test(prev) &&
      (/^[2-9]$/.test(last) || /^(?:ii|iii|iv|v|vi)$/.test(last))
    ) {
      return normalizeSequelToken(last);
    }
  }

  return '';
}

export function hasUnrequestedSequelOrPartNumber(candidateTitle: string, rawQuery: string): boolean {
  const candMarker = extractSequelMarker(candidateTitle);
  if (!candMarker) return false;
  const queryMarker = extractSequelMarker(rawQuery);
  if (queryMarker === candMarker) return false;

  const qNorm = normalizeTextForMatch(rawQuery || '');
  if (!qNorm) return true;
  const qTokens = qNorm.split(/\s+/).filter(Boolean);
  if (qTokens.some((tok) => normalizeSequelToken(tok) === candMarker)) {
    return false;
  }
  return true;
}

const COMPOUND_SPLIT_PREFIX_RE = /^(bad|good|big|old|new|hot|cold|dark|high|low|top|one|two|red|blue|gold|dead|sad|mad|soft|hard|wild|real|fake|last|first|fast|slow|rock|pop|sun|moon|star|day|night|rain|fire|ice|heart|soul|mind|play|super|hyper|ultra|over|under|black|white|sweet|dirty|crazy|free|deep|full|long|hard)$/i;
const COMPOUND_SPLIT_SUFFIX_RE = /^(boy|boys|girl|girls|man|men|woman|women|star|stars|night|nights|day|days|time|way|life|love|song|songs|beat|beats|king|queen|mind|eyes|out|back|down|up|light|lights|burn|side|line|game|town|land|ride|step|drop|flip|work|home|world)$/i;

export function generateSpacedQueryVariants(rawQuery: string): string[] {
  const norm = normalizeTextForMatch(rawQuery);
  if (!norm) return [];
  const tokens = norm.split(' ').filter(Boolean);
  let changed = false;
  const expandedTokens = tokens.map((tok) => {
    if (tok.length < 5) return tok;
    for (let splitAt = 2; splitAt <= tok.length - 2; splitAt++) {
      const left = tok.slice(0, splitAt);
      const right = tok.slice(splitAt);
      if (COMPOUND_SPLIT_PREFIX_RE.test(left) && COMPOUND_SPLIT_SUFFIX_RE.test(right)) {
        changed = true;
        return `${left} ${right}`;
      }
    }
    return tok;
  });
  if (!changed) return [];
  const variant = expandedTokens.join(' ').replace(/\s+/g, ' ').trim();
  return variant && variant !== norm ? [variant] : [];
}

export function extractCrossoverOperands(rawQuery: string): { isCrossover: boolean; left: string; right: string } | null {
  const cleaned = normalizeTextForMatch(rawQuery);
  const m = cleaned.match(/^(.{2,}?)\s+x\s+(.{2,})$/i);
  if (!m) return null;
  const left = m[1].trim();
  const right = m[2].trim();
  if (!left || !right) return null;
  return { isCrossover: true, left, right };
}

export function isExplicitCrossoverOrEditQuery(rawQuery: string): boolean {
  const q = String(rawQuery || '').toLowerCase();
  if (extractCrossoverOperands(q)) return true;
  return /\b(?:remix|mashup|dark\s*flip|flip|bootleg|edit|lofi|lo[\s-]?fi|phonk|slowed|sped\s*up|speed\s*up)\b/i.test(q);
}

export function phraseCoverageStrict(queryStr: string, candidateStr: string): number {
  const qTokens = normalizeTextForMatch(queryStr).split(' ').filter((w) => w.length >= 2);
  const cTokens = normalizeTextForMatch(candidateStr).split(' ').filter((w) => w.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let matchedSum = 0;
  for (let qi = 0; qi < qTokens.length; qi++) {
    const qt = qTokens[qi];
    let best = 0;
    for (let ci = 0; ci < cTokens.length; ci++) {
      const ct = cTokens[ci];
      const sim = tokenFuzzySim(qt, ct);
      if (sim > best) best = sim;
      // Compound word bridge: "badboy" matches adjacent ["bad", "boy"]
      if (best < 0.95 && ci + 1 < cTokens.length && qt.length >= 5) {
        const joined2 = `${ct}${cTokens[ci + 1]}`;
        const joinedSim2 = tokenFuzzySim(qt, joined2);
        if (joinedSim2 > best) best = joinedSim2;
        if (best < 0.95 && ci + 2 < cTokens.length) {
          const joined3 = `${joined2}${cTokens[ci + 2]}`;
          const joinedSim3 = tokenFuzzySim(qt, joined3);
          if (joinedSim3 > best) best = joinedSim3;
        }
      }
      // Split query bridge: ["bad", "boy"] matches single target token "badboy"
      if (best < 0.95 && qi + 1 < qTokens.length && ct.length >= 5) {
        const qJoined = `${qt}${qTokens[qi + 1]}`;
        if (tokenFuzzySim(qJoined, ct) >= 0.90) {
          best = 0.96;
        }
      } else if (best < 0.95 && qi > 0 && ct.length >= 5) {
        const qJoinedPrev = `${qTokens[qi - 1]}${qt}`;
        if (tokenFuzzySim(qJoinedPrev, ct) >= 0.90) {
          best = 0.96;
        }
      }
    }
    if (best >= 0.76) {
      matchedSum += best;
    }
  }
  return matchedSum / qTokens.length;
}

export const LYRIC_AND_CLUE_STOPWORDS = new Set([
  'i', 'me', 'my', 'mine', 'myself', 'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers',
  'it', 'its', 'we', 'us', 'our', 'ours', 'they', 'them', 'their', 'theirs',
  'the', 'a', 'an', 'and', 'or', 'but', 'nor', 'so', 'yet', 'for', 'with', 'without', 'about',
  'in', 'on', 'at', 'to', 'from', 'of', 'by', 'as', 'into', 'over', 'under', 'through',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'done',
  'have', 'has', 'had', 'will', 'would', 'can', 'could', 'shall', 'should', 'may', 'might', 'must',
  'that', 'this', 'these', 'those', 'what', 'which', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how',
  'all', 'some', 'any', 'no', 'not', 'only', 'just', 'very', 'more', 'most', 'there', 'here', 'then', 'now',
  'oh', 'ooh', 'ah', 'ahh', 'yeah', 'yah', 'ya', 'na', 'la', 'da', 'hey', 'uh',
  'song', 'songs', 'track', 'tracks', 'music', 'audio', 'video', 'lyrics', 'lyric', 'verse', 'chorus',
  'goes', 'going', 'like', 'sing', 'sings', 'singing', 'sang', 'find', 'search', 'identify', 'detect',
  'tell', 'please', 'pls', 'name', 'called', 'gaana', 'gana', 'konsa', 'english', 'hindi', 'punjabi',
  'bollywood', 'hollywood', 'korean', 'tamil', 'telugu', 'viral', 'reels', 'tiktok', 'instagram',
  'hai', 'hain', 'ho', 'hoon', 'hu', 'tha', 'thi', 'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'main',
  'par', 'pe', 'aur', 'bhi', 'toh', 'hi', 'jo', 'jab', 'ab', 'sab', 'ye', 'yeh', 'wo', 'woh', 'kya',
  'tu', 'tum', 'hum', 'tera', 'tere', 'teri', 'mera', 'mere', 'meri',
]);

export function extractContentTokens(raw: string): string[] {
  return normalizeTextForMatch(raw)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !LYRIC_AND_CLUE_STOPWORDS.has(w));
}

export function normalizeLyricText(raw: string): string {
  return normalizeTextForMatch(raw)
    .replace(/\b(?:o+h+|o+o+h+)\b/g, 'oh')
    .replace(/\b(?:a+h+|a+a+h+)\b/g, 'ah')
    .replace(/\b(?:y+e+a+h+|y+a+h+)\b/g, 'yeah')
    .replace(/\bi\s*m\b|\bim\b/g, 'i am')
    .replace(/\byou\s*re\b|\byoure\b/g, 'you are')
    .replace(/\bdon\s*t\b|\bdont\b/g, 'do not')
    .replace(/\bcan\s*t\b|\bcant\b/g, 'cannot')
    .replace(/\bwon\s*t\b|\bwont\b/g, 'will not')
    .replace(/\bgonna\b/g, 'going to')
    .replace(/\bwanna\b/g, 'want to')
    .replace(/\bgotta\b/g, 'got to')
    .replace(/\b(?:cuz|cos|cause)\b/g, 'because')
    .replace(/\bhain\b/g, 'hai')
    .replace(/\bmein\b/g, 'main')
    .replace(/\btoh\b/g, 'to')
    .replace(/\byeh\b/g, 'ye')
    .replace(/\bwoh\b/g, 'wo')
    .replace(/\bkuchh\b/g, 'kuch')
    .replace(/\bkyun\b/g, 'kyu')
    .replace(/\bhoon\b/g, 'hu')
    .replace(/\bpyaar\b/g, 'pyar')
    .replace(/\bbaarish\b/g, 'barish')
    .replace(/\bdeewana\b/g, 'diwana')
    .replace(/\bpaani\b/g, 'pani')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface LyricMatchResult {
  ratio: number;
  exactSubstring: boolean;
  snippet?: string;
}

export function measureLyricMatchQualityStrict(lyricsText: string, cleanQuery: string): LyricMatchResult {
  if (!lyricsText || !cleanQuery) return { ratio: 0, exactSubstring: false };
  const qNorm = normalizeLyricText(cleanQuery);
  const qPhon = phoneticPhrase(qNorm);
  const lyrNorm = normalizeLyricText(lyricsText);
  const lyrPhon = phoneticPhrase(lyrNorm);
  if (!qNorm || !lyrNorm) return { ratio: 0, exactSubstring: false };

  const lines = lyricsText
    .replace(/\[\d+:\d+(?:\.\d+)?\]/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const qWords = qNorm.split(' ').filter((w) => w.length >= 2);
  const contentWords = qWords.filter((w) => w.length >= 3 && !LYRIC_AND_CLUE_STOPWORDS.has(w));
  if (qWords.length === 0) return { ratio: 0, exactSubstring: false };

  let bestWindowLine = '';
  let bestWindowScore = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawWin = lines[i + 1] ? `${lines[i]} ${lines[i + 1]}` : lines[i];
    const wNorm = normalizeLyricText(rawWin);
    const wPhon = phoneticPhrase(wNorm);
    if (!wNorm) continue;

    if (
      (qWords.length >= 3 || qNorm.length >= 10) &&
      (wNorm.includes(qNorm) ||
        (qPhon.length >= 12 && wPhon.includes(qPhon)) ||
        (qWords.length >= 4 && qNorm.includes(wNorm) && wNorm.length >= 14))
    ) {
      return { ratio: 1, exactSubstring: true, snippet: lines[i].slice(0, 110) };
    }

    // Without enough non-stopword tokens, never guess from scattered word overlaps
    if (contentWords.length < 2) continue;

    const wTokens = wNorm.split(' ').filter(Boolean);
    let contentMatched = 0;
    let lastMatchIdx = -1;
    let inOrderHits = 0;

    for (const cw of contentWords) {
      let foundIdx = -1;
      for (let wi = 0; wi < wTokens.length; wi++) {
        if (wTokens[wi] === cw || tokenFuzzySim(cw, wTokens[wi]) >= 0.86) {
          foundIdx = wi;
          if (wi > lastMatchIdx) break;
        }
      }
      if (foundIdx >= 0) {
        contentMatched++;
        if (foundIdx >= lastMatchIdx) inOrderHits++;
        lastMatchIdx = foundIdx;
      }
    }

    if (contentMatched < 2) continue;

    let allMatched = 0;
    for (const qw of qWords) {
      if (wTokens.some((wt) => wt === qw || tokenFuzzySim(qw, wt) >= 0.86)) {
        allMatched++;
      }
    }

    const contentCov = contentMatched / contentWords.length;
    const allCov = allMatched / qWords.length;
    const orderBoost = inOrderHits / contentWords.length;

    if (contentCov < 0.66 || allCov < 0.56) continue;

    const combined = contentCov * 0.62 + allCov * 0.20 + orderBoost * 0.18;
    if (combined > bestWindowScore) {
      bestWindowScore = combined;
      bestWindowLine = lines[i];
    }
  }

  if (
    (qNorm.length >= 12 && (qWords.length >= 3 || contentWords.length >= 2) && lyrNorm.includes(qNorm)) ||
    (qPhon.length >= 14 && contentWords.length >= 2 && lyrPhon.includes(qPhon))
  ) {
    return {
      ratio: 1,
      exactSubstring: true,
      snippet: bestWindowLine ? bestWindowLine.slice(0, 110) : undefined,
    };
  }

  if (bestWindowScore >= 0.88 && qWords.length >= 4 && contentWords.length >= 3) {
    return { ratio: 1, exactSubstring: true, snippet: bestWindowLine.slice(0, 110) };
  }

  return {
    ratio: bestWindowScore >= 0.66 ? bestWindowScore : 0,
    exactSubstring: false,
    snippet: bestWindowScore >= 0.66 && bestWindowLine ? bestWindowLine.slice(0, 110) : undefined,
  };
}

export function isEmojiOrStylizedSpamCandidate(title: string, artist: string): boolean {
  const combined = `${title || ''} ${artist || ''}`.trim();
  if (!combined) return true;
  // Reject mathematical bold/sans/enclosed vanity spam accounts (e.g. "𝗥𝗜𝗗𝗭𝗩𝗘𝗥𝗦𝗘 🅴", emoji-laden slop)
  if (/[\u{1D400}-\u{1D7FF}\u{1F100}-\u{1F1FF}]/u.test(combined)) {
    return true;
  }
  const emojiMatches = combined.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu);
  if (emojiMatches && emojiMatches.length >= 2) {
    return true;
  }
  return false;
}

const FAMOUS_SOLO_OR_DUO_IMPOSTOR_BASES = [
  'post malone', 'the weeknd', 'taylor swift', 'ed sheeran', 'billie eilish', 'dua lipa',
  'arijit singh', 'atif aslam', 'kishore kumar', 'lata mangeshkar', 'alka yagnik',
  'shreya ghoshal', 'sonu nigam', 'diljit dosanjh', 'sidhu moose wala', 'karan aujla',
  'sabrina carpenter', 'bruno mars', 'lady gaga', 'harry styles', 'travis scott',
  'linkin park', 'imagine dragons', 'nickelback', 'badshah', 'justin bieber', 'eminem',
  'drake', 'dababy', 'marwa loud', 'bigbang', 'kailash kher',
];

export function isTributeOrImpostorArtist(artist: string, rawQuery = ''): boolean {
  const a = decodeBasicHtmlEntities(String(artist || '')).trim();
  const q = String(rawQuery || '').toLowerCase();
  if (!a) return false;
  const aLower = a.toLowerCase();
  if (q && q.includes(aLower)) return false;
  if (
    /^(?:hello\s+i'?m|hi\s+i'?m|originally\s+performed\s+by|made\s+famous\s+by|tribute\s+to|in\s+the\s+style\s+of|cover(?:ed)?\s+by|sound[\s-]?alike)\b/i.test(
      a
    )
  ) {
    return true;
  }
  if (isKnownCoverOrKnockoffArtist(a, rawQuery)) {
    return true;
  }
  if (
    /\.(?:live|band|official|piano|guitar|flute|violin|sax|covers?|beats?)\b/i.test(a) ||
    /\b(?:sad\s+vibes|dark\s+vibes|lofi\s+vibes|tribute\s+(?:band|players|to)|cover\s+band|sound[\s-]?alike|united\s+studio\s+orchestra|countdown\s+singers|goldplay|sing\s+king|kidz\s+bop|rockabye\s+baby|vitamin\s+string\s+quartet|power\s+music\s+workout)\b/i.test(
      a
    )
  ) {
    return true;
  }
  // Catch superstar impersonator aliases like "Post Malone Zombie" or "Taylor Swift Band" inside single credits
  const credits = a
    .split(/[,;&\/]+|\b(?:feat|ft|featuring|with)\.?\b/i)
    .map((c) => normalizeTextForMatch(c))
    .filter(Boolean);
  for (const credit of credits) {
    for (const base of FAMOUS_SOLO_OR_DUO_IMPOSTOR_BASES) {
      if (credit !== base && credit.startsWith(`${base} `)) {
        const extra = credit.slice(base.length + 1).trim();
        if (extra && (!q || !normalizeTextForMatch(q).includes(extra))) {
          return true;
        }
      }
    }
  }
  return false;
}

export function stripWebsiteWatermarkTags(raw: string): string {
  return String(raw || '')
    .replace(/[\[\(]\s*[^\]\)]*\.(?:com|in|net|org|pk|co|io|me|vip|wap|cc)\s*[\]\)]/gi, ' ')
    .replace(/\b(?:fusionbd|pagalworld|djpunjab|mr[\s-]?jatt|songspk|mp3mad)\.com\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTrackVariantTag(title: string): string {
  const raw = decodeBasicHtmlEntities(String(title || ''));
  const t = raw.toLowerCase();
  const parenTags: string[] = [];
  const matches = raw.matchAll(/[\(\[]([^)\]]+)[\)\]]/g);
  for (const m of matches) {
    parenTags.push(m[1].toLowerCase());
  }
  const dashIdx = raw.search(/\s+[-–—]\s+/);
  if (dashIdx > 0) {
    parenTags.push(raw.slice(dashIdx + 3).toLowerCase());
  }
  const tagText = parenTags.join(' ').trim();
  const checkText = tagText || t;
  if (/\b(?:slowed|sped\s*up|speed\s*up|reverb|lofi|lo[\s-]?fi|low\s+fidelity|nightcore|daycore|8d|9d|16d|24d|hardstyle|hypertechno|chipmunks?)\b/i.test(checkText)) return 'lofi-speed';
  if (/\b(?:phonk|ultrafunk|brazilian\s*funk)\b/i.test(checkText) || /\b(?:brazilian\s*phonk|ultrafunk)\b/i.test(t)) return 'phonk';
  if (/\b(?:acoustic|unplugged|restrung|a\s*capp?ella|acapp?ella|vocals?\s+only)\b/i.test(checkText)) return 'acoustic';
  if (/\b(?:reloaded|reprise|recreated|remake|reimagined|revival|20(?:1\d|2\d)\s+version)\b|(?:bollywood|classic|retro|old)\s+revisited|\brevisited\s+vol/i.test(checkText)) return 'reloaded';
  if (/\b(?:vers[ií]on\s+salsa|salsa(?:\s+version)?|vers[ií]on\s+cumbia|cumbia|merengue|bachata|reggae(?:\s+version)?|reggaeton(?:\s+version)?|bossa(?:\s+nova)?)\b/i.test(checkText)) return 'latin-alt';
  if (
    /\b(?:indian\s+version|hindi\s+version|punjabi\s+(?:female\s+|male\s+)?version|arabic\s+version|tamil\s+version|telugu\s+version|bengali\s+version|bhojpuri\s+version|english\s+version|spanish\s+version|korean\s+version|french\s+version|female\s+version|male\s+version|sad\s+version|sufi\s+version|film\s+version|trending\s+version|edited\s+version|alternate\s+lyrics|tv\s+(?:size|version|edit)|unreale?a?sed(?:\s+version)?|version\s+by|female\s+reply|male\s+reply|reply\s+version|english\s+rendition|hindi\s+rendition|piano\s+rendition|rendition)\b/i.test(t) ||
    (tagText &&
      /\b[a-z][a-z\s.'-]{2,}\s+version\b/i.test(tagText) &&
      !/\b(?:album|original|single|radio|deluxe|clean|explicit|standard|international|master|remaster(?:ed)?|soundtrack|motion\s+picture)\s+version\b/i.test(tagText))
  ) {
    return 'alt-version';
  }
  if (
    /\b(?:remix|rmix|rework|bootleg|mashup|flip|future\s+bass|slap\s+house|tech\s+house|afro\s+house|with\s+beats|type\s+beat)\b/i.test(checkText) ||
    /\b(?:with\s+beats|type\s+beat)\b/i.test(t) ||
    /\b(?:club|extended|vip|dj|dance|dancehall|house|deep\s*house|trap|chill|dub(?:\s*up)?|radio|dhol|party|dumber|unwind|mega)\s*mix\b/i.test(checkText) ||
    (tagText && /\bmix\b/i.test(tagText) && !/\balbum\s+version\b/i.test(tagText))
  ) {
    return 'remix';
  }
  if (
    /\b(?:karaoke|instrumental|piano\s+(?:version|cover|rendition|chill|special)|for\s+piano|guitar\s+version|flute\s+(?:version|fusion)|violin\s+version|saxophone\s+version|bgm|theme\s+music)\b/i.test(checkText) ||
    (tagText && /^\s*(?:music|bgm)\s*$/i.test(tagText))
  ) {
    return 'instrumental';
  }
  if (tagText && /\b(?:live|concert|mtv\s+unplugged|from\s+the\s+first\s+take)\b/i.test(tagText)) return 'live';
  if (/\bfrom\s+the\s+first\s+take\b/i.test(t)) return 'live';
  if (tagText && /\b(?:demo|alternate|unreale?a?sed|leaked?)\b/i.test(tagText)) return 'demo';
  return '';
}

export function normalizeEffectiveDeezerRank(rank?: number): number {
  const n = Number(rank || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Deezer assigns exact 100000 as an unranked/spam placeholder floor
  if (n === 100000) return 0;
  return n;
}

export function computeCatalogPopularityScore(params: {
  playCount?: number;
  deezerRank?: number;
  ytViews?: number;
  sourceCount?: number;
  hasRegistry?: boolean;
  isCanonicalArtist?: boolean;
  isClassicOrig?: boolean;
  ytmPos?: number;
}): number {
  const plays = Math.max(0, Number(params.playCount || 0));
  const rawEffRank = normalizeEffectiveDeezerRank(params.deezerRank);
  // If JioSaavn explicitly proves this upload has virtually zero real plays (< 5,000), discount inflated Deezer algorithmic rank spikes (like 2beingBang p:3 r:611k)
  const isSuspiciousLowPlayRank =
    plays > 0 && plays < 5_000 && !params.hasRegistry && !params.isCanonicalArtist && !params.isClassicOrig;
  const effRank = isSuspiciousLowPlayRank ? Math.min(rawEffRank, 110_000) : rawEffRank;
  const ytViews = Math.max(0, Number(params.ytViews || 0));
  const sourceCount = Math.max(0, Number(params.sourceCount || 0));
  let s = 0;

  // JioSaavn play count logarithmic + tiered boost
  if (plays >= 150_000_000) {
    s += 2700 + Math.min(200, Math.floor((Math.log10(plays) - 8.17) * 200));
  } else if (plays >= 50_000_000) {
    s += 2300 + Math.min(250, Math.floor((Math.log10(plays) - 7.7) * 180));
  } else if (plays >= 10_000_000) {
    s += 1850 + Math.floor((Math.log10(plays) - 7) * 420);
  } else if (plays >= 2_000_000) {
    s += 1350 + Math.floor((Math.log10(plays) - 6.3) * 420);
  } else if (plays >= 500_000) {
    s += 850 + Math.floor((Math.log10(plays) - 5.7) * 420);
  } else if (plays >= 100_000) {
    s += 320 + Math.floor((Math.log10(plays) - 5) * 420);
  } else if (plays >= 15_000) {
    s += 90;
  } else if (plays > 0 && plays < 5_000) {
    // 1..4,999 plays -> harsh obscurity penalty (blocks 3-play/123-play junk uploads even with glitched rank)
    s -= 1950;
  } else if (plays > 0) {
    // 5,000..14,999 plays
    s -= 1150;
  }

  // Deezer worldwide rank boost (real popular hits sit at 200k-999k)
  if (effRank >= 850_000) {
    s += 2250;
  } else if (effRank >= 650_000) {
    s += 1800;
  } else if (effRank >= 400_000) {
    s += 1350;
  } else if (effRank >= 200_000) {
    s += 950;
  } else if (effRank >= 120_000) {
    s += 450;
  } else if (effRank > 0 && effRank < 50_000) {
    s -= 900;
  }

  // Combine single-source obscurity penalty when ZERO high-signal authority exists
  if (
    plays < 15_000 &&
    effRank < 120_000 &&
    ytViews < 500_000 &&
    sourceCount <= 1 &&
    !params.hasRegistry &&
    !params.isCanonicalArtist &&
    !params.isClassicOrig &&
    typeof params.ytmPos !== 'number'
  ) {
    s -= 1300;
  }

  return s;
}

export function normalizeSourceFamily(sourceTag: string): string {
  const s = String(sourceTag || '').toLowerCase();
  if (s.startsWith('ytm')) return 'ytm';
  if (s.startsWith('yt')) return 'yt';
  if (s.startsWith('lrc')) return 'lrclib';
  if (s.startsWith('saavn')) return 'saavn';
  if (s.startsWith('deezer')) return 'deezer';
  if (s.startsWith('itunes')) return 'itunes';
  if (s.startsWith('gemini')) return 'gemini';
  if (s.startsWith('wiki')) return 'wiki';
  if (s.startsWith('mb') || s.startsWith('musicbrainz')) return 'musicbrainz';
  return s || 'unknown';
}

export interface GroundingEvaluationInput {
  title: string;
  artist: string;
  album?: string;
  rawQuery: string;
  cleanQuery: string;
  lyricBoost?: LyricMatchResult;
  ytSnippetMatched?: boolean;
  geminiGrounded?: boolean;
  explicitMovie?: string;
}

export function hasGroundedQueryRelationship(input: GroundingEvaluationInput): {
  grounded: boolean;
  directTitleHit: boolean;
  directComboHit: boolean;
  hasLyricProof: boolean;
  titleCov: number;
  artistCov: number;
  albumCov: number;
  contentOverlapCount: number;
} {
  const qNorm = normalizeTextForMatch(input.cleanQuery || input.rawQuery);
  const coreTitle = extractCoreTitleStrict(input.title);
  const lookupTitle = cleanTitleForLookupStrict(input.title);
  const lookupQuery = cleanTitleForLookupStrict(input.cleanQuery || input.rawQuery);
  const normArtist = normalizeTextForMatch(input.artist);
  const normAlbum = normalizeTextForMatch(input.album || '');

  const qTokens = qNorm.split(' ').filter((w) => w.length >= 2);
  const qContent = extractContentTokens(input.cleanQuery || input.rawQuery);

  const titleSim = tokenFuzzySim(qNorm, coreTitle);
  const titleCov = phraseCoverageStrict(qNorm, coreTitle);
  const revTitleCov = phraseCoverageStrict(coreTitle, qNorm);
  const artistCov = phraseCoverageStrict(normArtist, qNorm);
  const albumCov = normAlbum ? phraseCoverageStrict(normAlbum, qNorm) : 0;
  const comboTokensMatch = phraseCoverageStrict(qNorm, `${coreTitle} ${normArtist} ${normAlbum}`);

  const candCombinedTokens = normalizeTextForMatch(`${coreTitle} ${normArtist} ${normAlbum}`)
    .split(' ')
    .filter((w) => w.length >= 2);

  let contentOverlapCount = 0;
  for (const qc of qContent) {
    if (candCombinedTokens.some((ct) => ct === qc || tokenFuzzySim(qc, ct) >= 0.78)) {
      contentOverlapCount++;
    }
  }

  const classicQKey = canonicalClassicTitleKey(input.cleanQuery || input.rawQuery);
  const classicTKey = canonicalClassicTitleKey(input.title);
  const aliasResolvedQ = CANONICAL_CLASSIC_TITLE_ALIASES[classicQKey] || classicQKey;
  const canonicalAliasMatch = Boolean(
    classicTKey &&
      (classicTKey === classicQKey ||
        classicTKey === aliasResolvedQ ||
        (aliasResolvedQ.length >= 6 && classicTKey.startsWith(`${aliasResolvedQ} `)))
  );

  const unrequestedSequel = hasUnrequestedSequelOrPartNumber(input.title, input.cleanQuery || input.rawQuery);
  const directTitleHit =
    !unrequestedSequel &&
    Boolean(
      canonicalAliasMatch ||
        (coreTitle &&
          (coreTitle === qNorm ||
            areTitleEquivalent(coreTitle, qNorm) ||
            (lookupQuery && (lookupTitle === lookupQuery || areTitleEquivalent(lookupTitle, lookupQuery))) ||
            titleSim >= 0.78 ||
            (qTokens.length <= 3 && titleCov >= 0.65) ||
            (qTokens.length >= 4 && titleCov >= 0.72 && revTitleCov >= 0.62)))
    );

  // Handles combined searches like "chaleya jawan", "kesariya arijit", "badboy badshah", "blinding lites weeknd", "kesria arjit"
  const songTitleContainedInQuery =
    Boolean(coreTitle) && coreTitle.split(' ').filter(Boolean).length >= 1 && revTitleCov >= 0.72;
  const queryContextMatchesArtistOrAlbum = artistCov >= 0.45 || albumCov >= 0.60;
  const directComboHit =
    Boolean(
      (songTitleContainedInQuery && queryContextMatchesArtistOrAlbum) ||
        (comboTokensMatch >= 0.70 && titleCov >= 0.35 && (qContent.length <= 2 || contentOverlapCount >= Math.ceil(qContent.length * 0.65))) ||
        (qContent.length >= 2 && contentOverlapCount >= qContent.length && (titleCov >= 0.5 || revTitleCov >= 0.65))
    );

  const hasLyricProof = Boolean(
    input.lyricBoost?.exactSubstring ||
      (input.lyricBoost?.ratio || 0) >= 0.66 ||
      input.ytSnippetMatched
  );

  const explicitMovieHit = Boolean(
    input.explicitMovie &&
      (normAlbum === input.explicitMovie || `${normAlbum} ${coreTitle}`.includes(input.explicitMovie))
  );

  const grounded = Boolean(
    directTitleHit || directComboHit || hasLyricProof || input.geminiGrounded || explicitMovieHit
  );

  return {
    grounded,
    directTitleHit,
    directComboHit,
    hasLyricProof,
    titleCov,
    artistCov,
    albumCov,
    contentOverlapCount,
  };
}

export interface DetectionWinnerCandidate {
  title: string;
  artist: string;
  album?: string;
  lyricsMatched: boolean;
  detectedFromMode?: string;
  score: number;
  sources: Set<string>;
  rawQuery: string;
  cleanQuery: string;
  lyricRatio?: number;
  lyricExact?: boolean;
  geminiGrounded?: boolean;
  ytSnippetMatched?: boolean;
}

export function isQualifiedDetectionWinner(cand: DetectionWinnerCandidate | undefined): boolean {
  if (!cand || !cand.title || !cand.artist) return false;
  if (isEmojiOrStylizedSpamCandidate(cand.title, cand.artist)) return false;

  const qNorm = normalizeTextForMatch(cand.cleanQuery || cand.rawQuery);
  const qTokens = qNorm.split(' ').filter(Boolean);
  const isLyricLen = qTokens.length >= 4;

  const ground = hasGroundedQueryRelationship({
    title: cand.title,
    artist: cand.artist,
    album: cand.album,
    rawQuery: cand.rawQuery,
    cleanQuery: cand.cleanQuery,
    lyricBoost: {
      ratio: cand.lyricRatio || 0,
      exactSubstring: Boolean(cand.lyricExact),
    },
    ytSnippetMatched: cand.ytSnippetMatched,
    geminiGrounded: cand.geminiGrounded,
  });

  if (!ground.grounded) return false;
  if (cand.score < 1200) return false;

  // On 4+ word lyric-like inputs, disallow casual 1-word coincidence unless lyrics, full title, or AI clue verified it
  if (isLyricLen) {
    const strongProof =
      ground.hasLyricProof ||
      cand.lyricsMatched ||
      Boolean(cand.geminiGrounded) ||
      ground.directTitleHit ||
      ground.directComboHit;
    if (!strongProof) return false;
  }

  return true;
}

export function artistsShareVerifiedPerson(artistA: string, artistB: string): {
  matched: boolean;
  isFirstNameSoundalikeMismatch: boolean;
} {
  const splitParts = (raw: string) =>
    decodeBasicHtmlEntities(raw || '')
      .split(/[,;&\/]+|\b(?:feat|ft|featuring|with)\.?\b/i)
      .map((s) => normalizeTextForMatch(s))
      .filter((s) => s.length >= 2);

  const partsA = splitParts(artistA);
  const partsB = splitParts(artistB);
  if (partsA.length === 0 || partsB.length === 0) {
    return { matched: false, isFirstNameSoundalikeMismatch: false };
  }

  let hasFirstNameMismatch = false;
  for (const pa of partsA) {
    for (const pb of partsB) {
      if (pa === pb) return { matched: true, isFirstNameSoundalikeMismatch: false };

      const ta = pa.split(' ').filter((w) => w.length >= 2);
      const tb = pb.split(' ').filter((w) => w.length >= 2);
      if (ta.length === 0 || tb.length === 0) continue;

      if (ta.length === 1 || tb.length === 1) {
        if (ta.length === 1 && tb.length === 1 && tokenFuzzySim(pa, pb) >= 0.86) {
          return { matched: true, isFirstNameSoundalikeMismatch: false };
        }
        // Handle stage aliases like "A.R. Rahman" vs "Rahman", never matching common stopwords, surnames, or common given names (e.g. "Imran" vs "Imran Khan")
        const COMMON_GIVEN_NAME_TOKENS = new Set([
          'imran', 'karan', 'arjun', 'rahul', 'rohit', 'vijay', 'aman', 'ankit', 'harsh',
          'deepak', 'pankaj', 'gaurav', 'mohit', 'ajay', 'amit', 'sanjay', 'varun', 'vishal',
          'sachin', 'nikhil', 'kunal', 'sumit', 'abhishek', 'pradeep', 'suresh', 'ramesh',
          'manoj', 'irfan', 'danish', 'salman', 'shahid', 'ranbir', 'vikram', 'aditya',
          'kabir', 'rohan', 'aryan', 'shaan', 'sonu', 'udit', 'atif', 'david', 'chris',
          'james', 'kevin', 'brian', 'jason', 'daniel', 'michael', 'justin', 'alex', 'ryan',
        ]);
        const longer = ta.length > 1 ? ta : tb;
        const single = ta.length === 1 ? ta[0] : tb[0];
        const singleFromMultiCredit = ta.length === 1 ? partsA.length > 1 : partsB.length > 1;
        if (
          single.length >= 5 &&
          !singleFromMultiCredit &&
          !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(single) &&
          !COMMON_GIVEN_NAME_TOKENS.has(single) &&
          longer.some(
            (tok) =>
              !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(tok) &&
              (tok === single || tokenFuzzySim(single, tok) >= 0.92)
          )
        ) {
          return { matched: true, isFirstNameSoundalikeMismatch: false };
        }
        continue;
      }

      // Whole-phrase containment for multi-word credits (e.g. "yo yo honey singh" contains "honey singh")
      if (
        (ta.length >= 2 && tb.length >= 2) &&
        ((pa.length >= 6 && hasWholeWordToken(pb, pa)) || (pb.length >= 6 && hasWholeWordToken(pa, pb)))
      ) {
        return { matched: true, isFirstNameSoundalikeMismatch: false };
      }

      // Both have >= 2 tokens (e.g. "Atif Aslam" vs "Aatif Rehman", "Atif Aslam" vs "Atif Rashid")
      let matchedTokens = 0;
      let matchedDistinctiveTokens = 0;
      for (const x of ta) {
        const hit = tb.find((y) => tokenFuzzySim(x, y) >= 0.84);
        if (hit) {
          matchedTokens++;
          if (!COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(x) && !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(hit)) {
            matchedDistinctiveTokens++;
          }
        }
      }
      if (matchedTokens >= 2 && matchedDistinctiveTokens >= 1 && matchedTokens / Math.min(ta.length, tb.length) >= 0.75) {
        return { matched: true, isFirstNameSoundalikeMismatch: false };
      }
      if (matchedTokens === 1 && matchedDistinctiveTokens === 1) {
        hasFirstNameMismatch = true;
      }
    }
  }

  return { matched: false, isFirstNameSoundalikeMismatch: hasFirstNameMismatch };
}

export interface VerifiedTrackScoreInput {
  trackTitle: string;
  trackArtist: string;
  trackAlbum?: string;
  rawScore: number;
  targetTitle: string;
  targetArtist: string;
  playCount?: number;
  deezerRank?: number;
  sourceCount?: number;
}

export function isVerifiedTrackRelevant(input: VerifiedTrackScoreInput): boolean {
  if (isEmojiOrStylizedSpamCandidate(input.trackTitle, input.trackArtist)) return false;
  if (isTributeOrImpostorArtist(input.trackArtist)) return false;

  const coreT = extractCoreTitleStrict(input.trackTitle);
  const lookupT = cleanTitleForLookupStrict(input.trackTitle);
  const normA = normalizeTextForMatch(input.trackArtist);
  const candTargetNorm = normalizeTextForMatch(extractCoreTitleStrict(input.targetTitle) || input.targetTitle);
  const candTargetLookup = cleanTitleForLookupStrict(input.targetTitle);
  const candArtistNorm = normalizeTextForMatch(input.targetArtist);

  if (!coreT || !candTargetNorm) return false;

  const unrequestedSequel = hasUnrequestedSequelOrPartNumber(input.trackTitle, input.targetTitle);
  const exactTitle =
    !unrequestedSequel &&
    (coreT === candTargetNorm ||
      (Boolean(candTargetLookup) && lookupT === candTargetLookup));
  const titleMatched =
    !unrequestedSequel &&
    (exactTitle ||
      tokenFuzzySim(candTargetNorm, coreT) >= 0.78 ||
      (phraseCoverageStrict(candTargetNorm, coreT) >= 0.65 && phraseCoverageStrict(coreT, candTargetNorm) >= 0.55));

  if (!titleMatched) return false;

  if (candArtistNorm && !/^(?:unknown|popular artist|official artist|artist)$/i.test(candArtistNorm)) {
    const personMatch = artistsShareVerifiedPerson(input.targetArtist, input.trackArtist);
    if (personMatch.isFirstNameSoundalikeMismatch) {
      return false;
    }
    const artCov = phraseCoverageStrict(candArtistNorm, normA);
    const revArtCov = phraseCoverageStrict(normA, candArtistNorm);
    const effRank = normalizeEffectiveDeezerRank(input.deezerRank);
    const highPopStudioMaster =
      effRank >= 180_000 ||
      (input.playCount || 0) >= 400_000 ||
      (input.sourceCount || 0) >= 2;
    const isVariant = Boolean(extractTrackVariantTag(input.trackTitle));

    if (!personMatch.matched && artCov < 0.35 && revArtCov < 0.35) {
      // Only allow composer-vs-singer divergence (e.g. "Shankar-Ehsaan-Loy" vs "Rahat Fateh Ali Khan") on high-rank exact original studio tracks
      if (!(exactTitle && !isVariant && highPopStudioMaster && input.rawScore >= 1500)) {
        if (input.rawScore < 2000) return false;
      }
    }
  }

  return input.rawScore >= 800;
}

export const STRICT_MULTIWORD_MOVIE_ALLOWLIST = new Set([
  'aashiqui 2', 'aashiqui', 'yeh jawaani hai deewani', 'yjhd', 'kabir singh', 'shershaah',
  'ae dil hai mushkil', 'adhm', 'jab we met', 'dilwale dulhania le jayenge', 'ddlj',
  '3 idiots', 'om shanti om', 'dil se', 'zindagi na milegi dobara', 'znmd',
  'hum aapke hain koun', 'kal ho naa ho', 'veer zaara', 'bajirao mastani',
  'stree 2', 'kuch kuch hota hai', 'kabhi khushi kabhie gham', 'rang de basanti',
  'taare zameen par', 'ek villain', 'half girlfriend', 'sanam teri kasam',
  'gully boy', 'dil chahta hai', 'student of the year', 'wake up sid',
  'jab tak hai jaan', 'kapoor and sons', 'slumdog millionaire', 'la la land',
  'frozen 2', 'squid game', 'spider man into the spider verse',
  'guardians of the galaxy', 'top gun', 'pushpa 2', 'kalki 2898 ad',
  'jo jeeta wohi sikandar', 'hum dil de chuke sanam', 'dil to pagal hai',
  'raja hindustani', '1942 a love story', 'rangeela', 'mohra', 'baazigar',
  'saajan', 'pardes', 'taal', 'qayamat se qayamat tak', 'kaho naa pyaar hai',
  'maine pyar kiya', 'border',
]);

export function cleanNaturalLanguageMusicQueryStrict(rawQuery: string): string {
  return String(rawQuery || '')
    .trim()
    .replace(/^(?:please\s+|pls\s+)?(?:find|search|detect|identify|tell me|what is|which is|name of|play)\s+(?:the\s+)?(?:song|track|music|gaana|gana)\s*(?:called|named|whose|with|by|from|that\s+goes\s+like|goes\s+like|lyrics)?\s*[:,-]?\s*/i, '')
    .replace(/^(?:lyrics?:|lyric\s+search:|sung\s+by|find\s+by\s+lyrics?)\s*/i, '')
    .replace(/\b(?:which\s+(?:song|track|gaana)\s+(?:is\s+this|has\s+lyrics)|what\s+song\s+goes\s+like|konsa\s+gaana\s+hai)\b/gi, '')
    .replace(/["""'']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractExplicitMovieClueStrict(rawQuery: string): string {
  const m = String(rawQuery || '').match(/\b(?:from\s+(?:the\s+)?(?:movie|film|series|show)|(?:movie|film|series|show)\s+called)\s+["']?([a-z0-9\s.&'-]{2,40})/i);
  if (m && m[1]) return normalizeTextForMatch(m[1]);
  const m2 = String(rawQuery || '').match(/^([a-z0-9\s.&'-]{2,35})\s+(?:movie|film|ost|soundtrack)\s+(?:song|songs|track|tracks)/i);
  if (m2 && m2[1]) return normalizeTextForMatch(m2[1]);
  return '';
}

export function shouldUseMovieSoundtrackMode(params: {
  rawQuery: string;
  cleanQuery: string;
  isExplicitMovieCue: boolean;
  movieTitle?: string;
  movieTrackCount: number;
  movieTopPlays: number;
  hasMatchingPopularArtist: boolean;
  hasExactNonMovieHitSong: boolean;
  queryContainsSpecificSongTitle: boolean;
}): boolean {
  if (params.movieTrackCount < 2 || !params.movieTitle) return false;
  if (params.isExplicitMovieCue) return true;

  // Never hijack an explicit artist search ("arijit singh", "queen") or specific song+movie search ("chaleya jawan")
  if (params.hasMatchingPopularArtist) return false;
  if (params.queryContainsSpecificSongTitle) return false;
  if (params.hasExactNonMovieHitSong) return false;

  const cleanNorm = normalizeTextForMatch(params.cleanQuery);
  const movieNorm = normalizeTextForMatch(params.movieTitle)
    .replace(/\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack|ost)\b/gi, '')
    .trim();
  const cleanLookup = cleanTitleForLookupStrict(params.cleanQuery);
  const movieLookup = cleanTitleForLookupStrict(movieNorm);

  // Bare implicit query must cleanly match the movie title itself (no loose prefix accidents)
  const exactMovieTitleMatch =
    Boolean(cleanNorm && movieNorm && (cleanNorm === movieNorm || (cleanLookup && movieLookup === cleanLookup)));
  if (!exactMovieTitleMatch) return false;

  if (STRICT_MULTIWORD_MOVIE_ALLOWLIST.has(cleanNorm)) return true;
  return params.movieTrackCount >= 3 && params.movieTopPlays >= 100000;
}
