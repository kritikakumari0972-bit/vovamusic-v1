import { Track } from '../../types/music';
import {
  normalizeArtworkUrl,
  isCompilationArtworkUrl,
  isPlaylistOrCompilationAlbum,
} from '../../utils/artworkHelper';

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
      .replace(/ee|ea|ie/g, 'i')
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
    for (const qt of qTokens) {
      let best = 0;
      for (const tt of tTokens) {
        const sim = this.wordFuzzySimilarity(qt, tt);
        if (sim > best) best = sim;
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

    clean = clean.replace(/[\(\[]\s*from\s+["'][^"']+["']\s*[\)\]]/gi, '');
    clean = clean.replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, '');
    clean = clean.replace(/[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(s|al)?(\s*video)?|audio|video|4k|8k|hd|1080p|remastered|visualizer|acoustic(\s*version)?|live|unplugged|mashup|remix)\s*[\)\]]/gi, '');
    clean = clean.replace(/\s*-\s*(official\s*(music\s*)?video|official\s*audio|full\s*song|video|acoustic|live).*$/gi, '');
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
    const combined = `${title} ${artist || ''}`.toLowerCase();

    if (/\b(remix|club mix|dj mix|mashup|re-mix|dhol mix|dance mix|afro house|dubstep|techno)\b/i.test(combined)) {
      return 'remix';
    }
    if (/\b(slowed|reverb|slowed\s*\+\s*reverb|lofi|lo-fi|flip|chillout|sped up|nightcore)\b/i.test(combined)) {
      return 'slowed';
    }
    if (/\b(cover|tribute|rendition|country version|rock version|metal version|interpretation|cover version)\b/i.test(combined)) {
      return 'cover';
    }
    if (/\b(live|in concert|live at|live version|recorded live)\b/i.test(combined)) {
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
  public static isFakeCompilationOrBootleg(title: string, artist?: string, album?: string): boolean {
    const t = (title || '').toLowerCase();
    const a = (artist || '').toLowerCase();
    const al = (album || '').toLowerCase();
    const combined = `${t} ${a} ${al}`;

    if (
      /\b(vocals only|vocal only|acapella|a capella|inspired by|reimagined|recreated|synthwave|chiptune|8[- ]?bit|music box|rock am ring|live from apple music|apple\s+music\s+live:?|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|melodies\s+of\b|moments\s+with\b|revisited|unplugged cover|nu rock city|unofficial music video|unofficial video|unofficial audio|sound-?alike)\b/i.test(
        combined
      )
    ) {
      return true;
    }

    if (
      /\b(hits\s*-\s*hindi|pop\s*hits\s*20\d{2}|top\s*hits\s*20\d{2}|non[\s-]?stop\s*(?:hits|party|jukebox)|best\s*of\s*bollywood\s*20\d{2}|all\s*time\s*hits\s*collection|wedding\s*sangeet\s*hits\s*20\d{2}|grand theft auto\s*(?:vi|6)|gtavi|young manhood|donatable organs|sad hours)\b/i.test(
        al
      ) ||
      /\b(grand theft auto\s*(?:vi|6)|gtavi)\b/i.test(combined)
    ) {
      return true;
    }

    if (/\b(jenny clifford|ragged insomnia|midnight til morning|northern lights quintet|your anxiety buddy|dark vibes|melody fall)\b/i.test(combined)) {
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

    const aArtistNorm = this.normalize(a.artist);
    const bArtistNorm = this.normalize(b.artist);

    const aTokens = aArtistNorm.split(' ').filter((w) => w.length > 2);
    const bTokens = bArtistNorm.split(' ').filter((w) => w.length > 2);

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

    const hasArtistOverlap = aTokens.some((tok) => bTokens.includes(tok));
    if (hasArtistOverlap) {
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

    if (this.isFakeCompilationOrBootleg(title, artist, album)) {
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
      'revisited',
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

    for (const mod of optionalModifiers) {
      if (!this.containsKeyword(q, mod) && this.containsKeyword(combined, mod)) {
        return true;
      }
    }

    const tributeOrLullabyArtist = /\b(twinkle twinkle|rockabye baby|sweet little band|lullaby baby|lullaby nation|kidzone|the hit crew|hit crew|the karaoke channel|sing king|ameritz|midifine|party hit kings|tribute players|zoom karaoke|sunfly|prosound|chart trax|smooth jazz all stars|cc entertainment|studio sound group|the covers band|countdown singers|united studio orchestra|sleepy baby|baby lullaby|baby sleep|peaceful baby|relaxing piano|white noise|delta waves|binaural beats|asmr sleep|vitamin string quartet|pickin' on series|northern lights quintet|your anxiety buddy|dark vibes|melody fall|the masked singer|ted sheeran|ed sheerand)\b|הזמר במסכה/i;
    if (!tributeOrLullabyArtist.test(q) && tributeOrLullabyArtist.test(combined)) {
      return true;
    }

    return false;
  }

  /**
   * Score artwork source authenticity so original OST/single artwork always replaces playlist/compilation banners
   */
  public static scoreArtworkQuality(track: Track): number {
    const rawArt = track.highResArtworkUrl || track.artworkUrl || '';
    const normArt = normalizeArtworkUrl(rawArt);
    const isCompAlbum = isPlaylistOrCompilationAlbum(track.album, track.artist, track.title);
    const isCompUrl = isCompilationArtworkUrl(rawArt);

    let score = normArt ? 100 : 0;
    if (isCompAlbum || isCompUrl) {
      score -= 220;
    } else if (track.album && !/\b(?:apple\s+music\s+live:|rock\s+montreal|live\s+(?:at|in|from)|in\s+concert)\b/i.test(track.album)) {
      score += 40;
      const fromMatch = track.title.match(/[\(\[]\s*from\s+["']([^"']+)["']\s*[\)\]]/i);
      if (fromMatch && track.album.toLowerCase().includes(fromMatch[1].toLowerCase().trim())) {
        score += 60;
      }
    } else if (track.album) {
      score -= 30;
    }
    return score;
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
        if (isCompilationArtworkUrl(incomingCopy.artworkUrl)) incomingCopy.artworkUrl = '';
        if (isCompilationArtworkUrl(incomingCopy.highResArtworkUrl)) incomingCopy.highResArtworkUrl = '';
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

        const existingArt = normalizeArtworkUrl(existing.highResArtworkUrl || existing.artworkUrl);
        const incomingArt = normalizeArtworkUrl(incomingCopy.highResArtworkUrl || incomingCopy.artworkUrl);
        const existingQuality = this.scoreArtworkQuality(existing);
        const incomingQuality = this.scoreArtworkQuality(incomingCopy);

        if (
          (incomingQuality > existingQuality && (incomingArt || !existingArt)) ||
          (!existingArt && incomingArt && !incomingIsComp)
        ) {
          existing.highResArtworkUrl = normalizeArtworkUrl(incomingCopy.highResArtworkUrl) || incomingArt;
          existing.artworkUrl = normalizeArtworkUrl(incomingCopy.artworkUrl) || incomingArt;
          if (!incomingIsComp && incomingCopy.album) {
            existing.album = incomingCopy.album;
            existing.albumId = incomingCopy.albumId || existing.albumId;
          }
        }

        if (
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
