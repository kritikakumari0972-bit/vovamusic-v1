/**
 * Pure, runtime-agnostic search intelligence and song-detector utilities.
 * Shared safely across server.ts (Node/Vercel), browser client, and Capacitor APK standalone mode.
 * Zero DOM, Node-only, or static asset imports.
 */

export type DetectionMode = 'lyrics' | 'url' | 'clue' | 'movie' | 'catalog' | 'voice' | 'typo';

export type SupportedMusicPlatform =
  | 'youtube'
  | 'youtube_music'
  | 'spotify'
  | 'apple_music'
  | 'jiosaavn'
  | 'deezer'
  | 'soundcloud';

export interface ParsedMusicUrl {
  rawUrl: string;
  normalizedUrl: string;
  platform: SupportedMusicPlatform;
  sourceName: string;
  trackId?: string;
  videoId?: string;
  slugTitle?: string;
}

export interface AnalyzedMusicQuery {
  raw: string;
  normalized: string;
  hasDevanagari: boolean;
  transliterated: string;
  cleaned: string;
  embeddedUrl: ParsedMusicUrl | null;
  tokens: string[];
  contentTokens: string[];
  lyricWindows: string[];
  spacedVariants: string[];
  looksLikeUrl: boolean;
  looksLikeClue: boolean;
  looksLikeLyric: boolean;
  looksLikeBroadCollection: boolean;
  isExplicitMovie: boolean;
}

export interface SearchQuickPick {
  type: 'track' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
  query: string;
}

export interface MergedSuggestionsResult {
  suggestions: string[];
  quickPicks: SearchQuickPick[];
  corrected: string | null;
}

// ============================================================================
// 1. Bounded TTL LRU Cache (prevents unbounded Map growth in long-lived servers)
// ============================================================================

export class BoundedTtlCache<K, V> {
  private readonly store = new Map<K, { value: V; expiresAt: number }>();

  constructor(
    private readonly maxEntries: number,
    private readonly defaultTtlMs: number
  ) {}

  get(key: K, nowMs = Date.now()): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= nowMs) {
      this.store.delete(key);
      return undefined;
    }
    // Refresh recency for LRU behavior
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V, ttlMs = this.defaultTtlMs, nowMs = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: nowMs + Math.max(1000, ttlMs) });
  }

  has(key: K, nowMs = Date.now()): boolean {
    return this.get(key, nowMs) !== undefined;
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}

// ============================================================================
// 2. Devanagari-to-Latin Phonetic Transliterator (Hindi script -> Hinglish)
// ============================================================================

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const INDEPENDENT_VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ee',
  उ: 'u',
  ऊ: 'oo',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऑ: 'o',
  ऍ: 'e',
};

const MATRAS: Record<string, string> = {
  '\u093E': 'a', // ा
  '\u093F': 'i', // ि
  '\u0940': 'i', // ी
  '\u0941': 'u', // ु
  '\u0942': 'oo', // ू
  '\u0943': 'ri', // ृ
  '\u0947': 'e', // े
  '\u0948': 'ai', // ै
  '\u094B': 'o', // ो
  '\u094C': 'au', // ौ
  '\u0945': 'e', // ॅ
  '\u0949': 'o', // ॉ
};

const CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'ng',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'ny',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  ळ: 'l',
  क़: 'q',
  ख़: 'kh',
  ग़: 'gh',
  ज़: 'z',
  ड़: 'r',
  ढ़: 'rh',
  फ़: 'f',
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const HALANT = '\u094D';
const NUKTA = '\u093C';
const ANUSVARA = '\u0902';
const CHANDRABINDU = '\u0901';
const VISARGA = '\u0903';

export function containsDevanagari(text: string): boolean {
  return DEVANAGARI_RE.test(text || '');
}

/**
 * Lightweight phonetic Hindi-to-Hinglish transliteration with schwa deletion at word ends,
 * tailored for Bollywood/Hindi song titles and lyrics (e.g. "तुम ही हो" -> "tum hi ho").
 */
