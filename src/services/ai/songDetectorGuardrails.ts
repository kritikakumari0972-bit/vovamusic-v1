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

export function extractCoreTitleStrict(title: unknown): string {
  if (!title) return '';
  if (typeof title === 'object' && title !== null) {
    const obj = title as { title?: string; name?: string };
    title = obj.title || obj.name || '';
  }
  let clean = decodeBasicHtmlEntities(String(title));
  clean = clean.replace(
    /[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(s|al)?(\s*video)?|audio|video|4k|8k|hd|1080p|remastered|visualizer|acoustic(\s*version)?|live|unplugged|mashup|remix)\s*[\)\]]/gi,
    ''
  );
  clean = clean.replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, '');
  clean = clean.replace(/\s+by\s+.*$/i, '');
  clean = clean.replace(
    /\s*[-–—]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(al)?\s*video|4k|8k|hd|audio|video).*$/gi,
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
    .replace(/ee+|ea|ie|ei/g, 'i')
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

export function phraseCoverageStrict(queryStr: string, candidateStr: string): number {
  const qTokens = normalizeTextForMatch(queryStr).split(' ').filter((w) => w.length >= 2);
  const cTokens = normalizeTextForMatch(candidateStr).split(' ').filter((w) => w.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let matchedSum = 0;
  for (const qt of qTokens) {
    let best = 0;
    for (const ct of cTokens) {
      const sim = tokenFuzzySim(qt, ct);
      if (sim > best) best = sim;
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

export function isTributeOrImpostorArtist(artist: string, rawQuery = ''): boolean {
  const a = decodeBasicHtmlEntities(String(artist || '')).trim();
  const q = String(rawQuery || '').toLowerCase();
  if (!a) return false;
  if (
    /^(?:hello\s+i'?m|hi\s+i'?m|originally\s+performed\s+by|made\s+famous\s+by|tribute\s+to|in\s+the\s+style\s+of|cover(?:ed)?\s+by|sound[\s-]?alike)\b/i.test(
      a
    ) &&
    !q.includes(a.toLowerCase())
  ) {
    return true;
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
  const checkText = parenTags.length > 0 ? parenTags.join(' ') : t;
  if (/\b(?:reloaded|reprise|recreated|remake)\b/i.test(checkText)) return 'reloaded';
  if (/\b(?:acoustic|unplugged)\b/i.test(checkText)) return 'acoustic';
  if (/\b(?:vers[ií]on\s+salsa|salsa(?:\s+version)?|vers[ií]on\s+cumbia|cumbia|merengue|bachata)\b/i.test(checkText)) return 'latin-alt';
  if (/\b(?:remix|rework|bootleg|club\s*mix|extended\s*mix|vip\s*mix|dj\s+mix)\b/i.test(checkText)) return 'remix';
  if (/\b(?:slowed|sped\s*up|speed\s*up|reverb|lofi|lo[\s-]?fi|nightcore|8d)\b/i.test(checkText)) return 'lofi-speed';
  if (/\b(?:karaoke|instrumental)\b/i.test(checkText)) return 'instrumental';
  if (/\b(?:live|concert)\b/i.test(checkText)) return 'live';
  if (/\b(?:demo|alternate)\b/i.test(checkText)) return 'demo';
  return '';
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
    if (candCombinedTokens.some((ct) => ct === qc || tokenFuzzySim(qc, ct) >= 0.84)) {
      contentOverlapCount++;
    }
  }

  const directTitleHit =
    Boolean(
      coreTitle &&
        (coreTitle === qNorm ||
          (lookupQuery && lookupTitle === lookupQuery) ||
          titleSim >= 0.80 ||
          (qTokens.length <= 3 && titleCov >= 0.65) ||
          (qTokens.length >= 4 && titleCov >= 0.72 && revTitleCov >= 0.62))
    );

  // Handles combined searches like "chaleya jawan", "kesariya arijit", "blinding lites weeknd"
  const songTitleContainedInQuery =
    Boolean(coreTitle) && coreTitle.split(' ').filter(Boolean).length >= 1 && revTitleCov >= 0.72;
  const queryContextMatchesArtistOrAlbum = artistCov >= 0.45 || albumCov >= 0.60;
  const directComboHit =
    Boolean(
      (songTitleContainedInQuery && queryContextMatchesArtistOrAlbum) ||
        (comboTokensMatch >= 0.72 && titleCov >= 0.35 && (qContent.length <= 2 || contentOverlapCount >= Math.ceil(qContent.length * 0.65)))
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

export interface VerifiedTrackScoreInput {
  trackTitle: string;
  trackArtist: string;
  trackAlbum?: string;
  rawScore: number;
  targetTitle: string;
  targetArtist: string;
}

export function isVerifiedTrackRelevant(input: VerifiedTrackScoreInput): boolean {
  if (isEmojiOrStylizedSpamCandidate(input.trackTitle, input.trackArtist)) return false;
  if (isTributeOrImpostorArtist(input.trackArtist)) return false;

  const coreT = extractCoreTitleStrict(input.trackTitle);
  const lookupT = cleanTitleForLookupStrict(input.trackTitle);
  const normA = normalizeTextForMatch(input.trackArtist);
  const candTargetNorm = normalizeTextForMatch(input.targetTitle);
  const candTargetLookup = cleanTitleForLookupStrict(input.targetTitle);
  const candArtistNorm = normalizeTextForMatch(input.targetArtist);

  if (!coreT || !candTargetNorm) return false;

  const titleMatched =
    coreT === candTargetNorm ||
    (Boolean(candTargetLookup) && lookupT === candTargetLookup) ||
    tokenFuzzySim(candTargetNorm, coreT) >= 0.78 ||
    (phraseCoverageStrict(candTargetNorm, coreT) >= 0.65 && phraseCoverageStrict(coreT, candTargetNorm) >= 0.55);

  if (!titleMatched) return false;

  if (candArtistNorm && !/^(?:unknown|popular artist|official artist|artist)$/i.test(candArtistNorm)) {
    const artCov = phraseCoverageStrict(candArtistNorm, normA);
    const revArtCov = phraseCoverageStrict(normA, candArtistNorm);
    if (artCov < 0.35 && revArtCov < 0.35 && input.rawScore < 2000) {
      return false;
    }
  }

  return input.rawScore >= 800;
}

export const STRICT_MULTIWORD_MOVIE_ALLOWLIST = new Set([
  'aashiqui 2', 'yeh jawaani hai deewani', 'yjhd', 'kabir singh', 'shershaah',
  'ae dil hai mushkil', 'adhm', 'jab we met', 'dilwale dulhania le jayenge', 'ddlj',
  '3 idiots', 'om shanti om', 'dil se', 'zindagi na milegi dobara', 'znmd',
  'hum aapke hain koun', 'kal ho naa ho', 'veer zaara', 'bajirao mastani',
  'stree 2', 'kuch kuch hota hai', 'kabhi khushi kabhie gham', 'rang de basanti',
  'taare zameen par', 'ek villain', 'half girlfriend', 'sanam teri kasam',
  'gully boy', 'dil chahta hai', 'student of the year', 'wake up sid',
  'jab tak hai jaan', 'kapoor and sons', 'slumdog millionaire', 'la la land',
  'frozen 2', 'squid game', 'spider man into the spider verse',
  'guardians of the galaxy', 'top gun', 'pushpa 2', 'kalki 2898 ad',
]);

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
