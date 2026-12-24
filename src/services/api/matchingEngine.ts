import { Track } from '../../types/music';
import {
  normalizeArtworkUrl,
  isCompilationArtworkUrl,
  isPlaylistOrCompilationAlbum,
} from '../../utils/artworkHelper';
import {
  artistsShareVerifiedPerson,
  extractTrackVariantTag,
  hasUnrequestedFeatVariant,
  isExplicitCrossoverOrEditQuery,
  isTributeOrImpostorArtist,
  matchesCanonicalOriginalArtist,
} from '../ai/songDetectorGuardrails';
import {
  COMMON_NON_DISTINCTIVE_ARTIST_TOKENS,
  EXTRA_COMPILATION_ALBUM_RE,
  isArtistColonOrAnthologyAlbum,
  isGenericMoodSoundtrackAlbum,
  isSelfTitledOrEmptyAlbum,
  isUnrequestedJunkOrSlopTrack,
  matchesCanonicalAlbumAnchor,
  parseQueryEditAllowances,
  queryExplicitlyNamesArtist,
  shouldAllowStudioRemixEdition,
} from '../ai/junkMusicFilter';

export type VersionType = 'original' | 'remix' | 'slowed' | 'cover' | 'live' | 'instrumental';

export class MatchingEngine {
  /**
   * Normalize a text string for fuzzy comparison
   */
  public static normalize(text: string): string {
    if (!text) return '';
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // remove diacritics
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      // Preserve stylized inline symbols inside words (e.g. "FE!N" -> "fein", "Sma$her" -> "smasher", "G.O.A.T." -> "goat")
      .replace(/\b([a-z])\.([a-z])\.([a-z])(?:\.([a-z]))?\.?\b/g, '$1$2$3$4')
      .replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2')
      .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
      .replace(/([a-z0-9])@([a-z0-9])/g, '$1a$2')
      .replace(/[\(\)\[\]\{\}\-–—_\.:,"'’“”!\\\/|?#*~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Damerau-Levenshtein distance with transposition support for typo tolerance
   */
  public static damerauLevenshtein(a: string, b: string): number {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    if (Math.abs(m - n) > 6) return Math.max(m, n);

    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, dp[i - 2][j - 2] + cost);
        }
        dp[i][j] = val;
      }
    }
    return dp[m][n];
  }

  /**
   * Hinglish & English phonetic normalizer (e.g. "arjit sing" -> "arijit singh", "kesriya" -> "kesariya")
   */
  public static phoneticNormalizeToken(token: string): string {
    const clean = (token || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!clean) return '';
    return clean
      .replace(/ph/g, 'f')
      .replace(/kh/g, 'k')
      .replace(/gh/g, 'g')
      .replace(/bh/g, 'b')
      .replace(/dh/g, 'd')
      .replace(/th/g, 't')
      .replace(/sh/g, 's')
      .replace(/zh/g, 'z')
      .replace(/ck/g, 'k')
      .replace(/qu/g, 'k')
      .replace(/[vw]/g, 'v')
      .replace(/z/g, 's')
      .replace(/ee+|ea|ie|ei|iy/g, 'i')
      .replace(/eh|ae/g, 'e')
      .replace(/oo|ou/g, 'u')
      .replace(/aa/g, 'a')
      .replace(/([a-z])\1+/g, '$1')
      .replace(/([a-z]{3,})h$/, '$1');
  }

  public static phoneticNormalizePhrase(text: string): string {
    const norm = this.normalize(text);
    if (!norm) return '';
    return norm
      .split(' ')
      .filter(Boolean)
      .map((t) => this.phoneticNormalizeToken(t))
      .filter(Boolean)
      .join(' ');
  }

  /**
   * Word similarity [0..1] combining exact, phonetic, and Damerau-Levenshtein matching
   */
  public static wordFuzzySimilarity(a: string, b: string): number {
    const ca = this.normalize(a).replace(/\s+/g, '');
    const cb = this.normalize(b).replace(/\s+/g, '');
    if (!ca || !cb) return 0;
    if (ca === cb) return 1.0;

    const pa = this.phoneticNormalizeToken(ca);
    const pb = this.phoneticNormalizeToken(cb);
    if (pa && pa === pb) return 0.96;

    const maxLen = Math.max(ca.length, cb.length);
    const minLen = Math.min(ca.length, cb.length);
    if (minLen >= 4 && (ca.startsWith(cb) || cb.startsWith(ca))) {
      return 0.88 * (minLen / maxLen);
    }

    const rawDist = this.damerauLevenshtein(ca, cb);
    const rawSim = Math.max(0, 1 - rawDist / maxLen);

    const pMax = Math.max(pa.length, pb.length);
    const pDist = pMax > 0 ? this.damerauLevenshtein(pa, pb) : rawDist;
    const pSim = pMax > 0 ? Math.max(0, 1 - pDist / pMax) * 0.94 : 0;

    return Math.max(rawSim, pSim);
  }

  /**
   * Computes how well tokens of `query` match tokens in `target` (typo + phonetic aware)
   */
  public static phraseTokenCoverage(query: string, target: string): number {
    const qTokens = this.normalize(query).split(' ').filter((w) => w.length >= 2);
    const tTokens = this.normalize(target).split(' ').filter((w) => w.length >= 2);
    if (qTokens.length === 0 || tTokens.length === 0) return 0;

    let total = 0;
    for (let qi = 0; qi < qTokens.length; qi++) {
      const qt = qTokens[qi];
      let best = 0;
      for (let ti = 0; ti < tTokens.length; ti++) {
        const tt = tTokens[ti];
        const sim = this.wordFuzzySimilarity(qt, tt);
        if (sim > best) best = sim;
        // Compound word bridge: "badboy" matches adjacent ["bad", "boy"]
        if (best < 0.95 && ti + 1 < tTokens.length && qt.length >= 5) {
          const joined = `${tt}${tTokens[ti + 1]}`;
          const jSim = this.wordFuzzySimilarity(qt, joined);
          if (jSim > best) best = jSim;
        }
        // Split query bridge: ["bad", "boy"] matches single target token "badboy"
        if (best < 0.95 && qi + 1 < qTokens.length && tt.length >= 5) {
          if (this.wordFuzzySimilarity(`${qt}${qTokens[qi + 1]}`, tt) >= 0.9) {
            best = 0.96;
          }
        } else if (best < 0.95 && qi > 0 && tt.length >= 5) {
          if (this.wordFuzzySimilarity(`${qTokens[qi - 1]}${qt}`, tt) >= 0.9) {
            best = 0.96;
          }
        }
        if (best >= 0.98) break;
      }
      total += best >= 0.72 ? best : 0;
    }
    return total / qTokens.length;
  }

  /**
   * Strip common noise words (e.g. "From 'Movie'", "Official Audio", "Full Song", "| 4K", YouTube tags)
   */
  public static extractCoreTitle(title: string): string {
    if (!title) return '';
    let clean = title
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'");

    clean = clean.replace(/[\(\[]\s*(?:feat|ft|featuring|with)\.?\s+[^)\]]+[\)\]]/gi, ' ');
    clean = clean.replace(/\s+(?:feat|ft|featuring)\.?\s+[^(\[\-|•]+$/gi, ' ');
    clean = clean.replace(/[\(\[]\s*from\s+["'][^"']+["']\s*[\)\]]/gi, '');
    clean = clean.replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, '');
    clean = clean.replace(/[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(s|al)?(\s*video)?|audio|video|4k|8k|hd|1080p|remaster(?:ed)?(?:\s*\d{4})?|visualizer|acoustic(\s*version)?|live|unplugged|mashup|remix|album\s*version|original\s*version|single\s*version|film\s*version|indian\s*version|hindi\s*version|coke\s*studio[^)\]]*)\s*[\)\]]/gi, '');
    clean = clean.replace(/\s*[-–—]\s*(official\s*(music\s*)?video|official\s*audio|full\s*song|video|acoustic|live|phonk|remix|lofi|lo[\s-]?fi|slowed(?:\s*\+?\s*reverb)?).*$/gi, '');
    clean = clean.replace(/\s+by\s+.*$/i, '');

    if (clean.includes('|')) {
      const parts = clean.split('|').map((p) => p.trim()).filter(Boolean);
      clean = parts[0];
    }

    clean = clean.replace(/\b(full\s*(video|song)|official\s*(music\s*)?video|lyric(al)?\s*video|4k|8k|1080p|uhd)\b/gi, '');

    return this.normalize(clean);
  }

  /**
   * Extract primary artist name without featured/collaborator clutter
   */
  public static extractPrimaryArtist(artist: string): string {
    if (!artist) return '';
    const clean = artist
      .split(',')[0]
      .split('&')[0]
      .split(';')[0]
      .replace(/feat\..*/i, '')
      .replace(/ft\..*/i, '')
      .replace(/featuring.*/i, '');
    return this.normalize(clean);
  }

  /**
   * Classify the version type of a track
   */
  public static classifyVersion(title: string, artist?: string): VersionType {
    const t = (title || '').toLowerCase();
    const combined = `${title} ${artist || ''}`.toLowerCase();

    if (
      /\b(remix|re-mix|mashup|phonk|afro house|dubstep|techno|(?:club|dj|dhol|dance|dancehall|dub\s*up|dub|house|trap|chill|dumber|mega|extended|radio|party|bass|edm)\s+mix)\b/i.test(
        combined
      ) ||
      /[([]\s*[^)\]]*\bmix\b[^)\]]*[)\]]/i.test(t)
    ) {
      return 'remix';
    }
    if (/\b(slowed|reverb|slowed\s*\+\s*reverb|lofi|lo-fi|flip|chillout|sped up|nightcore)\b/i.test(combined)) {
      return 'slowed';
    }
    if (
      /\b(cover|tribute|rendition|country version|rock version|metal version|indian version|film version|hindi version|reloaded|reprise|interpretation|cover version)\b/i.test(
        combined
      )
    ) {
      return 'cover';
    }
    if (
      /(?:[([-]\s*|\b(?:in concert|live at|live from|live version|recorded live|live session|live performance)\b)/i.test(t) &&
      /\blive\b/i.test(t)
    ) {
      return 'live';
    }
    if (/\b(instrumental|karaoke|backing track|piano version|orchestral|tabata|guitar version|meditation)\b/i.test(combined)) {
      return 'instrumental';
    }

    return 'original';
  }

  /**
   * Detect spam compilation albums, bootlegs, soundalike impostors, and AI slop covers
   */
  public static isFakeCompilationOrBootleg(title: string, artist?: string, album?: string, query?: string): boolean {
    const t = (title || '').toLowerCase();
    const a = (artist || '').toLowerCase();
    const al = (album || '').toLowerCase();
    const q = (query || '').toLowerCase();
    const combined = `${t} ${a} ${al}`;

    const qAllow = parseQueryEditAllowances(query);
    if (isUnrequestedJunkOrSlopTrack({ title, artist, album, query })) {
      return true;
    }
    if (
      album &&
      (EXTRA_COMPILATION_ALBUM_RE.test(album) || isArtistColonOrAnthologyAlbum(album, artist, title)) &&
      (!q || !q.includes(al))
    ) {
      return true;
    }
    if (/\.(?:live|band|official|piano|guitar|flute|violin|sax|covers?|beats?)\b/i.test(a)) {
      return true;
    }

    if (
      /\b(vocals only|vocal only|acapp?ella|a\s*capp?ella|inspired by(?!\s+(?:the\s+)?(?:motion\s+picture|film|movie|series|show|anime|game|original))|reimagined|recreated|synthwave|chiptune|8[- ]?bit|music box|rock am ring|live from apple music|apple\s+music\s+live:?|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|melodies\s+of\b|moments\s+with\b|bollywood\s+revisited|revisited\s+vol|unplugged cover|nu rock city|unofficial music video|unofficial video|unofficial audio|sound-?alike|piano\s+(?:special|version|cover)|piano\s+house|chill\s+house|hypertechno|hardstyle|ambient\s+version|on\s+vacation\s+version|arabic\s+version|reggae\s+version|reggaeton\s+version|unreale?a?sed|version\s+by|chipmunks?|low\s+fidelity|dnb\s+flip|full\s+jukebox|audio\s+jukebox|video\s+jukebox|capcut|velocity\s+edit|alight\s+motion|trending\s+reels|yt\s+shorts|youtube\s+shorts|car\s+bass\s+mix|full\s+bass\s+mix|dj\s+tapori|suno\s*ai|udio\s*ai)\b|\(\s*[^)]*\bflip\b[^)]*\)/i.test(
        combined
      ) &&
      !qAllow.allowAnyVariant &&
      !isExplicitCrossoverOrEditQuery(q)
    ) {
      return true;
    }
    if (!qAllow.allowPhonk && /\b(?:phonk|montagem|ultrafunk)\b/i.test(combined)) {
      return true;
    }

    if (
      /\b(hits\s*-\s*hindi|pop\s*hits\s*20\d{2}|top\s*hits\s*20\d{2}|non[\s-]?stop\s*(?:hits|party|jukebox)|best\s*of\s*bollywood\s*20\d{2}|all\s*time\s*hits\s*collection|wedding\s*sangeet\s*hits\s*20\d{2}|grand theft auto\s*(?:vi|6)|gtavi|young manhood|donatable organs|sad hours|game\s+day\s+rap|pura\s+poes[ií]a|rediscovered\s+gems|talented\s+[a-z]+|star\s+studded|dinner\s+with\s+the\s+parents|javeda\s+sufiaana|i[\s-]*popstar\s*:?\s*vol|(?:winter|summer|autumn|spring)\s+diaries|ninetys\s+love|love\s+ballads\s+collection|one\s+love\s+one\s+life|the\s+ultimate\s*[-–]\s*[a-z]+|pyaar\s+ka\s+jaadu|happy\s+vibes|battle\s+of\s+bands|low\s+fidelity|dnb\s+flip|top\s+(?:10|15|20|25|50|100)\s+(?:songs?|hits?))\b/i.test(
        al
      ) ||
      /\b(grand theft auto\s*(?:vi|6)|gtavi)\b/i.test(combined)
    ) {
      return true;
    }

    if (/\b(jenny clifford|ragged insomnia|midnight til morning|northern lights quintet|your anxiety buddy|dark vibes|sad vibes|lofi vibes|melody fall|revolutionary singer|goldplay|zzang|ameritz|pianoflood|emeraldwave|glowave|melodyz\s+town|atlantic\s+notes|instrutalica|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|lumina\s+lux|deep\s+wave|dhruv\s+gandhi|slowed\s+vibes|reverb\s+king|suno\s+ai|udio\s+ai|dj\s+tapori|dj\s+remix\s+king|trending\s+reels|viral\s+shorts|capcut\s+music)\b/i.test(combined)) {
      return true;
    }

    return false;
  }

  /**
   * Determine if two tracks represent the exact same recording or canonical release
   */
  public static isSameRecording(a: Track, b: Track, _query?: string): boolean {
    if (a.isrc && b.isrc && a.isrc === b.isrc) {
      return true;
    }

    const aTitle = this.extractCoreTitle(a.title);
    const bTitle = this.extractCoreTitle(b.title);
    if (!aTitle || !bTitle) return false;

    const aVer = this.classifyVersion(a.title, a.artist);
    const bVer = this.classifyVersion(b.title, b.artist);
    if (aVer !== bVer) return false;
    if (extractTrackVariantTag(a.title) !== extractTrackVariantTag(b.title)) return false;

    const titleExact = aTitle === bTitle;
    let titleFuzzy = false;

    if (!titleExact) {
      const minLen = Math.min(aTitle.length, bTitle.length);
      const maxLen = Math.max(aTitle.length, bTitle.length);
      if (minLen >= 4 && minLen / maxLen >= 0.75) {
        const tokensA = aTitle.split(' ').filter((w) => w.length > 2);
        const tokensB = bTitle.split(' ').filter((w) => w.length > 2);
        if (tokensA.length > 0 && tokensB.length > 0) {
          const overlap = tokensA.filter((tok) => tokensB.includes(tok)).length;
          if (overlap / Math.max(tokensA.length, tokensB.length) >= 0.75) {
            titleFuzzy = true;
          }
        }
      }
    }

    if (!titleExact && !titleFuzzy) return false;

    if (isTributeOrImpostorArtist(a.artist || '') !== isTributeOrImpostorArtist(b.artist || '')) {
      return false;
    }

    const personCheck = artistsShareVerifiedPerson(a.artist || '', b.artist || '');
    if (personCheck.isFirstNameSoundalikeMismatch) {
      return false;
    }

    const aArtistNorm = this.normalize(a.artist);
    const bArtistNorm = this.normalize(b.artist);

    const aTokens = aArtistNorm.split(' ').filter((w) => w.length > 2 && !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(w));
    const bTokens = bArtistNorm.split(' ').filter((w) => w.length > 2 && !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(w));

    const isLabelA = /t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|universal|warner|atlantic|columbia/i.test(aArtistNorm);
    const isLabelB = /t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|universal|warner|atlantic|columbia/i.test(bArtistNorm);
    const isGenericA = !aArtistNorm || aArtistNorm === 'unknown artist' || aArtistNorm === 'official artist';
    const isGenericB = !bArtistNorm || bArtistNorm === 'unknown artist' || bArtistNorm === 'official artist';

    // Strict label/generic merging: never blindly merge two unrelated artists sharing a song title
    if (isLabelA || isLabelB || isGenericA || isGenericB) {
      if (!titleExact) return false;
      const albA = this.normalize(a.album || '');
      const albB = this.normalize(b.album || '');
      const sameAlbum = Boolean(albA && albB && (albA === albB || albA.includes(albB) || albB.includes(albA)));
      const durationClose =
        Boolean(a.durationSeconds && b.durationSeconds) &&
        Math.abs((a.durationSeconds || 0) - (b.durationSeconds || 0)) <= 18;
      const crossMention =
        aTokens.some((tok) => bArtistNorm.includes(tok)) || bTokens.some((tok) => aArtistNorm.includes(tok));
      return sameAlbum || durationClose || crossMention;
    }

    const normAlbForMerge = (rawAlb?: string) =>
      this.normalize(rawAlb || '')
        .replace(/\b(?:original\s+motion\s+picture\s+soundtrack|motion\s+picture\s+soundtrack|soundtrack|ost|remastered|deluxe(?:\s+edition)?|single|ep|from)\b/gi, '')
        .replace(/\b(?:feat|ft)\b.*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    const albA = isPlaylistOrCompilationAlbum(a.album, a.artist, a.title) ? '' : normAlbForMerge(a.album);
    const albB = isPlaylistOrCompilationAlbum(b.album, b.artist, b.title) ? '' : normAlbForMerge(b.album);
    const albumsConflict =
      Boolean(albA && albB && albA.length >= 3 && albB.length >= 3) &&
      albA !== albB &&
      !albA.includes(albB) &&
      !albB.includes(albA);
    const sameNonCompAlbum = Boolean(
      albA && albB && albA.length >= 3 && albB.length >= 3 && (albA === albB || albA.includes(albB) || albB.includes(albA))
    );

    const hasArtistOverlap = personCheck.matched || aTokens.some((tok) => bTokens.includes(tok));
    if (hasArtistOverlap) {
      const yrA = parseInt(String(a.releaseDate || '').slice(0, 4), 10) || 0;
      const yrB = parseInt(String(b.releaseDate || '').slice(0, 4), 10) || 0;
      const firstArtA = this.extractPrimaryArtist(a.artist || '');
      const firstArtB = this.extractPrimaryArtist(b.artist || '');
      const samePrimaryArtist = Boolean(firstArtA && firstArtB && firstArtA === firstArtB);
      const artistSubsetMatch =
        aTokens.length > 0 &&
        bTokens.length > 0 &&
        (aTokens.every((tok) => bTokens.includes(tok)) || bTokens.every((tok) => aTokens.includes(tok)));
      const durDiff =
        a.durationSeconds && b.durationSeconds
          ? Math.abs((a.durationSeconds || 0) - (b.durationSeconds || 0))
          : 999;
      const sameMasterDuration = durDiff <= 5;
      const maxPlays = Math.max(a.playCount || 0, b.playCount || 0);
      const minPlays = Math.min(a.playCount || 0, b.playCount || 0);
      const nearIdenticalHitPlays =
        maxPlays >= 500_000 && minPlays > 0 && Math.abs(maxPlays - minPlays) / maxPlays <= 0.05;
      const isRepackageOfSameMaster =
        titleExact &&
        (samePrimaryArtist || (artistSubsetMatch && sameMasterDuration)) &&
        (sameMasterDuration || nearIdenticalHitPlays || !albA || !albB);

      if (!isRepackageOfSameMaster && yrA > 1940 && yrB > 1940 && Math.abs(yrA - yrB) >= 2 && albumsConflict) {
        return false;
      }
      if (
        !isRepackageOfSameMaster &&
        albumsConflict &&
        firstArtA &&
        firstArtB &&
        firstArtA !== firstArtB &&
        !(bArtistNorm.includes(firstArtA) && aArtistNorm.includes(firstArtB))
      ) {
        return false;
      }
      return true;
    }

    // Merge Indian/global composer-vs-singer credit splits ONLY on a shared NON-self-titled OST/album or verified identical artwork
    // (never merge unrelated artists sharing a self-titled single like "Heeriye - Single" or "Tu Hai Kahan - Single")
    const normArtUrl = (raw?: string) => {
      const clean = normalizeArtworkUrl(raw);
      if (!clean) return '';
      return clean
        .split('?')[0]
        .replace(/-\d+x\d+\./, '.')
        .replace(/\/\d+x\d+bb/, '/artwork')
        .toLowerCase()
        .trim();
    };
    const artA = normArtUrl(a.highResArtworkUrl || a.artworkUrl);
    const artB = normArtUrl(b.highResArtworkUrl || b.artworkUrl);
    const sameArtwork = Boolean(artA && artB && artA === artB);
    const nonSelfTitledSharedAlbum =
      sameNonCompAlbum &&
      !isSelfTitledOrEmptyAlbum(albA, aTitle) &&
      !isSelfTitledOrEmptyAlbum(albB, bTitle);
    const yrSplitA = parseInt(String(a.releaseDate || '').slice(0, 4), 10) || 0;
    const yrSplitB = parseInt(String(b.releaseDate || '').slice(0, 4), 10) || 0;
    const yearsConflictSplit = yrSplitA > 1940 && yrSplitB > 1940 && Math.abs(yrSplitA - yrSplitB) >= 2;
    const durDiffSplit =
      a.durationSeconds && b.durationSeconds
        ? Math.abs((a.durationSeconds || 0) - (b.durationSeconds || 0))
        : 999;
    if (titleExact && !albumsConflict && !yearsConflictSplit && (nonSelfTitledSharedAlbum || sameArtwork) && durDiffSplit <= 12) {
      return true;
    }

    return false;
  }

  private static containsKeyword(haystack: string, keyword: string): boolean {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(haystack);
  }

  /**
   * Detect and reject unwanted fake, karaoke, instrumental, chipmunk, and amateur junk tracks
   */
  public static isJunkTrack(title: string, artist?: string, query?: string, album?: string): boolean {
    const q = (query || '').toLowerCase().trim();
    const t = (title || '').toLowerCase().trim();
    const a = (artist || '').toLowerCase().trim();
    const al = (album || '').toLowerCase().trim();
    const combined = `${t} ${a}`;

    if (isTributeOrImpostorArtist(artist || '', q) || isUnrequestedJunkOrSlopTrack({ title, artist, album, query: q })) {
      return true;
    }

    if (this.isFakeCompilationOrBootleg(title, artist, album, q)) {
      if (!this.containsKeyword(q, 'acapella') && !this.containsKeyword(q, 'vocals only')) {
        return true;
      }
    }

    const junkKeywords = [
      'teaser',
      'audio teaser',
      'trailer',
      'promo',
      'motion poster',
      'short version',
      'shorts',
      'status video',
      'whatsapp status',
      'status',
      'bgm',
      'leak',
      'snippet',
      'soundtrack snippet',
      'behind the scenes',
      'making of',
      'making video',
      'vlog',
      'reaction',
      'unboxing',
      'tiktok edit',
      'status edit',
      'fan edit',
      'guitar loop',
      'sample loop',
      'lullaby',
      'music therapy',
      'dog music',
      'pet music',
      'sleep music',
      'relaxation',
      'meditation music',
      'karaoke',
      'instrumental',
      'backing track',
      'nightcore',
      'daycore',
      'ambient version',
      '8d audio',
      '9d audio',
      '16d audio',
      '24d audio',
      '8d',
      '9d',
      '16d',
      'slowed',
      'super slowed',
      'slowed reverb',
      'slowed + reverb',
      'slowed down',
      'reverb',
      'reverbed',
      'lofi flip',
      'lo-fi',
      'piano version',
      'piano arrangement',
      'guitar version',
      'flute version',
      'violin version',
      'orchestral version',
      'ringtone',
      'interview',
      'tribute',
      'tribute to',
      'piano tribute',
      'parody',
      'chipmunk',
      'cover band',
      'tribute band',
      'acoustic cover',
      'techno',
      'afro house',
      'tabata',
      'bootleg',
      'folk fusion',
      'sped up',
      'speed up',
      'bass boosted',
      'workout',
      'fitness',
      'in the style of',
      'originally performed by',
      'made famous by',
      'as made famous by',
      'sound-alike',
      'tribute version',
      'cover version',
      'music lab collective',
      'power music workout',
      'power music',
      'smooth jazz tribute',
      'rock tribute',
      'string quartet',
      'lullaby dream',
      'recreated',
      'unofficial music video',
      'unofficial video',
      'unofficial audio',
      'sound tower',
      'dark vibes',
      'your anxiety buddy',
      't-series acoustics',
      'the unwind mix',
      'unwind mix',
      'covers at work',
      'soft bollywood covers',
      'apple music live',
      'bollywood revisited',
      'tiktok classics',
      'classics version',
      'memes & viral',
      'filmorchester',
      'stripped back',
      're-recorded',
    ];

    const optionalModifiers = [
      'remix',
      'mashup',
      'dj mix',
      'club mix',
      'dhol mix',
      'dance mix',
      'cover',
    ];

    for (const kw of junkKeywords) {
      if (!this.containsKeyword(q, kw) && (this.containsKeyword(combined, kw) || this.containsKeyword(al, kw))) {
        return true;
      }
    }

    const explicitEditOrCrossover = isExplicitCrossoverOrEditQuery(q);
    const allowStudioRemix = shouldAllowStudioRemixEdition(title, artist || '', album || '', q);
    const allowAltVer = parseQueryEditAllowances(q).allowAltVersion || Boolean(artist && queryExplicitlyNamesArtist(q, artist, title));
    for (const mod of optionalModifiers) {
      if (explicitEditOrCrossover && (mod === 'remix' || mod === 'mashup')) continue;
      if (allowStudioRemix && mod === 'remix') continue;
      if (!this.containsKeyword(q, mod) && this.containsKeyword(combined, mod)) {
        return true;
      }
    }

    const tributeOrLullabyArtist = /\b(twinkle twinkle|rockabye baby|sweet little band|lullaby baby|lullaby nation|kidzone|the hit crew|hit crew|the karaoke channel|sing king|ameritz|midifine|party hit kings|tribute players|zoom karaoke|sunfly|prosound|chart trax|smooth jazz all stars|cc entertainment|studio sound group|the covers band|countdown singers|united studio orchestra|sleepy baby|baby lullaby|baby sleep|peaceful baby|relaxing piano|white noise|delta waves|binaural beats|asmr sleep|vitamin string quartet|pickin' on series|northern lights quintet|your anxiety buddy|dark vibes|sad vibes|lofi vibes|melody fall|the masked singer|ted sheeran|ed sheerand|goldplay|revolutionary singer)\b|הזמר במסכה/i;
    if (!tributeOrLullabyArtist.test(q) && (tributeOrLullabyArtist.test(combined) || /\.(?:live|band|official)\b/i.test(a))) {
      return true;
    }

    if (
      !explicitEditOrCrossover &&
      !allowAltVer &&
      !/\b(?:mix|remix|version|cover|phonk)\b/i.test(q) &&
      /\(\s*[^)]*\b(?:mix|indian\s+version|film\s+version|hindi\s+version|punjabi\s+version)\b[^)]*\)/i.test(t) &&
      !/\(\s*(?:album|original|single|radio)\s+(?:version|edit)\s*\)/i.test(t)
    ) {
      return true;
    }

    return false;
  }

  private static getArtworkProviderHost(rawUrl?: string, primarySource?: string): string {
    const u = (rawUrl || '').toLowerCase();
    if (u.includes('saavncdn.com')) return 'saavn';
    if (u.includes('dzcdn.net')) return 'deezer';
    if (u.includes('mzstatic.com')) return 'itunes';
    if (u.includes('ytimg.com')) return 'youtube';
    return (primarySource || '').toLowerCase();
  }

  public static normalizeBaseAlbumForArt(album?: string): string {
    if (!album) return '';
    return this.normalize(
      album
        .replace(/[\(\[]\s*from\s+["'‘“][^"'\”\)\]]+["'’”]*\s*[\)\]]/gi, '')
        .replace(/[\(\[]\s*(?:feat\.?|ft\.?|featuring)\s+[^)\]]+[\)\]]/gi, '')
        .replace(/\s*[-–—]\s*(?:single|ep)\s*$/i, '')
        .replace(
          /\b(?:original\s+motion\s+picture\s+soundtrack|motion\s+picture\s+soundtrack|original\s+soundtrack|soundtrack|ost|super\s+deluxe|deluxe|expanded|collector'?s?|anniversary|special|standard|international|complete|remastered|remaster|edition|version|explicit|clean|bonus\s+track|single|ep)\b/gi,
          ''
        )
    )
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Score artwork source authenticity deterministically so original OST/single artwork replaces
   * playlist/compilation banners without randomly flipping clean Saavn covers to iTunes/Deezer.
   */
  public static scoreArtworkQuality(track: Track): number {
    const rawArt = track.highResArtworkUrl || track.artworkUrl || '';
    const normArt = normalizeArtworkUrl(rawArt);
    if (!normArt) return -999;
    const isCompAlbum = isPlaylistOrCompilationAlbum(track.album, track.artist, track.title);
    const isCompUrl = isCompilationArtworkUrl(rawArt);

    if (isCompAlbum || isCompUrl) {
      return -500;
    }
    if (
      track.album &&
      /\b(?:apple\s+music\s+live:?|rock\s+montreal|live\s+(?:at|in|from\s+(?!the\s+moon\b))|in\s+concert|disc\s+\d+\s+live|tour\s+collection|tiny\s+desk)\b/i.test(track.album)
    ) {
      return -150;
    }
    const isYtThumb = /^https?:\/\/i\.ytimg\.com\//i.test(normArt);
    let score = 100;
    if (isYtThumb) {
      score -= 180;
    }
    if (track.album) {
      score += 45;
      const fromMatch = track.title.match(/[\(\[]\s*from\s+["']([^"']+)["']\s*[\)\]]/i);
      if (fromMatch && track.album.toLowerCase().includes(fromMatch[1].toLowerCase().trim())) {
        score += 120;
      }
      if (matchesCanonicalAlbumAnchor(track.title, track.artist, track.album)) {
        score += 300;
      }
      if (/\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(track.album)) {
        score -= 20;
      }
      if (
        !isGenericMoodSoundtrackAlbum(track.album) &&
        !isSelfTitledOrEmptyAlbum(track.album, this.extractCoreTitle(track.title))
      ) {
        score += 20;
      }
    }
    if (track.primarySource === 'saavn' && !isYtThumb) {
      score += 10;
    }
    if ((track.rank || 0) >= 500_000) score += 25;
    return score;
  }

  public static shouldReplaceTrackArtwork(existing: Track, incoming: Track, query?: string): boolean {
    const incomingRaw = incoming.highResArtworkUrl || incoming.artworkUrl || '';
    const incomingArt = normalizeArtworkUrl(incomingRaw);
    if (!incomingArt) return false;

    const incomingIsComp =
      isPlaylistOrCompilationAlbum(incoming.album, incoming.artist, incoming.title, query) ||
      isCompilationArtworkUrl(incomingRaw);
    if (incomingIsComp) return false;

    const existingRaw = existing.highResArtworkUrl || existing.artworkUrl || '';
    const existingArt = normalizeArtworkUrl(existingRaw);
    const existingIsComp =
      isPlaylistOrCompilationAlbum(existing.album, existing.artist, existing.title, query) ||
      isCompilationArtworkUrl(existingRaw);
    if (!existingArt || existingIsComp) return true;

    const existingIsYt = /^https?:\/\/i\.ytimg\.com\//i.test(existingArt);
    const incomingIsYt = /^https?:\/\/i\.ytimg\.com\//i.test(incomingArt);
    if (incomingIsYt && !existingIsYt) return false;

    const existingQuality = this.scoreArtworkQuality(existing);
    const incomingQuality = this.scoreArtworkQuality(incoming);

    const existingIsLive = Boolean(
      existing.album &&
        /\b(?:apple\s+music\s+live:?|rock\s+montreal|live\s+(?:at|in|from\s+(?!the\s+moon\b))|in\s+concert|disc\s+\d+\s+live|tour\s+collection|tiny\s+desk)\b/i.test(existing.album)
    );
    if (existingIsYt || existingIsLive) {
      return incomingQuality > existingQuality;
    }

    const exHost = this.getArtworkProviderHost(existingArt, existing.primarySource);
    const inHost = this.getArtworkProviderHost(incomingArt, incoming.primarySource);
    const exBase = this.normalizeBaseAlbumForArt(existing.album);
    const inBase = this.normalizeBaseAlbumForArt(incoming.album);
    const sameBaseAlbum = Boolean(
      exBase && inBase && (exBase === inBase || exBase.includes(inBase) || inBase.includes(exBase))
    );
    const qWantsDeluxe = /\bdeluxe\b/i.test(query || '');
    const exDeluxe = !qWantsDeluxe && /\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(existing.album || '');
    const inDeluxe = !qWantsDeluxe && /\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(incoming.album || '');

    if (sameBaseAlbum) {
      // Deterministic tie-breaker: prefer clean Saavn, then Deezer over iTunes, then standard over deluxe edition
      if (inHost === 'saavn' && exHost !== 'saavn') return true;
      if (exHost === 'saavn' && inHost !== 'saavn') return false;
      if (inHost === 'deezer' && exHost === 'itunes') return true;
      if (exHost === 'deezer' && inHost === 'itunes') return false;
      if (exDeluxe && !inDeluxe) return true;
      if (inDeluxe && !exDeluxe) return false;
      return incomingQuality >= existingQuality + 60;
    }

    const existingIsCanon = matchesCanonicalAlbumAnchor(existing.title, existing.artist, existing.album || '');
    const incomingIsCanon = matchesCanonicalAlbumAnchor(incoming.title, incoming.artist, incoming.album || '');
    if (existingIsCanon && !incomingIsCanon) return false;
    if (incomingIsCanon && !existingIsCanon) return true;

    const exRemaster = Boolean(
      existing.album &&
        /\b(?:202[3-9]\s+remaster(?:ed)?|remaster(?:ed)?\s+202[3-9])\b/i.test(existing.album) &&
        !/\bremaster/i.test(query || '')
    );
    const exIsCanonArtist = matchesCanonicalOriginalArtist(existing.title, existing.artist, existing.album || '');
    const exUnreqFeat = Boolean(existing.album && hasUnrequestedFeatVariant(existing.album, query || '') && !exIsCanonArtist);
    if (exRemaster || exUnreqFeat) {
      return incomingQuality > existingQuality;
    }

    if (inHost === 'saavn' && exHost !== 'saavn' && incomingQuality >= existingQuality) {
      return true;
    }
    if (exHost === 'saavn' && inHost !== 'saavn') {
      return incomingQuality >= existingQuality + 120;
    }
    return incomingQuality >= existingQuality + 120;
  }

  /**
   * Deduplicate list of tracks, merging sources for identical recordings and upgrading compilation banners to original covers
   */
  public static deduplicateAndMerge(tracks: Track[], query?: string): Track[] {
    const canonicalList: Track[] = [];

    for (const track of tracks) {
      if (this.isJunkTrack(track.title, track.artist, query, track.album)) {
        continue;
      }

      const incomingCopy: Track = {
        ...track,
        availableSources: [...track.availableSources],
      };

      const incomingIsComp =
        isPlaylistOrCompilationAlbum(incomingCopy.album, incomingCopy.artist, incomingCopy.title, query) ||
        isCompilationArtworkUrl(incomingCopy.highResArtworkUrl || incomingCopy.artworkUrl);

      if (incomingIsComp) {
        if (isPlaylistOrCompilationAlbum(incomingCopy.album, incomingCopy.artist, incomingCopy.title, query)) {
          incomingCopy.album = undefined;
        }
        incomingCopy.artworkUrl = '';
        incomingCopy.highResArtworkUrl = '';
      }

      const existing = canonicalList.find((c) => this.isSameRecording(c, incomingCopy, query));

      if (existing) {
        for (const src of incomingCopy.availableSources) {
          if (!existing.availableSources.some((s) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
            existing.availableSources.push(src);
          }
        }

        if (incomingCopy.playbackType === 'full' && existing.playbackType !== 'full') {
          existing.playbackType = 'full';
          existing.primarySource = incomingCopy.primarySource;
        }

        const incomingArt = normalizeArtworkUrl(incomingCopy.highResArtworkUrl || incomingCopy.artworkUrl);
        if (incomingArt && this.shouldReplaceTrackArtwork(existing, incomingCopy, query)) {
          existing.highResArtworkUrl = normalizeArtworkUrl(incomingCopy.highResArtworkUrl) || incomingArt;
          existing.artworkUrl = normalizeArtworkUrl(incomingCopy.artworkUrl) || incomingArt;
          if (!incomingIsComp && incomingCopy.album) {
            existing.album = incomingCopy.album;
            existing.albumId = incomingCopy.albumId || existing.albumId;
          }
        }

        const prevPlays = existing.playCount || 0;
        const incPlays = incomingCopy.playCount || 0;
        if (incPlays > prevPlays) existing.playCount = incPlays;
        if ((incomingCopy.rank || 0) > (existing.rank || 0)) existing.rank = incomingCopy.rank;

        const existingIsCanon = matchesCanonicalOriginalArtist(existing.title, existing.artist, existing.album || '');
        const incomingIsCanon = matchesCanonicalOriginalArtist(incomingCopy.title, incomingCopy.artist, incomingCopy.album || '');
        const incomingDominatesPlays = incPlays >= 500_000 && incPlays >= Math.max(1, prevPlays) * 10;

        if (
          (query &&
            !existingIsCanon &&
            hasUnrequestedFeatVariant(existing.title, query) &&
            !hasUnrequestedFeatVariant(incomingCopy.title, query)) ||
          (incomingIsCanon && !existingIsCanon) ||
          incomingDominatesPlays
        ) {
          existing.title = incomingCopy.title;
          existing.artist = incomingCopy.artist;
          if (
            !incomingIsComp &&
            incomingCopy.album &&
            incomingArt &&
            (this.shouldReplaceTrackArtwork(existing, incomingCopy, query) ||
              (incomingDominatesPlays && !matchesCanonicalAlbumAnchor(existing.title, existing.artist, existing.album || '')))
          ) {
            existing.album = incomingCopy.album;
            existing.artworkUrl = incomingArt;
            existing.highResArtworkUrl = incomingArt;
          }
        } else if (
          (/t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|unknown/i.test(existing.artist) || existing.artist.length < 5) &&
          incomingCopy.artist &&
          !/t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|unknown/i.test(incomingCopy.artist)
        ) {
          existing.artist = incomingCopy.artist;
        }

        if (!existing.youtubeVideoId && incomingCopy.youtubeVideoId) {
          existing.youtubeVideoId = incomingCopy.youtubeVideoId;
          existing.hasOfficialVideo = true;
        }
        if (!existing.views && incomingCopy.views) {
          existing.views = incomingCopy.views;
        }
      } else {
        canonicalList.push(incomingCopy);
      }
    }

    return canonicalList;
  }
}