export function transliterateDevanagariToLatin(input: string): string {
  if (!input || !DEVANAGARI_RE.test(input)) return input || '';

  const transliterateWord = (word: string): string => {
    if (!DEVANAGARI_RE.test(word)) return word;
    let out = '';
    const chars = Array.from(word);

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const next = chars[i + 1];
      const next2 = chars[i + 2];

      if (DEVANAGARI_DIGITS[ch] !== undefined) {
        out += DEVANAGARI_DIGITS[ch];
        continue;
      }
      if (INDEPENDENT_VOWELS[ch] !== undefined) {
        out += INDEPENDENT_VOWELS[ch];
        continue;
      }
      if (ch === ANUSVARA || ch === CHANDRABINDU) {
        out += 'n';
        continue;
      }
      if (ch === VISARGA) {
        out += 'h';
        continue;
      }
      if (ch === '।') {
        out += ' ';
        continue;
      }

      // Check consonant + optional nukta
      let consKey = ch;
      let consumed = 0;
      if (next === NUKTA && CONSONANTS[ch + NUKTA]) {
        consKey = ch + NUKTA;
        consumed = 1;
      } else if (next === NUKTA) {
        consumed = 1;
      }

      const cons = CONSONANTS[consKey];
      if (!cons) {
        if (ch !== HALANT && ch !== NUKTA) out += ch;
        continue;
      }

      i += consumed;
      const after = chars[i + 1];

      if (after === HALANT) {
        out += cons;
        i += 1;
        continue;
      }
      if (after && MATRAS[after] !== undefined) {
        out += cons + MATRAS[after];
        i += 1;
        continue;
      }

      // Inherent schwa: suppress at end of word (when multi-char) or before nasal at very end
      const isLast = i === chars.length - 1;
      const isFollowedOnlyByNasal =
        (after === ANUSVARA || after === CHANDRABINDU) && i + 1 === chars.length - 1;
      const isShortSingleCons = chars.length === 1;
      const nextIsConsonantEnd =
        after &&
        Boolean(CONSONANTS[after]) &&
        i + 1 === chars.length - 1 &&
        i > 0 &&
        out.length >= 2;
      const prevWasConsWithMatra = out.length >= 2 && /[aeiou]$/.test(out);
      const afterHasMatra = Boolean(after && next2 && MATRAS[next2] !== undefined);

      if ((isLast && !isShortSingleCons) || (isFollowedOnlyByNasal && out.length >= 2)) {
        out += cons;
      } else if (prevWasConsWithMatra && afterHasMatra && !nextIsConsonantEnd && i >= 2) {
        // Light medial schwa deletion for common 3+ syllable words like "केसरिया" -> "kesariya" (keep before y/r/v)
        const nextCons = after ? CONSONANTS[after] || '' : '';
        if (nextCons === 'y' || nextCons === 'r' || nextCons === 'v' || nextCons === 'l') {
          out += cons + 'a';
        } else {
          out += cons;
        }
      } else {
        out += cons + 'a';
      }
    }

    return out
      .replace(/iy$/g, 'iya')
      .replace(/nh$/g, 'n')
      .replace(/ooa/g, 'oo')
      .replace(/aaa+/g, 'aa');
  };

  return input
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? ' ' : transliterateWord(part)))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// 3. Strict Music URL Extractor & Host Allowlist (anti-SSRF)
// ============================================================================

const EMBEDDED_URL_RE = /https?:\/\/[^\s<>"'`]+/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_ID_RE = /^[A-Za-z0-9]{16,32}$/;
const NUMERIC_ID_RE = /^\d{4,20}$/;
const SAAVN_TOKEN_RE = /^[A-Za-z0-9_-]{6,32}$/;

function isPrivateOrIpHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  if (h.includes(':')) return true; // IPv6 literal
  return false;
}

function hostMatchesDomain(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  return h === domain || h.endsWith(`.${domain}`);
}

function cleanSlugSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
      .replace(/[-_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return segment.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

export function extractFirstUrl(rawInput: string): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const match = rawInput.match(EMBEDDED_URL_RE);
  if (!match) return null;
  // Strip trailing share punctuation like .,!?)
  return match[0].replace(/[.,!?;:)\]]+$/, '');
}

/**
 * Extracts and validates a music URL from raw input or share text (e.g. "Listen to https://open.spotify.com/...").
 * Uses strict domain suffix matching and rejects non-HTTP(S), IP literals, localhost, and spoofed hosts like evil-spotify.com.
 */
export function parseSupportedMusicUrl(rawInput: string): ParsedMusicUrl | null {
  const candidate = extractFirstUrl(rawInput);
  if (!candidate || candidate.length > 512) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrIpHost(host)) return null;

  // 1. YouTube / YouTube Music / youtu.be
  if (host === 'youtu.be' || hostMatchesDomain(host, 'youtube.com')) {
    const isYtMusic = host === 'music.youtube.com';
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else {
      const vParam = parsed.searchParams.get('v') || '';
      const shorts = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1] || '';
      videoId = vParam || shorts;
    }
    if (!YOUTUBE_ID_RE.test(videoId)) return null;
    const normalizedUrl = `https://www.youtube.com/watch?v=${videoId}`;
    return {
      rawUrl: candidate,
      normalizedUrl,
      platform: isYtMusic ? 'youtube_music' : 'youtube',
      sourceName: isYtMusic ? 'YouTube Music' : 'YouTube',
      videoId,
    };
  }

  // 2. Spotify (open.spotify.com / play.spotify.com)
  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const cleanPath = parsed.pathname.replace(/^\/intl-[a-z]{2}(?:-[a-z]{2})?\//i, '/');
    const trackMatch = cleanPath.match(/^\/(track|album)\/([^/]+)/i);
    if (!trackMatch) return null;
    const kind = trackMatch[1].toLowerCase();
    const id = trackMatch[2];
    if (!SPOTIFY_ID_RE.test(id)) return null;
    return {
      rawUrl: candidate,
      normalizedUrl: `https://open.spotify.com/${kind}/${id}`,
      platform: 'spotify',
      sourceName: 'Spotify',
      trackId: kind === 'track' ? id : undefined,
    };
  }

  // 3. Apple Music (music.apple.com)
  if (host === 'music.apple.com') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const iParam = parsed.searchParams.get('i') || '';
    const lastSeg = segments[segments.length - 1] || '';
    const trackId = NUMERIC_ID_RE.test(iParam)
      ? iParam
      : NUMERIC_ID_RE.test(lastSeg) && segments.includes('song')
      ? lastSeg
      : undefined;
    const slugSeg =
      segments.find((s) => s.includes('-') && !/^(?:song|album|music-video|playlist)$/i.test(s)) || '';
    const slugTitle = slugSeg ? cleanSlugSegment(slugSeg) : undefined;
    if (!trackId && (!slugTitle || slugTitle.length < 2)) return null;
    return {
      rawUrl: candidate,
      normalizedUrl: `https://music.apple.com${parsed.pathname}${trackId ? `?i=${trackId}` : ''}`,
      platform: 'apple_music',
      sourceName: 'Apple Music',
      trackId,
      slugTitle,
    };
  }

  // 4. Deezer (deezer.com / www.deezer.com)
  if (host === 'deezer.com' || host === 'www.deezer.com') {
    const cleanPath = parsed.pathname.replace(/^\/[a-z]{2}\//i, '/');
    const trackMatch = cleanPath.match(/^\/track\/(\d{4,20})(?:\/|$)/i);
    if (!trackMatch) return null;
    const trackId = trackMatch[1];
    return {
      rawUrl: candidate,
      normalizedUrl: `https://www.deezer.com/track/${trackId}`,
      platform: 'deezer',
      sourceName: 'Deezer',
      trackId,
    };
  }

  // 5. JioSaavn (jiosaavn.com / www.jiosaavn.com)
  if (host === 'jiosaavn.com' || host === 'www.jiosaavn.com') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments[0]?.toLowerCase() !== 'song' && segments[0]?.toLowerCase() !== 'album') return null;
    const slugSeg = segments[1] || '';
    const tokenSeg = segments[2] || '';
    const slugTitle = slugSeg ? cleanSlugSegment(slugSeg) : undefined;
    const trackId = SAAVN_TOKEN_RE.test(tokenSeg) ? tokenSeg : undefined;
    if (!slugTitle && !trackId) return null;
    return {
      rawUrl: candidate,
      normalizedUrl: `https://www.jiosaavn.com/${segments.slice(0, 3).join('/')}`,
      platform: 'jiosaavn',
      sourceName: 'JioSaavn',
      trackId,
      slugTitle,
    };
  }

  // 6. SoundCloud (soundcloud.com / m.soundcloud.com)
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const artistSlug = cleanSlugSegment(segments[0]);
    const trackSlug = cleanSlugSegment(segments[1]);
    if (!trackSlug || /^(?:sets|tracks|likes|followers|following|discover|stream)$/i.test(segments[1])) {
      return null;
    }
    return {
      rawUrl: candidate,
      normalizedUrl: `https://soundcloud.com/${encodeURIComponent(segments[0])}/${encodeURIComponent(segments[1])}`,
      platform: 'soundcloud',
      sourceName: 'SoundCloud',
      slugTitle: `${trackSlug} ${artistSlug}`.trim(),
    };
  }

  return null;
}

// ============================================================================
// 4. Query Cleaning, Compound Splitting, Hinglish & Multi-Window Lyric Analysis
// ============================================================================

const EXPLICIT_SONG_REQUEST_HEAD =
  '(?:(?:can|could)\\s+you\\s+(?:please\\s+|pls\\s+|plz\\s+)?(?:help\\s+me|tell\\s+me\\s+(?:the\\s+(?:song|track|gaana|name)|which\\s+song|what\\s+song)|find\\s+(?:the\\s+song|this\\s+song|that\\s+song|a\\s+song|me\\s+(?:the|this|that|a)\\s+song|me\\s+song|song|track|gaana|gana|konsa|kaun|out)|search\\s+(?:for\\s+)?(?:the\\s+song|this\\s+song|a\\s+song|song|track|gaana)|identify\\s+(?:the\\s+song|this\\s+song|song|track|gaana)|detect\\s+(?:the\\s+song|this\\s+song|song|track|gaana)|play\\s+(?:the\\s+song|this\\s+song|that\\s+song|song|gaana)|name\\s+(?:the|this|that)\\s+song)|help\\s+me\\s+(?:find|search|identify|detect|tell|name)\\b|tell\\s+me\\s+(?:the\\s+(?:song|track|gaana|name\\s+of\\s+(?:the|this|that)\\s+(?:song|track|gaana))|which\\s+(?:song|gaana)|what\\s+(?:song|gaana))|find\\s+me\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana)|find\\s+(?:the\\s+song|this\\s+song|that\\s+song|a\\s+song|song|track|gaana|gana|konsa|kaun|out\\s+(?:what|which)\\s+song)|search\\s+(?:for\\s+)?(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana|lyrics?)|identify\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana)|detect\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana)|play\\s+(?:(?:the|this|that)\\s+)?(?:song|gaana|gana)|listen\\s+to\\s+(?:the|this|that)\\s+(?:song|track|gaana|gana)|what(?:\'s|\\s+is)?\\s+(?:the\\s+name\\s+of\\s+(?:the|this|that)\\s+(?:song|track|gaana)|(?:this|that|the)\\s+song)|which\\s+(?:song|gaana)\\s+(?:is|goes|has|says)|who\\s+(?:sings|sang)\\b|name\\s+of\\s+(?:the\\s+|this\\s+|that\\s+)?(?:song|track|gaana|gana)|naam\\s+batao?\\b|batao\\s+(?:konsa|kaun\\s*sa|(?:ye|yeh|wo|woh)\\s+gaana|the\\s+song|which\\s+song|what\\s+song)|(?:konsa|kaun\\s*sa)\\s+g(?:aa|a)na|(?:woh|wo|vo|ye|yeh)\\s+wala\\s+(?:song|gaana|gana|track))';

const CONVERSATIONAL_PREFIX_RE = new RegExp(
  `^(?:(?:hey|hi|bro|bhai|yaar)(?=(?:\\s+(?:hey|hi|bro|bhai|yaar|please|pls|plz))*\\s+${EXPLICIT_SONG_REQUEST_HEAD})|(?:please|pls|plz)(?=(?:\\s+(?:bro|bhai|yaar))*\\s+${EXPLICIT_SONG_REQUEST_HEAD})|(?:can|could)\\s+you(?=\\s+(?:please|pls|plz|help\\s+me|tell\\s+me|find\\s+(?:the\\s+song|this\\s+song|that\\s+song|a\\s+song|me|song|track|gaana|gana|konsa|kaun|out)|search\\s+(?:for\\s+)?(?:the|this|that|a)?\\s*(?:song|track|gaana)|identify|detect|play\\s+(?:the\\s+song|this\\s+song|that\\s+song|song|gaana)|name\\s+(?:the|this|that)\\s+song)\\b)|help\\s+me(?=\\s+(?:find|search|identify|detect|tell|name)\\b)|tell\\s+me(?=\\s+(?:the\\s+(?:song|track|gaana|name)|which\\s+(?:song|gaana)|what\\s+(?:song|gaana))\\b)|find\\s+me(?=\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana)\\b)|find(?=\\s+(?:the\\s+song|this\\s+song|that\\s+song|a\\s+song|song|track|gaana|gana|konsa|kaun|out\\s+(?:what|which)\\s+song)\\b)|search(?:\\s+for)?(?=\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana|lyrics?)\\b)|identify(?=\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana)\\b)|detect(?=\\s+(?:(?:the|this|that|a)\\s+)?(?:song|track|gaana|gana)\\b)|play(?=\\s+(?:the\\s+song|this\\s+song|that\\s+song|song|gaana|gana)\\b)|listen\\s+to(?=\\s+(?:the|this|that)\\s+(?:song|track|gaana|gana)\\b)|what(?:'s|\\s+is)?(?=\\s+(?:the\\s+name\\s+of\\s+(?:the|this|that)\\s+(?:song|track|gaana)|this\\s+song|that\\s+song|the\\s+song)\\b)|who\\s+(?:sings|sang)(?:\\s+(?:the|this|that)\\s+(?:song|track|gaana))?|name\\s+of(?:\\s+(?:the|this|that))?(?=\\s+(?:song|track|gaana|gana)\\b)|naam\\s+batao?|batao(?=\\s+(?:konsa|kaun\\s*sa|(?:ye|yeh|wo|woh)\\s+gaana|the\\s+song|which\\s+song|what\\s+song)\\b)|(?:woh|wo|vo|ye|yeh)\\s+wala(?=\\s+(?:song|gaana|gana|track)\\b))\\s+`,
  'i'
);

const LYRIC_INTRODUCER_RE =
  /\b(?:konsa\s+gaana\s+hai(?:\s+jisme(?:\s+bolte\s+hai)?)?|kaun\s*sa\s+gaana\s+hai(?:\s+jisme(?:\s+bolte\s+hai)?)?|jisme\s+bolte\s+hai|jisme|what\s+song\s+(?:is\s+this|goes\s+like|has\s+the\s+lyrics?|says)|which\s+song\s+(?:is\s+this|goes\s+like|has|says)|song\s+(?:that|which)\s+(?:goes\s+like|says)|that\s+song\s+(?:where|with|goes\s+like)|lyrics?\s*[:=-])\b/i;

const HINGLISH_FILLER_RE =
  /\b(?:konsa\s+gaana\s+hai(?:\s+jisme(?:\s+bolte\s+hai)?)?|kaun\s*sa\s+gaana\s+hai(?:\s+jisme(?:\s+bolte\s+hai)?)?|gaana\s+konsa\s+hai|gaana\s+ka\s+naam|song\s+ka\s+naam|jisme\s+bolte\s+hai|jisme|wala\s+gaana|wala\s+song|what\s+song\s+(?:is\s+this|goes\s+like|has\s+the\s+lyrics?|says)|which\s+song\s+(?:is\s+this|goes\s+like|has|says)|song\s+(?:that|which)\s+(?:goes\s+like|says)|that\s+song\s+(?:where|with|goes\s+like)|lyrics?\s*[:=-]|full\s+song\s+download|mp3\s+download|whatsapp\s+status|status\s+video)\b/gi;

const COMMON_COMPOUND_SPLITS: Record<string, string> = {
  tumhiho: 'tum hi ho',
  channamereya: 'channa mereya',
  apnabanale: 'apna bana le',
  pehlanasha: 'pehla nasha',
  tujhedekha: 'tujhe dekha',
  tujhedekhato: 'tujhe dekha to',
  meradil: 'mera dil',
  terabin: 'tera bin',
  terebin: 'tere bin',
  terenaam: 'tere naam',
  tumnamile: 'tum na mile',
  tumsehi: 'tum se hi',
  agarthumsaathho: 'agar tum saath ho',
  agartumsaathho: 'agar tum saath ho',
  raatanlambiyan: 'raatan lambiyan',
  kalhonaho: 'kal ho naa ho',
  kalhonaaho: 'kal ho naa ho',
  kabira: 'kabira',
  hanumanchalisa: 'hanuman chalisa',
  ramsiyaram: 'ram siya ram',
  tiptipbarsapaani: 'tip tip barsa paani',
  chalchhaiyachhaiya: 'chaiyya chaiyya',
  chaiyyachaiyya: 'chaiyya chaiyya',
  dilwalkedulhaniya: 'dilwale dulhania',
  lovestory: 'love story',
  shapeofyou: 'shape of you',
  blindinglights: 'blinding lights',
  nightchanges: 'night changes',
  heatwaves: 'heat waves',
  letmedown: 'let me down',
  letmedownslowly: 'let me down slowly',
  seeyouagain: 'see you again',
  someonelikeyou: 'someone like you',
  dieforoyou: 'die for you',
  dieforyou: 'die for you',
  saveyourtears: 'save your tears',
  mockingbird: 'mockingbird',
  cruelsummer: 'cruel summer',
  antifragile: 'antifragile',
  asitwas: 'as it was',
  flowers: 'flowers',
  believer: 'believer',
  faded: 'faded',
  alone: 'alone',
  starboy: 'starboy',
  payphone: 'payphone',
  countingstars: 'counting stars',
  staywithme: 'stay with me',
  perfect: 'perfect',
  dandelions: 'dandelions',
  summertimesadness: 'summertime sadness',
  bohemianrhapsody: 'bohemian rhapsody',
  sweetdreams: 'sweet dreams',
  takeme2church: 'take me to church',
  takemetochurch: 'take me to church',
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'with', 'by', 'is', 'am', 'are',
  'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'these', 'those', 'my', 'your', 'our', 'his', 'her',
  'me', 'you', 'we', 'they', 'i', 'he', 'she', 'so', 'just', 'like', 'song', 'track', 'music', 'gaana', 'gana',
  'hai', 'hain', 'ho', 'hu', 'ka', 'ki', 'ke', 'ko', 'se', 'pe', 'par', 'bhi', 'toh', 'na', 'ni', 'ye', 'yeh',
  'wo', 'woh', 'vo', 'jo', 'kya', 'mein', 'main', 'aur', 'lyrics', 'lyric', 'official', 'video', 'audio',
]);

export const EXPANDED_CLUE_RE =
  /\b(?:season|episode|movie|film|series|web\s*series|show|kdrama|k-drama|anime|cartoon|game|fifa|gta|theme|soundtrack|ost|bgm|background\s*music|ringtone|opening|ending|credits|end\s*credits|trailer|scene|entry|fight|rain|wedding|train|car\s*chase|stairs|ad|commercial|tiktok|instagram|reels|viral|whistl\w*|humm(?:ing|ed)?|sax(?:ophone)?|flute|violin|piano|guitar|intro|beginning|yellow\s*saree|black\s*suit|purple\s*dress|red\s*dress|stranger\s*things|wednesday|titanic|peaky|pushpa|rrr|aashiqui|squid\s*game|kantara|ddlj|dilwale|animal|rockstar|friends|bechara|deadpool|bobby\s*deol|interstellar|inception|oppenheimer|barbie|joker|spider[\s-]*man|batman|avengers|iron\s*man|fast\s*and\s*furious|paul\s*walker|money\s*heist|breaking\s*bad|arcane|naruto|attack\s*on\s*titan|demon\s*slayer|one\s*piece|jujutsu|your\s*name|sung\s+by|actor|actress|danc(?:e|es|ing)|original|saturday\s*night|19[5-9]\d|20[0-2]\d|70s|80s|90s|2000s|purana|retro|classic|evergreen|srk|shah\s*rukh|salman|aamir|ranbir|ranveer|hrithik|akshay|govinda|raveena|madhuri|kajol|karisma|juhi|deepika|alia|katrina|kumar\s*sanu|udit|alka|kishore|rafi|lata|asha|jagjit|gulzar|nadeem|jatin|rahman|hans\s*zimmer)\b/i;

const BROAD_COLLECTION_RE =
  /\b(?:playlist|jukebox|mixtape|nonstop|non-stop|collection|superhits|all\s+songs)\b/i;

export function stripConversationalMusicNoise(raw: string): string {
  let out = String(raw || '')
    .replace(/https?:\/\/[^\s<>"'`]+/gi, ' ')
    .replace(/[“”"'`~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip up to 5 leading conversational filler prefixes only when part of an explicit song request
  let strippedPrefix = false;
  for (let i = 0; i < 5; i++) {
    const next = out.replace(CONVERSATIONAL_PREFIX_RE, '').trim();
    if (!next || next === out || next.length < 2) break;
    strippedPrefix = true;
    out = next;
  }

  const hadLyricIntro = LYRIC_INTRODUCER_RE.test(out);
  out = out.replace(HINGLISH_FILLER_RE, ' ').replace(/\s+/g, ' ').trim();

  if (!hadLyricIntro) {
    for (let i = 0; i < 2; i++) {
      const next = out.replace(CONVERSATIONAL_PREFIX_RE, '').trim();
      if (!next || next === out || next.length < 2) break;
      strippedPrefix = true;
      out = next;
    }
  }

  // Only remove leftover glue words when a conversational request wrapper was actually stripped first
  if (strippedPrefix && !hadLyricIntro) {
    out = out
      .replace(/^(?:(?:the|this|that)\s+)?(?:song|track|gaana|gana)\s+/i, (m) => {
        const rest = out.slice(m.length).trim();
        return rest.length >= 2 ? '' : m;
      })
      .replace(/^(?:of|for|about|from)\s+(?:the\s+)?/i, (m) => {
        const rest = out.slice(m.length).trim();
        return rest.length >= 3 ? '' : m;
      });
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function expandCompoundMusicTokens(text: string): string[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const variants = new Set<string>();

  const joined = words.join('');
  if (COMMON_COMPOUND_SPLITS[joined]) {
    variants.add(COMMON_COMPOUND_SPLITS[joined]);
  }

  let changed = false;
  const replaced = words.map((w) => {
    const cleanW = w.replace(/[^a-z0-9]/g, '');
    if (COMMON_COMPOUND_SPLITS[cleanW]) {
      changed = true;
      return COMMON_COMPOUND_SPLITS[cleanW];
    }
    return w;
  });
  if (changed) {
    variants.add(replaced.join(' '));
  }

  // Remove exact duplicate of normalized input
  variants.delete(words.join(' '));
  return Array.from(variants).slice(0, 3);
}

/**
 * Generates overlapping lyric sub-windows (prefix, middle, suffix, and high-signal content tokens)
 * so long, partial, or slightly misheard lyrics hit catalog & LRCLIB endpoints reliably.
 */
export function buildLyricSearchWindows(cleanedQuery: string): string[] {
  const words = cleanedQuery
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 1);

  if (words.length < 4) return [];

  const windows = new Set<string>();
  const winSize = 5;

  if (words.length > winSize) {
    // Prefix window
    windows.add(words.slice(0, winSize).join(' '));
    // Middle window
    const mid = Math.max(0, Math.floor((words.length - winSize) / 2));
    windows.add(words.slice(mid, mid + winSize).join(' '));
    // Suffix window
    windows.add(words.slice(words.length - winSize).join(' '));
  }

  // Distinct content-keyword window (great when a middle word was misheard)
  const content = Array.from(
    new Set(words.filter((w) => w.length >= 3 && !STOP_WORDS.has(w)))
  );
  if (content.length >= 3) {
    windows.add(content.slice(0, 5).join(' '));
    if (content.length >= 6) {
      windows.add(content.slice(-4).join(' '));
    }
  }

  windows.delete(words.join(' '));
  return Array.from(windows)
    .filter((w) => w.length >= 6)
    .slice(0, 4);
}

export function analyzeMusicQuery(rawInput: string): AnalyzedMusicQuery {
  const raw = String(rawInput || '').trim().slice(0, 500);
  const embeddedUrl = parseSupportedMusicUrl(raw);
  const hasDevanagari = containsDevanagari(raw);
  const transliterated = hasDevanagari ? transliterateDevanagariToLatin(raw) : raw;
  const cleanedRaw = stripConversationalMusicNoise(transliterated) || transliterated;
  const normalized = cleanedRaw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'&-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const spacedVariants = expandCompoundMusicTokens(normalized);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const contentTokens = Array.from(
    new Set(tokens.filter((t) => t.length >= 2 && !STOP_WORDS.has(t)))
  );

  const looksLikeUrl = Boolean(embeddedUrl);
  const isExplicitMovie =
    !looksLikeUrl &&
    /\b(?:movie\s+songs?|film\s+songs?|soundtrack|ost|full\s+album|songs?\s+(?:of|from|in)\s+)/i.test(
      transliterated
    );
  const looksLikeClue = !looksLikeUrl && EXPANDED_CLUE_RE.test(transliterated);
  const looksLikeLyric =
    !looksLikeUrl &&
    !isExplicitMovie &&
    (tokens.length >= 4 ||
      /\b(?:lyrics?|chorus|verse|goes\s+like|humming|line)\b/i.test(transliterated));
  const looksLikeBroadCollection =
    !looksLikeUrl &&
    !isExplicitMovie &&
    !/\b(?:lyrics?|goes\s+like|humming|whistl|scene|saree|entry|about|where|which\s+song|what\s+song|song\s+called)\b/i.test(
      transliterated
    ) &&
    (BROAD_COLLECTION_RE.test(transliterated) ||
      /^(?:best|top)\s+(?:\d+\s+)?(?:songs|hits|tracks|of)\s+/i.test(normalized));

  const lyricWindows = looksLikeLyric || tokens.length >= 4 ? buildLyricSearchWindows(normalized) : [];

  return {
    raw,
    normalized,
    hasDevanagari,
    transliterated,
    cleaned: spacedVariants[0] && tokens.length === 1 ? spacedVariants[0] : cleanedRaw,
    embeddedUrl,
    tokens,
    contentTokens,
    lyricWindows,
    spacedVariants,
    looksLikeUrl,
    looksLikeClue,
    looksLikeLyric,
    looksLikeBroadCollection,
    isExplicitMovie,
  };
}

// ============================================================================
// 5. Suggestion & Quick-Pick Merger + UI Label Helpers
// ============================================================================

const JUNK_SUGGESTION_RE =
  /\b(?:whatsapp\s+status|status\s+video|ringtone|mp3\s+download|song\s+download|full\s+movie|reaction|karaoke|8d\s+audio|capcut|template|new\s+episode|full\s+episode|today'?s?\s+episode|serial|tv\s+show|promo|trailer|reprise|jalraj|instrumental|tribute|cover\s+version|slowed)\b/i;

function matchesLatinQueryPrefixOrSubstr(qLower: string, title: string, subtitle: string): boolean {
  if (qLower.length < 3 || !/^[a-z0-9\s'-]+$/.test(qLower)) return true;
  const hay = `${title} ${subtitle}`.toLowerCase();
  const qCompact = qLower.replace(/[^a-z0-9]/g, '');
  const hayCompact = hay.replace(/[^a-z0-9]/g, '');
  if (!qCompact || hayCompact.includes(qCompact)) return true;
  const qTokens = qLower.split(/\s+/).filter((t) => t.length >= 2);
  if (qTokens.length === 0) return true;
  const hayWords = hay.split(/[^a-z0-9]+/).filter(Boolean);
  return qTokens.every((tok) => hayWords.some((w) => w.startsWith(tok) || (tok.length >= 4 && w.includes(tok))));
}

export function mergeSearchSuggestions(input: {
  query: string;
  ytSuggestions?: string[];
  ytCorrected?: string | null;
  saavnSongs?: Array<{ id?: string; title?: string; subtitle?: string; image?: string }>;
  saavnArtists?: Array<{ id?: string; title?: string; name?: string; image?: string }>;
  deezerTracks?: Array<{ id?: number | string; title?: string; artist?: string; image?: string }>;
  maxSuggestions?: number;
  maxQuickPicks?: number;
}): MergedSuggestionsResult {
  const maxSuggestions = input.maxSuggestions ?? 7;
  const maxQuickPicks = input.maxQuickPicks ?? 3;
  const qLower = input.query.trim().toLowerCase();

  const quickPicks: SearchQuickPick[] = [];
  const seenPickIndex = new Map<string, number>();

  const pushPick = (pick: SearchQuickPick) => {
    const titleClean = pick.title.replace(/\s+/g, ' ').trim();
    const subClean = pick.subtitle.replace(/\s+/g, ' ').trim();
    if (!titleClean || titleClean.length < 2) return;
    if (
      (JUNK_SUGGESTION_RE.test(titleClean) || JUNK_SUGGESTION_RE.test(subClean)) &&
      !JUNK_SUGGESTION_RE.test(qLower)
    ) {
      return;
    }
    const key = `${pick.type}:${titleClean.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    if (!key.split(':')[1]) return;

    const existingIdx = seenPickIndex.get(key);
    if (existingIdx !== undefined) {
      const existing = quickPicks[existingIdx];
      const nextArt = pick.artworkUrl.trim();
      const nextSub = pick.subtitle.replace(/\s+/g, ' ').trim();
      if (!existing.artworkUrl && nextArt) {
        existing.artworkUrl = nextArt;
      }
      if ((!existing.subtitle || existing.subtitle === 'Song') && nextSub && nextSub !== 'Song') {
        existing.subtitle = nextSub;
      }
      return;
    }

    if (quickPicks.length >= maxQuickPicks) return;
    seenPickIndex.set(key, quickPicks.length);
    quickPicks.push({
      ...pick,
      title: titleClean,
      subtitle: pick.subtitle.replace(/\s+/g, ' ').trim(),
      artworkUrl: pick.artworkUrl.trim(),
      query: pick.query.replace(/\s+/g, ' ').trim(),
    });
  };

  for (const s of input.saavnSongs || []) {
    if (!s?.title) continue;
    const sub = String(s.subtitle || '')
      .split('·')
      .pop()
      ?.trim() || String(s.subtitle || '');
    pushPick({
      type: 'track',
      id: `sv-${s.id || s.title}`,
      title: String(s.title),
      subtitle: sub || 'Song',
      artworkUrl: String(s.image || ''),
      query: sub ? `${s.title} ${sub.split(',')[0].trim()}` : String(s.title),
    });
  }

  for (const d of input.deezerTracks || []) {
    if (!d?.title) continue;
    const artist = String(d.artist || '');
    if (!matchesLatinQueryPrefixOrSubstr(qLower, String(d.title), artist)) continue;
    pushPick({
      type: 'track',
      id: `dz-${d.id || d.title}`,
      title: String(d.title),
      subtitle: artist || 'Song',
      artworkUrl: String(d.image || ''),
      query: artist ? `${d.title} ${artist}` : String(d.title),
    });
  }

  for (const a of input.saavnArtists || []) {
    const name = String(a?.title || a?.name || '').trim();
    if (!name) continue;
    pushPick({
      type: 'artist',
      id: `sva-${a?.id || name}`,
      title: name,
      subtitle: 'Artist',
      artworkUrl: String(a?.image || ''),
      query: name,
    });
  }

  const suggestions: string[] = [];
  const seenSug = new Set<string>();
  const addSuggestion = (raw: string) => {
    if (suggestions.length >= maxSuggestions) return;
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 2) return;
    if (JUNK_SUGGESTION_RE.test(cleaned) && !JUNK_SUGGESTION_RE.test(qLower)) return;
    const key = cleaned.toLowerCase();
    if (seenSug.has(key)) return;
    seenSug.add(key);
    suggestions.push(cleaned);
  };

  if (input.ytCorrected) addSuggestion(input.ytCorrected);
  for (const s of input.ytSuggestions || []) addSuggestion(s);
  for (const p of quickPicks) {
    addSuggestion(p.type === 'track' ? p.title : p.title);
  }

  return {
    suggestions,
    quickPicks,
    corrected:
      input.ytCorrected && input.ytCorrected.trim().toLowerCase() !== qLower
        ? input.ytCorrected.trim()
        : null,
  };
}

export function buildMatchReasonLabel(mode?: DetectionMode, sourceLabel?: string): string {
  switch (mode) {
    case 'lyrics':
      return 'Lyrics match';
    case 'url':
      return sourceLabel ? `From ${sourceLabel}` : 'From link';
    case 'clue':
      return 'Clue match';
    case 'movie':
      return 'Soundtrack match';
    case 'voice':
      return 'Voice match';
    case 'typo':
      return 'Spell-corrected';
    default:
      return 'Top match';
  }
}

export function getAudioMimeAllowlist(): ReadonlySet<string> {
  return new Set([
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/aac',
    'audio/flac',
    'audio/m4a',
    'audio/x-m4a',
  ]);
}
