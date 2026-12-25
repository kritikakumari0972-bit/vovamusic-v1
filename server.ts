import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import https from 'https';
import { spawn } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import CryptoJS from 'crypto-js';
import { GoogleGenAI } from '@google/genai';
import {
  measureLyricMatchQualityStrict,
  isEmojiOrStylizedSpamCandidate,
  isTributeOrImpostorArtist,
  stripWebsiteWatermarkTags,
  extractTrackVariantTag,
  normalizeSourceFamily,
  hasGroundedQueryRelationship,
  isQualifiedDetectionWinner,
  isVerifiedTrackRelevant,
  shouldUseMovieSoundtrackMode,
  STRICT_MULTIWORD_MOVIE_ALLOWLIST,
  extractContentTokens,
  normalizeTextForMatch,
  cleanTitleForLookupStrict,
  extractCoreTitleStrict,
  phraseCoverageStrict,
  tokenFuzzySim,
  stripFeaturedCredits,
  normalizeEffectiveDeezerRank,
  computeCatalogPopularityScore,
  artistsShareVerifiedPerson,
  areSpacelessEqual,
  areTitleEquivalent,
  generateSpacedQueryVariants,
  extractCrossoverOperands,
  isExplicitCrossoverOrEditQuery,
  hasUnrequestedFeatVariant,
  CANONICAL_ORIGINAL_ARTISTS,
  CANONICAL_CLASSIC_TITLE_ALIASES,
  REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
  ERA_CLASSIC_ARTISTS_RE,
  CANONICAL_CLASSIC_ORIGINALS,
  CANONICAL_ORIGINAL_SEARCH_HINTS,
  SEMANTIC_SONG_CLUE_RULES,
  canonicalClassicTitleKey,
  resolveCanonicalClassicTitleKey,
  isCanonicalClassicTitle,
  matchesCanonicalOriginalArtist,
  matchesCanonicalClassicOriginal,
  isEraAuthenticArtist,
  detectEraIntent,
  cleanNaturalLanguageMusicQueryStrict,
  extractExplicitMovieClueStrict,
} from './src/services/ai/songDetectorGuardrails.ts';
import {
  ARTIST_NOISE_DOT_SUFFIX_RE,
  COMMON_NON_DISTINCTIVE_ARTIST_TOKENS,
  EXTRA_COMPILATION_ALBUM_RE,
  KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE,
  PURE_COVER_BAND_OR_ALBUM_RE,
  buildCoreCatalogLookupQuery,
  hasWholeWordToken,
  isArtistColonOrAnthologyAlbum,
  isGenericMoodSoundtrackAlbum,
  isKnownCoverOrKnockoffArtist,
  isSelfTitledOrEmptyAlbum,
  isSeoArtistSongsTitleSpam,
  isUnrequestedJunkOrSlopTrack,
  matchesCanonicalAlbumAnchor,
  normalizeCommonMusicTypos,
  parseQueryEditAllowances,
  queryExplicitlyNamesArtist,
  scoreSearchAlbum,
  shouldAllowStudioRemixEdition,
  shouldSuppressCoverAlbum,
  shouldSuppressSameTitleCoverTrack,
  tracksShareDistinctiveArtist,
} from './src/services/ai/junkMusicFilter.ts';
import {
  analyzeMusicQuery,
  BoundedTtlCache,
  buildMatchReasonLabel,
  containsDevanagari,
  getAudioMimeAllowlist,
  mergeSearchSuggestions,
  parseSupportedMusicUrl,
  transliterateDevanagariToLatin,
} from './src/services/ai/searchIntelligence.ts';
import {
  extractPrimaryArtistForQuery,
  findVerifiedOfficialVideo,
  isAllowedYouTubeSearchHost,
  isDisallowedVideoTitle,
  isThirdPartyUnofficialChannel,
  isTrustedOfficialMusicChannel,
  isValidYouTubeVideoId,
  parseYouTubeViewCount as parseOfficialVideoViewCount,
  scoreOfficialVideoCandidate,
} from './src/utils/officialVideoMatcher.ts';

dotenv.config();

const currentFileUrl = typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' ? import.meta.url : '';
const __filename = currentFileUrl ? fileURLToPath(currentFileUrl) : path.join(process.cwd(), 'server.ts');
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = fs.existsSync(path.join(__dirname, 'public')) ? __dirname : process.cwd();

const isVercelRuntime = Boolean(
  process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.VERCEL_URL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
);

let bundledFfmpegPath = '';
if (!isVercelRuntime) {
  try {
    const runtimeRequire = currentFileUrl.startsWith('file:')
      ? createRequire(currentFileUrl)
      : typeof require === 'function'
        ? require
        : null;
    const ffmpegPkg = 'ffmpeg-' + 'static';
    const fp = runtimeRequire ? runtimeRequire(ffmpegPkg) : '';
    if (typeof fp === 'string' && fs.existsSync(fp)) {
      bundledFfmpegPath = fp;
    }
  } catch {}
}

const FFMPEG_PATH = fs.existsSync('/usr/bin/ffmpeg')
  ? '/usr/bin/ffmpeg'
  : bundledFfmpegPath || (isVercelRuntime ? '' : 'ffmpeg');
const FFPROBE_PATH = fs.existsSync('/usr/bin/ffprobe') ? '/usr/bin/ffprobe' : '';
const HAS_FFMPEG = Boolean(
  FFMPEG_PATH && (!FFMPEG_PATH.includes('/') || fs.existsSync(FFMPEG_PATH))
);

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProd = process.env.NODE_ENV === 'production';

const jsonBodyParser = express.json({ limit: '12mb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      try {
        req.body = JSON.parse(req.body.toString('utf8') || '{}');
      } catch {}
    } else if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
      try {
        req.body = JSON.parse(req.body);
      } catch {}
    }
    next();
    return;
  }
  if (req.readableEnded || (req as any).complete) {
    next();
    return;
  }
  jsonBodyParser(req, res, next);
});

// Allow Capacitor Android APK WebView and cross-origin mobile clients to access /api endpoints & media ranges
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range, Accept, X-Requested-With');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Disposition');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Initialize Gemini AI Client for AI Music Search & Detecting System
const geminiApiKey =
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_API_KEY ||
  process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
  '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const LOCAL_YT_DLP_PATH = path.join(PROJECT_ROOT, 'bin', 'yt-dlp');
let resolvedYtDlpPath = fs.existsSync(LOCAL_YT_DLP_PATH)
  ? LOCAL_YT_DLP_PATH
  : fs.existsSync('/tmp/yt-dlp')
  ? '/tmp/yt-dlp'
  : isVercelRuntime
  ? ''
  : 'yt-dlp';
let ytDlpVerifyPromise: Promise<string> | null = null;

process.on('unhandledRejection', (reason) => {
  console.warn('Unhandled promise rejection caught safely:', reason);
});

async function ensureYtDlpBinary(): Promise<string> {
  if (isVercelRuntime) return '';
  if (ytDlpVerifyPromise) return ytDlpVerifyPromise;
  const runPromise = (async (): Promise<string> => {
    const checkWorks = (bin: string) =>
      new Promise<boolean>((resolve) => {
        try {
          if (bin.includes('/') && fs.existsSync(bin)) {
            fs.chmodSync(bin, 0o755);
          }
          const p = spawn(bin, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] });
          let out = '';
          p.stdout?.on('data', (c) => { out += c.toString(); });
          const timer = setTimeout(() => { try { p.kill(); } catch {} resolve(false); }, 4000);
          p.on('close', (code) => { clearTimeout(timer); resolve(code === 0 && out.trim().length > 0); });
          p.on('error', () => { clearTimeout(timer); resolve(false); });
        } catch {
          resolve(false);
        }
      });

    for (const cand of [resolvedYtDlpPath, '/tmp/yt-dlp', 'yt-dlp']) {
      if (cand && (cand === 'yt-dlp' || fs.existsSync(cand))) {
        if (await checkWorks(cand)) {
          resolvedYtDlpPath = cand;
          return cand;
        }
      }
    }

    // Fallback for slim Cloud Run containers lacking python3: download standalone Linux binary
    try {
      const dlRes = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux', {
        signal: AbortSignal.timeout(25000),
      });
      if (dlRes.ok) {
        const buf = Buffer.from(await dlRes.arrayBuffer());
        if (buf.length > 5_000_000) {
          fs.writeFileSync('/tmp/yt-dlp', buf, { mode: 0o755 });
          fs.chmodSync('/tmp/yt-dlp', 0o755);
          if (await checkWorks('/tmp/yt-dlp')) {
            resolvedYtDlpPath = '/tmp/yt-dlp';
            return '/tmp/yt-dlp';
          }
        }
      }
    } catch {}

    // Reset cache promise if verification/download failed so later requests can retry
    ytDlpVerifyPromise = null;
    return resolvedYtDlpPath;
  })();
  ytDlpVerifyPromise = runPromise;
  return runPromise;
}

// Ensure yt-dlp and bundled ffmpeg are executable on local/VPS hosts
if (!isVercelRuntime) {
  try {
    if (resolvedYtDlpPath && resolvedYtDlpPath.includes('/') && fs.existsSync(resolvedYtDlpPath)) {
      fs.chmodSync(resolvedYtDlpPath, 0o755);
    }
    if (bundledFfmpegPath && fs.existsSync(bundledFfmpegPath)) {
      fs.chmodSync(bundledFfmpegPath, 0o755);
    }
  } catch (e) {
    console.warn('Could not chmod binary:', e);
  }
}

// Ensure /tmp cache directories exist safely
try {
  fs.mkdirSync('/tmp/audio_cache', { recursive: true });
  fs.mkdirSync('/tmp/video_cache', { recursive: true });
  if (!isVercelRuntime) {
    for (const dir of ['/tmp/audio_cache', '/tmp/video_cache']) {
      for (const entry of fs.readdirSync(dir)) {
        if (/^(?:v[1-7]_|dl_)|\.tmp_|\.(?:part)$/i.test(entry)) {
          try { fs.unlinkSync(path.join(dir, entry)); } catch {}
        }
      }
    }
  }
} catch {}

// Clean filename helper
function sanitizeFilename(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, '_').trim().slice(0, 100);
}

const SAAVN_DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

const SAAVN_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'en-IN,en;q=0.9',
  'X-Forwarded-For': '49.36.0.1',
  'X-Real-IP': '49.36.0.1',
};

function decodeHtmlEntities(str: any): string {
  if (!str) return '';
  return String(str)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

const CORPORATE_LABEL_REGEX =
  /^(?:super cassettes(?:\s+industries(?:\s+private\s+limited)?)?|t[\s-]?series|sony music(?:\s+india)?|zee music(?:\s+company)?|saregama|tips(?:\s+official|\s+industries)?|yrf|yash\s*raj(?:\s+films)?|speed records|eros(?:\s+now)?|universal music|warner music|atlantic records|columbia records|shemaroo(?:\s+(?:ent|entertainment|filmi|music|bhakti))?|btunes(?:\s+music)?|set india|various artists?|unknown artist|official artist|revere records|white hill|geet mp3|goldmines|times music)$/i;

const INTACT_ARTIST_DUOS: Array<[RegExp, string]> = [
  [/\bvishal\s*(?:&|and|-)\s*shekhar\b/gi, 'Vishal & Shekhar'],
  [/\bsachin\s*(?:&|and|-)\s*jigar\b/gi, 'Sachin-Jigar'],
  [/\bsalim\s*(?:&|and|-)\s*sulaiman\b/gi, 'Salim-Sulaiman'],
  [/\bsajid\s*(?:&|and|-)\s*wajid\b/gi, 'Sajid-Wajid'],
  [/\bajay\s*(?:&|and|-)\s*atul\b/gi, 'Ajay-Atul'],
  [/\bshankar\s*(?:&|and|-)\s*ehsaan\s*(?:&|and|-)\s*loy\b/gi, 'Shankar-Ehsaan-Loy'],
  [/\bjatin\s*(?:&|and|-)\s*lalit\b/gi, 'Jatin-Lalit'],
  [/\bnadeem\s*(?:&|and|-)\s*shravan\b/gi, 'Nadeem-Shravan'],
  [/\blaxmikant\s*(?:&|and|-)\s*pyarelal\b/gi, 'Laxmikant-Pyarelal'],
  [/\bsachet\s*(?:&|and|-)\s*parampara\b/gi, 'Sachet-Parampara'],
  [/\bnick\s+cave\s*(?:&|and)\s*the\s+bad\s+seeds\b/gi, 'Nick Cave & the Bad Seeds'],
  [/\bflorence\s*\+\s*the\s+machine\b/gi, 'Florence + The Machine'],
  [/\bsimon\s*(?:&|and)\s*garfunkel\b/gi, 'Simon & Garfunkel'],
  [/\bhall\s*(?:&|and)\s*oates\b/gi, 'Hall & Oates'],
  [/\babove\s*(?:&|and)\s*beyond\b/gi, 'Above & Beyond'],
  [/\bmumford\s*(?:&|and)\s*sons\b/gi, 'Mumford & Sons'],
];

function isBlankArtistPlaceholderUrlServer(rawUrl?: string): boolean {
  const s = String(rawUrl || '').trim();
  if (!s) return false;
  return (
    /\/images\/artist\/\//i.test(s) ||
    /\/artist\/\/\d+x\d+/i.test(s) ||
    /\/artist\/\/[^/]*\.jpg/i.test(s) ||
    /d41d8cd98f00b204e9800998ecf8427e/i.test(s) ||
    /artist[-_]default/i.test(s) ||
    /default[-_]artist/i.test(s)
  );
}

function isCorporateOrMovieArtistNoise(rawName: string, title = '', album = ''): boolean {
  const s = decodeHtmlEntities(rawName).trim();
  if (!s || s.length < 2) return true;
  if (/^kk$/i.test(s)) return false;
  if (CORPORATE_LABEL_REGEX.test(s)) return true;
  if (/\b(?:private limited|pvt\.?\s*ltd\.?|music company|music video|lyric video|official video)\b/i.test(s)) return true;
  if (/\b\w+\s+(?:records|creations?|entertainment|films|productions?|tv|movies)\b/i.test(s)) return true;
  const n = s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const nt = (title || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const na = (album || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (nt && (n === nt || (nt.length >= 5 && n.startsWith(nt) && n.length <= nt.length + 12))) return true;
  if (na && na.length >= 4 && n === na) return true;
  if (
    /^(?:bhediya|brahmastra|aashiqui\s*2|dil\s*se|stree\s*2|jawan|pathaan|animal|kabir\s*singh|shershaah|rockstar|yeh\s*jawaani\s*hai\s*deewani|tamasha|ae\s*dil\s*hai\s*mushkil|adhm|kapoor\s*&\s*sons|jab\s*we\s*met|blackmail|sadak(?:\s*2)?|hindi\s*songs?|romantic\s*songs?|entertainment|set\s*india|shemaroo(?:\s+\w+)?|btunes(?:\s+\w+)?|malik\s+al|single|ep)$/i.test(
      n
    )
  ) {
    return true;
  }
  return false;
}

function splitArtistCreditsPreservingDuos(rawArtist?: string): string[] {
  let working = decodeHtmlEntities(String(rawArtist || ''))
    .replace(/\(feat\.?[^)]+\)/gi, ' ')
    .replace(/\[feat\.?[^\]]+\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!working) return [];

  const preserved: string[] = [];
  INTACT_ARTIST_DUOS.forEach(([re, canonical], idx) => {
    if (re.test(working)) {
      re.lastIndex = 0;
      const token = `__DUO_${idx}__`;
      preserved[idx] = canonical;
      working = working.replace(re, `, ${token} ,`);
    }
  });

  const parts = working
    .split(/[,;&\/]+|\b(?:feat\.?|ft\.?|featuring|with)\b|\s+\bx\b\s+/i)
    .map((p) => {
      const m = p.trim().match(/^__DUO_(\d+)__$/);
      if (m) return preserved[Number(m[1])] || '';
      return p.replace(/^[\s.,;:|/\\-]+|[\s.,;:|/\\-]+$/g, '').replace(/\s+/g, ' ').trim();
    })
    .filter((p) => p.length >= 2 && !isCorporateOrMovieArtistNoise(p));

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const p of parts) {
    const k = p.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(p);
    }
  }
  return unique;
}

function dedupeArtistString(rawArtist: string): string {
  const cleanedRaw = stripWebsiteWatermarkTags(decodeHtmlEntities(String(rawArtist || '')));
  const parts = cleanedRaw
    .split(',')
    .map((p) => stripWebsiteWatermarkTags(p).replace(/\s+/g, ' ').trim())
    .filter((p) => Boolean(p) && !/^\d+(?:\.\d+)?\s*[kmb]?\s*(?:plays?|views?|streams?|listeners?)$/i.test(p));
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const part of parts) {
    const k = part.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(part);
    }
  }
  return unique.join(', ');
}

function extractSaavnTrackMetadata(item: any): { title: string; artist: string; album: string } {
  const title = decodeHtmlEntities(item?.title || '') || 'Untitled';
  const subtitle = decodeHtmlEntities(item?.subtitle || '');
  let album = decodeHtmlEntities(item?.more_info?.album || '');

  const primaryList = Array.isArray(item?.more_info?.artistMap?.primary_artists)
    ? item.more_info.artistMap.primary_artists
        .map((a: any) => decodeHtmlEntities(a?.name || ''))
        .filter((n: string) => n && !isCorporateOrMovieArtistNoise(n, title, album))
    : [];

  let artist = '';
  if (primaryList.length > 0) {
    artist = Array.from(new Set(primaryList)).join(', ');
  }

  if (!artist && Array.isArray(item?.more_info?.artistMap?.artists)) {
    const singers = item.more_info.artistMap.artists
      .filter((a: any) => !a?.role || /^(?:singer|primary_artists?|featured_artists?|music|vocals?)$/i.test(String(a.role)))
      .map((a: any) => decodeHtmlEntities(a?.name || ''))
      .filter((n: string) => n && !isCorporateOrMovieArtistNoise(n, title, album));
    if (singers.length > 0) artist = Array.from(new Set(singers)).slice(0, 3).join(', ');
  }

  if (!artist && item?.more_info?.singers) {
    const filteredSingers = decodeHtmlEntities(item.more_info.singers)
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !isCorporateOrMovieArtistNoise(s, title, album));
    if (filteredSingers.length > 0) artist = filteredSingers.slice(0, 3).join(', ');
  }

  // Fallback subtitle carefully: JioSaavn singles sometimes put "Song Title - Artist Name" OR "Song Title - Movie"
  if (!artist && subtitle.includes(' - ')) {
    const parts = subtitle.split(' - ').map((p) => p.trim()).filter(Boolean);
    const p0 = parts[0] || '';
    const p1 = parts[1] || '';
    if (p0 && !isCorporateOrMovieArtistNoise(p0, title, album)) {
      artist = p0;
      if (p1 && !album && !isCorporateOrMovieArtistNoise(p1, title, '')) album = p1;
    } else if (p1 && !isCorporateOrMovieArtistNoise(p1, title, album)) {
      artist = p1;
    }
  }

  if (!artist && item?.more_info?.music && !isCorporateOrMovieArtistNoise(item.more_info.music, title, album)) {
    artist = decodeHtmlEntities(item.more_info.music);
  }

  artist = dedupeArtistString(artist);
  if (!artist || isCorporateOrMovieArtistNoise(artist, title, album)) {
    artist = 'Unknown Artist';
  }

  return { title, artist, album };
}

// Lightweight concurrency limiter so batch home feed fetches never saturate JioSaavn
let activeSaavnFetches = 0;
const saavnWaitQueue: Array<() => void> = [];
async function withSaavnConcurrency<T>(fn: () => Promise<T>): Promise<T> {
  const maxConcurrent = isVercelRuntime ? 10 : 6;
  if (activeSaavnFetches >= maxConcurrent) {
    await new Promise<void>((resolve) => saavnWaitQueue.push(resolve));
  }
  activeSaavnFetches += 1;
  try {
    return await fn();
  } finally {
    activeSaavnFetches -= 1;
    const next = saavnWaitQueue.shift();
    if (next) next();
  }
}

async function fetchSaavnResults(query: string, limit = 10, timeoutMs = 4500, page = 1): Promise<any[]> {
  if (!query || !query.trim()) return [];
  const safePage = Math.max(1, Math.min(5, Math.round(page) || 1));
  const effectiveTimeout = isVercelRuntime ? Math.min(timeoutMs, 2800) : timeoutMs;
  const maxAttempts = isVercelRuntime ? 1 : 2;
  return withSaavnConcurrency(async () => {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const url = `https://www.jiosaavn.com/api.php?__call=search.getResults&q=${encodeURIComponent(query)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=${safePage}`;
        const res = await fetch(url, {
          headers: SAAVN_HEADERS,
          signal: AbortSignal.timeout(effectiveTimeout),
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data?.results)) return data.results;
      } catch {
        // retry once on transient timeout/reset
      }
    }
    return [];
  });
}

function decryptSaavnUrl(encryptedBase64: string): string {
  if (!encryptedBase64) return '';
  try {
    const decrypted = CryptoJS.DES.decrypt(
      encryptedBase64,
      SAAVN_DES_KEY,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    const url = decrypted.toString(CryptoJS.enc.Utf8);
    if (url && url.startsWith('http')) {
      return url.replace('_96.mp4', '_320.mp4');
    }
    return url;
  } catch {
    return '';
  }
}

async function resolveWorkingSaavnUrl(encryptedBase64: string): Promise<string> {
  if (!encryptedBase64) return '';
  try {
    const decrypted = CryptoJS.DES.decrypt(
      encryptedBase64,
      SAAVN_DES_KEY,
      { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
    );
    const baseUrl = decrypted.toString(CryptoJS.enc.Utf8);
    if (!baseUrl || !baseUrl.startsWith('http')) return '';
    const candidates = Array.from(
      new Set([
        baseUrl.replace(/_\d+\.mp4$/i, '_320.mp4').replace('_96.mp4', '_320.mp4'),
        baseUrl.replace(/_\d+\.mp4$/i, '_160.mp4').replace('_96.mp4', '_160.mp4'),
        baseUrl,
      ])
    );
    for (const candidate of candidates) {
      try {
        const head = await fetch(candidate, { method: 'HEAD', signal: AbortSignal.timeout(2500) });
        if (head.ok) {
          const cl = parseInt(head.headers.get('content-length') || '0', 10);
          if (!cl || cl > 200000) return candidate;
        }
      } catch {}
    }
    return candidates[0];
  } catch {
    return '';
  }
}

const videoIdCache = new BoundedTtlCache<string, string | null>(1000, 3600000);

function isArtistNameStuffedImpostor(title?: string, artist?: string, playCount = 0, rank = 0, query = ''): boolean {
  if (isTributeOrImpostorArtist(artist || '', query)) return true;
  const t = String(title || '').toLowerCase();
  const a = String(artist || '').toLowerCase();
  if (!t || !a) return false;
  const famousArtists = [
    'kordhell',
    'interworld',
    'dvrst',
    'arctic monkeys',
    'imagine dragons',
    'ed sheeran',
    'the weeknd',
    'arijit singh',
    'taylor swift',
    'dua lipa',
    'bruno mars',
    'travis scott',
    'linkin park',
    'coldplay',
    'eminem',
    'adele',
    'avicii',
    'sabrina carpenter',
    'lady gaga',
    'alan walker',
    'one direction',
    'backstreet boys',
    'wiz khalifa',
    'charlie puth',
    'ikimonogakari',
    'atif aslam',
    'yo yo honey singh',
    'honey singh',
    'kishore kumar',
    'lata mangeshkar',
  ];
  const tNorm = normalizeForComparison(t);
  const aNorm = normalizeForComparison(a);
  const effRank = normalizeEffectiveDeezerRank(rank);
  for (const fa of famousArtists) {
    if (hasWholeWordToken(tNorm, fa) && !hasWholeWordToken(aNorm, fa)) {
      if ((playCount || 0) < 150000 && effRank < 400000 && !findRegistryVideoId(title || '', artist || '')) {
        return true;
      }
    }
  }
  return false;
}

function cleanTitleForLookup(raw: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/\b([a-z])\.([a-z])\.([a-z])(?:\.([a-z]))?\.?\b/g, '$1$2$3$4')
    .replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2')
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/\s*[\(\[].*?[\)\]]/g, '')
    .replace(/\s*[\(\[]\s*from\b.*$/gi, '')
    .replace(/\s*[-–—]\s*(official|music|video|audio|lyrics|hd|4k|remastered).*$/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findRegistryVideoId(title: string, artist?: string): string | null {
  return findVerifiedOfficialVideo(title, artist)?.videoId || null;
}

function scoreYouTubeCandidate(
  v: any,
  targetTitle: string,
  targetArtist?: string,
  opts?: { album?: string; durationSeconds?: number }
): number {
  if (!v) return -1;
  const evaluated = scoreOfficialVideoCandidate(
    {
      youtubeVideoId: v.youtubeVideoId || v.videoId,
      rawTitle: v.rawTitle || v.title,
      title: v.title,
      channel: v.channel || v.channelTitle || '',
      artist: v.artist,
      durationSeconds: v.durationSeconds,
      viewCount: v.viewCount,
      views: v.views,
      isVerifiedArtist: v.isVerifiedArtist,
      isVerified: v.isVerified,
      isLive: v.isLive,
      isUpcoming: v.isUpcoming,
      isTopic: v.isTopic,
      publishedTimeText: v.publishedTimeText,
    },
    {
      title: targetTitle,
      artist: targetArtist,
      album: opts?.album,
      durationSeconds: opts?.durationSeconds,
    }
  );
  return evaluated.score;
}

async function resolveYouTubeVideoId(
  title: string,
  artist?: string,
  opts?: { durationSeconds?: number; album?: string }
): Promise<string | null> {
  const cleanTitle = cleanTitleForLookup(title);
  if (!cleanTitle) return null;

  const albumHint = (opts?.album || extractTitleMovieOrSoundtrackHintServer(title) || '').trim();
  const safeAlbum =
    albumHint && !isPlaylistOrCompilationAlbumServer(albumHint, artist, title) ? albumHint : '';
  const durBucket =
    typeof opts?.durationSeconds === 'number' && opts.durationSeconds > 0
      ? Math.round(opts.durationSeconds / 30)
      : 0;
  const cacheKey = `v2:${cleanTitle}:::${cleanTitleForLookup(artist || '')}:::${cleanTitleForLookup(safeAlbum)}:::${durBucket}`;
  const cached = videoIdCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  // 1. Artist-verified match against curated registry (prevents wrong-artist collisions & dead IDs)
  const regHit = findRegistryVideoId(title, artist);
  if (regHit && isValidYouTubeVideoId(regHit)) {
    videoIdCache.set(cacheKey, regHit);
    return regHit;
  }

  // 2. High-precision multi-query pooling without dropping same-title candidates before scoring
  try {
    const primaryArtist = extractPrimaryArtistForQuery(artist);
    const movieClean = cleanTitleForLookup(safeAlbum);
    const includeMovie = Boolean(movieClean && movieClean !== cleanTitle && !cleanTitle.includes(movieClean));

    const searchAttempts = Array.from(
      new Set(
        [
          `${cleanTitle} ${primaryArtist} official music video`.trim(),
          includeMovie
            ? `${cleanTitle} ${movieClean} ${primaryArtist} full video`.trim()
            : `${cleanTitle} ${primaryArtist} full video`.trim(),
          `${cleanTitle} ${primaryArtist}`.trim(),
        ].filter(Boolean)
      )
    );

    const pooled = new Map<string, any>();
    let bestScore = -1;
    let bestVideoId: string | null = null;

    for (let i = 0; i < searchAttempts.length; i++) {
      const q = searchAttempts[i];
      const results = await searchYouTubeOfficialMusicVideos(q, 18, false, {
        dedupeByTitle: false,
        allowExtendedDuration: Boolean(opts?.durationSeconds && opts.durationSeconds > 540),
      });
      for (const cand of results) {
        const vid = cand?.youtubeVideoId;
        if (!isValidYouTubeVideoId(vid) || pooled.has(vid)) continue;
        pooled.set(vid, cand);
        const sc = scoreYouTubeCandidate(cand, title, artist, {
          album: safeAlbum || undefined,
          durationSeconds: opts?.durationSeconds,
        });
        if (sc > bestScore) {
          bestScore = sc;
          bestVideoId = vid;
        }
      }
      // Stop early once we have a decisive, high-authority official music video hit
      if (bestVideoId && bestScore >= 780) {
        break;
      }
    }

    if (bestVideoId && bestScore >= 420) {
      videoIdCache.set(cacheKey, bestVideoId);
      return bestVideoId;
    }
  } catch {
    // fallback
  }

  videoIdCache.set(cacheKey, null);
  return null;
}

const VERCEL_CHUNK_BYTES = 2 * 1024 * 1024; // Strictly under Vercel 4.5MB serverless payload cap

function streamMediaFile(filePath: string, req: Request, res: Response, contentType: string, downloadName?: string) {
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  if (fileSize === 0) {
    res.status(404).end();
    return;
  }
  const range = req.headers.range;
  const shouldCapChunk = isVercelRuntime || req.query.chunked === '1';

  const baseHeaders: Record<string, string | number> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Disposition',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
    'Content-Type': contentType,
  };

  if (downloadName) {
    const safeAscii = downloadName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '');
    baseHeaders['Content-Disposition'] = `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
  }

  if (range && range.startsWith('bytes=')) {
    const rangeStr = range.replace('bytes=', '').trim();
    const [startStr, endStr] = rangeStr.split('-');
    let start = 0;
    let end = fileSize - 1;

    if (startStr === '' && endStr !== '') {
      // Suffix range: bytes=-500 (e.g. ID3 tags at tail of file)
      const suffix = parseInt(endStr, 10);
      if (isNaN(suffix) || suffix <= 0) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${fileSize}` });
        res.end();
        return;
      }
      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    } else {
      start = parseInt(startStr, 10);
      if (isNaN(start) || start < 0) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${fileSize}` });
        res.end();
        return;
      }
      if (endStr && endStr.trim() !== '') {
        const parsedEnd = parseInt(endStr, 10);
        if (!isNaN(parsedEnd)) {
          end = parsedEnd;
        }
      }
    }

    // RFC 7233: If end is beyond fileSize - 1, clamp to fileSize - 1
    if (end >= fileSize) {
      end = fileSize - 1;
    }

    if (start > end || start >= fileSize) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }

    if (shouldCapChunk && end - start + 1 > VERCEL_CHUNK_BYTES) {
      end = Math.min(fileSize - 1, start + VERCEL_CHUNK_BYTES - 1);
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
    });

    const stream = fs.createReadStream(filePath, { start, end, highWaterMark: 128 * 1024 });
    stream.on('error', (err) => {
      console.warn('Media stream error:', err);
      if (!res.headersSent) res.status(500).end();
      else if (!res.destroyed) res.destroy();
    });
    const cleanup = () => stream.destroy();
    req.on('close', cleanup);
    res.on('close', cleanup);
    stream.pipe(res);
  } else if (shouldCapChunk && fileSize > VERCEL_CHUNK_BYTES) {
    const start = 0;
    const end = Math.min(fileSize - 1, VERCEL_CHUNK_BYTES - 1);
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
    });
    const stream = fs.createReadStream(filePath, { start, end, highWaterMark: 128 * 1024 });
    stream.on('error', (err) => {
      console.warn('Media stream error:', err);
      if (!res.headersSent) res.status(500).end();
      else if (!res.destroyed) res.destroy();
    });
    const cleanup = () => stream.destroy();
    req.on('close', cleanup);
    res.on('close', cleanup);
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': fileSize,
    });
    const stream = fs.createReadStream(filePath, { highWaterMark: 128 * 1024 });
    stream.on('error', (err) => {
      console.warn('Media stream error:', err);
      if (!res.headersSent) res.status(500).end();
      else if (!res.destroyed) res.destroy();
    });
    const cleanup = () => stream.destroy();
    req.on('close', cleanup);
    res.on('close', cleanup);
    stream.pipe(res);
  }
}

const SERVER_COMPILATION_URL_SLUG_RE =
  /(?:old[-_ ]?(?:is[-_ ]?)?gold|popular[-_ ]?hits?|hot[-_ ]?hits?|soulful[-_ ]?hits?|dreamlight[-_ ]?concerts|canciones[-_ ]?de[-_ ]?hace[-_ ]?un[-_ ]?tiempo|grandes[-_ ]?[eé]xitos|[eé]xitos[-_ ]?de[-_ ]|m[uú]sicas[-_ ]?para|chansons[-_ ]?de|most[-_ ]?(?:popular|liked|played)|top[-_ ]?(?:hits?|\d+|songs?|charts?|bollywood|punjabi|hindi|haryanvi)|best[-_ ]?(?:of|song)[-_ ]|greatest[-_ ]?hits?|all[-_ ]?time[-_ ]?(?:hits?|best|fav|classics?)|golden[-_ ]?(?:collection|hits?|era)|evergreen[-_ ]?(?:hits?|songs?|classics?)|super[-_ ]?hits?|chartbusters?|hits[-_ ]?of[-_ ]|hits[-_ ]?collection|(?:diamond|platinum|gold|silver|tour)[-_ ]?collection|the[-_ ]?(?:ultimate|best)[-_ ]|the[-_ ]?[a-z]+[-_ ](?:[a-z]+[-_ ])?collection|collection[-_ ]?vol|rediscovered[-_ ]?gems|talented[-_ ][a-z]+|star[-_ ]?studded|game[-_ ]?day[-_ ]?rap|pura[-_ ]?poes|rap[-_ ]?anglo|dinner[-_ ]?with[-_ ]?the[-_ ]?parents|javeda[-_ ]?sufiaana|i[-_ ]?popstar|friendship[-_ ]?day[-_ ]?special|through[-_ ]?the[-_ ]?years|until[-_ ]?the[-_ ]?morning|chase[-_ ]?da[-_ ]?passion|pyaar[-_ ]?ki[-_ ]?kashti|pyaar[-_ ]?ka[-_ ]?jaadu|happy[-_ ]?vibes|battle[-_ ]?of[-_ ]?bands|winter[-_ ]?coffee[-_ ]?house|sukoon[-_ ]?(?:and|&)[-_ ]?chai|soft[-_ ]?life|voice[-_ ]?of[-_ ]|soulful[-_ ]?voice|shape[-_ ]?of[-_ ]?pop|lovestruck[-_ ]hindi[-_ ]20\d\d|artist[-_ ]spotlight|couple[-_ ]dance[-_ ]bollywood|hidden[-_ ]?gems|mehfil[-_ ]?e[-_ ]?sangeet|heartbeat[-_ ]?diaries|winter[-_ ]?diaries|summer[-_ ]?diaries|autumn[-_ ]?diaries|spring[-_ ]?diaries|yaadon[-_ ]?ka[-_ ]?safar|endless[-_ ]?love[-_ ]?tracks?|love[-_ ]?ballads[-_ ]?collection|ninetys[-_ ]?love|one[-_ ]?love[-_ ]?one[-_ ]?life|konjam[-_ ]?paatu|gujju[-_ ]?dance|ram[-_ ]?aagman[-_ ]?special|bhajan[-_ ]?sangrah|bhajan[-_ ]?amrit|mangalwar[-_ ]?special|janmotsav[-_ ]?bhajans?|krishna[-_ ]?bhajan[-_ ]?by[-_ ]?legends|shree[-_ ]?krishna[-_ ]?bhajan|aashiqui[-_ ]?2[-_ ]?(?:bhojpuri|bengali|gujarati|marathi|odia|assamese)|fiesta[-_ ]?de[-_ ]?la[-_ ]?nieve|\d{1,2}[-_ ]?(?:am|pm)[-_ ]?mix|at[-_ ]?\d{1,2}[-_ ]?(?:am|pm)|soft[-_ ]?romance|jhoom[-_ ]?with|vibes[-_ ]?with|yaaron[-_ ]?ki[-_ ]?yaariyan|mijaaz[-_ ]?e[-_ ]?|horoscope[-_ ]?tunes|karwa[-_ ]?chauth[-_ ]?20\d\d|[-_ ]remixes[-_ ]|the[-_ ]?highlights|kids?[-_ ]?club|ritorno[-_ ]?al[-_ ]?futuro|in[-_ ]?the[-_ ]?words[-_ ]?of|my[-_ ]?serenity[-_ ]?song|monsoon[-_ ]?mood|cozy[-_ ]?fall[-_ ]?feels|rupture[-_ ]?amoureuse|hashtag[-_ ]?trending|hits[-_ ]?en[-_ ]?ingl|driving[-_ ]?on[-_ ]?a[-_ ]?sunny|vibes[-_ ]?for[-_ ]?late[-_ ]?night|pov[-_ ]?it'?s[-_ ]?20\d\d|with[-_ ]?love[-_ ]?[-_]|love[-_ ]?on[-_ ]?repeat|love[-_ ]?mode[-_ ]?on|heartbeats[-_ ]?bollywood|dil[-_ ]?se[-_ ]?dance|(?:ram[-_ ]?navami|janmashtami|shivratri|navratri|jayanti)[-_ ]?special[-_ ]?bhajans?|peaceful[-_ ]?mantras?|calm[-_ ]?devotional|playlist|jukebox|non[-_ ]?stop|nonstop|mixtape|anthology|various[-_ ]?artists?|essential[-_ ]|ultimate[-_ ]?(?:hits?|collection)|midnight[-_ ]?romance|mumbai[-_ ]?monsoon|monsoon[-_ ]?drive|romantic[-_ ]?(?:classics|hits|songs|khans?)|valentine[-_ ]?(?:special|spical)|melodies[-_ ]?of|moments[-_ ]?with|(?:many[-_ ]?)?moods[-_ ]?of|birthday[-_ ]?special|king[-_ ]?of[-_ ]?romance|revival[-_ ]?vol|unwind[-_ ]?mix|t[-_ ]?series[-_ ]?acoustics|covers[-_ ]?at[-_ ]?work|soft[-_ ]?bollywood[-_ ]?covers|sufi[-_ ]?version|apple[-_ ]?music[-_ ]?live|disc[-_ ]?\d+[-_ ]?live|live[-_ ]?from[-_ ]?(?:mexico|london|paris|tokyo|los[-_ ]?angeles|new[-_ ]?york|sydney)|sad[-_ ]?songs[-_ ]?for|sad[-_ ]?love|love[-_ ]?(?:songs|hits)|party[-_ ]?mix|motivational[-_ ]?hits|bhajan[-_ ]?collection|bhajans?[-_ ]?(?:and|&)[-_ ]?aartis?|traditional[-_ ]?bhajan|diwali[-_ ]?traditional|bollywood[-_ ]?anthems|film[-_ ]?songs|nightout[-_ ]?sounds|yrf[-_ ]?top|hindi[-_ ]?hit|saregama[-_ ]?carvaan|rewind[-_ ]?\d{2,4}|back[-_ ]?to[-_ ]?the[-_ ]?\d{2}s|90s[-_ ]?(?:hits?|gold|love|romantic|evergreen)|80s[-_ ]?(?:hits?|gold|love|romantic|evergreen)|coverz|summer[-_ ]?days[-_ ]?soundtrack|vision[-_ ]?board[-_ ]?frequencies|nkotbsb|pump[-_ ]?up[-_ ]?songs|all[-_ ]?rounder|parichay[-_ ]?an[-_ ]?inr?oduction|breeze[-_ ]?of[-_ ]?bossa|study[-_ ]?session|for[-_ ]?babies|piano[-_ ]?chill|pyar[-_ ]?wali[-_ ]?groove|desi[-_ ]?hip[-_ ]?hop[-_ ]?vibes|divine[-_ ]?melodies|bhakti[-_ ]?geet|silent[-_ ]?waves|world[-_ ]?music[-_ ]?day|classic[-_ ]?hindi[-_ ]?soundtracks?|love[-_ ]?dose[-_ ]?arijit)/i;

const SERVER_COMPILATION_ALBUM_RE =
  /\b(?:popular\s+hits?|most\s+popular|top\s+hits?|top\s+songs?|top\s*\d+|hot\s+hits?|canciones\s+de\s+hace\s+un\s+tiempo|grandes\s+[eé]xitos|[eé]xitos\s+de\b|m[uú]sicas\s+para\b|chansons\s+de\b|chart\s*toppers?|top\s+of\s+the\s+pops|old\s+(?:is\s+)?gold|golden\s+(?:hits?|collection|era|classics?|oldies|melodies)|gold\s+(?:collection|hits?|classics?)|best\s+of\b|best\s+song\s*:|the\s+very\s+best|greatest\s+hits?|all[\s-]*time\s+(?:hits?|best|classics?|fav(?:ou)?rites?)|evergreen\s+(?:hits?|songs?|classics?|melodies|love)|super\s*hits?|chartbusters?|mega\s+(?:hits?|party\s+mix)|blockbuster\s+hits?|viral\s+hits?|trending\s+(?:now|hits?|songs?)|most\s+(?:played|liked|streamed)|ultimate\s+(?:hits?|collection|playlist)|the\s+ultimate\s*[-–]\s*[a-z]+|(?:the\s+)?(?:diamond|platinum|gold|silver|ultimate|complete|definitive|essential|tour|love\s+ballads?)\s+collection|(?:seventys|eightys|ninetys|70s|80s|90s)\s+(?:love\s+)?ballads?|one\s+love\s+one\s+life|the\s+(?:[a-z]+\s+){1,3}collection(?:\s+vol\.?\s*\d+)?|collection\s+vol\.?\s*\d+|rediscovered\s+gems(?::\s*[a-z.'-]+)?|talented\s+(?:[a-z]+\s*){1,3}|star\s+studded\s+[a-z]+|game\s+day\s+rap|pura\s+poes[ií]a\s+rap(?:\s+anglo)?|dinner\s+with\s+the\s+parents|javeda\s+sufiaana|i[\s-]?popstar\s*:?\s*vol\.?\s*\d+|episode\.?\s*\d+|battle\s+of\s+bands|pyaar\s+ka\s+jaadu|happy\s+vibes|thodi\s+dhoop\s+thoda\s+sukoon|winter\s+coffee\s+house|sukoon\s*(?:&|and)\s*chai|friendship\s+day\s+special|through\s+the\s+years|until\s+the\s+morning\s*\d*|chase\s+da\s+passion|pyaar\s+ki\s+kashti\s+mein|mehfil[\s-]+e[\s-]+sangeet|(?:heartbeat|winter|summer|autumn|spring|monsoon|rainy|midnight|heartbreak)\s+diaries|yaadon\s+ka\s+safar|endless\s+love\s+tracks?|konjam\s+paatu\s+konjam\s+kadhal|gujju\s+dance|fiesta\s+de\s+la\s+nieve|ram\s+aagman\s+special|bhajan\s+sangrah|bhajan\s+amrit|mangalwar\s+special|janmotsav\s+bhajans?|krishna\s+bhajan\s+by\s+legends|(?:ganga|shree\s+ram|shri\s+ram|shree\s+krishna|shri\s+krishna|mahalaxmi|hanuman\s+ji\s+ke)\s+bhajans?(?:\s*[-–]\s*vol\.?\s*\d+)?|zen\s+party\s+music(?:\s+hit)?|deezer\s+sessions|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+20\d\d|voice\s+of\s+(?:[a-z.'-]+\s*){1,4}(?:,?\s*vol\.?\s*\d+)?|soulful\s+voice(?:\s*-\s*[a-z\s.'-]+)?|shape\s+of\s+pop|artist\s+spotlight(?:\s*-\s*[a-z]+)?|couple\s+dance(?:\s+bollywood)?|hidden\s+gems(?:\s+bollywood)?|\d{1,2}\s*(?:am|pm)\s+mix|at\s+\d{1,2}\s*(?:am|pm)|soft\s+romance(?:\s+bollywood)?|(?:vibes|jhoom|moments|evenings|nights)\s+with\b|yaaron\s+ki\s+yaariyan|mijaaz[\s-]+e[\s-]+|horoscope\s+tunes(?::\s*[a-z]+)?|karwa\s+chauth\s+20\d\d|(?:arijit|shreya|atif|sonu|kk|pritam|udit|kishore|rafi|lata)'?s\s+aura|the\s+hits(?:\s*[-–—]{1,2}\s*chapter|\b)|remixes|the\s+highlights|(?:the\s+)?essential\b|anthology|complete\s+collection|collection\s+of\b|playlist|jukebox|non[\s-]*stop|mixtape|various\s+artists?|medley|world\s+music\s+day|kids?\s+club|ritorno\s+al\s+futuro|20\d\d\s+[èe]\s+il\s+nuovo\s+20\d\d|in\s+the\s+words\s+of\b|my\s+serenity\s+song|a\s+musical\s+tribute\b|now\s+that'?s\s+what\s+i\s+call|ministry\s+of\s+sound|apple\s+music\s+live:?|carvaan|legends\s+of\b|melodies\s+of\b|moments\s+with\b|(?:many[-_ ]?)?moods\s+of\b|birthday\s+special\b|king\s+of\s+romance\b|revival\s+vol\.?\s*\d+|romantic\s+khan'?s?|valentine'?s?\s+special|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|sufi\s+version|unplugged\s+version|traditional\s+bhajans?|bhajans?\s*(?:&|and)\s*aartis?|hindi\s+film\s+songs?|hindi\s+hit\s+love|nightout\s+sounds?|monsoon\s+mood|cozy\s+fall\s+feels|rupture\s+amoureuse|hashtag\s+trending|hits\s+en\s+ingl[eé]s|driving\s+on\s+a\s+sunny|vibes\s+for\s+late\s+night(?:\s+drives)?|pov:\s*it'?s\s+20\d\d\s+again|with\s+love\s*-\s*[a-z]+|love\s+on\s+repeat|love\s+mode\s+on|heartbeats\s+bollywood|dil\s+se\s+dance|(?:ram\s+navami|shri\s+krishna\s+janmashtami|janmashtami|mahashivratri|shivratri|navratri|hanuman\s+jayanti|ganesh\s+chaturthi)\s+special\s+bhajans?|peaceful\s+mantras?|calm\s+devotional\s+chants?|rewind\s*\d{2,4}|back\s+to\s+the\s+\d{2}s|\d{2}s\s+(?:gold|hits?|bollywood|love\s+songs?|romantic|evergreen|sadabahar|specials?|classics?)|hits\s+(?:of|from)\b|hits[\s,]+vol\.?\s*\d+|anthems[\s,(]+vol\.?\s*\d+|sings\s+for\b.*hits?)\b/i;

const SERVER_THEME_COMPILATION_RE =
  /\b(?:romantic|sad|love|party|monsoon|midnight|morning|evening|night|rain|drive|road\s*trip|workout|gym|fitness|wedding|sangeet|diwali|navratri|holi|valentine'?s?|patriotic|bhakti|bhajan|classic|retro|bollywood|punjabi|haryanvi|hindi|bengali|telugu|tamil|english|pop|lofi|lo-fi|chill|sadabahar|indie|desi|motivational|soft\s+bollywood|soft|fall|sunny|late\s+night|peaceful|calm|devotional|winter|summer|autumn|spring)\s+(?:classics?|hits?|mix|songs?|vibes?|special|spical|drive|drives|diaries|collection|fav(?:ou)?rites?|playlist|anthems?|gold|mood|feels|life|on\s+repeat|mode\s+on|bhajans?|mantras?|chants?|tributes?|love\s+hits?|tracks?|covers?(?:\s+at\s+work)?)\b/i;

const SERVER_LIVE_CONCERT_ALBUM_RE =
  /\b(?:apple\s+music\s+live:?|live\s+from\s+(?!the\s+moon\b)[a-z]|live\s+at\s+(?!my\s+own\b)[a-z]|disc\s+\d+\s+live|tour\s+collection|tiny\s+desk|stone\s+and\s+echo|queen\s+rock\s+montreal|t[\s-]*series\s+acoustics|unplugged|soft\s+bollywood\s+covers?|live\s+in\s+(?:concert|paris|london|tokyo|texas|las\s+vegas)|rock\s+am\s+ring|deezer\s+sessions)\b/i;

function extractTitleMovieOrSoundtrackHintServer(rawTitle?: string): string {
  const raw = decodeHtmlEntities(String(rawTitle || '')).trim();
  if (!raw) return '';
  const fromMatch = raw.match(/[\(\[]\s*from\s+["'‘“]+([^"'\”\)\]]{3,})["'’”]*\s*[\)\]]/i);
  if (fromMatch && fromMatch[1]) {
    return fromMatch[1].trim();
  }
  const parenMatches = raw.matchAll(/[\(\[]([^)\]]{4,})[\)\]]/g);
  for (const m of parenMatches) {
    const inside = String(m[1] || '').trim();
    if (
      inside &&
      !/^(?:feat|ft|featuring|with|from|official|audio|video|lyric|lyrics|full|4k|8k|hd|remaster|acoustic|live|unplugged|remix|mix|deluxe|version|edit|single|radio|clean|explicit|mono|stereo|instrumental|karaoke|slowed|sped\s*up|reverb|lofi|lo-fi|bonus|extended|anniversary|edition|reloaded|reprise|music|bgm)\b/i.test(
        inside
      ) &&
      !/\b(?:version|mix|remix|edit|remaster|instrumental|karaoke)\b$/i.test(inside)
    ) {
      return inside;
    }
  }
  return '';
}

function isCompilationArtworkUrlServer(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  return SERVER_COMPILATION_URL_SLUG_RE.test(rawUrl);
}

function isLiveConcertAlbumServer(albumTitle?: string, query?: string): boolean {
  const alb = String(albumTitle || '').trim();
  if (!alb) return false;
  const q = String(query || '').toLowerCase();
  if (/\b(?:live|concert|unplugged|acoustic|tour)\b/i.test(q)) return false;
  return SERVER_LIVE_CONCERT_ALBUM_RE.test(alb);
}

function isPlaylistOrCompilationAlbumServer(
  albumTitle?: string,
  artistName?: string,
  _trackTitle?: string,
  query?: string
): boolean {
  const alb = decodeHtmlEntities(albumTitle || '').trim();
  const art = decodeHtmlEntities(artistName || '').trim();
  const q = String(query || '').trim().toLowerCase();

  if (art && /^(?:various artists?|va)$/i.test(art)) {
    return true;
  }
  if (!alb) return false;

  if (/^(?:hit\s*[-:]?\s*\d+|hit\s*:\s*the\s+\w+\s+case|single|ep)$/i.test(alb)) {
    return false;
  }
  if (/^(?:top|top\s+charts|old\s*gold|old\s*is\s*gold|chartbusters?|super\s*hits?|jukebox|playlist|greatest\s+hits|the\s+unwind\s+mix|the\s+highlights|soft\s+life|reformed)$/i.test(alb)) {
    return true;
  }
  if (/\(\s*remix\s*\)\s*$/i.test(alb) && _trackTitle && !/\bremix\b/i.test(_trackTitle) && !/\bremix\b/i.test(q)) {
    return true;
  }
  if (/\b(?:202[4-9]\s+remastered|remastered\s+202[4-9])\b/i.test(alb) && !/\bremaster/i.test(q)) {
    return true;
  }
  if ((alb.match(/\|/g) || []).length >= 2) {
    return true;
  }
  const albLower = alb.toLowerCase();
  if (albLower === 'lovestruck' && _trackTitle && !/lovestruck/i.test(_trackTitle)) {
    return true;
  }
  if (
    _trackTitle &&
    !/\b(?:soundtrack|motion\s+picture|ost)\b/i.test(alb)
  ) {
    const titleDecoded = decodeHtmlEntities(String(_trackTitle));
    const fromMatch = titleDecoded.match(/[\(\[]\s*from\s+["'‘“]+([^"'\”\)\]]{3,})["'’”]*\s*[\)\]]/i);
    if (fromMatch?.[1]) {
      const movieNorm = fromMatch[1].toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
      const albNorm = albLower.replace(/[^a-z0-9\s]/g, ' ').trim();
      const movieWords = movieNorm.split(/\s+/).filter(w => w.length >= 3);
      if (movieWords.length > 0 && !movieWords.some(w => albNorm.includes(w))) {
        return true;
      }
    }
  }
  if (
    EXTRA_COMPILATION_ALBUM_RE.test(alb) ||
    isArtistColonOrAnthologyAlbum(alb, art, _trackTitle) ||
    isGenericMoodSoundtrackAlbum(alb)
  ) {
    return true;
  }
  if (q && q.length >= 4 && albLower === q && !/\|/.test(alb)) {
    return false;
  }
  if (
    SERVER_COMPILATION_ALBUM_RE.test(alb) ||
    SERVER_THEME_COMPILATION_RE.test(alb) ||
    /\bhits(?:\s*(?:\(|\[|,|-|:|\bvol|\b20\d\d|\b19\d\d|\bhindi|\bpunjabi|\bharyanvi|\benglish|\btamil|\btelugu|\bbengali|\bedition))?\s*$/i.test(alb)
  ) {
    return true;
  }
  if (
    /\b(?:midnight\s+romance\s+bollywood|mumbai\s+monsoon\s+drive|sad\s+songs\s+for\s+empty|acoustic\s+covers?|soft\s+bollywood\s+covers?|covers?\s+at\s+work|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|romantic\s+khan'?s?|melodies\s+of\b|moments\s+with\b|valentine'?s?\s+special|janmotsav\s+special|shaniwar\s+special|special\s+bhajans?|good\s+vibes\s+girly\s+songs|suhane\s+pal|shankar\s+jai\s*kishan\s*[-–—]\s*music\s+world|an\s+era\s+in\s+an\s+evening|lp\s+classics|original\s+lp\s+recordings|legend\s+forever|apple\s+music\s+live:?|revolutionary\s+singer|grand\s+theft\s+auto\s*(?:vi|6)|gtavi|young\s+manhood|donatable\s+organs|sad\s+hours|dua\s+lipa\s*-\s*live\s+from)\b/i.test(
      alb
    )
  ) {
    return true;
  }
  return false;
}

function getArtworkProviderHostServer(rawUrl?: string, primarySource?: string): string {
  const u = String(rawUrl || '').toLowerCase();
  if (u.includes('saavncdn.com')) return 'saavn';
  if (u.includes('dzcdn.net')) return 'deezer';
  if (u.includes('mzstatic.com')) return 'itunes';
  if (u.includes('ytimg.com')) return 'youtube';
  return String(primarySource || '').toLowerCase();
}

function normalizeBaseAlbumForArtServer(album?: string): string {
  const raw = decodeHtmlEntities(String(album || '')).trim();
  if (!raw) return '';
  return normalizeForComparison(
    raw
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

function isUnrequestedInstrumentalSaavnItem(item: any, query = ''): boolean {
  if (!item) return false;
  if (/\b(?:instrumental|karaoke|bgm|piano|flute|violin|guitar|orchestral|cello|sax)\b/i.test(query)) {
    return false;
  }
  const lang = String(item.language || item.more_info?.language || '').trim().toLowerCase();
  if (lang === 'instrumental') return true;
  const img = String(item.image || '');
  return /[-_]instrumental[-_]\d{4}/i.test(img);
}

function scoreTrackArtworkSourceServer(track: any, query = ''): number {
  if (!track) return -999;
  const rawArt = String(track.highResArtworkUrl || track.artworkUrl || '').trim();
  const normArt = normalizeServerArtworkUrl(rawArt);
  if (!normArt) return -999;
  const isCompAlb = isPlaylistOrCompilationAlbumServer(track.album, track.artist, track.title, query);
  const isCompUrl = isCompilationArtworkUrlServer(rawArt);
  const isLiveAlb = isLiveConcertAlbumServer(track.album, query);

  if (isCompAlb || isCompUrl) return -500;
  if (isLiveAlb) return -150;

  const isYtThumb = /^https?:\/\/i\.ytimg\.com\//i.test(normArt);
  let score = 100;
  if (isYtThumb) score -= 180;

  const alb = decodeHtmlEntities(String(track.album || '')).trim();
  if (alb) {
    score += 45;
    if (/\b(?:202[3-9]\s+remaster(?:ed)?|remaster(?:ed)?\s+202[3-9])\b/i.test(alb) && !/\bremaster/i.test(query)) {
      score -= 380;
    }
    const trackIsCanonArtist = matchesCanonicalOriginalArtist(track.title || '', track.artist || '', alb);
    if (hasUnrequestedFeatVariant(alb, query) && !trackIsCanonArtist) {
      score -= 110;
    }
    if (/\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(alb) && !/\bdeluxe\b/i.test(query)) {
      score -= 20;
    }
    if (matchesCanonicalAlbumAnchor(track.title || '', track.artist || '', alb)) {
      score += 300;
    }
    const movieHint = extractTitleMovieOrSoundtrackHintServer(track.title);
    if (movieHint && normalizeForComparison(alb).includes(normalizeForComparison(movieHint))) {
      score += 120;
    }
    if (
      !isGenericMoodSoundtrackAlbum(alb) &&
      !isSelfTitledOrEmptyAlbum(alb, extractCoreSongTitle(track.title || ''))
    ) {
      score += 20;
    }
  }
  const effRank = normalizeEffectiveDeezerRank(track.rank);
  const host = getArtworkProviderHostServer(normArt, track.primarySource);
  if (host === 'saavn' && !isYtThumb) {
    score += 10;
  }
  if (effRank >= 500_000) score += 30;
  else if (effRank >= 250_000) score += 15;
  const yr = track.releaseDate ? parseInt(String(track.releaseDate).slice(0, 4), 10) : 0;
  if (yr > 1940 && yr <= 2022) score += 20;
  return score;
}

function shouldReplaceTrackArtworkServer(existing: any, incoming: any, query = ''): boolean {
  if (!incoming) return false;
  const incomingRaw = String(incoming.highResArtworkUrl || incoming.artworkUrl || '').trim();
  const incomingArt = normalizeServerArtworkUrl(incomingRaw);
  if (!incomingArt) return false;

  const incomingIsComp =
    isPlaylistOrCompilationAlbumServer(incoming.album, incoming.artist, incoming.title, query) ||
    isCompilationArtworkUrlServer(incomingRaw);
  const incomingIsLive = isLiveConcertAlbumServer(incoming.album, query);
  const incomingIsCanonArtist = matchesCanonicalOriginalArtist(incoming.title || '', incoming.artist || '', incoming.album || '');
  const existingIsCanonArtist = matchesCanonicalOriginalArtist(existing?.title || '', existing?.artist || '', existing?.album || '');
  const incomingAlbUnreqFeat = hasUnrequestedFeatVariant(incoming.album || '', query) && !incomingIsCanonArtist;
  if (incomingIsComp || incomingIsLive) return false;

  const existingRaw = String(existing?.highResArtworkUrl || existing?.artworkUrl || '').trim();
  const existingArt = normalizeServerArtworkUrl(existingRaw);
  const existingIsComp =
    isPlaylistOrCompilationAlbumServer(existing?.album, existing?.artist, existing?.title, query) ||
    isCompilationArtworkUrlServer(existingRaw);
  const existingIsLive = isLiveConcertAlbumServer(existing?.album, query);
  const existingAlbUnreqFeat = hasUnrequestedFeatVariant(existing?.album || '', query) && !existingIsCanonArtist;

  if (incomingAlbUnreqFeat && !existingAlbUnreqFeat) return false;
  if (!existingArt || existingIsComp) return true;

  const existingIsYt = /^https?:\/\/i\.ytimg\.com\//i.test(existingArt);
  const incomingIsYt = /^https?:\/\/i\.ytimg\.com\//i.test(incomingArt);
  if (incomingIsYt && !existingIsYt) return false;

  const existingScore = scoreTrackArtworkSourceServer(existing, query);
  const incomingScore = scoreTrackArtworkSourceServer(incoming, query);
  if (existingIsYt || existingIsLive) {
    return incomingScore > existingScore;
  }

  const yrEx = existing.releaseDate ? parseInt(String(existing.releaseDate).slice(0, 4), 10) : 0;
  const yrNew = incoming.releaseDate ? parseInt(String(incoming.releaseDate).slice(0, 4), 10) : 0;
  const exBase = normalizeBaseAlbumForArtServer(existing.album);
  const inBase = normalizeBaseAlbumForArtServer(incoming.album);
  const sameBaseAlbum = Boolean(
    exBase && inBase && (exBase === inBase || exBase.includes(inBase) || inBase.includes(exBase))
  );
  const exFromMovie = normalizeForComparison(extractTitleMovieOrSoundtrackHintServer(existing.album || ''));
  const inFromMovie = normalizeForComparison(extractTitleMovieOrSoundtrackHintServer(incoming.album || ''));
  const exIsSingleFromInMovie = Boolean(
    exFromMovie && inBase && !inFromMovie && (exFromMovie === inBase || inBase.includes(exFromMovie))
  );
  const inIsSingleFromExMovie = Boolean(
    inFromMovie && exBase && !exFromMovie && (inFromMovie === exBase || exBase.includes(inFromMovie))
  );
  const exHost = getArtworkProviderHostServer(existingArt, existing.primarySource);
  const inHost = getArtworkProviderHostServer(incomingArt, incoming.primarySource);
  const qWantsDeluxe = /\bdeluxe\b/i.test(query);
  const exDeluxe = !qWantsDeluxe && /\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(existing.album || '');
  const inDeluxe = !qWantsDeluxe && /\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(incoming.album || '');

  // Check sameBaseAlbum (and same movie single-wrapper vs full OST) before canonical anchor comparison
  // so a provider dropping a co-singer credit or Saavn returning the single before the OST never flips banners.
  if (sameBaseAlbum || exIsSingleFromInMovie || inIsSingleFromExMovie) {
    if (inHost === 'saavn' && exHost !== 'saavn') return true;
    if (exHost === 'saavn' && inHost !== 'saavn') return false;
    if (inHost === 'deezer' && exHost === 'itunes') return true;
    if (exHost === 'deezer' && inHost === 'itunes') return false;
    if (exIsSingleFromInMovie) return true;
    if (inIsSingleFromExMovie) return false;
    if (exDeluxe && !inDeluxe) return true;
    if (inDeluxe && !exDeluxe) return false;
    return incomingScore >= existingScore + 60;
  }

  const existingIsCanon = matchesCanonicalAlbumAnchor(existing.title || '', existing.artist || '', existing.album || '');
  const incomingIsCanon = matchesCanonicalAlbumAnchor(incoming.title || '', incoming.artist || '', incoming.album || '');
  if (existingIsCanon && !incomingIsCanon) return false;
  if (incomingIsCanon && !existingIsCanon) return true;

  const albumsShareWord = Boolean(
    exBase && inBase && exBase.split(' ').some((w) => w.length >= 3 && hasWholeWordToken(inBase, w))
  );
  const exCoreTitle = extractCoreSongTitle(existing.title || '');
  const existingProtectedOrigAlbum =
    (existing.playCount || 0) >= 1_000_000 &&
    Boolean(existing.album) &&
    !isSelfTitledOrEmptyAlbum(existing.album, exCoreTitle) &&
    Boolean(incoming.album) &&
    !albumsShareWord &&
    yrEx > 1940 &&
    yrNew > yrEx;
  if (existingProtectedOrigAlbum) return false;

  const exRemaster = Boolean(
    existing.album &&
      /\b(?:202[3-9]\s+remaster(?:ed)?|remaster(?:ed)?\s+202[3-9])\b/i.test(existing.album) &&
      !/\bremaster/i.test(query)
  );
  if (exRemaster || existingAlbUnreqFeat) {
    return incomingScore > existingScore;
  }

  if (inHost === 'saavn' && exHost !== 'saavn' && incomingScore >= existingScore) {
    return true;
  }
  return incomingScore >= existingScore + 120;
}

function applyCrossTrackArtworkCollisionGuard(tracks: any[], query = ''): void {
  if (!Array.isArray(tracks) || tracks.length <= 1) return;
  const seenArtOwner = new Map<string, { coreTitle: string; albumNorm: string; artist: string }>();
  for (const tr of tracks) {
    if (!tr || typeof tr !== 'object') continue;
    const rawArt = String(tr.highResArtworkUrl || tr.artworkUrl || '').trim();
    if (!rawArt) continue;
    const dzArtMatch = rawArt.match(/\/images\/cover\/([a-z0-9]+)\//i);
    const artKey = dzArtMatch?.[1]
      ? `dzcover:${dzArtMatch[1].toLowerCase()}`
      : rawArt.split('?')[0].replace(/-\d+x\d+\./, '.').replace(/\/\d+x\d+bb/, '/artwork').toLowerCase();
    const coreT = extractCoreSongTitle(tr.title || '');
    const albNorm =
      tr.album && !isPlaylistOrCompilationAlbumServer(tr.album, tr.artist, tr.title, query)
        ? normalizeBaseAlbumForArtServer(tr.album)
        : '';
    const owner = seenArtOwner.get(artKey);
    if (owner) {
      const sameAlbum = Boolean(
        albNorm &&
          owner.albumNorm &&
          (albNorm === owner.albumNorm || albNorm.includes(owner.albumNorm) || owner.albumNorm.includes(albNorm))
      );
      const sameTitle = Boolean(coreT && owner.coreTitle && areTitleEquivalent(coreT, owner.coreTitle));
      const sameArtist = tracksShareDistinctiveArtist(tr.artist || '', owner.artist || '');
      const albumsDiffer = Boolean(albNorm && owner.albumNorm && !sameAlbum);
      if (albumsDiffer || (!sameAlbum && !sameTitle && !sameArtist)) {
        if (tr.youtubeVideoId && isValidYouTubeVideoId(tr.youtubeVideoId)) {
          const ytThumb = `https://i.ytimg.com/vi/${tr.youtubeVideoId}/hqdefault.jpg`;
          tr.artworkUrl = ytThumb;
          tr.highResArtworkUrl = ytThumb;
        } else {
          tr.artworkUrl = '';
          tr.highResArtworkUrl = '';
        }
        continue;
      }
    } else {
      seenArtOwner.set(artKey, { coreTitle: coreT, albumNorm: albNorm, artist: tr.artist || '' });
    }
  }
}

function stripRemainingCompilationBanners(tracks: any[], query = ''): void {
  for (const t of tracks) {
    if (!t || typeof t !== 'object') continue;
    if (!t.youtubeVideoId) {
      const regVid = findRegistryVideoId(t.title || '', t.artist || '');
      if (regVid) t.youtubeVideoId = regVid;
    }
    const rawArt = String(t.highResArtworkUrl || t.artworkUrl || '').trim();
    const isCompAlb = isPlaylistOrCompilationAlbumServer(t.album, t.artist, t.title, query);
    const isCompUrl = isCompilationArtworkUrlServer(rawArt);
    const isLiveAlb = isLiveConcertAlbumServer(t.album, query);

    if (isCompAlb || isCompUrl || isLiveAlb) {
      if (isCompAlb || isLiveAlb) {
        t.album = undefined;
      }
      if (t.youtubeVideoId) {
        const cleanYtThumb = `https://i.ytimg.com/vi/${t.youtubeVideoId}/hqdefault.jpg`;
        t.artworkUrl = cleanYtThumb;
        t.highResArtworkUrl = cleanYtThumb;
      } else {
        t.artworkUrl = '';
        t.highResArtworkUrl = '';
      }
    } else {
      const cleanArt = normalizeServerArtworkUrl(rawArt);
      t.artworkUrl = cleanArt;
      t.highResArtworkUrl = cleanArt;
    }
  }
}

const authenticArtworkCache = new Map<string, { album: string; artwork: string; ts: number }>();

async function resolveAuthenticArtworkForTracks(tracks: any[], maxLookups = 24, query = ''): Promise<void> {
  if (!Array.isArray(tracks) || tracks.length === 0) return;

  const targetsByKey = new Map<string, any[]>();
  for (const t of tracks) {
    if (!t || !t.title) continue;
    const rawArt = String(t.highResArtworkUrl || t.artworkUrl || '').trim();
    const needsResolution =
      isPlaylistOrCompilationAlbumServer(t.album, t.artist, t.title, query) ||
      isCompilationArtworkUrlServer(rawArt) ||
      isLiveConcertAlbumServer(t.album, query) ||
      !normalizeServerArtworkUrl(rawArt);
    if (!needsResolution) continue;

    const coreTitle = extractCoreSongTitle(t.title);
    const primaryArt = normalizeForComparison(cleanArtistForMatch(t.artist || ''));
    const mHintKey = normalizeForComparison(extractTitleMovieOrSoundtrackHintServer(t.title));
    const nonCompAlbKey =
      t.album && !isPlaylistOrCompilationAlbumServer(t.album, t.artist, t.title, query)
        ? normalizeForComparison(t.album)
        : '';
    const varTagKey = extractTrackVariantTag(t.title || '');
    const yrKey = t.releaseDate ? String(t.releaseDate).slice(0, 4) : '';
    const key = `${coreTitle}::${primaryArt}::${mHintKey || nonCompAlbKey}::${varTagKey}::${yrKey}`;
    if (!coreTitle) continue;

    const cached = authenticArtworkCache.get(key);
    if (cached && Date.now() - cached.ts < 12 * 60 * 60 * 1000) {
      t.album = cached.album;
      t.artworkUrl = cached.artwork;
      t.highResArtworkUrl = cached.artwork;
      continue;
    }

    if (!targetsByKey.has(key)) {
      if (targetsByKey.size >= maxLookups) continue;
      targetsByKey.set(key, []);
    }
    targetsByKey.get(key)!.push(t);
  }

  const jobs = Array.from(targetsByKey.entries());
  if (jobs.length === 0) {
    stripRemainingCompilationBanners(tracks, query);
    return;
  }

  await mapWithConcurrency(jobs, 8, async ([cacheKey, group]) => {
    const rep = group[0];
    const rawTitle = String(rep.title || '');
    const movieHintRaw = extractTitleMovieOrSoundtrackHintServer(rawTitle);
    const movieHint =
      movieHintRaw && !isPlaylistOrCompilationAlbumServer(movieHintRaw, rep.artist, rawTitle, query)
        ? movieHintRaw
        : '';
    const strippedDisplayTitle = decodeHtmlEntities(rawTitle)
      .replace(/[\(\[]\s*from\s+["'‘“]+[^"'\”\)\]]+["'’”]*\s*[\)\]]/gi, '')
      .replace(/[\(\[]\s*(?:part|pt)\.?\s*\d+\s*[\)\]]/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const strippedTitleForLookup = cleanTitleForMatch(rawTitle) || strippedDisplayTitle;
    const primaryArtist = cleanArtistForMatch(rep.artist || '');
    const cleanLookupBase = `${strippedTitleForLookup} ${primaryArtist !== 'Unknown Artist' ? primaryArtist : ''}`.trim();
    const saavnSearchHint = movieHint
      ? `${strippedTitleForLookup} ${movieHint}`.trim()
      : cleanLookupBase;

    if (!saavnSearchHint) return;
    const targetCore = extractCoreSongTitle(rep.title);
    const repYear = rep.releaseDate ? parseInt(String(rep.releaseDate).slice(0, 4), 10) : 0;
    const targetArtTokens = normalizeForComparison(primaryArtist)
      .split(' ')
      .filter((w) => w.length >= 3 && !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(w));

    const [saavnCands, itunesCands, deezerCands] = await Promise.all([
      fetchSaavnResults(saavnSearchHint, 10, 2200).catch(() => []),
      fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(saavnSearchHint)}&entity=song&limit=10`,
        { signal: AbortSignal.timeout(2200) }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (Array.isArray(d?.results) ? d.results : []))
        .catch(() => []),
      fetch(
        `https://api.deezer.com/search/track?q=${encodeURIComponent(cleanLookupBase)}&limit=10`,
        { signal: AbortSignal.timeout(2200) }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (Array.isArray(d?.data) ? d.data : []))
        .catch(() => []),
    ]);

    const candidates: Array<{ album: string; artwork: string; score: number }> = [];
    const evalCandidate = (
      cTitle: string,
      cArtist: string,
      cAlbum: string,
      cImg: string,
      metaInfo?: { year?: string; dzRank?: number; plays?: number; source?: 'saavn' | 'deezer' | 'itunes' }
    ) => {
      if (!cTitle || !cAlbum || !cImg) return;
      const cleanAlbum = decodeHtmlEntities(cAlbum)
        .replace(/\s*-\s*(?:Single|EP)$/i, '')
        .trim();
      if (
        isJunkMusicText(cTitle, strippedDisplayTitle) ||
        isTributeOrImpostorArtist(cArtist, query) ||
        isUnrequestedJunkOrSlopTrack({ title: cTitle, artist: cArtist, album: cleanAlbum, query: strippedDisplayTitle }) ||
        isFakeCompilationOrBootleg(cTitle, cArtist, cleanAlbum, strippedDisplayTitle) ||
        isPlaylistOrCompilationAlbumServer(cleanAlbum, cArtist, cTitle, strippedDisplayTitle) ||
        isCompilationArtworkUrlServer(cImg) ||
        isLiveConcertAlbumServer(cleanAlbum, query)
      ) {
        return;
      }
      const normArtUrl = normalizeServerArtworkUrl(cImg);
      if (!normArtUrl) return;

      const cCore = extractCoreSongTitle(cTitle);
      if (!cCore) return;
      const titleCov = phraseTokenCoverage(targetCore, cCore);
      const revCov = phraseTokenCoverage(cCore, targetCore);
      if (cCore !== targetCore && !areTitleEquivalent(cCore, targetCore) && !(titleCov >= 0.9 && revCov >= 0.85)) return;
      if (extractTrackVariantTag(cTitle) !== extractTrackVariantTag(rep.title || '')) return;

      const cArtNorm = normalizeForComparison(cArtist);
      const targetArtNorm = normalizeForComparison(primaryArtist);
      const personRes = artistsShareVerifiedPerson(rep.artist || '', cArtist);
      if (personRes.isFirstNameSoundalikeMismatch) return;
      const matchedTargetTokenCount = targetArtTokens.filter((tok) =>
        hasWholeWordToken(cArtNorm, tok)
      ).length;
      const exactOrContainedArtist = Boolean(
        targetArtNorm &&
          cArtNorm &&
          (cArtNorm === targetArtNorm ||
            cArtNorm.includes(targetArtNorm) ||
            targetArtNorm.includes(cArtNorm))
      );
      const artistMatches =
        targetArtTokens.length === 0
          ? Boolean(targetArtNorm && cArtNorm === targetArtNorm)
          : personRes.matched ||
            exactOrContainedArtist ||
            phraseTokenCoverage(targetArtNorm, cArtNorm) >= 0.72 ||
            (targetArtTokens.length >= 2
              ? matchedTargetTokenCount >= 2
              : matchedTargetTokenCount === 1);
      const movieMatches =
        Boolean(movieHint) &&
        normalizeForComparison(cleanAlbum).includes(normalizeForComparison(movieHint));

      if (!artistMatches && !movieMatches) return;

      let candScore = cCore === targetCore ? 200 : 120;
      if (movieMatches) candScore += 280;
      if (artistMatches) candScore += 100;
      if (matchesCanonicalAlbumAnchor(cTitle, cArtist, cleanAlbum)) candScore += 300;
      if (normalizeForComparison(cleanAlbum) !== targetCore) candScore += 35;
      if (
        /\b(?:soundtrack|original\s+motion\s+picture|motion\s+picture|ost)\b/i.test(cleanAlbum) &&
        !isGenericMoodSoundtrackAlbum(cleanAlbum)
      ) {
        candScore += 10;
      }
      if (/\b(?:202[3-9]\s+remaster(?:ed)?|remaster(?:ed)?\s+202[3-9])\b/i.test(cleanAlbum)) {
        candScore -= 380;
      }
      if (/\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(cleanAlbum) && !/\bdeluxe\b/i.test(query)) {
        candScore -= 20;
      }
      if (metaInfo?.source === 'saavn' && !/^https?:\/\/i\.ytimg\.com\//i.test(normArtUrl)) {
        candScore += 15;
      }
      const dzRank = normalizeEffectiveDeezerRank(metaInfo?.dzRank);
      if (dzRank >= 500_000) candScore += 65;
      else if (dzRank >= 250_000) candScore += 40;
      const plays = Number(metaInfo?.plays || 0);
      if (plays >= 10_000_000) candScore += 65;
      else if (plays >= 1_000_000) candScore += 35;
      if (
        /\b(?:dil\s+vil\s+pyar\s+vyar|bollywood\s+revisited|unplugged|acoustics|unwind)\b/i.test(cleanAlbum) ||
        (/\brevisited\b/i.test(cleanAlbum) && dzRank < 400_000)
      ) {
        candScore -= 300;
      }
      const yrNum = metaInfo?.year ? parseInt(metaInfo.year.slice(0, 4), 10) : 0;
      if (repYear > 1940 && yrNum > 1940 && Math.abs(yrNum - repYear) >= 3 && !matchesCanonicalAlbumAnchor(cTitle, cArtist, cleanAlbum)) {
        candScore -= 280;
      }
      if (yrNum > 1940 && yrNum <= 1998) candScore += 75;
      else if (yrNum > 1998 && yrNum <= 2022) candScore += 30;
      else if (yrNum >= 2025 && metaInfo?.source === 'saavn' && plays < 1_000_000) candScore -= 50;
      candidates.push({ album: cleanAlbum || cAlbum, artwork: normArtUrl, score: candScore });
    };

    for (const item of saavnCands) {
      if (!item?.title) continue;
      if (isUnrequestedInstrumentalSaavnItem(item, strippedDisplayTitle || query)) continue;
      const meta = extractSaavnTrackMetadata(item);
      evalCandidate(meta.title, meta.artist, meta.album, item.image || '', {
        year: item.year ? String(item.year) : undefined,
        plays: item.play_count ? parseInt(item.play_count, 10) : 0,
        source: 'saavn',
      });
    }
    for (const dt of deezerCands) {
      if (!dt?.title) continue;
      evalCandidate(
        decodeHtmlEntities(dt.title),
        decodeHtmlEntities(dt.artist?.name || ''),
        decodeHtmlEntities(dt.album?.title || ''),
        dt.album?.cover_xl || dt.album?.cover_big || dt.album?.cover_medium || '',
        { dzRank: dt.rank, source: 'deezer' }
      );
    }
    for (const it of itunesCands) {
      if (!it?.trackName) continue;
      evalCandidate(
        decodeHtmlEntities(it.trackName),
        decodeHtmlEntities(it.artistName || ''),
        decodeHtmlEntities(it.collectionName || ''),
        it.artworkUrl100 || '',
        { year: it.releaseDate ? String(it.releaseDate) : undefined, source: 'itunes' }
      );
    }

    let resolvedWinner = false;
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const winner = candidates[0];
      if (winner && winner.score >= 280) {
        resolvedWinner = true;
        authenticArtworkCache.set(cacheKey, {
          album: winner.album,
          artwork: winner.artwork,
          ts: Date.now(),
        });
        for (const t of group) {
          t.album = winner.album;
          t.artworkUrl = winner.artwork;
          t.highResArtworkUrl = winner.artwork;
          t.title = decodeHtmlEntities(String(t.title || ''))
            .replace(/[\(\[]\s*from\s+["'‘“]+[^"'\”\)\]]*(?:acoustics|unwind|covers|melodies\s+of|moments\s+with|valentine)[^"'\”\)\]]*["'’”]*\s*[\)\]]/gi, '')
            .replace(/\s+/g, ' ')
            .trim();
        }
      }
    }

    if (!resolvedWinner && !rep.youtubeVideoId) {
      try {
        const lookupArtist = primaryArtist !== 'Unknown Artist' ? primaryArtist : rep.artist || '';
        const ytVid = await Promise.race([
          resolveYouTubeVideoId(strippedTitleForLookup || rawTitle, lookupArtist, {
            durationSeconds: rep.durationSeconds,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1400)),
        ]);
        if (ytVid && isValidYouTubeVideoId(ytVid)) {
          const cleanYtThumb = `https://i.ytimg.com/vi/${ytVid}/hqdefault.jpg`;
          authenticArtworkCache.set(cacheKey, {
            album: '',
            artwork: cleanYtThumb,
            ts: Date.now(),
          });
          for (const t of group) {
            t.youtubeVideoId = ytVid;
            t.hasOfficialVideo = true;
            if (!t.artworkUrl) t.artworkUrl = cleanYtThumb;
            if (!t.highResArtworkUrl) t.highResArtworkUrl = cleanYtThumb;
          }
        }
      } catch {}
    }
  });

  stripRemainingCompilationBanners(tracks, query);
}

function normalizeServerArtworkUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let u = rawUrl.trim().replace(/^http:\/\//i, 'https://');
  if (
    !u ||
    u === 'undefined' ||
    u === 'null' ||
    u.includes('default-track') ||
    u.includes('icon.svg') ||
    u.includes('now_playing_cover') ||
    u.includes('/assets/ui/') ||
    u.includes('images.unsplash.com') ||
    /-unknown-(?:19|20)\d{2}-/i.test(u) ||
    isBlankArtistPlaceholderUrlServer(u) ||
    isCompilationArtworkUrlServer(u)
  ) {
    return '';
  }
  u = u
    .replace(/\b(?:30x30bb|60x60bb|100x100bb|170x170bb)\b/gi, '600x600bb')
    .replace(/(?:_|\b)(?:50x50|150x150|250x250)(?=\.|_|$)/gi, (m) =>
      m.startsWith('_') ? '_500x500' : '500x500'
    )
    .replace(/150x150/g, '500x500')
    .replace(/50x50/g, '500x500')
    .replace(/250x250/g, '500x500');
  if (/^https?:\/\/i\.ytimg\.com\/vi\/[^/]+\/maxresdefault\.jpg/i.test(u)) {
    u = u.replace(/\/maxresdefault\.jpg/i, '/hqdefault.jpg');
  }
  return u;
}

function damerauLevenshtein(a: string, b: string): number {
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

function phoneticNormalizeToken(raw: string): string {
  let t = (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!t) return '';
  // Hinglish & common music transliteration folding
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
    .replace(/ee+|ea|ie|ei|iy/g, 'i')
    .replace(/eh|ae/g, 'e')
    .replace(/oo+|ou/g, 'u')
    .replace(/([aeiou][bcdfghjklmnpqrstvwxyz])e(s?)$/g, '$1$2')
    .replace(/(.)\1+/g, '$1');
  return t;
}

function phoneticNormalizePhrase(raw: string): string {
  return normalizeForComparison(raw)
    .split(/\s+/)
    .filter(Boolean)
    .map(phoneticNormalizeToken)
    .filter(Boolean)
    .join(' ');
}

function wordFuzzySimilarity(rawA: string, rawB: string): number {
  const a = normalizeForComparison(rawA).replace(/\s+/g, '');
  const b = normalizeForComparison(rawB).replace(/\s+/g, '');
  if (!a || !b) return 0;
  if (a === b) return 1;

  const pa = phoneticNormalizeToken(a);
  const pb = phoneticNormalizeToken(b);
  if (pa && pb && pa === pb) return 0.96;

  const distRaw = damerauLevenshtein(a, b);
  const simRaw = Math.max(0, 1 - distRaw / Math.max(a.length, b.length));

  let simPhonetic = 0;
  if (pa && pb) {
    const distPhon = damerauLevenshtein(pa, pb);
    simPhonetic = Math.max(0, 1 - distPhon / Math.max(pa.length, pb.length)) * 0.95;
  }

  let prefixBonus = 0;
  if (Math.min(a.length, b.length) >= 5 && Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.72 && (a.startsWith(b) || b.startsWith(a))) {
    prefixBonus = 0.85;
  }

  return Math.max(simRaw, simPhonetic, prefixBonus);
}

function phraseTokenCoverage(queryStr: string, candidateStr: string): number {
  return phraseCoverageStrict(queryStr, candidateStr);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isFakeCompilationOrBootleg(title?: string, artist?: string, album?: string, query?: string): boolean {
  const q = normalizeForComparison(query || '');
  const t = normalizeForComparison(title || '');
  const a = normalizeForComparison(artist || '');
  const alb = normalizeForComparison(album || '');
  const combined = `${t} ${a} ${alb}`.trim();
  if (!combined) return false;
  const allowEditsForQuery = isExplicitCrossoverOrEditQuery(query || '');

  if (isUnrequestedJunkOrSlopTrack({ title, artist, album, query })) {
    return true;
  }
  if (
    album &&
    (EXTRA_COMPILATION_ALBUM_RE.test(album) || isArtistColonOrAnthologyAlbum(album, artist, title)) &&
    (!q || !q.includes(alb))
  ) {
    return true;
  }

  // Reject bogus SEO compilation / fake AI album titles ("Grand Theft Auto VI", "Sad Hours", "Game Day Rap", "Rediscovered Gems")
  const compilationAlbumRe =
    /\b(?:(?:hindi|english|punjabi|haryanvi|bollywood|indian|lofi|chill|sad|romantic|party|workout|top|best\s+of|viral|trending|tiktok|reels|mundial|sommer|alte\s+lieder|heartbeat\s+diaries|i\s+miss\s+her)[\s-]*(?:hits?|songs?|mix|collection|diaries|zeiten|hours)?[\s-]*20(?:1\d|2\d)|grand\s+theft\s+auto\s*(?:vi|6)|gtavi|young\s+manhood|donatable\s+organs|sad\s+hours|game\s+day\s+rap|pura\s+poes[ií]a|rediscovered\s+gems|talented\s+[a-z]+|star\s+studded|dinner\s+with\s+the\s+parents|javeda\s+sufiaana|i[\s-]?popstar\s*:?\s*vol|friendship\s+day\s+special|through\s+the\s+years|until\s+the\s+morning\s*\d*|chase\s+da\s+passion|pyaar\s+ki\s+kashti\s+mein|best\s+song\s*:)\b/i;
  if ((compilationAlbumRe.test(alb) || /\b(?:grand\s+theft\s+auto\s*(?:vi|6)|gtavi)\b/i.test(combined)) && !compilationAlbumRe.test(q)) {
    return true;
  }

  // Reject full-movie audio dramas / dialogue albums when searching for songs
  if (/\b(?:audio\s*film|full\s*movie\s*audio|audio\s*story)\b/i.test(combined) && !/\b(?:audio\s*film|story)\b/i.test(q)) {
    return true;
  }

  // Reject hyphenated spammy bootleg album slugs (e.g. "i-miss-her-english-2026", "Alte-Lieder-Alte-Zeiten-English-2026")
  if (album && /(?:^|\s)[a-z]+-[a-z]+-[a-z]+-(?:20\d\d|english|hindi|punjabi)\b/i.test(album) && !q.includes(alb)) {
    return true;
  }

  // Reject seasonal Christmas/holiday songs from general pop/global discovery unless user asked for Christmas
  if (
    /^(?:pop|global|global\s+pop|trending|recommended|top\s*charts)$/i.test(q) &&
    /\b(?:christmas|xmas|christmastime|feliz\s+navidad|carol\s+of\s+the\s+bells|rudolph|reindeer|frosty\s+the\s+snowman|santa\s+claus|jingle\s+bells|rockin\s+around|mistletoe|sleigh|silent\s+night|winter\s+wonderland)\b/i.test(combined)
  ) {
    return true;
  }

  // Reject copycat/tribute/vocals-only/synthwave/recreated/cover ensemble tracks unless explicitly requested
  const bootlegTerms: Array<[string, RegExp]> = [
    ['vocals only', /\bvocals?\s*only\b/i],
    ['acapella', /\ba\s*capp?ella\b|\bacapp?ella\b/i],
    ['reggae version', /\breggae\s+version\b|\breggaeton\s+version\b|\bunreale?a?sed\b|\bversion\s+by\b/i],
    ['inspired by', /\binspired\s+by(?!\s+(?:the\s+)?(?:motion\s+picture|film|movie|series|show|anime|game|original))\b/i],
    ['reimagined', /\breimagined\b/i],
    ['recreated', /\brecreated\b/i],
    ['synthwave', /\bsynthwave\b/i],
    ['chiptune', /\bchiptune\b/i],
    ['rock am ring', /\brock\s+am\s+ring\b/i],
    ['live from apple music', /\blive\s+from\s+apple\s+music\b|\bapple\s+music\s+live\b/i],
    ['t-series acoustics', /\bt[\s-]*series\s+acoustics\b/i],
    ['unwind mix', /\bunwind\s+mix\b/i],
    ['covers at work', /\bcovers?\s+at\s+work\b|\bsoft\s+bollywood\s+covers?\b/i],
    ['melodies of', /\bmelodies\s+of\b|\bmoments\s+with\b/i],
    ['revisited', /\b(?:bollywood|classic|retro|old|unplugged)\s+revisited\b|\brevisited\s+vol/i],
    ['unofficial', /\bunofficial\s+(?:music\s+)?(?:video|audio)\b/i],
    ['deep house', /\bdeep\s*house\s*(?:mix|remix|version)?\b/i],
    ['jhankar', /\b(?:super\s+)?jhankar(?:\s*beats)?\b/i],
    ['tiktok remix', /\btiktok\s*(?:remix|version|edit)\b/i],
    ['lankybox', /\blankybox\b/i],
    ['music terminal', /\bmusic\s*terminal\b/i],
    ['roblox song', /\broblox\s*song\b/i],
    ['dance mix', /\b(?:dance|dj|club|dhol|party|dancehall|house|trap|chill|dub(?:\s*up)?|dumber|mega)\s*mix\b/i],
    ['phonk', /\bphonk\b/i],
    ['lofi', /\blo[\s-]?fi\b/i],
    ['sped up', /\bsped\s*up\b|\bspeed\s*up\b/i],
    ['slowed', /\bslowed\b/i],
    ['nightcore', /\bnightcore\b|\bdaycore\b/i],
    ['8d audio', /\b(?:8d|9d|16d|24d)\s*audio\b/i],
    ['tribute', /\btribute\b|\boriginally\s+performed\s+by\b|\bmade\s+famous\s+by\b|\bin\s+the\s+style\s+of\b|\bsound[\s-]?alike\b/i],
    ['karaoke', /\bkaraoke\b|\bbacking\s+track\b/i],
    ['btunes', /\bbtunes\b/i],
    ['piano special', /\bpiano\s+(?:special|version|cover)\b/i],
    ['ambient version', /\bambient\s+version\b|\bpiano\s+house\b|\bchill\s+house\b|\bhypertechno\b|\bhardstyle\b/i],
    ['low fidelity', /\blow\s+fidelity\b|\bdnb\s+flip\b|\b(?:lofi|lo-fi|trap|house|drill|phonk|bass)\s+flip\b|\(\s*[^)]*\bflip\b[^)]*\)/i],
    ['chipmunks', /\bchipmunks?\b/i],
    ['zzang', /\b(?:zzang|ameritz|pianoflood|emeraldwave|glowave|melodyz\s+town|atlantic\s+notes|instrutalica|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|lumina\s+lux|deep\s+wave|dhruv\s+gandhi)\b/i],
  ];

  const qAllowServer = parseQueryEditAllowances(query || '');
  const allowStudioRemix = shouldAllowStudioRemixEdition(title || '', artist || '', album || '', query || '');
  const allowSlowedFamily = /\b(?:slowed|reverb|reverbed)\b/i.test(q);
  const allowSpeedFamily = /\b(?:sped\s*up|speed\s*up|nightcore|daycore)\b/i.test(q);
  const allowLofiFamily = /\b(?:lofi|lo\s+fi|low\s+fidelity)\b/i.test(q);
  for (const [kw, re] of bootlegTerms) {
    if (allowEditsForQuery && (kw === 'tiktok remix' || kw === 'dance mix' || kw === 'phonk' || kw === 'lofi')) continue;
    if (qAllowServer.allowPhonk && kw === 'phonk') continue;
    if (qAllowServer.allowRemix && (kw === 'tiktok remix' || kw === 'dance mix' || kw === 'deep house')) continue;
    if (allowSlowedFamily && kw === 'slowed') continue;
    if (allowSpeedFamily && (kw === 'sped up' || kw === 'nightcore')) continue;
    if (allowLofiFamily && (kw === 'lofi' || kw === 'low fidelity')) continue;
    if (!q.includes(kw) && re.test(combined)) {
      return true;
    }
  }

  // Reject unrequested mix/version variants inside parentheses (e.g. "(Dub up Mix)", "(Dancehall Mix)", "(Indian Version)", "(Film Version)")
  if (
    !allowEditsForQuery &&
    !qAllowServer.allowRemix &&
    !qAllowServer.allowAltVersion &&
    !allowStudioRemix &&
    !/\b(?:mix|remixe?s?|version|covers?)\b/i.test(q) &&
    /\(\s*[^)]*\b(?:mix|indian\s+version|hindi\s+version|punjabi\s+version|arabic\s+version|bengali\s+version|bhojpuri\s+version|tamil\s+version|telugu\s+version|film\s+version|on\s+vacation\s+version)\b[^)]*\)/i.test(
      title || ''
    ) &&
    !/\(\s*(?:album|original|single|radio)\s+(?:version|edit)\s*\)/i.test(title || '')
  ) {
    return true;
  }

  // Live concert festival bootlegs unless user searched "live" or "concert"
  if (!/\b(live|concerts?|unplugged|tours?)\b/i.test(q) && /\blive\b.*\b(20\d\d|19\d\d|tour|festival|coachella|glastonbury|wembley|madison|arena|stadium)\b/i.test(combined)) {
    return true;
  }

  return false;
}

function isJunkMusicText(text: string, query?: string, artistHint?: string): boolean {
  const q = normalizeCommonMusicTypos(query || '').toLowerCase().trim();
  const t = (text || '').toLowerCase().trim();
  if (!t) return false;

  const multiWordPatterns = [
    'audio teaser',
    'audio film',
    'full movie audio',
    'deep house mix',
    'super jhankar',
    'jhankar beats',
    'tiktok remix',
    'roblox song',
    'lankybox',
    'music terminal',
    'motion poster',
    'short version',
    'status video',
    'whatsapp status',
    'soundtrack snippet',
    'behind the scenes',
    'making of',
    'making video',
    'guitar loop',
    'sample loop',
    'music therapy',
    'dog music',
    'pet music',
    'sleep music',
    'meditation music',
    'backing track',
    'piano version',
    'piano arrangement',
    'guitar version',
    'flute version',
    'violin version',
    'orchestral version',
    'cover band',
    'tribute band',
    'acoustic cover',
    'acoustic version',
    't-series acoustics',
    'soft bollywood covers',
    'covers at work',
    'unwind mix',
    'melodies of',
    'moments with',
    'apple music live',
    'slowed down',
    'slowed reverb',
    'slowed + reverb',
    'lofi flip',
    'dnb flip',
    'low fidelity',
    '8d audio',
    '9d audio',
    '16d audio',
    '24d audio',
    'sped up',
    'speed up',
    'bass boosted',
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
    '8-bit',
    '8 bit',
    '16-bit',
    '16 bit',
    'arcade player',
    '8-bit arcade',
    'synthesizer tribute',
    'synthesizer version',
    'music box',
    'instrumental cover',
    'relaxing piano',
    'afro house',
    'super slowed',
    'country version',
    'rock version',
    'metal version',
    'folk fusion',
    'vocals only',
    'a capella',
    'a cappella',
    'reggae version',
    'unreleased',
    'unrealesed',
    'version by',
    'dj mix',
    'club mix',
    'dhol mix',
    'dance mix',
    'unofficial music video',
    'unofficial video',
    'unofficial audio',
    'northern lights quintet',
    'your anxiety buddy',
    'dark vibes',
    'sound tower',
    'melody fall',
    'grand theft auto vi',
    'הזמר במסכה',
    'the masked singer',
    'ted sheeran',
    'ed sheerand',
    '(music)',
    '(bgm)',
    'nickytine',
    'capcut template',
    'velocity edit',
    'alight motion',
    'edit audio',
    'trending reels',
    'reels song',
    'yt shorts',
    'youtube shorts',
    'full jukebox',
    'audio jukebox',
    'video jukebox',
    'nonstop jukebox',
    'non-stop jukebox',
    'car bass mix',
    'full bass mix',
    'dj tapori',
    'banjo mix',
    'dholki mix',
    'halgi mix',
    'pad mix',
    'suno ai',
    'udio ai',
    'ai generated',
    'mp3 song',
    'full hd song',
    'full hd video',
    '4k ultra hd',
    'dialogue mix',
    'shayari version',
    'tiktok classics',
    'classics version',
    'memes & viral',
    'filmorchester',
    'stripped back',
    're-recorded',
  ];

  const qAllowServer = parseQueryEditAllowances(q);
  const allowEditsForQuery = isExplicitCrossoverOrEditQuery(q) || qAllowServer.allowAnyVariant;
  const allowSlowedOrReverb = /\b(?:slowed|reverb|reverbed)\b/i.test(q);
  const allowSpeedOrNightcore = /\b(?:sped\s*up|speed\s*up|nightcore|daycore)\b/i.test(q);
  const allowLofiFamily = /\b(?:lofi|lo[\s-]?fi|low\s+fidelity)\b/i.test(q);
  for (const pattern of multiWordPatterns) {
    if (allowEditsForQuery && (pattern === 'lofi flip' || pattern === 'dj mix' || pattern === 'club mix' || pattern === 'dhol mix' || pattern === 'dance mix' || pattern === 'tiktok remix')) continue;
    if (allowSlowedOrReverb && (pattern === 'slowed down' || pattern === 'slowed reverb' || pattern === 'slowed + reverb' || pattern === 'super slowed')) continue;
    if (allowSpeedOrNightcore && (pattern === 'sped up' || pattern === 'speed up')) continue;
    if (allowLofiFamily && (pattern === 'lofi flip' || pattern === 'low fidelity')) continue;
    if (!q.includes(pattern) && t.includes(pattern)) {
      return true;
    }
  }

  // Word-boundary protected tokens (prevents false positives on substrings like "Editor", "Alive", "Recover", "Lover", "Radio Edit")
  const wordBoundaryTokens = [
    'teaser',
    'trailer',
    'promo',
    'shorts',
    'leak',
    'snippet',
    'vlog',
    'reaction',
    'unboxing',
    'lullaby',
    'relaxation',
    'karaoke',
    'instrumental',
    'tribute',
    'parody',
    'chipmunk',
    'chipmunks',
    'nightcore',
    'daycore',
    'slowed',
    'reverb',
    'reverbed',
    'lo-fi',
    'lofi',
    'workout',
    'fitness',
    'techno',
    'hypertechno',
    'hardstyle',
    'emulation',
    'asmr',
    'tabata',
    'bootleg',
    'ringtone',
    'interview',
    'remix',
    'rmix',
    'mashup',
    'cover',
    'acapella',
    'acappella',
    'synthwave',
    'chiptune',
    'reimagined',
    'recreated',
    'reprise',
    'quintet',
    'quartet',
    'orchestra',
    'gtavi',
    'jhankar',
    'phonk',
    'amv',
    'capcut',
    'earrape',
  ];

  const allowStudioRemixText = shouldAllowStudioRemixEdition(text, artistHint || '', '', q);
  for (const tok of wordBoundaryTokens) {
    if (qAllowServer.allowPhonk && tok === 'phonk') continue;
    if ((qAllowServer.allowRemix || allowStudioRemixText) && (tok === 'remix' || tok === 'rmix')) continue;
    if (qAllowServer.allowReprise && tok === 'reprise') continue;
    if (qAllowServer.allowMashup && tok === 'mashup') continue;
    if (qAllowServer.allowCover && tok === 'cover') continue;
    if (qAllowServer.allowInstrumental && tok === 'instrumental') continue;
    if (allowEditsForQuery && (tok === 'remix' || tok === 'rmix' || tok === 'mashup' || tok === 'bootleg' || tok === 'lofi' || tok === 'lo-fi' || tok === 'phonk')) {
      continue;
    }
    if (allowSlowedOrReverb && (tok === 'slowed' || tok === 'reverb' || tok === 'reverbed')) {
      continue;
    }
    if (allowSpeedOrNightcore && (tok === 'nightcore' || tok === 'daycore')) {
      continue;
    }
    if (allowLofiFamily && (tok === 'lofi' || tok === 'lo-fi')) {
      continue;
    }
    // Check both singular and plural forms in the query so searching "phonks" or "remixes" doesn't self-block!
    const qStemRe = new RegExp(`\\b${escapeRegExp(tok)}(?:e?s)?\\b`, 'i');
    const re = new RegExp(`\\b${escapeRegExp(tok)}\\b`, 'i');
    if (!qStemRe.test(q) && re.test(t)) {
      return true;
    }
  }

  // Reject "status" only as a standalone tag/phrase unless queried
  if (!/\bstatus\b/i.test(q) && /(?:\(|\[|\||\bwhatsapp\s+)status\b|\bstatus\s*(?:video|song)\b/i.test(t)) {
    return true;
  }

  // Reject known lullaby, tribute, karaoke, and novelty copycat artists unless explicitly searched
  const tributeOrLullabyArtist = /\b(twinkle twinkle|rockabye baby|sweet little band|lullaby baby|lullaby nation|kidzone|kidz bop|kids bop|the hit crew|hit crew|the karaoke channel|sing king|ameritz|midifine|party hit kings|tribute players|zoom karaoke|sunfly|prosound|chart trax|smooth jazz all stars|cc entertainment|studio sound group|the covers band|countdown singers|united studio orchestra|sleepy baby|baby lullaby|baby sleep|peaceful baby|relaxing piano|white noise|delta waves|binaural beats|asmr sleep|vitamin string quartet|pickin' on series|nu rock city|jenny clifford|ragged insomnia|northern lights quintet|your anxiety buddy|dark vibes|sad vibes|sound tower|melody fall|goldplay)\b|\.(?:live|band|official|piano|guitar|flute|violin|sax|covers?|beats?)\b/i;
  if (!tributeOrLullabyArtist.test(q) && (tributeOrLullabyArtist.test(t) || ARTIST_NOISE_DOT_SUFFIX_RE.test(t))) {
    return true;
  }
  const coverMatch = t.match(KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE);
  if (coverMatch) {
    const matchedNorm = normalizeForComparison(coverMatch[0]);
    if (matchedNorm === 'mirshad bin moideen' && (allowSlowedOrReverb || allowLofiFamily)) {
      // Allow official slowed/reverb producer credits when explicitly requested
    } else if (!q || !matchedNorm || (!normalizeForComparison(q).includes(matchedNorm) && !(matchedNorm === 'sanam band' && hasWholeWordToken(normalizeForComparison(q), 'sanam')))) {
      return true;
    }
  }

  return false;
}

function normalizeForComparison(t: any): string {
  if (!t) return '';
  if (typeof t === 'object') {
    t = t.name || t.title || '';
  }
  return String(t)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    // Preserve stylized inline symbols inside words ("FE!N" -> "fein", "Sma$her" -> "smasher", "G.O.A.T." -> "goat")
    .replace(/\b([a-z])\.([a-z])\.([a-z])(?:\.([a-z]))?\.?\b/g, '$1$2$3$4')
    .replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2')
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/([a-z0-9])@([a-z0-9])/g, '$1a$2')
    .replace(/[\(\)\[\]\{\}\-–—_\.:,"'’“”!\\\/|?#*~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCoreSongTitle(title: any): string {
  if (!title) return '';
  if (typeof title === 'object') {
    title = title.title || title.name || '';
  }
  let clean = stripFeaturedCredits(decodeHtmlEntities(String(title)));
  // Strip noise tags inside parentheses or brackets
  clean = clean.replace(/[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(s|al)?(\s*video)?|audio|video|4k|8k|hd|1080p|remaster(?:ed)?(?:\s*\d{4})?|visualizer|acoustic(\s*version)?|live|unplugged|mashup|remix|album\s*version|original\s*version|single\s*version|film\s*version|indian\s*version|hindi\s*version|coke\s*studio[^)\]]*)\s*[\)\]]/gi, '');
  // Strip movie attribution: (From "...")
  clean = clean.replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, '');
  // Strip 'by Artist' attribution (e.g. 'Song by Artist')
  clean = clean.replace(/\s+by\s+.*$/i, '');
  // Only strip dash if followed by noise words (DO NOT strip movie names or song titles after dashes!)
  clean = clean.replace(/\s*[-–—]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(al)?\s*video|4k|8k|hd|audio|video|phonk|remix|lofi|lo[\s-]?fi|slowed(?:\s*\+?\s*reverb)?).*$/gi, '');
  // Strip pipe
  clean = clean.split('|')[0].trim();
  // Strip noise words
  clean = clean.replace(/\b(full\s*(video|song)|official\s*(music\s*)?video|lyric(al)?\s*video|4k|8k|1080p|uhd)\b/gi, '');
  return normalizeForComparison(clean);
}

function areSameSongRecording(trackA: any, trackB: any): boolean {
  const varA = extractTrackVariantTag(String(trackA?.title || ''));
  const varB = extractTrackVariantTag(String(trackB?.title || ''));
  if (varA !== varB) return false;

  const tA = extractCoreSongTitle(trackA.title);
  const tB = extractCoreSongTitle(trackB.title);
  if (!tA || !tB) return false;

  const titleExact = tA === tB;
  let titleFuzzy = false;

  // Strict fuzzy matching: only if titles are close in length and share 75%+ of words
  if (!titleExact) {
    const minLen = Math.min(tA.length, tB.length);
    const maxLen = Math.max(tA.length, tB.length);
    if (minLen >= 4 && minLen / maxLen >= 0.75) {
      const tokensA = tA.split(' ').filter((w: string) => w.length > 2);
      const tokensB = tB.split(' ').filter((w: string) => w.length > 2);
      if (tokensA.length > 0 && tokensB.length > 0) {
        const overlap = tokensA.filter((tok: string) => tokensB.includes(tok)).length;
        if (overlap / Math.max(tokensA.length, tokensB.length) >= 0.75) {
          titleFuzzy = true;
        }
      }
    }
  }

  if (!titleExact && !titleFuzzy) return false;

  if (isTributeOrImpostorArtist(trackA.artist) !== isTributeOrImpostorArtist(trackB.artist)) {
    return false;
  }

  // Reject first-name soundalike covers (e.g. "Hafiz Atif Alam Qadri" or "Aatif Rehman" vs "Atif Aslam")
  const personCheck = artistsShareVerifiedPerson(trackA.artist || '', trackB.artist || '');
  if (personCheck.isFirstNameSoundalikeMismatch) {
    return false;
  }

  const artA = normalizeForComparison(trackA.artist);
  const artB = normalizeForComparison(trackB.artist);
  const aTokens = artA.split(' ').filter((w: string) => w.length > 2);
  const bTokens = artB.split(' ').filter((w: string) => w.length > 2);

  const normAlbForMerge = (tr: any): string => {
    if (!tr?.album || isPlaylistOrCompilationAlbumServer(tr.album, tr.artist, tr.title)) return '';
    return normalizeForComparison(
      String(tr.album)
        .replace(/\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack\s*from\s*the\s*motion\s*picture|motion\s*picture\s*soundtrack|soundtrack|ost|remastered|deluxe(?:\s+edition)?|single|ep)\b/gi, '')
        .replace(/\b(?:feat|ft)\b.*$/i, '')
    ).trim();
  };
  const albNormA = normAlbForMerge(trackA);
  const albNormB = normAlbForMerge(trackB);
  const albumsConflict =
    Boolean(albNormA && albNormB && albNormA.length >= 3 && albNormB.length >= 3) &&
    albNormA !== albNormB &&
    !albNormA.includes(albNormB) &&
    !albNormB.includes(albNormA);
  const sameNonCompAlbum =
    Boolean(albNormA && albNormB && albNormA.length >= 3 && albNormB.length >= 3) &&
    (albNormA === albNormB || albNormA.includes(albNormB) || albNormB.includes(albNormA));
  const normArtUrlA = String(trackA.highResArtworkUrl || trackA.artworkUrl || '')
    .split('?')[0]
    .replace(/-\d+x\d+\./, '.')
    .replace(/\/\d+x\d+bb/, '/artwork')
    .toLowerCase();
  const normArtUrlB = String(trackB.highResArtworkUrl || trackB.artworkUrl || '')
    .split('?')[0]
    .replace(/-\d+x\d+\./, '.')
    .replace(/\/\d+x\d+bb/, '/artwork')
    .toLowerCase();
  const sameArtwork = Boolean(normArtUrlA && normArtUrlB && normArtUrlA === normArtUrlB);
  const durA = Number(trackA.durationSeconds || 0);
  const durB = Number(trackB.durationSeconds || 0);
  const sameMasterDuration = durA > 0 && durB > 0 && Math.abs(durA - durB) <= 5;
  const closeMasterDuration = durA > 0 && durB > 0 && Math.abs(durA - durB) <= 12;

  // Shared real artist tokens (used below for subset/split checks); verified person matching enforces strict boundary guards
  const realATokens = aTokens.filter((tok: string) => !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(tok));
  const realBTokens = bTokens.filter((tok: string) => !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(tok));
  const hasSharedArtist = personCheck.matched;
  if (hasSharedArtist) {
    const yrA = parseInt(String(trackA.releaseDate || '').slice(0, 4), 10) || 0;
    const yrB = parseInt(String(trackB.releaseDate || '').slice(0, 4), 10) || 0;
    const firstArtA = normalizeForComparison(cleanArtistForMatch(trackA.artist || ''));
    const firstArtB = normalizeForComparison(cleanArtistForMatch(trackB.artist || ''));
    const samePrimaryArtist = Boolean(firstArtA && firstArtB && firstArtA === firstArtB);
    const artistSubsetMatch =
      realATokens.length > 0 &&
      realBTokens.length > 0 &&
      (realATokens.every((tok: string) => realBTokens.includes(tok)) ||
        realBTokens.every((tok: string) => realATokens.includes(tok)));
    const maxPlays = Math.max(Number(trackA.playCount || 0), Number(trackB.playCount || 0));
    const minPlays = Math.min(Number(trackA.playCount || 0), Number(trackB.playCount || 0));
    const nearIdenticalHitPlays =
      maxPlays >= 500_000 && minPlays > 0 && Math.abs(maxPlays - minPlays) / maxPlays <= 0.05;
    const isRepackageOfSameMaster =
      titleExact &&
      (samePrimaryArtist || (artistSubsetMatch && sameMasterDuration)) &&
      (sameMasterDuration || nearIdenticalHitPlays || !albNormA || !albNormB);

    if (!isRepackageOfSameMaster && yrA > 1940 && yrB > 1940 && Math.abs(yrA - yrB) >= 2 && albumsConflict) {
      return false;
    }
    if (
      !isRepackageOfSameMaster &&
      albumsConflict &&
      firstArtA &&
      firstArtB &&
      firstArtA !== firstArtB &&
      !(artB.includes(firstArtA) && artA.includes(firstArtB))
    ) {
      return false;
    }
    return true;
  }

  // Merge composer/lyricist vs singer credit splits of the exact same studio recording
  // (e.g. "Pehla Nasha" by Udit Narayan vs Jatin-Lalit, or "Apna Bana Le" by Sachin-Jigar vs Amitabh Bhattacharya)
  // NEVER merge unrelated artists sharing a self-titled single (e.g. "Heeriye" by Jasleen Royal vs Bazzotorous)
  const nonSelfTitledSharedAlbum =
    sameNonCompAlbum &&
    !isSelfTitledOrEmptyAlbum(albNormA, tA) &&
    !isSelfTitledOrEmptyAlbum(albNormB, tB);
  const sameValidArtwork =
    sameArtwork && Boolean(normalizeServerArtworkUrl(trackA.highResArtworkUrl || trackA.artworkUrl));
  const yrSplitA = parseInt(String(trackA.releaseDate || '').slice(0, 4), 10) || 0;
  const yrSplitB = parseInt(String(trackB.releaseDate || '').slice(0, 4), 10) || 0;
  const yearsConflictSplit = yrSplitA > 1940 && yrSplitB > 1940 && Math.abs(yrSplitA - yrSplitB) >= 2;
  if (
    titleExact &&
    !albumsConflict &&
    !yearsConflictSplit &&
    (nonSelfTitledSharedAlbum || sameValidArtwork) &&
    (closeMasterDuration || durA === 0 || durB === 0)
  ) {
    return true;
  }

  const isLabelRe = /^(?:t\s*series|super\s*cassettes(?:\s+industries)?|sony\s*music(?:\s*india)?|zee\s*music(?:\s*company)?|saregama|yrf|yash\s*raj|tips(?:\s*official)?|speed\s*records|revere\s*records|eros(?:\s*now)?|universal\s*music|warner\s*music|atlantic\s*records|columbia\s*records)$/i;
  const isLabelA = isLabelRe.test(artA) || /vevo$/i.test(artA);
  const isLabelB = isLabelRe.test(artB) || /vevo$/i.test(artB);
  const isGenericA = !artA || artA === 'unknown artist' || artA === 'official artist' || artA === 'popular artist';
  const isGenericB = !artB || artB === 'unknown artist' || artB === 'official artist' || artB === 'popular artist';

  // Only allow label/generic merge if title matches AND either album overlaps, raw title mentions the other artist, or duration matches closely
  if (isLabelA || isLabelB || isGenericA || isGenericB) {
    if (!titleExact) return false;
    const rawCombinedA = normalizeForComparison(`${trackA.rawTitle || trackA.title || ''} ${trackA.album || ''}`);
    const rawCombinedB = normalizeForComparison(`${trackB.rawTitle || trackB.title || ''} ${trackB.album || ''}`);
    const albA = normalizeForComparison(trackA.album || '');
    const albB = normalizeForComparison(trackB.album || '');
    if (albA && albB && albA.length >= 3 && (albA === albB || albA.includes(albB) || albB.includes(albA))) {
      return true;
    }
    if (realBTokens.some((tok: string) => rawCombinedA.includes(tok)) || realATokens.some((tok: string) => rawCombinedB.includes(tok))) {
      return true;
    }
    if (durA > 60 && durB > 60 && Math.abs(durA - durB) <= 18) {
      return true;
    }
    return false;
  }

  // Distinct real artists with zero overlap -> DIFFERENT recordings (e.g. Diljit Dosanjh "Lover" vs Taylor Swift "Lover")
  return false;
}

function cleanYouTubeMusicTitleAndArtist(rawTitle: string, rawChannel: string): { title: string; artist: string } {
  let title = decodeHtmlEntities(rawTitle)
    // Strip leading emojis / Billboard promo tags like "🔥 2025 빌보드 연간 1위 : "
    .replace(/^(?:[^\p{L}\p{N}]+\s*)*(?:20\d\d\s+)?(?:[\uAC00-\uD7AF\u3040-\u30FF\u4E00-\u9FFF]+\s*)+:\s*/gu, '')
    .replace(/^[^\p{L}\p{N}([]+\s*/gu, '')
    .replace(/\s+#[\p{L}\p{N}_]+/gu, '')
    .replace(/\s+[–—•]\s+/g, ' - ')
    // Strip "MOVIE: SONG" promo prefix like "ANIMAL: ARJAN VAILLY"
    .replace(/^(?:animal|pushpa(?:\s*2)?|jawan|pathaan|kabir\s*singh|stree\s*2|brahmastra|rockstar|aashiqui\s*2|kantara|rrr|kgf|kalki|saiyaara)\s*:\s*/i, '');
  let channel = decodeHtmlEntities(rawChannel || '').replace(/\s*-\s*Topic$|\bVEVO\b|\bOfficial\b/gi, '').trim();
  if (
    /^(?:t-series|super cassettes|sony music|zeemusiccompany|zee music|saregama|yrf|yash raj|tips official|speed records|revere records|eros now|geet mp3|white hill|universal music|warner music|atlantic records|columbia records|hombale films|hombale music|lyrical|syrebralvibes|music terminal|still watching netflix)$/i.test(channel) ||
    /\b(?:records|films|lyrical|lyrics|music\s*company|channel)\b/i.test(channel)
  ) {
    channel = '';
  }

  // Strip noise words including music video & lyric video variants
  title = title
    .replace(/[\(\[]\s*(?:official\s*(?:music\s*|lyric\s*)?video|music\s*video|official\s*audio|full\s*(?:video|song|track)|lyric(?:s|al)?(?:\s*(?:video|on\s*screen))?|audio\s*only|audio|video|4k|8k|hd|remastered|visualizer|w\/?\s*lyrics)\s*[\)\]]/gi, '')
    .replace(/\b(?:full\s*(?:video|song)|official\s*(?:music\s*|lyric\s*)?video|music\s*video|lyric(?:s|al)?\s*(?:video)?|with\s*lyrics|4k|8k|1080p|uhd)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const isLabel = !channel;
  const FILM_ACTOR_OR_NOISE_RE =
    /\b(?:ranbir|kapoor|kartik|alia|bhatt|sara|anushka|salman|salmaan|shahrukh|shah\s*rukh|deepika|padukone|kajol|hrithik|roshan|kiara|sidharth|varun\s*dhawan|kriti\s*sanon|katrina|priyanka|aamir|akshay|ajay\s*devgn|allu\s*arjun|rashmika|rishab\s*shetty|ram\s*charan|sandeep\s*vanga|karan\s*johar|bhushan\s*kumar|dharma|hombale|bhediya|brahmastra|ddlj|dilwale\s*dulhania\s*le\s*jayenge|om\s*shanti\s*om|director|choreographer|teaser|promo|vijay\s*kiragandur)\b/i;

  let detectedTitle = title;
  let detectedArtist = channel;
  let didSplitOnDash = false;

  // Pattern: "Artist - Title" vs "Title - Artist"
  if (title.includes(' - ')) {
    const parts = title.split(' - ');
    const part0 = parts[0].trim();
    const part1 = parts.slice(1).join(' - ').split('|')[0].trim();
    const chanNorm = channel.toLowerCase();
    const part0Norm = part0.toLowerCase();
    const part1Norm = part1.toLowerCase();
    const chanMatchesRight = chanNorm.length >= 3 && (part1Norm.includes(chanNorm) || chanNorm.split(/\s+/).some((w) => w.length >= 3 && part1Norm.includes(w)));
    const chanMatchesLeft = chanNorm.length >= 3 && (part0Norm.includes(chanNorm) || chanNorm.split(/\s+/).some((w) => w.length >= 3 && part0Norm.includes(w)));

    if (!part0Norm.includes('brahmastra') && !part0Norm.includes('movie') && !part0Norm.includes('film')) {
      if (chanMatchesRight && !chanMatchesLeft) {
        detectedTitle = part0;
        detectedArtist = part1;
        didSplitOnDash = true;
      } else if (/^(?:kantara|animal|pushpa|jawan|pathaan|rrr)$/i.test(part0Norm)) {
        detectedTitle = part1;
        detectedArtist = channel;
        didSplitOnDash = true;
      } else if (FILM_ACTOR_OR_NOISE_RE.test(part1) || (isLabel && title.includes('|'))) {
        detectedTitle = part0;
        detectedArtist = '';
      } else if (!isLabel || part0.length < 40) {
        detectedArtist = part0;
        detectedTitle = part1;
        didSplitOnDash = true;
      }
    }
  }

  // Pattern: "Title by Artist"
  if (/\s+by\s+/i.test(detectedTitle)) {
    const byParts = detectedTitle.split(/\s+by\s+/i);
    if (byParts[0] && byParts[1]) {
      detectedTitle = byParts[0].trim();
      if (!detectedArtist || detectedArtist === 'Official Artist') {
        detectedArtist = byParts[1].trim();
      }
    }
  }

  // Pattern: "Title - Movie | Cast | Artists"
  if (title.includes('|')) {
    const pipeParts = title.split('|').map((p) => p.trim()).filter(Boolean);
    const leftClean = pipeParts[0]
      .replace(/^(?:lyrics?\s*:\s*)/i, '')
      .split(' - ')[0]
      .split('(')[0]
      .replace(/\b(?:om\s*shanti\s*om|song)\b/gi, '')
      .trim();
    const leftArtistCandidate = pipeParts[0].includes(' - ') ? pipeParts[0].split(' - ').slice(1).join(' - ').trim() : '';
    if (!didSplitOnDash || FILM_ACTOR_OR_NOISE_RE.test(detectedArtist)) {
      if (leftArtistCandidate && !FILM_ACTOR_OR_NOISE_RE.test(leftArtistCandidate) && detectedArtist.toLowerCase() === leftClean.toLowerCase()) {
        detectedArtist = leftArtistCandidate;
      }
      if (leftClean.length >= 2) detectedTitle = leftClean;
    }

    if ((isLabel || !detectedArtist || FILM_ACTOR_OR_NOISE_RE.test(detectedArtist)) && pipeParts.length > 1) {
      const potentialSingers = pipeParts
        .slice(1)
        .filter((p) => !FILM_ACTOR_OR_NOISE_RE.test(p) && p.length < 42 && !isCorporateOrMovieArtistNoise(p, detectedTitle || leftClean));
      if (potentialSingers.length > 0) {
        detectedArtist = potentialSingers.slice(0, 2).join(', ');
      }
    }
  }

  const stripTrailingNoise = (v: string) =>
    v
      .replace(/[\(\[]\s*(?:official\s*(?:music\s*)?video|music\s*video|lyric\s*video|official\s*audio|audio)\s*[\)\]]/gi, '')
      .replace(/^[-–—:\s]+|[-–—:\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  detectedTitle = stripTrailingNoise(detectedTitle);
  detectedArtist = dedupeArtistString(stripTrailingNoise(detectedArtist));
  if (isCorporateOrMovieArtistNoise(detectedArtist, detectedTitle) || FILM_ACTOR_OR_NOISE_RE.test(detectedArtist)) {
    detectedArtist = '';
  }

  return {
    title: detectedTitle || title,
    artist: detectedArtist || 'Official Artist',
  };
}

function parseYouTubeViewCount(rawViews?: string): number {
  const s = String(rawViews || '').toLowerCase().replace(/,/g, '').trim();
  if (!s) return 0;
  const numMatch = s.match(/([\d.]+)\s*(b|m|k|cr|crore|lakh)?/);
  if (!numMatch) return 0;
  const base = parseFloat(numMatch[1]);
  if (isNaN(base)) return 0;
  const unit = numMatch[2] || '';
  if (unit === 'b') return Math.round(base * 1_000_000_000);
  if (unit === 'm') return Math.round(base * 1_000_000);
  if (unit === 'k') return Math.round(base * 1_000);
  if (unit === 'cr' || unit === 'crore') return Math.round(base * 10_000_000);
  if (unit === 'lakh') return Math.round(base * 100_000);
  return Math.round(base);
}

function isTrueSpellCorrection(rawQuery: string, candidateSuggestion: string): boolean {
  const qNorm = normalizeForComparison(rawQuery);
  const sNorm = normalizeForComparison(candidateSuggestion)
    .replace(/\b(?:official|music|video|audio|song|songs|lyrics|full|hd|4k)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!qNorm || !sNorm || qNorm === sNorm) return false;

  const qTokens = qNorm.split(' ').filter(Boolean);
  const sTokens = sNorm.split(' ').filter(Boolean);
  if (qTokens.length === 0 || sTokens.length === 0) return false;

  // Never treat pure query expansion (e.g. "lover" -> "lover taylor swift") as a typo correction
  if (sTokens.length > qTokens.length + 1) return false;
  if (qTokens.length <= 2 && sTokens.length > qTokens.length && qTokens.every((qt) => sTokens.includes(qt))) {
    return false;
  }

  // Must match positionally/cover all query tokens with fuzzy/phonetic spelling fixes, AND at least one token actually changed
  let changedSpelling = false;
  let alignedSimSum = 0;
  const compareCount = Math.min(qTokens.length, sTokens.length);
  for (let i = 0; i < compareCount; i++) {
    const qt = qTokens[i];
    let bestTokenSim = wordFuzzySimilarity(qt, sTokens[i]);
    for (const st of sTokens) {
      const sim = wordFuzzySimilarity(qt, st);
      if (sim > bestTokenSim) bestTokenSim = sim;
    }
    if (bestTokenSim < 0.58) return false;
    if (!sTokens.includes(qt)) changedSpelling = true;
    alignedSimSum += bestTokenSim;
  }

  // Ignore pure doubled-vowel transliteration differences (e.g. "paani" vs "pani", "deewana" vs "diwana")
  const collapseVowels = (s: string) =>
    s.replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u').replace(/ou/g, 'u').replace(/ii+/g, 'i').replace(/uu+/g, 'u');
  if (qTokens.length === sTokens.length && collapseVowels(qNorm) === collapseVowels(sNorm)) {
    return false;
  }

  const avgSim = alignedSimSum / qTokens.length;
  return changedSpelling && avgSim >= 0.78;
}

const NON_MUSIC_SUGGEST_NOISE_RE =
  /\b(?:recipe|dhaba|restaurant|hotel|menu|price|review|trailer|full\s*movie|explanation|meaning\s+in|translation|status|whatsapp|ringtone|piano(?:\s+notes|\s+chords|\s+cover)?|guitar(?:\s+chords|\s+tabs)?|karaoke|slowed|reverb|hardtekk|nightcore|8d\s*audio|tutorial|reaction|how\s+to|tiktok\s+edit|bgm\s+download|sad\s+version|unplugged|lofi|lo-fi|mashup|remix)\b/i;

let ytMusicBlockedUntil = 0;

async function getYouTubeSuggestions(query: string): Promise<{ suggestions: string[]; corrected: string | null }> {
  const qLower = query.toLowerCase().trim();
  if (!qLower) return { suggestions: [], corrected: null };

  try {
    const canTryYtm = Date.now() >= ytMusicBlockedUntil;
    const [ytmRes, ytRes] = await Promise.allSettled([
      canTryYtm
        ? fetch('https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              Origin: 'https://music.youtube.com',
            },
            body: JSON.stringify({
              context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240724.00.00', hl: 'en', gl: 'IN' } },
              input: query,
            }),
            signal: AbortSignal.timeout(950),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => {
              ytMusicBlockedUntil = Date.now() + 300_000;
              return null;
            })
        : Promise.resolve(null),
      fetch(`https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&hl=en&gl=us&ds=yt&q=${encodeURIComponent(query)}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(1200),
      }).then((r) => r.text()),
    ]);

    const rawMusicPool: string[] = [];

    // 1. Pure YouTube Music autocomplete suggestions (zero recipes / non-music noise)
    if (ytmRes.status === 'fulfilled' && ytmRes.value) {
      const contents = ytmRes.value?.contents?.[0]?.searchSuggestionsSectionRenderer?.contents || [];
      for (const c of contents) {
        const text =
          c?.searchSuggestionRenderer?.suggestion?.runs?.map((r: any) => r?.text || '').join('') ||
          c?.musicResponsiveListItemRenderer?.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
            ?.map((r: any) => r?.text || '')
            .join('') ||
          '';
        if (text.trim()) rawMusicPool.push(text.trim());
      }
    }

    // 2. Fallback / supplement from general YouTube autocomplete, strictly filtered for music-only queries
    if (ytRes.status === 'fulfilled' && ytRes.value) {
      const match = ytRes.value.match(/window\.google\.ac\.h\((.*)\)/);
      if (match) {
        const data = JSON.parse(match[1]);
        const list: string[] = (data[1] || []).map((item: any) => String(item[0] || '').trim()).filter(Boolean);
        for (const item of list) {
          if (!NON_MUSIC_SUGGEST_NOISE_RE.test(item) || NON_MUSIC_SUGGEST_NOISE_RE.test(qLower)) {
            rawMusicPool.push(item);
          }
        }
      }
    }

    const seen = new Set<string>();
    const cleanSuggestions: string[] = [];
    for (const s of rawMusicPool) {
      const cleaned = s.replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      if (isJunkMusicText(cleaned, query)) continue;
      if (!NON_MUSIC_SUGGEST_NOISE_RE.test(qLower) && NON_MUSIC_SUGGEST_NOISE_RE.test(cleaned)) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cleanSuggestions.push(cleaned);
      }
      if (cleanSuggestions.length >= 8) break;
    }

    let corrected: string | null = null;
    for (const cand of cleanSuggestions.slice(0, 4)) {
      if (isTrueSpellCorrection(query, cand)) {
        corrected = cand;
        break;
      }
    }
    return { suggestions: cleanSuggestions, corrected };
  } catch {
    return { suggestions: [], corrected: null };
  }
}

const ytVideosCache = new Map<string, { data: any[]; timestamp: number }>();

function fetchYouTubeHtml(targetUrl: string, timeoutMs = 8000, redirectsLeft = 3): Promise<string> {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'https:' || !isAllowedYouTubeSearchHost(parsed.hostname)) {
        resolve('');
        return;
      }
      const req = https.get(
        parsed.toString(),
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            Cookie: 'CONSENT=PENDING+987; SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg',
          },
          maxHeaderSize: 131072,
          timeout: timeoutMs,
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            req.destroy();
            if (redirectsLeft <= 0) {
              resolve('');
              return;
            }
            try {
              const nextUrl = new URL(res.headers.location, parsed);
              if (nextUrl.protocol !== 'https:' || !isAllowedYouTubeSearchHost(nextUrl.hostname)) {
                resolve('');
                return;
              }
              fetchYouTubeHtml(nextUrl.toString(), timeoutMs, redirectsLeft - 1).then(resolve);
            } catch {
              resolve('');
            }
            return;
          }
          let body = '';
          let totalBytes = 0;
          const MAX_HTML_BYTES = 6 * 1024 * 1024;
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            totalBytes += chunk.length;
            if (totalBytes > MAX_HTML_BYTES) {
              req.destroy();
              resolve(body);
              return;
            }
            body += chunk;
          });
          res.on('end', () => resolve(body));
          res.on('error', () => resolve(''));
        }
      );
      req.on('timeout', () => {
        try { req.destroy(); } catch {}
        resolve('');
      });
      req.on('error', () => resolve(''));
    } catch {
      resolve('');
    }
  });
}

async function searchYouTubeOfficialMusicVideos(
  query: string,
  limit = 8,
  allowLyricMatches = false,
  options?: { dedupeByTitle?: boolean; allowExtendedDuration?: boolean; maxAttempts?: number; timeoutMs?: number }
): Promise<any[]> {
  const dedupeByTitle = options?.dedupeByTitle !== false;
  const allowExtended = Boolean(options?.allowExtendedDuration);
  const maxAttempts = options?.maxAttempts ?? 2;
  const fetchTimeout = Math.min(options?.timeoutMs ?? 2800, 6000);
  const cacheKey = `${allowLyricMatches ? 'lyr:' : ''}${dedupeByTitle ? 'd1:' : 'd0:'}${allowExtended ? 'x1:' : 'x0:'}${query.toLowerCase().trim()}`;
  const cached = ytVideosCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < 1800000) {
    return cached.data.slice(0, limit);
  }

  try {
    const isCrossoverQ = Boolean(extractCrossoverOperands(query));
    const hasVideoHint = /\b(?:official|video|mv|lyrics?)\b/i.test(query);
    let searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      allowLyricMatches || isCrossoverQ || hasVideoHint ? query : `${query} official music video`
    )}`;
    let html = await fetchYouTubeHtml(searchUrl, fetchTimeout);
    let match = html.match(/var ytInitialData = ({.*?});<\/script>/) || html.match(/ytInitialData\s*=\s*({.*?});/);
    if (!match && maxAttempts > 1) {
      searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      html = await fetchYouTubeHtml(searchUrl, fetchTimeout);
      match = html.match(/var ytInitialData = ({.*?});<\/script>/) || html.match(/ytInitialData\s*=\s*({.*?});/);
    }
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const sectionList = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const videos: any[] = [];
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const maxCap = Math.max(limit, 18);
    const maxDurSec = allowExtended || /chalisa|bhajan|symphony|10\s*min/i.test(query) ? 1200 : 900;

    for (const sec of sectionList) {
      const contents = sec?.itemSectionRenderer?.contents || [];
      for (const c of contents) {
        const v = c.videoRenderer;
        const vid = String(v?.videoId || '').trim();
        if (!v || !isValidYouTubeVideoId(vid) || seenIds.has(vid)) continue;
        const rawTitle = Array.isArray(v.title?.runs)
          ? v.title.runs.map((r: any) => String(r?.text || '')).join('').trim()
          : '';
        if (!rawTitle) continue;

        // Skip live streams and upcoming premieres
        const badges = Array.isArray(v.badges) ? v.badges : [];
        const isLive =
          Boolean(v.upcomingEventData) ||
          badges.some((b: any) => /LIVE|PREMIERE/i.test(String(b?.metadataBadgeRenderer?.style || b?.metadataBadgeRenderer?.label || '')));
        if (isLive) continue;

        const durationText = String(v.lengthText?.simpleText || '').trim();
        if (!durationText) continue;
        const parts = durationText.split(':').map((p: string) => parseInt(p, 10));
        if (parts.some((n) => !Number.isFinite(n))) continue;
        let durSec = 0;
        if (parts.length === 2) durSec = parts[0] * 60 + parts[1];
        else if (parts.length === 3) durSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
        else continue;
        if (durSec < 60 || durSec > maxDurSec) continue;

        const channel = String(
          v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || ''
        ).trim();
        const ownerBadges = Array.isArray(v.ownerBadges) ? v.ownerBadges : [];
        const isVerifiedArtist = ownerBadges.some(
          (b: any) => b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_VERIFIED_ARTIST'
        );
        const isVerified =
          isVerifiedArtist ||
          ownerBadges.some(
            (b: any) => b?.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_VERIFIED'
          );
        const snippetText = Array.isArray(v.detailedMetadataSnippets)
          ? v.detailedMetadataSnippets
              .flatMap((s: any) => s?.snippetText?.runs || [])
              .map((r: any) => String(r?.text || ''))
              .join(' ')
          : '';
        const isTopic =
          /-\s*topic$/i.test(channel) ||
          /provided\s+to\s+youtube|auto-generated\s+by\s+youtube/i.test(snippetText);

        const views = String(v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || '').trim();
        const viewCount = parseOfficialVideoViewCount(views);
        const publishedTimeText = String(v.publishedTimeText?.simpleText || '').trim();

        // Skip obvious junk
        if (isJunkMusicText(rawTitle, query) || isJunkMusicText(channel, query)) continue;
        if (!allowLyricMatches && !isCrossoverQ && isThirdPartyUnofficialChannel(channel)) continue;

        const { title: cleanTitle, artist: cleanArtist } = cleanYouTubeMusicTitleAndArtist(rawTitle, channel);

        if (dedupeByTitle) {
          const coreKey = extractCoreSongTitle(cleanTitle);
          if (coreKey && seenTitles.has(coreKey)) continue;
          if (coreKey) seenTitles.add(coreKey);
        }

        if (isFakeCompilationOrBootleg(cleanTitle, cleanArtist, '', query)) continue;

        seenIds.add(vid);
        const isOfficial = !isTopic && (isVerifiedArtist || isTrustedOfficialMusicChannel(channel));
        const artwork = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

        videos.push({
          id: `youtube-${vid}`,
          title: cleanTitle || rawTitle,
          rawTitle,
          channel,
          artist: cleanArtist,
          durationSeconds: durSec,
          artworkUrl: artwork,
          highResArtworkUrl: artwork,
          genre: isOfficial ? 'Official Music Video' : 'Music Video',
          primarySource: 'youtube',
          playbackType: 'full',
          hasOfficialVideo: isOfficial,
          isOfficial,
          isVerifiedArtist,
          isVerified,
          isTopic,
          youtubeVideoId: vid,
          views,
          viewCount,
          publishedTimeText,
          availableSources: [
            {
              provider: 'youtube',
              providerTrackId: vid,
              youtubeId: vid,
              quality: 'Original Master',
              format: 'mp4',
              isFullTrack: true,
              isDownloadable: false,
            },
          ],
        });
        if (videos.length >= maxCap) break;
      }
      if (videos.length >= maxCap) break;
    }
    if (videos.length > 0) {
      ytVideosCache.set(cacheKey, { data: videos, timestamp: Date.now() });
    }
    return videos.slice(0, limit);
  } catch {
    return [];
  }
}

interface VerifiedArtistPortrait {
  deezerId?: number;
  name: string;
  imageUrl: string;
  fanCount?: number;
  totalAlbums?: number;
}

const verifiedArtistPortraitCache = new Map<string, { data: VerifiedArtistPortrait | null; timestamp: number }>();

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        results[idx] = await fn(items[idx], idx);
      }
    })
  );
  return results;
}

function isStrictArtistPortraitNameMatch(targetNorm: string, candName: string): number {
  const hNorm = normalizeForComparison(candName);
  if (!hNorm) return 0;
  if (hNorm === targetNorm) return 1000;
  const sim = wordFuzzySimilarity(targetNorm, hNorm);
  const cov = phraseTokenCoverage(targetNorm, hNorm);
  const revCov = phraseTokenCoverage(hNorm, targetNorm);
  if (sim >= 0.88 || (cov >= 0.9 && revCov >= 0.9)) {
    return 800 + Math.round((sim + cov) * 50);
  }
  return 0;
}

async function resolveVerifiedArtistPortrait(rawArtistName: string, timeoutMs = 2000): Promise<VerifiedArtistPortrait | null> {
  const cleanName = decodeHtmlEntities(String(rawArtistName || '')).trim();
  const targetNorm = normalizeForComparison(cleanName);
  if (!targetNorm || targetNorm.length < 2) return null;
  if (isCorporateOrMovieArtistNoise(cleanName)) {
    return null;
  }

  const cached = verifiedArtistPortraitCache.get(targetNorm);
  if (cached) {
    const ttl = cached.data?.imageUrl ? 3600000 : 120000;
    if (Date.now() - cached.timestamp < ttl) {
      return cached.data;
    }
  }

  let deezerMeta: Partial<VerifiedArtistPortrait> = {};
  let resolvedImageUrl = '';
  let resolvedName = cleanName;

  // Source 1: Deezer Artist API (also harvests deezerId / fanCount / totalAlbums)
  try {
    const res = await fetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(cleanName)}&limit=6`,
      { signal: AbortSignal.timeout(timeoutMs) }
    );
    if (res.ok) {
      const dj = await res.json();
      const hits: any[] = Array.isArray(dj?.data) ? dj.data : [];
      let bestHit: any = null;
      let bestScore = 0;
      for (const h of hits) {
        const sc = isStrictArtistPortraitNameMatch(targetNorm, String(h?.name || ''));
        if (sc > bestScore) {
          bestScore = sc;
          bestHit = h;
        }
      }
      if (bestHit && bestScore >= 850) {
        resolvedName = bestHit.name || cleanName;
        deezerMeta = {
          deezerId: bestHit.id,
          fanCount: typeof bestHit.nb_fan === 'number' && bestHit.nb_fan > 0 ? bestHit.nb_fan : undefined,
          totalAlbums: typeof bestHit.nb_album === 'number' && bestHit.nb_album > 0 ? bestHit.nb_album : undefined,
        };
        const rawPic = bestHit.picture_xl || bestHit.picture_big || bestHit.picture_medium || bestHit.picture || '';
        const normPic = normalizeServerArtworkUrl(rawPic);
        if (normPic && !isBlankArtistPlaceholderUrlServer(normPic)) {
          resolvedImageUrl = normPic;
        }
      }
    }
  } catch {}

  // Source 2: JioSaavn Artist Search (great for Haryanvi, Punjabi, Bollywood singers)
  if (!resolvedImageUrl) {
    try {
      const svUrl = `https://www.jiosaavn.com/api.php?__call=search.getArtistResults&api_version=4&_format=json&_marker=0&ctx=web6dot0&q=${encodeURIComponent(cleanName)}&n=6`;
      const svRes = await fetch(svUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (svRes.ok) {
        const sj = await svRes.json();
        const items: any[] = Array.isArray(sj?.results) ? sj.results : [];
        let bestSv: any = null;
        let bestSc = 0;
        for (const it of items) {
          const nm = decodeHtmlEntities(String(it?.name || it?.title || '')).trim();
          const sc = isStrictArtistPortraitNameMatch(targetNorm, nm);
          if (sc >= 850 && sc > bestSc) {
            const pic = normalizeServerArtworkUrl(String(it?.image || ''));
            if (pic && !isBlankArtistPlaceholderUrlServer(pic)) {
              bestSc = sc;
              bestSv = { name: nm, pic };
            }
          }
        }
        if (bestSv?.pic) {
          resolvedImageUrl = bestSv.pic;
          if (!deezerMeta.deezerId && bestSv.name) resolvedName = bestSv.name;
        }
      }
    } catch {}
  }

  // Source 3: YouTube Music Artist Search (covers indie/Punjabi/Haryanvi/global performers)
  if (!resolvedImageUrl) {
    try {
      const ytmRes = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
        },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240724.00.00', hl: 'en', gl: 'IN' } },
          query: cleanName,
          params: 'EgWKAQIgAWoMEAMQBBAJEAoQBRAV',
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (ytmRes.ok) {
        const yj = await ytmRes.json();
        const tabs = yj?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
        let bestYtmPic = '';
        let bestYtmScore = 0;
        for (const sec of tabs) {
          for (const it of sec?.musicShelfRenderer?.contents || []) {
            const item = it?.musicResponsiveListItemRenderer;
            if (!item) continue;
            const artName =
              item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs
                ?.map((r: any) => r?.text || '')
                .join('')
                .trim() || '';
            const sc = isStrictArtistPortraitNameMatch(targetNorm, artName);
            if (sc >= 850 && sc > bestYtmScore) {
              const thumbs = item?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
              const rawUrl = String(thumbs[thumbs.length - 1]?.url || '').trim();
              if (rawUrl && !isBlankArtistPlaceholderUrlServer(rawUrl)) {
                bestYtmScore = sc;
                bestYtmPic = rawUrl.replace(/=w\d+-h\d+[^&]*/i, '=w500-h500-l90-rj').replace(/=s\d+[^&]*/i, '=s500');
              }
            }
          }
        }
        if (bestYtmPic) {
          resolvedImageUrl = bestYtmPic;
        }
      }
    } catch {}
  }

  // Source 4: Wikipedia PageImages fallback (strict title match, no SVGs)
  if (!resolvedImageUrl) {
    try {
      for (const wikiQuery of [`${cleanName} singer musician`, cleanName]) {
        const wUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          wikiQuery
        )}&gsrlimit=4&prop=pageimages&pithumbsize=500&format=json`;
        const wRes = await fetch(wUrl, {
          headers: { 'User-Agent': 'NovaMusic/2.0 (https://novamusic.app)' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!wRes.ok) continue;
        const wj = await wRes.json();
        const pages = Object.values(wj?.query?.pages || {}) as any[];
        let bestW = '';
        let bestWScore = 0;
        for (const p of pages) {
          const cleanPageTitle = String(p?.title || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
          const sc = isStrictArtistPortraitNameMatch(targetNorm, cleanPageTitle);
          const thumbSrc = String(p?.thumbnail?.source || '').trim();
          if (sc >= 860 && sc > bestWScore && thumbSrc && !/\.svg(?:$|\?)/i.test(thumbSrc)) {
            bestWScore = sc;
            bestW = thumbSrc;
          }
        }
        if (bestW) {
          resolvedImageUrl = bestW;
          break;
        }
      }
    } catch {}
  }

  if (resolvedImageUrl || deezerMeta.deezerId) {
    const result: VerifiedArtistPortrait = {
      ...deezerMeta,
      name: resolvedName,
      imageUrl: resolvedImageUrl,
    };
    verifiedArtistPortraitCache.set(targetNorm, { data: result, timestamp: Date.now() });
    return result;
  }

  verifiedArtistPortraitCache.set(targetNorm, { data: null, timestamp: Date.now() });
  return null;
}

// Batch artist portrait hydration endpoint for any visible artist grids missing verified photos
app.post('/api/artist/portraits', async (req: Request, res: Response) => {
  const namesRaw = Array.isArray(req.body?.names) ? req.body.names : [];
  const names = Array.from(
    new Set(
      namesRaw
        .map((n: any) => decodeHtmlEntities(String(n || '')).trim())
        .filter((n: string) => n.length >= 2 && !isCorporateOrMovieArtistNoise(n))
    )
  ).slice(0, 30) as string[];

  if (names.length === 0) {
    res.json({ portraits: {} });
    return;
  }

  try {
    const resolvedList = await mapWithConcurrency(names, 6, async (name) => {
      const portrait = await resolveVerifiedArtistPortrait(name, 2200);
      return { name, portrait };
    });

    const portraits: Record<string, { imageUrl: string; name?: string; fanCount?: number; totalAlbums?: number }> = {};
    for (const item of resolvedList) {
      if (item.portrait?.imageUrl) {
        const entry = {
          imageUrl: item.portrait.imageUrl,
          name: item.portrait.name,
          fanCount: item.portrait.fanCount,
          totalAlbums: item.portrait.totalAlbums,
        };
        portraits[item.name] = entry;
        portraits[normalizeForComparison(item.name)] = entry;
      }
    }
    res.json({ portraits });
  } catch {
    res.json({ portraits: {} });
  }
});

interface AiDetectedMusic {
  canonicalTitle: string;
  canonicalArtist: string;
  featuredArtists?: string[];
  albumOrMovie?: string;
  releaseYear?: string;
  language?: string;
  genre?: string;
  heardLyrics?: string;
  matchedLyricSnippet?: string;
  detectedFromMode?: 'lyrics' | 'url' | 'clue' | 'movie' | 'catalog' | 'voice' | 'typo';
  matchReason?: string;
  sourceName?: string;
  confidencePercent: number;
  explanation: string;
  searchKeywords: string;
  alternativeQueries?: string[];
  similarRecommended?: Array<{ title: string; artist: string; reason?: string }>;
  movieSoundtrackTracks?: any[];
  crossoverVideo?: {
    videoId: string;
    title: string;
    artist: string;
    durationSeconds: number;
    views?: string;
    viewCount?: number;
  };
}

function cleanCrossoverTitleAndArtist(rawTitle: string, rawChannel: string): { title: string; artist: string } {
  let title = decodeHtmlEntities(rawTitle || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[\(\[]\s*(?:official\s*(?:music\s*|lyric\s*)?(?:video|audio)|lyrics?|lyrical|full\s*(?:song|video)|trending(?:\s*(?:audio|song|reel|reels))?|viral(?:\s*(?:song|audio|reels?))?|whatsapp\s*status|status|hd|4k|8k|bass\s*boosted|use\s*headphones|new\s*version)\s*[\)\]]/gi, ' ')
    .replace(/\s*-\s*(?:trending\s*(?:audio|song)|viral\s*(?:audio|song)|full\s*(?:song|video)|lyrics?|status)\b.*$/i, '')
    .trim();

  if (title.includes('|')) {
    const parts = title.split('|').map((s) => s.trim()).filter(Boolean);
    const firstHasCrossover = parts[0] && extractCrossoverOperands(parts[0]);
    if (firstHasCrossover) {
      title = parts[0];
    } else if (parts.length >= 2 && extractCrossoverOperands(`${parts[0]} ${parts[1]}`)) {
      title = `${parts[0]} ${parts[1]}`;
    } else if (parts[0]) {
      title = parts[0];
    }
  }

  title = title
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const channelClean = decodeHtmlEntities(rawChannel || '')
    .replace(/\s*-\s*Topic$|\bOfficial\b|\bVEVO\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: title || decodeHtmlEntities(rawTitle || '').trim(),
    artist: channelClean && channelClean.length >= 2 ? channelClean : 'Viral Crossover',
  };
}

async function fetchMusicBrainzRecordings(query: string, timeoutMs = 2400): Promise<Array<{
  title: string;
  artist: string;
  album: string;
  releaseYear?: string;
}>> {
  const clean = String(query || '').trim();
  if (clean.length < 3) return [];
  try {
    const res = await fetch(
      `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(clean)}&fmt=json&limit=8`,
      {
        headers: {
          'User-Agent': 'NovaMusic/2.0 (https://novamusic.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const out: Array<{ title: string; artist: string; album: string; releaseYear?: string }> = [];
    for (const rec of data?.recordings || []) {
      const title = String(rec?.title || '').trim();
      const credits = Array.isArray(rec?.['artist-credit']) ? rec['artist-credit'] : [];
      const artist = dedupeArtistString(
        credits.map((c: any) => c?.name || c?.artist?.name || '').filter(Boolean).join(', ').trim()
      );
      const firstRel = Array.isArray(rec?.releases) ? rec.releases[0] : null;
      const album = String(firstRel?.title || '').trim();
      const releaseYear = String(rec?.['first-release-date'] || firstRel?.date || '').slice(0, 4) || undefined;
      if (title && artist) {
        out.push({ title, artist, album, releaseYear });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function cleanNaturalLanguageMusicQuery(raw: string): string {
  const preCleaned = cleanNaturalLanguageMusicQueryStrict(raw);
  return String(preCleaned || raw || '')
    .replace(
      /^(?:(?:please|pls|plz)\s+)?(?:(?:can\s+(?:you|anyone)|could\s+you|anyone\s+know)\s+)?(?:(?:find|play|search(?:\s+for)?|identify|detect|tell\s+me)\s+(?:(?:the|this|that|a|me(?:\s+(?:the|this|that|a))?)\s+)?(?:song|track|music|gaana|gana)(?:\s+(?:called|named|by|from|that\s+goes\s+like|goes\s+like))?|find\s+out\s+(?:what|which)\s+song|tell\s+me\s+(?:what|which)\s+(?:song|gaana)|tell\s+me\s+the\s+name\s+of\s+(?:the\s+|this\s+|that\s+)?(?:song|gaana)|what\s+is\s+(?:this|that|the)\s+(?:song|track|music|name\s+of\s+(?:this|the)\s+song)|which\s+(?:hindi\s+|punjabi\s+|english\s+)?(?:song|gaana)\s+(?:is\s+this|goes(?:\s+like)?|has\s+(?:the\s+)?lyrics?)|what\s+(?:song|track)\s+(?:is(?:\s+this|\s+that|\s+it)?|goes(?:\s+like)?)|(?:the\s+)?song\s+(?:that\s+)?(?:goes\s*(?:like)?|where|with\s+(?:the\s+)?lyrics?|called)|lyrics?\s+(?:of|for|to|:)|who\s+(?:sang|sings)(?:\s+(?:the|this|that)\s+(?:song|track|gaana))?|name\s+the\s+song|gaana\s+konsa\s+hai|konsa\s+gaana\s+hai)\s+/i,
      ''
    )
    .replace(/\b(?:official\s+music\s+video|music\s+video|official\s+video|official\s+audio|full\s+song|lyrics\s+video|song\s+name)\b/gi, ' ')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const CLUE_FILLER_STOPWORDS = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'song', 'songs', 'track', 'music', 'gaana', 'gana',
  'hindi', 'english', 'punjabi', 'bollywood', 'hollywood', 'korean', 'tamil', 'telugu', 'old', 'new',
  'where', 'when', 'which', 'with', 'from', 'in', 'on', 'at', 'of', 'for', 'to', 'by', 'is', 'are',
  'was', 'were', 'goes', 'going', 'like', 'singer', 'heroine', 'hero', 'actress', 'actor', 'dances',
  'dancing', 'dance', 'beginning', 'start', 'intro', 'outro', 'ending', 'opening', 'viral', 'reels',
  'tiktok', 'instagram', 'video', 'clip', 'scene', 'sound', 'tune', 'humming', 'beat', 'bgm',
]);

function extractClueKeywords(raw: string): string {
  const tokens = cleanNaturalLanguageMusicQuery(raw)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !CLUE_FILLER_STOPWORDS.has(t));
  return tokens.join(' ').trim();
}

function extractLrcKeywordFallback(raw: string): string {
  const stop = new Set([
    'i', 'me', 'my', 'you', 'your', 'we', 'our', 'they', 'the', 'a', 'an', 'and', 'or', 'but',
    'in', 'on', 'at', 'to', 'for', 'of', 'is', 'am', 'are', 'was', 'were', 'be', 'do', 'did',
    'all', 'this', 'that', 'it', 'oh', 'la', 'na', 'yeah', 'song', 'lyrics', 'goes', 'like',
  ]);
  const tokens = normalizeForComparison(raw)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  if (tokens.length < 3) return '';
  return tokens.slice(0, 4).join(' ');
}

function extractBestYouTubeAutocompleteHint(primarySearch: string, suggestions: string[]): string {
  const pNorm = normalizeForComparison(primarySearch);
  for (const s of suggestions || []) {
    if (!s) continue;
    if (NON_MUSIC_SUGGEST_NOISE_RE.test(s)) continue;
    const cleaned = decodeHtmlEntities(s)
      .replace(/\b(?:official\s*(?:music\s*)?(?:video|audio)|lyrics?(?:\s*video)?|full\s*song|slowed(?:\s*reverb)?|status|whatsapp\s*status|remix|cover|karaoke|reaction|scene|clip|ringtone|hd|4k|sad\s*version|unplugged|acoustic|lofi|lo-fi|mashup)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const cNorm = normalizeForComparison(cleaned);
    if (!cNorm || cNorm === pNorm) continue;
    const extraWords = cNorm
      .split(' ')
      .filter((w) => w.length >= 3 && !pNorm.includes(w) && !CLUE_FILLER_STOPWORDS.has(w) && !/^(?:sad|version|original|hindi|punjabi|english)$/i.test(w));
    if (extraWords.length >= 1) {
      return cleaned;
    }
  }
  return '';
}

const KNOWN_MOVIE_TITLE_ALLOWLIST = STRICT_MULTIWORD_MOVIE_ALLOWLIST;

const MOVIE_ACRONYM_EXPANSION: Record<string, string> = {
  ddlj: 'Dilwale Dulhania Le Jayenge',
  yjhd: 'Yeh Jawaani Hai Deewani',
  adhm: 'Ae Dil Hai Mushkil',
  znmd: 'Zindagi Na Milegi Dobara',
  kkhh: 'Kuch Kuch Hota Hai',
  k3g: 'Kabhi Khushi Kabhie Gham',
};

function expandMovieAcronym(raw: string): string {
  const k = normalizeForComparison(raw);
  return MOVIE_ACRONYM_EXPANSION[k] || raw;
}

async function fetchMovieSoundtrackTracks(
  movieQuery: string,
  limit = 16,
  requireExactTitle = false
): Promise<{
  movieTitle: string;
  albumYear?: string;
  language?: string;
  tracks: any[];
} | null> {
  const rawClean = cleanNaturalLanguageMusicQuery(movieQuery)
    .replace(/\b(?:full\s*album|soundtrack|movie\s*songs?|film\s*songs?|all\s*songs?|songs?\s*(?:of|from)|album|ost)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanMovie = expandMovieAcronym(rawClean || movieQuery.trim());
  if (!cleanMovie || cleanMovie.length < 2) return null;

  const qNorm = normalizeForComparison(cleanMovie);
  const qLookup = cleanTitleForLookup(cleanMovie);
  const wantsRegional = /\b(?:malayalam|kannada|tamil|telugu|bhojpuri|bengali|marathi|punjabi)\b/i.test(movieQuery);
  const wantsScore = /\bscore\b/i.test(movieQuery);

  const [svAlbRes, svAlbOstRes, itAlbRes, itAlbOstRes] = await Promise.all([
    fetch(`https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&q=${encodeURIComponent(cleanMovie)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6`, {
      headers: SAAVN_HEADERS,
      signal: AbortSignal.timeout(2600),
    })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .catch(() => ({ results: [] })),
    fetch(`https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&q=${encodeURIComponent(`${cleanMovie} movie`)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=4`, {
      headers: SAAVN_HEADERS,
      signal: AbortSignal.timeout(2500),
    })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .catch(() => ({ results: [] })),
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanMovie)}&entity=album&limit=6`, {
      signal: AbortSignal.timeout(2600),
    })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .catch(() => ({ results: [] })),
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(`${cleanMovie} Original Motion Picture Soundtrack`)}&entity=album&limit=4`, {
      signal: AbortSignal.timeout(2500),
    })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .catch(() => ({ results: [] })),
  ]);

  const saavnAlbums = [...(svAlbRes?.results || []), ...(svAlbOstRes?.results || [])];
  const scoreSaavnAlbum = (a: any, idx: number) => {
    const t = decodeHtmlEntities(a?.title || '').trim();
    if (!t || isPlaylistOrCompilationAlbumServer(t, '', t, cleanMovie)) return -5000;
    const strippedT = t
      .replace(/[\(\[]\s*(?:original\s*motion\s*picture\s*(?:soundtrack|score)|soundtrack|ost)\s*[\)\]]/gi, '')
      .replace(/\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack|ost)\b/gi, '')
      .trim();
    const tNorm = normalizeForComparison(strippedT || t);
    const tLookup = cleanTitleForLookup(strippedT || t);
    if (requireExactTitle && tNorm !== qNorm && tLookup !== qLookup) {
      return -5000;
    }
    const sub = decodeHtmlEntities(a?.subtitle || a?.more_info?.music || '').toLowerCase();
    const lang = String(a?.language || '').toLowerCase();
    let s = 0;
    if (tNorm === qNorm || tLookup === qLookup) s += 3000;
    else if (tNorm.startsWith(qNorm) || qNorm.startsWith(tNorm)) s += 1400;
    else s += Math.round(phraseTokenCoverage(qNorm, tNorm) * 1100);
    if (/\b(?:original\s*motion\s*picture|soundtrack|ost)\b/i.test(t)) s += 500;
    const sc = parseInt(a?.more_info?.song_count || a?.song_count || '0', 10) || 0;
    if (sc >= 4) s += 450;
    else if (sc >= 2) s += 200;
    else if (sc === 1) s -= 600;
    if (!wantsRegional) {
      if (lang === 'hindi' || lang === 'english') s += 220;
    }
    if (/\b(?:pritam|a\.?\s*r\.?\s*rahman|mithoon|himesh\s+reshammiya|vishal[\s-]*shekhar|shankar[\s-]*ehsaan[\s-]*loy|amit\s+trivedi|anirudh|sachet[\s-]*parampara|hans\s+zimmer|justin\s+hurwitz)\b/i.test(sub)) {
      s += 280;
    }
    const yr = parseInt(String(a?.year || '0'), 10) || 0;
    const explicitYrMatch = movieQuery.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
    if (explicitYrMatch && yr === parseInt(explicitYrMatch[1], 10)) {
      s += 900;
    }
    if (sc < 4 && yr >= 2024 && !/\b(?:2024|2025|2026)\b/.test(cleanMovie) && saavnAlbums.some((o: any) => o.id !== a.id && cleanTitleForLookup(o.title || '') === tLookup && (parseInt(o.year || '0', 10) || 9999) < yr)) {
      s -= 400;
    }
    s += Math.max(0, 120 - idx * 20);
    return s;
  };

  const stripOstTitleSuffix = (rawTitle: string) =>
    decodeHtmlEntities(rawTitle || '')
      .replace(/[\(\[]\s*(?:original\s*motion\s*picture\s*(?:soundtrack|score)|soundtrack|ost|remastered)(?:\s*[/\-–—]\s*(?:remastered|deluxe|expanded|original\s*motion\s*picture\s*soundtrack))?\s*[\)\]]/gi, '')
      .replace(/\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack|ost|remastered)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

  const rankedSvAlbs = saavnAlbums
    .map((a, idx) => ({ a, s: scoreSaavnAlbum(a, idx) }))
    .filter((x) => x.s >= 1650)
    .sort((x, y) => y.s - x.s);
  const topSvAlbumCands: any[] = [];
  const seenSvAlbIds = new Set<string>();
  for (const entry of rankedSvAlbs) {
    const idStr = String(entry.a?.id || '');
    if (!idStr || seenSvAlbIds.has(idStr)) continue;
    if (topSvAlbumCands.length === 0) {
      seenSvAlbIds.add(idStr);
      topSvAlbumCands.push(entry.a);
      continue;
    }
    const sc = parseInt(entry.a?.more_info?.song_count || entry.a?.song_count || '0', 10) || 0;
    const tA = cleanTitleForLookup(stripOstTitleSuffix(entry.a?.title || ''));
    const tBase = cleanTitleForLookup(stripOstTitleSuffix(topSvAlbumCands[0]?.title || ''));
    const yr = String(entry.a?.year || '');
    const sub = String(entry.a?.subtitle || '').toLowerCase();
    const isDistinctEraOrComposer = topSvAlbumCands.every(
      (prev) => String(prev?.year || '') !== yr || String(prev?.subtitle || '').toLowerCase() !== sub
    );
    if (sc >= 3 && tA === qLookup && tBase === qLookup && isDistinctEraOrComposer) {
      seenSvAlbIds.add(idStr);
      topSvAlbumCands.push(entry.a);
      if (topSvAlbumCands.length >= 5) break;
    }
  }
  const bestSvAlbInit = topSvAlbumCands[0];

  const itunesAlbums = [...(itAlbOstRes?.results || []), ...(itAlbRes?.results || [])];
  const scoreItunesAlbum = (a: any, idx: number) => {
    const t = decodeHtmlEntities(a?.collectionName || '').trim();
    const art = decodeHtmlEntities(a?.artistName || '').trim();
    if (!t || isPlaylistOrCompilationAlbumServer(t, art, t, cleanMovie)) return -5000;
    const tStripped = t
      .replace(/[\(\[]\s*(?:original\s*motion\s*picture\s*(?:soundtrack|score)|soundtrack|ost)\s*[\)\]]/gi, '')
      .replace(/\b(?:original\s*motion\s*picture\s*(?:soundtrack|score)|soundtrack\s*from\s*(?:the\s*)?motion\s*picture|soundtrack|ost)\b/gi, '')
      .trim();
    const tClean = cleanTitleForLookup(tStripped || t);
    const tNorm = normalizeForComparison(tStripped || t);
    if (requireExactTitle && tNorm !== qNorm && tClean !== qLookup) {
      return -5000;
    }
    let s = 0;
    if (tClean === qLookup || tNorm === qNorm) s += 2800;
    else s += Math.round(phraseTokenCoverage(qNorm, tClean || t) * 1100);
    if (/\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack|ost|musical)\b/i.test(t)) s += 1100;
    if (/\bmotion\s*picture\s*score\b/i.test(t) && !wantsScore) s -= 1600;
    if (/\b(?:pritam|a\.?\s*r\.?\s*rahman|mithoon|himesh\s+reshammiya|vishal[\s-]*shekhar|shankar[\s-]*ehsaan[\s-]*loy|amit\s+trivedi|anirudh|sachet[\s-]*parampara|hans\s+zimmer|justin\s+hurwitz|pasek)\b/i.test(art)) {
      s += 360;
    }
    if ((a?.trackCount || 0) >= 4) s += 420;
    else if ((a?.trackCount || 0) <= 1) s -= 750;
    s += Math.max(0, 160 - idx * 25);
    return s;
  };

  const bestItAlb = itunesAlbums
    .map((a, idx) => ({ a, s: scoreItunesAlbum(a, idx) }))
    .filter((x) => x.s >= 1650)
    .sort((x, y) => y.s - x.s)[0]?.a;

  if (!bestSvAlbInit && !bestItAlb) return null;

  const [svDetList, itLook] = await Promise.all([
    Promise.all(
      topSvAlbumCands.map((alb) =>
        fetch(`https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&_format=json&cc=in&_marker=0&api_version=4&ctx=web6dot0&albumid=${encodeURIComponent(String(alb.id))}`, {
          headers: SAAVN_HEADERS,
          signal: AbortSignal.timeout(3400),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    ),
    bestItAlb?.collectionId
      ? fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(String(bestItAlb.collectionId))}&entity=song`, {
          signal: AbortSignal.timeout(3800),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  let bestSvAlb = bestSvAlbInit;
  let svDet = svDetList[0] || null;
  // When multiple same-title soundtracks exist across decades/re-releases (e.g. Sanam Teri Kasam 1982 vs 2016/2025), pick the dominant-play album unless user asked for an older era
  const populatedSv = topSvAlbumCands
    .map((alb, i) => ({
      alb,
      det: svDetList[i],
      maxPlays: Math.max(0, ...(Array.isArray(svDetList[i]?.list) ? svDetList[i].list : []).map((x: any) => parseInt(String(x?.play_count || '0'), 10) || 0)),
      yr: parseInt(String(svDetList[i]?.year || alb?.year || '0'), 10) || 0,
      count: Array.isArray(svDetList[i]?.list) ? svDetList[i].list.length : 0,
    }))
    .filter((x) => x.count >= 2);
  if (populatedSv.length >= 2) {
    const explicitYr = movieQuery.match(/\b(19[5-9]\d|20[0-2]\d)\b/)?.[1];
    const wantsOldMovie =
      /\b(?:old|purana|60s|70s|80s|90s|classic|retro|kishore|rafi|lata|asha|r\.?\s*d\.?\s*burman|kumar\s+sanu|udit|nadeem)\b/i.test(movieQuery);
    const chosen =
      (explicitYr && populatedSv.find((x) => String(x.yr) === explicitYr)) ||
      (wantsOldMovie
        ? [...populatedSv].sort((a, b) => (a.yr || 9999) - (b.yr || 9999) || b.maxPlays - a.maxPlays)[0]
        : [...populatedSv].sort((a, b) => b.maxPlays - a.maxPlays)[0]);
    if (chosen) {
      bestSvAlb = chosen.alb;
      svDet = chosen.det;
    }
  }

  const itSongsRaw = (itLook?.results || []).filter((x: any) => x?.wrapperType === 'track' && x?.trackName);
  const svSongsRaw = Array.isArray(svDet?.list) ? svDet.list : [];
  const svMaxPlaysInitial = Math.max(0, ...svSongsRaw.map((x: any) => parseInt(String(x?.play_count || '0'), 10) || 0));
  const svTitlesInitial = new Set(svSongsRaw.map((x: any) => cleanTitleForLookup(decodeHtmlEntities(x?.title || ''))).filter(Boolean));
  const hasSvItOverlap = itSongsRaw.some((x: any) => svTitlesInitial.has(cleanTitleForLookup(decodeHtmlEntities(x?.trackName || ''))));

  // Guard against minor regional homonym hijacking flagship Hindi/Hollywood OST (e.g. 2010 Malayalam Cocktail vs 2012 Pritam Cocktail)
  if (svSongsRaw.length > 0 && itSongsRaw.length >= 5) {
    if (!hasSvItOverlap && svMaxPlaysInitial < 2_000_000) {
      const itFirstComposer = decodeHtmlEntities(String(bestItAlb?.artistName || '')).split(/[,&]/)[0].trim();
      let refinedSvDet: any = null;
      if (itFirstComposer && itFirstComposer.length >= 3) {
        const refinedAlbSearch = await fetch(
          `https://www.jiosaavn.com/api.php?__call=search.getAlbumResults&q=${encodeURIComponent(`${cleanMovie} ${itFirstComposer}`)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=4`,
          { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(3000) }
        )
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .catch(() => ({ results: [] }));
        const matchedRefined = (refinedAlbSearch?.results || []).find(
          (a: any) => cleanTitleForLookup(decodeHtmlEntities(a?.title || '')) === qLookup && (parseInt(a?.more_info?.song_count || a?.song_count || '0', 10) || 0) >= 4
        );
        if (matchedRefined?.id && String(matchedRefined.id) !== String(bestSvAlb?.id)) {
          refinedSvDet = await fetch(
            `https://www.jiosaavn.com/api.php?__call=content.getAlbumDetails&_format=json&cc=in&_marker=0&api_version=4&ctx=web6dot0&albumid=${encodeURIComponent(String(matchedRefined.id))}`,
            { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(3000) }
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
        }
      }
      svDet = Array.isArray(refinedSvDet?.list) && refinedSvDet.list.length > 0 ? refinedSvDet : null;
    }
  }

  const tracks: any[] = [];
  const pushOstTrack = (cand: any) => {
    if (!cand?.title || !cand?.artist) return;
    if (isJunkMusicText(cand.title, cleanMovie) || isJunkMusicText(cand.artist, cleanMovie)) return;
    if (isFakeCompilationOrBootleg(cand.title, cand.artist, cand.album, cleanMovie)) return;
    const existing = tracks.find((t) => areSameSongRecording(t, cand));
    if (existing) {
      for (const src of cand.availableSources || []) {
        if (!existing.availableSources.some((s: any) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
          existing.availableSources.push(src);
        }
      }
      return;
    }
    tracks.push(cand);
  };

  for (const item of svDet?.list || []) {
    if (!item?.title) continue;
    const { title, artist, album } = extractSaavnTrackMetadata(item);
    if (!title || !artist || artist === 'Unknown Artist') continue;
    const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
    const artwork = normalizeServerArtworkUrl(item.image || svDet?.image || bestSvAlb?.image || '');
    const directUrl = item.more_info?.encrypted_media_url ? decryptSaavnUrl(item.more_info.encrypted_media_url) : '';
    const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}${directUrl ? `&streamUrl=${encodeURIComponent(directUrl)}` : ''}`;
    pushOstTrack({
      id: `saavn-${item.id}`,
      title,
      artist: dedupeArtistString(artist),
      album: album || decodeHtmlEntities(svDet?.title || bestSvAlb?.title || cleanMovie),
      durationSeconds: item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210,
      releaseDate: item.year ? String(item.year) : svDet?.year ? String(svDet.year) : undefined,
      artworkUrl: artwork,
      highResArtworkUrl: artwork,
      genre: item.language ? String(item.language).toUpperCase() : 'Soundtrack',
      language: item.language,
      playCount: plays || undefined,
      primarySource: 'saavn',
      playbackType: 'full',
      hasOfficialVideo: true,
      availableSources: [
        {
          provider: 'saavn',
          providerTrackId: String(item.id),
          streamUrl,
          quality: 'Original Master',
          format: 'mp3',
          isFullTrack: true,
          isDownloadable: true,
          downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}`,
        },
      ],
    });
  }

  const includeItunesTracks =
    !svDet || !Array.isArray(svDet.list) || svDet.list.length === 0 || hasSvItOverlap || svMaxPlaysInitial < 2_000_000;
  for (const item of includeItunesTracks ? itSongsRaw : []) {
    const title = decodeHtmlEntities(item.trackName).trim();
    const artist = dedupeArtistString(decodeHtmlEntities(item.artistName || ''));
    const album = decodeHtmlEntities(item.collectionName || bestItAlb?.collectionName || cleanMovie).trim();
    if (!title || !artist) continue;
    const artwork = normalizeServerArtworkUrl(item.artworkUrl100 || bestItAlb?.artworkUrl100 || '');
    const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
    pushOstTrack({
      id: `itunes-${item.trackId}`,
      title,
      artist,
      album,
      durationSeconds: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
      releaseDate: item.releaseDate ? String(item.releaseDate).slice(0, 10) : undefined,
      artworkUrl: artwork,
      highResArtworkUrl: artwork,
      genre: item.primaryGenreName || 'Soundtrack',
      primarySource: 'itunes',
      playbackType: 'full',
      hasOfficialVideo: true,
      availableSources: [
        {
          provider: 'itunes',
          providerTrackId: String(item.trackId),
          streamUrl,
          quality: 'Original Master',
          format: 'mp3',
          isFullTrack: true,
          isDownloadable: true,
          downloadUrl: streamUrl,
        },
      ],
    });
  }

  if (tracks.length === 0) return null;
  tracks.sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
  // Promote the soundtrack's non-variant title track (e.g. Sanam Teri Kasam, Kabhi Khushi Kabhie Gham, Woh Lamhe Woh Baatein) to index 0
  const titleTrackIdx = tracks.findIndex((t) => {
    if (extractTrackVariantTag(t.title)) return false;
    const tl = cleanTitleForLookup(t.title);
    const tc = extractCoreSongTitle(t.title);
    const isExact = Boolean((qLookup && tl === qLookup) || (qNorm && tc === qNorm));
    const isPrefixTitle = Boolean(
      qNorm && qNorm.split(' ').length >= 2 && (tc.startsWith(`${qNorm} `) || tl.startsWith(`${qLookup} `))
    );
    return (isExact || isPrefixTitle) && ((t.playCount || 0) >= 300_000 || tracks[0].playCount === undefined);
  });
  if (titleTrackIdx > 0) {
    const [leadTitleTrack] = tracks.splice(titleTrackIdx, 1);
    tracks.unshift(leadTitleTrack);
  }
  return {
    movieTitle: decodeHtmlEntities(svDet?.title || bestItAlb?.collectionName || bestSvAlb?.title || cleanMovie),
    albumYear: String(svDet?.year || bestItAlb?.releaseDate || bestSvAlb?.year || '').slice(0, 4) || undefined,
    language: svDet?.language || (svDet ? bestSvAlb?.language : undefined),
    tracks: tracks.slice(0, limit),
  };
}

async function resolveMusicUrlMetadata(rawInput: string): Promise<{
  title: string;
  artist: string;
  sourceName: string;
  youtubeId?: string;
} | null> {
  const parsed = parseSupportedMusicUrl(rawInput);
  if (!parsed) return null;

  try {
    // 1. YouTube / YouTube Music links via free no-key oEmbed API
    if (parsed.platform === 'youtube' || parsed.platform === 'youtube_music') {
      const oe = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.normalizedUrl)}&format=json`,
        { signal: AbortSignal.timeout(2800) }
      );
      if (oe.ok) {
        const data = (await oe.json()) as any;
        const cleaned = cleanYouTubeMusicTitleAndArtist(data?.title || '', data?.author_name || '');
        if (cleaned.title) {
          return {
            title: cleaned.title,
            artist: cleaned.artist === 'Official Artist' ? '' : cleaned.artist,
            sourceName: parsed.sourceName,
            youtubeId: parsed.videoId,
          };
        }
      }
      return null;
    }

    // 2. Spotify track/album link via free no-key oEmbed API
    if (parsed.platform === 'spotify') {
      const oe = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.normalizedUrl)}`,
        { signal: AbortSignal.timeout(2800) }
      );
      if (oe.ok) {
        const data = (await oe.json()) as any;
        const title = decodeHtmlEntities(data?.title || '').trim();
        const author = decodeHtmlEntities(data?.author_name || '').trim();
        if (title) {
          return { title, artist: author, sourceName: 'Spotify' };
        }
      }
      return null;
    }

    // 3. Deezer direct track lookup API (no key required)
    if (parsed.platform === 'deezer' && parsed.trackId) {
      const dz = await fetch(
        `https://api.deezer.com/track/${encodeURIComponent(parsed.trackId)}`,
        { signal: AbortSignal.timeout(2400) }
      );
      if (dz.ok) {
        const data = (await dz.json()) as any;
        const title = decodeHtmlEntities(data?.title || '').trim();
        const artist = decodeHtmlEntities(data?.artist?.name || '').trim();
        if (title) {
          return { title, artist, sourceName: 'Deezer' };
        }
      }
      return null;
    }

    // 4. Apple Music iTunes lookup by track ID, with slug fallback
    if (parsed.platform === 'apple_music') {
      if (parsed.trackId) {
        const it = await fetch(
          `https://itunes.apple.com/lookup?id=${encodeURIComponent(parsed.trackId)}&entity=song`,
          { signal: AbortSignal.timeout(2400) }
        );
        if (it.ok) {
          const data = (await it.json()) as any;
          const results = Array.isArray(data?.results) ? data.results : [];
          const hit = results.find((r: any) => r?.wrapperType === 'track') || results[0];
          const title = decodeHtmlEntities(hit?.trackName || hit?.collectionName || '').trim();
          const artist = decodeHtmlEntities(hit?.artistName || '').trim();
          if (title) {
            return { title, artist, sourceName: 'Apple Music' };
          }
        }
      }
      if (parsed.slugTitle && parsed.slugTitle.length >= 2) {
        return { title: parsed.slugTitle, artist: '', sourceName: 'Apple Music' };
      }
      return null;
    }

    // 5. JioSaavn verified slug extraction
    if (parsed.platform === 'jiosaavn') {
      if (parsed.slugTitle && parsed.slugTitle.length >= 2) {
        return { title: parsed.slugTitle, artist: '', sourceName: 'JioSaavn' };
      }
      return null;
    }

    // 6. SoundCloud oEmbed with slug fallback
    if (parsed.platform === 'soundcloud') {
      const sc = await fetch(
        `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(parsed.normalizedUrl)}`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (sc.ok) {
        const data = (await sc.json()) as any;
        const rawTitle = decodeHtmlEntities(data?.title || '').trim();
        const author = decodeHtmlEntities(data?.author_name || '').trim();
        if (rawTitle) {
          const parts = rawTitle.split(/\s+by\s+/i);
          const title = parts.length >= 2 ? parts.slice(0, -1).join(' by ').trim() : rawTitle;
          const artist = (parts.length >= 2 ? parts[parts.length - 1].trim() : '') || author;
          return { title: title || rawTitle, artist, sourceName: 'SoundCloud' };
        }
      }
      if (parsed.slugTitle && parsed.slugTitle.length >= 2) {
        return { title: parsed.slugTitle, artist: '', sourceName: 'SoundCloud' };
      }
    }
  } catch {}
  return null;
}

async function fetchWikipediaSongClue(query: string, timeoutMs = 2400): Promise<Array<{ title: string; snippet: string; quotedTitles: string[] }>> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query + ' song')}&utf8=&format=json&srlimit=5`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'NovaMusic/2.0 (contact@novamusic.app)' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as any;
    const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
    return hits.map((h: any) => {
      const snippet = decodeHtmlEntities(String(h?.snippet || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
      const quotedTitles: string[] = [];
      const qMatches = snippet.matchAll(/["“]([^"”]{3,48})["”]/g);
      for (const m of qMatches) {
        const cand = m[1].trim();
        if (cand && !isJunkMusicText(cand, query)) quotedTitles.push(cand);
      }
      return {
        title: String(h?.title || '').replace(/\s*\([^)]*(?:song|film|album)[^)]*\)\s*/gi, '').trim(),
        snippet,
        quotedTitles,
      };
    });
  } catch {
    return [];
  }
}

interface YtmTrackCandidate {
  title: string;
  rawTitle?: string;
  artist: string;
  album: string;
  videoId?: string;
  isCard: boolean;
  isOfficialSong: boolean;
  rankIndex: number;
  views?: number;
}

function parseYtmArtistAndAlbumFromMeta(metaText: string, trackTitle = ''): { artist: string; album: string; views: number } {
  const parts = String(metaText || '')
    .split('•')
    .map((p) => decodeHtmlEntities(p).trim())
    .filter(Boolean);

  let views = 0;
  const meaningful: string[] = [];
  for (const p of parts) {
    if (/^(?:song|video|album|ep|single|episode|artist)$/i.test(p)) continue;
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(p)) continue;
    if (/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+\d+/i.test(p)) continue;
    if (/^(?:19|20)\d{2}$/.test(p)) continue;
    if (/\b(?:views?|plays?|streams?)\b/i.test(p)) {
      views = Math.max(views, parseYouTubeViewCount(p));
      continue;
    }
    meaningful.push(p);
  }

  let parsedAlbum = (meaningful[1] || '').trim();
  const titleNorm = trackTitle ? cleanTitleForLookup(trackTitle) : '';
  const rawArtistSegs = (meaningful[0] || '')
    .replace(/\s+&\s+/g, ', ')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const cleanArtistSegs: string[] = [];
  for (const seg of rawArtistSegs) {
    if (/^(?:19|20)\d{2}$/.test(seg)) continue;
    if (/^\d+(?:\.\d+)?\s*[kmb]?\s*(?:plays?|views?|streams?|listeners?)$/i.test(seg)) continue;
    if (/\s+[-–—]\s+/.test(seg) && titleNorm) {
      const [lhs, rhs] = seg.split(/\s+[-–—]\s+/).map((x) => x.trim());
      if (cleanTitleForLookup(rhs) === titleNorm || cleanTitleForLookup(lhs) === titleNorm) {
        if (!parsedAlbum && lhs && cleanTitleForLookup(lhs) !== titleNorm) parsedAlbum = lhs;
        continue;
      }
    }
    if (titleNorm && cleanTitleForLookup(seg) === titleNorm) continue;
    cleanArtistSegs.push(seg);
  }

  let artist = cleanArtistSegs.join(', ').replace(/\s+/g, ' ').trim();
  if (isCorporateOrMovieArtistNoise(artist)) artist = '';
  return { artist: dedupeArtistString(artist), album: parsedAlbum, views };
}

async function searchYouTubeMusicCatalog(query: string, timeoutMs = 1100): Promise<YtmTrackCandidate[]> {
  const cleanQ = String(query || '').trim();
  if (!cleanQ || Date.now() < ytMusicBlockedUntil) return [];
  const effectiveTimeout = Math.min(timeoutMs, 1100);
  const looksIndian =
    /[\u0900-\u0D7F]|\b(?:tum|hum|mein|tera|tere|teri|mera|meri|mere|dil|pyar|ishq|yaar|sapno|aankhon|ankhon|dekha|barse|gallan|daman|kantara|ddlj|kesariya|channa|laila|hone|laga|hoon|jaane|jeene|halke|bol|oo|antava|piya|tajdar|haram|shayad|naseeb|haseena|hungama|bachna|haseeno|mohabbat|zindagi|raat|subah|sanam|khuda|rabba|yaad|saath|bollywood|punjabi|haryanvi|hindi|bhojpuri|tamil|telugu|kannada|malayalam)\b/i.test(
      cleanQ
    );
  const gl = looksIndian ? 'IN' : 'US';

  const runYtmReq = async (params?: string) => {
    try {
      const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
        },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240724.00.00', hl: 'en', gl } },
          query: cleanQ,
          ...(params ? { params } : {}),
        }),
        signal: AbortSignal.timeout(effectiveTimeout),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  // Run both the strict "Songs" shelf and the "Top Result" card shelf in parallel
  const [songsData, allData] = await Promise.all([
    runYtmReq('EgWKAQIIAWoMEAMQBBAJEAoQBRAV'),
    runYtmReq(undefined),
  ]);
  if (!songsData && !allData) {
    ytMusicBlockedUntil = Date.now() + 300_000;
    return [];
  }

  const out: YtmTrackCandidate[] = [];
  const collectTabs = (data: any, officialSongsShelf: boolean) => {
    const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const sec of tabs) {
      if (sec?.musicCardShelfRenderer) {
        const card = sec.musicCardShelfRenderer;
        const cardTitleRaw = card.title?.runs?.map((r: any) => r?.text || '').join('').trim() || '';
        const cardSubRaw = card.subtitle?.runs?.map((r: any) => r?.text || '').join('').trim() || '';
        const isNonSongCard = /^(?:album|episode|podcast|artist|playlist|channel|profile)\s*•/i.test(cardSubRaw);
        if (cardTitleRaw && !isNonSongCard) {
          const parsedMeta = parseYtmArtistAndAlbumFromMeta(cardSubRaw, cardTitleRaw);
          const ytClean = cleanYouTubeMusicTitleAndArtist(cardTitleRaw, parsedMeta.artist);
          const finalArtist = parsedMeta.artist || (ytClean.artist !== 'Official Artist' ? ytClean.artist : '');
          const finalTitle = stripFeaturedCredits(ytClean.title || cardTitleRaw);
          if (finalTitle && finalArtist && !isJunkMusicText(finalTitle, cleanQ) && !isFakeCompilationOrBootleg(finalTitle, finalArtist, parsedMeta.album, cleanQ)) {
            out.push({
              title: finalTitle,
              rawTitle: decodeHtmlEntities(cardTitleRaw),
              artist: finalArtist,
              album: parsedMeta.album,
              isCard: true,
              isOfficialSong: /^song\s*•/i.test(cardSubRaw),
              rankIndex: out.length,
              views: parsedMeta.views,
            });
          }
        }
      }

      if (sec?.musicShelfRenderer) {
        const shelfTitle = sec.musicShelfRenderer.title?.runs?.map((r: any) => r?.text || '').join('').trim() || '';
        const isSongsShelf = officialSongsShelf || /^songs?$/i.test(shelfTitle);
        const maxItems = isSongsShelf ? 6 : 3;
        for (const it of (sec.musicShelfRenderer.contents || []).slice(0, maxItems)) {
          const item = it?.musicResponsiveListItemRenderer;
          if (!item) continue;
          const cols = (item.flexColumns || []).map(
            (f: any) => f?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.map((r: any) => r?.text || '').join('').trim() || ''
          );
          const rawT = cols[0] || '';
          const rawM = cols[1] || '';
          if (!rawT || !rawM || /^(?:episode|podcast|album|playlist|artist|channel)\s*•/i.test(rawM)) continue;
          const parsedMeta = parseYtmArtistAndAlbumFromMeta(rawM, rawT);
          const cleanT = stripFeaturedCredits(
            decodeHtmlEntities(rawT)
              .replace(/[\(\[]\s*from\s+["'][^"']+["']\s*[\)\]]/gi, '')
              .replace(/\s+/g, ' ')
              .trim()
          );
          const finalTitle = stripFeaturedCredits(isSongsShelf ? cleanT : cleanYouTubeMusicTitleAndArtist(cleanT, parsedMeta.artist).title);
          const finalArtist = parsedMeta.artist;
          if (!finalTitle || !finalArtist) continue;
          if (isJunkMusicText(finalTitle, cleanQ) || isJunkMusicText(finalArtist, cleanQ)) continue;
          if (isFakeCompilationOrBootleg(finalTitle, finalArtist, parsedMeta.album, cleanQ)) continue;
          out.push({
            title: finalTitle,
            rawTitle: decodeHtmlEntities(rawT),
            artist: finalArtist,
            album: parsedMeta.album,
            videoId: item.playlistItemData?.videoId || undefined,
            isCard: false,
            isOfficialSong: isSongsShelf,
            rankIndex: out.length,
            views: parsedMeta.views,
          });
        }
      }
    }
  };

  if (songsData) collectTabs(songsData, true);
  if (allData) collectTabs(allData, false);
  return out;
}

interface RawYtLyricHit {
  videoId: string;
  rawTitle: string;
  channel: string;
  snippet: string;
  verifiedChannel: boolean;
  views: string;
  viewCount: number;
  durationSeconds: number;
  pos: number;
}

async function searchYouTubeLyricRawVideos(query: string, limit = 8, isLyricMode = false): Promise<RawYtLyricHit[]> {
  try {
    const isCrossoverQuery = Boolean(extractCrossoverOperands(query));
    const searchQuery = isCrossoverQuery || /\blyrics?\b/i.test(query)
      ? query
      : isLyricMode
      ? `${query} lyrics`
      : `${query} song`;
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
    const html = await fetchYouTubeHtml(url, 1600);
    const match = html.match(/var ytInitialData = ({.*?});<\/script>/) || html.match(/ytInitialData\s*=\s*({.*?});/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const sectionList = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const hits: RawYtLyricHit[] = [];

    for (const sec of sectionList) {
      for (const c of sec?.itemSectionRenderer?.contents || []) {
        const v = c.videoRenderer;
        if (!v || !v.videoId || !v.title?.runs?.[0]?.text) continue;
        const rawTitle = decodeHtmlEntities(v.title.runs[0].text);
        const channel = decodeHtmlEntities(v.ownerText?.runs?.[0]?.text || '');
        const snippet = decodeHtmlEntities(
          (v.detailedMetadataSnippets?.[0]?.snippetText?.runs || []).map((r: any) => r?.text || '').join('')
        );
        const verifiedChannel = Array.isArray(v.ownerBadges) && v.ownerBadges.length > 0;
        const durationText = v.lengthText?.simpleText || '';
        const views = v.viewCountText?.simpleText || '';

        const allowCrossoverOrEdit = isExplicitCrossoverOrEditQuery(query);
        let durSec = 210;
        if (durationText) {
          const parts = durationText.split(':').map((p: string) => parseInt(p, 10));
          if (parts.length === 2) durSec = parts[0] * 60 + parts[1];
          else if (parts.length === 3) durSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
          if (durSec < (allowCrossoverOrEdit ? 35 : 60) || durSec > 660) continue;
        }

        // Skip covers/karaoke/compilations/mixtapes/bootlegs while keeping authentic music videos, lyric videos, and explicit crossovers
        if (
          /\b(?:cover|karaoke|tribute|reaction|8d|nightcore|chipmunk|parody|ringtone|instrumental|tutorial|piano\s*cover|guitar\s*cover|guitar\s*tabs|jhankar|lankybox|roblox|deep\s*house|top\s*\d+|best\s+of|jukebox|non\s*stop|mixtape|playlist|songs?\s+like|ai\s*cover|1\s*hour|hour\s*mix|incident\s+soundtrack|type\s+beat)\b/i.test(
            rawTitle
          ) &&
          !/\b(?:cover|karaoke|slowed|reverb|remix|mashup|instrumental|jhankar|jukebox|playlist)\b/i.test(query)
        ) {
          continue;
        }
        if (
          !allowCrossoverOrEdit &&
          /\b(?:slowed|reverb|sped\s*up|speed\s*up|mashup)\b/i.test(rawTitle) &&
          !/\b(?:slowed|reverb|sped\s*up|speed\s*up|mashup)\b/i.test(query)
        ) {
          continue;
        }

        if (isEmojiOrStylizedSpamCandidate(rawTitle, channel)) continue;

        hits.push({
          videoId: v.videoId,
          rawTitle,
          channel,
          snippet,
          verifiedChannel,
          views,
          viewCount: parseYouTubeViewCount(views),
          durationSeconds: durSec,
          pos: hits.length,
        });
        if (hits.length >= limit) break;
      }
      if (hits.length >= limit) break;
    }
    return hits;
  } catch {
    return [];
  }
}

function extractYouTubeSeedPairs(hit: RawYtLyricHit): Array<{ title: string; artist: string; isExactChannelMatch: boolean }> {
  const out: Array<{ title: string; artist: string; isExactChannelMatch: boolean }> = [];
  const stripPromoNoise = (v: string) =>
    String(v || '')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\b(?:bit\.ly|goo\.gl|amzn\.to|youtu\.be)\/\S+/gi, ' ')
      .replace(/\b(?:gaana|wynk|jiosaavn|spotify|apple\s+music)\s*[-:]?\s*$/gi, ' ')
      .replace(/\.{3,}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const sanitizedRawTitle = stripPromoNoise(hit.rawTitle);
  const primary = cleanYouTubeMusicTitleAndArtist(sanitizedRawTitle, hit.channel);
  const chanClean = hit.channel.replace(/\s*-\s*Topic$|\bOfficial\b|\bVEVO\b/gi, '').trim();
  const chanIsLabelOrLyricUploader =
    !chanClean ||
    /\b(?:lyrics?|lyric\s*video|music|harmoni|vibe|heyday|records?|t-series|sony|zee|saregama|yrf|tips|universal|warner|channel|hombale|lyrical|7clouds)\b/i.test(
      chanClean
    );

  if (primary.title && primary.artist && primary.artist !== 'Official Artist') {
    out.push({
      title: stripPromoNoise(primary.title),
      artist: dedupeArtistString(stripPromoNoise(primary.artist)),
      isExactChannelMatch:
        !chanIsLabelOrLyricUploader && normalizeForComparison(primary.artist).includes(normalizeForComparison(chanClean)),
    });
  }

  // Extract explicit "Song : <Title>" / "Singer : <Artist>" from YouTube description metadata snippet!
  if (hit.snippet) {
    const songLine = hit.snippet.match(/\bSong\s*[:\-]\s*([^|\n•,]+?)(?=\s*(?:Album|Movie|Film|Singer|Artist|Lyrics|Music|Starring|$))/i);
    const singerLine = hit.snippet.match(/\b(?:Singer|Singers|Artist|Artists)\s*[:\-]\s*([^|\n•]+?)(?=\s*(?:Album|Movie|Lyrics|Music|Starring|Label|$))/i);
    if (songLine?.[1]) {
      const sTitle = stripPromoNoise(decodeHtmlEntities(songLine[1]));
      const sArtist = singerLine?.[1]
        ? dedupeArtistString(stripPromoNoise(decodeHtmlEntities(singerLine[1])))
        : primary.artist !== 'Official Artist'
        ? stripPromoNoise(primary.artist)
        : '';
      if (sTitle && !isJunkMusicText(sTitle, '')) {
        out.push({ title: sTitle, artist: sArtist, isExactChannelMatch: false });
      }
    }
  }

  // Parse pipe-separated Indian movie titles: "Tip Tip Barsa Paani 4K | Akshay Kumar, Raveena Tandon | Mohra(1994) | Udit Narayan"
  if (sanitizedRawTitle.includes('|')) {
    const pipeSegs = sanitizedRawTitle
      .split('|')
      .map((s) =>
        stripPromoNoise(
          s.replace(/[\(\[]\s*(?:official\s*(?:music\s*|lyric\s*)?video|official\s*audio|full\s*(?:video|song)|lyric(?:s|al)?(?:\s*video)?|audio|hd|4k|8k|remastered|\d{4})\s*[\)\]]/gi, '')
            .replace(/\b(?:4k|8k|hd|full\s*video\s*song|full\s*song|superhit\s*song|old\s*hindi\s*songs?)\b/gi, '')
        )
      )
      .filter(Boolean);
    if (pipeSegs.length >= 2) {
      const segTitle = cleanYouTubeMusicTitleAndArtist(pipeSegs[0], '').title || pipeSegs[0];
      const singerSeg = pipeSegs.slice(1).find(
        (seg) =>
          seg.length >= 3 &&
          seg.length <= 50 &&
          !isCorporateOrMovieArtistNoise(seg, segTitle) &&
          !KNOWN_MOVIE_TITLE_ALLOWLIST.has(normalizeForComparison(seg)) &&
          !/\b(?:akshay|raveena|shahrukh|shah\s*rukh|salman|amir|aamir|hrithik|ranbir|ranveer|alia|deepika|kajol|katrina|kareena|priyanka|madhuri|govinda|allu\s*arjun|prabhas)\b/i.test(seg) &&
          !/^(?:mohra|animal|rockstar|aashiqui|shershaah|kabir\s*singh|ddlj|pushpa|rrr|kantara|3\s*idiots|ramaiya\s*vastavaiya|laila\s*majnu|tiger\s*zinda\s*hai|ajab\s*prem\s*ki\s*ghazab\s*kahani)/i.test(seg)
      );
      if (segTitle) {
        out.push({
          title: segTitle,
          artist: singerSeg ? dedupeArtistString(singerSeg) : primary.artist !== 'Official Artist' ? stripPromoNoise(primary.artist) : '',
          isExactChannelMatch: false,
        });
      }
    }
  }

  // Test clean "Artist - Title" ONLY when primary didn't already capture it cleanly (avoid flooding reversed Title|Artist junk seeds!)
  const normalizedTitle = sanitizedRawTitle
    .replace(/\s+[–—•]\s+/g, ' - ')
    .replace(/[\(\[]\s*(?:official\s*(?:music\s*|lyric\s*)?video|official\s*audio|full\s*(?:video|song)|lyric(?:s|al)?(?:\s*video)?|audio|hd|4k).*?[\)\]]/gi, '')
    .split('|')[0]
    .trim();
  if (normalizedTitle.includes(' - ')) {
    const parts = normalizedTitle.split(' - ').map((s) => stripPromoNoise(s)).filter(Boolean);
    if (parts.length >= 2 && out.length === 0) {
      const a = parts[0];
      const b = parts.slice(1).join(' - ');
      if (a.length <= 48 && b.length <= 48 && !isCorporateOrMovieArtistNoise(a) && !isCorporateOrMovieArtistNoise(b)) {
        out.push({ title: b, artist: dedupeArtistString(a), isExactChannelMatch: false });
      }
    }
  } else if (chanClean && !chanIsLabelOrLyricUploader && primary.title) {
    out.push({
      title: stripPromoNoise(primary.title),
      artist: dedupeArtistString(chanClean),
      isExactChannelMatch: true,
    });
  }

  // Always allow title-only fallback for verified label music videos
  if ((hit.verifiedChannel || hit.viewCount >= 500_000) && primary.title) {
    out.push({
      title: stripPromoNoise(primary.title),
      artist: primary.artist !== 'Official Artist' ? stripPromoNoise(primary.artist) : '',
      isExactChannelMatch: false,
    });
  }

  const seen = new Set<string>();
  return out
    .filter((p) => {
      if (!p.title || p.title.length > 65 || /https?:\/\/|bit\.ly/i.test(`${p.title} ${p.artist}`)) return false;
      const key = `${normalizeForComparison(p.title)}:::${normalizeForComparison(p.artist)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 2);
}

function normalizeLyricLineForMatch(raw: string): string {
  return normalizeForComparison(raw)
    .replace(/\b(?:o+h+|o+o+h+)\b/g, 'oh')
    .replace(/\b(?:a+h+|a+a+h+)\b/g, 'ah')
    .replace(/\b(?:y+e+a+h+|y+a+h+)\b/g, 'yeah')
    .replace(/\bi\s*m\b/g, 'i am')
    .replace(/\bim\b/g, 'i am')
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

function measureLyricMatchQuality(lyricsText: string, cleanQuery: string): { ratio: number; exactSubstring: boolean; snippet?: string } {
  return measureLyricMatchQualityStrict(lyricsText, cleanQuery);
}

function extractExplicitMovieClue(rawQuery: string): string {
  const strict = extractExplicitMovieClueStrict(rawQuery);
  if (strict) return strict;
  const m =
    rawQuery.match(/(?:from|of|in)\s+(?:the\s+)?(?:movie|film|series|show)\s+([a-z0-9\s&']+?)(?=\s+(?:by|feat|singer|arijit|shreya|pritam|song|track|lyrics|$)|\s*$)/i) ||
    rawQuery.match(/(?:^|\s)(?:movie|film)\s+([a-z0-9\s&']+?)(?=\s+(?:by|feat|singer|arijit|shreya|pritam|song|track|lyrics|$)|\s*$)/i);
  const candidate = (m?.[1] || '').replace(/\b(?:song|songs|track|music|lyrics)\b/gi, '').replace(/\s+/g, ' ').trim();
  return candidate.length >= 3 ? normalizeForComparison(candidate) : '';
}

function hasYouTubeSnippetContentMatch(hit: RawYtLyricHit | undefined, cleanQuery: string): boolean {
  if (!hit) return false;
  const contentTokens = extractContentTokens(cleanQuery);
  if (contentTokens.length === 0) return false;
  const hay = normalizeTextForMatch(`${hit.rawTitle} ${hit.snippet}`);
  if (!hay) return false;
  const qNorm = normalizeTextForMatch(cleanQuery);
  if (qNorm.length >= 10 && hay.includes(qNorm)) return true;

  const hayTokens = hay.split(' ').filter((w) => w.length >= 2);
  let matched = 0;
  for (const ct of contentTokens) {
    if (hayTokens.some((ht) => ht === ct || tokenFuzzySim(ct, ht) >= 0.85)) {
      matched++;
    }
  }
  const minNeeded = Math.min(contentTokens.length, Math.max(2, Math.ceil(contentTokens.length * 0.58)));
  return matched >= minNeeded;
}

async function identifySongCluesWithGemini(
  rawQuery: string,
  cleanQuery: string,
  timeoutMs = 3400
): Promise<{
  identified: boolean;
  confidence: number;
  isMovieQuery: boolean;
  candidates: Array<{ title: string; artist: string; albumOrMovie?: string; releaseYear?: string }>;
  explanation?: string;
} | null> {
  if (!ai || Date.now() < geminiQuotaExhaustedUntil) return null;
  const target = (cleanQuery || rawQuery).trim();
  if (!target || target.length < 3) return null;

  try {
    const aiCall = (ai.interactions as any).create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'You are a high-precision music identification engine covering all decades from 1950s classics to modern hits. Return canonical original studio artists; never hallucinate on gibberish or broad playlist prompts.',
      input: `Identify the exact real officially released song for this user input.
User input: "${rawQuery.slice(0, 400)}"
Cleaned query: "${cleanQuery.slice(0, 400)}"

Rules:
1. Handle 1960s/1970s/1980s/1990s/2000s classics AND modern hits across Hindi/Bollywood, English, Punjabi, Haryanvi, Ghazal, Sufi, Tamil, Telugu, Spanish, Korean, Japanese (including Devanagari/Hinglish/romanized lyrics).
2. Recognize partial lyrics, mondegreens/misheard lyrics, phonetic spellings, movie/actor/scene/anime/game clues, and humming syllables.
3. For classic 70s/80s/90s/00s songs (e.g. Kumar Sanu, Udit Narayan, Alka Yagnik, Kishore Kumar, Mohammed Rafi, Lata Mangeshkar, Asha Bhosle, Jagjit Singh, Backstreet Boys, Nirvana, Celine Dion, Oasis, George Michael), return the ORIGINAL iconic studio artist, film/album, and release year — NOT 2018+ remakes unless the user explicitly asked for a remake/remix!
4. If the user asks for an entire movie soundtrack ("animal movie", "mohra songs", "90s movie ddlj songs"), set isMovieQuery=true and list lead songs.
5. CRITICAL: If the input is a broad playlist/category prompt ("90s sad songs", "best of kumar sanu"), OR nonsense, gibberish, random unrelated words, or you are NOT confident it refers to a specific real song, set identified=false, confidence=0, and candidates=[]. NEVER invent or guess a random song!`,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            identified: { type: 'boolean' },
            confidence: { type: 'number' },
            isMovieQuery: { type: 'boolean' },
            explanation: { type: 'string' },
            candidates: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  artist: { type: 'string' },
                  albumOrMovie: { type: 'string' },
                  releaseYear: { type: 'string' },
                  matchedLyricHint: { type: 'string' },
                },
                required: ['title', 'artist'],
              },
            },
          },
          required: ['identified', 'confidence', 'isMovieQuery', 'candidates'],
        },
      },
    });

    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
    const response = await Promise.race([aiCall, timeout]);
    const rawOut = response ? String((response as any).output_text ?? (response as any).text ?? '').trim() : '';
    if (!rawOut) return null;
    const parsed = JSON.parse(rawOut);
    const candidates = Array.isArray(parsed?.candidates)
      ? parsed.candidates
          .filter((c: any) => c?.title && c?.artist)
          .slice(0, 4)
          .map((c: any) => ({
            title: String(c.title).trim(),
            artist: dedupeArtistString(String(c.artist).trim()),
            albumOrMovie: c.albumOrMovie ? String(c.albumOrMovie).trim() : undefined,
            releaseYear: c.releaseYear ? String(c.releaseYear).slice(0, 4) : undefined,
            matchedLyricHint: c.matchedLyricHint ? String(c.matchedLyricHint).trim().slice(0, 140) : undefined,
          }))
      : [];

    return {
      identified: Boolean(parsed?.identified) && candidates.length > 0,
      confidence: typeof parsed?.confidence === 'number' ? parsed.confidence : 0,
      isMovieQuery: Boolean(parsed?.isMovieQuery),
      candidates,
      explanation: parsed?.explanation ? String(parsed.explanation).trim() : undefined,
    };
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
      geminiQuotaExhaustedUntil = Date.now() + 900000;
    }
    return null;
  }
}

function scoreDetectionCandidate(params: {
  title: string;
  artist: string;
  album?: string;
  releaseYear?: string;
  lyricsText?: string;
  lyricBoost?: { ratio: number; exactSubstring: boolean };
  ytSnippetMatched?: boolean;
  geminiConfidence?: number;
  rawQuery: string;
  cleanQuery: string;
  playCount?: number;
  deezerRank?: number;
  popularity?: number;
  itunesPos?: number;
  ytPos?: number;
  ytViews?: number;
  ytmPos?: number;
  ytmIsCard?: boolean;
  ytmOfficialSong?: boolean;
  hasRegistry?: boolean;
  exactTitleExistsElsewhere?: boolean;
  unrequestedFeatVariant?: boolean;
}): number {
  const {
    title,
    artist,
    album = '',
    releaseYear = '',
    lyricsText = '',
    lyricBoost,
    ytSnippetMatched = false,
    geminiConfidence = 0,
    rawQuery,
    cleanQuery,
    playCount = 0,
    deezerRank = 0,
    popularity = 0,
    itunesPos,
    ytPos,
    ytViews = 0,
    ytmPos,
    ytmIsCard = false,
    ytmOfficialSong = false,
    hasRegistry = false,
    exactTitleExistsElsewhere = false,
    unrequestedFeatVariant = false,
  } = params;
  if (!title || !artist) return -9999;
  if (isEmojiOrStylizedSpamCandidate(title, artist)) return -6000;
  if (isTributeOrImpostorArtist(artist, rawQuery)) return -5500;
  if (isJunkMusicText(title, rawQuery, artist) || isJunkMusicText(artist, rawQuery)) return -5000;
  if (isFakeCompilationOrBootleg(title, artist, album, rawQuery)) return -5000;

  const effRank = normalizeEffectiveDeezerRank(deezerRank || (playCount === 0 && popularity > 0 ? popularity : 0));
  const effPlays = playCount > 0 ? playCount : deezerRank === 0 && popularity > 0 && popularity !== 100000 ? popularity : 0;

  if (isArtistNameStuffedImpostor(title, artist, effPlays, effRank)) return -4500;

  const qNorm = normalizeForComparison(cleanQuery || rawQuery);
  const coreTitle = extractCoreSongTitle(title);
  const lookupTitle = cleanTitleForLookup(title);
  const lookupQuery = cleanTitleForLookup(cleanQuery || rawQuery);
  const normArtist = normalizeForComparison(artist);
  const normAlbum = normalizeForComparison(album);
  if (!coreTitle) return -9999;

  const qTokensCount = qNorm.split(' ').filter(Boolean).length;
  const isLyricStyleQuery = qTokensCount >= 4;
  const explicitCrossoverOrEdit = isExplicitCrossoverOrEditQuery(rawQuery);
  const crossoverOps = extractCrossoverOperands(cleanQuery || rawQuery);
  const eraIntent = detectEraIntent(rawQuery);
  const wantsOriginalVersion = eraIntent.wantsOriginalVersion;
  const wantsClassicEra = eraIntent.wantsClassicEra;
  const isCanonicalArtistHit = matchesCanonicalOriginalArtist(title, artist, album);
  const isClassicOriginalHit = wantsOriginalVersion && matchesCanonicalClassicOriginal(title, artist, album);
  const isEraClassicArtist = isEraAuthenticArtist(artist);
  const effectivePop = Math.max(effPlays, effRank, ytViews >= 1_000_000 ? 600000 : 0);

  let score = 0;
  if (isCorporateOrMovieArtistNoise(artist, title, album)) {
    score -= 1400;
  }
  if (artist.split(',').length >= 5 && !isCanonicalArtistHit && effPlays < 200_000 && effRank < 120_000) {
    score -= 2200;
  }

  // Explicit movie/film constraint
  const explicitMovie = extractExplicitMovieClue(rawQuery);
  if (explicitMovie) {
    const combinedAlbumTitle = `${normAlbum} ${normalizeForComparison(title)}`.trim();
    if (normAlbum === explicitMovie || combinedAlbumTitle.includes(explicitMovie)) {
      score += 2100;
    } else if (normAlbum.length >= 3) {
      score -= 1600;
    }
  }

  // Evaluate lyrics strictly BEFORE weighting rank bonuses
  const lyrEval =
    lyricBoost ||
    (lyricsText ? measureLyricMatchQuality(lyricsText, cleanQuery || rawQuery) : { ratio: 0, exactSubstring: false });

  // Grounding check: ensure the query actually relates to title, artist, album, lyrics, snippet, or verified clue
  const ground = hasGroundedQueryRelationship({
    title,
    artist,
    album,
    rawQuery,
    cleanQuery,
    lyricBoost: lyrEval,
    ytSnippetMatched,
    geminiGrounded: geminiConfidence >= 0.72,
    explicitMovie,
  });

  // Literal indie lookalike defense: ONLY punish zero/low-pop non-YTM obscure uploads on 4+ word queries!
  const hasRealCatalogAuthority =
    hasRegistry ||
    isCanonicalArtistHit ||
    effPlays >= 100_000 ||
    (effPlays === 0 && effRank >= 120_000) ||
    (effPlays >= 50_000 && effRank >= 120_000) ||
    (typeof ytmPos === 'number' && ytmPos <= 2 && (ytmIsCard || ytmOfficialSong)) ||
    ytViews >= 500_000;

  const isLiteralIndieLookalike =
    isLyricStyleQuery &&
    !crossoverOps &&
    !hasRealCatalogAuthority &&
    !(lyrEval.exactSubstring || lyrEval.ratio >= 0.72) &&
    (coreTitle === qNorm || (lookupQuery && lookupTitle === lookupQuery) || phraseTokenCoverage(qNorm, coreTitle) >= 0.75);

  if (isLiteralIndieLookalike) {
    score -= 1500;
  }

  // Title matching — use title equivalence ("spectre"=="The Spectre", "badboy"=="Bad Boy", "zara zara bahekta hai"=="Zara Zara")
  const aliasMatched = Boolean(lookupQuery && canonicalClassicTitleKey(title) === canonicalClassicTitleKey(cleanQuery || rawQuery));
  const exactTitleMatch =
    areTitleEquivalent(coreTitle, qNorm) ||
    (Boolean(lookupQuery) && areTitleEquivalent(lookupTitle, lookupQuery)) ||
    aliasMatched;
  if (exactTitleMatch) {
    score += isLiteralIndieLookalike ? 180 : 1950;
  } else {
    const titleSim = wordFuzzySimilarity(qNorm, coreTitle);
    const titleCov = phraseTokenCoverage(qNorm, coreTitle);
    const revTitleCov = phraseTokenCoverage(coreTitle, qNorm);
    if (titleSim >= 0.85) {
      score += isLiteralIndieLookalike ? 160 : 1450;
    }
    const rawCovBoost = Math.round(titleCov * 900 + revTitleCov * 400);
    if (isLyricStyleQuery && !hasRealCatalogAuthority && !crossoverOps) {
      score += Math.min(200, rawCovBoost);
    } else {
      score += rawCovBoost;
    }
  }

  // Short-query exact-title shield ("dilruba" -> exact "Dilruba" beats partial "Dilruba Dilnasheen")
  if (!explicitCrossoverOrEdit && qTokensCount <= 2 && exactTitleExistsElsewhere) {
    if (exactTitleMatch && !extractTrackVariantTag(title)) {
      score += 2200;
    } else if (!exactTitleMatch && phraseTokenCoverage(qNorm, coreTitle) >= 0.7) {
      score -= 2400;
    }
  }

  // Crossover operand boost / half-match penalty ("sajan sajan x batman")
  if (crossoverOps) {
    const combNorm = `${coreTitle} ${normArtist}`.trim();
    const leftCov = phraseTokenCoverage(crossoverOps.left, combNorm);
    const rightCov = phraseTokenCoverage(crossoverOps.right, combNorm);
    if (leftCov >= 0.72 && rightCov >= 0.72) {
      score += 3400;
    } else {
      score -= 1800;
    }
  }

  // Dual title + artist/album match across query tokens
  const isObscureSelfTitledSpam =
    !explicitCrossoverOrEdit &&
    coreTitle.length >= 4 &&
    areTitleEquivalent(coreTitle, normArtist) &&
    effPlays < 100_000 &&
    effRank < 300_000 &&
    !isCanonicalArtistHit &&
    !hasRegistry;
  const combinedCov = phraseTokenCoverage(qNorm, `${coreTitle} ${normArtist}`);
  const titleCovStrict = phraseTokenCoverage(qNorm, coreTitle);
  const artistCovStrict = phraseTokenCoverage(qNorm, normArtist);
  const revTitleStrict = phraseTokenCoverage(coreTitle, qNorm);
  const albumMatchInQuery = normAlbum ? phraseTokenCoverage(normAlbum, qNorm) >= 0.65 : false;
  if (!isObscureSelfTitledSpam) {
    if (titleCovStrict >= 0.45 && artistCovStrict >= 0.4) {
      score += 1350;
    } else if (revTitleStrict >= 0.72 && (artistCovStrict >= 0.35 || albumMatchInQuery)) {
      score += 1350;
    }
    if (revTitleStrict >= 0.92 && (artistCovStrict >= 0.35 || albumMatchInQuery)) {
      score += 1100;
    }
  }
  score += isLyricStyleQuery && !hasRealCatalogAuthority && !crossoverOps ? Math.round(combinedCov * 250) : Math.round(combinedCov * 650);

  // Guard against album-title hijack on exact-song queries ("dynasty" -> Kiss's album "Dynasty" track shouldn't beat MIIA's song "Dynasty")
  if (
    !explicitMovie &&
    !explicitCrossoverOrEdit &&
    exactTitleExistsElsewhere &&
    !exactTitleMatch &&
    titleCovStrict === 0 &&
    revTitleStrict === 0 &&
    artistCovStrict === 0 &&
    albumMatchInQuery
  ) {
    score -= 2600;
  }

  // Crush titleless artist-only minor matches when exact title exists ("Uçmamam Ki Neyleyim | Dilruba" on "dilruba")
  if (
    !explicitCrossoverOrEdit &&
    qTokensCount <= 2 &&
    exactTitleExistsElsewhere &&
    titleCovStrict === 0 &&
    revTitleStrict === 0 &&
    !areTitleEquivalent(coreTitle, qNorm) &&
    !hasRealCatalogAuthority
  ) {
    return -4200;
  }

  // Penalize dual song+artist query mismatch ("badboy badshah" -> penalize "Bad boy | Marwa Loud" & "BADBOY | Prem Dhillon")
  if (
    !explicitCrossoverOrEdit &&
    !explicitMovie &&
    !areTitleEquivalent(coreTitle, qNorm) &&
    qTokensCount >= 2 &&
    revTitleStrict >= 0.72 &&
    titleCovStrict < 0.85 &&
    artistCovStrict === 0 &&
    !albumMatchInQuery
  ) {
    score -= 2600;
  }

  // Verified LRCLIB lyric match — do NOT let a different song's chorus/snippet override a real 1–5 word exact song-title hit
  const explicitLyricCue = /\b(?:lyrics?|chorus|verse|goes\s+like)\b/i.test(rawQuery);
  const suppressLyricOverrideOnShortTitle =
    (!isLyricStyleQuery && exactTitleMatch) ||
    (qTokensCount <= 5 && !explicitLyricCue && exactTitleExistsElsewhere && !exactTitleMatch);
  if (lyrEval.exactSubstring) {
    score += suppressLyricOverrideOnShortTitle ? 180 : 3900;
  } else if (lyrEval.ratio >= 0.66) {
    score += suppressLyricOverrideOnShortTitle ? 120 : Math.round(lyrEval.ratio * 2500);
  }

  if (ytSnippetMatched) {
    score += suppressLyricOverrideOnShortTitle ? 180 : 1350;
  }
  if (geminiConfidence >= 0.72) {
    score += Math.round(geminiConfidence * 1900);
  }

  // Anti-fake guardrail: If ZERO grounded relation connects this query to the candidate, cap rank bonuses harshly!
  if (!ground.grounded) {
    return Math.min(180, Math.round(score * 0.2));
  }

  // Grounded rank bonuses from real music engines
  if (typeof ytmPos === 'number' && ytmPos >= 0) {
    const canTrustYtm = ground.directTitleHit || ground.directComboHit || ground.hasLyricProof || geminiConfidence >= 0.72;
    if (canTrustYtm) {
      score += Math.max(550, 1450 - ytmPos * 200);
      if (ytmIsCard) score += 450;
      if (ytmOfficialSong) score += 500;
    } else {
      score += Math.max(100, 350 - ytmPos * 60);
    }
  }

  if (typeof ytPos === 'number' && ytPos >= 0) {
    const trustYt = ytSnippetMatched || ground.directTitleHit || ground.directComboHit || ground.hasLyricProof;
    score += trustYt ? Math.max(300, 1200 - ytPos * 200) : Math.max(50, 250 - ytPos * 50);
  }
  if (ytViews >= 1_000_000 && (ground.directTitleHit || ground.directComboHit || ground.hasLyricProof || ytSnippetMatched || geminiConfidence >= 0.72)) {
    score += Math.min(950, Math.floor(Math.log10(ytViews) * 110));
  }

  if (typeof itunesPos === 'number' && itunesPos >= 0 && !isLiteralIndieLookalike) {
    score += Math.max(200, 950 - itunesPos * 140);
  }

  if (hasRegistry) score += 1100;
  if (isCanonicalArtistHit) score += effRank >= 500_000 || effPlays >= 1_000_000 ? 2250 : 1600;
  if (isClassicOriginalHit) score += 2800;

  // Unified logarithmic + tiered popularity score (penalizes <15k plays & rank=100k spam; elevates 5M-100M originals!)
  score += computeCatalogPopularityScore({
    playCount: effPlays,
    deezerRank: effRank,
    ytViews,
    sourceCount: effectivePop >= 120000 ? 2 : 1,
    hasRegistry,
    isCanonicalArtist: isCanonicalArtistHit,
    isClassicOrig: isClassicOriginalHit,
    ytmPos,
  });

  if (exactTitleExistsElsewhere && effPlays > 0 && effPlays < 5_000 && !isCanonicalArtistHit && !hasRegistry) {
    score -= 1400;
  }

  // Penalize self-titled obscure/zero-play spam ("Thunderstruck | Thunderstruck [p:0]")
  if (
    !explicitCrossoverOrEdit &&
    coreTitle.length >= 4 &&
    areTitleEquivalent(coreTitle, normArtist) &&
    effPlays < 100_000 &&
    effRank < 300_000 &&
    !isCanonicalArtistHit &&
    !hasRegistry
  ) {
    score -= 2800;
  }

  // Prefer solo original studio masters over unrequested guest-remix "(with Justin Bieber)" / "(feat. ZAYN)" variants
  if (unrequestedFeatVariant || hasUnrequestedFeatVariant(title, rawQuery)) {
    score -= effPlays === 0 ? 1800 : 1100;
  }

  // Prefer canonical original studio versions over alternates/acoustic/reloaded/phonk/regional/film versions unless explicitly asked or artist-matched studio remix
  const variantTag = extractTrackVariantTag(title);
  const allowNamedStudioEdition = shouldAllowStudioRemixEdition(title, artist, album, rawQuery);
  const artistMatchedInQuery = Boolean(artist && queryExplicitlyNamesArtist(rawQuery, artist, coreTitle));
  if (allowNamedStudioEdition || (variantTag && artistMatchedInQuery)) {
    score += 1200;
  }
  if (
    variantTag &&
    !allowNamedStudioEdition &&
    !artistMatchedInQuery &&
    !(explicitCrossoverOrEdit && (variantTag === 'remix' || variantTag === 'lofi-speed')) &&
    !/\b(?:electric|acoustic|unplugged|live|demo|alternate|revisited|recreate|remake|reloaded|reprise|salsa|cumbia|remix|mashup|lofi|slowed|sped\s*up|instrumental|karaoke|phonk|indian\s+version|film\s+version)\b/i.test(rawQuery)
  ) {
    score -= variantTag === 'acoustic' || variantTag === 'reloaded' || variantTag === 'latin-alt' || variantTag === 'remix' || variantTag === 'phonk' || variantTag === 'alt-version' ? 2800 : 1800;
  }

  if (!/\b(?:electric|acoustic|unplugged|live|demo|alternate|revisited|recreate|remake|lofi|slowed|sanam|jalraj|tour|concert)\b/i.test(rawQuery)) {
    if (/\(\s*(?:electric|acoustic|unplugged|demo|alternate)\s*version\s*\)/i.test(title)) {
      score -= 1200;
    }
    if (/\b(?:dil\s+vil\s+pyar\s+vyar|(?:bollywood|classic|retro|old)\s+revisited|revisited\s+vol|the\s+unwind\s+mix|t[\s-]*series\s+acoustics|revolutionary\s+singer)\b/i.test(normAlbum)) {
      score -= 2200;
    }
    if (isLiveConcertAlbumServer(album, rawQuery)) {
      score -= 1800;
    }
    if (/\b(?:sanam|sanam\s*\(band\)|jalraj|t[\s-]*series\s+acoustics|dj\s*doll|shirley\s+setia)\b/i.test(`${normArtist} ${normAlbum}`)) {
      score -= 2600;
    }
    if (
      !isCanonicalArtistHit &&
      !isEraClassicArtist &&
      REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${artist || ''} ${album || ''}`) &&
      !REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(rawQuery || '')
    ) {
      score -= wantsOriginalVersion || wantsClassicEra ? 3000 : 2200;
    }
  }
  const canonicalLookupKey = canonicalClassicTitleKey(title);
  const queryClassicKey = canonicalClassicTitleKey(cleanQuery || rawQuery);
  const classicRequiredForQuery = Boolean(
    CANONICAL_CLASSIC_ORIGINALS[lookupTitle] ||
      CANONICAL_CLASSIC_ORIGINALS[canonicalLookupKey] ||
      CANONICAL_CLASSIC_ORIGINALS[queryClassicKey]
  );
  if ((wantsOriginalVersion || wantsClassicEra) && classicRequiredForQuery && !isClassicOriginalHit && !isEraClassicArtist) {
    score -= 2600;
  }
  const yr = releaseYear ? parseInt(releaseYear.slice(0, 4), 10) : 0;
  if (
    ((yr > 1940 && yr <= 2005) || isEraClassicArtist) &&
    (!classicRequiredForQuery || isClassicOriginalHit || isEraClassicArtist) &&
    (isEraClassicArtist ||
      /\b(?:lata\s+mangeshkar|kishore\s+kumar|mohammed\s+rafi|asha\s+bhosle|mukesh|manna\s+dey|r\s*d\s*burman|jagjit\s+singh|noor\s+jehan|sukhwinder\s+singh|sunidhi\s+chauhan|kavita\s+krishnamurthy|kumar\s+sanu|alka\s+yagnik|udit\s+narayan|a\s*r\s*rahman|vishal[\s-]*shekhar|simon\s*&\s*garfunkel)\b/i.test(
        normArtist
      ))
  ) {
    score += wantsOriginalVersion || wantsClassicEra ? 2300 : 1150;
  } else if ((wantsOriginalVersion || wantsClassicEra) && yr > 1940 && yr <= 2006 && (!classicRequiredForQuery || isClassicOriginalHit)) {
    score += 1700;
  } else if ((wantsOriginalVersion || wantsClassicEra) && yr >= 2015 && !isClassicOriginalHit && !isEraClassicArtist && !isCanonicalArtistHit) {
    score -= (CANONICAL_ORIGINAL_ARTISTS[lookupTitle] && !isCanonicalArtistHit) || classicRequiredForQuery ? 2400 : 950;
  }

  return score;
}

async function resolveMusicQueryIntelligently(query: string): Promise<AiDetectedMusic> {
  const q = String(query || '').trim().slice(0, 500);
  const analyzed = analyzeMusicQuery(q);
  const workingInput = analyzed.hasDevanagari && analyzed.transliterated ? analyzed.transliterated : q;
  const cleanBase = cleanNaturalLanguageMusicQuery(workingInput) || workingInput;
  const clean =
    analyzed.cleaned &&
    analyzed.cleaned.length >= 2 &&
    analyzed.cleaned.length < cleanBase.length &&
    !analyzed.looksLikeUrl
      ? cleanNaturalLanguageMusicQuery(analyzed.cleaned) || analyzed.cleaned
      : cleanBase;
  const eraIntent = detectEraIntent(workingInput);
  const wantsOriginalVersion = eraIntent.wantsOriginalVersion;
  const wantsClassicEra = eraIntent.wantsClassicEra;
  const cleanWithoutOriginal =
    wantsOriginalVersion || wantsClassicEra
      ? clean
          .replace(/\b(?:original(?:\s+(?:song|track|version|hindi|old))?|og\s+(?:song|version)|(?:70s|80s|90s)\s+(?:song|track|version|hindi|classic)?|purana\s+(?:gaana|song)|old\s+(?:hindi\s+)?(?:version|song))\b/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : clean;
  const primarySearch = cleanWithoutOriginal.length >= 2 ? cleanWithoutOriginal : clean;
  const phoneticClean = phoneticNormalizePhrase(primarySearch);
  const clueKeywords = extractClueKeywords(workingInput);
  const lrcKeywordFallback = extractLrcKeywordFallback(primarySearch);
  const searchWords = primarySearch.split(/\s+/).filter(Boolean);
  const searchTokenCount = searchWords.length;
  const spacedVariants = Array.from(
    new Set([...analyzed.spacedVariants, ...generateSpacedQueryVariants(primarySearch)].filter(Boolean))
  );
  const spacedVariantQuery = spacedVariants[0] || '';
  const crossoverOps = extractCrossoverOperands(primarySearch);
  const isUrlQuery = analyzed.looksLikeUrl;
  const explicitMovieClue = extractExplicitMovieClue(q);
  const strippedMovieTargetRaw = primarySearch
    .replace(/\b(?:movie\s*songs?|film\s*songs?|songs?\s+(?:of|from|in)\s+(?:movie|film)?|soundtrack|ost|full\s*album)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const strippedMovieTarget = expandMovieAcronym(strippedMovieTargetRaw || primarySearch);
  const hasExplicitMovieWords = /\b(?:movie|film|soundtrack|ost|full\s*album)\b/i.test(q) || Boolean(explicitMovieClue) || /\bsongs?\s+(?:of|from|in)\s+/i.test(q);
  const isStrictMultiwordMovie =
    KNOWN_MOVIE_TITLE_ALLOWLIST.has(normalizeForComparison(primarySearch)) ||
    KNOWN_MOVIE_TITLE_ALLOWLIST.has(normalizeForComparison(strippedMovieTargetRaw)) ||
    KNOWN_MOVIE_TITLE_ALLOWLIST.has(normalizeForComparison(strippedMovieTarget));
  const isExplicitMovieRequest = hasExplicitMovieWords || isStrictMultiwordMovie;
  const isBroadCollectionPrompt =
    !isUrlQuery &&
    !isExplicitMovieRequest &&
    !crossoverOps &&
    !explicitMovieClue &&
    !/\b(?:lyrics?|goes\s+like|humming|whistl|scene|saree|entry|about|where|which\s+song|what\s+song|song\s+called)\b/i.test(q) &&
    (/\b(?:playlist|jukebox|mixtape|nonstop|non-stop|collection|superhits)\b/i.test(q) ||
      /^(?:(?:70s|80s|90s|2000s|old|retro|classic|evergreen|sad|romantic|party|love|gym|workout|chill|lofi|sufi|ghazal|punjabi|haryanvi|hindi|english|tamil|telugu|bollywood|hollywood|best|top)\s+){1,4}(?:songs|hits|tracks|music|melodies|anthems|classics)$/i.test(q) ||
      /^(?:70s|80s|90s|2000s)\s+(?:hindi|bollywood|english|punjabi|pop|rock|sad|romantic|retro|classics?)$/i.test(q) ||
      /^(?:best|top)\s+(?:\d+\s+)?(?:songs|hits|tracks|of)\s+/i.test(q));
  if (isBroadCollectionPrompt) {
    return {
      canonicalTitle: '',
      canonicalArtist: '',
      detectedFromMode: 'catalog',
      confidencePercent: 0,
      explanation: 'Broad collection or playlist query — showing full search results.',
      searchKeywords: q,
      similarRecommended: [],
    };
  }
  const typoPrimarySearch = normalizeCommonMusicTypos(primarySearch) || primarySearch;
  const coreDetectQuery = buildCoreCatalogLookupQuery(typoPrimarySearch);
  const coreDetectDiffers =
    Boolean(coreDetectQuery) &&
    normalizeForComparison(coreDetectQuery) !== normalizeForComparison(typoPrimarySearch);
  const coreDetectTokensCount = (coreDetectQuery || typoPrimarySearch).split(/\s+/).filter(Boolean).length;

  const isClueStyle =
    analyzed.looksLikeClue ||
    /\b(?:season|episode|movie|film|series|show|theme|soundtrack|ost|opening|ending|scene|ad|commercial|tiktok|instagram|reels|viral|whistl|humming|sax|intro|beginning|yellow\s*saree|black\s*suit|purple\s*dress|stranger\s*things|wednesday|titanic|peaky|pushpa|rrr|aashiqui|squid\s*game|kantara|ddlj|dilwale|animal|rockstar|friends|bechara|deadpool|bobby\s*deol|original|saturday\s*night|70s|80s|90s|purana|retro|classic|evergreen|srk|shahrukh|shah\s*rukh|salman|aamir|akshay|govinda|raveena|madhuri|kajol|karisma|juhi|kumar\s*sanu|udit|alka|kishore|rafi|lata|asha|jagjit|gulzar|nadeem|jatin|rahman)\b/i.test(
      workingInput
    );
  const isLyricStyle =
    !isUrlQuery &&
    !crossoverOps &&
    !(isExplicitMovieRequest && !/\b(?:lyrics?|chorus|verse|goes\s+like)\b/i.test(workingInput)) &&
    (coreDetectTokensCount >= 4 || analyzed.looksLikeLyric || /\b(?:lyrics?|chorus|verse|goes\s+like)\b/i.test(workingInput));
  const shouldQueryLyrics = !isUrlQuery && !crossoverOps && (coreDetectTokensCount >= 4 || isLyricStyle);

  const lyricWindowQuery =
    searchTokenCount >= 6
      ? searchWords.slice(Math.max(0, Math.floor((searchTokenCount - 5) / 2)), Math.max(0, Math.floor((searchTokenCount - 5) / 2)) + 5).join(' ')
      : '';
  const extraLyricWindowQuery =
    shouldQueryLyrics
      ? analyzed.lyricWindows.find(
          (w) =>
            w.toLowerCase() !== primarySearch.toLowerCase() &&
            w.toLowerCase() !== lyricWindowQuery.toLowerCase() &&
            w.toLowerCase() !== (lrcKeywordFallback || '').toLowerCase()
        ) || ''
      : '';

  interface DetectCandidate {
    title: string;
    rawTitle?: string;
    artist: string;
    album: string;
    genre: string;
    language?: string;
    releaseYear?: string;
    lyricsMatched: boolean;
    matchedLyricSnippet?: string;
    lyricRatio: number;
    lyricExact: boolean;
    ytSnippetMatched: boolean;
    geminiGrounded: boolean;
    detectedFromMode: AiDetectedMusic['detectedFromMode'];
    score: number;
    playCount?: number;
    deezerRank?: number;
    sources: Set<string>;
    crossoverVideo?: AiDetectedMusic['crossoverVideo'];
  }

  let detectedCleanQuery = primarySearch;
  const candidateMap = new Map<string, DetectCandidate>();
  const recordCandidate = (
    incoming: Omit<DetectCandidate, 'sources' | 'lyricRatio' | 'lyricExact' | 'ytSnippetMatched' | 'geminiGrounded'> & {
      sourceTag: string;
      lyricRatio?: number;
      lyricExact?: boolean;
      ytSnippetMatched?: boolean;
      geminiGrounded?: boolean;
    }
  ) => {
    const cleanT = stripFeaturedCredits(
      decodeHtmlEntities(incoming.title)
        .replace(/[\(\[]\s*from\s+["'][^"']+["']\s*[\)\]]/gi, '')
    )
      .replace(/\s+/g, ' ')
      .trim();
    const cleanA = dedupeArtistString(decodeHtmlEntities(incoming.artist));
    if (!cleanT || !cleanA || cleanA === 'Official Artist' || cleanA === 'Unknown Artist') return;
    if (isEmojiOrStylizedSpamCandidate(cleanT, cleanA)) return;
    if (isTributeOrImpostorArtist(cleanA, q)) return;
    if (isCorporateOrMovieArtistNoise(cleanA, cleanT, incoming.album)) return;
    if (isJunkMusicText(cleanT, q, cleanA) || isJunkMusicText(cleanA, q)) return;
    if (isFakeCompilationOrBootleg(cleanT, cleanA, incoming.album, q)) return;

    const sourceFamily = normalizeSourceFamily(incoming.sourceTag);
    const variantTag = extractTrackVariantTag(cleanT);
    const primaryFirstArtist = normalizeForComparison(cleanA.split(',')[0].trim());
    const key = `${cleanTitleForLookup(cleanT)}:::${primaryFirstArtist}:::${variantTag}`;
    const existing = candidateMap.get(key);
    const incomingRaw = incoming.rawTitle || incoming.title;
    const incomingHasUnreqFeat = hasUnrequestedFeatVariant(incomingRaw, q);
    if (existing) {
      const hadFamily = existing.sources.has(sourceFamily);
      existing.sources.add(sourceFamily);
      const consensusLift = !hadFamily
        ? existing.sources.size === 2
          ? 550
          : existing.sources.size === 3
          ? 450
          : existing.sources.size <= 5
          ? 120
          : 0
        : 0;
      existing.score = Math.max(existing.score, incoming.score) + consensusLift;
      if ((incoming.playCount || 0) > (existing.playCount || 0)) {
        existing.playCount = incoming.playCount;
      }
      if ((incoming.deezerRank || 0) > (existing.deezerRank || 0)) {
        existing.deezerRank = incoming.deezerRank;
      }
      if (!existing.album && incoming.album) existing.album = incoming.album;
      if (!existing.releaseYear && incoming.releaseYear) existing.releaseYear = incoming.releaseYear;
      if (!existing.language && incoming.language) existing.language = incoming.language;
      const existingIsExactPrimary =
        !isLyricStyle &&
        (areTitleEquivalent(existing.title, primarySearch) || areTitleEquivalent(existing.title, workingInput));
      if (!existing.matchedLyricSnippet && incoming.matchedLyricSnippet && !existingIsExactPrimary) {
        existing.matchedLyricSnippet = incoming.matchedLyricSnippet;
      }
      if (incoming.lyricsMatched) existing.lyricsMatched = true;
      if (incoming.lyricExact) existing.lyricExact = true;
      if ((incoming.lyricRatio || 0) > existing.lyricRatio) existing.lyricRatio = incoming.lyricRatio || 0;
      if (incoming.ytSnippetMatched) existing.ytSnippetMatched = true;
      if (incoming.geminiGrounded) existing.geminiGrounded = true;
      if (
        (incoming.detectedFromMode === 'lyrics' && !existingIsExactPrimary) ||
        incoming.detectedFromMode === 'clue' ||
        incoming.detectedFromMode === 'movie'
      ) {
        existing.detectedFromMode = incoming.detectedFromMode;
      }
      const incomingAddsRemixCredit = /\b(?:dj|chetas|lofi|slowed|reverb|mashup|remix|bootleg)\b/i.test(cleanA);
      const existingHasUnreqFeat = hasUnrequestedFeatVariant(existing.rawTitle || existing.title, q);
      if (existingHasUnreqFeat && !incomingHasUnreqFeat && !incomingAddsRemixCredit) {
        existing.title = cleanT;
        existing.rawTitle = incomingRaw;
        existing.artist = cleanA;
        if (incoming.album) existing.album = decodeHtmlEntities(incoming.album);
      } else if (
        !incomingHasUnreqFeat &&
        !incomingAddsRemixCredit &&
        !matchesCanonicalOriginalArtist(existing.title, existing.artist) &&
        cleanA.length > existing.artist.length &&
        cleanA.split(',').length <= 3
      ) {
        existing.artist = cleanA;
      }
    } else {
      candidateMap.set(key, {
        title: cleanT,
        rawTitle: incomingRaw,
        artist: cleanA,
        album: decodeHtmlEntities(incoming.album || ''),
        genre: incoming.genre || 'Original Master',
        language: incoming.language,
        releaseYear: incoming.releaseYear,
        lyricsMatched: incoming.lyricsMatched,
        matchedLyricSnippet: incoming.matchedLyricSnippet,
        lyricRatio: incoming.lyricRatio || 0,
        lyricExact: Boolean(incoming.lyricExact),
        ytSnippetMatched: Boolean(incoming.ytSnippetMatched),
        geminiGrounded: Boolean(incoming.geminiGrounded),
        detectedFromMode: incoming.detectedFromMode,
        score: incoming.score,
        playCount: incoming.playCount || 0,
        deezerRank: incoming.deezerRank || 0,
        sources: new Set([sourceFamily]),
        crossoverVideo: incoming.crossoverVideo,
      });
    }
    if (existing && incoming.crossoverVideo && !existing.crossoverVideo) {
      existing.crossoverVideo = incoming.crossoverVideo;
    }
  };

  let shouldRunGemini = false;

  try {
    // 0A. Instant URL Identification (YouTube / Spotify / Apple / JioSaavn links)
    if (isUrlQuery) {
      const urlMeta = await resolveMusicUrlMetadata(q);
      if (urlMeta?.title) {
        const searchTerm = `${urlMeta.title} ${urlMeta.artist}`.trim();
        const [dzUrl, saavnUrl] = await Promise.all([
          fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(searchTerm)}&limit=5`, { signal: AbortSignal.timeout(2200) })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .catch(() => ({ data: [] })),
          fetchSaavnResults(searchTerm, 4, 2200).catch(() => []),
        ]);
        const topDz = Array.isArray(dzUrl?.data) ? dzUrl.data[0] : null;
        const topSv = Array.isArray(saavnUrl) ? saavnUrl[0] : null;
        const svMeta = topSv ? extractSaavnTrackMetadata(topSv) : null;
        const resolvedTitle = topDz?.title || svMeta?.title || urlMeta.title;
        const resolvedArtist = dedupeArtistString(topDz?.artist?.name || svMeta?.artist || urlMeta.artist || '');
        if (resolvedTitle && resolvedArtist) {
          return {
            canonicalTitle: resolvedTitle,
            canonicalArtist: resolvedArtist,
            albumOrMovie: topDz?.album?.title || svMeta?.album || undefined,
            releaseYear: topSv?.year ? String(topSv.year) : undefined,
            genre: 'Original Master',
            detectedFromMode: 'url',
            matchReason: buildMatchReasonLabel('url', urlMeta.sourceName),
            sourceName: urlMeta.sourceName,
            confidencePercent: 98,
            explanation: `Matched "${resolvedTitle}" by ${resolvedArtist} from ${urlMeta.sourceName}.`,
            searchKeywords: `${resolvedTitle} ${resolvedArtist}`.trim(),
            similarRecommended: [],
          };
        }
      }
    }

    // 0B. Instant Semantic Scene / Visual / Non-Lyric Clue Rules
    for (const rule of SEMANTIC_SONG_CLUE_RULES) {
      if (rule.pattern.test(workingInput) || rule.pattern.test(clean)) {
        return {
          canonicalTitle: rule.title,
          canonicalArtist: rule.artist,
          albumOrMovie: rule.album,
          releaseYear: rule.year,
          language: rule.language,
          genre: rule.genre || 'Soundtrack',
          detectedFromMode: 'clue',
          matchReason: buildMatchReasonLabel('clue'),
          confidencePercent: 98,
          explanation: `Matched "${rule.title}" by ${rule.artist}${rule.album ? ` (${rule.album})` : ''}.`,
          searchKeywords: `${rule.title} ${rule.artist}`,
          similarRecommended: [],
        };
      }
    }

    // 0C. Fast-Path Explicit Movie Soundtrack Preflight
    if (isExplicitMovieRequest && !isUrlQuery) {
      const moviePreflight = await fetchMovieSoundtrackTracks(explicitMovieClue || strippedMovieTarget || primarySearch, 16, false).catch(() => null);
      if (moviePreflight && moviePreflight.tracks.length >= 2) {
        const leadTrack = moviePreflight.tracks[0];
        const altList = moviePreflight.tracks.slice(1, 5).map((t) => ({ title: t.title, artist: t.artist }));
        return {
          canonicalTitle: leadTrack.title,
          canonicalArtist: leadTrack.artist,
          albumOrMovie: moviePreflight.movieTitle,
          releaseYear: moviePreflight.albumYear || leadTrack.releaseDate?.slice(0, 4),
          language: moviePreflight.language,
          genre: 'Soundtrack',
          detectedFromMode: 'movie',
          matchReason: buildMatchReasonLabel('movie'),
          confidencePercent: 97,
          explanation: `Found ${moviePreflight.tracks.length} original songs from "${moviePreflight.movieTitle}".`,
          searchKeywords: moviePreflight.movieTitle,
          alternativeQueries: altList
            .filter(
              (a) =>
                a.title &&
                !/\b(?:superhit\s+music|t-?series|sony\s+music|zee\s+music|yrf\s+music|tips\s+official|saregama|jukebox|full\s+song|whatsapp\s+status|karaoke|ringtone|mp3|vevo|official\s+channel)\b/i.test(
                  `${a.title} ${a.artist || ''}`
                )
            )
            .map((a) => {
              const primary = String(a.artist || '').split(',')[0].trim();
              return primary ? `${a.title} — ${primary}` : a.title;
            }),
          similarRecommended: altList,
          movieSoundtrackTracks: moviePreflight.tracks,
        };
      }
    }

    const encodedClean = encodeURIComponent(primarySearch);
    const lrcHeaders = {
      'L-User-Agent': 'NovaMusicApp/2.0 (https://github.com/novamusic)',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    };

    const cleanLookupForOriginal = canonicalClassicTitleKey(primarySearch);
    const classicOrigArtists = CANONICAL_CLASSIC_ORIGINALS[cleanLookupForOriginal];
    const canonicalOrigArtists = classicOrigArtists || CANONICAL_ORIGINAL_ARTISTS[cleanLookupForOriginal];
    const canonicalSearchHint =
      !isExplicitCrossoverOrEditQuery(q) && !REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(q)
        ? CANONICAL_ORIGINAL_SEARCH_HINTS[cleanLookupForOriginal] || ''
        : '';
    const originalLookupQuery = wantsOriginalVersion
      ? canonicalSearchHint ||
        (canonicalOrigArtists?.length
          ? `${cleanLookupForOriginal.replace(/^(?:o|oh|aye)\s+/i, '')} ${canonicalOrigArtists[0]}`.trim()
          : `${primarySearch} original`)
      : canonicalSearchHint;

    const mayBeMovieOnlyQuery =
      !isUrlQuery &&
      !isLyricStyle &&
      searchTokenCount >= 1 &&
      searchTokenCount <= 4 &&
      !/\b(?:lyrics?|whistl|humming|dance|saree|entry|scene|original|singer)\b/i.test(q);

    shouldRunGemini =
      Boolean(ai) &&
      Date.now() >= geminiQuotaExhaustedUntil &&
      !isUrlQuery &&
      !isExplicitMovieRequest &&
      (isLyricStyle || isClueStyle || Boolean(spacedVariantQuery));

    // Stage 1: Fast Parallel Multi-Engine Retrieval + Artist/Movie Disambiguation + Gemini Clue Co-Pilot
    const [
      ytmHits,
      ytLyricRawHits,
      saavnRawMain,
      saavnCoreRaw,
      saavnMovieRaw,
      saavnPhonetic,
      itunesRes,
      deezerResMain,
      deezerCoreRes,
      deezerArtistRes,
      lrcRes,
      lrcWindowRes,
      lrcExtraWindowRes,
      lrcKeywordRes,
      wikiHits,
      ytSug,
      mbResults,
      movieOstMatch,
      geminiClueRes,
    ] = await Promise.all([
      searchYouTubeMusicCatalog(coreDetectDiffers ? coreDetectQuery : typoPrimarySearch, 1000).catch(() => [] as YtmTrackCandidate[]),
      shouldQueryLyrics || isClueStyle || Boolean(crossoverOps)
        ? Promise.race([
            searchYouTubeLyricRawVideos(typoPrimarySearch, crossoverOps ? 8 : 6, isLyricStyle).catch(() => [] as RawYtLyricHit[]),
            new Promise<RawYtLyricHit[]>((resolve) => setTimeout(() => resolve([]), 1500)),
          ])
        : Promise.resolve([] as RawYtLyricHit[]),
      fetchSaavnResults(typoPrimarySearch, 8, 1700).catch(() => []),
      coreDetectDiffers ? fetchSaavnResults(coreDetectQuery, 8, 1700).catch(() => []) : Promise.resolve([]),
      explicitMovieClue
        ? fetchSaavnResults(`${explicitMovieClue} movie songs`, 6, 1700).catch(() => [])
        : Promise.resolve([]),
      originalLookupQuery
        ? fetchSaavnResults(originalLookupQuery, 6, 1800).catch(() => [])
        : phoneticClean && phoneticClean !== normalizeForComparison(primarySearch)
        ? fetchSaavnResults(phoneticClean, 5, 1600).catch(() => [])
        : Promise.resolve([]),
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(coreDetectDiffers ? coreDetectQuery : typoPrimarySearch)}&entity=song&limit=8`, {
        signal: AbortSignal.timeout(1800),
      })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .catch(() => ({ results: [] })),
      fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(typoPrimarySearch)}&limit=8`, {
        signal: AbortSignal.timeout(1800),
      })
        .then((r) => (r.ok ? r.json() : { data: [] }))
        .catch(() => ({ data: [] })),
      coreDetectDiffers
        ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(coreDetectQuery)}&limit=8`, {
            signal: AbortSignal.timeout(1800),
          })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
      mayBeMovieOnlyQuery
        ? fetch(`https://api.deezer.com/search/artist?q=${encodedClean}&limit=3`, {
            signal: AbortSignal.timeout(1400),
          })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
      shouldQueryLyrics
        ? fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(coreDetectDiffers ? coreDetectQuery : typoPrimarySearch)}`, {
            headers: lrcHeaders,
            signal: AbortSignal.timeout(1700),
          })
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => [])
        : Promise.resolve([]),
      lyricWindowQuery
        ? fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(lyricWindowQuery)}`, {
            headers: lrcHeaders,
            signal: AbortSignal.timeout(1600),
          })
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => [])
        : Promise.resolve([]),
      extraLyricWindowQuery
        ? fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(extraLyricWindowQuery)}`, {
            headers: lrcHeaders,
            signal: AbortSignal.timeout(1500),
          })
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => [])
        : Promise.resolve([]),
      lrcKeywordFallback && lrcKeywordFallback !== normalizeForComparison(primarySearch)
        ? fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(lrcKeywordFallback)}`, {
            headers: lrcHeaders,
            signal: AbortSignal.timeout(1600),
          })
            .then((r) => (r.ok ? r.json() : []))
            .catch(() => [])
        : Promise.resolve([]),
      isClueStyle ? fetchWikipediaSongClue(primarySearch, 1200).catch(() => []) : Promise.resolve([]),
      getYouTubeSuggestions(typoPrimarySearch).catch(() => ({ suggestions: [] as string[], corrected: null })),
      !isLyricStyle ? fetchMusicBrainzRecordings(typoPrimarySearch, 1200).catch(() => []) : Promise.resolve([]),
      !isExplicitMovieRequest && mayBeMovieOnlyQuery
        ? fetchMovieSoundtrackTracks(primarySearch, 16, true).catch(() => null)
        : Promise.resolve(null),
      shouldRunGemini ? identifySongCluesWithGemini(q, typoPrimarySearch, 2200).catch(() => null) : Promise.resolve(null),
    ]);
    const saavnRaw = [...(saavnRawMain || []), ...(saavnCoreRaw || [])];
    const deezerRes = {
      data: [
        ...(Array.isArray(deezerResMain?.data) ? deezerResMain.data : []),
        ...(Array.isArray(deezerCoreRes?.data) ? deezerCoreRes.data : []),
      ],
    };

    // Check Safe Movie-Only Song Detector Disambiguation
    if (movieOstMatch && movieOstMatch.tracks.length >= 2) {
      const qLookupClean = cleanTitleForLookup(clean);
      const qNormClean = normalizeForComparison(clean);
      const topDz = Array.isArray(deezerRes?.data) ? deezerRes.data[0] : null;
      const topSv = Array.isArray(saavnRaw) ? saavnRaw[0] : null;
      const topDzArt = Array.isArray(deezerArtistRes?.data) ? deezerArtistRes.data[0] : null;

      const hasMatchingPopularArtist = Boolean(
        (topDzArt &&
          (normalizeForComparison(topDzArt.name) === qNormClean ||
            (phraseTokenCoverage(qNormClean, topDzArt.name) >= 0.88 && phraseTokenCoverage(topDzArt.name, qNormClean) >= 0.88)) &&
          (topDzArt.nb_fan || 0) >= 20000) ||
          (Array.isArray(deezerRes?.data) &&
            deezerRes.data.slice(0, 4).filter((t: any) => phraseTokenCoverage(qNormClean, t?.artist?.name || '') >= 0.85).length >= 3) ||
          (Array.isArray(saavnRaw) &&
            saavnRaw.slice(0, 4).filter((t: any) => phraseTokenCoverage(qNormClean, extractSaavnTrackMetadata(t).artist) >= 0.85).length >= 3)
      );

      const movieTitleNorm = normalizeForComparison(movieOstMatch.movieTitle);
      const movieArtistsNorm = new Set(
        movieOstMatch.tracks.map((mt: any) => normalizeForComparison(mt.artist || '')).filter(Boolean)
      );
      const isIndependentHitTrack = (trAlb: string, trArtist: string) => {
        const albN = normalizeForComparison(trAlb || '');
        if (!albN || !albN.includes(movieTitleNorm)) return true;
        const artN = normalizeForComparison(trArtist || '');
        const isSelfTitledOrSingle =
          (albN === qNormClean || /\b(?:single|ep)\b/i.test(trAlb || '')) &&
          !/\b(?:soundtrack|motion\s+picture|ost)\b/i.test(trAlb || '');
        return isSelfTitledOrSingle || (Boolean(artN) && !movieArtistsNorm.has(artN));
      };
      const exactSingleOnDz = Boolean(
        Array.isArray(deezerRes?.data) &&
          deezerRes.data.slice(0, 6).some(
            (dz: any) =>
              dz?.title &&
              (cleanTitleForLookup(dz.title) === qLookupClean || extractCoreSongTitle(dz.title) === qNormClean) &&
              normalizeEffectiveDeezerRank(dz.rank) >= 120000 &&
              isIndependentHitTrack(dz.album?.title || '', dz.artist?.name || '')
          )
      );
      const exactSingleOnIt = Boolean(
        Array.isArray(itunesRes?.results) &&
          itunesRes.results.slice(0, 5).some(
            (it: any) =>
              it?.trackName &&
              (cleanTitleForLookup(it.trackName) === qLookupClean || extractCoreSongTitle(it.trackName) === qNormClean) &&
              isIndependentHitTrack(it.collectionName || '', it.artistName || '')
          )
      );
      const exactSingleOnSv = Boolean(
        Array.isArray(saavnRaw) &&
          saavnRaw.slice(0, 6).some(
            (sv: any) =>
              sv?.title &&
              (cleanTitleForLookup(sv.title) === qLookupClean || extractCoreSongTitle(sv.title) === qNormClean) &&
              (parseInt(sv.play_count || '0', 10) || 0) >= 400_000 &&
              isIndependentHitTrack(sv.more_info?.album || '', extractSaavnTrackMetadata(sv).artist)
          )
      );

      const queryContainsSpecificSongTitle =
        searchTokenCount >= 2 &&
        ([...(saavnRaw || []), ...(deezerRes?.data || [])].slice(0, 5).some((item: any) => {
          const itemTitle = item?.title || '';
          const itemAlb = item?.more_info?.album || item?.album?.title || '';
          const tCore = extractCoreSongTitle(itemTitle);
          return (
            Boolean(tCore) &&
            phraseTokenCoverage(tCore, qNormClean) >= 0.75 &&
            tCore !== qNormClean &&
            Boolean(itemAlb) &&
            phraseTokenCoverage(normalizeForComparison(itemAlb), qNormClean) >= 0.65
          );
        }));

      const movieTopPlays = Number(movieOstMatch.tracks[0]?.playCount || 0);
      const activateMovieMode = shouldUseMovieSoundtrackMode({
        rawQuery: q,
        cleanQuery: primarySearch,
        isExplicitMovieCue: isExplicitMovieRequest || Boolean(geminiClueRes?.isMovieQuery && geminiClueRes.confidence >= 0.82),
        movieTitle: movieOstMatch.movieTitle,
        movieTrackCount: movieOstMatch.tracks.length,
        movieTopPlays,
        hasMatchingPopularArtist,
        hasExactNonMovieHitSong: Boolean(exactSingleOnDz || exactSingleOnIt || exactSingleOnSv),
        queryContainsSpecificSongTitle,
      });

      if (activateMovieMode) {
        const leadTrack = movieOstMatch.tracks[0];
        const altList = movieOstMatch.tracks.slice(1, 5).map((t) => ({ title: t.title, artist: t.artist }));
        return {
          canonicalTitle: leadTrack.title,
          canonicalArtist: leadTrack.artist,
          albumOrMovie: movieOstMatch.movieTitle,
          releaseYear: movieOstMatch.albumYear || leadTrack.releaseDate?.slice(0, 4),
          language: movieOstMatch.language,
          genre: 'Soundtrack',
          detectedFromMode: 'movie',
          matchReason: buildMatchReasonLabel('movie'),
          confidencePercent: 97,
          explanation: `Found ${movieOstMatch.tracks.length} original songs from "${movieOstMatch.movieTitle}".`,
          searchKeywords: movieOstMatch.movieTitle,
          alternativeQueries: altList
            .filter(
              (a) =>
                a.title &&
                !/\b(?:superhit\s+music|t-?series|sony\s+music|zee\s+music|yrf\s+music|tips\s+official|saregama|jukebox|full\s+song|whatsapp\s+status|karaoke|ringtone|mp3|vevo|official\s+channel)\b/i.test(
                  `${a.title} ${a.artist || ''}`
                )
            )
            .map((a) => {
              const primary = String(a.artist || '').split(',')[0].trim();
              return primary ? `${a.title} — ${primary}` : a.title;
            }),
          similarRecommended: altList,
          movieSoundtrackTracks: movieOstMatch.tracks,
        };
      }
    }

    // Stage 1.5: Autocomplete Spell Correction + Clue + Compound-Word Expansion
    const primaryNorm = normalizeForComparison(coreDetectQuery || typoPrimarySearch);
    const primaryLookup = cleanTitleForLookup(coreDetectQuery || typoPrimarySearch);
    const isShortOrNumericPrimary = primaryNorm.length <= 3 || /^\d+$/.test(primaryNorm);
    const matchesPrimaryTitle = (candTitle?: string, candArtist?: string) => {
      if (!candTitle || !primaryLookup) return false;
      if (
        areTitleEquivalent(candTitle, primarySearch) ||
        cleanTitleForLookup(candTitle) === primaryLookup ||
        extractCoreSongTitle(candTitle) === primaryNorm
      ) {
        return true;
      }
      if (coreDetectQuery && candArtist) {
        const comb = `${extractCoreSongTitle(candTitle)} ${normalizeForComparison(candArtist)}`;
        return (
          phraseTokenCoverage(coreDetectQuery, comb) >= 0.85 &&
          queryExplicitlyNamesArtist(q, candArtist, extractCoreSongTitle(candTitle))
        );
      }
      return false;
    };
    const stage1HasExactPrimaryHit = Boolean(
      primaryLookup &&
        (ytmHits.some((y) => y.isOfficialSong && matchesPrimaryTitle(y.title, y.artist)) ||
          (Array.isArray(deezerRes?.data) &&
            deezerRes.data.some(
              (d: any) =>
                matchesPrimaryTitle(d?.title, d?.artist?.name) &&
                normalizeEffectiveDeezerRank(d?.rank) >= 120_000
            )) ||
          (Array.isArray(saavnRaw) &&
            saavnRaw.some((s: any) => {
              const sm = extractSaavnTrackMetadata(s);
              return (
                matchesPrimaryTitle(sm.title || s?.title, sm.artist) &&
                (parseInt(s?.play_count || '0', 10) || 0) >= 80_000
              );
            })))
    );
    const rawYtCorrected =
      ytSug.corrected && normalizeForComparison(ytSug.corrected) !== normalizeForComparison(typoPrimarySearch)
        ? ytSug.corrected
        : null;
    // Never overwrite a short/numeric exact title ("505" -> "50/50") or an already-verified Stage 1 exact catalog hit
    const effectiveTypoCorrection =
      rawYtCorrected && !isShortOrNumericPrimary && !stage1HasExactPrimaryHit ? rawYtCorrected : null;
    const ytSugHint =
      stage1HasExactPrimaryHit && !isClueStyle && !isLyricStyle
        ? ''
        : extractBestYouTubeAutocompleteHint(primarySearch, ytSug.suggestions);
    const expansionQuery = stage1HasExactPrimaryHit
      ? ''
      : effectiveTypoCorrection
      ? effectiveTypoCorrection
      : ytSugHint || (isClueStyle && clueKeywords && clueKeywords !== primaryNorm ? clueKeywords : '');
    detectedCleanQuery = effectiveTypoCorrection || (coreDetectDiffers && !isLyricStyle && !isClueStyle ? coreDetectQuery : typoPrimarySearch);

    let correctedSaavn: any[] = [];
    let correctedDeezer: any[] = [];
    let expYtmHits: YtmTrackCandidate[] = [];
    let expYtHits: RawYtLyricHit[] = [];
    let expItunes: any[] = [];

    const spacedDiffersFromPrimary =
      Boolean(spacedVariantQuery) && normalizeForComparison(spacedVariantQuery) !== normalizeForComparison(primarySearch);
    const spacedDiffersFromExp =
      spacedDiffersFromPrimary && normalizeForComparison(spacedVariantQuery) !== normalizeForComparison(expansionQuery);

    const runExpansionFetch = Boolean(expansionQuery) && !(geminiClueRes?.identified && geminiClueRes.confidence >= 0.85);
    const stage15Tasks: Array<Promise<void>> = [];

    if (runExpansionFetch) {
      stage15Tasks.push(
        Promise.all([
          fetchSaavnResults(expansionQuery, 5, 1900).catch(() => []),
          fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(expansionQuery)}&limit=5`, {
            signal: AbortSignal.timeout(1900),
          })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .catch(() => ({ data: [] })),
          searchYouTubeMusicCatalog(expansionQuery, 1900).catch(() => [] as YtmTrackCandidate[]),
          isClueStyle || isLyricStyle
            ? searchYouTubeLyricRawVideos(expansionQuery, 4, isLyricStyle).catch(() => [] as RawYtLyricHit[])
            : Promise.resolve([] as RawYtLyricHit[]),
          fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(expansionQuery)}&entity=song&limit=5`, {
            signal: AbortSignal.timeout(1900),
          })
            .then((r) => (r.ok ? r.json() : { results: [] }))
            .catch(() => ({ results: [] })),
        ]).then(([cSv, cDz, eYtm, eYt, eIt]) => {
          correctedSaavn.push(...(cSv || []));
          if (Array.isArray(cDz?.data)) correctedDeezer.push(...cDz.data);
          expYtmHits.push(...(eYtm || []));
          expYtHits.push(...(eYt || []));
          if (Array.isArray(eIt?.results)) expItunes.push(...eIt.results);
        })
      );
    }

    if (spacedDiffersFromPrimary && (spacedDiffersFromExp || !runExpansionFetch)) {
      stage15Tasks.push(
        Promise.all([
          fetchSaavnResults(spacedVariantQuery, 8, 2000).catch(() => []),
          fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(spacedVariantQuery)}&limit=8`, {
            signal: AbortSignal.timeout(2000),
          })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .catch(() => ({ data: [] })),
          searchYouTubeMusicCatalog(spacedVariantQuery, 2000).catch(() => [] as YtmTrackCandidate[]),
          fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(spacedVariantQuery)}&entity=song&limit=6`, {
            signal: AbortSignal.timeout(2000),
          })
            .then((r) => (r.ok ? r.json() : { results: [] }))
            .catch(() => ({ results: [] })),
        ]).then(([sSv, sDz, sYtm, sIt]) => {
          correctedSaavn.push(...(sSv || []));
          if (Array.isArray(sDz?.data)) correctedDeezer.push(...sDz.data);
          expYtmHits.push(...(sYtm || []));
          if (Array.isArray(sIt?.results)) expItunes.push(...sIt.results);
        })
      );
    }

    if (stage15Tasks.length > 0) {
      await Promise.all(stage15Tasks);
    }

    const allYtmHits = [
      ...ytmHits,
      ...expYtmHits.map((e, i) => ({ ...e, rankIndex: ytmHits.length + i })),
    ];
    const allYtRawHits = [...ytLyricRawHits, ...expYtHits];

    // Map YouTube raw hits that actually prove snippet/lyric overlap
    const ytHitByKey = new Map<string, { hit: RawYtLyricHit; snippetMatched: boolean }>();
    for (const hit of allYtRawHits) {
      const snippetMatched = hasYouTubeSnippetContentMatch(hit, primarySearch);
      for (const p of extractYouTubeSeedPairs(hit)) {
        const k = `${cleanTitleForLookup(p.title)}:::${normalizeForComparison(p.artist.split(',')[0])}`;
        if (!ytHitByKey.has(k) || (snippetMatched && !ytHitByKey.get(k)!.snippetMatched)) {
          ytHitByKey.set(k, { hit, snippetMatched });
        }
      }
    }

    // Surface genuine viral YouTube crossovers ("sajan sajan x batman") directly as top candidates
    if (crossoverOps) {
      for (const hit of allYtRawHits) {
        if (isEmojiOrStylizedSpamCandidate(hit.rawTitle, hit.channel)) continue;
        if (isJunkMusicText(hit.rawTitle, q)) continue;
        const cleanedCrossover = cleanCrossoverTitleAndArtist(hit.rawTitle, hit.channel);
        if (isJunkMusicText(cleanedCrossover.title, q)) continue;
        const combinedNorm = normalizeForComparison(`${hit.rawTitle} ${hit.channel}`);
        const leftCov = phraseTokenCoverage(crossoverOps.left, combinedNorm);
        const rightCov = phraseTokenCoverage(crossoverOps.right, combinedNorm);
        if (leftCov >= 0.72 && rightCov >= 0.72 && (hit.viewCount >= 50_000 || hit.verifiedChannel || hit.pos <= 3)) {
          const crossScore = 3900 + Math.min(950, Math.round(Math.log10(Math.max(10_000, hit.viewCount)) * 130)) + Math.max(0, 200 - hit.pos * 40);
          recordCandidate({
            title: cleanedCrossover.title,
            artist: cleanedCrossover.artist,
            album: 'Viral Crossover',
            genre: 'Crossover',
            lyricsMatched: true,
            ytSnippetMatched: true,
            detectedFromMode: 'catalog',
            score: crossScore,
            sourceTag: 'yt',
            crossoverVideo: {
              videoId: hit.videoId,
              title: cleanedCrossover.title,
              artist: cleanedCrossover.artist,
              durationSeconds: hit.durationSeconds || 180,
              views: hit.views,
              viewCount: hit.viewCount,
            },
          });
        }
      }
    }

    const qCleanTitleLookup = cleanTitleForLookup(effectiveTypoCorrection || primarySearch);
    const qClassicKeyLookup = canonicalClassicTitleKey(effectiveTypoCorrection || primarySearch);
    const matchesCatalogTitle = (candTitle?: string) => {
      if (!candTitle) return false;
      return (
        areTitleEquivalent(candTitle, effectiveTypoCorrection || primarySearch) ||
        areTitleEquivalent(candTitle, primarySearch) ||
        (Boolean(qClassicKeyLookup) && canonicalClassicTitleKey(candTitle) === qClassicKeyLookup)
      );
    };
    const hasExactCatalogHit = Boolean(
      qCleanTitleLookup &&
        (allYtmHits.some((y) => y.isOfficialSong && matchesCatalogTitle(y.title)) ||
          [...(deezerRes?.data || []), ...correctedDeezer].some(
            (d: any) => matchesCatalogTitle(d?.title) && normalizeEffectiveDeezerRank(d?.rank) >= 120_000
          ) ||
          [...(saavnRaw || []), ...(correctedSaavn || [])].some(
            (s: any) => matchesCatalogTitle(s?.title) && (parseInt(s?.play_count || '0', 10) || 0) >= 100_000
          ) ||
          Boolean(findRegistryVideoId(primarySearch, '')))
    );

    // Score direct YouTube Music Knowledge Graph hits strictly (NEVER hardcode lyricsMatched: true or fake 5M views!)
    for (const ytm of allYtmHits) {
      const k = `${cleanTitleForLookup(ytm.title)}:::${normalizeForComparison(ytm.artist.split(',')[0])}`;
      const snippetMatched = Boolean(ytHitByKey.get(k)?.snippetMatched);
      const rawYtmTitle = ytm.rawTitle || ytm.title;
      const score = scoreDetectionCandidate({
        title: ytm.title,
        artist: ytm.artist,
        album: ytm.album,
        ytSnippetMatched: snippetMatched,
        rawQuery: q,
        cleanQuery: effectiveTypoCorrection || primarySearch,
        ytmPos: ytm.rankIndex,
        ytmIsCard: ytm.isCard,
        ytmOfficialSong: ytm.isOfficialSong,
        ytViews: ytm.views || 0,
        hasRegistry: Boolean(findRegistryVideoId(ytm.title, ytm.artist)),
        exactTitleExistsElsewhere: hasExactCatalogHit,
        unrequestedFeatVariant: hasUnrequestedFeatVariant(rawYtmTitle, q),
      });
      if (score >= 950) {
        recordCandidate({
          title: ytm.title,
          rawTitle: rawYtmTitle,
          artist: ytm.artist,
          album: ytm.album,
          genre: 'Original Master',
          lyricsMatched: false,
          ytSnippetMatched: snippetMatched,
          detectedFromMode: isClueStyle ? 'clue' : 'catalog',
          score,
          sourceTag: 'ytm',
        });
      }
    }

    // Stage 2: Build Diverse Verification Seeds (Gemini Clue + YTM + YouTube Raw + iTunes Oracles + Wiki)
    interface VerificationSeed {
      title: string;
      artist: string;
      itunesPos?: number;
      ytPos?: number;
      ytViews: number;
      ytSnippetMatched?: boolean;
      ytmPos?: number;
      ytmIsCard?: boolean;
      ytmOfficialSong?: boolean;
      geminiConfidence?: number;
    }
    const verificationSeeds: VerificationSeed[] = [];
    const seenSeedKeys = new Set<string>();
    const pushSeed = (seed: VerificationSeed) => {
      const cleanT = String(seed.title || '').trim();
      const cleanA = dedupeArtistString(seed.artist || '');
      if (!cleanT || cleanT.length < 2) return;
      const k = `${cleanTitleForLookup(cleanT)}:::${normalizeForComparison(cleanA)}`;
      if (!k) return;
      const existingIdx = verificationSeeds.findIndex(
        (s) => `${cleanTitleForLookup(s.title)}:::${normalizeForComparison(s.artist)}` === k
      );
      if (existingIdx >= 0) {
        if (seed.geminiConfidence && !verificationSeeds[existingIdx].geminiConfidence) {
          verificationSeeds[existingIdx].geminiConfidence = seed.geminiConfidence;
        }
        if (seed.ytSnippetMatched) verificationSeeds[existingIdx].ytSnippetMatched = true;
        return;
      }
      if (seenSeedKeys.has(k)) return;
      seenSeedKeys.add(k);
      verificationSeeds.push({ ...seed, title: cleanT, artist: cleanA });
    };

    // Priority 1: Verified Gemini Clue Hypotheses (strictly verified below against real catalog & LRCLIB!)
    if (geminiClueRes?.identified && geminiClueRes.confidence >= 0.65) {
      for (const gc of geminiClueRes.candidates) {
        pushSeed({
          title: gc.title,
          artist: gc.artist,
          ytViews: 0,
          geminiConfidence: geminiClueRes.confidence,
        });
      }
    }

    const ytPairsPool: VerificationSeed[] = [];
    for (const hit of allYtRawHits.slice(0, 5)) {
      const snipHit = hasYouTubeSnippetContentMatch(hit, primarySearch);
      for (const p of extractYouTubeSeedPairs(hit)) {
        ytPairsPool.push({
          title: p.title,
          artist: p.artist,
          ytPos: hit.pos,
          ytViews: hit.viewCount,
          ytSnippetMatched: snipHit,
        });
      }
    }
    const itunesTopSeeds: VerificationSeed[] = [];
    for (const [idx, item] of ([...(itunesRes?.results || []), ...expItunes].slice(0, 3)).entries()) {
      if (!item?.trackName || !item?.artistName) continue;
      const cleanT =
        decodeHtmlEntities(item.trackName).replace(/[\(\[]\s*(official|remix|feat\.|ft\.).*?[\)\]]/gi, '').trim() ||
        item.trackName;
      itunesTopSeeds.push({
        title: cleanT,
        artist: decodeHtmlEntities(item.artistName),
        itunesPos: idx,
        ytViews: 0,
      });
    }

    const maxLoop = Math.max(allYtmHits.slice(0, 3).length, ytPairsPool.length, itunesTopSeeds.length);
    for (let idx = 0; idx < maxLoop; idx++) {
      if (idx < 3 && allYtmHits[idx]) {
        const ytm = allYtmHits[idx];
        pushSeed({
          title: ytm.title,
          artist: ytm.artist,
          ytViews: ytm.views || 0,
          ytmPos: ytm.rankIndex,
          ytmIsCard: ytm.isCard,
          ytmOfficialSong: ytm.isOfficialSong,
        });
      }
      if (ytPairsPool[idx]) pushSeed(ytPairsPool[idx]);
      if (itunesTopSeeds[idx]) pushSeed(itunesTopSeeds[idx]);
    }
    // Also push top clean JioSaavn & Deezer catalog hits into Stage 2 verification so 90s/classic Bollywood & regional hits undergo LRCLIB & cross-catalog verification
    for (const sv of (saavnRaw || []).slice(0, 3)) {
      if (!sv?.title) continue;
      const m = extractSaavnTrackMetadata(sv);
      if (m.title && m.artist && m.artist !== 'Unknown Artist') {
        pushSeed({ title: m.title, artist: m.artist, ytViews: 0 });
      }
    }
    for (const dz of (deezerRes?.data || []).slice(0, 2)) {
      if (dz?.title && dz?.artist?.name) {
        pushSeed({ title: decodeHtmlEntities(dz.title), artist: decodeHtmlEntities(dz.artist.name), ytViews: 0 });
      }
    }
    for (const wk of wikiHits.slice(0, 2)) {
      for (const qt of wk.quotedTitles.slice(0, 2)) {
        pushSeed({ title: qt, artist: '', ytViews: 0 });
      }
      if (wk.title && !isJunkMusicText(wk.title, q)) {
        pushSeed({ title: wk.title, artist: '', ytViews: 0 });
      }
    }

    const skipStage2ForExactCatalog =
      stage1HasExactPrimaryHit && !isLyricStyle && !isClueStyle && !spacedVariantQuery && !geminiClueRes?.identified;
    if (!skipStage2ForExactCatalog && verificationSeeds.length > 0 && (shouldQueryLyrics || isClueStyle || geminiClueRes?.identified || allYtRawHits.length > 0 || allYtmHits.length > 0 || itunesTopSeeds.length > 0)) {
      const limitedSeeds = verificationSeeds.slice(0, 4);
      const verifiedSeeds = await Promise.all(
        limitedSeeds.map(async (seed) => {
          const cleanSeedTitle = stripFeaturedCredits(seed.title).replace(/[\(\[].*?[\)\]]/g, '').trim() || seed.title;
          const cleanSeedArtist = seed.artist.split(',')[0].trim();
          const qCombo = `${cleanSeedTitle} ${cleanSeedArtist}`.trim();
          const [lrcHitsPrimary, dzHits, svHits] = await Promise.all([
            shouldQueryLyrics || (seed.geminiConfidence && isLyricStyle)
              ? fetch(
                  `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanSeedTitle)}${
                    cleanSeedArtist ? `&artist_name=${encodeURIComponent(cleanSeedArtist)}` : ''
                  }`,
                  { headers: lrcHeaders, signal: AbortSignal.timeout(1300) }
                )
                  .then((r) => (r.ok ? r.json() : []))
                  .catch(() => [])
              : Promise.resolve([]),
            fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(qCombo)}&limit=6`, {
              signal: AbortSignal.timeout(1300),
            })
              .then((r) => (r.ok ? r.json() : { data: [] }))
              .catch(() => ({ data: [] })),
            fetchSaavnResults(qCombo, 5, 1300).catch(() => []),
          ]);

          return {
            seed,
            cleanSeedTitle,
            lrcHits: Array.isArray(lrcHitsPrimary) ? lrcHitsPrimary : [],
            dzHits: Array.isArray(dzHits?.data) ? dzHits.data : [],
            svHits: Array.isArray(svHits) ? svHits : [],
          };
        })
      );

      for (const res of verifiedSeeds) {
        const { seed, lrcHits, dzHits, svHits } = res;
        let bestLrc: any = null;
        let bestLyrEval: { ratio: number; exactSubstring: boolean; snippet?: string } = {
          ratio: 0,
          exactSubstring: false,
        };
        for (const lrc of lrcHits.slice(0, 12)) {
          if (!lrc?.trackName || lrc.instrumental) continue;
          const lyrBody = String(lrc.plainLyrics || lrc.syncedLyrics || '');
          const evalRes = measureLyricMatchQuality(lyrBody, primarySearch);
          if (evalRes.exactSubstring || evalRes.ratio > bestLyrEval.ratio) {
            bestLyrEval = evalRes;
            bestLrc = lrc;
            if (evalRes.exactSubstring) break;
          }
        }

        let bestDz: any = null;
        for (const dz of dzHits) {
          if (!dz?.title || !dz?.artist?.name) continue;
          if (isJunkMusicText(dz.title, q, dz.artist.name) || isTributeOrImpostorArtist(dz.artist.name, q) || isFakeCompilationOrBootleg(dz.title, dz.artist.name, dz.album?.title, q)) continue;
          const tCov = phraseTokenCoverage(seed.title, dz.title);
          const revTCov = phraseTokenCoverage(dz.title, seed.title);
          const personMatch = seed.artist ? artistsShareVerifiedPerson(seed.artist, dz.artist.name) : { matched: true, isFirstNameSoundalikeMismatch: false };
          if (personMatch.isFirstNameSoundalikeMismatch) continue;
          const aCov = seed.artist
            ? Math.max(phraseTokenCoverage(seed.artist, dz.artist.name), phraseTokenCoverage(dz.artist.name, seed.artist))
            : 0.8;
          const effDzRank = normalizeEffectiveDeezerRank(dz.rank);
          if (tCov >= 0.72 && revTCov >= 0.68 && (personMatch.matched || aCov >= 0.45) && (!bestDz || effDzRank > normalizeEffectiveDeezerRank(bestDz.rank))) {
            bestDz = dz;
          }
        }

        let bestSvMeta: { title: string; artist: string; album: string; plays: number; language?: string; year?: string } | null = null;
        for (const sv of svHits) {
          if (!sv?.title) continue;
          const m = extractSaavnTrackMetadata(sv);
          const plays = parseInt(sv.play_count || '0', 10) || 0;
          if (isJunkMusicText(m.title, q, m.artist) || isTributeOrImpostorArtist(m.artist, q) || isFakeCompilationOrBootleg(m.title, m.artist, m.album, q)) continue;
          if (isArtistNameStuffedImpostor(m.title, m.artist, plays, 0)) continue;
          const cleanSvTitle = stripFeaturedCredits(m.title)
            .replace(/[\(\[]\s*(?:from\s+["'][^"']+["']|(?:official|full\s*(?:song|video)|lyric(?:al|s)?|hd|4k|part\s*\d+|pt\.?\s*\d+).*?)[\)\]]/gi, '')
            .replace(/\s+/g, ' ')
            .trim() || m.title;
          const tCov = phraseTokenCoverage(seed.title, cleanSvTitle);
          const revTCov = phraseTokenCoverage(cleanSvTitle, seed.title);
          const personMatch = seed.artist ? artistsShareVerifiedPerson(seed.artist, m.artist) : { matched: true, isFirstNameSoundalikeMismatch: false };
          if (personMatch.isFirstNameSoundalikeMismatch) continue;
          const aCov = seed.artist
            ? Math.max(phraseTokenCoverage(seed.artist, m.artist), phraseTokenCoverage(m.artist, seed.artist))
            : 0.8;
          if (tCov >= 0.72 && revTCov >= 0.68 && (personMatch.matched || aCov >= 0.45) && (!bestSvMeta || plays > bestSvMeta.plays)) {
            bestSvMeta = {
              title: cleanSvTitle,
              artist: m.artist,
              album: m.album,
              plays,
              language: sv.language,
              year: sv.year ? String(sv.year) : undefined,
            };
          }
        }

        // Reject unverified Gemini hallucinations that don't exist in any real catalog!
        const hasCatalogConfirmation = Boolean(bestDz || bestSvMeta || bestLrc);
        if (seed.geminiConfidence && !hasCatalogConfirmation && !seed.ytPos && !seed.ytmPos) {
          continue;
        }

        const rawChosenTitle = bestDz?.title || bestSvMeta?.title || bestLrc?.trackName || seed.title;
        const chosenTitle = stripFeaturedCredits(rawChosenTitle);
        const chosenArtist = dedupeArtistString(bestDz?.artist?.name || bestSvMeta?.artist || bestLrc?.artistName || seed.artist);
        const chosenAlbum = bestDz?.album?.title || bestSvMeta?.album || bestLrc?.albumName || '';
        const effBestDzRank = normalizeEffectiveDeezerRank(bestDz?.rank);
        const bestSvPlays = bestSvMeta?.plays || 0;

        if (!chosenTitle || !chosenArtist || isCorporateOrMovieArtistNoise(chosenArtist, chosenTitle, chosenAlbum)) continue;

        const score = scoreDetectionCandidate({
          title: chosenTitle,
          artist: chosenArtist,
          album: chosenAlbum,
          releaseYear: bestSvMeta?.year,
          lyricBoost: bestLyrEval,
          ytSnippetMatched: seed.ytSnippetMatched,
          geminiConfidence: hasCatalogConfirmation ? seed.geminiConfidence : 0,
          rawQuery: q,
          cleanQuery: primarySearch,
          playCount: bestSvPlays,
          deezerRank: effBestDzRank,
          itunesPos: seed.itunesPos,
          ytPos: seed.ytPos,
          ytViews: seed.ytViews,
          ytmPos: seed.ytmPos,
          ytmIsCard: seed.ytmIsCard,
          ytmOfficialSong: seed.ytmOfficialSong,
          hasRegistry: Boolean(findRegistryVideoId(chosenTitle, chosenArtist)),
          exactTitleExistsElsewhere: hasExactCatalogHit,
          unrequestedFeatVariant: hasUnrequestedFeatVariant(rawChosenTitle, q),
        });

        const hasVerifiedLyricHit = bestLyrEval.exactSubstring || bestLyrEval.ratio >= 0.66;
        const consensusBonus =
          (hasVerifiedLyricHit ? 1100 : 0) +
          (effBestDzRank >= 250000 ? 450 : 0) +
          (bestSvPlays >= 500000 ? 450 : 0);

        if (score + consensusBonus >= 1000) {
          recordCandidate({
            title: chosenTitle,
            rawTitle: rawChosenTitle,
            artist: chosenArtist,
            album: chosenAlbum,
            genre: bestSvMeta?.language ? bestSvMeta.language.toUpperCase() : 'Original Master',
            language: bestSvMeta?.language,
            releaseYear: bestSvMeta?.year,
            lyricsMatched: hasVerifiedLyricHit || Boolean(seed.ytSnippetMatched),
            matchedLyricSnippet: bestLyrEval.snippet,
            lyricRatio: bestLyrEval.ratio,
            lyricExact: bestLyrEval.exactSubstring,
            ytSnippetMatched: Boolean(seed.ytSnippetMatched),
            geminiGrounded: Boolean(seed.geminiConfidence && hasCatalogConfirmation && seed.geminiConfidence >= 0.72),
            detectedFromMode: hasVerifiedLyricHit
              ? 'lyrics'
              : seed.geminiConfidence && isClueStyle
              ? 'clue'
              : isLyricStyle && (seed.ytSnippetMatched || seed.geminiConfidence)
              ? 'lyrics'
              : effectiveTypoCorrection
              ? 'typo'
              : 'catalog',
            score: score + consensusBonus,
            playCount: bestSvPlays,
            deezerRank: effBestDzRank,
            sourceTag: seed.geminiConfidence
              ? 'gemini'
              : bestDz
              ? 'deezer'
              : bestSvMeta
              ? 'saavn'
              : typeof seed.ytmPos === 'number'
              ? 'ytm'
              : 'yt',
          });
        }
      }
    }

    // Score direct JioSaavn hits
    for (const item of [...saavnRaw, ...saavnMovieRaw, ...saavnPhonetic, ...correctedSaavn]) {
      if (!item?.title) continue;
      const meta = extractSaavnTrackMetadata(item);
      const rawSvTitle = meta.title;
      const title = stripFeaturedCredits(rawSvTitle)
        .replace(/[\(\[]\s*(?:from\s+["'][^"']+["']|(?:official|full\s*(?:song|video)|lyric(?:al|s)?|hd|4k|part\s*\d+|pt\.?\s*\d+).*?)[\)\]]/gi, '')
        .replace(/\s+/g, ' ')
        .trim() || rawSvTitle;
      const artist = dedupeArtistString(meta.artist);
      const album = meta.album;
      const plays = parseInt(item.play_count || '0', 10) || 0;
      if (!artist || artist === 'Unknown Artist') continue;
      if (isArtistNameStuffedImpostor(title, artist, plays, 0)) continue;
      const relYear = item.year ? String(item.year) : undefined;
      const score = scoreDetectionCandidate({
        title,
        artist,
        album,
        releaseYear: relYear,
        rawQuery: q,
        cleanQuery: detectedCleanQuery,
        playCount: plays,
        hasRegistry: Boolean(findRegistryVideoId(title, artist)),
        exactTitleExistsElsewhere: hasExactCatalogHit,
        unrequestedFeatVariant: hasUnrequestedFeatVariant(rawSvTitle, q),
      });
      if (score >= 700) {
        recordCandidate({
          title,
          rawTitle: rawSvTitle,
          artist,
          album,
          genre: item.language ? item.language.toUpperCase() : 'Indian Music',
          language: item.language,
          releaseYear: relYear,
          lyricsMatched: false,
          detectedFromMode: isClueStyle ? 'clue' : effectiveTypoCorrection ? 'typo' : 'catalog',
          score: score + (plays >= 200_000 ? 120 : 0),
          playCount: plays,
          sourceTag: 'saavn',
        });
      }
    }

    // Score direct iTunes hits
    for (const [idx, item] of ([...(itunesRes?.results || []), ...expItunes]).entries()) {
      if (!item?.trackName || !item?.artistName) continue;
      const rawItTitle = decodeHtmlEntities(item.trackName);
      const title = stripFeaturedCredits(
        rawItTitle.replace(/[\(\[]\s*(official|remix|feat\.|ft\.).*?[\)\]]/gi, '').trim() || item.trackName
      );
      const artist = dedupeArtistString(decodeHtmlEntities(item.artistName));
      const album = decodeHtmlEntities(item.collectionName || '');
      if (isArtistNameStuffedImpostor(title, artist, 0, 0)) continue;
      const score = scoreDetectionCandidate({
        title,
        artist,
        album,
        releaseYear: item.releaseDate ? item.releaseDate.slice(0, 4) : undefined,
        rawQuery: q,
        cleanQuery: detectedCleanQuery,
        itunesPos: Math.min(idx, 7),
        hasRegistry: Boolean(findRegistryVideoId(title, artist)),
        exactTitleExistsElsewhere: hasExactCatalogHit,
        unrequestedFeatVariant: hasUnrequestedFeatVariant(rawItTitle, q),
      });
      if (score >= 700) {
        recordCandidate({
          title,
          rawTitle: rawItTitle,
          artist,
          album,
          genre: item.primaryGenreName || 'Pop',
          releaseYear: item.releaseDate ? item.releaseDate.slice(0, 4) : undefined,
          lyricsMatched: false,
          detectedFromMode: isClueStyle ? 'clue' : effectiveTypoCorrection ? 'typo' : 'catalog',
          score,
          sourceTag: 'itunes',
        });
      }
    }

    // Score direct Deezer hits
    for (const item of [...(deezerRes?.data || []), ...correctedDeezer]) {
      if (!item?.title || !item?.artist?.name) continue;
      const rawDzTitle = decodeHtmlEntities(item.title);
      const title = stripFeaturedCredits(rawDzTitle);
      const artist = dedupeArtistString(decodeHtmlEntities(item.artist.name));
      const album = decodeHtmlEntities(item.album?.title || '');
      const dzRank = normalizeEffectiveDeezerRank(item.rank);
      if (isArtistNameStuffedImpostor(title, artist, 0, dzRank)) continue;
      const score = scoreDetectionCandidate({
        title,
        artist,
        album,
        rawQuery: q,
        cleanQuery: detectedCleanQuery,
        deezerRank: dzRank,
        hasRegistry: Boolean(findRegistryVideoId(title, artist)),
        exactTitleExistsElsewhere: hasExactCatalogHit,
        unrequestedFeatVariant: hasUnrequestedFeatVariant(rawDzTitle, q),
      });
      if (score >= 700) {
        recordCandidate({
          title,
          rawTitle: rawDzTitle,
          artist,
          album,
          genre: 'Original Master',
          lyricsMatched: false,
          detectedFromMode: effectiveTypoCorrection ? 'typo' : 'catalog',
          score,
          deezerRank: dzRank,
          sourceTag: 'deezer',
        });
      }
    }

    for (const mb of mbResults || []) {
      if (!mb?.title || !mb?.artist) continue;
      const artistClean = dedupeArtistString(mb.artist);
      if (isArtistNameStuffedImpostor(mb.title, artistClean, 0, 0)) continue;
      const score = scoreDetectionCandidate({
        title: mb.title,
        artist: artistClean,
        album: mb.album || '',
        rawQuery: q,
        cleanQuery: effectiveTypoCorrection || primarySearch,
        hasRegistry: Boolean(findRegistryVideoId(mb.title, artistClean)),
        exactTitleExistsElsewhere: hasExactCatalogHit,
        unrequestedFeatVariant: hasUnrequestedFeatVariant(mb.title, q),
      });
      if (score >= 700) {
        recordCandidate({
          title: mb.title,
          rawTitle: mb.title,
          artist: artistClean,
          album: mb.album || '',
          genre: 'Original Master',
          releaseYear: mb.releaseYear,
          lyricsMatched: false,
          detectedFromMode: 'catalog',
          score: score + 20,
          sourceTag: 'musicbrainz',
        });
      }
    }

    // Score direct LRCLIB lyric matches
    const combinedLrcHits = [
      ...(Array.isArray(lrcRes) ? lrcRes : []),
      ...(Array.isArray(lrcWindowRes) ? lrcWindowRes : []),
      ...(Array.isArray(lrcExtraWindowRes) ? lrcExtraWindowRes : []),
      ...(Array.isArray(lrcKeywordRes) ? lrcKeywordRes : []),
    ];
    if (combinedLrcHits.length > 0) {
      for (const lrc of combinedLrcHits.slice(0, 24)) {
        if (!lrc?.trackName || !lrc?.artistName || lrc.instrumental) continue;
        const artistClean = dedupeArtistString(lrc.artistName);
        if (isArtistNameStuffedImpostor(lrc.trackName, artistClean, 0, 0)) continue;
        const lyrText = String(lrc.plainLyrics || lrc.syncedLyrics || '');
        const lyrEval = measureLyricMatchQuality(lyrText, primarySearch);
        const score = scoreDetectionCandidate({
          title: lrc.trackName,
          artist: artistClean,
          album: lrc.albumName || '',
          lyricBoost: lyrEval,
          rawQuery: q,
          cleanQuery: primarySearch,
          hasRegistry: Boolean(findRegistryVideoId(lrc.trackName, artistClean)),
          exactTitleExistsElsewhere: hasExactCatalogHit,
          unrequestedFeatVariant: hasUnrequestedFeatVariant(lrc.trackName, q),
        });
        if (score >= 1200) {
          recordCandidate({
            title: lrc.trackName,
            rawTitle: lrc.trackName,
            artist: artistClean,
            album: lrc.albumName || '',
            genre: 'Original Master',
            lyricsMatched: true,
            matchedLyricSnippet: lyrEval.snippet,
            lyricRatio: lyrEval.ratio,
            lyricExact: lyrEval.exactSubstring,
            detectedFromMode: 'lyrics',
            score: score + (lyrEval.exactSubstring ? 600 : 150),
            sourceTag: 'lrclib',
          });
        }
      }
    }
  } catch (err) {
    console.warn('Dynamic lookup error in open song detect:', err);
  }

  const candidateList = Array.from(candidateMap.values());
  // Compare merged play counts and Deezer ranks across same-title candidates so 1.8M+ / dominant studio classics beat obscure covers & soundalikes
  for (const cand of candidateList) {
    const cLookup = cleanTitleForLookup(cand.title);
    const cClassic = canonicalClassicTitleKey(cand.title);
    const cPlays = cand.playCount || 0;
    const cRank = normalizeEffectiveDeezerRank(cand.deezerRank);
    const cIsCanon = matchesCanonicalOriginalArtist(cand.title, cand.artist, cand.album);
    const hasHighPlayClassicSibling = candidateList.some((other) => {
      if (other === cand) return false;
      const oLookup = cleanTitleForLookup(other.title);
      const oClassic = canonicalClassicTitleKey(other.title);
      const sameTitleOrAlias = Boolean(
        (cLookup && areTitleEquivalent(oLookup, cLookup)) ||
          (cClassic && oClassic && cClassic === oClassic)
      );
      if (!sameTitleOrAlias) return false;
      return (other.playCount || 0) >= 1_000_000 || normalizeEffectiveDeezerRank(other.deezerRank) >= 600_000;
    });
    if (hasHighPlayClassicSibling) {
      const cIsClassicAuthentic = cIsCanon || isEraAuthenticArtist(cand.artist);
      if (!cIsClassicAuthentic && cPlays < 120_000 && (cPlays > 0 || cRank < 350_000)) {
        cand.score -= 2200;
      } else if ((cPlays >= 1_000_000 || cRank >= 650_000 || cIsClassicAuthentic) && !extractTrackVariantTag(cand.title)) {
        cand.score += 1200;
      }
    }
    // Also stop an obscure short-title track (e.g. "Woh Lamhe" 83K, "Kahani Suno" 52K) from beating an iconic prefix-extended original ("Woh Lamhe Woh Baatein" 49M, "Kahani Suno 2.0")
    if (cLookup && cLookup.split(' ').length >= 2 && !cIsCanon && cPlays < 150_000 && cRank < 200_000) {
      const megaPrefixSibling = candidateList.find((other) => {
        if (other === cand || extractTrackVariantTag(other.title)) return false;
        const oLookup = cleanTitleForLookup(other.title);
        if (!oLookup || !oLookup.startsWith(`${cLookup} `)) return false;
        const oPlays = other.playCount || 0;
        const oRank = normalizeEffectiveDeezerRank(other.deezerRank);
        return (
          oPlays >= 5_000_000 ||
          oRank >= 700_000 ||
          (cPlays < 100_000 && cRank < 80_000 && oRank >= 240_000)
        );
      });
      if (megaPrefixSibling) {
        cand.score -= 1600;
        megaPrefixSibling.score += 900;
      }
    }
  }
  const candidates = candidateList.sort((a, b) => b.score - a.score);
  let winner = candidates.find((cand) =>
    isQualifiedDetectionWinner({
      ...cand,
      rawQuery: q,
      cleanQuery: detectedCleanQuery,
    })
  );

  // Stage 2 Rescue: If Stage 1 catalog + LRCLIB yielded no strong winner and Gemini hadn't already run, ask Gemini & cross-verify once
  if (
    (!winner || winner.score < 1650) &&
    !shouldRunGemini &&
    ai &&
    Date.now() >= geminiQuotaExhaustedUntil &&
    !isUrlQuery &&
    searchTokenCount >= 1 &&
    searchTokenCount <= 8
  ) {
    const rescueClue = await identifySongCluesWithGemini(q, primarySearch, 2400).catch(() => null);
    if (rescueClue?.identified && rescueClue.confidence >= 0.78 && rescueClue.candidates[0]) {
      const topPick = rescueClue.candidates[0];
      const rescueQuery = `${topPick.title} ${topPick.artist}`.trim();
      const [rSv, rDz] = await Promise.all([
        fetchSaavnResults(rescueQuery, 3, 2000).catch(() => []),
        fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(rescueQuery)}&limit=3`, { signal: AbortSignal.timeout(2000) })
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .catch(() => ({ data: [] })),
      ]);
      const topDz = Array.isArray(rDz?.data) ? rDz.data[0] : null;
      const topSv = Array.isArray(rSv) ? rSv[0] : null;
      const svMeta = topSv ? extractSaavnTrackMetadata(topSv) : null;
      if (topDz || svMeta) {
        const resTitle = decodeHtmlEntities(topDz?.title || svMeta?.title || topPick.title);
        const resArtist = dedupeArtistString(topDz?.artist?.name || svMeta?.artist || topPick.artist);
        const resAlbum = decodeHtmlEntities(topDz?.album?.title || svMeta?.album || topPick.albumOrMovie || '');
        if (!isEmojiOrStylizedSpamCandidate(resTitle, resArtist) && !isTributeOrImpostorArtist(resArtist, q)) {
          return {
            canonicalTitle: resTitle,
            canonicalArtist: resArtist,
            albumOrMovie: resAlbum || undefined,
            releaseYear: topSv?.year ? String(topSv.year) : topPick.releaseYear,
            language: topSv?.language,
            genre: 'Original Master',
            detectedFromMode: isClueStyle ? 'clue' : 'lyrics',
            matchReason: buildMatchReasonLabel(isClueStyle ? 'clue' : 'lyrics'),
            confidencePercent: Math.min(94, Math.round(rescueClue.confidence * 100)),
            explanation: `${resTitle} by ${resArtist}${resAlbum ? ` (${resAlbum})` : ''}`,
            searchKeywords: `${resTitle} ${resArtist}`.trim(),
            similarRecommended: rescueClue.candidates.slice(1, 3).map((c) => ({ title: c.title, artist: c.artist })),
          };
        }
      }
    }
  }

  if (winner) {
    const cleanArtist = dedupeArtistString(winner.artist);
    const confidencePercent = winner.score >= 3800 ? 99 : winner.score >= 2400 ? 95 : winner.score >= 1600 ? 89 : 82;
    const altList = candidates
      .filter((c) => {
        if (normalizeForComparison(c.title) === normalizeForComparison(winner.title) || c.score < 1350) return false;
        if (!wantsOriginalVersion && extractTrackVariantTag(c.title)) return false;
        if (isTributeOrImpostorArtist(c.artist, q) || isFakeCompilationOrBootleg(c.title, c.artist, c.album, q)) return false;
        return true;
      })
      .filter((c, i, arr) => arr.findIndex((x) => normalizeForComparison(x.title) === normalizeForComparison(c.title)) === i)
      .slice(0, 3)
      .map((c) => ({ title: c.title, artist: dedupeArtistString(c.artist) }));

    return {
      canonicalTitle: winner.title,
      canonicalArtist: cleanArtist,
      albumOrMovie: winner.album || undefined,
      releaseYear: winner.releaseYear,
      language: winner.language,
      genre: winner.genre || 'Original Master',
      matchedLyricSnippet: winner.matchedLyricSnippet,
      detectedFromMode: winner.detectedFromMode,
      matchReason: buildMatchReasonLabel(winner.detectedFromMode),
      confidencePercent,
      explanation: `${winner.title} by ${cleanArtist}${winner.album ? ` (${winner.album})` : ''}`,
      searchKeywords: `${winner.title} ${cleanArtist}`.trim(),
      alternativeQueries: altList
        .filter(
          (a) =>
            a.title &&
            !/\b(?:superhit\s+music|t-?series|sony\s+music|zee\s+music|yrf\s+music|tips\s+official|saregama|jukebox|full\s+song|whatsapp\s+status|karaoke|ringtone|mp3|vevo|official\s+channel)\b/i.test(
              `${a.title} ${a.artist || ''}`
            )
        )
        .map((a) => {
          const primary = String(a.artist || '').split(',')[0].trim();
          return primary ? `${a.title} — ${primary}` : a.title;
        }),
      similarRecommended: altList,
      crossoverVideo: winner.crossoverVideo,
    };
  }

  return {
    canonicalTitle: '',
    canonicalArtist: '',
    detectedFromMode: 'catalog',
    confidencePercent: 0,
    explanation: 'No verified song match found.',
    searchKeywords: '',
    similarRecommended: [],
  };
}

const aiDetectionCache = new BoundedTtlCache<string, AiDetectedMusic>(260, 3600000);
let geminiQuotaExhaustedUntil = 0;

// Grounded Multi-Engine + Gemini 4 Song Detector
async function runUnlimitedOpenSongDetection(query: string): Promise<AiDetectedMusic> {
  const capped = String(query || '').trim().slice(0, 500);
  const normKey = capped.toLowerCase();
  const cached = aiDetectionCache.get(normKey);
  if (cached) {
    return cached;
  }

  const detected = await resolveMusicQueryIntelligently(capped);
  if (detected.canonicalTitle && detected.canonicalArtist && detected.confidencePercent >= 75) {
    aiDetectionCache.set(normKey, detected);
  }
  return detected;
}

async function verifyAndRankDetectedTracks(aiDetection: AiDetectedMusic, rawQuery: string) {
  if (!aiDetection || !aiDetection.canonicalTitle) {
    return { verifiedTrack: null, relatedTracks: [] };
  }

  // Movie-Only Soundtrack Mode: preserve and enrich ALL original songs of the detected movie
  if (
    aiDetection.detectedFromMode === 'movie' &&
    Array.isArray(aiDetection.movieSoundtrackTracks) &&
    aiDetection.movieSoundtrackTracks.length > 0
  ) {
    const ostTracks = aiDetection.movieSoundtrackTracks.slice(0, 18);
    const targetMovie = aiDetection.albumOrMovie || rawQuery;
    await resolveAuthenticArtworkForTracks(ostTracks, 10, targetMovie);
    stripRemainingCompilationBanners(ostTracks, targetMovie);
    const lead = ostTracks[0] || null;
    if (lead && !lead.youtubeVideoId) {
      const regVid = findRegistryVideoId(lead.title, lead.artist);
      if (regVid) {
        lead.youtubeVideoId = regVid;
        lead.hasOfficialVideo = true;
      }
    }
    return { verifiedTrack: lead, relatedTracks: ostTracks.slice(1) };
  }

  const cleanCanonTitle = stripFeaturedCredits(String(aiDetection.canonicalTitle || ''))
    .replace(/[\(\[].*?[\)\]]/g, ' ')
    .replace(/[|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const aliasCanonTitle = canonicalClassicTitleKey(cleanCanonTitle || aiDetection.canonicalTitle);
  const effectiveTitleQuery =
    aliasCanonTitle && normalizeForComparison(aliasCanonTitle) !== normalizeForComparison(cleanCanonTitle)
      ? aliasCanonTitle
      : cleanCanonTitle;
  const primaryCanonArtist = stripFeaturedCredits(String(aiDetection.canonicalArtist || ''))
    .split(/[,&]/)[0]
    .trim();
  const baseSearchTarget =
    aiDetection.canonicalArtist.includes(',') || aiDetection.canonicalArtist.includes('&')
      ? `${cleanCanonTitle || aiDetection.canonicalTitle} ${primaryCanonArtist}`.trim()
      : aiDetection.searchKeywords || `${cleanCanonTitle || aiDetection.canonicalTitle} ${aiDetection.canonicalArtist}`;
  const searchQuery = stripFeaturedCredits(baseSearchTarget)
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const encoded = encodeURIComponent(searchQuery);
  const titleQueryDiffers =
    Boolean(effectiveTitleQuery) &&
    effectiveTitleQuery.length >= 2 &&
    normalizeForComparison(effectiveTitleQuery) !== normalizeForComparison(searchQuery);
  const hasKnownRegVid = Boolean(findRegistryVideoId(aiDetection.canonicalTitle, aiDetection.canonicalArtist));

  const [saavnResults, saavnTitleResults, deezerRes, deezerTitleRes, itunesRes, ytVideos] = await Promise.all([
    fetchSaavnResults(searchQuery, 12, 1800),
    titleQueryDiffers ? fetchSaavnResults(effectiveTitleQuery, 8, 1700).catch(() => []) : Promise.resolve([]),
    fetch(`https://api.deezer.com/search/track?q=${encoded}&limit=10`, { signal: AbortSignal.timeout(1800) })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .catch(() => ({ data: [] })),
    titleQueryDiffers
      ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(effectiveTitleQuery)}&limit=8`, { signal: AbortSignal.timeout(1700) })
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .catch(() => ({ data: [] }))
      : Promise.resolve({ data: [] }),
    fetch(`https://itunes.apple.com/search?term=${encoded}&entity=song&limit=10`, { signal: AbortSignal.timeout(1700) })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .catch(() => ({ results: [] })),
    hasKnownRegVid
      ? Promise.resolve([] as any[])
      : Promise.race([
          searchYouTubeOfficialMusicVideos(searchQuery, 4, false, { maxAttempts: 1, timeoutMs: 1200 }),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1300)),
        ]),
  ]);

  const verifiedTracks: any[] = [];
  const targetPhrase = `${aiDetection.canonicalTitle} ${aiDetection.canonicalArtist}`.trim();

  const pushOrMergeVerified = (cand: any) => {
    cand.artist = dedupeArtistString(cand.artist);
    cand.rank = normalizeEffectiveDeezerRank(cand.rank);
    if (isEmojiOrStylizedSpamCandidate(cand.title, cand.artist)) return;
    if (isTributeOrImpostorArtist(cand.artist, rawQuery)) return;
    if (isUnrequestedJunkOrSlopTrack({ title: cand.title, artist: cand.artist, album: cand.album, query: rawQuery })) return;
    const existing = verifiedTracks.find((t) => areSameSongRecording(t, cand));
    if (existing) {
      for (const src of cand.availableSources || []) {
        if (!existing.availableSources.some((s: any) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
          existing.availableSources.push(src);
        }
      }
      const existingCanon = matchesCanonicalOriginalArtist(existing.title, existing.artist, existing.album);
      const candCanon = matchesCanonicalOriginalArtist(cand.title, cand.artist, cand.album);
      const existingHasTag = /[\(\[]/.test(existing.title || '');
      const candHasTag = /[\(\[]/.test(cand.title || '');
      const effCandRank = normalizeEffectiveDeezerRank(cand.rank);
      const effExistingRank = normalizeEffectiveDeezerRank(existing.rank);
      const candDominatesPlays =
        (cand.playCount || 0) >= 500_000 && (cand.playCount || 0) >= Math.max(1, existing.playCount || 0) * 10;
      const aiCanonArtNorm = normalizeForComparison(aiDetection.canonicalArtist || '');
      const candMatchesAiCanon = Boolean(aiCanonArtNorm && phraseTokenCoverage(aiCanonArtNorm, normalizeForComparison(cand.artist)) >= 0.75);
      const canonArtistsForVerified =
        CANONICAL_ORIGINAL_ARTISTS[cleanTitleForLookup(cand.title)] ||
        CANONICAL_ORIGINAL_ARTISTS[canonicalClassicTitleKey(cand.title)] ||
        [];
      const exArtLookup = cleanTitleForLookup(existing.artist || '');
      const candArtLookup = cleanTitleForLookup(cand.artist || '');
      const candDropsCanonicalArtist =
        canonArtistsForVerified.length > 0 &&
        canonArtistsForVerified.some((c) => exArtLookup.includes(c) && !candArtLookup.includes(c));
      const existingHasExtraGuest =
        !candDropsCanonicalArtist &&
        existing.artist.split(',').length > cand.artist.split(',').length &&
        candMatchesAiCanon &&
        !normalizeForComparison(rawQuery).includes(
          normalizeForComparison(existing.artist.split(',').slice(cand.artist.split(',').length).join(' '))
        );
      const shouldUpgradeIdentity =
        (candCanon && !existingCanon) ||
        candDominatesPlays ||
        existingHasExtraGuest ||
        (!candDropsCanonicalArtist && !candHasTag && existingHasTag && effCandRank >= effExistingRank) ||
        (!isTributeOrImpostorArtist(cand.artist) && isTributeOrImpostorArtist(existing.artist));

      const incomingArt = normalizeServerArtworkUrl(cand.highResArtworkUrl || cand.artworkUrl);
      const incomingAlbUnreqFeat = hasUnrequestedFeatVariant(cand.album || '', targetPhrase) && !candCanon;
      const incomingAlbIsValid = Boolean(
        cand.album &&
          !incomingAlbUnreqFeat &&
          !isPlaylistOrCompilationAlbumServer(cand.album, cand.artist, cand.title, targetPhrase) &&
          !isLiveConcertAlbumServer(cand.album, targetPhrase)
      );
      const allowArtSwap = Boolean(incomingArt && shouldReplaceTrackArtworkServer(existing, cand, targetPhrase));
      const existingAlbIsEmptyOrComp =
        !existing.album ||
        isPlaylistOrCompilationAlbumServer(existing.album, existing.artist, existing.title, targetPhrase);

      if (shouldUpgradeIdentity) {
        existing.title = cand.title;
        if (!candDropsCanonicalArtist) {
          existing.artist = cand.artist;
        }
        if (cand.releaseDate) existing.releaseDate = cand.releaseDate;
        if (cand.primarySource && (allowArtSwap || !existing.artworkUrl)) existing.primarySource = cand.primarySource;
        if (incomingAlbIsValid && (allowArtSwap || existingAlbIsEmptyOrComp)) {
          existing.album = cand.album;
        }
      }

      if (allowArtSwap && incomingArt) {
        existing.artworkUrl = incomingArt;
        existing.highResArtworkUrl = incomingArt;
        if (incomingAlbIsValid) {
          existing.album = cand.album;
        }
      }
      if (cand.playCount && (!existing.playCount || cand.playCount > existing.playCount)) {
        existing.playCount = cand.playCount;
      }
      if (effCandRank > effExistingRank) {
        existing.rank = effCandRank;
      }
    } else {
      verifiedTracks.push(cand);
    }
  };

  const collectSaavn = (items: any[]) => {
    for (const item of items || []) {
      if (!item || !item.title) continue;
      if (isUnrequestedInstrumentalSaavnItem(item, rawQuery)) continue;
      const { title, artist, album } = extractSaavnTrackMetadata(item);
      const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
      if (isJunkMusicText(title, rawQuery, artist) || isJunkMusicText(artist, rawQuery) || isJunkMusicText(album, rawQuery, artist)) continue;
      if (isFakeCompilationOrBootleg(title, artist, album, rawQuery)) continue;
      if (isArtistNameStuffedImpostor(title, artist, plays, 0)) continue;

      const artwork = normalizeServerArtworkUrl(item.image);
      const directUrl = item.more_info?.encrypted_media_url ? decryptSaavnUrl(item.more_info.encrypted_media_url) : '';
      const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}${directUrl ? `&streamUrl=${encodeURIComponent(directUrl)}` : ''}`;

      pushOrMergeVerified({
        id: `saavn-${item.id}`,
        title,
        artist,
        album,
        durationSeconds: item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210,
        releaseDate: item.year ? String(item.year) : undefined,
        artworkUrl: artwork,
        highResArtworkUrl: artwork,
        genre: aiDetection.genre || (item.language ? item.language.toUpperCase() : 'Indian Music'),
        playCount: plays,
        primarySource: 'saavn',
        playbackType: 'full',
        hasOfficialVideo: true,
        availableSources: [
          {
            provider: 'saavn',
            providerTrackId: String(item.id),
            streamUrl,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
            downloadUrl: streamUrl,
          },
        ],
      });
    }
  };

  const collectDeezer = (items: any[]) => {
    for (const item of items || []) {
      if (!item?.title) continue;
      const title = decodeHtmlEntities(item.title);
      const artistName = dedupeArtistString(
        decodeHtmlEntities(item.artist?.name || (typeof item.artist === 'string' ? item.artist : 'Unknown Artist'))
      );
      const album = decodeHtmlEntities(item.album?.title || '');
      const dzRank = normalizeEffectiveDeezerRank(item.rank);
      if (isJunkMusicText(title, rawQuery, artistName) || isJunkMusicText(artistName, rawQuery)) continue;
      if (isFakeCompilationOrBootleg(title, artistName, album, rawQuery)) continue;
      if (isArtistNameStuffedImpostor(title, artistName, 0, dzRank)) continue;

      const artwork = normalizeServerArtworkUrl(item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium);
      const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artistName)}`;
      pushOrMergeVerified({
        id: `deezer-${item.id}`,
        title,
        artist: artistName,
        album,
        durationSeconds: item.duration || 210,
        artworkUrl: artwork,
        highResArtworkUrl: artwork,
        rank: dzRank,
        genre: aiDetection.genre || 'Original Master',
        primarySource: 'deezer',
        playbackType: 'full',
        hasOfficialVideo: true,
        availableSources: [
          {
            provider: 'deezer',
            providerTrackId: String(item.id),
            streamUrl,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
            downloadUrl: streamUrl,
          },
        ],
      });
    }
  };

  collectSaavn([...(saavnResults || []), ...(saavnTitleResults || [])]);
  collectDeezer([...(deezerRes?.data || []), ...(deezerTitleRes?.data || [])]);

  const collectItunes = (items: any[]) => {
    for (const item of items || []) {
      if (!item?.trackName || !item?.artistName) continue;
      const title = decodeHtmlEntities(item.trackName);
      const artistName = dedupeArtistString(decodeHtmlEntities(item.artistName));
      const album = decodeHtmlEntities(item.collectionName || '');
      if (isJunkMusicText(title, rawQuery, artistName) || isJunkMusicText(artistName, rawQuery)) continue;
      if (isFakeCompilationOrBootleg(title, artistName, album, rawQuery)) continue;
      if (isArtistNameStuffedImpostor(title, artistName, 0, 0)) continue;

      const artwork = normalizeServerArtworkUrl(item.artworkUrl100);
      const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artistName)}`;
      pushOrMergeVerified({
        id: `itunes-${item.trackId}`,
        title,
        artist: artistName,
        album,
        durationSeconds: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
        releaseDate: item.releaseDate ? String(item.releaseDate).slice(0, 10) : undefined,
        artworkUrl: artwork,
        highResArtworkUrl: artwork,
        genre: aiDetection.genre || item.primaryGenreName || 'Original Master',
        primarySource: 'itunes',
        playbackType: 'full',
        hasOfficialVideo: true,
        availableSources: [
          {
            provider: 'itunes',
            providerTrackId: String(item.trackId),
            streamUrl,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
            downloadUrl: streamUrl,
          },
        ],
      });
    }
  };

  collectItunes(itunesRes?.results || []);

  if (verifiedTracks.length === 0) {
    const primaryArtistOne = String(aiDetection.canonicalArtist || '').split(',')[0].trim();
    const retryQueries = [
      cleanCanonTitle && primaryArtistOne ? `${cleanCanonTitle} ${primaryArtistOne}` : '',
      aiDetection.canonicalTitle,
      cleanCanonTitle,
    ].filter(
      (rq, idx, arr) =>
        rq &&
        normalizeForComparison(rq) !== normalizeForComparison(searchQuery) &&
        arr.indexOf(rq) === idx
    );
    for (const rq of retryQueries.slice(0, 2)) {
      const [fbSv, fbDz, fbIt] = await Promise.all([
        fetchSaavnResults(rq, 6, 2000).catch(() => []),
        fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(rq)}&limit=6`, {
          signal: AbortSignal.timeout(2000),
        })
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .catch(() => ({ data: [] })),
        fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(rq)}&entity=song&limit=6`, {
          signal: AbortSignal.timeout(2000),
        })
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .catch(() => ({ results: [] })),
      ]);
      collectSaavn(fbSv);
      collectDeezer(fbDz?.data || []);
      collectItunes(fbIt?.results || []);
      if (verifiedTracks.length > 0) break;
    }
  }

  for (const ytv of ytVideos) {
    const match = verifiedTracks.find(
      (t) => areSameSongRecording(t, ytv) && scoreYouTubeCandidate(ytv, t.title, t.artist) >= 200
    );
    if (match && !match.youtubeVideoId && ytv.youtubeVideoId) {
      match.youtubeVideoId = ytv.youtubeVideoId;
      match.hasOfficialVideo = true;
      match.views = ytv.views;
    }
  }

  const eraIntentRank = detectEraIntent(rawQuery);
  const wantsOriginalVersion = eraIntentRank.wantsOriginalVersion;
  const wantsClassicEraRank = eraIntentRank.wantsClassicEra;
  const explicitCrossoverOrEdit = isExplicitCrossoverOrEditQuery(rawQuery) || isExplicitCrossoverOrEditQuery(aiDetection.canonicalTitle);
  const crossoverOps = extractCrossoverOperands(rawQuery) || extractCrossoverOperands(aiDetection.canonicalTitle);
  const candTargetNorm = normalizeForComparison(stripFeaturedCredits(aiDetection.canonicalTitle));
  const candTargetLookup = cleanTitleForLookup(stripFeaturedCredits(aiDetection.canonicalTitle));
  const candArtistNorm = normalizeForComparison(aiDetection.canonicalArtist);

  const rankTrackList = (tracksToRank: any[]) =>
    tracksToRank
      .map((t) => {
        const coreT = extractCoreSongTitle(t.title);
        const lookupT = cleanTitleForLookup(t.title);
        const canonicalTrackKey = canonicalClassicTitleKey(t.title);
        const canonicalTargetKey = canonicalClassicTitleKey(aiDetection.canonicalTitle);
        const normA = normalizeForComparison(t.artist);
        const effRank = normalizeEffectiveDeezerRank(t.rank);
        const isCanonArt = matchesCanonicalOriginalArtist(t.title, t.artist, t.album);
        const isClassicOrig = (wantsOriginalVersion || wantsClassicEraRank) && matchesCanonicalClassicOriginal(t.title, t.artist, t.album);
        const isEraClassic = isEraAuthenticArtist(t.artist);
        const varTag = extractTrackVariantTag(t.title || '');
        const exactTitle =
          coreT === candTargetNorm ||
          areSpacelessEqual(coreT, candTargetNorm) ||
          (Boolean(candTargetLookup) && (lookupT === candTargetLookup || areSpacelessEqual(lookupT, candTargetLookup))) ||
          canonicalTrackKey === canonicalTargetKey;
        let s = 0;

        if (exactTitle) s += 2600;
        else s += Math.round(phraseTokenCoverage(candTargetNorm, coreT) * 1400 + wordFuzzySimilarity(candTargetNorm, coreT) * 700);

        if (crossoverOps) {
          const combNorm = `${coreT} ${normA}`.trim();
          if (phraseTokenCoverage(crossoverOps.left, combNorm) >= 0.72 && phraseTokenCoverage(crossoverOps.right, combNorm) >= 0.72) {
            s += 3200;
          } else {
            s -= 1800;
          }
        }

        if (candArtistNorm && !/unknown|popular artist|viral crossover/i.test(candArtistNorm)) {
          const personMatch = artistsShareVerifiedPerson(aiDetection.canonicalArtist, t.artist);
          const artCov = phraseTokenCoverage(candArtistNorm, normA);
          const revArtCov = phraseTokenCoverage(normA, candArtistNorm);
          if (personMatch.isFirstNameSoundalikeMismatch) {
            s -= 4500;
          } else if (personMatch.matched || artCov >= 0.45 || revArtCov >= 0.45) {
            if (!isCanonArt && !isEraClassic && REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${t.artist || ''} ${t.album || ''}`)) {
              s += 400;
            } else {
              s += 1900 + Math.round(Math.max(artCov, revArtCov) * 400);
            }
          } else if (normA) {
            const rawNormCheck = normalizeForComparison(rawQuery);
            const userExplicitlyNamedTargetArtist = candArtistNorm
              .split(/\s+/)
              .some((tok) => tok.length >= 4 && rawNormCheck.includes(tok));
            const allowComposerFallback =
              !userExplicitlyNamedTargetArtist &&
              exactTitle &&
              !varTag &&
              (isCanonArt || isClassicOrig || isEraClassic || effRank >= 180_000 || (t.playCount || 0) >= 400_000);
            if (isCanonArt || isClassicOrig) {
              s += 1600;
            } else {
              s -= allowComposerFallback ? 350 : 3800;
            }
          }
        }

        if (t.availableSources?.length >= 2) s += 550;
        if (t.highResArtworkUrl) s += 250;
        if (findRegistryVideoId(t.title, t.artist)) s += 800;
        if (isCanonArt) s += 1800;
        if (isClassicOrig) s += 2800;
        if (isEraClassic && (wantsOriginalVersion || wantsClassicEraRank)) s += 1400;

        s += computeCatalogPopularityScore({
          playCount: t.playCount,
          deezerRank: effRank,
          sourceCount: t.availableSources?.length || 1,
          hasRegistry: Boolean(findRegistryVideoId(t.title, t.artist)),
          isCanonicalArtist: isCanonArt,
          isClassicOrig,
        });

        if ((t.playCount || 0) > 0 && (t.playCount || 0) < 5_000 && !isCanonArt && !isEraClassic && !findRegistryVideoId(t.title, t.artist)) {
          s -= 1400;
        }

        const allowStudioVer = shouldAllowStudioRemixEdition(t.title || '', t.artist || '', t.album || '', rawQuery);
        const matchesNamedArtistVer = Boolean(t.artist && queryExplicitlyNamesArtist(rawQuery, t.artist, coreT));
        if (allowStudioVer || (varTag && matchesNamedArtistVer)) {
          s += 1200;
        }
        if (
          varTag &&
          !allowStudioVer &&
          !matchesNamedArtistVer &&
          !(explicitCrossoverOrEdit && (varTag === 'remix' || varTag === 'lofi-speed')) &&
          !/\b(?:electric|acoustic|unplugged|live|demo|alternate|revisited|recreate|remake|reloaded|reprise|salsa|cumbia|remix|mashup|lofi|slowed|sped\s*up|instrumental|karaoke|phonk|indian\s+version|film\s+version)\b/i.test(
            rawQuery
          )
        ) {
          s -=
            varTag === 'acoustic' ||
            varTag === 'reloaded' ||
            varTag === 'latin-alt' ||
            varTag === 'remix' ||
            varTag === 'phonk' ||
            varTag === 'alt-version'
              ? 2800
              : 1800;
        }
        if (
          !explicitCrossoverOrEdit &&
          !allowStudioVer &&
          !matchesNamedArtistVer &&
          !/\b(?:dub|club|mix|remix|edit|extended|mashup|slowed|reverb|lofi|8d|instrumental|karaoke)\b/i.test(rawQuery) &&
          /\(\s*[^)]*\b(?:dub|club\s*mix|extended\s*mix|radio\s*edit|vip\s*mix|mega\s*mix|remix|rework|bootleg|mix)\b[^)]*\)/i.test(
            t.title || ''
          ) &&
          !/\(\s*(?:album|original|single|radio)\s+version\s*\)/i.test(t.title || '')
        ) {
          s -= 2600;
        }
        if (isFakeCompilationOrBootleg(t.title, t.artist, t.album, targetPhrase)) s -= 4000;
        if (
          isPlaylistOrCompilationAlbumServer(t.album, t.artist, t.title, targetPhrase) ||
          isCompilationArtworkUrlServer(t.highResArtworkUrl || t.artworkUrl)
        ) {
          s -= 900;
        } else if (isLiveConcertAlbumServer(t.album, targetPhrase) && !/\b(?:live|tour|concert|unplugged)\b/i.test(rawQuery)) {
          s -= 1800;
        }
        if (
          !isCanonArt &&
          !isEraClassic &&
          (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${t.artist || ''} ${t.album || ''}`) ||
            /\b(?:dil\s+vil\s+pyar\s+vyar|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|covers?\s+at\s+work|(?:bollywood|classic|retro|old)\s+revisited|revisited\s+vol|sanam|revolutionary\s+singer|jalraj|shirley\s+setia)\b/i.test(
              `${t.title || ''} ${t.artist || ''} ${t.album || ''}`
            )) &&
          !REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(rawQuery || '')
        ) {
          s -= 3400;
        }
        const trYear = parseInt(String(t.releaseDate || '').slice(0, 4), 10) || 0;
        const detYear = parseInt(String(aiDetection.releaseYear || '').slice(0, 4), 10) || 0;
        if (detYear > 0 && detYear < 1998 && trYear >= 2005 && !isCanonArt && !isEraClassic) {
          s -= 1600;
        } else if (detYear > 0 && trYear > 0 && (Math.abs(detYear - trYear) <= 2 || (detYear < 1998 && trYear < 1998))) {
          s += 900;
        }

        if (wantsOriginalVersion || wantsClassicEraRank) {
          if (trYear > 1940 && trYear <= 2006) s += 1600;
          else if (trYear >= 2015 && !isClassicOrig && !isEraClassic) s -= isCanonArt ? 200 : 1800;
          if ((CANONICAL_CLASSIC_ORIGINALS[lookupT] || CANONICAL_CLASSIC_ORIGINALS[canonicalTrackKey]) && !isClassicOrig && !isEraClassic) s -= 2400;
        }

        return { track: t, score: s };
      })
      .filter((x) =>
        isVerifiedTrackRelevant({
          trackTitle: x.track.title,
          trackArtist: x.track.artist,
          trackAlbum: x.track.album,
          rawScore: x.score,
          targetTitle: aiDetection.canonicalTitle,
          targetArtist: aiDetection.canonicalArtist,
          playCount: x.track.playCount,
          deezerRank: x.track.rank,
          sourceCount: x.track.availableSources?.length || 1,
        })
      )
      .sort((a, b) => b.score - a.score)
      .map((x) => x.track);

  let rankedVerified = rankTrackList(verifiedTracks);

  // Fallback recovery: if polluted artist metadata caused 0 verified matches, re-verify by clean canonical title
  if (rankedVerified.length === 0 && cleanCanonTitle.length >= 2) {
    const [fbSv, fbDz, fbIt] = await Promise.all([
      fetchSaavnResults(effectiveTitleQuery || cleanCanonTitle, 8, 2200).catch(() => []),
      fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(effectiveTitleQuery || cleanCanonTitle)}&limit=8`, { signal: AbortSignal.timeout(2200) })
        .then((r) => (r.ok ? r.json() : { data: [] }))
        .catch(() => ({ data: [] })),
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(effectiveTitleQuery || cleanCanonTitle)}&entity=song&limit=6`, { signal: AbortSignal.timeout(2200) })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .catch(() => ({ results: [] })),
    ]);
    collectSaavn(fbSv);
    collectDeezer(fbDz?.data || []);
    collectItunes(fbIt?.results || []);
    rankedVerified = rankTrackList(verifiedTracks);
  }

  // Viral Crossover Guarantee: if query is "<A> x <B>" and catalog lacks a true dual-operand crossover track, surface the verified YouTube crossover hit
  if (crossoverOps) {
    const topCoversBoth =
      rankedVerified[0] &&
      (() => {
        const comb = normalizeForComparison(`${rankedVerified[0].title || ''} ${rankedVerified[0].artist || ''}`);
        return (
          phraseTokenCoverage(crossoverOps.left, comb) >= 0.72 &&
          phraseTokenCoverage(crossoverOps.right, comb) >= 0.72
        );
      })();

    if (!topCoversBoth) {
      let chosenCross = aiDetection.crossoverVideo;
      if (!chosenCross?.videoId) {
        const ytCrossHits = await searchYouTubeLyricRawVideos(rawQuery, 6, false).catch(() => [] as RawYtLyricHit[]);
        const bestHit = ytCrossHits
          .filter((h) => {
            if (isEmojiOrStylizedSpamCandidate(h.rawTitle, h.channel) || isJunkMusicText(h.rawTitle, rawQuery)) return false;
            const comb = normalizeForComparison(`${h.rawTitle} ${h.channel}`);
            return phraseTokenCoverage(crossoverOps.left, comb) >= 0.72 && phraseTokenCoverage(crossoverOps.right, comb) >= 0.72;
          })
          .sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0))[0];
        if (bestHit) {
          const cleaned = cleanCrossoverTitleAndArtist(bestHit.rawTitle, bestHit.channel);
          chosenCross = {
            videoId: bestHit.videoId,
            title: cleaned.title,
            artist: cleaned.artist,
            durationSeconds: bestHit.durationSeconds || 180,
            views: bestHit.views,
            viewCount: bestHit.viewCount,
          };
        }
      }
      if (chosenCross?.videoId) {
        const ytThumb = `https://i.ytimg.com/vi/${chosenCross.videoId}/hqdefault.jpg`;
        const crossStream = `/api/stream/audio?title=${encodeURIComponent(chosenCross.title)}&artist=${encodeURIComponent(chosenCross.artist)}&youtubeId=${encodeURIComponent(chosenCross.videoId)}`;
        const crossTrack = {
          id: `youtube-${chosenCross.videoId}`,
          title: chosenCross.title,
          artist: chosenCross.artist,
          album: 'Viral Crossover',
          durationSeconds: chosenCross.durationSeconds || 180,
          artworkUrl: ytThumb,
          highResArtworkUrl: ytThumb,
          genre: 'Crossover',
          views: chosenCross.views,
          youtubeVideoId: chosenCross.videoId,
          hasOfficialVideo: true,
          primarySource: 'youtube',
          playbackType: 'full',
          availableSources: [
            {
              provider: 'youtube',
              providerTrackId: chosenCross.videoId,
              streamUrl: crossStream,
              quality: 'Original Master',
              format: 'mp3',
              isFullTrack: true,
              isDownloadable: true,
              downloadUrl: crossStream,
            },
          ],
        };
        rankedVerified = [crossTrack, ...rankedVerified.filter((rt) => rt.youtubeVideoId !== chosenCross!.videoId)];
      }
    }
  }

  const verifiedTrack = rankedVerified[0] || null;
  if (!verifiedTrack) {
    return { verifiedTrack: null, relatedTracks: [] };
  }

  if (!verifiedTrack.youtubeVideoId) {
    const regVid = findRegistryVideoId(verifiedTrack.title, verifiedTrack.artist);
    if (regVid) {
      verifiedTrack.youtubeVideoId = regVid;
      verifiedTrack.hasOfficialVideo = true;
    } else {
      try {
        const vid = await Promise.race([
          resolveYouTubeVideoId(verifiedTrack.title, verifiedTrack.artist),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1000)),
        ]);
        if (vid) {
          verifiedTrack.youtubeVideoId = vid;
          verifiedTrack.hasOfficialVideo = true;
          if (!verifiedTrack.artworkUrl) {
            const ytThumb = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
            verifiedTrack.artworkUrl = ytThumb;
            verifiedTrack.highResArtworkUrl = ytThumb;
          }
        }
      } catch {}
    }
  }

  const vtCore = extractCoreSongTitle(verifiedTrack.title);
  const allowCoverRelated = /\b(?:cover|covers|version|versions|remake|remix)\b/i.test(rawQuery);
  const cleanRelatedTracks = rankedVerified
    .slice(1)
    .filter((rt) => {
      if (!rt || !rt.title || !rt.artist) return false;
      if (isTributeOrImpostorArtist(rt.artist, rawQuery)) return false;
      if (isFakeCompilationOrBootleg(rt.title, rt.artist, rt.album, rawQuery)) return false;
      if (
        isPlaylistOrCompilationAlbumServer(rt.album, rt.artist, rt.title, rawQuery) ||
        isCompilationArtworkUrlServer(rt.highResArtworkUrl || rt.artworkUrl)
      ) {
        return false;
      }
      if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${rt.artist || ''} ${rt.album || ''}`) && !/\b(?:remix|lofi|sanam|jalraj|cover|acoustic)\b/i.test(rawQuery)) {
        return false;
      }
      const rtVar = extractTrackVariantTag(rt.title || '');
      if (
        rtVar &&
        !shouldAllowStudioRemixEdition(rt.title || '', rt.artist || '', rt.album || '', rawQuery) &&
        !(rt.artist && queryExplicitlyNamesArtist(rawQuery, rt.artist, extractCoreSongTitle(rt.title))) &&
        !/\b(?:remix|phonk|acoustic|unplugged|live|lofi|slowed|sped\s*up|instrumental|karaoke)\b/i.test(rawQuery)
      ) {
        return false;
      }
      const rtCore = extractCoreSongTitle(rt.title);
      const pMatchVt = artistsShareVerifiedPerson(verifiedTrack.artist || '', rt.artist || '');
      const pMatchAi = artistsShareVerifiedPerson(aiDetection.canonicalArtist || '', rt.artist || '');
      if (pMatchVt.isFirstNameSoundalikeMismatch || pMatchAi.isFirstNameSoundalikeMismatch) {
        return false;
      }
      const sameCoreTitle = Boolean(
        rtCore &&
          vtCore &&
          (rtCore === vtCore || areSpacelessEqual(rtCore, vtCore) || cleanTitleForLookup(rt.title) === cleanTitleForLookup(verifiedTrack.title))
      );
      const sharesCanonicalArtist =
        pMatchVt.matched ||
        pMatchAi.matched ||
        matchesCanonicalOriginalArtist(rt.title, rt.artist, rt.album);
      // Exclude duplicate same-title repackagings by same artist unless variant differs
      if (sameCoreTitle && sharesCanonicalArtist && !rtVar) {
        return false;
      }
      // Exclude unrelated same-title covers (e.g. "I Want It That Way — Coral Reef", "Blinding Lights — Loi")
      if (sameCoreTitle && !allowCoverRelated && !sharesCanonicalArtist) {
        return false;
      }
      const rtEffRank = normalizeEffectiveDeezerRank(rt.rank);
      const rtPlays = rt.playCount || 0;
      const rtSources = rt.availableSources?.length || 1;
      if (rtPlays > 0 && rtPlays < 5_000 && !sharesCanonicalArtist) {
        return false;
      }
      if (rtPlays < 200_000 && rtEffRank < 200_000 && rtSources <= 1 && !findRegistryVideoId(rt.title, rt.artist) && !sharesCanonicalArtist) {
        return false;
      }
      return true;
    })
    .slice(0, 9);

  await Promise.race([
    resolveAuthenticArtworkForTracks([verifiedTrack, ...cleanRelatedTracks], 8, targetPhrase),
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ]);
  stripRemainingCompilationBanners([verifiedTrack, ...cleanRelatedTracks], targetPhrase);
  applyCrossTrackArtworkCollisionGuard([verifiedTrack, ...cleanRelatedTracks], targetPhrase);

  return { verifiedTrack, relatedTracks: cleanRelatedTracks };
}

const aiMusicDetectEndpointCache = new BoundedTtlCache<string, any>(260, 600_000);

// Multi-Engine + Gemini 4 Song Detecting Endpoint (Strictly Grounded — Zero Fake Detections)
const handleAiMusicDetect = async (req: Request, res: Response) => {
  const query = String(req.body?.query || (req.query.q as string) || '').trim().slice(0, 500);
  if (!query) {
    res.status(400).json({ error: 'Query required' });
    return;
  }

  const cacheKey = query.toLowerCase();
  const cachedPayload = aiMusicDetectEndpointCache.get(cacheKey);
  if (cachedPayload) {
    res.json(cachedPayload);
    return;
  }

  try {
    const aiDetection = await runUnlimitedOpenSongDetection(query);
    if (!aiDetection || !aiDetection.canonicalTitle || aiDetection.confidencePercent < 75) {
      res.json({
        success: false,
        query,
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
        error: 'No confident matching song found for this query.',
        provider: 'Nova Grounded Multi-Catalog & AI Engine',
      });
      return;
    }

    const { verifiedTrack, relatedTracks } = await verifyAndRankDetectedTracks(aiDetection, query);
    if (!verifiedTrack) {
      res.json({
        success: false,
        query,
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
        error: 'No verified catalog track matched this query.',
        provider: 'Nova Grounded Multi-Catalog & AI Engine',
      });
      return;
    }

    if (
      verifiedTrack.title &&
      verifiedTrack.artist &&
      verifiedTrack.artist !== 'Unknown Artist' &&
      (/[🥀🌹💔❤️‍🔥"“”]|\/\/|\blyrics?\s*song\b|\bofficial\s*artist\b/i.test(aiDetection.canonicalTitle) ||
        /\/\/|\blyrics?\s*song\b|\bofficial\s*artist\b/i.test(aiDetection.canonicalArtist))
    ) {
      const cleanTitle = verifiedTrack.title.replace(/[\(\[]\s*from\s+["'][^"']+["']\s*[\)\]]/gi, '').trim() || verifiedTrack.title;
      const cleanArtist = dedupeArtistString(verifiedTrack.artist);
      aiDetection.canonicalTitle = cleanTitle;
      aiDetection.canonicalArtist = cleanArtist;
      aiDetection.searchKeywords = `${cleanTitle} ${cleanArtist}`.trim();
      aiDetection.explanation = `Matched "${cleanTitle}" by ${cleanArtist}${verifiedTrack.album ? ` (${verifiedTrack.album})` : ''}.`;
    }

    aiDetection.matchReason =
      aiDetection.matchReason || buildMatchReasonLabel(aiDetection.detectedFromMode, aiDetection.sourceName);

    const verifiedCore = normalizeForComparison(extractCoreSongTitle(verifiedTrack.title || ''));
    const altQueryCores = (aiDetection.alternativeQueries || [])
      .map((aq) => normalizeForComparison(aq))
      .filter(Boolean);
    const distinctRunners = relatedTracks.filter((tr: any) => {
      if (!tr?.title || !tr?.id || tr.id === verifiedTrack.id) return false;
      const c = normalizeForComparison(extractCoreSongTitle(tr.title));
      return Boolean(c) && c !== verifiedCore;
    });
    const prioritizedAlts = [...distinctRunners].sort((a: any, b: any) => {
      const aNorm = normalizeForComparison(`${a.title} ${a.artist}`);
      const bNorm = normalizeForComparison(`${b.title} ${b.artist}`);
      const aHit = altQueryCores.some((qCore) => aNorm.includes(qCore.slice(0, 10))) ? 1 : 0;
      const bHit = altQueryCores.some((qCore) => bNorm.includes(qCore.slice(0, 10))) ? 1 : 0;
      return bHit - aHit;
    });
    const alternativeMatches: any[] = [];
    const seenAltCore = new Set<string>();
    for (const tr of prioritizedAlts) {
      const c = normalizeForComparison(extractCoreSongTitle(tr.title));
      if (!c || seenAltCore.has(c)) continue;
      seenAltCore.add(c);
      alternativeMatches.push(tr);
      if (alternativeMatches.length >= 3) break;
    }

    const responsePayload = {
      success: true,
      query,
      aiDetection,
      verifiedTrack,
      relatedTracks,
      alternativeMatches,
      provider: 'Nova Grounded Multi-Catalog & AI Engine',
    };
    aiMusicDetectEndpointCache.set(cacheKey, responsePayload);
    res.json(responsePayload);
  } catch (err: any) {
    console.error('handleAiMusicDetect error:', err?.stack || err?.message || err);
    res.json({
      success: false,
      query,
      aiDetection: null,
      verifiedTrack: null,
      relatedTracks: [],
      alternativeMatches: [],
      error: String(err?.message || 'Detection failed'),
      provider: 'Nova Grounded Multi-Catalog & AI Engine',
    });
  }
};
app.post('/api/ai/music-detect', handleAiMusicDetect);
app.get('/api/ai/music-detect', handleAiMusicDetect);

// Grounded Voice / Spoken-Lyric / Audio-Clip Song Recognition Endpoint
app.post('/api/ai/recognize-audio', async (req: Request, res: Response) => {
  const liveTranscript = typeof req.body?.liveTranscript === 'string' ? req.body.liveTranscript.trim().slice(0, 500) : '';
  const queryText = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 500) : '';
  const rawAudioB64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
  const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
  const sourcesChecked = ['YouTube Lyrics', 'LRCLIB', 'Deezer', 'JioSaavn', 'iTunes', 'Wikipedia'];

  let textSeed = (queryText || liveTranscript).trim();
  let heardTranscript = liveTranscript;

  if (rawAudioB64 && !textSeed) {
    const cleanB64 = rawAudioB64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const normalizedMime = rawMime.split(';')[0].trim().toLowerCase();
    const allowlist = getAudioMimeAllowlist();
    if (!allowlist.has(normalizedMime)) {
      res.status(400).json({
        success: false,
        error: 'Unsupported audio format. Please record using a standard microphone format or type lyrics.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
      });
      return;
    }
    if (cleanB64.length > 11_000_000) {
      res.status(413).json({
        success: false,
        error: 'Audio clip is too large (max 8 MB). Please record a shorter clip or type lyrics.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
      });
      return;
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64) || cleanB64.length < 16) {
      res.status(400).json({
        success: false,
        error: 'Invalid audio payload received.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
      });
      return;
    }
    if (!ai) {
      res.status(503).json({
        success: false,
        error: 'Audio clip recognition requires Gemini to be configured. Use browser speech search or type lyrics instead.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
      });
      return;
    }
    if (Date.now() < geminiQuotaExhaustedUntil) {
      res.status(429).json({
        success: false,
        error: 'Audio recognition is temporarily unavailable due to quota. Try again shortly or type lyrics.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
      });
      return;
    }

    try {
      const audioCall = (ai.interactions as any).create({
        model: 'gemini-4-hydrogen',
        store: false,
        generation_config: { thinking_level: 'low' },
        input: [
          { type: 'audio', mime_type: normalizedMime, data: cleanB64 },
          {
            type: 'text',
            text: 'Listen to this audio clip (singing, humming, spoken lyrics, or a playing song). Transcribe any audible lyrics or spoken words and, if recognizable, identify the exact song title and original artist. Return JSON only; leave fields empty if only silence or noise.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: { type: 'string' },
              identifiedTitle: { type: 'string' },
              identifiedArtist: { type: 'string' },
              confidence: { type: 'number' },
            },
            required: ['transcript', 'confidence'],
          },
        },
      });
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 9000));
      const audioRes = await Promise.race([audioCall, timeout]);
      const rawOut = audioRes ? String((audioRes as any).output_text ?? (audioRes as any).text ?? '').trim() : '';
      if (rawOut) {
        const parsed = JSON.parse(rawOut);
        heardTranscript = String(parsed?.transcript || '').trim().slice(0, 400);
        const idTitle = String(parsed?.identifiedTitle || '').trim();
        const idArtist = String(parsed?.identifiedArtist || '').trim();
        const conf = typeof parsed?.confidence === 'number' ? parsed.confidence : 0;
        if (idTitle && conf >= 0.65) {
          textSeed = `${idTitle} ${idArtist}`.trim();
        } else if (heardTranscript) {
          textSeed = heardTranscript;
        }
        sourcesChecked.unshift('Gemini Audio');
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
        geminiQuotaExhaustedUntil = Date.now() + 900000;
        res.status(429).json({
          success: false,
          error: 'Audio recognition quota reached. Please try again shortly.',
          aiDetection: null,
          verifiedTrack: null,
          relatedTracks: [],
        });
        return;
      }
      res.status(502).json({
        success: false,
        error: 'Unable to analyze audio clip right now. Try typing a few lyrics instead.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
      });
      return;
    }
  }

  if (!textSeed) {
    res.status(200).json({
      success: false,
      error: 'Speak or sing a few lyrics clearly into the mic, or type a song clue.',
      aiDetection: null,
      verifiedTrack: null,
      relatedTracks: [],
      engineLabel: 'Nova Grounded Multi-Catalog & AI Engine',
      sourcesChecked,
    });
    return;
  }

  try {
    const aiDetection = await runUnlimitedOpenSongDetection(textSeed);
    if (!aiDetection || !aiDetection.canonicalTitle || aiDetection.confidencePercent < 75) {
      res.status(200).json({
        success: false,
        error: 'No matching song detected for those words. Try singing another line or typing the chorus.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
        engineLabel: 'Nova Grounded Multi-Catalog & AI Engine',
        sourcesChecked,
      });
      return;
    }

    const { verifiedTrack, relatedTracks } = await verifyAndRankDetectedTracks(aiDetection, textSeed);
    if (!verifiedTrack) {
      res.status(200).json({
        success: false,
        error: 'No verified song matched those lyrics. Try a clearer line from the song.',
        aiDetection: null,
        verifiedTrack: null,
        relatedTracks: [],
        engineLabel: 'Nova Grounded Multi-Catalog & AI Engine',
        sourcesChecked,
      });
      return;
    }

    const enrichedDetection: AiDetectedMusic = {
      ...aiDetection,
      detectedFromMode: 'voice',
      matchReason: buildMatchReasonLabel('voice'),
      heardLyrics: heardTranscript || aiDetection.heardLyrics,
    };

    res.json({
      success: true,
      query: textSeed,
      aiDetection: enrichedDetection,
      verifiedTrack,
      relatedTracks,
      engineLabel: 'Nova Grounded Multi-Catalog & AI Engine',
      sourcesChecked,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Unable to process song identification right now.',
      aiDetection: null,
      verifiedTrack: null,
      relatedTracks: [],
    });
  }
});

// Server-side Voice Search Audio Transcription endpoint (fallback when Web Speech API is unavailable)
app.post('/api/ai/transcribe-voice', async (req: Request, res: Response) => {
  const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
  const mimeTypeRaw = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
  const mimeType = mimeTypeRaw.split(';')[0] || 'audio/webm';

  if (!audioBase64) {
    res.status(400).json({ success: false, error: 'Missing audio data' });
    return;
  }

  if (!ai) {
    res.status(503).json({ success: false, error: 'Voice transcription service is not configured.' });
    return;
  }

  if (Date.now() < geminiQuotaExhaustedUntil) {
    res.status(429).json({ success: false, error: 'Voice transcription temporarily unavailable due to quota.' });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text: 'Transcribe the spoken words (song name, artist, category, or lyrics) into a concise music search query. Output ONLY the clean spoken phrase without quotes or commentary. If only silence or unintelligible background noise is heard, return an empty string.',
          },
        ],
      },
    });

    const transcript = (response.text ?? '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    res.json({ success: true, transcript });
  } catch (err: any) {
    const status = err?.status || err?.code;
    if (status === 429) {
      geminiQuotaExhaustedUntil = Date.now() + 900000;
      res.status(429).json({ success: false, error: 'Voice transcription quota reached. Please try again shortly.' });
      return;
    }
    res.status(500).json({
      success: false,
      error: err?.message || 'Unable to transcribe voice audio.',
    });
  }
});

// Enriched Multi-Source Search Suggestions, Quick-Picks & Typo Autocorrection endpoint
app.get('/api/search/suggest', async (req: Request, res: Response) => {
  const query = String(req.query.q || '').trim().slice(0, 180);
  if (query.length < 2 || /https?:\/\//i.test(query)) {
    res.json({ query, suggestions: [], quickPicks: [], corrected: null });
    return;
  }
  const lookupQ = containsDevanagari(query) ? transliterateDevanagariToLatin(query) || query : query;

  const [ytRes, saavnAcRes, saavnSearchRes, deezerRes] = await Promise.all([
    getYouTubeSuggestions(lookupQ).catch(() => ({ suggestions: [] as string[], corrected: null })),
    fetch(
      `https://www.jiosaavn.com/api.php?__call=autocomplete.get&_format=json&_marker=0&ctx=web6dot0&query=${encodeURIComponent(lookupQ)}`,
      { headers: SAAVN_HEADERS, signal: AbortSignal.timeout(1600) }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetchSaavnResults(lookupQ, 8, 1600).catch(() => [] as any[]),
    fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(lookupQ)}&limit=6`, {
      signal: AbortSignal.timeout(1600),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const qCoreNorm = extractCoreSongTitle(lookupQ);
  const qNormFull = normalizeForComparison(lookupQ);
  const qHasVariant = Boolean(extractTrackVariantTag(lookupQ));

  const cleanDeezerPool: Array<{
    id: any;
    title: string;
    artist: string;
    album: string;
    image: string;
    rank: number;
    coreTitle: string;
    isCanon: boolean;
  }> = [];

  for (const d of Array.isArray((deezerRes as any)?.data) ? (deezerRes as any).data.slice(0, 6) : []) {
    const title = decodeHtmlEntities(String(d?.title || '')).trim();
    const artist = decodeHtmlEntities(String(d?.artist?.name || '')).trim();
    const album = decodeHtmlEntities(String(d?.album?.title || '')).trim();
    if (!title || !artist) continue;
    if (
      isJunkMusicText(title, lookupQ) ||
      isJunkMusicText(artist, lookupQ) ||
      isJunkMusicText(album, lookupQ) ||
      isTributeOrImpostorArtist(artist, lookupQ) ||
      isSeoArtistSongsTitleSpam(title, artist, lookupQ, album) ||
      isArtistNameStuffedImpostor(title, artist, 0, normalizeEffectiveDeezerRank(d?.rank), lookupQ) ||
      isUnrequestedJunkOrSlopTrack({ title, artist, album, query: lookupQ }) ||
      isFakeCompilationOrBootleg(title, artist, album, lookupQ) ||
      isPlaylistOrCompilationAlbumServer(album, artist, title, lookupQ) ||
      isLiveConcertAlbumServer(album, lookupQ)
    ) {
      continue;
    }
    const rawImg = String(d?.album?.cover_xl || d?.album?.cover_big || d?.album?.cover_medium || d?.album?.cover || '');
    if (isCompilationArtworkUrlServer(rawImg)) continue;
    const image = normalizeServerArtworkUrl(rawImg);
    if (!image) continue;
    const coreTitle = extractCoreSongTitle(title);
    cleanDeezerPool.push({
      id: d?.id,
      title,
      artist,
      album,
      image,
      rank: normalizeEffectiveDeezerRank(d?.rank),
      coreTitle,
      isCanon: matchesCanonicalOriginalArtist(title, artist, album),
    });
  }

  const strongDeezerPool = cleanDeezerPool
    .filter(
      (d) =>
        d.coreTitle &&
        (d.isCanon || d.rank >= 200_000) &&
        (qHasVariant || !extractTrackVariantTag(d.title))
    )
    .sort((a, b) => Number(b.isCanon) - Number(a.isCanon) || b.rank - a.rank);
  const strongDeezerCores = new Set(strongDeezerPool.map((d) => d.coreTitle));

  interface SuggestSaavnCandidate {
    id: any;
    title: string;
    artist: string;
    album: string;
    image: string;
    plays: number;
    year: number;
    releaseDate?: string;
    score: number;
    coreTitle: string;
    isCanon: boolean;
    primarySource: 'saavn';
    artworkUrl: string;
    highResArtworkUrl: string;
  }

  const rawSaavnCandidates: SuggestSaavnCandidate[] = [];
  const pushSaavnCandidate = (cand: {
    id: any;
    title: string;
    artist: string;
    album: string;
    rawImg: string;
    plays: number;
    year: number;
    fromSearchApi: boolean;
    rawItem?: any;
  }) => {
    if (!cand.title || cand.title.length < 2) return;
    if (cand.rawItem && isUnrequestedInstrumentalSaavnItem(cand.rawItem, lookupQ)) return;
    const title = cand.title.trim();
    const artist = cand.artist.trim();
    const album = cand.album.trim();
    if (
      isJunkMusicText(title, lookupQ) ||
      (artist && isJunkMusicText(artist, lookupQ)) ||
      (album && isJunkMusicText(album, lookupQ)) ||
      (artist && isTributeOrImpostorArtist(artist, lookupQ)) ||
      isSeoArtistSongsTitleSpam(title, artist, lookupQ, album) ||
      isArtistNameStuffedImpostor(title, artist, cand.plays, 0, lookupQ) ||
      isUnrequestedJunkOrSlopTrack({ title, artist, album, query: lookupQ }) ||
      isFakeCompilationOrBootleg(title, artist, album, lookupQ) ||
      (album && isPlaylistOrCompilationAlbumServer(album, artist, title, lookupQ)) ||
      (album && isLiveConcertAlbumServer(album, lookupQ)) ||
      isCompilationArtworkUrlServer(cand.rawImg) ||
      /-unknown-(?:19|20)\d{2}-/i.test(cand.rawImg)
    ) {
      return;
    }
    const isCandCanonEarly = matchesCanonicalOriginalArtist(title, artist, album);
    if (!isCandCanonEarly && cand.plays > 0 && cand.plays < 10_000) {
      return;
    }
    const image = normalizeServerArtworkUrl(cand.rawImg.replace(/-(?:50x50|150x150)\./, '-500x500.'));
    if (!image) return;
    const coreTitle = extractCoreSongTitle(title);
    if (!coreTitle) return;

    const isCanon = matchesCanonicalOriginalArtist(title, artist, album);
    const isCanonAlbum = matchesCanonicalAlbumAnchor(title, artist, album);
    if (!isCanon && (cand.plays < 50_000 || (!cand.fromSearchApi && cand.plays === 0)) && strongDeezerCores.has(coreTitle)) {
      return;
    }

    let score = cand.fromSearchApi ? 100 : 40;
    if (coreTitle === qCoreNorm || areTitleEquivalent(coreTitle, qCoreNorm)) {
      score += 420;
    } else if (qCoreNorm.length >= 2 && coreTitle.startsWith(qCoreNorm)) {
      score += 240;
    } else if (qNormFull && normalizeForComparison(`${title} ${artist}`).includes(qNormFull)) {
      score += 180;
    } else if (qCoreNorm && phraseTokenCoverage(qCoreNorm, normalizeForComparison(`${title} ${artist}`)) >= 0.65) {
      score += 120;
    } else {
      score -= 80;
    }

    if (isCanon) score += 260;
    if (isCanonAlbum) score += 260;
    if (album && !isSelfTitledOrEmptyAlbum(album, coreTitle)) score += 30;
    if (album && /\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(album) && !/\bdeluxe\b/i.test(lookupQ)) {
      score -= 20;
    }
    if (cand.plays > 0) score += Math.min(220, Math.round(Math.log10(cand.plays + 1) * 28));
    else if (cand.fromSearchApi && !isCanon) score -= 90;

    if (!qHasVariant && extractTrackVariantTag(title)) score -= 280;
    if (!isCanon && (hasUnrequestedFeatVariant(title, lookupQ) || hasUnrequestedFeatVariant(album, lookupQ))) score -= 180;
    if (cand.plays > 0 && cand.plays < 2_500 && !isCanon) score -= 160;
    if (cand.year > 1940 && cand.year < 2000 && cand.plays < 15_000 && !isCanon) score -= 90;

    const titleNorm = normalizeForComparison(title);
    const artistNorm = normalizeForComparison(artist);
    const cleanSubtitle = artist && artistNorm !== titleNorm ? artist : '';

    rawSaavnCandidates.push({
      id: cand.id,
      title,
      artist: cleanSubtitle,
      album,
      image,
      plays: cand.plays,
      year: cand.year,
      releaseDate: cand.year > 1940 ? String(cand.year) : undefined,
      score,
      coreTitle,
      isCanon,
      primarySource: 'saavn',
      artworkUrl: image,
      highResArtworkUrl: image,
    });
  };

  for (const item of Array.isArray(saavnSearchRes) ? saavnSearchRes : []) {
    if (!item?.title) continue;
    const { title, artist, album } = extractSaavnTrackMetadata(item);
    const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
    const year = item.year ? parseInt(String(item.year), 10) : 0;
    pushSaavnCandidate({
      id: item.id,
      title,
      artist,
      album: album || '',
      rawImg: String(item.image || ''),
      plays,
      year,
      fromSearchApi: true,
      rawItem: item,
    });
  }

  for (const s of Array.isArray((saavnAcRes as any)?.songs?.data) ? (saavnAcRes as any).songs.data.slice(0, 6) : []) {
    if (!s?.title) continue;
    const title = decodeHtmlEntities(String(s.title || ''));
    const rawSub = decodeHtmlEntities(
      String(s?.more_info?.singers || s?.more_info?.primary_artists || '')
    );
    const album = decodeHtmlEntities(String(s?.more_info?.album || ''));
    const year = s?.more_info?.year ? parseInt(String(s.more_info.year), 10) : 0;
    pushSaavnCandidate({
      id: s.id,
      title,
      artist: rawSub,
      album,
      rawImg: String(s.image || ''),
      plays: 0,
      year,
      fromSearchApi: false,
    });
  }

  // When Saavn's top-8 results miss the famous canonical recording surfaced by Deezer
  // (e.g. "Starboy" by The Weeknd or "Heeriye" by Jasleen Royal), run one fast artist-scoped Saavn lookup
  // so the suggestion banner matches the exact Saavn cover shown on Enter.
  const topStrongDz = strongDeezerPool.find(
    (d) => d.coreTitle === qCoreNorm || areTitleEquivalent(d.coreTitle, qCoreNorm)
  );
  if (topStrongDz) {
    const saavnAlreadyHasArtist = rawSaavnCandidates.some(
      (c) =>
        (c.coreTitle === topStrongDz.coreTitle || areTitleEquivalent(c.coreTitle, topStrongDz.coreTitle)) &&
        artistsShareVerifiedPerson(c.artist, topStrongDz.artist).matched
    );
    if (!saavnAlreadyHasArtist) {
      const rescueQuery = `${cleanTitleForMatch(topStrongDz.title) || topStrongDz.title} ${topStrongDz.artist}`.trim();
      const rescueItems = await fetchSaavnResults(rescueQuery, 4, 950).catch(() => [] as any[]);
      for (const item of Array.isArray(rescueItems) ? rescueItems : []) {
        if (!item?.title) continue;
        const { title, artist, album } = extractSaavnTrackMetadata(item);
        const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
        const year = item.year ? parseInt(String(item.year), 10) : 0;
        pushSaavnCandidate({
          id: item.id,
          title,
          artist,
          album: album || '',
          rawImg: String(item.image || ''),
          plays,
          year,
          fromSearchApi: true,
          rawItem: item,
        });
      }
    }
  }

  const unreqInstrRe =
    /[\(\[]\s*(?:flute|piano|violin|guitar|cello|sax(?:ophone)?|harmonica|sitar|tabla|instrumental|karaoke|bgm|music\s+box|lullaby|ringtone)\b/i;
  const qWantsInstr = unreqInstrRe.test(lookupQ) || /\b(?:flute|piano|violin|guitar|instrumental|karaoke|bgm|lullaby)\b/i.test(lookupQ);
  const qWantsDeluxeSuggest = /\bdeluxe\b/i.test(lookupQ);

  // Align suggest ranking with the canonical artist surfaced by Deezer (e.g. "Heeriye" by Jasleen Royal
  // over older same-title movie tracks) and prefer full movie albums over "(From Movie)" single wrappers.
  for (const cand of rawSaavnCandidates) {
    if (
      topStrongDz &&
      (cand.coreTitle === topStrongDz.coreTitle || areTitleEquivalent(cand.coreTitle, topStrongDz.coreTitle)) &&
      artistsShareVerifiedPerson(cand.artist, topStrongDz.artist).matched
    ) {
      cand.score += 180;
    }
    if (cand.album && extractTitleMovieOrSoundtrackHintServer(cand.album) && !qHasVariant) {
      cand.score -= 15;
    }
  }

  rawSaavnCandidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.plays - a.plays ||
      a.image.localeCompare(b.image)
  );
  const dedupedSaavn: SuggestSaavnCandidate[] = [];
  for (const cand of rawSaavnCandidates) {
    if (!qWantsInstr && (unreqInstrRe.test(cand.title) || unreqInstrRe.test(cand.album))) continue;
    const existing = dedupedSaavn.find((e) => areSameSongRecording(e, cand));
    if (!existing) {
      dedupedSaavn.push(cand);
    } else if (!existing.artist && cand.artist) {
      existing.artist = cand.artist;
    }
  }

  const pickScoreById = new Map<string, number>();
  const bestDzByTitleNorm = new Map<string, { score: number; artist: string }>();
  const deezerTracks = cleanDeezerPool
    .filter((d) => qWantsInstr || (!unreqInstrRe.test(d.title) && !unreqInstrRe.test(d.album)))
    .slice(0, 4)
    .map((d) => {
      let dzScore = 90;
      if (d.coreTitle === qCoreNorm || areTitleEquivalent(d.coreTitle, qCoreNorm)) dzScore += 420;
      else if (qCoreNorm.length >= 2 && d.coreTitle.startsWith(qCoreNorm)) dzScore += 240;
      else if (qNormFull && normalizeForComparison(`${d.title} ${d.artist}`).includes(qNormFull)) dzScore += 180;
      if (d.isCanon) dzScore += 280;
      if (matchesCanonicalAlbumAnchor(d.title, d.artist, d.album)) dzScore += 260;
      if (d.album && !isSelfTitledOrEmptyAlbum(d.album, d.coreTitle)) dzScore += 30;
      if (d.album && /\b(?:super\s+)?deluxe(?:\s+edition)?\b/i.test(d.album) && !qWantsDeluxeSuggest) dzScore -= 20;
      if (d.rank >= 600_000) dzScore += 220;
      else if (d.rank >= 250_000) dzScore += 185;
      else if (d.rank >= 120_000) dzScore += 120;
      if (!qHasVariant && extractTrackVariantTag(d.title)) dzScore -= 280;
      pickScoreById.set(`dz-${d.id || d.title}`, dzScore);
      const tNorm = normalizeForComparison(d.title);
      const prev = bestDzByTitleNorm.get(tNorm);
      if (tNorm && (!prev || dzScore > prev.score)) {
        bestDzByTitleNorm.set(tNorm, { score: dzScore, artist: d.artist });
      }
      return {
        id: d.id,
        title: d.title,
        artist: d.artist,
        image: d.image,
      };
    });

  // Drop lower-scored Saavn tracks that share the exact same normalized title as a stronger canonical Deezer track
  // of a different artist so mergeSearchSuggestions does not swallow the canonical Deezer pick (e.g. Pehli Nazar Mein).
  const saavnSongs = dedupedSaavn
    .filter((s) => {
      const svScore = s.score + 40;
      const tNorm = normalizeForComparison(s.title);
      const dzBest = tNorm ? bestDzByTitleNorm.get(tNorm) : undefined;
      if (dzBest && dzBest.score > svScore && !artistsShareVerifiedPerson(s.artist, dzBest.artist).matched) {
        return false;
      }
      return true;
    })
    .slice(0, 5)
    .map((s) => {
      const key = `sv-${s.id || s.title}`;
      pickScoreById.set(key, s.score + 40);
      return {
        id: s.id,
        title: s.title,
        subtitle: s.artist || 'Song',
        image: s.image,
      };
    });

  const saavnArtists = Array.isArray((saavnAcRes as any)?.artists?.data)
    ? (saavnAcRes as any).artists.data
        .slice(0, 3)
        .map((a: any) => ({
          id: a?.id,
          title: decodeHtmlEntities(String(a?.title || a?.name || '')).trim(),
          image: normalizeServerArtworkUrl(String(a?.image || '').replace(/-(?:50x50|150x150)\./, '-500x500.')),
        }))
        .filter(
          (a: any) =>
            a.title &&
            !isTributeOrImpostorArtist(a.title, lookupQ) &&
            !isJunkMusicText(a.title, lookupQ) &&
            (Boolean(a.image) || normalizeForComparison(a.title) === qNormFull)
        )
        .slice(0, 2)
    : [];

  const merged = mergeSearchSuggestions({
    query: lookupQ,
    ytSuggestions: ytRes.suggestions,
    ytCorrected: ytRes.corrected,
    saavnSongs,
    saavnArtists,
    deezerTracks,
  });

  // Order track quick picks by unified authority score so canonical/high-rank Deezer originals
  // (e.g. Pasoori by Ali Sethi, Pehli Nazar Mein from Race) outrank obscure Saavn tracks when Saavn lacks them.
  let trackPicks = merged.quickPicks
    .filter((p) => p.type === 'track')
    .sort((a, b) => (pickScoreById.get(b.id) ?? 0) - (pickScoreById.get(a.id) ?? 0));
  // If top quick pick is an exact title hit on a non-artist query (e.g. "Bones"), drop unrelated tracks whose title doesn't match
  if (trackPicks.length > 1 && qCoreNorm.length >= 4) {
    const topPick = trackPicks[0];
    const topPickCore = extractCoreSongTitle(topPick.title || '');
    const topPickArt = normalizeForComparison(topPick.subtitle || '');
    const queryMatchesTopArt = Boolean(topPickArt && (topPickArt === qNormFull || hasWholeWordToken(topPickArt, qNormFull)));
    if (!queryMatchesTopArt && topPickCore && areTitleEquivalent(topPickCore, qCoreNorm)) {
      const relevantPicks = trackPicks.filter((p, idx) => {
        if (idx === 0) return true;
        const pCore = extractCoreSongTitle(p.title || '');
        return Boolean(
          pCore &&
            (pCore === qCoreNorm ||
              pCore.includes(qCoreNorm) ||
              qCoreNorm.includes(pCore) ||
              phraseTokenCoverage(qCoreNorm, pCore) >= 0.78)
        );
      });
      if (relevantPicks.length > 0) trackPicks = relevantPicks;
    }
  }
  const artistPicks = merged.quickPicks.filter((p) => p.type !== 'track');
  merged.quickPicks = [...trackPicks, ...artistPicks];

  // Prevent two unrelated track quick picks from sharing the exact same artwork URL
  const seenPickArt = new Map<string, string>();
  for (const pick of merged.quickPicks) {
    if (pick.type !== 'track' || !pick.artworkUrl) continue;
    const artKey = pick.artworkUrl.split('?')[0].replace(/-\d+x\d+\./, '.').toLowerCase();
    const core = extractCoreSongTitle(pick.title);
    const prevCore = seenPickArt.get(artKey);
    if (prevCore && core && !areTitleEquivalent(prevCore, core)) {
      pick.artworkUrl = '';
    } else if (core) {
      seenPickArt.set(artKey, core);
    }
  }

  res.json({ query, ...merged });
});

// JioSaavn Search API endpoint: queries official JioSaavn with direct 320k/160k decrypted CDN stream URLs
app.get('/api/saavn/search', async (req: Request, res: Response) => {
  const query = (req.query.q as string || '').trim();
  const limit = Math.min(50, parseInt(req.query.limit as string || '25', 10));
  if (!query) {
    res.json({ tracks: [] });
    return;
  }
  try {
    const results = await fetchSaavnResults(query, limit, 3500);
    const canonicalSaavn: any[] = [];
    for (const item of results || []) {
      if (!item || !item.id || !item.title) continue;
      if (isUnrequestedInstrumentalSaavnItem(item, query)) continue;
      const { title, artist, album } = extractSaavnTrackMetadata(item);
      const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
      if (isJunkMusicText(title, query) || isJunkMusicText(artist, query)) continue;
      if (isFakeCompilationOrBootleg(title, artist, album, query)) continue;
      if (isArtistNameStuffedImpostor(title, artist, plays, 0)) continue;

      let streamUrl = '';
      if (item.more_info?.encrypted_media_url) {
        streamUrl = decryptSaavnUrl(item.more_info.encrypted_media_url);
      }
      const artwork = normalizeServerArtworkUrl(item.image);
      const durationSeconds = item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210;

      const trackObj = {
        id: `saavn-${item.id}`,
        title,
        artist,
        album: album || undefined,
        durationSeconds,
        artworkUrl: artwork,
        highResArtworkUrl: artwork,
        releaseDate: item.year ? String(item.year) : undefined,
        genre: item.language ? item.language.toUpperCase() : 'Indian Music',
        language: item.language,
        primarySource: 'saavn',
        playbackType: 'full',
        hasOfficialVideo: true,
        availableSources: [
          {
            provider: 'saavn',
            providerTrackId: String(item.id),
            streamUrl: streamUrl || `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}`,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
            downloadUrl: streamUrl || `/api/download?type=audio&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}`,
          },
        ],
      };

      const existing = canonicalSaavn.find((c) => areSameSongRecording(c, trackObj));
      if (!existing) {
        canonicalSaavn.push(trackObj);
      } else if (shouldReplaceTrackArtworkServer(existing, trackObj, query)) {
        if (trackObj.artworkUrl) {
          existing.artworkUrl = trackObj.artworkUrl;
          existing.highResArtworkUrl = trackObj.highResArtworkUrl;
        }
        if (trackObj.album && !isPlaylistOrCompilationAlbumServer(trackObj.album, trackObj.artist, trackObj.title, query)) {
          existing.album = trackObj.album;
        }
      }
    }

    await resolveAuthenticArtworkForTracks(canonicalSaavn.slice(0, 20), 8, query);
    stripRemainingCompilationBanners(canonicalSaavn, query);
    applyCrossTrackArtworkCollisionGuard(canonicalSaavn, query);
    res.json({ tracks: canonicalSaavn });
  } catch (err) {
    console.warn('Saavn search route error:', err);
    res.json({ tracks: [] });
  }
});

const comprehensiveSearchCache = new BoundedTtlCache<string, any>(260, 300_000);

// Comprehensive search endpoint: queries YouTube official videos, JioSaavn (320k master audio), and Apple Music / Deezer
app.get('/api/search/comprehensive', async (req: Request, res: Response) => {
  const rawQuery = String(req.query.q || '').trim().slice(0, 500);
  if (!rawQuery) {
    res.json({ query: '', correctedQuery: null, suggestions: [], artists: [], albums: [], tracks: [] });
    return;
  }

  const skipAiDetect = String(req.query.skipAiDetect || '').toLowerCase() === 'true';
  const compCacheKey = `${rawQuery.toLowerCase()}:::${skipAiDetect ? '1' : '0'}`;
  const cachedComp = comprehensiveSearchCache.get(compCacheKey);
  if (cachedComp) {
    res.json(cachedComp);
    return;
  }

  try {
    type SearchCategorySpec = {
      genreTag: string;
      saavnQueries: string[];
      deezerQueries?: string[];
      itunesQueries?: string[];
      strictDevotional?: boolean;
    };

    const resolveSearchCategorySpec = (qRaw: string): SearchCategorySpec | null => {
      const q = qRaw.toLowerCase().replace(/[^\p{L}\p{N}\s$-]+/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!q) return null;

      // Exact song/artist guard: only trigger semantic category expansion when the query expresses a category/mood/vibe
      const categoryPhrase = (core: string, allowBareSingle = false) =>
        new RegExp(
          allowBareSingle
            ? `^(?:(?:all|best|top|latest|new|old|hit|superhit|popular|trending|famous|good|hindi|bollywood|english|punjabi|haryanvi|indian|des[iy]|morning|night|late\\s+night|mood)\\s+)*(?:${core})(?:\\s+(?:${core}))*(?:\\s+(?:songs?|tracks?|music|hits?|playlist|vibes?|anthems?|collection|mix|jukebox|special|beats|tunes|melodies|geet|gaane|gana|number|numbers))*(?:\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*)?$|^songs?\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*$`
            : `^(?:(?:all|best|top|latest|new|old|hit|superhit|popular|trending|famous|good|hindi|bollywood|english|punjabi|haryanvi|indian|des[iy]|morning|night|late\\s+night|mood)\\s+)*(?:${core})(?:\\s+(?:${core}))*(?:\\s+(?:songs?|tracks?|music|hits?|playlist|vibes?|anthems?|collection|mix|jukebox|special|beats|tunes|melodies|geet|gaane|gana|number|numbers))+(?:\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*)?$|^(?:(?:all|best|top|latest|new|old|hit|superhit|popular|trending|famous|good|hindi|bollywood|english|punjabi|haryanvi|indian|des[iy]|morning|night|late\\s+night|mood)\\s+)+(?:${core})(?:\\s+(?:${core}))*$|^songs?\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*$`,
          'i'
        );

      if (
        categoryPhrase('(?:phonk|phonks|drift|drift\\s+phonk|brazilian\\s+phonk|aggressive\\s+phonk|gym\\s+phonk|cowbell\\s+phonk|montagem|montagems)', true).test(q) ||
        /^(?:phonks?|drift\s+phonk|brazilian\s+phonk|aggressive\s+phonk|gym\s+phonk|cowbell\s+phonk|montagems?)(?:\s+(?:songs?|tracks?|music|beats?|hits?|mix|playlist|vibes?))?$/i.test(q)
      ) {
        return {
          genreTag: 'Phonk',
          saavnQueries: [
            'DVRST Close Eyes',
            'Kordhell Murder In My Mind',
            'Hensonn Sahara',
            'INTERWORLD Metamorphosis',
            'MoonDeity Neon Blade',
            'SXMPRA Cowbell Warrior',
            'Ghostface Playa Why Not',
            'Kordhell Live Another Day',
            'Hensonn Flare',
            'Pharmacist North Memphis',
          ],
          deezerQueries: [
            'DVRST Close Eyes',
            'Kordhell Murder In My Mind',
            'Hensonn Sahara',
            'INTERWORLD Metamorphosis',
            'MoonDeity Neon Blade',
            'SXMPRA Cowbell Warrior',
            'Ghostface Playa Why Not',
            'DXRK Rave',
            'Mupp Vendetta',
            'RAIZHELL',
            'MC Orsen',
            'brazilian phonk hits',
          ],
          itunesQueries: [
            'Kordhell phonk',
            'DVRST phonk',
            'brazilian phonk montagem',
          ],
        };
      }

      if (
        categoryPhrase('(?:party|dance|club|dj|house\\s+party|wedding|sangeet|bhangra|after\\s*party)', true).test(q) ||
        /^(?:party|dance|club|dj|wedding|sangeet|bhangra)(?:\s+(?:songs?|hits?|tracks?|music|playlist|vibes?|anthems?|mix))?$/i.test(q)
      ) {
        if (/\benglish|hollywood|international|pop\b/i.test(q)) {
          return {
            genreTag: 'Party',
            saavnQueries: [
              'Dua Lipa Levitating',
              'Bruno Mars Uptown Funk',
              'Calvin Harris Summer',
              'The Weeknd Blinding Lights',
              'Pitbull Give Me Everything',
              'Flo Rida Low',
              'David Guetta Titanium',
              'LMFAO Party Rock Anthem',
            ],
            deezerQueries: [
              'Dua Lipa Levitating',
              'Bruno Mars Uptown Funk',
              'Pitbull Give Me Everything',
              'Calvin Harris Summer',
              'David Guetta Titanium',
              'Black Eyed Peas I Gotta Feeling',
              'Rihanna We Found Love',
              'Usher Yeah',
              'Lady Gaga Just Dance',
              'Sean Paul Temperature',
            ],
            itunesQueries: ['David Guetta Titanium', 'Calvin Harris Feel So Close', 'club dance party hits'],
          };
        }
        return {
          genreTag: 'Party',
          saavnQueries: [
            'Kala Chashma Badshah',
            'Kar Gayi Chull Kapoor Sons',
            'Ghungroo War Vishal Shekhar',
            'Nashe Si Chadh Gayi',
            'London Thumakda Queen',
            'Abhi Toh Party Shuru Hui Hai',
            'Morni Banke Guru Randhawa',
            'Bijlee Bijlee Harrdy Sandhu',
            'Bom Diggy Diggy Zack Knight',
            'DJ Waley Babu Badshah',
            'Tauba Tauba Karan Aujla',
            'Aankh Marey Simmba',
            'Badtameez Dil Yeh Jawaani Hai Deewani',
            'Dilbar Satyameva Jayate',
          ],
          deezerQueries: [
            'Dua Lipa Levitating',
            'Bruno Mars Uptown Funk',
            'Pitbull Give Me Everything',
            'Calvin Harris Summer',
            'Black Eyed Peas I Gotta Feeling',
            'David Guetta Titanium',
          ],
          itunesQueries: ['bollywood party hits', 'dance club hits'],
        };
      }

      const isSpecificDevotionalSongTitle =
        /^(?:shri\s+|shree\s+)?(?:hanuman\s+chalisa|shiv\s+tandav(?:\s+stotram)?|gayatri\s+mantra|achyutam\s+keshavam|mera\s+bhola(?:\s+hai\s+bhandari)?|mere\s+ghar\s+ram(?:\s+aaye\s+hain)?|har\s+har\s+shambhu|om\s+jai\s+jagdish(?:\s+hare)?|ram\s+siya\s+ram)(?:\s+(?:gulshan\s+kumar|hariharan))?$/i.test(
          q
        );

      if (
        !isSpecificDevotionalSongTitle &&
        (categoryPhrase('(?:bhakti|bhajan|bhajans|devotional|aarti|arti|kirtan|morning\\s+prayer|shabad|gurbani)', true).test(q) ||
          categoryPhrase('(?:chalisa|mantra|prayer|god|shiv|krishna|hanuman|ram|mata|ganesh)').test(q) ||
          /^(?:bhakti|bhajan|bhajans|devotional|aarti|chalisa|mantra|kirtan)\s+(?:songs?|hits?|tracks?|music|geet|playlist|collection)$/i.test(q))
      ) {
        return {
          genreTag: 'Devotional',
          strictDevotional: true,
          saavnQueries: [
            'Hanuman Chalisa Gulshan Kumar',
            'Mere Ghar Ram Aaye Hain',
            'Mera Bhola Hai Bhandari Hansraj Raghuwanshi',
            'Shiv Tandav Stotram',
            'Achyutam Keshavam Krishna bhajan',
            'Har Har Shambhu Shiv Mahadeva',
            'Lakhbir Singh Lakkha mata bhajan',
            'Anuradha Paudwal aarti bhajan',
            'Jaya Kishori Krishna bhajan',
            'Ram Siya Ram Sachet Parampara',
          ],
        };
      }

      if (
        categoryPhrase('(?:sad|heartbreak|dard|broken|emotional|breakup|bewafa|dukh|rona|alone|cry)').test(q) ||
        /^(?:sad|heartbreak|breakup|emotional)\s+(?:songs?|hits?|tracks?|music|playlist|vibes?)$/i.test(q)
      ) {
        return {
          genreTag: 'Sad',
          saavnQueries: [
            'Channa Mereya Arijit Singh',
            'Agar Tum Saath Ho Tamasha',
            'Pachtaoge Arijit Singh',
            'B Praak Filhall',
            'Tujhe Kitna Chahne Lage',
            'Humnava Mere Jubin Nautiyal',
            'Kalank Title Track',
            'Hamari Adhuri Kahani',
            'Phir Bhi Tumko Chaahunga',
            'Qismat Ammy Virk',
          ],
          deezerQueries: [
            'Lewis Capaldi Someone You Loved',
            'Adele Easy On Me',
            'Billie Eilish When The Partys Over',
            'Dean Lewis Be Alright',
          ],
        };
      }

      if (
        categoryPhrase('(?:romantic|love|ishq|pyar|mohabbat|romance|valentine|couple)').test(q) ||
        /^(?:romantic|love)\s+(?:songs?|hits?|tracks?|music|playlist|vibes?|melodies)$/i.test(q)
      ) {
        return {
          genreTag: 'Romantic',
          saavnQueries: [
            'Kesariya Brahmastra',
            'Tum Hi Ho Aashiqui 2',
            'Raataan Lambiyan Shershaah',
            'Tera Ban Jaunga Kabir Singh',
            'Apna Bana Le Bhediya',
            'Tujh Mein Rab Dikhta Hai',
            'Atif Aslam Tera Hone Laga Hoon',
            'Darshan Raval Tera Zikr',
            'Pehle Bhi Main Animal',
            'Ve Kamleya Rocky Aur Rani',
          ],
          deezerQueries: ['Ed Sheeran Perfect', 'Bruno Mars Just The Way You Are', 'John Legend All of Me'],
        };
      }

      if (
        categoryPhrase('(?:gym|workout|motivational|motivation|fitness|exercise|running|pump|power|training)').test(q) ||
        /^(?:gym|workout|motivational|fitness|exercise)(?:\s+(?:songs?|hits?|tracks?|music|playlist|vibes?|anthems?))?$/i.test(q)
      ) {
        return {
          genreTag: 'Motivational',
          saavnQueries: [
            'Kar Har Maidaan Fateh',
            'Zinda Bhaag Milkha',
            'Brothers Anthem Vishal Dadlani',
            'Apna Time Aayega Divine',
            'Chak De India',
            'Lakshya Title Track',
            'Sultan Title Track',
            'Dangal Title Track',
          ],
          deezerQueries: [
            'Imagine Dragons Believer',
            'Eminem Lose Yourself',
            'Sia Unstoppable',
            'Fort Minor Remember The Name',
            'The Score Unstoppable',
          ],
        };
      }

      if (
        categoryPhrase('(?:chill|lofi|lo-fi|relax|relaxing|study|focus|sleep|calm|peaceful|ambient|acoustic)').test(q) ||
        /^(?:lofi|lo-fi|(?:chill|lofi|lo-fi|relaxing|study|focus|sleep)\s+(?:songs?|hits?|tracks?|music|beats|playlist|vibes?))$/i.test(q)
      ) {
        return {
          genreTag: 'Chill',
          saavnQueries: [
            'Ilahi Yeh Jawaani Hai Deewani',
            'Anuv Jain Baarishein',
            'Prateek Kuhad Kasoor',
            'Kho Gaye Hum Kahan',
            'Kun Faya Kun Rockstar',
            'Zaalima Raees',
            'Kabira Encore',
            'Husn Anuv Jain',
          ],
          deezerQueries: [
            'Cigarettes After Sex Apocalypse',
            'Joji Glimpse of Us',
            'Billie Eilish Ocean Eyes',
            'Lauv I Like Me Better',
          ],
        };
      }

      if (
        categoryPhrase('(?:road\\s+trip|long\\s+drive|drive|travel|travelling|journey|car|highway)').test(q) ||
        /^(?:road\s+trip|long\s+drive|travelling?|highway)\s+(?:songs?|hits?|tracks?|music|playlist)$/i.test(q)
      ) {
        return {
          genreTag: 'Travel',
          saavnQueries: [
            'Ilahi Yeh Jawaani Hai Deewani',
            'Safarnama Tamasha',
            'Patakha Guddi Highway',
            'Sooraj Dooba Hai Roy',
            'Senorita Zindagi Na Milegi Dobara',
            'Phir Se Ud Chala Rockstar',
            'Hairat Anjaana Anjaani',
            'Dil Chahta Hai',
          ],
        };
      }

      if (
        /\b(?:90s|80s|70s|retro|old)\b/i.test(q) &&
        /\b(?:english|pop|rock|hollywood|western|american)\b/i.test(q) &&
        !/\b(?:hindi|bollywood|punjabi|desi)\b/i.test(q)
      ) {
        return {
          genreTag: '90s English',
          saavnQueries: [
            'Backstreet Boys I Want It That Way',
            'Celine Dion My Heart Will Go On',
            'Nirvana Smells Like Teen Spirit',
            'Michael Jackson Billie Jean',
            'Oasis Wonderwall',
            'Whitney Houston I Will Always Love You',
          ],
          deezerQueries: [
            'Backstreet Boys I Want It That Way',
            'Nirvana Smells Like Teen Spirit',
            'Oasis Wonderwall',
            'George Michael Careless Whisper',
            'Queen Bohemian Rhapsody',
            'R.E.M. Losing My Religion',
          ],
          itunesQueries: [
            '90s classic pop rock hits',
            '80s pop classics',
          ],
        };
      }

      if (
        categoryPhrase('(?:70s|80s|90s|2000s|retro|old\\s+hindi|evergreen|classic\\s+hindi|golden\\s+era|purane?)', true).test(q) ||
        /^(?:70s|80s|90s|retro|old\s+hindi|evergreen|classic)\s+(?:songs?|hits?|tracks?|music|bollywood|playlist|melodies)$/i.test(q)
      ) {
        return {
          genreTag: '90s Bollywood',
          saavnQueries: [
            'Pehla Nasha Udit Narayan',
            'Tujhe Dekha To Kumar Sanu',
            'Tip Tip Barsa Paani Alka Yagnik',
            'Chaiyya Chaiyya Sukhwinder Singh',
            'Mere Sapno Ki Rani Kishore Kumar',
            'Kal Ho Naa Ho Sonu Nigam',
            'Tu Hi Re Hariharan Bombay',
            'Abhijeet Zara Sa Jhoom Loon Main',
            'Kuch Kuch Hota Hai Udit Narayan',
            'Baazigar O Baazigar Kumar Sanu',
          ],
        };
      }

      if (categoryPhrase('(?:sufi|qawwali|ghazal)', true).test(q)) {
        return {
          genreTag: 'Sufi',
          saavnQueries: [
            'Kun Faya Kun',
            'Teri Deewani Kailash Kher',
            'Afreen Afreen Rahat Fateh Ali Khan',
            'Maula Mere Maula Anwar',
            'Tumhe Dillagi Nusrat Fateh Ali Khan',
            'Jagjit Singh Tum Itna Jo Muskura',
            'O Re Piya Rahat Fateh Ali Khan',
            'Khwaja Mere Khwaja',
          ],
        };
      }

      if (categoryPhrase('haryanvi|ragni', true).test(q)) {
        return {
          genreTag: 'Haryanvi',
          saavnQueries: [
            '52 Gaj Ka Daman Renuka Panwar',
            'Dhanda Nyoliwala Russian Bandana',
            'Masoom Sharma Haryanvi',
            'Sumit Goswami Feelings',
            'Gulzaar Chhaniwala',
            'Khasa Aala Chahar',
            'Raju Punjabi Haryanvi',
            'Ajay Hooda Haryanvi',
          ],
        };
      }

      if (categoryPhrase('punjabi|bhangra', true).test(q)) {
        return {
          genreTag: 'Punjabi',
          saavnQueries: [
            'Diljit Dosanjh Lover',
            'Karan Aujla Softly',
            'AP Dhillon Brown Munde',
            'Shubh Cheques',
            'Sidhu Moose Wala 295',
            'Talwiinder Khayaal',
            'Guru Randhawa Lahore',
            'Arjan Dhillon Punjabi',
          ],
        };
      }

      if (categoryPhrase('bollywood|hindi', true).test(q)) {
        return {
          genreTag: 'Bollywood',
          saavnQueries: [
            'Kesariya Arijit Singh',
            'Apna Bana Le Arijit Singh',
            'Raataan Lambiyan Jubin Nautiyal',
            'Chaleya Anirudh Arijit',
            'Pehle Bhi Main Vishal Mishra',
            'O Maahi Pritam',
            'Satranga Animal Arijit Singh',
            'Heeriye Jasleen Royal Arijit',
          ],
        };
      }

      if (categoryPhrase('(?:south\\s+indian|tamil|telugu|malayalam|kannada|tollywood|kollywood)', true).test(q)) {
        return {
          genreTag: 'South Indian',
          saavnQueries: [
            'Anirudh Ravichander Hukum',
            'Arabic Kuthu Anirudh',
            'Srivalli Sid Sriram',
            'Oo Antava Devi Sri Prasad',
            'Rowdy Baby Dhanush',
            'Naatu Naatu Keeravani',
            'Why This Kolaveri Di',
            'illuminati Sushin Shyam',
          ],
        };
      }

      if (categoryPhrase('(?:hip\\s*hop|rap)', true).test(q)) {
        return {
          genreTag: 'Hip-Hop',
          saavnQueries: ['DIVINE Kohinoor', 'KR$NA hip hop', 'Seedhe Maut', 'Eminem Lose Yourself', 'Raftaar', 'Badshah rap'],
          deezerQueries: ['Kendrick Lamar HUMBLE', 'Travis Scott FEIN', 'Drake God Plan', 'Eminem Without Me', '50 Cent In Da Club'],
        };
      }

      if (categoryPhrase('(?:rock|indie|alternative)').test(q)) {
        return {
          genreTag: 'Rock',
          saavnQueries: ['Imagine Dragons Believer', 'Coldplay Yellow', 'Linkin Park Numb', 'Queen Bohemian Rhapsody'],
          deezerQueries: ['Imagine Dragons Believer', 'Coldplay Viva La Vida', 'Arctic Monkeys Do I Wanna Know', 'Linkin Park In The End'],
        };
      }

      if (categoryPhrase('(?:edm|electronic|house|trance|techno)').test(q) || /^edm$/i.test(q)) {
        return {
          genreTag: 'Electronic',
          saavnQueries: ['Alan Walker Faded', 'Avicii Wake Me Up', 'Marshmello Alone', 'Martin Garrix Animals'],
          deezerQueries: ['Martin Garrix Animals', 'Calvin Harris Summer', 'David Guetta Titanium', 'Zedd Clarity'],
        };
      }

      if (categoryPhrase('(?:anime|j-?pop)').test(q) || /^j-?pop$/i.test(q)) {
        return {
          genreTag: 'Anime',
          saavnQueries: ['RADWIMPS Suzume', 'YOASOBI Idol', 'Kenshi Yonezu Kick Back'],
          deezerQueries: ['RADWIMPS Suzume', 'YOASOBI Idol', 'Kenshi Yonezu Kick Back', 'LiSA Gurenge', 'Ado New Genesis'],
        };
      }

      if (categoryPhrase('(?:k-?pop|korean)', true).test(q)) {
        return {
          genreTag: 'K-Pop',
          saavnQueries: ['BTS Dynamite', 'Jungkook Seven', 'BLACKPINK Pink Venom'],
          deezerQueries: ['BTS Dynamite', 'BLACKPINK How You Like That', 'NewJeans Super Shy', 'Jungkook Standing Next to You', 'Stray Kids'],
        };
      }

      if (categoryPhrase('(?:english\\s+pop|english|western\\s+pop|pop|hollywood|international)').test(q)) {
        return {
          genreTag: 'English Pop',
          saavnQueries: [
            'The Weeknd Blinding Lights',
            'Sabrina Carpenter Espresso',
            'Dua Lipa Levitating',
            'Billie Eilish Birds of a Feather',
            'Ed Sheeran Shape of You',
            'Taylor Swift Cruel Summer',
          ],
          deezerQueries: [
            'Sabrina Carpenter Espresso',
            'Harry Styles As It Was',
            'Benson Boone Beautiful Things',
            'Dua Lipa Levitating',
            'Lady Gaga Die With A Smile',
            'Ariana Grande we cant be friends',
          ],
        };
      }

      return null;
    };

    const categorySpec = resolveSearchCategorySpec(rawQuery);
    const isCategorySearch = Boolean(categorySpec);

    const eraIntentComp = detectEraIntent(rawQuery);
    const wantsOriginalVersion = eraIntentComp.wantsOriginalVersion || eraIntentComp.wantsClassicEra;
    const cleanedOriginalRaw = wantsOriginalVersion
      ? rawQuery
          .replace(/\b(?:original(?:\s+(?:song|track|version|hindi|old))?|og\s+(?:song|version)|(?:70s|80s|90s)\s+(?:song|track|version|hindi|classic)?|purana\s+(?:gaana|song)|old\s+(?:hindi\s+)?(?:version|song))\b/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : rawQuery;
    const rawLookupPre = cleanedOriginalRaw.length >= 2 ? cleanedOriginalRaw : rawQuery;
    const baseQueryForLookup = normalizeCommonMusicTypos(rawLookupPre) || rawLookupPre;
    const coreCatalogQuery = isCategorySearch ? '' : buildCoreCatalogLookupQuery(baseQueryForLookup);
    const coreCatalogNorm = normalizeForComparison(coreCatalogQuery || '');

    let suggestions: string[] = [];
    let corrected: string | null = null;
    const classicExpansionQuery = wantsOriginalVersion
      ? CANONICAL_ORIGINAL_SEARCH_HINTS[resolveCanonicalClassicTitleKey(baseQueryForLookup)] || ''
      : '';
    let activeQuery = classicExpansionQuery || baseQueryForLookup;
    const filterQuery = rawQuery || activeQuery;
    let rawDiffersFromActive = normalizeForComparison(baseQueryForLookup) !== normalizeForComparison(activeQuery);
    const coreDiffersFromActive =
      Boolean(coreCatalogQuery) &&
      coreCatalogNorm !== normalizeForComparison(activeQuery) &&
      coreCatalogNorm !== normalizeForComparison(baseQueryForLookup);
    const spacedVariantsComp = isCategorySearch ? [] : generateSpacedQueryVariants(activeQuery);
    const spacedQuery = spacedVariantsComp[0] || '';
    const spacedDiffersComp =
      Boolean(spacedQuery) &&
      normalizeForComparison(spacedQuery) !== normalizeForComparison(activeQuery) &&
      normalizeForComparison(spacedQuery) !== normalizeForComparison(baseQueryForLookup);
    const crossoverOps = isCategorySearch ? null : extractCrossoverOperands(activeQuery) || extractCrossoverOperands(rawQuery);
    const explicitCrossoverOrEdit = isExplicitCrossoverOrEditQuery(activeQuery) || isExplicitCrossoverOrEditQuery(rawQuery);
    const encoded = encodeURIComponent(activeQuery);
    // Extract clean artist phrase for natural-language queries like "songs by Arijit Singh" or "best of The Weeknd"
    const artistExplicitMatch = activeQuery.match(/\b(?:songs?|tracks?|hits?|music|albums?|best|top)\s+(?:by|of|from)\s+(.+)$/i);
    const artistSubjectRaw = artistExplicitMatch?.[1]?.trim() || activeQuery
      .replace(/\b(songs?|tracks?|hits?|best of|top|latest|popular|new|all|music|discography|albums?|singer|artist|playlist)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const artistSubject = artistSubjectRaw.length >= 2 ? artistSubjectRaw : activeQuery;
    const hasArtistCuePhrase = !isCategorySearch && artistSubject.toLowerCase() !== activeQuery.toLowerCase() && artistSubject.length >= 2;
    const encodedArtist = encodeURIComponent(artistSubject);

    let ytVideos: any[] = [];
    let ytCrossoverRawHits: RawYtLyricHit[] = [];
    let saavnSongsResults: any[] = [];
    let saavnArtistsRes: any = { results: [] };
    let deezerArtistsRes: any = { data: [] };
    let deezerCueArtistsRes: any = { data: [] };
    let deezerAlbumsRes: any = { data: [] };
    let deezerTracksRes: any = { data: [] };
    let itunesArtistsRes: any = { results: [] };
    let itunesAlbumsRes: any = { results: [] };
    let itunesTracksRes: any = { results: [] };

    const movieCleanRaw = activeQuery
      .replace(/\b(?:full\s*album|soundtrack|movie\s*songs?|film\s*songs?|all\s*songs?|songs?\s*(?:of|from)|ost)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const movieCleanQuery = expandMovieAcronym(movieCleanRaw || activeQuery);
    const movieCleanNorm = normalizeForComparison(movieCleanQuery || activeQuery);
    const explicitMovieIntent =
      !isCategorySearch &&
      !crossoverOps &&
      (KNOWN_MOVIE_TITLE_ALLOWLIST.has(movieCleanNorm) ||
        KNOWN_MOVIE_TITLE_ALLOWLIST.has(normalizeForComparison(movieCleanRaw)) ||
        KNOWN_MOVIE_TITLE_ALLOWLIST.has(normalizeForComparison(rawQuery)) ||
        /\b(?:movie|film|soundtrack|ost|full\s*album)\b/i.test(activeQuery) ||
        (/\bsongs?\s+(?:of|from)\s+/i.test(activeQuery) && !hasArtistCuePhrase));
    let movieOstResult: Awaited<ReturnType<typeof fetchMovieSoundtrackTracks>> = null;

    if (categorySpec) {
      // Semantic category expansion: query curated real hits across multiple queries & providers in parallel
      const saavnBatches = Promise.all(
        categorySpec.saavnQueries.map((cq) => fetchSaavnResults(cq, 12, 2200).catch(() => []))
      );
      const deezerBatches = Promise.all(
        (categorySpec.deezerQueries || []).map((dq) =>
          fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(dq)}&limit=12`, {
            signal: AbortSignal.timeout(2100),
          })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .then((d) => (Array.isArray(d?.data) ? d.data : []))
            .catch(() => [])
        )
      );
      const itunesBatches = Promise.all(
        (categorySpec.itunesQueries || []).map((iq) =>
          fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(iq)}&entity=song&limit=10`, {
            signal: AbortSignal.timeout(2100),
          })
            .then((r) => (r.ok ? r.json() : { results: [] }))
            .then((d) => (Array.isArray(d?.results) ? d.results : []))
            .catch(() => [])
        )
      );

      const [saavnNested, deezerNested, itunesNested] = await Promise.all([
        saavnBatches,
        deezerBatches,
        itunesBatches,
      ]);

      const interleaveNested = (lists: any[][]): any[] => {
        const out: any[] = [];
        const maxLen = Math.max(0, ...lists.map((l) => l.length));
        for (let i = 0; i < maxLen; i++) {
          for (const l of lists) {
            if (l[i]) out.push(l[i]);
          }
        }
        return out;
      };

      saavnSongsResults = interleaveNested(saavnNested);
      deezerTracksRes = { data: interleaveNested(deezerNested) };
      itunesTracksRes = { results: interleaveNested(itunesNested) };
    } else {
      // 2. Standard song / artist / album search across YouTube, JioSaavn, Deezer, and iTunes (with parallel autocomplete + stripped core lookup)
      const baseAliasKey = resolveCanonicalClassicTitleKey(baseQueryForLookup);
      const aliasHintQuery =
        !explicitCrossoverOrEdit &&
        !PURE_COVER_BAND_OR_ALBUM_RE.test(rawQuery) &&
        !wantsOriginalVersion
          ? CANONICAL_ORIGINAL_SEARCH_HINTS[baseAliasKey] || ''
          : '';
      const aliasDiffersComp =
        Boolean(aliasHintQuery) &&
        normalizeForComparison(aliasHintQuery) !== normalizeForComparison(activeQuery) &&
        normalizeForComparison(aliasHintQuery) !== normalizeForComparison(baseQueryForLookup);

      const [
        ytSugRes,
        ytRes,
        ytCrossRes,
        saavnCorrectedRes,
        saavnCoreRes,
        saavnRawRes,
        saavnSpacedRes,
        saavnAliasRes,
        saavnArtJson,
        dzArtRes,
        dzCueArtRes,
        dzAlbRes,
        dzTrkRes,
        dzCoreTrkRes,
        dzRawTrkRes,
        dzSpacedTrkRes,
        dzAliasTrkRes,
        itArtRes,
        itAlbRes,
        itTrkRes,
        itCoreTrkRes,
        itRawTrkRes,
        itAliasTrkRes,
        itSpacedTrkRes,
        ostPreRes,
      ] = await Promise.all([
        getYouTubeSuggestions(baseQueryForLookup).catch(() => ({ suggestions: [] as string[], corrected: null as string | null })),
        Promise.race([
          searchYouTubeOfficialMusicVideos(activeQuery, 6, false, { maxAttempts: 1, timeoutMs: 1000 }),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1100)),
        ]),
        crossoverOps ? searchYouTubeLyricRawVideos(activeQuery, 8, false).catch(() => [] as RawYtLyricHit[]) : Promise.resolve([] as RawYtLyricHit[]),
        fetchSaavnResults(activeQuery, 35, 1900).catch(() => []),
        coreDiffersFromActive ? fetchSaavnResults(coreCatalogQuery, 20, 1750).catch(() => []) : Promise.resolve([]),
        rawDiffersFromActive ? fetchSaavnResults(baseQueryForLookup, 15, 1700).catch(() => []) : Promise.resolve([]),
        spacedDiffersComp ? fetchSaavnResults(spacedQuery, 15, 1700).catch(() => []) : Promise.resolve([]),
        aliasDiffersComp ? fetchSaavnResults(aliasHintQuery, 8, 1600).catch(() => []) : Promise.resolve([]),
        fetch(
          `https://www.jiosaavn.com/api.php?__call=search.getArtistResults&api_version=4&_format=json&_marker=0&ctx=web6dot0&q=${encodedArtist}&n=8`,
          { signal: AbortSignal.timeout(1750) }
        )
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .catch(() => ({ results: [] })),
        fetch(`https://api.deezer.com/search/artist?q=${encoded}&limit=8`, { signal: AbortSignal.timeout(1800) }).then(r => r.json()).catch(() => ({ data: [] })),
        hasArtistCuePhrase
          ? fetch(`https://api.deezer.com/search/artist?q=${encodedArtist}&limit=8`, { signal: AbortSignal.timeout(1800) }).then(r => r.json()).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
        fetch(`https://api.deezer.com/search/album?q=${encoded}&limit=10`, { signal: AbortSignal.timeout(1800) }).then(r => r.json()).catch(() => ({ data: [] })),
        fetch(`https://api.deezer.com/search/track?q=${encoded}&limit=30`, { signal: AbortSignal.timeout(1900) }).then(r => r.json()).catch(() => ({ data: [] })),
        coreDiffersFromActive
          ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(coreCatalogQuery)}&limit=16`, { signal: AbortSignal.timeout(1750) }).then(r => r.json()).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
        rawDiffersFromActive
          ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(baseQueryForLookup)}&limit=15`, { signal: AbortSignal.timeout(1700) }).then(r => r.json()).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
        spacedDiffersComp
          ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(spacedQuery)}&limit=12`, { signal: AbortSignal.timeout(1700) }).then(r => r.json()).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
        aliasDiffersComp
          ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(aliasHintQuery)}&limit=6`, { signal: AbortSignal.timeout(1600) }).then(r => r.json()).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
        fetch(`https://itunes.apple.com/search?term=${encodedArtist}&entity=musicArtist&limit=6`, { signal: AbortSignal.timeout(1800) }).then(r => r.json()).catch(() => ({ results: [] })),
        fetch(`https://itunes.apple.com/search?term=${encoded}&entity=album&limit=10`, { signal: AbortSignal.timeout(1800) }).then(r => r.json()).catch(() => ({ results: [] })),
        fetch(`https://itunes.apple.com/search?term=${encoded}&entity=song&limit=30`, { signal: AbortSignal.timeout(1900) }).then(r => r.json()).catch(() => ({ results: [] })),
        coreDiffersFromActive
          ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(coreCatalogQuery)}&entity=song&limit=14`, { signal: AbortSignal.timeout(1750) }).then(r => r.json()).catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] }),
        rawDiffersFromActive
          ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(baseQueryForLookup)}&entity=song&limit=15`, { signal: AbortSignal.timeout(1700) }).then(r => r.json()).catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] }),
        aliasDiffersComp
          ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(aliasHintQuery)}&entity=song&limit=8`, { signal: AbortSignal.timeout(1600) }).then(r => r.json()).catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] }),
        spacedDiffersComp
          ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(spacedQuery)}&entity=song&limit=12`, { signal: AbortSignal.timeout(1700) }).then(r => r.json()).catch(() => ({ results: [] }))
          : Promise.resolve({ results: [] }),
        explicitMovieIntent ? fetchMovieSoundtrackTracks(movieCleanQuery || activeQuery, 16).catch(() => null) : Promise.resolve(null),
      ]);

      suggestions = ytSugRes.suggestions || [];
      corrected = ytSugRes.corrected || null;

      let spellFollowupSv: any[] = [];
      let spellFollowupDz: any[] = [];
      let spellFollowupIt: any[] = [];
      if (
        !classicExpansionQuery &&
        corrected &&
        normalizeForComparison(corrected) !== normalizeForComparison(activeQuery) &&
        normalizeForComparison(corrected) !== coreCatalogNorm
      ) {
        const activeNormCheck = coreCatalogNorm || normalizeForComparison(activeQuery);
        const alreadyHasStrongPhase1Hit =
          [...(saavnCorrectedRes || []), ...(saavnCoreRes || [])].some((s: any) => {
            if (!s?.title) return false;
            const sm = extractSaavnTrackMetadata(s);
            return phraseTokenCoverage(activeNormCheck, `${sm.title} ${sm.artist}`) >= 0.72;
          }) ||
          [...(Array.isArray(dzTrkRes?.data) ? dzTrkRes.data : []), ...(Array.isArray(dzCoreTrkRes?.data) ? dzCoreTrkRes.data : [])].some(
            (d: any) => d?.title && phraseTokenCoverage(activeNormCheck, `${d.title} ${d.artist?.name || ''}`) >= 0.72
          );
        if (!alreadyHasStrongPhase1Hit) {
          activeQuery = corrected;
          rawDiffersFromActive = normalizeForComparison(baseQueryForLookup) !== normalizeForComparison(activeQuery);
          const [fSv, fDz, fIt] = await Promise.all([
            fetchSaavnResults(corrected, 16, 1200).catch(() => []),
            fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(corrected)}&limit=12`, { signal: AbortSignal.timeout(1200) })
              .then((r) => (r.ok ? r.json() : { data: [] }))
              .catch(() => ({ data: [] })),
            fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(corrected)}&entity=song&limit=10`, { signal: AbortSignal.timeout(1200) })
              .then((r) => (r.ok ? r.json() : { results: [] }))
              .catch(() => ({ results: [] })),
          ]);
          spellFollowupSv = fSv || [];
          spellFollowupDz = Array.isArray(fDz?.data) ? fDz.data : [];
          spellFollowupIt = Array.isArray(fIt?.results) ? fIt.results : [];
        }
      }

      ytVideos = ytRes;
      ytCrossoverRawHits = ytCrossRes;
      saavnSongsResults = [
        ...(saavnCorrectedRes || []),
        ...(saavnCoreRes || []),
        ...spellFollowupSv,
        ...(saavnRawRes || []),
        ...(saavnSpacedRes || []),
        ...(saavnAliasRes || []),
      ];
      saavnArtistsRes = saavnArtJson;
      deezerArtistsRes = dzArtRes;
      deezerCueArtistsRes = dzCueArtRes;
      deezerAlbumsRes = dzAlbRes;

      let extraDzArtistTopTracks: any[] = [];
      if (!explicitMovieIntent && !crossoverOps) {
        const subjectNorm = normalizeForComparison(artistSubject);
        const dzArtPool = [
          ...(Array.isArray(dzCueArtRes?.data) ? dzCueArtRes.data : []),
          ...(Array.isArray(dzArtRes?.data) ? dzArtRes.data : []),
        ];
        const strongDzArtist = dzArtPool.find((da: any) => {
          const daNorm = normalizeForComparison(da?.name || '');
          return Boolean(
            da?.id &&
              daNorm &&
              subjectNorm &&
              (daNorm === subjectNorm || wordFuzzySimilarity(daNorm, subjectNorm) >= 0.86)
          );
        });
        if (strongDzArtist?.id) {
          const dzTopJson = await fetch(`https://api.deezer.com/artist/${strongDzArtist.id}/top?limit=25`, {
            signal: AbortSignal.timeout(1000),
          })
            .then((r) => (r.ok ? r.json() : { data: [] }))
            .catch(() => ({ data: [] }));
          if (Array.isArray(dzTopJson?.data)) {
            extraDzArtistTopTracks = dzTopJson.data;
          }
        }
      }

      deezerTracksRes = {
        data: [
          ...(Array.isArray(dzTrkRes?.data) ? dzTrkRes.data : []),
          ...(Array.isArray(dzCoreTrkRes?.data) ? dzCoreTrkRes.data : []),
          ...spellFollowupDz,
          ...extraDzArtistTopTracks,
          ...(Array.isArray(dzRawTrkRes?.data) ? dzRawTrkRes.data : []),
          ...(Array.isArray(dzSpacedTrkRes?.data) ? dzSpacedTrkRes.data : []),
          ...(Array.isArray(dzAliasTrkRes?.data) ? dzAliasTrkRes.data : []),
        ],
      };
      itunesArtistsRes = itArtRes;
      itunesAlbumsRes = itAlbRes;
      itunesTracksRes = {
        results: [
          ...(Array.isArray(itTrkRes?.results) ? itTrkRes.results : []),
          ...(Array.isArray(itCoreTrkRes?.results) ? itCoreTrkRes.results : []),
          ...spellFollowupIt,
          ...(Array.isArray(itRawTrkRes?.results) ? itRawTrkRes.results : []),
          ...(Array.isArray(itAliasTrkRes?.results) ? itAliasTrkRes.results : []),
          ...(Array.isArray(itSpacedTrkRes?.results) ? itSpacedTrkRes.results : []),
        ],
      };
      movieOstResult = ostPreRes;
    }
    const saavnSongsRes = { results: saavnSongsResults };

    // 3. Process Artists
    const artistsMap = new Map<string, any>();
    const isGenericArtistLabel = (name: string) => isCorporateOrMovieArtistNoise(name, '', '');

    const mergeArtistEntry = (entry: any, rankBoost = 0) => {
      const name = String(entry?.name || '').trim();
      if (!name || name.length < 2 || isGenericArtistLabel(name)) return;
      const key = normalizeForComparison(name);
      if (!key) return;
      const existing = artistsMap.get(key);
      const cleanImg = normalizeServerArtworkUrl(entry.imageUrl);
      if (existing) {
        if (!existing.imageUrl && cleanImg) {
          existing.imageUrl = cleanImg;
        }
        if (!existing.totalAlbums && entry.totalAlbums) existing.totalAlbums = entry.totalAlbums;
        if (!existing.fanCount && entry.fanCount) existing.fanCount = entry.fanCount;
        if (entry.verified) existing.verified = true;
        if (!existing.genre || existing.genre === 'Music') {
          if (entry.genre && entry.genre !== 'Music') existing.genre = entry.genre;
        }
        existing.matchedTrackCount = (existing.matchedTrackCount || 0) + (entry.matchedTrackCount || 0);
        existing._rankBoost = (existing._rankBoost || 0) + rankBoost;
      } else {
        artistsMap.set(key, {
          ...entry,
          name,
          imageUrl: cleanImg,
          matchedTrackCount: entry.matchedTrackCount || 0,
          _rankBoost: rankBoost,
        });
      }
    };

    // From Deezer (both full query and stripped artist phrase - genuine artist portraits only)
    for (const dRes of [deezerCueArtistsRes, deezerArtistsRes]) {
      if (dRes?.data) {
        for (const item of dRes.data) {
          const name = item.name?.trim();
          if (name) {
            const pic = normalizeServerArtworkUrl(
              item.picture_xl || item.picture_big || item.picture_medium || item.picture || ''
            );
            mergeArtistEntry({
              id: `deezer-${item.id}`,
              numericId: item.id,
              provider: 'deezer',
              name: item.name,
              imageUrl: pic && !isBlankArtistPlaceholderUrlServer(pic) ? pic : '',
              totalAlbums: item.nb_album || 0,
              fanCount: item.nb_fan || 0,
              verified: true,
              genre: 'Popular Artist',
            });
          }
        }
      }
    }

    // From JioSaavn Artist Results (critical for Indian / Bollywood / Punjabi / Devotional singers)
    if (Array.isArray(saavnArtistsRes?.results)) {
      for (const item of saavnArtistsRes.results) {
        const name = decodeHtmlEntities(String(item?.name || '')).trim();
        if (!name || isCorporateOrMovieArtistNoise(name, '', '')) continue;
        const pic = normalizeServerArtworkUrl(item.image || '');
        mergeArtistEntry(
          {
            id: `saavn-art-${item.id || encodeURIComponent(name.toLowerCase())}`,
            numericId: item.id,
            provider: 'saavn',
            name,
            imageUrl: pic && !isBlankArtistPlaceholderUrlServer(pic) ? pic : '',
            fanCount: item.follower_count ? Number(item.follower_count) : undefined,
            verified: Boolean(item.isVerified || item.is_followed),
            genre: item.dominantLanguage ? String(item.dominantLanguage).toUpperCase() : 'Artist',
          },
          400
        );
      }
    }

    // From iTunes (split compound collaborator strings while preserving duos)
    if (itunesArtistsRes?.results) {
      for (const item of itunesArtistsRes.results) {
        const rawName = String(item.artistName || '').trim();
        if (!rawName) continue;
        const parts = splitArtistCreditsPreservingDuos(rawName)
          .filter((p) => p.length >= 2 && !isGenericArtistLabel(p));
        for (let pIdx = 0; pIdx < parts.length; pIdx++) {
          const part = parts[pIdx];
          mergeArtistEntry({
            id: parts.length === 1 ? `itunes-${item.artistId}` : `itunes-${item.artistId}-${pIdx}`,
            numericId: item.artistId,
            provider: 'itunes',
            name: part,
            imageUrl: '',
            verified: true,
            genre: item.primaryGenreName || 'Music',
          });
        }
      }
    }

    // 4. Process Albums (reject spam compilations & normalize artwork)
    const albumsMap = new Map<string, any>();

    // From Deezer
    if (deezerAlbumsRes?.data) {
      for (const item of deezerAlbumsRes.data) {
        const title = item.title?.trim();
        const artist = item.artist?.name?.trim() || '';
        const rawArt = item.cover_xl || item.cover_big || item.cover_medium || item.cover || '';
        const key = `${normalizeForComparison(title)}:::${normalizeForComparison(artist)}`;
        if (
          title &&
          !albumsMap.has(key) &&
          !isJunkMusicText(title, filterQuery) &&
          !isJunkMusicText(artist, filterQuery) &&
          !isTributeOrImpostorArtist(artist, filterQuery) &&
          !isUnrequestedJunkOrSlopTrack({ title, artist, album: title, query: filterQuery }) &&
          !isArtistNameStuffedImpostor(title, artist, 0, 0) &&
          !isFakeCompilationOrBootleg(title, artist, title, filterQuery) &&
          !isPlaylistOrCompilationAlbumServer(title, artist, title, filterQuery) &&
          !isLiveConcertAlbumServer(title, filterQuery) &&
          !isCompilationArtworkUrlServer(rawArt)
        ) {
          const artwork = normalizeServerArtworkUrl(rawArt);
          if (!artwork) continue;
          albumsMap.set(key, {
            id: `deezer-${item.id}`,
            numericId: item.id,
            provider: 'deezer',
            title: item.title,
            artist: item.artist?.name || 'Unknown Artist',
            artistId: item.artist?.id ? `deezer-${item.artist.id}` : '',
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            totalTracks: item.nb_tracks || 1,
            genre: item.genre_id ? 'Music' : 'Album',
          });
        }
      }
    }

    // From iTunes
    if (itunesAlbumsRes?.results) {
      for (const item of itunesAlbumsRes.results) {
        const title = item.collectionName?.trim();
        const artist = item.artistName?.trim() || '';
        const rawArt = item.artworkUrl100 || '';
        const key = `${normalizeForComparison(title)}:::${normalizeForComparison(artist)}`;
        if (
          title &&
          !albumsMap.has(key) &&
          !isJunkMusicText(title, filterQuery) &&
          !isJunkMusicText(artist, filterQuery) &&
          !isTributeOrImpostorArtist(artist, filterQuery) &&
          !isUnrequestedJunkOrSlopTrack({ title, artist, album: title, query: filterQuery }) &&
          !isArtistNameStuffedImpostor(title, artist, 0, 0) &&
          !isFakeCompilationOrBootleg(title, artist, title, filterQuery) &&
          !isPlaylistOrCompilationAlbumServer(title, artist, title, filterQuery) &&
          !isLiveConcertAlbumServer(title, filterQuery) &&
          !isCompilationArtworkUrlServer(rawArt)
        ) {
          const artwork = normalizeServerArtworkUrl(rawArt);
          if (!artwork) continue;
          albumsMap.set(key, {
            id: `itunes-${item.collectionId}`,
            numericId: item.collectionId,
            provider: 'itunes',
            title: item.collectionName,
            artist: item.artistName,
            artistId: `itunes-${item.artistId}`,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : '',
            totalTracks: item.trackCount || 1,
            genre: item.primaryGenreName || 'Music',
          });
        }
      }
    }

    // 5. Process Tracks: Prioritize authentic studio releases (Deezer, iTunes, JioSaavn), collapse duplicates, and merge YouTube official videos
    const canonicalTracks: any[] = [];

    const addOrMergeTrack = (newTrack: any, isDefinitiveStudioTrack = false) => {
      const coreTitle = extractCoreSongTitle(newTrack.title);
      if (!coreTitle) return;
      newTrack.rank = normalizeEffectiveDeezerRank(newTrack.rank);

      if (
        isEmojiOrStylizedSpamCandidate(newTrack.title, newTrack.artist) ||
        isTributeOrImpostorArtist(newTrack.artist, filterQuery) ||
        isUnrequestedJunkOrSlopTrack({ title: newTrack.title, artist: newTrack.artist, album: newTrack.album, query: filterQuery }) ||
        isFakeCompilationOrBootleg(newTrack.title, newTrack.artist, newTrack.album, filterQuery)
      ) {
        return;
      }

      const existing = canonicalTracks.find((c) => areSameSongRecording(c, newTrack));
      if (existing) {
        for (const src of newTrack.availableSources || []) {
          if (!existing.availableSources.some((s: any) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
            existing.availableSources.push(src);
          }
        }
        const incomingArt = normalizeServerArtworkUrl(newTrack.highResArtworkUrl || newTrack.artworkUrl);
        const existingIsCanonArtistPre = matchesCanonicalOriginalArtist(existing.title, existing.artist, existing.album);
        const incomingIsCanonArtistPre = matchesCanonicalOriginalArtist(newTrack.title, newTrack.artist, newTrack.album);
        const incomingAlbUnreqFeat = hasUnrequestedFeatVariant(newTrack.album || '', filterQuery) && !incomingIsCanonArtistPre;
        const existingAlbUnreqFeat = hasUnrequestedFeatVariant(existing.album || '', filterQuery) && !existingIsCanonArtistPre;
        const incomingAlbIsValid = Boolean(
          newTrack.album &&
            (!incomingAlbUnreqFeat || existingAlbUnreqFeat) &&
            !isPlaylistOrCompilationAlbumServer(newTrack.album, newTrack.artist, newTrack.title, filterQuery) &&
            !isLiveConcertAlbumServer(newTrack.album, filterQuery)
        );
        const allowArtSwap = Boolean(incomingArt && shouldReplaceTrackArtworkServer(existing, newTrack, filterQuery));
        if (allowArtSwap && incomingArt) {
          existing.highResArtworkUrl = incomingArt;
          existing.artworkUrl = incomingArt;
          if (incomingAlbIsValid) {
            existing.album = newTrack.album;
            if (newTrack.albumId) existing.albumId = newTrack.albumId;
          }
        } else if (
          !incomingArt &&
          (isPlaylistOrCompilationAlbumServer(existing.album, existing.artist, existing.title, filterQuery) ||
            isCompilationArtworkUrlServer(existing.highResArtworkUrl || existing.artworkUrl))
        ) {
          existing.highResArtworkUrl = '';
          existing.artworkUrl = '';
          if (incomingAlbIsValid) {
            existing.album = newTrack.album;
            if (newTrack.albumId) existing.albumId = newTrack.albumId;
          }
        }
        const effNewRank = normalizeEffectiveDeezerRank(newTrack.rank);
        const effExRank = normalizeEffectiveDeezerRank(existing.rank);
        if (effNewRank > effExRank) {
          existing.rank = effNewRank;
        }
        const prevPlays = Number(existing.playCount || 0);
        if (newTrack.playCount && (!existing.playCount || newTrack.playCount > existing.playCount)) {
          existing.playCount = newTrack.playCount;
        }
        const existingIsCanon = matchesCanonicalOriginalArtist(existing.title, existing.artist, existing.album);
        const incomingIsCanon = matchesCanonicalOriginalArtist(newTrack.title, newTrack.artist, newTrack.album);
        const existingHasUnreqFeat = hasUnrequestedFeatVariant(existing.title, activeQuery);
        const incomingHasUnreqFeat = hasUnrequestedFeatVariant(newTrack.title, activeQuery);
        const incomingAddsRemixCredit = /\b(?:dj|chetas|lofi|slowed|reverb|mashup|remix|bootleg)\b/i.test(newTrack.artist || '');
        const canonicalListForTitle =
          CANONICAL_ORIGINAL_ARTISTS[cleanTitleForLookup(newTrack.title)] ||
          CANONICAL_ORIGINAL_ARTISTS[canonicalClassicTitleKey(newTrack.title)] ||
          [];
        const exArtNormLookup = cleanTitleForLookup(existing.artist || '');
        const newArtNormLookup = cleanTitleForLookup(newTrack.artist || '');
        const newDropsCanonicalArtist =
          canonicalListForTitle.length > 0 &&
          canonicalListForTitle.some((c) => exArtNormLookup.includes(c) && !newArtNormLookup.includes(c));
        if (existingHasUnreqFeat && !incomingHasUnreqFeat && !incomingAddsRemixCredit && !existingIsCanon) {
          existing.title = newTrack.title;
          if (!newDropsCanonicalArtist) {
            existing.artist = newTrack.artist;
          }
          if (incomingAlbIsValid && incomingArt && shouldReplaceTrackArtworkServer(existing, newTrack, filterQuery)) {
            existing.album = newTrack.album;
            if (newTrack.albumId) existing.albumId = newTrack.albumId;
            if (newTrack.releaseDate) existing.releaseDate = newTrack.releaseDate;
            existing.artworkUrl = incomingArt;
            existing.highResArtworkUrl = incomingArt;
          }
        } else {
          const existingExtraGuestCredits =
            !newDropsCanonicalArtist &&
            canonicalListForTitle.length > 0 &&
            incomingIsCanon &&
            newTrack.artist.split(',').length < existing.artist.split(',').length &&
            existing.artist
              .split(',')
              .map((p: string) => cleanTitleForLookup(p))
              .some((part: string) => part && !canonicalListForTitle.some((c) => part.includes(c)) && !normalizeForComparison(activeQuery).includes(part));
          const incomingDominatesPlays =
            ((newTrack.playCount || 0) >= 500_000 && (newTrack.playCount || 0) >= Math.max(1, prevPlays) * 10) ||
            (effNewRank >= 250_000 && prevPlays < 10_000 && effExRank < 50_000 && !existingIsCanon);
          const incomingCleanerCanonArtist =
            existingIsCanon &&
            incomingIsCanon &&
            Boolean(newTrack.artist) &&
            /[\[\]]|\bamv\b/i.test(existing.artist || '') &&
            !/[\[\]]|\bamv\b/i.test(newTrack.artist || '');
          if (
            !incomingHasUnreqFeat &&
            ((incomingIsCanon && !existingIsCanon) ||
              incomingDominatesPlays ||
              existingExtraGuestCredits ||
              incomingCleanerCanonArtist ||
              (isDefinitiveStudioTrack &&
                newTrack.artist &&
                newTrack.artist !== 'Unknown Artist' &&
                (/t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|pop stars|creation|upload/i.test(existing.artist) || existing.artist.length < 5)))
          ) {
            existing.artist = newTrack.artist;
            if (incomingDominatesPlays && newTrack.title) {
              existing.title = newTrack.title;
            }
            if (
              incomingAlbIsValid &&
              incomingArt &&
              (shouldReplaceTrackArtworkServer(existing, newTrack, filterQuery) ||
                (incomingDominatesPlays && !matchesCanonicalAlbumAnchor(existing.title || '', existing.artist || '', existing.album || '')))
            ) {
              existing.album = newTrack.album;
              existing.artworkUrl = incomingArt;
              existing.highResArtworkUrl = incomingArt;
            }
          }
        }
      } else {
        canonicalTracks.push(newTrack);
      }
    };

    // A. JioSaavn
    if (saavnSongsRes?.results) {
      for (const item of saavnSongsRes.results) {
        if (!item || !item.title) continue;
        if (isUnrequestedInstrumentalSaavnItem(item, filterQuery)) continue;
        const { title, artist, album } = extractSaavnTrackMetadata(item);
        const plays = item.play_count ? parseInt(item.play_count, 10) : 0;

        if (
          isJunkMusicText(title, filterQuery, artist) ||
          isJunkMusicText(artist, filterQuery) ||
          isJunkMusicText(album, filterQuery, artist) ||
          isUnrequestedJunkOrSlopTrack({ title, artist, album, query: filterQuery }) ||
          isFakeCompilationOrBootleg(title, artist, album, filterQuery) ||
          isArtistNameStuffedImpostor(title, artist, plays, 0, filterQuery)
        ) {
          continue;
        }

        if (
          categorySpec?.strictDevotional &&
          !/\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|gayatri|hanuman|bajrang|ganesh|ganpati|shiva?|shankara?|shambhu|mahadev|bhole|bholenath|bhandari|krishna|kanha|radha|radhe|shyam|govind|gopal|keshav|achyutam|raghupati|ram|raam|siya|durga|devi|ambey|maiya|vaishno|sherawali|lakshmi|saraswati|sai\s+baba|narayan|namah|namo\s+namo|devotional|bhakti|har\s+har)\b/i.test(
            `${title} ${album || ''} ${artist}`
          )
        ) {
          continue;
        }
        const artwork = normalizeServerArtworkUrl(item.image || '');

        let directStreamUrl = '';
        if (item.more_info?.encrypted_media_url) {
          directStreamUrl = decryptSaavnUrl(item.more_info.encrypted_media_url);
        }

        const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}${directStreamUrl ? `&streamUrl=${encodeURIComponent(directStreamUrl)}` : ''}`;
        const downloadUrl = `/api/download?type=audio&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}`;
        const duration = item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210;

        addOrMergeTrack(
          {
            id: `saavn-${item.id}`,
            title,
            artist,
            album,
            durationSeconds: duration,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            releaseDate: item.year ? String(item.year) : undefined,
            genre: categorySpec?.genreTag || (item.language ? item.language.toUpperCase() : 'Indian Music'),
            language: item.language,
            primarySource: 'saavn',
            playbackType: 'full',
            hasOfficialVideo: true,
            playCount: plays || undefined,
            availableSources: [
              {
                provider: 'saavn',
                providerTrackId: String(item.id),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl,
              },
            ],
          },
          true
        );

        // Register performer name WITHOUT attaching song artwork (artist portraits are resolved separately)
        if (artist && artist !== 'Unknown Artist') {
          for (const cleanArtistName of splitArtistCreditsPreservingDuos(artist)) {
            if (cleanArtistName.length >= 2 && !isCorporateOrMovieArtistNoise(cleanArtistName, title, album)) {
              mergeArtistEntry({
                id: `saavn-artist-${encodeURIComponent(cleanArtistName.toLowerCase())}`,
                name: cleanArtistName,
                imageUrl: '',
                genre: item.language || 'Music',
                verified: true,
              });
            }
          }
        }
      }
    }

    // B. Deezer
    if (deezerTracksRes?.data) {
      for (const item of deezerTracksRes.data) {
        if (!item.title || !item.preview) continue;
        const albumTitle = item.album?.title || '';
        const dzArtist = item.artist?.name || '';
        const dzRank = normalizeEffectiveDeezerRank(item.rank);
        if (
          isJunkMusicText(item.title, filterQuery, dzArtist) ||
          isJunkMusicText(dzArtist, filterQuery) ||
          isJunkMusicText(albumTitle, filterQuery, dzArtist) ||
          isUnrequestedJunkOrSlopTrack({ title: item.title, artist: dzArtist, album: albumTitle, query: filterQuery }) ||
          isFakeCompilationOrBootleg(item.title, dzArtist, albumTitle, filterQuery) ||
          isArtistNameStuffedImpostor(item.title, dzArtist, 0, dzRank, filterQuery)
        ) {
          continue;
        }

        const artwork = normalizeServerArtworkUrl(
          item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium || ''
        );
        const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(dzArtist)}`;
        const fullDownloadUrl = `/api/download?type=audio&title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(dzArtist)}`;

        addOrMergeTrack(
          {
            id: `deezer-${item.id}`,
            title: item.title,
            artist: dzArtist || 'Unknown Artist',
            artistId: item.artist?.id ? `deezer-${item.artist.id}` : '',
            album: albumTitle,
            albumId: item.album?.id ? `deezer-${item.album.id}` : '',
            durationSeconds: item.duration || 210,
            rank: dzRank,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            genre: categorySpec?.genreTag || 'Music',
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(item.id),
                streamUrl: fullStreamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: fullDownloadUrl,
              },
            ],
          },
          true
        );
      }
    }

    // C. iTunes
    if (itunesTracksRes?.results) {
      for (const item of itunesTracksRes.results) {
        if (!item.trackName) continue;
        if (
          isJunkMusicText(item.trackName, filterQuery, item.artistName) ||
          isJunkMusicText(item.artistName, filterQuery) ||
          isJunkMusicText(item.collectionName || '', filterQuery, item.artistName) ||
          isUnrequestedJunkOrSlopTrack({ title: item.trackName, artist: item.artistName, album: item.collectionName, query: filterQuery }) ||
          isFakeCompilationOrBootleg(item.trackName, item.artistName, item.collectionName, filterQuery) ||
          isArtistNameStuffedImpostor(item.trackName, item.artistName, 0, 0, filterQuery)
        ) {
          continue;
        }

        const artwork = normalizeServerArtworkUrl(item.artworkUrl100 || '');
        const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(item.artistName || '')}`;
        const fullDownloadUrl = `/api/download?type=audio&title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(item.artistName || '')}`;

        addOrMergeTrack(
          {
            id: `itunes-${item.trackId}`,
            title: item.trackName,
            artist: item.artistName,
            artistId: `itunes-${item.artistId}`,
            album: item.collectionName,
            albumId: `itunes-${item.collectionId}`,
            durationSeconds: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : undefined,
            genre: categorySpec?.genreTag || item.primaryGenreName,
            primarySource: 'itunes',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'itunes',
                providerTrackId: String(item.trackId),
                streamUrl: fullStreamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: fullDownloadUrl,
              },
            ],
          },
          true
        );
      }
    }

    // C2. Auto-detect unlisted movie / multi-track OST albums and hydrate full soundtrack tracks
    if (!isCategorySearch && !movieOstResult && !hasArtistCuePhrase && movieCleanNorm.length >= 3) {
      const movieCheckLookupPre = cleanTitleForLookup(movieCleanQuery || activeQuery);
      const hasPopularExactArtist = (deezerArtistsRes?.data || []).some(
        (a: any) => normalizeForComparison(a?.name || '') === movieCleanNorm && (a?.nb_fan || 0) >= 50000
      );
      const matchingAlbumEntry = Array.from(albumsMap.values()).find((alb: any) => {
        if ((alb?.totalTracks || 0) < 4) return false;
        const strippedAlb = String(alb.title || '').replace(
          /\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack\s*from\s*the\s*motion\s*picture|motion\s*picture\s*soundtrack|soundtrack|ost)\b/gi,
          ''
        );
        const albLookup = cleanTitleForLookup(strippedAlb);
        const albNorm = normalizeForComparison(strippedAlb);
        const isOstTitle = /\b(?:original\s*motion\s*picture|soundtrack|ost)\b/i.test(alb.title || '');
        const titleMatches =
          (movieCheckLookupPre && albLookup === movieCheckLookupPre) ||
          albNorm === movieCleanNorm ||
          (isOstTitle && phraseTokenCoverage(movieCleanNorm, albNorm) >= 0.85);
        return titleMatches;
      });
      const existingAlbTrackCount = canonicalTracks.filter((tr) => {
        const albN = normalizeForComparison(tr.album || '');
        return albN && (albN === movieCleanNorm || phraseTokenCoverage(movieCleanNorm, albN) >= 0.8);
      }).length;
      if (matchingAlbumEntry && !hasPopularExactArtist && existingAlbTrackCount < 6) {
        movieOstResult = await fetchMovieSoundtrackTracks(movieCleanQuery || activeQuery, 16).catch(() => null);
      }
    }

    if (movieOstResult?.tracks?.length) {
      for (const ostTrack of movieOstResult.tracks) {
        addOrMergeTrack(ostTrack, true);
        if (ostTrack.artist && ostTrack.artist !== 'Unknown Artist') {
          for (const cleanArtistName of splitArtistCreditsPreservingDuos(ostTrack.artist)) {
            if (cleanArtistName.length >= 2 && !isCorporateOrMovieArtistNoise(cleanArtistName, ostTrack.title, ostTrack.album)) {
              mergeArtistEntry({
                id: `ost-artist-${encodeURIComponent(cleanArtistName.toLowerCase())}`,
                name: cleanArtistName,
                imageUrl: '',
                genre: ostTrack.language || 'Music',
                verified: true,
              });
            }
          }
        }
      }
    }

    // D. Merge YouTube Official Videos & Surfacing Explicit Crossovers ("sajan sajan x batman")
    const qLower = normalizeForComparison(activeQuery);
    const qRawNorm = normalizeForComparison(rawQuery);
    if (crossoverOps && ytCrossoverRawHits.length > 0) {
      for (const hit of ytCrossoverRawHits) {
        if (isEmojiOrStylizedSpamCandidate(hit.rawTitle, hit.channel)) continue;
        if (isJunkMusicText(hit.rawTitle, activeQuery)) continue;
        const cleaned = cleanCrossoverTitleAndArtist(hit.rawTitle, hit.channel);
        if (isJunkMusicText(cleaned.title, activeQuery)) continue;
        const comb = normalizeForComparison(`${hit.rawTitle} ${hit.channel}`);
        if (
          phraseTokenCoverage(crossoverOps.left, comb) >= 0.72 &&
          phraseTokenCoverage(crossoverOps.right, comb) >= 0.72 &&
          !canonicalTracks.some((c) => c.youtubeVideoId === hit.videoId || areSameSongRecording(c, cleaned as any))
        ) {
          const ytThumb = `https://i.ytimg.com/vi/${hit.videoId}/hqdefault.jpg`;
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(cleaned.title)}&artist=${encodeURIComponent(cleaned.artist)}&youtubeId=${encodeURIComponent(hit.videoId)}`;
          const downloadUrl = `/api/download?type=audio&title=${encodeURIComponent(cleaned.title)}&artist=${encodeURIComponent(cleaned.artist)}&youtubeId=${encodeURIComponent(hit.videoId)}`;
          canonicalTracks.push({
            id: `youtube-${hit.videoId}`,
            title: cleaned.title,
            artist: cleaned.artist,
            album: 'Viral Crossover',
            durationSeconds: hit.durationSeconds || 180,
            artworkUrl: ytThumb,
            highResArtworkUrl: ytThumb,
            genre: 'Crossover',
            views: hit.views,
            ytViews: hit.viewCount,
            youtubeVideoId: hit.videoId,
            hasOfficialVideo: true,
            primarySource: 'youtube',
            playbackType: 'full',
            availableSources: [
              {
                provider: 'youtube',
                providerTrackId: hit.videoId,
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl,
              },
            ],
          });
        }
      }
    }

    for (const ytv of ytVideos) {
      const existing = canonicalTracks.find((c) => areSameSongRecording(c, ytv));
      if (existing) {
        const regVid = findRegistryVideoId(existing.title, existing.artist);
        const verifiedYtId = regVid || (scoreYouTubeCandidate(ytv, existing.title, existing.artist) >= 200 ? ytv.youtubeVideoId : null);
        if (verifiedYtId) {
          existing.youtubeVideoId = verifiedYtId;
          existing.views = ytv.views;
          existing.hasOfficialVideo = true;
          if (!existing.availableSources.some((s: any) => s.provider === 'youtube')) {
            existing.availableSources.push(ytv.availableSources[0]);
          }
        }
        if (
          (/unknown|official artist/i.test(existing.artist) || existing.artist.length < 5) &&
          ytv.artist &&
          !/t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official/i.test(ytv.artist)
        ) {
          existing.artist = ytv.artist;
        }
      } else if (
        canonicalTracks.length < 3 ||
        Boolean(crossoverOps) ||
        /\b(?:official\s+video|music\s+video|video\s+song)\b/i.test(rawQuery)
      ) {
        const coreT = extractCoreSongTitle(ytv.title);
        const cov = Math.max(
          phraseTokenCoverage(qLower, coreT),
          rawDiffersFromActive ? phraseTokenCoverage(qRawNorm, coreT) : 0
        );
        if (
          coreT &&
          !isPlaylistOrCompilationAlbumServer(ytv.title, ytv.artist, ytv.title, activeQuery) &&
          !isFakeCompilationOrBootleg(ytv.title, ytv.artist, ytv.album || '', activeQuery) &&
          !isCorporateOrMovieArtistNoise(ytv.artist, ytv.title) &&
          ytv.artist !== 'Official Artist' &&
          cleanTitleForLookup(ytv.title) !== cleanTitleForLookup(ytv.artist) &&
          (coreT.includes(qLower) || qLower.includes(coreT) || cov >= 0.7) &&
          scoreYouTubeCandidate(ytv, ytv.title, ytv.artist) >= 180
        ) {
          const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(ytv.title)}&artist=${encodeURIComponent(ytv.artist)}${ytv.youtubeVideoId ? `&youtubeId=${encodeURIComponent(ytv.youtubeVideoId)}` : ''}`;
          canonicalTracks.push({
            ...ytv,
            availableSources: [
              ...ytv.availableSources,
              {
                provider: 'saavn',
                providerTrackId: ytv.youtubeVideoId,
                streamUrl: fullStreamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(ytv.title)}&artist=${encodeURIComponent(ytv.artist)}`,
              },
            ],
          });
        }
      }
    }

    // Rank tracks with phonetic + typo tolerance, query artist-intent guard, and multi-provider consensus
    const qAllow = parseQueryEditAllowances(filterQuery);
    const qTokens = qLower.split(/\s+/).filter((w) => w.length >= 2);
    const qPhonetic = phoneticNormalizePhrase(activeQuery);
    const movieCheckNorm = movieCleanNorm || qLower;
    const movieCheckLookup = cleanTitleForLookup(movieCleanQuery || activeQuery);
    const movieCheckTokens = movieCheckNorm.split(/\s+/).filter((w) => w.length >= 2);
    const qResolvedAliasKey = resolveCanonicalClassicTitleKey(baseQueryForLookup);
    const qActiveAliasKey = resolveCanonicalClassicTitleKey(activeQuery);
    const hasExactOriginalInPool =
      !isCategorySearch &&
      canonicalTracks.some((cand) => {
        if (!cand?.title) return false;
        if (extractTrackVariantTag(cand.title) && !qAllow.allowAnyVariant) return false;
        if (isTributeOrImpostorArtist(cand.artist, filterQuery)) return false;
        if (isUnrequestedJunkOrSlopTrack({ title: cand.title, artist: cand.artist, album: cand.album, query: filterQuery })) return false;
        const cCore = extractCoreSongTitle(cand.title);
        const cAlias = resolveCanonicalClassicTitleKey(cand.title);
        const isExact = Boolean(
          areTitleEquivalent(cCore, qLower) ||
            (qRawNorm && areTitleEquivalent(cCore, qRawNorm)) ||
            (qResolvedAliasKey && cAlias && cAlias === qResolvedAliasKey) ||
            (qActiveAliasKey && cAlias && cAlias === qActiveAliasKey)
        );
        if (!isExact) return false;
        const cRank = normalizeEffectiveDeezerRank(cand.rank);
        const cSources = new Set((cand.availableSources || []).map((s: any) => s.provider)).size;
        return (
          matchesCanonicalOriginalArtist(cand.title, cand.artist, cand.album) ||
          Boolean(findRegistryVideoId(cand.title, cand.artist)) ||
          (cand.playCount || 0) >= 100_000 ||
          cRank >= 150_000 ||
          cSources >= 2
        );
      });

    const scoredTracks = canonicalTracks.map((track, idx) => {
      const aTitle = normalizeForComparison(track.title || '');
      const aArtist = normalizeForComparison(track.artist || '');
      const aCore = extractCoreSongTitle(track.title);
      const aLookup = cleanTitleForLookup(track.title);
      const qLookup = cleanTitleForLookup(activeQuery);
      const aNormArtist = normalizeForComparison(track.artist);
      const aPhoneticCore = phoneticNormalizePhrase(aCore);
      const aPhoneticCombined = phoneticNormalizePhrase(`${aCore} ${aNormArtist}`);
      const aAlbumNorm = normalizeForComparison(track.album || '');
      const aAlbumLookup = cleanTitleForLookup(
        String(track.album || '').replace(
          /\b(?:original\s*motion\s*picture\s*soundtrack|soundtrack\s*from\s*the\s*motion\s*picture|motion\s*picture\s*soundtrack|soundtrack|ost)\b/gi,
          ''
        )
      );
      const albumCov = aAlbumNorm && movieCheckNorm ? phraseTokenCoverage(movieCheckNorm, aAlbumNorm) : 0;
      const isSingleRepackageAlbum = /\b(?:single|ep|remix|deluxe)\b|\b(?:feat|ft|featuring|with)\.?(?:\s|$)/i.test(String(track.album || ''));
      const aAlbumCore = extractCoreSongTitle(track.album || '');
      const isInHydratedOst = Boolean(movieOstResult?.tracks?.some((ot: any) => ot.id === track.id || areSameSongRecording(ot, track)));
      const isSelfTitledAlbum = Boolean(
        aAlbumNorm && aCore && (aAlbumNorm === aCore || (aAlbumCore && aAlbumCore === aCore) || (aLookup && aAlbumLookup === aLookup))
      );
      const isMovieAlbumMatch = Boolean(
        isInHydratedOst ||
          (aAlbumNorm &&
            !isSingleRepackageAlbum &&
            !isSelfTitledAlbum &&
            !isPlaylistOrCompilationAlbumServer(track.album, track.artist, track.title, filterQuery) &&
            (aAlbumNorm === movieCheckNorm ||
              (movieCheckLookup && aAlbumLookup === movieCheckLookup) ||
              (movieCheckTokens.length >= 2 && albumCov >= 0.72)))
      );
      const effDzRank = normalizeEffectiveDeezerRank(track.rank);
      const varTag = extractTrackVariantTag(track.title || '');
      const hasReg = Boolean(findRegistryVideoId(track.title, track.artist));
      const isCanonArtist = matchesCanonicalOriginalArtist(track.title, track.artist, track.album);
      const aCoreWordCount = aCore ? aCore.split(' ').filter(Boolean).length : 0;
      const aArtistWordCount = aNormArtist ? aNormArtist.split(' ').filter(Boolean).length : 0;
      const isSelfTitledSpamTrack =
        !isCategorySearch &&
        !explicitCrossoverOrEdit &&
        aCore.length >= 4 &&
        (areTitleEquivalent(aCore, aNormArtist) ||
          (aCore.length >= 6 &&
            aCoreWordCount >= 2 &&
            aArtistWordCount <= aCoreWordCount + 2 &&
            phraseTokenCoverage(aCore, aNormArtist) >= 0.9)) &&
        (track.playCount || 0) < 100_000 &&
        effDzRank < 250_000 &&
        !isCanonArtist &&
        !hasReg;
      let score = 0;

      if (isCategorySearch) {
        score += Math.max(100, 1200 - idx * 25);
        if (aCore === qLower && !(track.playCount > 100000 || track.rank > 500000)) {
          score -= 1800;
        }
      } else {
        // 1. Dual intent + fuzzy/phonetic matching across BOTH title & artist (handles "arjit sing kesriya", "Kalyani with shreya gosal hindi version")
        const titleCov = Math.max(phraseTokenCoverage(qLower, aCore), rawDiffersFromActive ? phraseTokenCoverage(qRawNorm, aCore) : 0);
        const combinedCov = Math.max(
          phraseTokenCoverage(qLower, `${aCore} ${aNormArtist}`),
          rawDiffersFromActive ? phraseTokenCoverage(qRawNorm, `${aCore} ${aNormArtist}`) : 0
        );
        const aPrimaryArtist = normalizeForComparison(String(track.artist || '').split(/[,&]/)[0] || '');
        const artistCovInQuery = Math.max(
          phraseTokenCoverage(aNormArtist, qLower),
          aPrimaryArtist ? phraseTokenCoverage(aPrimaryArtist, qLower) : 0
        );
        const songCovInQuery = Math.max(
          phraseTokenCoverage(aCore, qLower),
          coreCatalogNorm ? phraseTokenCoverage(aCore, coreCatalogNorm) : 0
        );
        const curMatchesNamedArtistComp = Boolean(track.artist && queryExplicitlyNamesArtist(filterQuery, track.artist, aCore));
        const allowNamedStudioEditionComp = shouldAllowStudioRemixEdition(track.title || '', track.artist || '', track.album || '', filterQuery, track.playCount || 0);

        if (!isSelfTitledSpamTrack) {
          if (aCore && curMatchesNamedArtistComp && songCovInQuery >= 0.85) {
            score += 3600;
            if (allowNamedStudioEditionComp) score += 1400;
          } else if (aCore && aNormArtist && songCovInQuery >= 0.72 && artistCovInQuery >= 0.7) {
            score += 2900;
            if (songCovInQuery >= 0.92) score += 1100;
          } else if (combinedCov >= 0.9 && titleCov >= 0.45 && artistCovInQuery >= 0.5) {
            score += 2400;
            if (songCovInQuery >= 0.92) score += 900;
          }
        }

        // 2. Exact / Stylized Lookup ("FE!N"=="fein") / Leading-"The" ("spectre"=="The Spectre") / Canonical Alias ("zara zara bahekta hai"=="Zara Zara") / Phonetic
        const qAliasKey = qResolvedAliasKey || qActiveAliasKey;
        const aAliasKey = resolveCanonicalClassicTitleKey(track.title || '');
        const matchedCanonicalAlias = Boolean(qAliasKey && aAliasKey && aAliasKey === qAliasKey);
        const isExactTitleMatchComp = Boolean(
          areTitleEquivalent(aCore, qLower) ||
            areTitleEquivalent(aTitle, qLower) ||
            (qLookup && areTitleEquivalent(aLookup, qLookup)) ||
            (qRawNorm && areTitleEquivalent(aCore, qRawNorm)) ||
            matchedCanonicalAlias
        );
        if (isExactTitleMatchComp) {
          score += 3200;
          if (hasExactOriginalInPool && !varTag) {
            score += 2200;
          }
          if (matchedCanonicalAlias && isCanonArtist) {
            score += 1400;
          }
        } else if (aPhoneticCore && qPhonetic && aPhoneticCore === qPhonetic) {
          score += 3100;
          if (hasExactOriginalInPool && !varTag) {
            score += 1400;
          }
        } else if (
          (qLower.length >= 4 && aCore.startsWith(`${qLower} `)) ||
          (qRawNorm && qRawNorm.length >= 4 && aCore.startsWith(`${qRawNorm} `))
        ) {
          score += 2000;
        } else if (
          aCore.length >= 4 &&
          (qLower.startsWith(`${aCore} `) || (aPhoneticCore && aPhoneticCore.length >= 4 && qPhonetic.startsWith(`${aPhoneticCore} `)))
        ) {
          score += 1700;
        } else if (qLower.length >= 4 && aTitle.startsWith(`${qLower} `)) {
          score += 1500;
        } else if (qLower.length >= 4 && hasWholeWordToken(aCore, qLower)) {
          score += 1200;
        } else if (qLower.length >= 4 && hasWholeWordToken(aTitle, qLower)) {
          score += 800;
        } else if (aPhoneticCombined === qPhonetic) {
          score += 2400;
        }

        // Crossover operand boost / penalty ("sajan sajan x batman")
        if (crossoverOps) {
          const combNorm = `${aCore} ${aNormArtist}`.trim();
          const leftCov = phraseTokenCoverage(crossoverOps.left, combNorm);
          const rightCov = phraseTokenCoverage(crossoverOps.right, combNorm);
          if (leftCov >= 0.72 && rightCov >= 0.72) {
            score += 4200 + (track.ytViews ? Math.min(1000, Math.floor(Math.log10(Math.max(1000, track.ytViews)) * 120)) : 0);
          } else {
            score -= 2200;
          }
        }

        // 3. Exact & Fuzzy Artist Match
        if (!isSelfTitledSpamTrack) {
          if (aNormArtist === qLower || aArtist === qLower || wordFuzzySimilarity(aNormArtist, qLower) >= 0.92) {
            score += 1100;
          } else if (aNormArtist.includes(qLower) || (aNormArtist.length >= 4 && phraseTokenCoverage(aNormArtist, qLower) >= 0.85)) {
            score += 550;
          }
        }

        // 4. Fuzzy & Phonetic Token Coverage across title + artist
        let matchedTitleScore = 0;
        let unmatchedNonTitleTokens = 0;
        for (const token of qTokens) {
          const bestTitleSim = Math.max(
            0,
            ...aCore.split(' ').filter(Boolean).map((ct) => wordFuzzySimilarity(token, ct))
          );
          const bestArtSim = Math.max(
            0,
            ...aNormArtist.split(' ').filter(Boolean).map((at) => wordFuzzySimilarity(token, at))
          );
          if (bestTitleSim >= 0.72) {
            matchedTitleScore += bestTitleSim;
            score += Math.round(160 * bestTitleSim);
          } else if (bestArtSim >= 0.72) {
            score += Math.round(120 * bestArtSim);
          } else {
            unmatchedNonTitleTokens++;
          }
        }

        if (isMovieAlbumMatch && (!hasExactOriginalInPool || explicitMovieIntent || isExactTitleMatchComp)) {
          score += movieOstResult && movieOstResult.tracks.length >= 4 ? 3350 : 2100;
        }

        if (qTokens.length > 0) {
          const titleRatio = matchedTitleScore / qTokens.length;
          if (titleRatio >= 0.95) score += 900;
          else if (titleRatio >= 0.5) score += 450;
          if (combinedCov >= 0.85) score += 950;
          // Penalize soundalikes when user also typed an artist name that completely misses this track
          if (qTokens.length >= 2 && unmatchedNonTitleTokens > 0 && titleRatio < 0.75 && !isMovieAlbumMatch && !matchedCanonicalAlias) {
            score -= unmatchedNonTitleTokens * 450;
          }
          // Strong dual song+artist mismatch guard ("badboy badshah" -> penalize "Bad boy | Marwa Loud" & "BADBOY | Prem Dhillon")
          if (
            !crossoverOps &&
            !explicitMovieIntent &&
            !isMovieAlbumMatch &&
            !matchedCanonicalAlias &&
            !areSpacelessEqual(aCore, qLower) &&
            qTokens.length >= 2 &&
            titleCov < 0.85 &&
            songCovInQuery >= 0.72 &&
            artistCovInQuery === 0
          ) {
            score -= 2600;
          }
        }

        // Short-query titleless minor-match crush ("dilruba" -> demote unrelated title only matching artist name)
        if (
          !explicitMovieIntent &&
          !explicitCrossoverOrEdit &&
          qTokens.length <= 2 &&
          titleCov === 0 &&
          songCovInQuery === 0 &&
          !areSpacelessEqual(aCore, qLower) &&
          artistCovInQuery >= 0.5 &&
          canonicalTracks.some((other) => {
            if (other === track) return false;
            const oCore = extractCoreSongTitle(other.title || '');
            return Boolean(oCore && (oCore === qLower || areSpacelessEqual(oCore, qLower)));
          })
        ) {
          score -= 2800;
        }
      }

      const isSeoLyricSpam =
        !isCategorySearch &&
        !isMovieAlbumMatch &&
        !crossoverOps &&
        (track.playCount || 0) < 1000 &&
        effDzRank < 50_000 &&
        !hasReg &&
        !isCanonArtist &&
        aCore.split(' ').filter(Boolean).length >= 7;

      const allowNamedStudioEdition = shouldAllowStudioRemixEdition(track.title || '', track.artist || '', track.album || '', filterQuery, track.playCount || 0);
      const curMatchesNamedArtist = Boolean(track.artist && queryExplicitlyNamesArtist(filterQuery, track.artist, aCore));

      const isHardJunk =
        isSeoLyricSpam ||
        isSelfTitledSpamTrack ||
        isJunkMusicText(track.title, filterQuery, track.artist) ||
        isJunkMusicText(track.artist, filterQuery) ||
        isJunkMusicText(track.album || '', filterQuery, track.artist) ||
        isTributeOrImpostorArtist(track.artist, filterQuery) ||
        isSeoArtistSongsTitleSpam(track.title, track.artist, filterQuery, track.album) ||
        isUnrequestedJunkOrSlopTrack({ title: track.title, artist: track.artist, album: track.album, query: filterQuery, playCount: track.playCount }) ||
        isFakeCompilationOrBootleg(track.title, track.artist, track.album, filterQuery) ||
        isArtistNameStuffedImpostor(track.title, track.artist, track.playCount || 0, effDzRank, filterQuery) ||
        (!isCanonArtist && !hasReg && (track.durationSeconds || 0) > 0 && (track.durationSeconds || 0) < 75);
      if (isHardJunk) {
        score -= 3600;
      }

      const remakeExclusionRe = isCanonicalClassicTitle(track.title || '')
        ? REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE
        : PURE_COVER_BAND_OR_ALBUM_RE;
      if (
        !isCanonArtist &&
        remakeExclusionRe.test(`${track.artist || ''} ${track.album || ''}`) &&
        !remakeExclusionRe.test(filterQuery)
      ) {
        score -= 2400;
      }

      if (
        varTag &&
        !allowNamedStudioEdition &&
        !curMatchesNamedArtist &&
        !qAllow.allowAnyVariant &&
        !(explicitCrossoverOrEdit && (varTag === 'remix' || varTag === 'lofi-speed'))
      ) {
        score -= 2600;
      }

      // Heavily prefer authentic movie OST / studio albums over playlist/compilation/remaster bootleg repackagings
      const isCompilationOrPlaylistAlbum =
        isPlaylistOrCompilationAlbumServer(track.album, track.artist, track.title, filterQuery) ||
        isCompilationArtworkUrlServer(track.highResArtworkUrl || track.artworkUrl);
      if (isCompilationOrPlaylistAlbum) {
        score -= 1500;
      } else if (isLiveConcertAlbumServer(track.album, filterQuery)) {
        score -= 650;
      } else if (track.album) {
        score += 350;
        if (
          /\b(?:202[3-9]\s+remaster(?:ed)?|remaster(?:ed)?\s+202[3-9])\b/i.test(String(track.album)) &&
          !/\bremaster/i.test(activeQuery)
        ) {
          score -= 1200;
        }
        if (matchesCanonicalAlbumAnchor(track.title || '', track.artist || '', String(track.album))) {
          score += 650;
        }
        if (
          /\b(?:original\s+motion\s+picture\s+soundtrack|motion\s+picture\s+soundtrack|soundtrack)\b/i.test(String(track.album)) &&
          !isGenericMoodSoundtrackAlbum(String(track.album))
        ) {
          score += 550;
        }
        const fromMatch = String(track.title || '').match(/[\(\[]\s*from\s+["'‘“]+([^"'\”\)\]]{3,})["'’”]*\s*[\)\]]/i);
        if (fromMatch && String(track.album).toLowerCase().includes(fromMatch[1].toLowerCase().trim())) {
          score += 450;
        }
      }

      // Multi-provider consensus bonus (real studio releases confirmed by 2+ services)
      const providerCount = new Set((track.availableSources || []).map((s: any) => s.provider)).size;
      if (providerCount >= 3) score += 750;
      else if (providerCount >= 2) score += 450;

      // Demote SEO-keyword-stuffed impostor uploads & low-play amateur soundalikes
      if (!isCategorySearch && !isMovieAlbumMatch && qTokens.length >= 2) {
        const artistCovInQ = phraseTokenCoverage(aNormArtist, qLower);
        if (artistCovInQ === 0 && aCore.split(' ').length >= 2 && phraseTokenCoverage(aCore, qLower) >= 0.85) {
          if (providerCount <= 1 && (track.playCount || 0) < 50000 && effDzRank < 350000 && !hasReg) {
            score -= 2600;
          }
        }
        if (
          providerCount <= 2 &&
          effDzRank < 250000 &&
          (track.playCount || 0) < 50000 &&
          !hasReg &&
          /imagine dragons|arijit singh|the weeknd|taylor swift|diljit dosanjh|ed sheeran|dua lipa/i.test(aCore)
        ) {
          score -= 2600;
        }
      }

      if (
        !isCategorySearch &&
        !isMovieAlbumMatch &&
        providerCount <= 1 &&
        !hasReg &&
        !isCanonArtist &&
        (track.playCount || 0) < 40000 &&
        effDzRank < 250000
      ) {
        score -= 700;
      }

      // Penalize self-titled spam ("Thunderstruck | Thunderstruck [p:0]")
      if (
        !isCategorySearch &&
        !explicitCrossoverOrEdit &&
        aCore.length >= 4 &&
        areTitleEquivalent(aCore, aNormArtist) &&
        (track.playCount || 0) < 100_000 &&
        effDzRank < 250_000 &&
        !isCanonArtist &&
        !hasReg
      ) {
        score -= 2800;
      }

      // Penalize unrequested guest-remix "(with Justin Bieber)" / "(feat. ZAYN)" variants when solo query matches
      if (hasUnrequestedFeatVariant(track.title || '', rawQuery)) {
        score -= (track.playCount || 0) === 0 ? 1100 : 650;
      }

      // Suppress near-typo, first-name soundalike, and lower-tier same-title covers when a dominant canonical studio original exists
      const aAliasComp = resolveCanonicalClassicTitleKey(track.title || '');
      const hasStrongSameTitleCanonical = canonicalTracks.some((other) => {
        if (other === track) return false;
        const oLookup = cleanTitleForLookup(other.title || '');
        const oAliasComp = resolveCanonicalClassicTitleKey(other.title || '');
        const sameTitleOrAlias = Boolean(
          (oLookup && aLookup && areTitleEquivalent(oLookup, aLookup)) ||
            (oAliasComp && aAliasComp && oAliasComp === aAliasComp)
        );
        if (!sameTitleOrAlias) return false;
        const oArtist = normalizeForComparison(other.artist || '');
        const aArt = normalizeForComparison(track.artist || '');
        if (!oArtist || !aArt || oArtist === aArt) return false;
        const oEffRank = normalizeEffectiveDeezerRank(other.rank);
        const oPlays = other.playCount || 0;
        const otherStrength = oPlays + oEffRank;
        const curStrength = (track.playCount || 0) + effDzRank;
        const personCheck = artistsShareVerifiedPerson(other.artist || '', track.artist || '');
        const otherSourcesCount = new Set((other.availableSources || []).map((s: any) => s.provider)).size;
        const otherMatchesCanonOrig = matchesCanonicalOriginalArtist(other.title, other.artist, other.album);
        if (
          shouldSuppressSameTitleCoverTrack({
            candidate: {
              coreTitle: aCore,
              artist: track.artist || '',
              album: track.album,
              playCount: track.playCount || 0,
              effRank: effDzRank,
              sourceCount: providerCount,
              isCanonical: isCanonArtist,
              hasRegistry: hasReg,
              variantTag: varTag,
            },
            other: {
              coreTitle: extractCoreSongTitle(other.title || ''),
              artist: other.artist || '',
              album: other.album,
              playCount: oPlays,
              effRank: oEffRank,
              sourceCount: otherSourcesCount,
              isCanonical: otherMatchesCanonOrig,
              hasRegistry: Boolean(findRegistryVideoId(other.title, other.artist)),
              variantTag: extractTrackVariantTag(other.title || ''),
            },
            query: filterQuery,
            isFirstNameSoundalikeMismatch: personCheck.isFirstNameSoundalikeMismatch,
            personMatched: personCheck.matched,
          })
        ) {
          return true;
        }
        return (
          !isCanonArtist &&
          !hasReg &&
          otherStrength > curStrength * 4 &&
          Math.min(oArtist.length, aArt.length) >= 5 &&
          damerauLevenshtein(oArtist, aArt) <= 2
        );
      });
      if (hasStrongSameTitleCanonical) {
        score -= 4200;
      }

      const stripVariantBaseForDup = (rawTitle: string): string =>
        cleanTitleForLookup(
          stripFeaturedCredits(decodeHtmlEntities(String(rawTitle || '')))
            .replace(/\s*[-–—]\s*(?:tv\s*(?:size|version|edit)|from\s+the\s+first\s+take|reprise|acoustic|unplugged|live|remix|rmix|slowed|sped\s*up|edited|alternate|demo|instrumental)\b.*$/gi, '')
            .replace(/-?\s*tv\s+(?:size|version|edit)\s*-?/gi, ' ')
            .replace(/\s*[-–—]\s*$/g, '')
        );
      const aVariantBase = varTag ? stripVariantBaseForDup(track.title || '') : '';
      const isUnrequestedVariantDup = Boolean(
        varTag &&
          aVariantBase &&
          !allowNamedStudioEdition &&
          !qAllow.allowAnyVariant &&
          !(explicitCrossoverOrEdit && (varTag === 'remix' || varTag === 'lofi-speed')) &&
          canonicalTracks.some((other) => {
            if (other === track || extractTrackVariantTag(other.title || '')) return false;
            if (isUnrequestedJunkOrSlopTrack({ title: other.title, artist: other.artist, album: other.album, query: filterQuery })) return false;
            const oBase = stripVariantBaseForDup(other.title || '');
            if (!(oBase && areTitleEquivalent(oBase, aVariantBase))) return false;
            if (curMatchesNamedArtist && !queryExplicitlyNamesArtist(filterQuery, other.artist || '', oBase)) {
              return false;
            }
            return true;
          })
      );

      if (track.availableSources?.[0]?.streamUrl?.startsWith('http')) score += 250;
      if (track.youtubeVideoId) score += 180;
      if (track.primarySource === 'saavn' && (track.playCount || 0) >= 150_000) score += 250;

      const isEraClassicComp = isEraAuthenticArtist(track.artist || '');
      const eraIntentComp = detectEraIntent(rawQuery);
      const isClassicOrigHit = (eraIntentComp.wantsOriginalVersion || eraIntentComp.wantsClassicEra) && matchesCanonicalClassicOriginal(track.title, track.artist, track.album);
      if (hasReg) {
        score += 1500;
      }
      if (isCanonArtist) {
        score += 2100;
      }
      if (isEraClassicComp && (eraIntentComp.wantsOriginalVersion || eraIntentComp.wantsClassicEra || /\b(?:90s|80s|70s|retro|old|classic)\b/i.test(rawQuery))) {
        score += 1650;
      }
      if (isClassicOrigHit) {
        score += 2900;
      } else if ((wantsOriginalVersion || eraIntentComp.wantsClassicEra) && !isEraClassicComp) {
        const canonicalLookupK = canonicalClassicTitleKey(track.title || '');
        if (CANONICAL_CLASSIC_ORIGINALS[aLookup] || CANONICAL_CLASSIC_ORIGINALS[canonicalLookupK]) {
          score -= 2400;
        }
      }

      // Major culturally dominant artists
      if (/sumit goswami|imagine dragons|arijit singh|diljit dosanjh|karan aujla|the weeknd|ed sheeran|bad bunny|farruko|gulzaar chhaniwala|masoom sharma|renuka panwar|shreya ghoshal|sidhu moose|badshah|neha kakkar|vishal-shekhar|pritam|taylor swift|travis scott|ali sethi/i.test(aArtist)) {
        score += 900;
      }

      // Unified popularity scoring (rewarding 5M-100M studio hits and penalizing 4-play/1k-play covers & rank=100k spam)
      score += computeCatalogPopularityScore({
        playCount: track.playCount,
        deezerRank: effDzRank,
        sourceCount: providerCount,
        hasRegistry: hasReg,
        isCanonicalArtist: isCanonArtist,
      });

      // Official Video views bonus
      if (track.views && (track.views.includes('M') || track.views.includes('B') || track.views.includes('crore'))) {
        score += 300;
      }

      // Guard against returning completely unrelated fallback noise for gibberish/unmatched queries
      const aValidAlbumForMatch = isCompilationOrPlaylistAlbum ? '' : aAlbumNorm;
      if (
        !isCategorySearch &&
        !explicitMovieIntent &&
        !isMovieAlbumMatch &&
        qLower.length >= 4 &&
        phraseTokenCoverage(qLower, `${aCore} ${aNormArtist} ${aValidAlbumForMatch}`.trim()) === 0 &&
        wordFuzzySimilarity(qLower, aCore) < 0.55 &&
        !aCore.includes(qLower) &&
        !qLower.includes(aCore)
      ) {
        score = Math.min(score - 3200, -1400);
      }

      return { track, score, isHardJunk, isSuppressedCover: hasStrongSameTitleCanonical, isUnrequestedVariantDup };
    });

    const validTracks = scoredTracks.filter(
      (s) => !s.isHardJunk && !s.isSuppressedCover && !s.isUnrequestedVariantDup && s.score > 0
    );
    const tier2Tracks = validTracks.length > 0
      ? validTracks
      : scoredTracks.filter((s) => !s.isHardJunk && !s.isSuppressedCover && s.score > -500);
    const fallbackTracks = tier2Tracks.length > 0 ? tier2Tracks : scoredTracks.filter((s) => !s.isHardJunk);
    let sortedTracks = fallbackTracks
      .sort((a, b) => b.score - a.score)
      .map((s) => {
        const t = s.track;
        if (t.album && /^(?:undefined|null)$/i.test(String(t.album).trim())) {
          t.album = undefined;
        }
        t.artworkUrl = normalizeServerArtworkUrl(t.artworkUrl || t.highResArtworkUrl || '');
        t.highResArtworkUrl = t.artworkUrl;
        if (!t.youtubeVideoId) {
          const matchedVid = findRegistryVideoId(t.title, t.artist);
          if (matchedVid) {
            t.youtubeVideoId = matchedVid;
            t.hasOfficialVideo = true;
          }
        }
        return t;
      });

    // When a dominant exact hit song exists on a non-category, non-artist query (e.g. "Bones", "Pasoori", "Believer", "Shape of You"),
    // prune unrelated fuzzy/artist-only noise ("CtrlAltDelete" by rapper Bones, "Pastoril", "Believe" by Cher, stretched "Pasoorii", "Pasoori 2.0")
    if (
      !isCategorySearch &&
      !explicitMovieIntent &&
      !hasArtistCuePhrase &&
      !crossoverOps &&
      hasExactOriginalInPool &&
      sortedTracks.length > 1
    ) {
      const topTrack = sortedTracks[0];
      const topCore = extractCoreSongTitle(topTrack.title || '');
      const topNormArt = normalizeForComparison(topTrack.artist || '');
      const queryIsArtistName = Boolean(
        topNormArt && qLower && (topNormArt === qLower || hasWholeWordToken(topNormArt, qLower))
      );
      if (!queryIsArtistName && topCore) {
        const collapseVowels = (s: string) => s.replace(/([a-z])\1+/g, '$1').replace(/\s+/g, '');
        const qCollapsed = collapseVowels(qLower);
        const topCollapsed = collapseVowels(topCore);
        const pruned = sortedTracks.filter((t, idx) => {
          if (idx === 0) return true;
          const tCore = extractCoreSongTitle(t.title || '');
          const tCollapsed = collapseVowels(tCore);
          const tPlays = t.playCount || 0;
          const tRank = normalizeEffectiveDeezerRank(t.rank);
          const tCanon = matchesCanonicalOriginalArtist(t.title, t.artist, t.album);
          const tHasReg = Boolean(findRegistryVideoId(t.title, t.artist));
          const sharesTopArtist = tracksShareDistinctiveArtist(t.artist || '', topTrack.artist || '');

          // Drop stretched-vowel knockoffs (e.g. "Pasoorii" vs "Pasoori") and "2.0"/"Hindi" low-play clones
          if (!tCanon && !tHasReg && !sharesTopArtist) {
            if (tCore !== qLower && tCollapsed === qCollapsed && qCollapsed.length >= 5 && tPlays < 250_000 && tRank < 200_000) {
              return false;
            }
            if (
              qLower.length >= 4 &&
              tCore.startsWith(`${qLower} `) &&
              /\b(?:2\.?0|hindi|english|tamil|telugu|bhojpuri|urdu|punjabi)\b/i.test(t.title || '') &&
              tPlays < 250_000 &&
              tRank < 200_000
            ) {
              return false;
            }
          }

          // Require actual title relevance when an exact hit song already tops the results
          // (drops rapper "Bones" tracks like CtrlAltDelete/HDMI, Deezer "Pastoril"/"Pastorinha", "Ek Pal Ka Jeena" on "Jeena Jeena")
          const exactSameTitle = Boolean(tCore && (tCore === qLower || tCore === topCore || tCollapsed === topCollapsed));
          const startsWithQuery = Boolean(qLower.length >= 4 && tCore.startsWith(`${qLower} `));
          const containsWholeQuery = Boolean(qLower.length >= 4 && hasWholeWordToken(tCore, qLower));
          const qWordList = qLower.split(' ').filter((w) => w.length >= 2);
          const isRepeatedWordQuery = qWordList.length >= 2 && new Set(qWordList).size < qWordList.length;
          const exactFuzzyCov =
            !isRepeatedWordQuery && qWordList.length >= 2 && phraseTokenCoverage(qLower, tCore) >= 0.85;
          if (!exactSameTitle && !startsWithQuery && !containsWholeQuery && !exactFuzzyCov) {
            return false;
          }
          // If title is only a loose extension (e.g. "Tum Hi Ho Na"), require strong authority
          if (!exactSameTitle && !containsWholeQuery && !sharesTopArtist && !tCanon && !tHasReg) {
            if (tPlays < 500_000 && tRank < 300_000) {
              return false;
            }
          }
          // Drop weak single-source non-canonical tracks when top hit is exact single-word/famous hit
          if (!exactSameTitle && !sharesTopArtist && !tCanon && !tHasReg && tPlays > 0 && tPlays < 25_000 && tRank < 150_000) {
            return false;
          }
          return true;
        });
        if (pruned.length > 0) {
          sortedTracks = pruned;
        }
      }
    }

    // Bridge lyric / clue / scene / crossover search queries into comprehensive search when catalog results lack authority
    const topComprehensiveTrack = sortedTracks[0];
    const topCombinedText = topComprehensiveTrack
      ? `${extractCoreSongTitle(topComprehensiveTrack.title)} ${normalizeForComparison(topComprehensiveTrack.artist)} ${normalizeForComparison(topComprehensiveTrack.album || '')}`
      : '';
    const bridgeCompareQuery = coreCatalogNorm || qLower;
    const topQueryTokenCov = topCombinedText
      ? Math.max(phraseTokenCoverage(qLower, topCombinedText), phraseTokenCoverage(bridgeCompareQuery, topCombinedText))
      : 0;
    const topHasNamedArtistAuthority = Boolean(
      topComprehensiveTrack?.artist &&
        queryExplicitlyNamesArtist(filterQuery, topComprehensiveTrack.artist, extractCoreSongTitle(topComprehensiveTrack.title || '')) &&
        ((topComprehensiveTrack.playCount || 0) >= 50_000 || normalizeEffectiveDeezerRank(topComprehensiveTrack.rank) >= 120_000)
    );
    const topMissesCrossover =
      Boolean(crossoverOps) &&
      (!topCombinedText ||
        phraseTokenCoverage(crossoverOps!.left, topCombinedText) < 0.72 ||
        phraseTokenCoverage(crossoverOps!.right, topCombinedText) < 0.72);
    const topLacksAuthority =
      !topComprehensiveTrack ||
      topMissesCrossover ||
      (!topHasNamedArtistAuthority && qTokens.length >= 5 && topQueryTokenCov < 0.45) ||
      ((topComprehensiveTrack.playCount || 0) < 50_000 &&
        normalizeEffectiveDeezerRank(topComprehensiveTrack.rank) < 150_000 &&
        !findRegistryVideoId(topComprehensiveTrack.title, topComprehensiveTrack.artist) &&
        !matchesCanonicalOriginalArtist(topComprehensiveTrack.title, topComprehensiveTrack.artist, topComprehensiveTrack.album));
    const matchedClueRule = SEMANTIC_SONG_CLUE_RULES.find(
      (rule) => rule.pattern.test(rawQuery) || rule.pattern.test(activeQuery)
    );
    const looksLikeSceneOrClueQuery =
      qTokens.length >= 3 &&
      /\b(?:song|theme|ost|soundtrack|dance|intro|opening|ending|scene|whistl|humming|movie|series|viral|reels|tiktok)\b/i.test(
        rawQuery
      );
    const shouldRunClueBridge = matchedClueRule
      ? !topComprehensiveTrack || !areTitleEquivalent(topComprehensiveTrack.title || '', matchedClueRule.title)
      : (qTokens.length >= 4 || Boolean(crossoverOps) || looksLikeSceneOrClueQuery) && topLacksAuthority;

    if (!isCategorySearch && !explicitMovieIntent && !skipAiDetect && shouldRunClueBridge) {
      try {
        const detectedBridge = await Promise.race([
          resolveMusicQueryIntelligently(rawQuery),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2600)),
        ]);
        if (detectedBridge && detectedBridge.canonicalTitle) {
          const verifiedBridge = await Promise.race([
            verifyAndRankDetectedTracks(detectedBridge, rawQuery),
            new Promise<{ verifiedTrack: null; relatedTracks: any[] }>((resolve) =>
              setTimeout(() => resolve({ verifiedTrack: null, relatedTracks: [] }), 2200)
            ),
          ]);
          if (verifiedBridge?.verifiedTrack) {
            const cleanedRest = sortedTracks.filter(
              (tr) =>
                !areSameSongRecording(tr, verifiedBridge.verifiedTrack) &&
                !((tr.playCount || 0) < 1000 && extractCoreSongTitle(tr.title).split(' ').filter(Boolean).length >= 7)
            );
            sortedTracks = [verifiedBridge.verifiedTrack, ...cleanedRest];
          }
        }
      } catch {}
    }

    await Promise.race([
      resolveAuthenticArtworkForTracks(sortedTracks.slice(0, 30), 18, filterQuery),
      new Promise<void>((resolve) => setTimeout(resolve, 2200)),
    ]);
    stripRemainingCompilationBanners(sortedTracks, filterQuery);

    // Post-enrichment dedupe pass: once authentic OST albums replace compilation names, collapse any newly matching duplicates
    if (sortedTracks.length > 1) {
      const mergedPost: any[] = [];
      for (const tr of sortedTracks) {
        const dup = mergedPost.find((existing) => areSameSongRecording(existing, tr));
        if (dup) {
          for (const src of tr.availableSources || []) {
            if (!dup.availableSources?.some((s: any) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
              dup.availableSources = [...(dup.availableSources || []), src];
            }
          }
          if (!dup.artworkUrl && (tr.highResArtworkUrl || tr.artworkUrl)) {
            dup.artworkUrl = tr.artworkUrl;
            dup.highResArtworkUrl = tr.highResArtworkUrl || tr.artworkUrl;
          }
          if (!dup.youtubeVideoId && tr.youtubeVideoId) {
            dup.youtubeVideoId = tr.youtubeVideoId;
            dup.hasOfficialVideo = true;
          }
          if ((tr.playCount || 0) > (dup.playCount || 0)) dup.playCount = tr.playCount;
          if ((tr.rank || 0) > (dup.rank || 0)) dup.rank = tr.rank;
        } else {
          mergedPost.push(tr);
        }
      }
      sortedTracks = mergedPost;
    }

    // Cross-track artwork collision guard: prevent two unrelated songs (different albums/artists) from sharing the same cover URL
    if (!isCategorySearch) {
      applyCrossTrackArtworkCollisionGuard(sortedTracks, filterQuery);
    }

    // Drop obscure zero-artwork tracks after compilation banner stripping when stronger tracks with real art exist
    if (sortedTracks.length > 2) {
      const withCleanArt = sortedTracks.filter((t, idx) => {
        if (idx === 0) return true;
        if (t.highResArtworkUrl || t.artworkUrl) return true;
        const isCanon = matchesCanonicalOriginalArtist(t.title, t.artist, t.album);
        const hasReg = Boolean(t.youtubeVideoId || findRegistryVideoId(t.title, t.artist));
        return isCanon || hasReg || (t.playCount || 0) >= 200_000 || normalizeEffectiveDeezerRank(t.rank) >= 200_000;
      });
      if (withCleanArt.length > 0) {
        sortedTracks = withCleanArt;
      }
    }

    // For broad category searches (e.g. "phonks", "party songs", "90s bollywood"), cap repeated artwork covers at max 2 while keeping up to 60 clean diverse songs
    if (isCategorySearch && sortedTracks.length > 0) {
      const catUniqueArtTracks: any[] = [];
      const catArtworkCounts = new Map<string, number>();
      const seenCatTitles = new Set<string>();
      for (const tr of sortedTracks) {
        const ak = String(tr.highResArtworkUrl || tr.artworkUrl || '')
          .split('?')[0]
          .replace(/-\d+x\d+\./, '.')
          .replace(/\/\d+x\d+bb/, '/artwork')
          .toLowerCase();
        const tk = extractCoreSongTitle(tr.title || '');
        if (tk && seenCatTitles.has(tk)) continue;
        if (ak && (catArtworkCounts.get(ak) || 0) >= 2) continue;
        if (tk) seenCatTitles.add(tk);
        if (ak) catArtworkCounts.set(ak, (catArtworkCounts.get(ak) || 0) + 1);
        catUniqueArtTracks.push(tr);
        if (catUniqueArtTracks.length >= 60) break;
      }
      if (catUniqueArtTracks.length >= 6) {
        sortedTracks = catUniqueArtTracks;
      }
    }

    // E. Smart Artist Extraction & Verified Portrait Resolution (NEVER use song artwork as artist portrait!)
    const topRankedTracks = sortedTracks.slice(0, 10);
    const qArtistNorm = normalizeForComparison(artistSubject || activeQuery);
    const qArtistTokens = qArtistNorm.split(' ').filter((w: string) => w.length >= 2);

    const splitCreditsList = (rawArtist?: string) =>
      splitArtistCreditsPreservingDuos(rawArtist)
        .filter((s) => s.length >= 2 && !isGenericArtistLabel(s));

    const queryMatchesTrackPerformer = topRankedTracks.slice(0, 6).some((tr) => {
      const trTitleClean = cleanTitleForLookup(tr.title || '');
      return splitCreditsList(tr.artist).some((c) => {
        const cNorm = normalizeForComparison(c);
        const cLookup = cleanTitleForLookup(c);
        if (trTitleClean && cLookup === trTitleClean) return false;
        return Boolean(
          cNorm &&
            qArtistNorm &&
            (cNorm === qArtistNorm ||
              wordFuzzySimilarity(cNorm, qArtistNorm) >= 0.84 ||
              (qArtistNorm.length >= 4 && cNorm.includes(qArtistNorm)) ||
              (cNorm.length >= 4 && qArtistNorm.includes(cNorm)))
        );
      });
    });
    const hasExactSongTitleMatch = topRankedTracks.slice(0, 5).some((tr) => {
      const coreT = extractCoreSongTitle(tr.title);
      return Boolean(
        coreT &&
          qArtistNorm &&
          (coreT === qArtistNorm ||
            wordFuzzySimilarity(coreT, qArtistNorm) >= 0.86 ||
            (qArtistNorm.length >= 4 && coreT.startsWith(qArtistNorm)) ||
            (coreT.length >= 4 && qArtistNorm.startsWith(coreT)))
      );
    });
    const isSongTitleSearch = Boolean(!hasArtistCuePhrase && hasExactSongTitleMatch && !queryMatchesTrackPerformer);

    for (let idx = 0; idx < topRankedTracks.length; idx++) {
      const tr = topRankedTracks[idx];
      const rawCredits = splitCreditsList(tr.artist);

      for (let cIdx = 0; cIdx < rawCredits.length; cIdx++) {
        const cleanCredit = rawCredits[cIdx];
        let weight = Math.max(110, 750 - idx * 45);
        if (idx === 0) {
          weight = cIdx === 0 ? 2200 : cIdx === 1 ? 1900 : 950;
        } else if (idx === 1) {
          weight = cIdx <= 1 ? 1300 : 650;
        } else if (idx === 2) {
          weight = cIdx <= 1 ? 950 : 450;
        }
        mergeArtistEntry(
          {
            id: tr.artistId || `track-artist-${encodeURIComponent(cleanCredit.toLowerCase())}`,
            name: cleanCredit,
            imageUrl: '',
            genre: tr.genre && tr.genre !== 'Music' ? tr.genre : 'Artist',
            matchedTrackCount: 1,
            verified: tr.primarySource === 'saavn' || tr.primarySource === 'deezer' || tr.primarySource === 'itunes',
          },
          weight
        );
      }
    }

    const hasTrackMatchedArtists = Array.from(artistsMap.values()).some(
      (a) => (a.matchedTrackCount || 0) > 0
    );

    const coreSongTitlesSet = new Set(
      topRankedTracks
        .slice(0, 12)
        .map((tr) => cleanTitleForLookup(tr.title))
        .filter((s) => s.length >= 3)
    );
    const albumTitlesSet = new Set(
      Array.from(albumsMap.values())
        .map((a: any) => cleanTitleForLookup(a.title))
        .filter((s) => s.length >= 3)
    );

    const scoredArtists = Array.from(artistsMap.values())
      .map((art) => {
        const aNorm = normalizeForComparison(art.name || '');
        const aLookup = cleanTitleForLookup(art.name || '');
        if (!aNorm || isCorporateOrMovieArtistNoise(art.name, '', '')) {
          return { artist: art, score: -9999 };
        }
        const hasMatchedTracks = (art.matchedTrackCount || 0) > 0;
        const topSongLookup = cleanTitleForLookup(topRankedTracks[0]?.title || '');
        if (
          (coreSongTitlesSet.has(aLookup) &&
            (aLookup === topSongLookup || aLookup !== qArtistNorm) &&
            (!hasMatchedTracks || Number(art.fanCount || 0) < 50000)) ||
          (!hasMatchedTracks && albumTitlesSet.has(aLookup))
        ) {
          return { artist: art, score: -9999 };
        }
        const artTokens = aNorm.split(' ').filter((w: string) => w.length >= 2);
        let matched = 0;
        for (const tok of qArtistTokens) {
          if (artTokens.some((at: string) => wordFuzzySimilarity(at, tok) >= 0.78 || (tok.length >= 4 && at.startsWith(tok)))) {
            matched++;
          }
        }

        if (!hasMatchedTracks && hasTrackMatchedArtists) {
          if (isSongTitleSearch) return { artist: art, score: -9999 };
          const strongNameHit =
            aNorm === qArtistNorm ||
            wordFuzzySimilarity(aNorm, qArtistNorm) >= 0.85 ||
            (qArtistNorm.length >= 4 && aNorm.startsWith(qArtistNorm)) ||
            (artTokens.length > 0 && matched >= artTokens.length);
          if (!strongNameHit) return { artist: art, score: -9999 };
        }

        let score = art._rankBoost || 0;

        if (!isSongTitleSearch || hasArtistCuePhrase) {
          const nameSim = wordFuzzySimilarity(aNorm, qArtistNorm);
          if (aNorm === qArtistNorm) score += 5000;
          else if (nameSim >= 0.86) score += 4200;
          else if (aNorm.startsWith(qArtistNorm) || (qArtistNorm.length >= 4 && qArtistNorm.startsWith(aNorm))) score += 2600;
          else if (qArtistNorm.length >= 4 && aNorm.includes(qArtistNorm)) score += 1700;
          else if (aNorm.length >= 4 && qArtistNorm.includes(aNorm)) score += 1400;

          score += matched * 450;
          if (artTokens.length > 0 && matched >= artTokens.length) score += 900;
        }

        if (art.matchedTrackCount) score += Math.min(2000, art.matchedTrackCount * 320);
        if (art.fanCount && art.fanCount > 0) score += Math.min(600, Math.floor(Math.log10(art.fanCount) * 90));
        if (art.totalAlbums && art.totalAlbums > 0) score += Math.min(250, art.totalAlbums * 12);
        if (art.imageUrl) score += 250;
        if (isJunkMusicText(art.name, activeQuery)) score -= 3000;

        return { artist: art, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    // Purge single-typo & V2.0 clone low-fan impostor artists (e.g., "Ed Sheerand", "Ed Sheeran V2.0" next to "Ed Sheeran")
    const dedupedScoredArtists = scoredArtists.filter((entry, idx) => {
      const eNorm = normalizeForComparison(entry.artist.name);
      const eFans = Number(entry.artist.fanCount || 0);
      return !scoredArtists.slice(0, idx).some((higher) => {
        const hNorm = normalizeForComparison(higher.artist.name);
        const hFans = Number(higher.artist.fanCount || 0);
        const isNearTypo =
          hNorm !== eNorm &&
          Math.min(hNorm.length, eNorm.length) >= 5 &&
          damerauLevenshtein(hNorm, eNorm) <= 2 &&
          (hFans > eFans * 5 || (higher.artist.matchedTrackCount || 0) > (entry.artist.matchedTrackCount || 0));
        const isCloneSuffix =
          hNorm.length >= 4 &&
          eNorm.startsWith(hNorm + ' ') &&
          Number(entry.artist.matchedTrackCount || 0) === 0 &&
          (hFans > Math.max(eFans, 1) * 20 || /\b(v2|2\s*0|tribute|cover|karaoke)\b/i.test(eNorm));
        return isNearTypo || isCloneSuffix;
      });
    });

    // Enrich top 4 ranked artists quickly (bounded at 750ms) so portrait resolution never slows down song search
    const rankedRaw = dedupedScoredArtists.slice(0, 12).map((s) => {
      const { _rankBoost, ...clean } = s.artist;
      return clean;
    });
    await Promise.race([
      mapWithConcurrency(rankedRaw.slice(0, 4), 4, async (art) => {
        if (art.imageUrl && !isBlankArtistPlaceholderUrlServer(art.imageUrl)) return;
        const verifiedPortrait = await resolveVerifiedArtistPortrait(art.name, 750);
        if (verifiedPortrait) {
          if (verifiedPortrait.imageUrl && !isBlankArtistPlaceholderUrlServer(verifiedPortrait.imageUrl)) {
            art.imageUrl = verifiedPortrait.imageUrl;
          }
          if (!art.totalAlbums && verifiedPortrait.totalAlbums) art.totalAlbums = verifiedPortrait.totalAlbums;
          if (!art.fanCount && verifiedPortrait.fanCount) art.fanCount = verifiedPortrait.fanCount;
        }
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 780)),
    ]);

    const rankedArtists = rankedRaw;
    const topArtistEntry = scoredArtists[0] || null;
    const isArtistQuery = Boolean(
      !isCategorySearch &&
      !isSongTitleSearch &&
      topArtistEntry &&
      (normalizeForComparison(topArtistEntry.artist.name) === qArtistNorm ||
        wordFuzzySimilarity(normalizeForComparison(topArtistEntry.artist.name), qArtistNorm) >= 0.86 ||
        topArtistEntry.score >= 2800 ||
        (hasArtistCuePhrase && topArtistEntry.score >= 1600))
    );

    const topArtNameNorm = normalizeForComparison(rankedArtists[0]?.name || '');
    const topTrackRefs = sortedTracks.slice(0, 4).map((tr: any) => ({
      coreTitle: extractCoreSongTitle(tr.title || ''),
      artist: String(tr.artist || ''),
      album: tr.album ? String(tr.album) : undefined,
    }));
    const filteredAlbums = Array.from(albumsMap.values())
      .filter((alb: any) => {
        const albTitleRaw = String(alb.title || '').trim();
        if (!albTitleRaw || /^(?:undefined|null)$/i.test(albTitleRaw)) return false;
        const albTitleNorm = normalizeForComparison(albTitleRaw);
        const albArtNorm = normalizeForComparison(alb.artist || '');
        const cleanAlbArt = normalizeServerArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl || '');
        if (!cleanAlbArt) return false;
        alb.artworkUrl = cleanAlbArt;
        alb.highResArtworkUrl = cleanAlbArt;
        if (
          topArtNameNorm.length >= 4 &&
          Number(alb.totalTracks || 1) <= 2 &&
          albTitleNorm.includes(topArtNameNorm) &&
          !albArtNorm.includes(topArtNameNorm) &&
          !topArtNameNorm.includes(albArtNorm)
        ) {
          return false;
        }
        if (isSongTitleSearch && topTrackRefs.length > 0) {
          const matchesTopArtist = topTrackRefs
            .slice(0, 2)
            .some((tr) => tracksShareDistinctiveArtist(alb.artist || '', tr.artist || ''));
          const matchesTopAlbum = topTrackRefs
            .slice(0, 2)
            .some((tr) => {
              const tAlb = normalizeForComparison(tr.album || '');
              return Boolean(tAlb && (albTitleNorm === tAlb || albTitleNorm.includes(tAlb) || tAlb.includes(albTitleNorm)));
            });
          const matchesQueryStrict = Boolean(
            albTitleNorm === qLower ||
              (qLower.length >= 4 && albTitleNorm.startsWith(`${qLower} `) && matchesTopArtist)
          );
          if (!matchesTopArtist && !matchesTopAlbum && !matchesQueryStrict) {
            return false;
          }
        }
        return !shouldSuppressCoverAlbum({
          album: {
            title: alb.title,
            artist: alb.artist,
            totalTracks: alb.totalTracks,
            releaseDate: alb.releaseDate,
          },
          query: filterQuery,
          topTracks: topTrackRefs,
          topArtistName: rankedArtists[0]?.name,
          isArtistQuery,
        });
      })
      .sort(
        (a: any, b: any) =>
          scoreSearchAlbum({
            album: { title: b.title, artist: b.artist, totalTracks: b.totalTracks, releaseDate: b.releaseDate },
            query: filterQuery,
            topTrack: topTrackRefs[0],
            topArtistName: rankedArtists[0]?.name,
          }) -
          scoreSearchAlbum({
            album: { title: a.title, artist: a.artist, totalTracks: a.totalTracks, releaseDate: a.releaseDate },
            query: filterQuery,
            topTrack: topTrackRefs[0],
            topArtistName: rankedArtists[0]?.name,
          })
      );

    const topWinner = sortedTracks[0];
    const rawAlreadyMatchedTop = Boolean(
      topWinner &&
        (areTitleEquivalent(extractCoreSongTitle(topWinner.title || ''), normalizeForComparison(baseQueryForLookup)) ||
          (resolveCanonicalClassicTitleKey(baseQueryForLookup) &&
            resolveCanonicalClassicTitleKey(topWinner.title || '') === resolveCanonicalClassicTitleKey(baseQueryForLookup))) &&
        ((topWinner.playCount || 0) >= 50_000 || normalizeEffectiveDeezerRank(topWinner.rank) >= 150_000)
    );
    const displayCorrected = corrected && !rawAlreadyMatchedTop ? corrected : null;

    const compPayload = {
      query: rawQuery,
      correctedQuery: displayCorrected,
      suggestions,
      isArtistQuery,
      isCategorySearch,
      primaryArtist: rankedArtists[0] || null,
      artists: rankedArtists,
      albums: filteredAlbums,
      tracks: sortedTracks,
    };
    if (sortedTracks.length > 0 || rankedArtists.length > 0) {
      comprehensiveSearchCache.set(compCacheKey, compPayload);
    }
    res.json(compPayload);
  } catch (err: any) {
    console.warn('Comprehensive search error:', err);
    res.status(500).json({ query: rawQuery, correctedQuery: null, suggestions: [], isArtistQuery: false, primaryArtist: null, artists: [], albums: [], tracks: [] });
  }
});

// Artist discography and comprehensive tracks endpoint (verified portrait + authentic studio catalog)
app.get('/api/artist/:artistName/discography', async (req: Request, res: Response) => {
  const artistName = req.params.artistName;
  if (!artistName) {
    res.status(400).json({ error: 'Missing artist name' });
    return;
  }

  try {
    const primaryArtist = artistName.split(',')[0].split('&')[0].replace(/feat\..*/i, '').trim() || artistName;
    const encodedPrimary = encodeURIComponent(primaryArtist);
    const encodedFull = encodeURIComponent(artistName);

    const isExpectedArtistMatch = (candidateArtist: string): boolean => {
      const targetNorm = normalizeForComparison(primaryArtist);
      const candNorm = normalizeForComparison(candidateArtist);
      if (!targetNorm || !candNorm) return false;
      if (candNorm.includes(targetNorm) || targetNorm.includes(candNorm)) return true;
      return (
        phraseTokenCoverage(targetNorm, candNorm) >= 0.72 ||
        wordFuzzySimilarity(targetNorm, candNorm) >= 0.82
      );
    };

    const [verifiedPortrait, saavnRes, dSearchPrimaryRes, dSearchFullRes, itunesRes] = await Promise.allSettled([
      resolveVerifiedArtistPortrait(primaryArtist, 2600),
      fetchSaavnResults(primaryArtist, 35, 3200),
      fetch(`https://api.deezer.com/search/track?q=${encodedPrimary}&limit=80`, { signal: AbortSignal.timeout(3500) }).then(r => r.json()),
      encodedFull !== encodedPrimary
        ? fetch(`https://api.deezer.com/search/track?q=${encodedFull}&limit=60`, { signal: AbortSignal.timeout(3500) }).then(r => r.json())
        : Promise.resolve({ data: [] }),
      fetch(`https://itunes.apple.com/search?term=${encodedPrimary}&entity=song&limit=100`, { signal: AbortSignal.timeout(3500) }).then(r => r.json()),
    ]);

    const portrait = verifiedPortrait.status === 'fulfilled' ? verifiedPortrait.value : null;

    const artistInfo: any = {
      id: portrait?.deezerId ? `deezer-${portrait.deezerId}` : undefined,
      name: portrait?.name || artistName,
      imageUrl: portrait?.imageUrl || '',
      fanCount: portrait?.fanCount,
      totalAlbums: portrait?.totalAlbums,
    };
    let albums: any[] = [];
    const allTracksList: any[] = [];

    const pushDiscographyTrack = (track: any) => {
      if (!track || !track.title) return;
      if (
        isJunkMusicText(track.title, primaryArtist) ||
        isJunkMusicText(track.artist, primaryArtist) ||
        isFakeCompilationOrBootleg(track.title, track.artist, track.album, primaryArtist)
      ) {
        return;
      }
      if (!isExpectedArtistMatch(track.artist)) return;

      const existing = allTracksList.find((t) => areSameSongRecording(t, track));
      if (existing) {
        for (const src of track.availableSources || []) {
          if (!existing.availableSources.some((s: any) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
            existing.availableSources.push(src);
          }
        }
        const incomingArt = normalizeServerArtworkUrl(track.highResArtworkUrl || track.artworkUrl);
        if (scoreTrackArtworkSourceServer(track, primaryArtist) > scoreTrackArtworkSourceServer(existing, primaryArtist)) {
          if (incomingArt) {
            existing.artworkUrl = incomingArt;
            existing.highResArtworkUrl = incomingArt;
          } else if (
            isPlaylistOrCompilationAlbumServer(existing.album, existing.artist, existing.title, primaryArtist) ||
            isCompilationArtworkUrlServer(existing.highResArtworkUrl || existing.artworkUrl)
          ) {
            existing.artworkUrl = '';
            existing.highResArtworkUrl = '';
          }
          if (track.album && !isPlaylistOrCompilationAlbumServer(track.album, track.artist, track.title, primaryArtist)) {
            existing.album = track.album;
            if (track.albumId) existing.albumId = track.albumId;
          }
        } else if (!existing.artworkUrl && incomingArt && !isPlaylistOrCompilationAlbumServer(track.album, track.artist, track.title, primaryArtist)) {
          existing.artworkUrl = incomingArt;
          existing.highResArtworkUrl = incomingArt;
        }
      } else {
        allTracksList.push(track);
      }
    };

    if (portrait?.deezerId) {
      const [albRes, topRes] = await Promise.allSettled([
        fetch(`https://api.deezer.com/artist/${portrait.deezerId}/albums?limit=40`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()),
        fetch(`https://api.deezer.com/artist/${portrait.deezerId}/top?limit=60`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()),
      ]);

      if (albRes.status === 'fulfilled' && albRes.value?.data) {
        albums = albRes.value.data
          .filter((item: any) => {
            const rawArt = item.cover_xl || item.cover_big || item.cover_medium || item.cover || '';
            return (
              !isJunkMusicText(item.title, primaryArtist) &&
              !isFakeCompilationOrBootleg(item.title, primaryArtist, item.title, primaryArtist) &&
              !isPlaylistOrCompilationAlbumServer(item.title, primaryArtist, undefined, primaryArtist) &&
              !isLiveConcertAlbumServer(item.title, primaryArtist) &&
              !isCompilationArtworkUrlServer(rawArt)
            );
          })
          .map((item: any) => {
            const art = normalizeServerArtworkUrl(item.cover_xl || item.cover_big || item.cover_medium || item.cover);
            if (!art) return null;
            return {
              id: `deezer-${item.id}`,
              numericId: item.id,
              provider: 'deezer',
              title: item.title,
              artist: artistInfo.name,
              artworkUrl: art,
              highResArtworkUrl: art,
              releaseDate: item.release_date || '',
              totalTracks: item.nb_tracks || 1,
              genre: 'Album',
            };
          })
          .filter(Boolean);
      }

      if (topRes.status === 'fulfilled' && topRes.value?.data) {
        for (const item of topRes.value.data) {
          if (!item.title) continue;
          const artwork = normalizeServerArtworkUrl(item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium || '');
          const tArtist = item.artist?.name || artistName;
          const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(tArtist)}`;
          const fullDownloadUrl = `/api/download?type=audio&title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(tArtist)}`;

          pushDiscographyTrack({
            id: `deezer-${item.id}`,
            title: item.title,
            artist: tArtist,
            album: item.album?.title || '',
            albumId: item.album?.id ? `deezer-${item.album.id}` : '',
            durationSeconds: item.duration || 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(item.id),
                streamUrl: fullStreamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: fullDownloadUrl,
              },
            ],
          });
        }
      }
    }

    // JioSaavn catalog (critical for Bollywood/Punjabi/Haryanvi artists)
    if (saavnRes.status === 'fulfilled' && Array.isArray(saavnRes.value)) {
      for (const item of saavnRes.value) {
        if (!item?.title) continue;
        const { title, artist: metaArtist, album } = extractSaavnTrackMetadata(item);
        const tArtist = metaArtist === 'Unknown Artist' ? primaryArtist : metaArtist;
        const plays = parseInt(item.play_count || '0', 10) || 0;
        if (isArtistNameStuffedImpostor(title, tArtist, plays, 0)) continue;
        const artwork = normalizeServerArtworkUrl(item.image || '');
        const directUrl = item.more_info?.encrypted_media_url ? decryptSaavnUrl(item.more_info.encrypted_media_url) : '';
        const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(tArtist)}&saavnId=${encodeURIComponent(String(item.id))}${directUrl ? `&streamUrl=${encodeURIComponent(directUrl)}` : ''}`;

        pushDiscographyTrack({
          id: `saavn-${item.id}`,
          title,
          artist: tArtist,
          album,
          durationSeconds: item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210,
          artworkUrl: artwork,
          highResArtworkUrl: artwork,
          releaseDate: item.year ? String(item.year) : undefined,
          genre: item.language ? item.language.toUpperCase() : 'Music',
          language: item.language,
          primarySource: 'saavn',
          playbackType: 'full',
          hasOfficialVideo: true,
          availableSources: [
            {
              provider: 'saavn',
              providerTrackId: String(item.id),
              streamUrl,
              quality: 'Original Master',
              format: 'mp3',
              isFullTrack: true,
              isDownloadable: true,
              downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(tArtist)}&saavnId=${encodeURIComponent(String(item.id))}`,
            },
          ],
        });
      }
    }

    // Deezer Search Tracks (Primary & Full Name)
    for (const dRes of [dSearchPrimaryRes, dSearchFullRes]) {
      if (dRes.status === 'fulfilled' && dRes.value?.data) {
        for (const item of dRes.value.data) {
          if (!item.title) continue;
          const artwork = normalizeServerArtworkUrl(item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium || '');
          const tArtist = item.artist?.name || artistName;
          const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(tArtist)}`;
          const fullDownloadUrl = `/api/download?type=audio&title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(tArtist)}`;

          pushDiscographyTrack({
            id: `deezer-${item.id}`,
            title: item.title,
            artist: tArtist,
            album: item.album?.title || '',
            albumId: item.album?.id ? `deezer-${item.album.id}` : '',
            durationSeconds: item.duration || 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(item.id),
                streamUrl: fullStreamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: fullDownloadUrl,
              },
            ],
          });
        }
      }
    }

    // Process iTunes Songs (NEVER use track cover as artistInfo.imageUrl!)
    if (itunesRes.status === 'fulfilled' && itunesRes.value?.results) {
      for (const item of itunesRes.value.results) {
        if (!item.trackName) continue;
        const artwork = normalizeServerArtworkUrl(item.artworkUrl100 || '');
        const tArtist = item.artistName || artistName;
        const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(tArtist)}`;
        const fullDownloadUrl = `/api/download?type=audio&title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(tArtist)}`;

        pushDiscographyTrack({
          id: `itunes-${item.trackId}`,
          title: item.trackName,
          artist: tArtist,
          album: item.collectionName || '',
          albumId: item.collectionId ? `itunes-${item.collectionId}` : '',
          durationSeconds: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
          artworkUrl: artwork,
          highResArtworkUrl: artwork,
          releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : undefined,
          genre: item.primaryGenreName || 'Music',
          primarySource: 'itunes',
          playbackType: 'full',
          hasOfficialVideo: true,
          availableSources: [
            {
              provider: 'itunes',
              providerTrackId: String(item.trackId),
              streamUrl: fullStreamUrl,
              quality: 'Original Master',
              format: 'mp3',
              isFullTrack: true,
              isDownloadable: true,
              downloadUrl: fullDownloadUrl,
            },
          ],
        });
      }
    }

    allTracksList.sort(
      (a, b) =>
        scoreTrackArtworkSourceServer(b, primaryArtist) -
        scoreTrackArtworkSourceServer(a, primaryArtist)
    );
    await resolveAuthenticArtworkForTracks(allTracksList.slice(0, 28), 10, primaryArtist);
    stripRemainingCompilationBanners(allTracksList, primaryArtist);
    applyCrossTrackArtworkCollisionGuard(allTracksList, primaryArtist);

    res.json({
      artist: artistInfo,
      albums,
      tracks: allTracksList,
    });
  } catch (err: any) {
    console.warn('Artist discography lookup failed:', err);
    res.status(500).json({ error: 'Failed to fetch artist discography' });
  }
});

function sanitizeLyricsText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    // Strip Lyrics.ovh French header ("Paroles de la chanson X par Y")
    .replace(/^paroles de la chanson\b[^\n]*\n+/i, '')
    // Strip common lyric-site watermarks & promos
    .replace(/^.*(?:lyrics?\s*(?:powered|provided|licensed)\s*by|copyright\s*©|all\s*rights\s*reserved|www\.[a-z0-9.-]+\.[a-z]{2,}|azlyrics|genius\.com|musixmatch|lyricsmint).*$/gim, '')
    // Strip Genius trailing "123Embed" or "You might also like"
    .replace(/\byou might also like\b/gi, '')
    .replace(/\d*Embed$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeSyncedLrc(rawLrc: string): string {
  if (!rawLrc) return '';
  return rawLrc
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed || /^\[(?:ti|ar|al|au|by|length|re|ve|id):/i.test(trimmed)) return false;
      const textOnly = trimmed.replace(/\[[^\]]*\]/g, '').replace(/<[^>]*>/g, '').trim();
      return !/(?:lyrics?\s*(?:powered|provided|licensed)\s*by|musixmatch|lrclib|genius\.com|azlyrics|www\.[a-z0-9.-]+\.[a-z]{2,})/i.test(textOnly);
    })
    .map((line) => line.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, ''))
    .join('\n')
    .trim();
}

// Verified Lyrics Endpoint (prefers real time-synced LRC, falls back to clean plain lyrics)
app.get('/api/lyrics', async (req: Request, res: Response) => {
  const title = (req.query.title as string || '').trim();
  const artist = (req.query.artist as string || '').trim();
  const durationSec = parseInt((req.query.duration as string) || '0', 10);
  if (!title) {
    res.status(400).json({ error: 'Title required' });
    return;
  }

  const cleanTitle = title
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*-\s*from\s+["']?[^"']+["']?/gi, '')
    .replace(/\b(official\s*(music\s*)?video|official\s*audio|lyric(?:al)?\s*video|full\s*song)\b/gi, '')
    .trim();
  const cleanArtist = artist
    .split(',')[0]
    .split('&')[0]
    .replace(/feat\..*/i, '')
    .replace(/ft\..*/i, '')
    .trim();

  const headers = {
    'L-User-Agent': 'NovaMusicApp/1.0 (https://github.com/novamusic)',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  };

  try {
    const durParam = durationSec > 0 ? `&duration=${durationSec}` : '';
    const exactUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}${durParam}`;
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`;
    const ovhUrl = cleanArtist
      ? `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`
      : null;

    const [exactSettled, searchSettled, ovhSettled] = await Promise.allSettled([
      fetch(exactUrl, { headers, signal: AbortSignal.timeout(4500) }).then((r) => (r.ok ? r.json() : null)),
      fetch(searchUrl, { headers, signal: AbortSignal.timeout(4500) }).then((r) => (r.ok ? r.json() : null)),
      ovhUrl
        ? fetch(ovhUrl, { signal: AbortSignal.timeout(4500) }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
    ]);

    const candidates: any[] = [];
    if (exactSettled.status === 'fulfilled' && exactSettled.value && !exactSettled.value.instrumental) {
      candidates.push(exactSettled.value);
    }
    if (searchSettled.status === 'fulfilled' && Array.isArray(searchSettled.value)) {
      for (const item of searchSettled.value) {
        if (item && !item.instrumental && (item.syncedLyrics || item.plainLyrics)) {
          candidates.push(item);
        }
      }
    }

    const scoreCandidate = (c: any): number => {
      let score = 0;
      const tLow = String(c.trackName || '').toLowerCase();
      const aLow = String(c.artistName || '').toLowerCase();
      if (tLow.includes(cleanTitle.toLowerCase())) score += 40;
      if (cleanArtist && aLow.includes(cleanArtist.toLowerCase())) score += 35;
      if (/\b(slowed|reverb|sped up|nightcore|remix|8d|karaoke|instrumental|cover)\b/i.test(tLow) &&
          !/\b(slowed|reverb|sped up|nightcore|remix|8d|karaoke|instrumental|cover)\b/i.test(cleanTitle)) {
        score -= 80;
      }
      if (durationSec > 0 && typeof c.duration === 'number' && c.duration > 0) {
        const diff = Math.abs(c.duration - durationSec);
        score -= Math.min(60, diff * 2);
      }
      return score;
    };

    const syncedCandidates = candidates
      .filter((c) => typeof c.syncedLyrics === 'string' && c.syncedLyrics.trim().length > 20)
      .sort((a, b) => scoreCandidate(b) - scoreCandidate(a));

    const syncedMatch = syncedCandidates[0];
    if (syncedMatch) {
      const cleanSynced = sanitizeSyncedLrc(syncedMatch.syncedLyrics);
      const cleanPlain = syncedMatch.plainLyrics ? sanitizeLyricsText(syncedMatch.plainLyrics) : '';
      res.json({
        trackName: cleanTitle,
        artistName: cleanArtist,
        syncedLyrics: cleanSynced,
        plainLyrics: cleanPlain || undefined,
        provider: '',
      });
      return;
    }

    // Fallback to clean plain lyrics from LRCLIB or Lyrics.ovh (no fake uniform timestamps)
    const plainCandidate = candidates.find((c) => typeof c.plainLyrics === 'string' && c.plainLyrics.trim().length > 25);
    if (plainCandidate) {
      res.json({
        trackName: cleanTitle,
        artistName: cleanArtist,
        plainLyrics: sanitizeLyricsText(plainCandidate.plainLyrics),
        syncedLyrics: null,
        provider: '',
      });
      return;
    }

    if (ovhSettled.status === 'fulfilled' && ovhSettled.value?.lyrics) {
      const cleanedOvh = sanitizeLyricsText(ovhSettled.value.lyrics);
      if (cleanedOvh.length > 25) {
        res.json({
          trackName: cleanTitle,
          artistName: cleanArtist,
          plainLyrics: cleanedOvh,
          syncedLyrics: null,
          provider: '',
        });
        return;
      }
    }

    res.status(404).json({ error: 'No lyrics found for this track' });
  } catch (err: any) {
    console.warn('Lyrics fetch error:', err);
    res.status(500).json({ error: 'Lyrics fetch error' });
  }
});

// Resolve official YouTube video ID for any track title + artist
app.get('/api/youtube/resolve', async (req: Request, res: Response) => {
  try {
    const title = String(req.query.title || '').trim().slice(0, 200);
    const artist = String(req.query.artist || '').trim().slice(0, 200);
    const album = String(req.query.album || '').trim().slice(0, 200);
    const durationRaw = parseInt(String(req.query.duration || ''), 10);
    const durationSeconds = Number.isFinite(durationRaw) && durationRaw > 0 && durationRaw <= 3600 ? durationRaw : undefined;
    if (!title) {
      res.status(400).json({ videoId: null });
      return;
    }
    const videoId = await resolveYouTubeVideoId(title, artist, {
      album: album || undefined,
      durationSeconds,
    });
    res.json({ videoId: isValidYouTubeVideoId(videoId) ? videoId : null });
  } catch (err) {
    console.warn('YouTube resolve route error:', err);
    res.status(500).json({ videoId: null });
  }
});

// Search official YouTube music videos (filtered & ranked by official channel authority)
app.get('/api/youtube/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 200);
    if (!q) {
      res.json({ results: [] });
      return;
    }
    const rawResults = await searchYouTubeOfficialMusicVideos(q, 18, false, { dedupeByTitle: false });
    const filtered = rawResults
      .filter((item) => {
        if (!item || !isValidYouTubeVideoId(item.youtubeVideoId)) return false;
        if (item.isTopic) return false;
        if (isThirdPartyUnofficialChannel(item.channel || '')) return false;
        if (isDisallowedVideoTitle(item.rawTitle || item.title || '', q)) return false;
        return Boolean(item.isOfficial || (item.isVerified && (item.viewCount || 0) >= 250_000));
      })
      .sort((a, b) => {
        const authDiff = Number(Boolean(b.isOfficial)) - Number(Boolean(a.isOfficial));
        if (authDiff !== 0) return authDiff;
        return (b.viewCount || 0) - (a.viewCount || 0);
      });

    const regHit = findVerifiedOfficialVideo(q);
    const out: any[] = [];
    const seen = new Set<string>();
    if (regHit && isValidYouTubeVideoId(regHit.videoId)) {
      const existing = filtered.find((f) => f.youtubeVideoId === regHit.videoId);
      if (existing) {
        out.push({ ...existing, title: regHit.title || existing.title });
      } else {
        out.push({
          id: `youtube-${regHit.videoId}`,
          title: regHit.title,
          rawTitle: regHit.title,
          channel: regHit.channel,
          artist: regHit.channel,
          artworkUrl: `https://i.ytimg.com/vi/${regHit.videoId}/hqdefault.jpg`,
          youtubeVideoId: regHit.videoId,
          isOfficial: true,
          hasOfficialVideo: true,
        });
      }
      seen.add(regHit.videoId);
    }
    for (const item of filtered) {
      if (seen.has(item.youtubeVideoId)) continue;
      seen.add(item.youtubeVideoId);
      const rawLead = String(item.rawTitle || item.title || '').split('|')[0].trim();
      const displayTitle =
        !item.title ||
        item.title.length < 4 ||
        /^(?:song|title\s*song|title\s*track|full\s*video|full\s*song|official\s*video|adhm)$/i.test(item.title.trim())
          ? rawLead || item.rawTitle || item.title
          : item.title;
      out.push({ ...item, title: displayTitle });
      if (out.length >= 8) break;
    }

    res.json({ results: out });
  } catch (err) {
    console.warn('YouTube search route error:', err);
    res.status(500).json({ results: [] });
  }
});

const aiQueueRadioCache = new BoundedTtlCache<
  string,
  {
    clusterName: string;
    detectedLanguage: string;
    recommendations: Array<{ title: string; artist: string; reason?: string }>;
  }
>(220, 1800000);

// AI-Powered Queue Recommendation Engine: Curates real, high-play, vibe-locked tracks without junk/covers/repeats
const handleUserInterestRecommendations = async (req: Request, res: Response) => {
  const src: Record<string, unknown> =
    req.method === 'POST' && req.body && typeof req.body === 'object'
      ? { ...(req.query as Record<string, unknown>), ...(req.body as Record<string, unknown>) }
      : (req.query as Record<string, unknown>);

  const readStr = (key: string, maxLen = 160): string => {
    const val = src[key];
    return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
  };

  const readList = (val: unknown, sep: string, maxItems = 40, maxItemLen = 100): string[] => {
    const rawItems = Array.isArray(val)
      ? val.map((item) => (typeof item === 'string' ? item : String(item ?? '')))
      : typeof val === 'string' && val.trim()
      ? val.split(sep)
      : [];
    return rawItems
      .map((s) => s.trim().slice(0, maxItemLen))
      .filter(Boolean)
      .slice(0, maxItems);
  };

  const seedTitle = readStr('trackTitle', 160) || readStr('title', 160);
  const seedArtist = readStr('artist', 160);
  const seedGenre = readStr('genre', 80);
  const rawSeedLang = readStr('language', 40).toLowerCase();
  const rawMode = readStr('mode', 20).toLowerCase();
  const mode: 'familiar' | 'balanced' | 'discover' =
    rawMode === 'familiar' || rawMode === 'discover' ? rawMode : 'balanced';
  const rawTimeOfDay = readStr('timeOfDay', 20).toLowerCase();
  const timeOfDay: 'morning' | 'afternoon' | 'evening' | 'late_night' | '' =
    rawTimeOfDay === 'morning' ||
    rawTimeOfDay === 'afternoon' ||
    rawTimeOfDay === 'evening' ||
    rawTimeOfDay === 'late_night'
      ? rawTimeOfDay
      : '';
  const anchorTitle = readStr('anchorTitle', 100);
  const anchorArtist = readStr('anchorArtist', 100);
  const rawLimit = Number(src.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(12, Math.min(28, Math.round(rawLimit))) : 24;
  const sessionSeed =
    readStr('sessionSeed', 80) || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const decodeEntities = (raw: string): string =>
    String(raw || '')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .trim();

  try {
    const cleanSeedTitle = decodeEntities(seedTitle);
    const primarySeedArtist = decodeEntities(
      seedArtist
        .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
        ?.trim() || seedArtist
    );
    const primaryAnchorArtist = decodeEntities(
      anchorArtist
        .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
        ?.trim() || anchorArtist
    );

    const artistLower = seedArtist.toLowerCase();
    const titleLower = cleanSeedTitle.toLowerCase();
    const genreLower = seedGenre.toLowerCase();

    const tasteArtists = readList(src.tasteArtists, ',', 12, 45)
      .map((s) => decodeEntities(s))
      .filter(
        (s) =>
          s.length >= 2 &&
          s.length <= 45 &&
          !/^(various artists?|unknown artist|t-?series|zee music|sony music)$/i.test(s)
      )
      .slice(0, 8);

    const tasteGenres = readList(src.tasteGenres, ',', 8, 45)
      .map((s) => decodeEntities(s))
      .filter((s) => s.length >= 2 && s.length <= 45)
      .slice(0, 4);

    const tasteTracks = readList(src.tasteTracks, '||', 12, 80)
      .map((s) => decodeEntities(s))
      .filter((s) => s.length >= 2 && s.length <= 80)
      .slice(0, 10);

    const sessionTracks = readList(src.sessionTracks, '||', 6, 100)
      .map((s) => decodeEntities(s))
      .filter((s) => s.length >= 2);

    const avoidArtistList = readList(src.avoidArtists, ',', 20, 60).map((s) => decodeEntities(s));
    const avoidArtistKeys = new Set(
      avoidArtistList
        .map((s) => normalizeForComparison(s).replace(/[^a-z0-9]/g, ''))
        .filter((s) => s.length >= 2)
    );

    const dislikedTitles = readList(src.dislikedTitles, '||', 40, 100).map((s) => decodeEntities(s));
    const excludeTitleList = readList(src.excludeTitles, '||', 80, 100).map((s) => decodeEntities(s));

    // Match current playing seed FIRST so switching genres/languages never gets hijacked by older history
    const seedContext = `${artistLower} ${titleLower} ${genreLower} ${rawSeedLang}`;

    const excludedCoreKeys = new Set<string>();
    const addExcludedTitle = (raw: string) => {
      const cleaned = cleanTitleForLookup(raw || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      if (cleaned.length >= 2) excludedCoreKeys.add(cleaned);
      const exact = normalizeForComparison(raw || '');
      if (exact.length >= 2) excludedCoreKeys.add(exact);
    };

    if (cleanSeedTitle) addExcludedTitle(cleanSeedTitle);
    for (const item of excludeTitleList) addExcludedTitle(item);
    for (const item of dislikedTitles) addExcludedTitle(item);

    // Unambiguous devotional terms (safe against artist names like Udit Narayan, Shankar Mahadevan, Devi Sri Prasad)
    const EXPLICIT_DEVOTIONAL_REGEX =
      /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|amritvani|ashtakam|sahastranam|sundarkand|gayatri|mrityunjay|bhakti|satsang|katha|gurbani|shabad|waheguru|satnam|ardas|devotional|spiritual|aaradhana|prarthana|namaskar|shlok|paath|dohavali|chaupai|ek\s+onkar|hari\s+om|om\s+jai|har\s+har(?:\s+mahadev|\s+shambhu)?|namah|namo\s+namo|namoh|achyutam\s+keshavam|mera\s+bhola\s+hai\s+bhandari|shiv\s+tandav|mere\s+ghar\s+ram\s+aaye|ram\s+siya\s+ram|sukhkarta|vakratunda|gajanana|raghupati\s+raghav|jai\s+shri\s+ram|jai\s+hanuman|om\s+namah\s+shivaya|hare\s+krishna|hare\s+rama|bhole\s+bhandari|khatu\s+shyam|khatu\s+wale|shyam\s+baba|haare\s+ka\s+sahara|banke\s+bihari|radha\s+rani|radhe\s+radhe|radhe\s+krishna|mere\s+mahadev|bhole\s+baba|govind\s+bolo|narayan\s+mil\s+jayega|chalo\s+bulawa|tune\s+mujhe\s+bulaya|o\s+paalanhaare|madhurashtakam|lingashtakam|mahishasura\s+mardini|hanuman\s+bahuk|sai\s+baba|sai\s+ram|vaishno\s+devi|sherawali\s+maiya|pawanputra|anjani\s+putra)\b/i;

    const DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX =
      /\b(hanuman|bajrang|bajrangbali|ganesh|ganpati|shiva?|shankara?|shambhu|mahadev|mahakal|bhole|bholenath|parvati|gauri|krishna|kanha|radha|radhe|shyam|govind|gopal|keshav|madhav|murari|damodar|ram|raam|ramayan|durga|devi|ambey|ambe|maiya|navratri|mahakali|saraswati|lakshmi|laxmi|narayan|vishnu|narasimha|jagannath|vrindavan|barsana|kedarnath|ujjain|shirdi)\b/i;

    const DEVOTIONAL_CONTEXT_CUE_REGEX =
      /\b(jai|shri|shree|om|bolo|bhajan|aarti|arti|chalisa|mantra|stotra|kirtan|stuti|vandana|bhakti|naam|darbar|mandir|dham|tandav|katha|paath|mere|wale|baba|rani|bihari|nandan|sarkar|kripa|sharan|charan|charno|darshan|seva|maharaj)\b/i;

    const EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX =
      /\b(lakhbir\s+singh|lakkha|anup\s+jalota|jaya\s+kishori|hansraj\s+raghuwanshi|narendra\s+chanchal|rasraj|indresh\s+upadhyay|devkinandan|bageshwar|prem\s+bhushan|tripti\s+shakya|sanjo\s+baghel|swasti\s+mehul|trilok\s+chand|babita\s+sharma|kanhaiya\s+mittal|sanjay\s+mittal|pradeep\s+mishra|rajesh\s+rathi|mukesh\s+bagda|sheetal\s+pandey|upasana\s+mehta|chitra\s+vichitra|gaurav\s+krishna|mridul\s+krishna|vinod\s+agarwal|madhavas|ravindra\s+jain|shailendra\s+bharti|vipin\s+sachdeva|premanand|pujya|brahma\s+kumaris|iskcon|narci)\b/i;

    const SECULAR_FILM_OR_POP_ARTIST_REGEX =
      /\b(udit\s+narayan|kumar\s+sanu|alka\s+yagnik|abhijeet|kavita\s+krishnamurthy|lata\s+mangeshkar|kishore\s+kumar|mohammed\s+rafi|asha\s+bhosle|sadhana\s+sargam|arijit\s+singh|shreya\s+ghoshal|sonu\s+nigam|pritam|vishal[\s-]+shekhar|shankar[\s-]+ehsaan[\s-]+loy|shankar\s+mahadevan|devi\s+sri\s+prasad|a\.?\s*r\.?\s*rahman|atif\s+aslam|mohit\s+chauhan|badshah|honey\s+singh|diljit|karan\s+aujla)\b/i;

    const DEVOTIONAL_REJECT_REGEX =
      /\b(dj\s*mix|club\s*mix|party\s*mix|item\s*song|breakup|mashup|slowed\s*\+?\s*reverb|drift\s*phonk|bollywood\s*love|romantic\s*hits|ram\s+jaane|ram\s+lakhan|om\s+shanti\s+om|radha\s+kaise\s+na\s+jale|ram\s+leela|goliyon\s+ki\s+raasleela)\b/i;

    const isDevotionalTitleAlbum = (title: string, artist: string, album = '', genreStr = ''): boolean => {
      const titleAlbum = `${title || ''} ${album || ''}`;
      if (DEVOTIONAL_REJECT_REGEX.test(titleAlbum)) return false;
      if (/\b(devotional|bhakti|bhajan)\b/i.test(genreStr)) return true;
      if (EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX.test(artist || '')) return true;
      if (EXPLICIT_DEVOTIONAL_REGEX.test(titleAlbum)) return true;
      if (
        DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX.test(titleAlbum) &&
        DEVOTIONAL_CONTEXT_CUE_REGEX.test(titleAlbum) &&
        !SECULAR_FILM_OR_POP_ARTIST_REGEX.test(artist || '')
      ) {
        return true;
      }
      if (
        /\b(hariharan|gulshan\s+kumar|anuradha\s+paudwal|maithili\s+thakur|suresh\s+wadkar|jubin\s+nautiyal|kailash\s+kher|b\s+praak|sachet|parampara|arijit\s+singh|sonu\s+nigam|shreya\s+ghoshal|sukhwinder\s+singh|shankar\s+mahadevan|pandit\s+jasraj)\b/i.test(artist || '') &&
        (EXPLICIT_DEVOTIONAL_REGEX.test(titleAlbum) ||
          (DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX.test(titleAlbum) && DEVOTIONAL_CONTEXT_CUE_REGEX.test(titleAlbum)))
      ) {
        return true;
      }
      return false;
    };

    const isStrictlyDevotionalCandidate = (title: string, artist: string, album = ''): boolean =>
      isDevotionalTitleAlbum(title, artist, album, '');

    type VibeSpec = {
      clusterName: string;
      genreTag: string;
      defaultLang: string;
      pool: string[];
      useDeezer: boolean;
      useItunes?: boolean;
      strictVibe?: boolean;
    };

    const resolveVibeSpec = (ctx: string, seedMeta?: { title: string; artist: string; genre: string }): VibeSpec | null => {
      if (
        seedMeta
          ? isDevotionalTitleAlbum(seedMeta.title, seedMeta.artist, '', seedMeta.genre)
          : EXPLICIT_DEVOTIONAL_REGEX.test(ctx) ||
            EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX.test(ctx) ||
            /\b(devotional|bhakti|bhajan|aarti|chalisa)\b/i.test(ctx)
      ) {
        return {
          clusterName: 'Devotional, Bhajans & Peace',
          genreTag: 'Devotional',
          defaultLang: 'hindi',
          useDeezer: false,
          useItunes: false,
          strictVibe: true,
          pool: [
            'Hanuman Chalisa Gulshan Kumar',
            'Hariharan Hanuman Chalisa bhajan',
            'Hansraj Raghuwanshi Mera Bhola Hai Bhandari',
            'Achyutam Keshavam Krishna bhajan',
            'Shiv Tandav Stotram Shankar Mahadevan',
            'Mere Ghar Ram Aaye Hain',
            'Har Har Shambhu Shiv Mahadeva',
            'Gayatri Mantra Anuradha Paudwal',
            'Jaya Kishori Krishna Bhajan',
            'Lakhbir Singh Lakkha Mata Bhajan',
            'Kanhaiya Mittal Khatu Shyam Bhajan',
            'Maithili Thakur Ram Bhajan',
            'Indresh Upadhyay Krishna Bhajan',
            'Rasraj Ji Maharaj Sundarkand Hanuman',
            'Ram Siya Ram Sachet Parampara',
            'Kailash Kher Babam Bam Shiva',
            'Namo Namo Shankara Kedarnath',
            'Anup Jalota Aisi Lagi Lagan',
            'Om Jai Jagdish Hare Aarti',
            'Radhe Radhe Barsane Wali Radha',
            'Narayan Mil Jayega Jubin Nautiyal',
            'Sukh Karta Dukh Harta Ganesh Aarti',
          ],
        };
      }

      if (
        /anime|naruto|demon slayer|suzume|radwimps|yoasobi|lisa\b|kenshi yonezu|j-?pop|one piece|attack on titan|jujutsu|your name|ghibli|\bado\b|sawano/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Anime, J-Pop & Soundtracks',
          genreTag: 'Anime',
          defaultLang: 'japanese',
          useDeezer: true,
          useItunes: true,
          strictVibe: true,
          pool: [
            'RADWIMPS suzume sparkle',
            'YOASOBI idol yaosobi',
            'Kenshi Yonezu kick back',
            'LiSA gurenge',
            'Aimer zankyosanka',
            'Official HIGE DANdism',
            'Kana-Boon silhouette',
          ],
        };
      }

      if (
        /\bbts\b|blackpink|stray kids|newjeans|twice\b|jungkook|jimin|seventeen|aespa|k-?pop|korean|le sserafim|enhypen/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'K-Pop & Korean Hits',
          genreTag: 'K-Pop',
          defaultLang: 'korean',
          useDeezer: true,
          useItunes: true,
          strictVibe: true,
          pool: [
            'BTS dynamite butter',
            'Jungkook seven standing next to you',
            'BLACKPINK how you like that',
            'NewJeans super shy hype boy',
            'Stray Kids lalalala',
            'TWICE what is love',
            'aespa supernova',
          ],
        };
      }

      if (
        /sumit goswami|gulzaar|masoom sharma|renuka panwar|dhanda nyoliwala|khasa aala chahar|kp kundu|raj mawar|sapna choudhary|haryanvi/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Haryanvi & Desi Anthems',
          genreTag: 'Haryanvi',
          defaultLang: 'haryanvi',
          useDeezer: false,
          strictVibe: true,
          pool: [
            'Sumit Goswami Feelings Yaar Purane',
            'Masoom Sharma 2 Khatole',
            'Dhanda Nyoliwala Russian Bandana',
            'Gulzaar Chhaniwala Filter Shot',
            'Khasa Aala Chahar hits',
            'Renuka Panwar 52 Gaj Ka Daman',
            'Raju Punjabi Desi Desi Na Bolya Kar',
          ],
        };
      }

      if (
        /imran khan|bilal saeed|prophec|jass manak|garry sandhu|mankirt aulakh|babbu maan|diljit|karan aujla|ap dhillon|shubh|sidhu moose|guru randhawa|ammy virk|harrdy sandhu|parmish verma|talwiinder|cheema y|gurinder gill|punjabi/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Punjabi Club & Anthems',
          genreTag: 'Punjabi',
          defaultLang: 'punjabi',
          useDeezer: true,
          pool: [
            'Imran Khan Satisfya Bewafa',
            'Diljit Dosanjh Lover Born to Shine',
            'Karan Aujla Softly Tauba Tauba',
            'AP Dhillon Brown Munde Excuses',
            'Shubh Cheques Still Rollin',
            'Sidhu Moose Wala 295 So High',
            'Talwiinder Khayaal Wishes',
          ],
        };
      }

      if (
        /jagjit singh|pankaj udhas|mehdi hassan|ghulam ali|nusrat fateh ali|rahat fateh ali|kailash kher|wadali brothers|abida parveen|ghazal|qawwali|\bsufi\b/i.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Sufi, Ghazal & timeless Soul',
          genreTag: 'Sufi',
          defaultLang: 'hindi',
          useDeezer: false,
          strictVibe: true,
          pool: [
            'Jagjit Singh Tum Itna Jo Muskura',
            'Nusrat Fateh Ali Khan Tumhe Dillagi',
            'Rahat Fateh Ali Khan Afreen Afreen',
            'Kailash Kher Teri Deewani',
            'Pankaj Udhas Chitthi Aayi Hai',
            'A R Rahman Kun Faya Kun',
          ],
        };
      }

      if (
        /backstreet boys|nirvana\b|oasis\b|celine dion|whitney houston|george michael|michael jackson|mariah carey|\*nsync|nsync|spice girls|bryan adams|bon jovi|metallica|guns n roses|red hot chili peppers|r\.e\.m\.|aerosmith|roxette|phil collins|elton john|madonna|britney spears|rick astley|kate bush|cranberries|ace of base|90s english|80s english|70s english|80s pop|90s pop|80s rock|90s rock|classic rock|retro english/i.test(
          ctx
        )
      ) {
        return {
          clusterName: '80s & 90s Classic English Hits',
          genreTag: '90s English',
          defaultLang: 'english',
          useDeezer: true,
          useItunes: true,
          strictVibe: true,
          pool: [
            'Backstreet Boys I Want It That Way',
            'Celine Dion My Heart Will Go On',
            'Nirvana Smells Like Teen Spirit',
            'Oasis Wonderwall',
            'George Michael Careless Whisper',
            'Whitney Houston I Will Always Love You',
            'Bryan Adams Summer Of 69',
          ],
        };
      }

      if (
        /kishore|lata mangeshkar|\brafi\b|mohammed rafi|asha bhosle|kumar sanu|udit narayan|alka yagnik|abhijeet|kavita krishnamurthy|sadhana sargam|anuradha paudwal|nadeem[\s-]*shravan|jatin[\s-]*lalit|anu malik|viju shah|r\s*d\s*burman|lucky ali|hariharan|mukesh|manna dey|hemant kumar|geeta dutt|90s|80s|70s|old hindi|retro bollywood|classic hindi|evergreen|purana/i.test(
          ctx
        ) ||
        isEraAuthenticArtist(ctx)
      ) {
        return {
          clusterName: '90s & Evergreen Bollywood',
          genreTag: '90s Bollywood',
          defaultLang: 'hindi',
          useDeezer: false,
          strictVibe: true,
          pool: [
            'Kumar Sanu Tujhe Dekha To',
            'Udit Narayan Pehla Nasha',
            'Alka Yagnik Tip Tip Barsa Paani',
            'Abhijeet Zara Sa Jhoom Loon Main',
            'Kavita Krishnamurthy Tu Cheez Badi Hai Mast',
            'Kishore Kumar Mere Sapno Ki Rani',
            'Lata Mangeshkar Lag Ja Gale',
            'A R Rahman Tu Hi Re Bombay',
            'Sonu Nigam Sandese Aate Hain',
            'Mohammed Rafi Baharo Phool Barsao',
            'Asha Bhosle Chura Liya Hai Tumne',
            'Lucky Ali O Sanam',
            'KK Pyaar Ke Pal',
            'Nadeem Shravan Mera Dil Bhi Kitna',
            'Jatin Lalit Chand Sifarish',
            'Udit Narayan Ae Mere Humsafar',
            'Sadhana Sargam Pehla Nasha',
            'Hariharan Bharat Humko Jaan Se',
          ],
        };
      }

      if (
        /party|club|dance\s+hits|bhangra|kala\s+chashma|kar\s+gayi\s+chull|badtameez\s+dil|abhi\s+toh\s+party|saturday\s+saturday|london\s+thumakda|ghungroo|nashe\s+si\s+chadh|dj\s+waley\s+babu|bom\s+diggy|aankh\s+marey|morni\s+banke|saki\s+saki|\bgarmi\b|bijlee\s+bijlee|lamberghini|gallan\s+goodiyaan|tamma\s+tamma|hookah\s+bar|dil\s+chori|high\s+heels|munni\s+badnaam|sheila\s+ki\s+jawani|desi\s+boyz|subha\s+hone\s+na\s+de|lat\s+lag\s+gayee|batameez/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Party, Club & Dance Hits',
          genreTag: 'Party',
          defaultLang: 'hindi',
          useDeezer: false,
          pool: [
            'Kala Chashma Badshah',
            'Kar Gayi Chull Kapoor and Sons',
            'Badtameez Dil Pritam',
            'Ghungroo Arijit Singh',
            'London Thumakda Amit Trivedi',
            'Abhi Toh Party Shuru Hui Hai',
            'Aankh Marey Neha Kakkar',
            'Gallan Goodiyaan Dil Dhadakne Do',
            'Subha Hone Na De Desi Boyz',
            'Dil Chori Yo Yo Honey Singh',
            'Tamma Tamma Again Badrinath',
            'Nashe Si Chadh Gayi Befikre',
            'Hookah Bar Himesh Reshammiya',
            'Morni Banke Guru Randhawa',
            'Matargashti Tamasha Mohit Chauhan',
            'Sooraj Dooba Hai Arijit Singh',
            'Balam Pichkari Yeh Jawaani Hai Deewani',
            'Dilliwaali Girlfriend Pritam',
          ],
        };
      }

      if (
        /sad|heartbreak|judai|bewafa|agar\s+tum\s+saath|channa\s+mereya|tujhe\s+kitna\s+chahne|phir\s+bhi\s+tumko\s+chaahunga|hamari\s+adhuri|humnava\s+mere|kalank|bekhayali|kaun\s+tujhe|ae\s+dil\s+hai\s+mushkil/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Sad & Deep Emotions',
          genreTag: 'Sad',
          defaultLang: 'hindi',
          useDeezer: false,
          pool: [
            'Channa Mereya Arijit Singh',
            'Agar Tum Saath Ho Arijit Singh',
            'Tujhe Kitna Chahne Lage',
            'Hamari Adhuri Kahani',
            'Humnava Mere Jubin Nautiyal',
            'Phir Bhi Tumko Chaahunga',
            'Bekhayali Kabir Singh Sachet Tandon',
            'Kaun Tujhe MS Dhoni Palak Muchhal',
            'Kalank Title Track Arijit Singh',
            'Tadap Tadap KK Hum Dil De Chuke',
            'Bhula Dena Mustafa Zahid',
            'Zaroori Tha Rahat Fateh Ali Khan',
            'Main Dhoondne Ko Zamaane Mein',
            'Pachtaoge Arijit Singh Jaani',
            'Tu Jaane Na Atif Aslam',
            'Sach Keh Raha Hai Deewana KK',
            'Roke Na Ruke Naina Arijit',
            'Jag Soona Soona Lage Rahat Fateh',
          ],
        };
      }

      if (
        /gym|workout|motivational|motivation|fitness|kar\s+har\s+maidaan|zinda\s+bhaag|brothers\s+anthem|apna\s+time\s+aayega|chak\s+de\s+india|lakshya|sulthan|dangal|unstoppable\s+sia/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Motivational & Gym Power',
          genreTag: 'Motivational',
          defaultLang: 'hindi',
          useDeezer: true,
          pool: [
            'Kar Har Maidaan Fateh',
            'Zinda Bhaag Milkha Bhaag',
            'Brothers Anthem Vishal Dadlani',
            'Apna Time Aayega Divine',
            'Chak De India Sukhwinder Singh',
            'Lakshya Shankar Mahadevan',
            'Sultan Title Track Sukhwinder',
            'Dangal Title Track Daler Mehndi',
            'Aarambh Hai Prachand Gulaal',
            'Hall of Fame The Script',
            'Unstoppable Sia',
            'Believer Imagine Dragons',
            'Till I Collapse Eminem',
            'Aashayein Iqbal KK',
          ],
        };
      }

      if (
        /romantic|love\s+songs|tum\s+hi\s+ho|kesariya|raataan\s+lambiyan|tera\s+ban\s+jaunga|apna\s+bana\s+le|tujh\s+mein\s+rab|tera\s+hone\s+laga|pehle\s+bhi\s+main|satranga|zaalima|husn|jo\s+tum\s+mere\s+ho/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Romantic & Love Melodies',
          genreTag: 'Romantic',
          defaultLang: 'hindi',
          useDeezer: false,
          pool: [
            'Kesariya Arijit Singh',
            'Tum Hi Ho Arijit Singh',
            'Raataan Lambiyan Jubin Nautiyal',
            'Apna Bana Le Arijit Singh',
            'Pehle Bhi Main Vishal Mishra',
            'Satranga Arijit Singh',
            'Tera Ban Jaunga Kabir Singh',
            'Tujh Mein Rab Dikhta Hai Roop Kumar',
            'Tera Hone Laga Hoon Atif Aslam',
            'Mast Magan Arijit Singh',
            'Subhanallah Yeh Jawaani Hai Deewani',
            'Shayad Love Aaj Kal Pritam',
            'Tum Se Hi Jab We Met Mohit Chauhan',
            'O Maahi Dunki Arijit Singh',
            'Pee Loon Once Upon a Time Mohit Chauhan',
            'Hawayein Jab Harry Met Sejal',
            'Dil Diyan Gallan Atif Aslam',
            'Ranjha Shershaah B Praak Jasleen',
          ],
        };
      }

      if (
        /arijit|atif aslam|jubin|shreya|darshan raval|pritam|vishal mishra|sachin-jigar|arman malik|sonu nigam|\bkk\b|mohit chauhan|sachet|parampara|shilpa rao|sunidhi|tulsi kumar|mithoon|javed ali|asees kaur|stebin ben|palak muchhal|amit trivedi|bollywood|hindi/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Bollywood Melodies & Soul',
          genreTag: 'Bollywood',
          defaultLang: 'hindi',
          useDeezer: false,
          pool: [
            'Arijit Singh Kesariya Chaleya',
            'Pritam Ae Dil Hai Mushkil',
            'Atif Aslam Jeene Laga Hoon',
            'Vishal Mishra Pehle Bhi Main',
            'Jubin Nautiyal Lut Gaye',
            'Mohit Chauhan Tum Se Hi',
            'Shreya Ghoshal Teri Meri',
            'Armaan Malik Bol Do Na Zara',
            'KK Zara Sa Jannat',
            'Sachin Jigar Apna Bana Le',
            'Sonu Nigam Abhi Mujh Mein Kahin',
            'Darshan Raval Tera Zikr',
            'Mithoon Phir Mohabbat',
            'Amit Trivedi Namo Namo',
            'Shilpa Rao Ghungroo Chaleya',
            'Sachet Tandon Maiyya Mainu',
            'Javed Ali Jashn E Bahaara',
            'Papon Moh Moh Ke Dhaage',
          ],
        };
      }

      if (
        /anirudh|sid sriram|ar rahman|yuvan|thaman|dsp|vijay|tollywood|kollywood|tamil|telugu|malayalam|kannada/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'South Indian Chartbusters',
          genreTag: 'South Indian',
          defaultLang: 'tamil',
          useDeezer: false,
          strictVibe: true,
          pool: [
            'Anirudh Ravichander Hukum Arabic Kuthu',
            'A R Rahman Kun Faya Kun Tere Bina',
            'Sid Sriram Srivalli Inkem Inkem',
            'Devi Sri Prasad Oo Antava',
            'Thaman S Buttabomma',
          ],
        };
      }

      if (
        /divine\b|kr\$na|krsna|raftaar|seedhe maut|mc stan|emiway|ikky|badshah|honey singh|bohemia|eminem|drake|kendrick|travis scott|kanye|21 savage|metro boomin|hip.?hop|\brap\b/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Hip-Hop & Rap Sessions',
          genreTag: 'Hip-Hop',
          defaultLang: 'english',
          useDeezer: true,
          pool: [
            'DIVINE Kohinoor Mirchi',
            'KR$NA No Cap',
            'Kendrick Lamar Not Like Us HUMBLE',
            'Drake Gods Plan',
            'Travis Scott FEIN Goosebumps',
            'Eminem Lose Yourself Without Me',
            'Eminem Mockingbird Stan',
            'Kanye West Flashing Lights',
            '21 Savage Redrum',
            'J Cole No Role Modelz',
            'Metro Boomin Superhero',
            'Future Mask Off',
          ],
        };
      }

      if (
        /kordhell|dvrst|hensonn|pharmacist|baila lento|interworld|moon deity|phonk|drift/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Drift Phonk & Night Drive',
          genreTag: 'Phonk',
          defaultLang: 'english',
          useDeezer: true,
          useItunes: true,
          strictVibe: true,
          pool: [
            'Kordhell Murder In My Mind',
            'DVRST Close Eyes',
            'Hensonn Sahara',
            'INTERWORLD Metamorphosis',
            'MoonDeity Neon Blade',
          ],
        };
      }

      if (
        /alan walker|marshmello|martin garrix|calvin harris|david guetta|chainsmokers|kygo|avicii|skrillex|tiesto|illenium|\bedm\b|electronic|house|trance/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Electronic & Dance Pulse',
          genreTag: 'Electronic',
          defaultLang: 'english',
          useDeezer: true,
          useItunes: true,
          pool: [
            'Alan Walker Faded Alone',
            'Avicii Wake Me Up Levels',
            'Calvin Harris Summer Feel So Close',
            'The Chainsmokers Closer Roses',
            'Martin Garrix Animals Scared to Be Lonely',
            'Zedd Clarity Stay',
            'Kygo Firestone Higher Love',
            'Marshmello Happier Silence',
            'David Guetta Titanium',
            'Clean Bandit Rather Be Symphony',
          ],
        };
      }

      if (
        /the weeknd|dua lipa|bruno mars|ed sheeran|taylor swift|billie eilish|ariana grande|justin bieber|post malone|shawn mendes|harry styles|charlie puth|olivia rodrigo|\bsza\b|sabrina carpenter|adele\b|ruth b|jvke|conan gray|benson boone|teddy swims|stephen sanchez|tate mcrae|sia\b|katy perry|lady gaga|rihanna|selena gomez|miley cyrus|sam smith|lewis capaldi|dean lewis|james arthur|\bpop\b/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Global Pop & Chart Hits',
          genreTag: 'Pop',
          defaultLang: 'english',
          useDeezer: true,
          useItunes: true,
          pool: [
            'The Weeknd Blinding Lights Starboy',
            'The Weeknd Save Your Tears Die For You',
            'Bruno Mars Die With A Smile Locked Out of Heaven',
            'Dua Lipa Levitating Dont Start Now',
            'Ed Sheeran Shivers Photograph',
            'Billie Eilish Birds of a Feather Lovely',
            'Justin Bieber Stay Ghost Peaches',
            'Taylor Swift Cruel Summer Blank Space',
            'Harry Styles As It Was Watermelon Sugar',
            'Charlie Puth Attention We Dont Talk Anymore',
            'Post Malone Circles Sunflower',
            'Sabrina Carpenter Espresso Please Please Please',
            'Olivia Rodrigo Drivers License Vampire',
            'Benson Boone Beautiful Things',
            'Teddy Swims Lose Control',
            'Lewis Capaldi Someone You Loved',
            'Adele Set Fire to the Rain Easy on Me',
            'Shawn Mendes Treat You Better Mercy',
          ],
        };
      }

      if (
        /imagine dragons|onerepublic|coldplay|linkin park|arctic monkeys|tame impala|queen|the neighbourhood|glass animals|vance joy|hozier|twenty one pilots|rock|alternative|indie/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Rock, Indie & Alternative',
          genreTag: 'Rock',
          defaultLang: 'english',
          useDeezer: true,
          useItunes: true,
          pool: [
            'Imagine Dragons Thunder Whatever It Takes',
            'Imagine Dragons Bones Enemy Demons',
            'Coldplay Viva La Vida Yellow',
            'Coldplay Fix You The Scientist',
            'OneRepublic Counting Stars I Aint Worried',
            'Arctic Monkeys Do I Wanna Know 505',
            'Linkin Park Numb In The End',
            'Twenty One Pilots Stressed Out Heathens',
            'The Neighbourhood Sweater Weather Daddy Issues',
            'Glass Animals Heat Waves',
            'Tame Impala The Less I Know The Better',
            'Hozier Take Me to Church Too Sweet',
            'Queen Bohemian Rhapsody Dont Stop Me Now',
          ],
        };
      }

      if (
        /lofi|lo-fi|chill|acoustic|ambient|relax|sleep|prateek kuhad|anuv jain|cigarettes after sex|joji/.test(
          ctx
        )
      ) {
        return {
          clusterName: 'Chill & Acoustic Sessions',
          genreTag: 'Chill',
          defaultLang: 'hindi',
          useDeezer: true,
          pool: [
            'Anuv Jain Husn Baarishein Alag Aasmaan',
            'Prateek Kuhad Kasoor Cold Mess',
            'Cigarettes After Sex Apocalypse',
            'Joji Glimpse of Us Slow Dancing',
            'Mitraz Akhiyaan Gulaab Junoon',
            'Dikshant Aankhon Se Batana',
            'Zaeden Tere Bina',
            'Abdul Hannan Iraaday Bikhra',
          ],
        };
      }

      return null;
    };

    const seedIsClassic =
      isEraAuthenticArtist(seedArtist) ||
      detectEraIntent(`${seedContext} ${rawSeedLang}`).wantsClassicEra;

    // Run Seed Lookup + AI Song Curator in parallel so we always know true language, vibe, and curated peer hits
    const topTasteKey = tasteArtists
      .slice(0, 2)
      .map((t) => normalizePrimaryArtistKey(t))
      .filter(Boolean)
      .join(',');
    const topAvoidKey = Array.from(avoidArtistKeys).sort().slice(0, 2).join(',');
    const aiCacheKey = `${normalizeForComparison(cleanSeedTitle)}|${normalizeForComparison(primarySeedArtist)}|${normalizeForComparison(seedGenre)}|${seedIsClassic ? 'classic' : 'std'}|${mode}|${topTasteKey}|${topAvoidKey}|${timeOfDay}`;
    const cachedAi = aiQueueRadioCache.get(aiCacheKey);

    const seedSaavnLookupPromise = cleanSeedTitle
      ? fetchSaavnResults(
          primarySeedArtist ? `${cleanSeedTitle} ${primarySeedArtist}` : cleanSeedTitle,
          3,
          2400
        ).catch(() => [])
      : Promise.resolve([]);

    const fetchAiRadioPlan = async (): Promise<{
      clusterName: string;
      detectedLanguage: string;
      recommendations: Array<{ title: string; artist: string; reason?: string }>;
    } | null> => {
      if (cachedAi) {
        return cachedAi;
      }
      if (!ai || Date.now() < geminiQuotaExhaustedUntil || (!cleanSeedTitle && tasteArtists.length === 0)) {
        return null;
      }
      try {
        const tasteNoteParts: string[] = [];
        if (tasteArtists.length > 0) {
          tasteNoteParts.push(`Listener regularly enjoys peer artists like: ${tasteArtists.slice(0, 6).join(', ')}.`);
        }
        if (tasteTracks.length > 0) {
          tasteNoteParts.push(`Compatible recent favorite tracks: ${tasteTracks.slice(0, 4).join(', ')}.`);
        }
        if (tasteGenres.length > 0) {
          tasteNoteParts.push(`Preferred moods/genres: ${tasteGenres.join(', ')}.`);
        }
        if (anchorTitle) {
          tasteNoteParts.push(`Session anchor song: "${anchorTitle}"${anchorArtist ? ` by ${anchorArtist}` : ''} — keep gentle stylistic continuity.`);
        }
        if (sessionTracks.length > 0) {
          tasteNoteParts.push(`Recent session flow: ${sessionTracks.slice(0, 5).join(' -> ')}.`);
        }
        if (timeOfDay) {
          tasteNoteParts.push(`Time of day: ${timeOfDay.replace('_', ' ')}.`);
        }
        if (avoidArtistList.length > 0) {
          tasteNoteParts.push(`NEVER pick artists from this skipped/avoid list: ${avoidArtistList.slice(0, 12).join(', ')}.`);
        }
        const blockedSample = [...dislikedTitles.slice(0, 10), ...excludeTitleList.slice(0, 12)].slice(0, 18);
        if (blockedSample.length > 0) {
          tasteNoteParts.push(`Do NOT repeat these already-played/dismissed titles: ${blockedSample.join(', ')}.`);
        }
        const modeRule =
          mode === 'familiar'
            ? 'Mode: FAMILIAR — lean toward beloved hits and artists the listener already likes.'
            : mode === 'discover'
            ? 'Mode: DISCOVER — introduce fresh peer artists and deeper gems the listener has not overplayed; max 1 song per artist.'
            : 'Mode: BALANCED — blend favorite-artist comfort with fresh adjacent peer artists.';
        const eraRule = seedIsClassic
          ? 'CRITICAL ERA LOCK: The seed song is a 1970s/1980s/1990s/early-2000s classic. ALL recommendations MUST be authentic original classics from the 70s/80s/90s/early-2000s in that exact language. ZERO 2016+ remakes (no Tanishk Bagchi, Neha Kakkar, Badshah recreations) and NO modern Punjabi/Haryanvi/Phonk tracks.'
          : '';
        const tasteNote = tasteNoteParts.length > 0 ? ` ${tasteNoteParts.join(' ')}` : '';
        const seedLine = cleanSeedTitle
          ? `Seed song: "${cleanSeedTitle}" by "${seedArtist || 'Unknown Artist'}"${seedGenre ? ` [Genre: ${seedGenre}]` : ''}.`
          : `No specific seed song — build a fresh personalized radio from the listener's tastes${seedGenre ? ` [Genre: ${seedGenre}]` : ''}.`;

        const aiCall = (ai.interactions as any).create({
          model: 'gemini-4-hydrogen',
          store: false,
          system_instruction:
            'Curate cohesive, high-quality official studio songs matching the seed track language, decade/era, scene, and mood. Strictly no slowed/reverb, karaoke, covers, modern remakes of classics, or genre mismatches.',
          input: `You are an elite music radio curator (like Spotify Radio / Apple Music Autoplay).
${seedLine} ${modeRule}${tasteNote}

Return 16 authentic, iconic, officially-released songs that flow seamlessly next in Play Queue.
Rules:
1. Match the EXACT language, musical scene, tempo/energy, and decade/era of the seed (e.g. 90s Bollywood -> authentic 90s Bollywood; 90s English -> authentic 80s/90s English hits; Haryanvi -> Haryanvi; Punjabi -> Punjabi; Ghazal/Sufi -> Ghazal/Sufi; South Indian -> Tamil/Telugu; Phonk -> Phonk).
2. ${eraRule || 'Weave in fitting tracks aligned with the listener’s compatible tastes plus a rich variety of iconic peer artists.'}
3. NEVER pick karaoke, slowed+reverb edits, 8D audio, ringtones, DJ mashups, cover bands, modern remakes of classics, or obscure B-sides.
4. For each song include a crisp 2-5 word "reason" (e.g. "Similar acoustic mood", "Same late-90s romance", "Peers with Arijit Singh").
5. Provide a concise 3-4 word radio mix title (clusterName) and the primary language word in lowercase (e.g. "hindi", "punjabi", "haryanvi", "english", "tamil", "telugu", "japanese", "korean").`,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                clusterName: { type: 'string' },
                detectedLanguage: { type: 'string' },
                recommendations: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      artist: { type: 'string' },
                      reason: { type: 'string' },
                    },
                    required: ['title', 'artist'],
                  },
                },
              },
              required: ['clusterName', 'detectedLanguage', 'recommendations'],
            },
          },
        });

        const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3400));
        const response = await Promise.race([aiCall, timeout]);
        const rawText = response
          ? String((response as any).output_text ?? (response as any).text ?? '').trim()
          : '';
        if (rawText) {
          const parsed = JSON.parse(rawText);
          if (Array.isArray(parsed?.recommendations) && parsed.recommendations.length > 0) {
            const cleanedPlan = {
              clusterName: String(parsed.clusterName || '').trim() || 'Auto Radio',
              detectedLanguage: String(parsed.detectedLanguage || '').trim().toLowerCase(),
              recommendations: parsed.recommendations
                .filter((r: any) => r?.title && r?.artist)
                .map((r: any) => ({
                  title: String(r.title).trim(),
                  artist: String(r.artist).trim(),
                  reason: typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim().slice(0, 60) : undefined,
                }))
                .slice(0, 16),
            };
            aiQueueRadioCache.set(aiCacheKey, cleanedPlan);
            return cleanedPlan;
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (/429|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
          geminiQuotaExhaustedUntil = Date.now() + 300000;
        }
      }
      return null;
    };

    const [seedSaavnMatches, aiPlan] = await Promise.all([
      seedSaavnLookupPromise,
      fetchAiRadioPlan(),
    ]);

    const INDIAN_OR_HINGLISH_MARKERS_RE =
      /\b(tum|tera|tere|teri|dil|pyar|pyaar|ishq|mohabbat|zindagi|sanam|hum|aaj|kal|mere|mera|meri|kya|kaise|kyun|jaan|khuda|rabba|yaar|sapna|chand|raat|subah|barsaat|saawan|dupatta|mehboob|dhadkan|ashiq|aashiqui|tadap|judai|bekhayali|channa|kesariya|arijit|shreya|jubin|atif|sonu\s+nigam|udit\s+narayan|kumar\s+sanu|alka\s+yagnik|kishore\s+kumar|lata\s+mangeshkar|mohammed\s+rafi|asha\s+bhosle|pritam|vishal|sachet|mithoon|armaan\s+malik|mohit\s+chauhan|shaan|sunidhi|b\s+praak|jaani|palak\s+muchhal|tulsi\s+kumar|stebin\s+ben|asees\s+kaur|diljit|karan\s+aujla|sidhu\s+moose|ap\s+dhillon|shubh|badshah|honey\s+singh|guru\s+randhawa|sumit\s+goswami|masoom\s+sharma|renuka\s+panwar|rahat\s+fateh|nusrat\s+fateh|jagjit\s+singh|kailash\s+kher|anuv\s+jain|prateek\s+kuhad|bhajan|aarti|chalisa|mantra)\b/i;

    const inferHeuristicSeedLanguage = (rawText: string): string => {
      const s = String(rawText || '').trim();
      if (!s) return '';
      if (/[\u0900-\u097F]/.test(s)) return 'hindi';
      if (/[\u3040-\u30FF]/.test(s)) return 'japanese';
      if (/[\uAC00-\uD7AF]/.test(s)) return 'korean';
      if (/[\u0B80-\u0BFF\u0C00-\u0C7F\u0D00-\u0D7F\u0C80-\u0CFF]/.test(s)) return 'tamil';
      if (/haryanvi/i.test(s)) return 'haryanvi';
      if (/punjabi/i.test(s)) return 'punjabi';
      if (INDIAN_OR_HINGLISH_MARKERS_RE.test(s)) return 'hindi';
      if (/[a-zA-Z]{2,}/.test(s) && !/bollywood|hindi|desi|sufi|ghazal|bhakti/i.test(s)) {
        return 'english';
      }
      return '';
    };

    const seedSaavnMatchesFiltered = (Array.isArray(seedSaavnMatches) ? seedSaavnMatches : []).filter((item: any) => {
      if (!item || !item.title) return false;
      const meta = extractSaavnTrackMetadata(item);
      if (isJunkMusicText(`${meta.title} ${meta.artist} ${meta.album}`, cleanSeedTitle)) return false;
      const candNormTitle = normalizeForComparison(cleanTitleForMatch(meta.title));
      const reqNormTitle = normalizeForComparison(cleanTitleForMatch(cleanSeedTitle));
      if (!candNormTitle || !reqNormTitle) return false;
      const reqWords = reqNormTitle.split(' ').filter((w) => w.length >= 2);
      const titleFits =
        candNormTitle === reqNormTitle ||
        (reqWords.length > 0 && reqWords.every((w) => hasWholeWord(candNormTitle, w)));
      if (!titleFits) return false;
      if (primarySeedArtist && !/unknown/i.test(primarySeedArtist)) {
        const seedArtTokens = normalizeForComparison(primarySeedArtist)
          .split(' ')
          .filter((w) => w.length >= 3);
        const candArtNorm = normalizeForComparison(`${meta.artist} ${meta.album} ${meta.title}`);
        if (seedArtTokens.length > 0 && !seedArtTokens.some((tok) => hasWholeWord(candArtNorm, tok))) {
          return false;
        }
      }
      return true;
    });
    const matchedSeedItem = seedSaavnMatchesFiltered[0] || null;
    const saavnSeedLanguage = String(matchedSeedItem?.language || '').trim().toLowerCase();
    const matchedSeedYear = Number(matchedSeedItem?.year || 0);
    const inferredClassicFromYear = matchedSeedYear > 1945 && matchedSeedYear <= 2005;
    const heuristicSeedLanguage = inferHeuristicSeedLanguage(`${cleanSeedTitle} ${seedArtist} ${seedGenre}`);
    const seedLanguage = (
      aiPlan?.detectedLanguage ||
      saavnSeedLanguage ||
      rawSeedLang ||
      heuristicSeedLanguage ||
      ''
    ).toLowerCase();

    let matchedVibe = resolveVibeSpec(`${seedContext} ${seedLanguage}`, {
      title: cleanSeedTitle,
      artist: seedArtist,
      genre: seedGenre,
    });
    if (!matchedVibe && (seedIsClassic || inferredClassicFromYear)) {
      matchedVibe = resolveVibeSpec(seedLanguage === 'english' ? '90s english' : '90s hindi');
    } else if (
      matchedVibe &&
      (seedIsClassic || inferredClassicFromYear) &&
      (matchedVibe.genreTag === 'Bollywood' || matchedVibe.genreTag === 'Romantic' || matchedVibe.genreTag === 'Sad') &&
      seedLanguage !== 'english'
    ) {
      matchedVibe = resolveVibeSpec('90s hindi');
    } else if (
      matchedVibe &&
      (seedIsClassic || inferredClassicFromYear) &&
      (matchedVibe.genreTag === 'Pop' || matchedVibe.genreTag === 'Rock') &&
      seedLanguage === 'english'
    ) {
      matchedVibe = resolveVibeSpec('90s english');
    }

    const getLanguageDefaultSpec = (lang: string): VibeSpec => {
      switch (lang) {
        case 'hindi':
        case 'urdu':
          return {
            clusterName: primarySeedArtist ? `${primarySeedArtist} · Hindi Radio` : 'Hindi Top Melodies',
            genreTag: 'Bollywood',
            defaultLang: 'hindi',
            useDeezer: false,
            pool: [
              'Arijit Singh Kesariya Satranga',
              'Vishal Mishra Pehle Bhi Main',
              'Pritam Chaleya Shayad',
              'Jubin Nautiyal Raataan Lambiyan',
              'Atif Aslam Jeene Laga Hoon',
              'Darshan Raval Tera Zikr',
              'KK Zara Sa Jannat',
              'Mohit Chauhan Pee Loon',
              'Sonu Nigam Abhi Mujh Mein Kahin',
              'Armaan Malik Bol Do Na Zara',
              'Sachin Jigar Apna Bana Le',
              'Shreya Ghoshal Teri Meri',
              'Mithoon Tum Hi Ho',
              'Amit Trivedi Namo Namo',
            ],
          };
        case 'punjabi':
          return {
            clusterName: primarySeedArtist ? `${primarySeedArtist} · Punjabi Radio` : 'Punjabi Top Hits',
            genreTag: 'Punjabi',
            defaultLang: 'punjabi',
            useDeezer: false,
            pool: [
              'Diljit Dosanjh Lover Hass Hass',
              'Karan Aujla Softly Tauba Tauba',
              'AP Dhillon Excuses Brown Munde',
              'Shubh Cheques King Shit',
              'Sidhu Moose Wala 295',
              'Talwiinder Wishes Khayaal',
              'Guru Randhawa Lahore High Rated',
              'Ammy Virk Qismat',
              'Harrdy Sandhu Bijlee Bijlee',
              'Jass Manak Prada Lehanga',
            ],
          };
        case 'haryanvi':
          return {
            clusterName: primarySeedArtist ? `${primarySeedArtist} · Haryanvi Radio` : 'Haryanvi Anthems',
            genreTag: 'Haryanvi',
            defaultLang: 'haryanvi',
            useDeezer: false,
            strictVibe: true,
            pool: [
              'Sumit Goswami Feelings',
              'Masoom Sharma 2 Khatole',
              'Dhanda Nyoliwala Russian Bandana',
              'Gulzaar Chhaniwala Filter Shot',
              'Renuka Panwar 52 Gaj Ka Daman',
              'Khasa Aala Chahar hits',
              'Raju Punjabi Desi Desi',
              'Ajay Hooda Bahu Kale Ki',
            ],
          };
        case 'tamil':
        case 'telugu':
        case 'malayalam':
        case 'kannada':
          return {
            clusterName: primarySeedArtist ? `${primarySeedArtist} · South Radio` : 'South Indian Chartbusters',
            genreTag: 'South Indian',
            defaultLang: lang,
            useDeezer: false,
            strictVibe: true,
            pool: [
              'Anirudh Ravichander Hukum',
              'A R Rahman Kun Faya Kun',
              'Sid Sriram Srivalli',
              'Devi Sri Prasad Pushpa',
              'Thaman S Buttabomma',
              'Yuvan Shankar Raja Rowdy Baby',
            ],
          };
        default:
          return {
            clusterName: primarySeedArtist ? `${primarySeedArtist} Radio` : 'Global English Mix',
            genreTag: seedGenre || 'Pop',
            defaultLang: lang || 'english',
            useDeezer: true,
            useItunes: true,
            pool: [
              'The Weeknd Blinding Lights Starboy',
              'The Weeknd Save Your Tears Die For You',
              'Coldplay Yellow Viva La Vida',
              'Dua Lipa Levitating',
              'Bruno Mars Die With A Smile',
              'Ed Sheeran Perfect Shivers',
              'Imagine Dragons Believer Bones',
              'Billie Eilish Birds of a Feather',
              'Post Malone Circles Sunflower',
              'Benson Boone Beautiful Things',
              'Teddy Swims Lose Control',
              'Glass Animals Heat Waves',
              'Harry Styles As It Was',
              'Shawn Mendes Treat You Better',
            ],
          };
      }
    };

    // Cold-start guard: when no seed track/artist is supplied, infer a welcoming vibe from tastes or time of day
    if (!matchedVibe && !cleanSeedTitle && !primarySeedArtist) {
      const tasteHint = [tasteArtists[0] || '', tasteGenres[0] || ''].filter(Boolean).join(' ').trim();
      if (tasteHint) {
        matchedVibe = resolveVibeSpec(tasteHint);
      }
      if (!matchedVibe) {
        const slotHint =
          timeOfDay === 'morning'
            ? 'hindi chill acoustic'
            : timeOfDay === 'afternoon'
            ? 'bollywood pop hits'
            : timeOfDay === 'evening'
            ? 'romantic hindi'
            : timeOfDay === 'late_night'
            ? 'anuv jain prateek kuhad chill'
            : 'romantic hindi';
        matchedVibe = resolveVibeSpec(slotHint);
      }
    }

    const vibeSpec: VibeSpec = matchedVibe || getLanguageDefaultSpec(seedLanguage || 'hindi');
    const effectiveLang = seedLanguage || vibeSpec.defaultLang;

    const matchesStrictVibeCandidate = (
      title: string,
      artist: string,
      album: string,
      candLang: string
    ): boolean => {
      const hay = `${title || ''} ${artist || ''} ${album || ''}`;
      if (vibeSpec.genreTag !== 'Devotional' && isStrictlyDevotionalCandidate(title, artist, album)) {
        return false;
      }
      if (
        vibeSpec.genreTag !== 'Phonk' &&
        /\b(?:montagem|automotivo|bail[aã]o|proibid[aã]o|mandel[aã]o|danada\s+me\s+ligando|funk\s+(?:de|do|da|paulista|carioca))\b/i.test(
          hay
        )
      ) {
        return false;
      }
      if (vibeSpec.genreTag === 'Party' || vibeSpec.genreTag === 'Motivational') {
        if (/\b(sad|heartbreak|judai|bewafa|pachtaoge|channa\s+mereya|hamari\s+adhuri|tadap|tears|broken\s+heart)\b/i.test(hay)) {
          return false;
        }
      }
      if (vibeSpec.genreTag === 'Sad') {
        if (
          /\b(party|dj\s+mix|club\s+mix|item\s+song|bhangra|saturday\s+saturday|abhi\s+toh\s+party|chammak\s+challo|nashe\s+si\s+chadh|kala\s+chashma|kar\s+gayi\s+chull|badtameez\s+dil|ghungroo|sheila\s+ki\s+jawani|munni\s+badnaam|garmi|aankh\s+marey|saki\s+saki|london\s+thumakda|bom\s+diggy|dj\s+waley\s+babu|lungi\s+dance|gallan\s+goodiyaan|hookah\s+bar|subha\s+hone\s+na\s+de|mangal\s+rang|ramayana|sadda\s+move|sadda\s+dil|sadda\s+haq|ganpati|bappa|morya)\b/i.test(
            hay
          )
        ) {
          return false;
        }
      }

      if (effectiveLang === 'english' && INDIAN_OR_HINGLISH_MARKERS_RE.test(hay)) {
        return false;
      }
      if (
        effectiveLang === 'english' &&
        /\b(bollywood|bhojpuri|haryanvi|tollywood|kollywood|despacito|bailando|reggaeton)\b/i.test(hay)
      ) {
        return false;
      }

      // Guard against jarring cross-language pollution when language is clearly known
      if (effectiveLang && candLang) {
        const l = candLang.toLowerCase();
        if (
          effectiveLang === 'english' &&
          /\b(hindi|punjabi|haryanvi|bhojpuri|bihari|gujarati|marathi|assamese|tamil|telugu|malayalam|kannada|korean|japanese|spanish|french|portuguese|arabic)\b/.test(
            l
          )
        ) {
          return false;
        }
        if (
          effectiveLang === 'hindi' &&
          /\b(english|haryanvi|bhojpuri|tamil|telugu|malayalam|kannada|spanish|french|korean|japanese|portuguese)\b/.test(
            l
          )
        ) {
          return false;
        }
        if (
          effectiveLang === 'hindi' &&
          (vibeSpec.genreTag === 'Romantic' || vibeSpec.genreTag === 'Sad' || vibeSpec.genreTag === '90s Bollywood') &&
          /\bpunjabi\b/.test(l)
        ) {
          return false;
        }
        if (
          (effectiveLang === 'punjabi' || effectiveLang === 'haryanvi') &&
          /\b(bhojpuri|tamil|telugu|malayalam|kannada|spanish|french|korean|japanese|portuguese)\b/.test(l)
        ) {
          return false;
        }
      }

      if (!vibeSpec.strictVibe) return true;
      switch (vibeSpec.genreTag) {
        case '90s Bollywood': {
          if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(hay)) return false;
          if (/\b(sumit goswami|masoom sharma|renuka panwar|dhanda nyoliwala|khasa aala|gulzaar|mc stan|ap dhillon|karan aujla|shubh|sidhu moose|kordhell|dvrst|bts|blackpink|radwimps|yoasobi)\b/i.test(hay)) {
            return false;
          }
          if (candLang && /\b(english|spanish|korean|japanese|tamil|telugu|malayalam|kannada|haryanvi)\b/i.test(candLang)) {
            return false;
          }
          return true;
        }
        case '90s English': {
          if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(hay)) return false;
          if (/\b(arijit singh|neha kakkar|badshah|honey singh|diljit|sumit goswami|masoom sharma|bhojpuri|haryanvi)\b/i.test(hay)) {
            return false;
          }
          if (candLang && /\b(hindi|punjabi|haryanvi|bhojpuri|tamil|telugu|korean|japanese)\b/i.test(candLang)) {
            return false;
          }
          return true;
        }
        case 'Sufi':
          return /sufi|qawwali|ghazal|jagjit|pankaj udhas|mehdi hassan|ghulam ali|nusrat|rahat fateh|kailash kher|wadali|abida|kun faya|afreen|maula|khwaja|tajdar|piya/i.test(
            hay
          );
        case 'Devotional':
          return isStrictlyDevotionalCandidate(title, artist, album);
        case 'Phonk':
          return /phonk|drift|cowbell|memphis|kordhell|dvrst|hensonn|interworld|sxmpra|moondeity|playaphonk|ghostface|pharmacist|raizhell|mc orsen/i.test(
            hay
          );
        case 'Haryanvi':
          return /haryanvi|ragni|sumit goswami|masoom sharma|renuka panwar|dhanda nyoliwala|khasa aala|gulzaar|raju punjabi|bintu pabra|ajay hooda|amit saini|sapna choudhary|raj mawar|kd desi|haryana|jaat|desi|badmashi/i.test(
            hay
          );
        case 'Anime':
          return /anime|naruto|demon slayer|suzume|radwimps|yoasobi|lisa|kenshi yonezu|aimer|official hige|kana-boon|creepy nuts|ado|sawano|one piece|jujutsu|attack on titan|ghibli|j-?pop/i.test(
            hay
          );
        case 'K-Pop':
          return /\bbts\b|blackpink|stray kids|newjeans|twice|jungkook|jimin|seventeen|aespa|le sserafim|enhypen|fifty fifty|ive\b|txt\b|exo\b|korean|k-?pop/i.test(
            hay
          );
        case 'South Indian':
          return /anirudh|sid sriram|rahman|yuvan|thaman|devi sri|dsp|tamil|telugu|malayalam|kannada|kollywood|tollywood|harris jayaraj|ilaiyaraaja|vijay|sushin/i.test(
            hay
          );
        default:
          return true;
      }
    };

    // Determine whether the user's seed song itself is a remix/slowed/lofi track; otherwise block all cheap edits
    const seedIsEditOrRemix = /\b(slowed|reverb|lofi|lo-fi|remix|mashup|unplugged|acoustic|instrumental|8d|sped\s*up|nightcore)\b/i.test(
      cleanSeedTitle
    );

    const LOW_QUALITY_EDIT_REGEX =
      /\b(slowed|reverb|sped\s*up|nightcore|8d\s*audio|bass\s*boosted|dj\s*mix|dj\s*remix|club\s*mix|karaoke|instrumental|cover\s*version|tribute|ringtone|lofi\s*flip|whatsapp\s*status|full\s*song\s*status|dialogue)\b/i;

    const canonicalQueueTitleKey = (raw: string): string => {
      let cleaned = cleanTitleForLookup(raw || '');
      const normArtist = normalizeForComparison(primarySeedArtist);
      if (normArtist && cleaned.startsWith(`${normArtist} `)) {
        cleaned = cleaned.slice(normArtist.length).trim();
      }
      return cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
    };

    const excludedCoreTitleSamples = [
      cleanSeedTitle,
      ...excludeTitleList.slice(0, 50),
      ...dislikedTitles.slice(0, 30),
    ]
      .map((s) => cleanTitleForLookup(s || ''))
      .filter((s) => s.length >= 3);

    const isSameAsExcluded = (title: string): boolean => {
      const cleanKey = canonicalQueueTitleKey(title);
      const rawKey = normalizeForComparison(title || '');
      if (cleanKey && (excludedCoreKeys.has(cleanKey) || seenTitleSet.has(cleanKey))) return true;
      if (rawKey && (excludedCoreKeys.has(rawKey) || seenTitleSet.has(rawKey))) return true;
      const cleanedTitle = cleanTitleForLookup(title || '');
      if (cleanedTitle.length >= 3) {
        for (const ex of excludedCoreTitleSamples) {
          if (areTitleEquivalent(cleanedTitle, ex)) return true;
        }
      }
      return false;
    };

    const isCompilationOrJunkEdit = (title: string, artist: string, album = ''): boolean => {
      if (
        /\b(top\s*\d+|best\s+of|jukebox|nonstop|non-stop|mashup|playlist|hits\s+of|medley|karaoke|piano\s+cover|guitar\s+cover|music\s+box|lullaby|ringtone|8-bit|reversedelay)\b/i.test(
          title
        )
      ) {
        return true;
      }
      if (
        !seedIsEditOrRemix &&
        (LOW_QUALITY_EDIT_REGEX.test(title) ||
          /\b(?:remix|remixes)\b/i.test(title) ||
          /\bremixes\b/i.test(album) ||
          Boolean(extractTrackVariantTag(title)) ||
          /\(\s*with\s+[^)]+\)/i.test(title))
      ) {
        return true;
      }
      if (/(relaxing\s*time|music\s*box|karaoke|cover\s*band|tribute|status)/i.test(artist)) {
        return true;
      }
      const normTitle = normalizeForComparison(title);
      const normArtist = normalizeForComparison(artist);
      if (normArtist && normTitle === `${normArtist}songs`) return true;
      if (/^[a-z0-9\s.&'-]+\bsongs\b$/i.test(title.trim())) return true;
      return false;
    };

    const seenCandidateIds = new Set<string>();
    const seenTitleSet = new Set<string>(excludedCoreKeys);

    const markSeenCandidate = (id: string, title: string) => {
      seenCandidateIds.add(id);
      const cleanKey = canonicalQueueTitleKey(title);
      const rawKey = normalizeForComparison(title || '');
      if (cleanKey) seenTitleSet.add(cleanKey);
      if (rawKey) seenTitleSet.add(rawKey);
    };

    type ScoredCandidate = {
      score: number;
      track: any;
    };

    const scoredCandidates: ScoredCandidate[] = [];
    const seedArtistKey = normalizePrimaryArtistKey(primarySeedArtist);
    const tasteArtistKeySet = new Set(
      tasteArtists.map((ta) => normalizePrimaryArtistKey(ta)).filter(Boolean)
    );

    const scoreAndCollectSaavnItem = (
      item: any,
      queryHint: string,
      isAiExactPick: boolean,
      aiTargetArtist = '',
      meta?: {
        source?: 'graph' | 'related_artist' | 'ai' | 'vibe' | 'taste' | 'album';
        reason?: string;
      }
    ) => {
      if (!item || !item.id || !item.title) return;
      const trackId = `saavn-${item.id}`;
      if (seenCandidateIds.has(trackId)) return;

      const { title, artist, album } = extractSaavnTrackMetadata(item);
      const rawCandLang = String(item.language || item.more_info?.language || '').trim().toLowerCase();
      const candLang = rawCandLang && rawCandLang !== 'unknown' ? rawCandLang : '';
      const dur = item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210;
      const playCount = Number(item.play_count || item.more_info?.play_count || 0);

      if (dur > 0 && (dur < 75 || dur > 660)) return;
      if (isSameAsExcluded(title) || seenTitleSet.has(normalizeForComparison(title))) return;
      if (
        isCompilationOrJunkEdit(title, artist, album) ||
        isJunkMusicText(title, queryHint) ||
        isJunkMusicText(artist, queryHint) ||
        isFakeCompilationOrBootleg(title, artist, album, queryHint) ||
        isPlaylistOrCompilationAlbumServer(album, artist, title, queryHint) ||
        isLiveConcertAlbumServer(album, queryHint) ||
        isCompilationArtworkUrlServer(item.image || '') ||
        isArtistNameStuffedImpostor(title, artist, playCount, 0)
      ) {
        return;
      }
      if (!matchesStrictVibeCandidate(title, artist, album, candLang)) return;

      const normArtist = normalizeForComparison(artist);
      const primaryCandArtistKey = normalizePrimaryArtistKey(artist);
      if (primaryCandArtistKey && avoidArtistKeys.has(primaryCandArtistKey)) return;

      const candYear = Number(item.year || item.more_info?.year || 0);
      const isClassicCandArtist = isEraAuthenticArtist(artist);

      let score = 0;
      if (isAiExactPick) {
        score += 130;
        if (
          aiTargetArtist &&
          normArtist.includes(normalizeForComparison(aiTargetArtist).slice(0, 6))
        ) {
          score += 35;
        }
      }
      if (meta?.source === 'vibe' && vibeSpec.genreTag !== 'Bollywood') {
        score += 20;
      }
      if (meta?.source === 'related_artist' || meta?.source === 'graph') {
        score += mode === 'familiar' ? 0 : mode === 'discover' ? 14 : 8;
      }

      if (vibeSpec.genreTag === '90s Bollywood') {
        if (isClassicCandArtist) score += 55;
        if (candYear > 1945 && candYear <= 2006) score += 35;
        else if (candYear >= 2016 && !isClassicCandArtist) score -= 50;
      }

      const isTasteArtist = Boolean(primaryCandArtistKey && tasteArtistKeySet.has(primaryCandArtistKey));
      const isSeedArtist = Boolean(primaryCandArtistKey && seedArtistKey && primaryCandArtistKey === seedArtistKey);
      if (isTasteArtist) score += 32;

      if (mode === 'familiar') {
        if (isTasteArtist) score += 48;
        if (isSeedArtist) score += 28;
      } else if (mode === 'discover') {
        if (isTasteArtist || isSeedArtist) score -= 28;
        if (meta?.source === 'related_artist' || meta?.source === 'graph') score += 16;
      }

      if (playCount >= 20_000_000) score += 95;
      else if (playCount >= 2_000_000) score += 75;
      else if (playCount >= 200_000) score += 50;
      else if (playCount >= 20_000) score += 22;
      else if (playCount > 0 && playCount < 3_000) score -= 70;

      if (effectiveLang && candLang) {
        if (candLang === effectiveLang) score += 45;
        else if (
          (effectiveLang === 'hindi' && candLang === 'punjabi') ||
          (effectiveLang === 'punjabi' && candLang === 'hindi')
        ) {
          score += 12;
        } else {
          score -= 60;
        }
      }

      if (dur >= 135 && dur <= 340) score += 12;

      // Tiny deterministic freshness variance only among qualified hits so repeats stay varied
      score += hashSeedString(`${sessionSeed}:${item.id}`) % 14;

      if (score < 10) return;

      markSeenCandidate(trackId, title);

      const artwork = normalizeServerArtworkUrl(item.image || '');
      let streamUrl = '';
      if (item.more_info?.encrypted_media_url) {
        streamUrl = decryptSaavnUrl(item.more_info.encrypted_media_url);
      }
      const audioUrl =
        streamUrl ||
        `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;

      scoredCandidates.push({
        score,
        track: {
          id: trackId,
          title,
          artist,
          album,
          releaseDate: candYear > 1900 ? String(candYear) : undefined,
          playCount: playCount > 0 ? playCount : undefined,
          durationSeconds: dur > 0 ? dur : 210,
          artworkUrl: artwork,
          highResArtworkUrl: artwork,
          genre: vibeSpec.genreTag,
          language: candLang || effectiveLang,
          recommendationSource: meta?.source || (isAiExactPick ? 'ai' : 'vibe'),
          recommendationReason: meta?.reason ? String(meta.reason).slice(0, 60) : undefined,
          primarySource: 'saavn',
          playbackType: 'full',
          hasOfficialVideo: true,
          youtubeVideoId: findRegistryVideoId(title, artist) || undefined,
          availableSources: [
            {
              provider: 'saavn',
              providerTrackId: String(item.id),
              streamUrl: audioUrl,
              quality: 'Original Master',
              format: 'mp3',
              isFullTrack: true,
              isDownloadable: true,
              downloadUrl: audioUrl,
            },
          ],
        },
      });
    };

    // Resolve AI-curated recommendations FIRST + supplement with curated vibe queries + live Deezer collaborative graph
    const aiPicks = seededShuffle(aiPlan?.recommendations || [], `${sessionSeed}:ai`).slice(0, 10);
    const aiResolvePromises = aiPicks.map((pick) =>
      fetchSaavnResults(`${pick.title} ${pick.artist}`, 3, 2700)
        .then((items) => ({ pick, items }))
        .catch(() => ({ pick, items: [] as any[] }))
    );

    const extraQueries: Array<{ q: string; source: 'vibe' | 'taste' }> = [];
    const seenQ = new Set<string>();
    const addExtraQuery = (q: string, source: 'vibe' | 'taste' = 'vibe') => {
      const t = q.trim();
      if (!t || seenQ.has(t.toLowerCase())) return;
      seenQ.add(t.toLowerCase());
      extraQueries.push({ q: t, source });
    };

    const allowSaavnExtra =
      effectiveLang !== 'english' &&
      vibeSpec.genreTag !== '90s English' &&
      vibeSpec.genreTag !== 'Anime' &&
      vibeSpec.genreTag !== 'K-Pop';

    const vibeMoodQuerySuffix =
      vibeSpec.genreTag === 'Sad'
        ? 'heartbreak sad songs'
        : vibeSpec.genreTag === 'Romantic'
        ? 'romantic songs'
        : vibeSpec.genreTag === 'Party'
        ? 'party dance songs'
        : vibeSpec.genreTag === 'Motivational'
        ? 'motivational workout songs'
        : vibeSpec.genreTag === 'Chill'
        ? 'lofi chill songs'
        : vibeSpec.genreTag === 'Sufi'
        ? 'sufi songs'
        : vibeSpec.genreTag === 'Devotional'
        ? 'bhajan'
        : vibeSpec.genreTag === '90s Bollywood'
        ? '90s hits'
        : 'top songs';

    if (allowSaavnExtra) {
      if (primarySeedArtist && !/unknown/i.test(primarySeedArtist) && mode !== 'discover') {
        if (vibeSpec.genreTag === 'Devotional') {
          if (EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX.test(primarySeedArtist)) {
            addExtraQuery(`${primarySeedArtist} bhajan`, 'vibe');
          }
        } else {
          addExtraQuery(`${primarySeedArtist} ${vibeMoodQuerySuffix}`, 'vibe');
        }
      }

      for (const vq of seededShuffle(vibeSpec.pool, `${sessionSeed}:pool`).slice(0, 7)) {
        addExtraQuery(vq, 'vibe');
      }

      if (mode !== 'discover' && tasteArtists.length > 0 && vibeSpec.genreTag !== 'Devotional') {
        const diffTaste = tasteArtists.filter((ta) => {
          const taKey = normalizePrimaryArtistKey(ta);
          if (!taKey || taKey === seedArtistKey || avoidArtistKeys.has(taKey)) return false;
          if (!vibeSpec.strictVibe) return true;
          if (vibeSpec.genreTag === '90s Bollywood') return isEraAuthenticArtist(ta);
          return false;
        });
        if (diffTaste.length > 0) {
          const pickedTaste = seededShuffle(diffTaste, `${sessionSeed}:ta`).slice(0, 2);
          for (const pt of pickedTaste) addExtraQuery(pt, 'taste');
        }
      }
    }

    const extraFetches = extraQueries.slice(0, 7).map(({ q, source }) => {
      const rotatedPage = 1 + (hashSeedString(`${sessionSeed}:saavn:${q}`) % 3);
      return fetchSaavnResults(q, 10, 2900, rotatedPage)
        .then(async (items) => {
          if (items.length < 3 && rotatedPage > 1) {
            const p1 = await fetchSaavnResults(q, 10, 2400, 1);
            return { query: q, source, items: p1 };
          }
          return { query: q, source, items };
        })
        .catch(() => ({ query: q, source, items: [] as any[] }));
    });

    const allowExt =
      vibeSpec.genreTag !== 'Devotional' &&
      (vibeSpec.useDeezer || vibeSpec.useItunes) &&
      (effectiveLang === 'english' ||
        effectiveLang === 'japanese' ||
        effectiveLang === 'korean' ||
        vibeSpec.genreTag === 'Punjabi');

    type DeezerQuerySpec = {
      q: string;
      isAi: boolean;
      targetArtist?: string;
      reason?: string;
      isGraph?: boolean;
      seedName?: string;
      source?: 'graph' | 'related_artist' | 'ai' | 'vibe' | 'taste';
    };

    const deezerQueryList: DeezerQuerySpec[] = [];
    const seenDzQ = new Set<string>();
    const pushDzQ = (
      q: string,
      isAi = false,
      targetArtist = '',
      reason?: string,
      source: 'ai' | 'vibe' | 'taste' = isAi ? 'ai' : 'vibe'
    ) => {
      const cleaned = q.trim();
      if (!cleaned || seenDzQ.has(cleaned.toLowerCase())) return;
      seenDzQ.add(cleaned.toLowerCase());
      deezerQueryList.push({ q: cleaned, isAi, targetArtist, reason, source });
    };

    if (allowExt) {
      for (const pick of aiPicks.slice(0, 4)) {
        pushDzQ(`${pick.title} ${pick.artist}`, true, pick.artist, pick.reason, 'ai');
      }
      if (primarySeedArtist && !/unknown/i.test(primarySeedArtist) && mode !== 'discover') {
        pushDzQ(primarySeedArtist, false, primarySeedArtist, undefined, 'vibe');
      }
      for (const vq of seededShuffle(vibeSpec.pool, `${sessionSeed}:dzpool`).slice(0, 6)) {
        pushDzQ(vq, false, '', undefined, 'vibe');
      }
      if (mode !== 'discover' && (!vibeSpec.strictVibe || vibeSpec.genreTag === '90s English')) {
        const diffTaste = tasteArtists.filter((ta) => {
          const taKey = normalizePrimaryArtistKey(ta);
          if (!taKey || taKey === seedArtistKey || avoidArtistKeys.has(taKey)) return false;
          if (vibeSpec.genreTag === '90s English') return isEraAuthenticArtist(ta);
          return true;
        });
        for (const ta of seededShuffle(diffTaste, `${sessionSeed}:dzta`).slice(0, 2)) {
          pushDzQ(ta, false, ta, undefined, 'taste');
        }
      }
    }

    const deezerFetches = allowExt
      ? deezerQueryList.slice(0, 7).map((spec) => {
          const dzOffset = spec.isAi ? 0 : (hashSeedString(`${sessionSeed}:dz:${spec.q}`) % 3) * 8;
          return fetch(`https://api.deezer.com/search?q=${encodeURIComponent(spec.q)}&limit=10&index=${dzOffset}`, {
            signal: AbortSignal.timeout(2500),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => ({ spec, items: Array.isArray(d?.data) ? d.data : [] }))
            .catch(() => ({ spec, items: [] as any[] }));
        })
      : [];

    const itunesFetches =
      allowExt && vibeSpec.useItunes
        ? deezerQueryList.slice(0, 5).map((spec) =>
            fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(spec.q)}&entity=song&limit=10`, {
              signal: AbortSignal.timeout(2500),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => ({ spec, items: Array.isArray(d?.results) ? d.results : [] }))
              .catch(() => ({ spec, items: [] as any[] }))
          )
        : [];

    // Live Deezer collaborative graph (related artists + artist radio) in parallel for non-Devotional seeds
    const graphSeedArtists: string[] = [];
    const seenGraphKeys = new Set<string>();
    const addGraphSeed = (name: string) => {
      const clean = name.trim();
      if (!clean || clean.length < 2 || /unknown|various/i.test(clean)) return;
      const key = normalizePrimaryArtistKey(clean);
      if (!key || seenGraphKeys.has(key) || avoidArtistKeys.has(key)) return;
      seenGraphKeys.add(key);
      graphSeedArtists.push(clean);
    };
    if (vibeSpec.genreTag !== 'Devotional') {
      addGraphSeed(primarySeedArtist);
      if (primaryAnchorArtist) addGraphSeed(primaryAnchorArtist);
      if (graphSeedArtists.length < 2 && tasteArtists.length > 0 && !vibeSpec.strictVibe) {
        for (const ta of tasteArtists) {
          addGraphSeed(ta);
          if (graphSeedArtists.length >= 2) break;
        }
      }
    }

    const deezerGraphPromise = (async (): Promise<{
      relatedSaavnBatches: Array<{ seedName: string; relName: string; items: any[] }>;
      radioBatches: Array<{ seedName: string; items: any[] }>;
    }> => {
      if (graphSeedArtists.length === 0) {
        return { relatedSaavnBatches: [], radioBatches: [] };
      }
      const perSeed = await Promise.all(
        graphSeedArtists.slice(0, 2).map(async (seedName) => {
          try {
            const searchRes = await fetch(
              `https://api.deezer.com/search/artist?q=${encodeURIComponent(seedName)}&limit=1`,
              { signal: AbortSignal.timeout(1800) }
            );
            if (!searchRes.ok) return { seedName, related: [] as string[], radio: [] as any[] };
            const searchJson: any = await searchRes.json();
            const artistObj = Array.isArray(searchJson?.data) ? searchJson.data[0] : null;
            const artistId = artistObj?.id;
            if (!artistId) return { seedName, related: [] as string[], radio: [] as any[] };

            const [relRes, radRes] = await Promise.all([
              fetch(`https://api.deezer.com/artist/${encodeURIComponent(String(artistId))}/related?limit=8`, {
                signal: AbortSignal.timeout(1800),
              })
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null),
              allowExt
                ? fetch(`https://api.deezer.com/artist/${encodeURIComponent(String(artistId))}/radio?limit=16`, {
                    signal: AbortSignal.timeout(1800),
                  })
                    .then((r) => (r.ok ? r.json() : null))
                    .catch(() => null)
                : Promise.resolve(null),
            ]);

            const relatedNames: string[] = (Array.isArray(relRes?.data) ? relRes.data : [])
              .map((a: any) => String(a?.name || '').trim())
              .filter((n: string) => {
                if (n.length < 2) return false;
                const k = normalizePrimaryArtistKey(n);
                if (!k || avoidArtistKeys.has(k) || seenGraphKeys.has(k)) return false;
                if (vibeSpec.genreTag === '90s Bollywood' && REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(n)) {
                  return false;
                }
                return true;
              });

            const radioItems = Array.isArray(radRes?.data) ? radRes.data : [];
            return { seedName, related: relatedNames, radio: radioItems };
          } catch {
            return { seedName, related: [] as string[], radio: [] as any[] };
          }
        })
      );

      const radioBatches = perSeed
        .filter((s) => s.radio.length > 0)
        .map((s) => ({ seedName: s.seedName, items: s.radio }));

      if (!allowSaavnExtra) {
        return { relatedSaavnBatches: [], radioBatches };
      }

      const relPairs: Array<{ seedName: string; relName: string }> = [];
      const seenRel = new Set<string>();
      for (const s of perSeed) {
        const ordered =
          mode === 'discover'
            ? [
                ...s.related.filter((n) => !tasteArtistKeySet.has(normalizePrimaryArtistKey(n))),
                ...s.related.slice(2),
              ]
            : s.related;
        for (const relName of ordered) {
          const rk = normalizePrimaryArtistKey(relName);
          if (!rk || seenRel.has(rk)) continue;
          seenRel.add(rk);
          relPairs.push({ seedName: s.seedName, relName });
          if (relPairs.length >= 3) break;
        }
        if (relPairs.length >= 3) break;
      }

      const relatedSaavnBatches = await Promise.all(
        relPairs.map(({ seedName, relName }) =>
          fetchSaavnResults(`${relName} ${vibeMoodQuerySuffix}`, 5, 2200)
            .then((items) => ({ seedName, relName, items }))
            .catch(() => ({ seedName, relName, items: [] as any[] }))
        )
      );

      return { relatedSaavnBatches, radioBatches };
    })();

    const [aiResolvedBatches, extraBatches, deezerBatches, itunesBatches, deezerGraph] = await Promise.all([
      Promise.all(aiResolvePromises),
      Promise.all(extraFetches),
      Promise.all(deezerFetches),
      Promise.all(itunesFetches),
      deezerGraphPromise,
    ]);

    for (const { pick, items } of aiResolvedBatches) {
      const topRanked = [...(items || [])].sort(
        (a, b) => Number(b?.play_count || 0) - Number(a?.play_count || 0)
      );
      for (const item of topRanked.slice(0, 2)) {
        scoreAndCollectSaavnItem(item, `${pick.title} ${pick.artist}`, true, pick.artist, {
          source: 'ai',
          reason: pick.reason,
        });
      }
    }

    // Collect exact curated mood/taste batches before related-artist expansion so mood hits keep their vibe tag
    for (const { query, source, items } of extraBatches) {
      for (const item of (items || []).slice(0, 8)) {
        scoreAndCollectSaavnItem(item, query, false, '', { source });
      }
    }

    for (const { seedName, relName, items } of deezerGraph.relatedSaavnBatches) {
      for (const item of (items || []).slice(0, 5)) {
        scoreAndCollectSaavnItem(item, relName, false, '', {
          source: 'related_artist',
          reason: `Similar to ${seedName}`,
        });
      }
    }

    // Score & collect high-rank external tracks across parallel Deezer queries + collaborative artist radio
    const scoreAndCollectDeezerItem = (dt: any, spec: DeezerQuerySpec) => {
      if (!dt?.title || !dt?.artist?.name) return;
      const title = decodeEntities(String(dt.title));
      const artist = decodeEntities(String(dt.artist.name));
      const album = decodeEntities(String(dt.album?.title || ''));
      const trackId = `deezer-${dt.id}`;
      if (seenCandidateIds.has(trackId)) return;
      const inferredCandLang = inferHeuristicSeedLanguage(`${title} ${artist} ${album}`) || effectiveLang;
      if (
        isSameAsExcluded(title) ||
        seenTitleSet.has(normalizeForComparison(title)) ||
        isCompilationOrJunkEdit(title, artist, album) ||
        isJunkMusicText(title, spec.q) ||
        isJunkMusicText(album, spec.q) ||
        isFakeCompilationOrBootleg(title, artist, album, spec.q) ||
        isPlaylistOrCompilationAlbumServer(album, artist, title, spec.q) ||
        isLiveConcertAlbumServer(album, spec.q) ||
        isCompilationArtworkUrlServer(dt.album?.cover_xl || dt.album?.cover_big || dt.album?.cover_medium || '') ||
        !matchesStrictVibeCandidate(title, artist, album, inferredCandLang)
      ) {
        return;
      }
      if (typeof dt.duration === 'number' && (dt.duration < 75 || dt.duration > 540)) return;

      const dzRank = Number(dt.rank || 0);
      const aKey = normalizePrimaryArtistKey(artist);
      if (aKey && avoidArtistKeys.has(aKey)) return;
      let dzScore = 0;
      if (spec.isAi) {
        dzScore += 115;
        if (
          spec.targetArtist &&
          normalizeForComparison(artist).includes(normalizeForComparison(spec.targetArtist).slice(0, 6))
        ) {
          dzScore += 30;
        }
      }
      if (spec.isGraph) dzScore += mode === 'familiar' ? 24 : 52;
      if (vibeSpec.genreTag === '90s English' && isEraAuthenticArtist(artist)) {
        dzScore += 45;
      }

      const isTasteArtist = Boolean(aKey && tasteArtistKeySet.has(aKey));
      const isSeedArtist = Boolean(aKey && seedArtistKey && aKey === seedArtistKey);
      if (isTasteArtist) dzScore += 32;

      if (mode === 'familiar') {
        if (isTasteArtist) dzScore += 48;
        if (isSeedArtist) dzScore += 28;
      } else if (mode === 'discover') {
        if (isTasteArtist || isSeedArtist) dzScore -= 28;
        if (spec.isGraph) dzScore += 26;
      }

      if (dzRank >= 500_000) dzScore += 85;
      else if (dzRank >= 250_000) dzScore += 60;
      else if (dzRank >= 90_000) dzScore += 30;
      else if (dzRank > 0 && dzRank < 35_000) dzScore -= 55;

      dzScore += hashSeedString(`${sessionSeed}:${dt.id}`) % 12;
      if (dzScore < 10) return;

      markSeenCandidate(trackId, title);

      const artwork = normalizeServerArtworkUrl(
        dt.album?.cover_xl || dt.album?.cover_big || dt.album?.cover_medium || ''
      );
      const audioUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
      const rawRelDate = dt.release_date || dt.album?.release_date;
      scoredCandidates.push({
        score: dzScore,
        track: {
          id: trackId,
          title,
          artist,
          album,
          releaseDate: rawRelDate ? String(rawRelDate).slice(0, 10) : undefined,
          rank: dzRank > 0 ? dzRank : undefined,
          bpm: typeof dt.bpm === 'number' && dt.bpm > 40 ? dt.bpm : undefined,
          durationSeconds: typeof dt.duration === 'number' && dt.duration > 30 ? dt.duration : 210,
          artworkUrl: artwork,
          highResArtworkUrl: artwork,
          genre: vibeSpec.genreTag,
          language: effectiveLang,
          recommendationSource: spec.isGraph ? 'graph' : spec.source || (spec.isAi ? 'ai' : 'vibe'),
          recommendationReason:
            spec.reason ||
            (spec.isGraph && spec.seedName
              ? aKey && aKey === normalizePrimaryArtistKey(spec.seedName)
                ? `More from ${artist}`
                : `Similar to ${spec.seedName}`
              : undefined),
          primarySource: 'deezer',
          playbackType: 'full',
          hasOfficialVideo: true,
          youtubeVideoId: findRegistryVideoId(title, artist) || undefined,
          availableSources: [
            {
              provider: 'deezer',
              providerTrackId: String(dt.id),
              streamUrl: audioUrl,
              quality: 'Original Master',
              format: 'mp3',
              isFullTrack: true,
              isDownloadable: true,
              downloadUrl: audioUrl,
            },
          ],
        },
      });
    };

    if (allowExt && Array.isArray(deezerGraph.radioBatches)) {
      for (const { seedName, items } of deezerGraph.radioBatches) {
        for (const dt of items.slice(0, 14)) {
          scoreAndCollectDeezerItem(dt, {
            q: seedName,
            isAi: false,
            isGraph: true,
            seedName,
            source: 'graph',
          });
        }
      }
    }

    if (allowExt && Array.isArray(deezerBatches)) {
      for (const { spec, items } of deezerBatches) {
        const sortedItems = [...(items || [])].sort(
          (a: any, b: any) => Number(b?.rank || 0) - Number(a?.rank || 0)
        );
        for (const dt of sortedItems.slice(0, spec.isAi ? 2 : 5)) {
          scoreAndCollectDeezerItem(dt, spec);
        }
      }
    }

    if (allowExt && Array.isArray(itunesBatches)) {
      for (const { spec, items } of itunesBatches) {
        for (const it of (items || []).slice(0, spec.isAi ? 2 : 5)) {
          if (!it?.trackName || !it?.artistName || !it?.trackId) continue;
          const title = decodeEntities(String(it.trackName));
          const artist = decodeEntities(String(it.artistName));
          const album = decodeEntities(String(it.collectionName || ''));
          const trackId = `itunes-${it.trackId}`;
          if (seenCandidateIds.has(trackId)) continue;
          const durSec = it.trackTimeMillis ? Math.round(it.trackTimeMillis / 1000) : 210;
          if (durSec > 0 && (durSec < 75 || durSec > 540)) continue;
          const inferredCandLang = inferHeuristicSeedLanguage(`${title} ${artist} ${album}`) || effectiveLang;
          if (
            isSameAsExcluded(title) ||
            seenTitleSet.has(normalizeForComparison(title)) ||
            isCompilationOrJunkEdit(title, artist, album) ||
            isJunkMusicText(title, spec.q) ||
            isJunkMusicText(album, spec.q) ||
            isFakeCompilationOrBootleg(title, artist, album, spec.q) ||
            isPlaylistOrCompilationAlbumServer(album, artist, title, spec.q) ||
            isLiveConcertAlbumServer(album, spec.q) ||
            isCompilationArtworkUrlServer(it.artworkUrl100 || '') ||
            !matchesStrictVibeCandidate(title, artist, album, inferredCandLang)
          ) {
            continue;
          }
          const aKey = normalizePrimaryArtistKey(artist);
          if (aKey && avoidArtistKeys.has(aKey)) continue;
          const relYear = it.releaseDate ? Number(String(it.releaseDate).slice(0, 4)) : 0;
          if (vibeSpec.genreTag === '90s English' && relYear >= 2012 && !isEraAuthenticArtist(artist)) {
            continue;
          }
          let itScore = spec.isAi ? 120 : 55;
          if (vibeSpec.genreTag === '90s English' && (isEraAuthenticArtist(artist) || (relYear > 1950 && relYear <= 2005))) {
            itScore += 45;
          }
          const isTasteArtist = Boolean(aKey && tasteArtistKeySet.has(aKey));
          const isSeedArtist = Boolean(aKey && seedArtistKey && aKey === seedArtistKey);
          if (isTasteArtist) itScore += 30;
          if (mode === 'familiar') {
            if (isTasteArtist) itScore += 28;
            if (isSeedArtist) itScore += 16;
          } else if (mode === 'discover' && (isTasteArtist || isSeedArtist)) {
            itScore -= 24;
          }
          itScore += hashSeedString(`${sessionSeed}:${it.trackId}`) % 12;

          markSeenCandidate(trackId, title);
          const artwork = normalizeServerArtworkUrl(it.artworkUrl100 || '');
          const audioUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
          scoredCandidates.push({
            score: itScore,
            track: {
              id: trackId,
              title,
              artist,
              album: album || undefined,
              releaseDate: it.releaseDate ? String(it.releaseDate).slice(0, 10) : undefined,
              durationSeconds: durSec,
              artworkUrl: artwork,
              highResArtworkUrl: artwork,
              genre: vibeSpec.genreTag,
              language: inferredCandLang,
              recommendationSource: spec.isAi ? 'ai' : spec.source || 'vibe',
              recommendationReason: spec.reason,
              primarySource: 'itunes',
              playbackType: 'full',
              hasOfficialVideo: true,
              youtubeVideoId: findRegistryVideoId(title, artist) || undefined,
              availableSources: [
                {
                  provider: 'itunes',
                  providerTrackId: String(it.trackId),
                  streamUrl: audioUrl,
                  quality: 'Original Master',
                  format: 'mp3',
                  isFullTrack: true,
                  isDownloadable: true,
                  downloadUrl: audioUrl,
                },
              ],
            },
          });
        }
      }
    }

    // Sort highest quality + personalized relevance first, then interleave artists and albums cleanly
    scoredCandidates.sort((a, b) => b.score - a.score);

    const diverseFinal: any[] = [];
    const artistCount = new Map<string, number>();
    const maxPerArtist = mode === 'discover' ? 1 : vibeSpec.genreTag === 'Devotional' ? 3 : 2;
    const usedTrackIds = new Set<string>();
    const getLastAlbumKey = () =>
      diverseFinal.length > 0 ? normalizeForComparison(diverseFinal[diverseFinal.length - 1].album || '') : '';
    const getLastArtistKey = () =>
      diverseFinal.length > 0 ? normalizePrimaryArtistKey(diverseFinal[diverseFinal.length - 1].artist || '') : '';

    // Pass 1: Pick highest-ranked unique primary artists first, deferring back-to-back identical albums
    const deferredPass1: ScoredCandidate[] = [];
    for (const entry of scoredCandidates) {
      if (diverseFinal.length >= limit) break;
      const aKey = normalizePrimaryArtistKey(entry.track.artist);
      if (aKey && (artistCount.get(aKey) || 0) >= 1) continue;
      const albKey = normalizeForComparison(entry.track.album || '');
      if (albKey && albKey === getLastAlbumKey() && diverseFinal.length < limit - 2) {
        deferredPass1.push(entry);
        continue;
      }
      artistCount.set(aKey, 1);
      usedTrackIds.add(entry.track.id);
      diverseFinal.push(entry.track);
    }
    for (const entry of deferredPass1) {
      if (diverseFinal.length >= limit) break;
      const aKey = normalizePrimaryArtistKey(entry.track.artist);
      if (aKey && (artistCount.get(aKey) || 0) >= 1) continue;
      artistCount.set(aKey, 1);
      usedTrackIds.add(entry.track.id);
      diverseFinal.push(entry.track);
    }

    // Pass 2: Top up remaining slots up to per-artist cap while avoiding adjacent same-artist/same-album placement
    const deferredPass2: ScoredCandidate[] = [];
    for (const entry of scoredCandidates) {
      if (diverseFinal.length >= limit) break;
      if (usedTrackIds.has(entry.track.id)) continue;
      const aKey = normalizePrimaryArtistKey(entry.track.artist);
      const count = artistCount.get(aKey) || 0;
      const cap = mode === 'discover' ? 1 : aKey && aKey === seedArtistKey ? 2 : maxPerArtist;
      if (aKey && count >= cap) continue;
      const albKey = normalizeForComparison(entry.track.album || '');
      if ((aKey && getLastArtistKey() === aKey) || (albKey && albKey === getLastAlbumKey())) {
        deferredPass2.push(entry);
        continue;
      }
      artistCount.set(aKey, count + 1);
      usedTrackIds.add(entry.track.id);
      diverseFinal.push(entry.track);
    }
    for (const entry of deferredPass2) {
      if (diverseFinal.length >= limit) break;
      if (usedTrackIds.has(entry.track.id)) continue;
      const aKey = normalizePrimaryArtistKey(entry.track.artist);
      const count = artistCount.get(aKey) || 0;
      const cap = mode === 'discover' ? 1 : aKey && aKey === seedArtistKey ? 2 : maxPerArtist;
      if (aKey && count >= cap) continue;
      if (aKey && getLastArtistKey() === aKey && diverseFinal.length < Math.max(8, limit - 4)) continue;
      artistCount.set(aKey, count + 1);
      usedTrackIds.add(entry.track.id);
      diverseFinal.push(entry.track);
    }

    await resolveAuthenticArtworkForTracks(diverseFinal, 8, cleanSeedTitle);
    stripRemainingCompilationBanners(diverseFinal, cleanSeedTitle);
    applyCrossTrackArtworkCollisionGuard(diverseFinal, cleanSeedTitle);

    res.json({
      seed: { title: seedTitle, artist: seedArtist, genre: seedGenre },
      clusterName: aiPlan?.clusterName || vibeSpec.clusterName,
      mode,
      tracks: diverseFinal,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to generate user interest flow', tracks: [] });
  }
};

app.get('/api/recommendations/user-interest', handleUserInterestRecommendations);
app.post('/api/recommendations/user-interest', handleUserInterestRecommendations);

let homeBaseCache: { data: any; cycleKey: string; refreshNonce: number; timestamp: number } | null = null;
let homeFeedRefreshNonce = 0;
const homeArtistPersonalizationCache = new Map<string, { tracks: any[]; expiresAt: number }>();

function getTwelveHourCycleInfo(tzOffsetMinutes = 0): { cycleKey: string; dailyDate: string; nextRefreshAt: number } {
  const safeOffset = Number.isFinite(tzOffsetMinutes) ? Math.max(-840, Math.min(840, Math.round(tzOffsetMinutes))) : 0;
  // Local shifted epoch where JS UTC getters reflect user's local wall-clock time (tzOffsetMinutes follows Date.getTimezoneOffset: UTC - local)
  const localShiftedMs = Date.now() - safeOffset * 60_000;
  const d = new Date(localShiftedMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hour = d.getUTCHours();
  const slot = hour < 12 ? '00' : '12';
  const dailyDate = `${year}-${month}-${day}`;
  const cycleKey = `${dailyDate}:${slot}`;
  const nextSlotLocalShifted =
    hour < 12
      ? Date.UTC(year, d.getUTCMonth(), d.getUTCDate(), 12, 0, 0, 0)
      : Date.UTC(year, d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  const nextRefreshAt = nextSlotLocalShifted + safeOffset * 60_000;
  return { cycleKey, dailyDate, nextRefreshAt };
}

function getDailyDateKey(): string {
  return getTwelveHourCycleInfo(0).cycleKey;
}

function hashSeedString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seedStr: string): () => number {
  let a = hashSeedString(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = createSeededRng(seedStr);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickDailyQueries(pool: string[], count: number, seedStr: string): string[] {
  if (pool.length <= count) return seededShuffle(pool, seedStr);
  const shuffled = seededShuffle(pool, seedStr);
  return shuffled.slice(0, count);
}

function interleaveLists<T>(lists: T[][]): T[] {
  const result: T[] = [];
  const maxLen = lists.reduce((max, l) => Math.max(max, l.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      if (i < list.length && list[i] != null) {
        result.push(list[i]);
      }
    }
  }
  return result;
}

function normalizePrimaryArtistKey(artist?: string): string {
  const raw = String(artist || '').trim();
  if (!raw) return '';
  const primary = raw
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
    .trim();
  return normalizeForComparison(primary || raw);
}

// Live 12-Hour Personalized Music Feed for Home View (rotates every 12h overnight/midday & personalizes to user taste)
app.get('/api/home/feed', async (req: Request, res: Response) => {
  try {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const tzOffsetMin = parseInt(String(req.query.tzOffset || '0'), 10) || 0;
    const { cycleKey, dailyDate, nextRefreshAt } = getTwelveHourCycleInfo(tzOffsetMin);

    const parseCsvList = (raw: unknown, maxItems = 8): string[] =>
      String(raw || '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
        .slice(0, maxItems);

    const userArtists = parseCsvList(req.query.artists, 8);
    const userGenres = parseCsvList(req.query.genres, 6);
    const userLanguages = parseCsvList(req.query.languages, 5);
    const userVibe = String(req.query.vibe || '').trim();
    const excludeTitles = parseCsvList(req.query.exclude, 25).map((t) => normalizeForComparison(t));

    if (forceRefresh) {
      homeFeedRefreshNonce += 1;
    }

    const seedBase = `${cycleKey}:mix${homeFeedRefreshNonce}`;

    const upgradeArtwork = (rawUrl?: string): string => normalizeServerArtworkUrl(rawUrl);

    const artworkKeyOf = (t: any): string => {
      const u = String(t?.highResArtworkUrl || t?.artworkUrl || '').trim();
      if (!u) return '';
      const dzMatch = u.match(/\/images\/cover\/([a-z0-9]+)\//i);
      if (dzMatch?.[1]) return `dzcover:${dzMatch[1].toLowerCase()}`;
      return u
        .split('?')[0]
        .replace(/-\d+x\d+\./, '.')
        .replace(/\/\d+x\d+bb/, '/artwork')
        .toLowerCase();
    };

    const extractHomeCoreTitleKey = (rawTitle: string): string => {
      const cleaned = cleanTitleForMatch(rawTitle)
        .replace(/\s*[-–—]\s*(?:piano|special|arabic|punjabi|bengali|bhojpuri|tamil|telugu|hindi|english|acoustic|unplugged|reprise|ambient|lofi|lo-fi|chipmunks?|hardstyle|hypertechno|a\s*capp?ella|version).*$/i, '')
        .replace(/\b(?:piano\s+special|arabic\s+version|punjabi\s+version|bengali\s+version|bhojpuri\s+version|on\s+vacation\s+version|ambient\s+version|a\s*capp?ella|acapp?ella)\b/gi, '');
      return normalizeForComparison(cleaned);
    };

    const mergeDiverseCategory = (
      lists: any[][],
      maxCount = 12,
      blockedArtwork?: Set<string>,
      maxPerArtist = 2,
      categorySeed = '',
      genreTag?: string
    ): any[] => {
      const isBollywoodTrack = String(genreTag || '').toLowerCase() === 'bollywood';
      const DEVOTIONAL_GUARD_RE =
        /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|gayatri|hanuman|bajrang|ganesh|ganpati|shiv\s*tandav|shiv\s*stotra|bholenath|shree\s*ram|jai\s*shri\s*ram|devotional|bhakti)\b/i;

      // Interleave across lists round-robin so multiple queries/artists appear evenly from the very first track
      const cleanLists = lists.map((list, idx) => {
        const filtered = (list || []).filter(
          (t) =>
            t &&
            t.id &&
            t.title &&
            t.artist &&
            !isJunkMusicText(t.title, genreTag || '') &&
            !isFakeCompilationOrBootleg(t.title, t.artist, t.album, genreTag || '') &&
            !isPlaylistOrCompilationAlbumServer(t.album, t.artist, t.title, genreTag || '') &&
            !isLiveConcertAlbumServer(t.album, genreTag || '') &&
            !isCompilationArtworkUrlServer(t.highResArtworkUrl || t.artworkUrl) &&
            !(isBollywoodTrack && DEVOTIONAL_GUARD_RE.test(`${t.title} ${t.album || ''} ${t.artist}`))
        );
        return categorySeed ? seededShuffle(filtered, `${seedBase}:${categorySeed}:${idx}`) : filtered;
      });
      const candidates = interleaveLists(cleanLists);
      const selected: any[] = [];
      const seenIds = new Set<string>();
      const seenTitles = new Set<string>();
      const seenArtworks = new Set<string>(blockedArtwork ? Array.from(blockedArtwork) : []);
      const seenAlbums = new Set<string>();
      const artistCounts = new Map<string, number>();

      // Pass 1: strictly unique title, unique artwork, unique album, AND artist diversity cap
      for (const t of candidates) {
        if (selected.length >= maxCount) break;
        const art = upgradeArtwork(t.highResArtworkUrl || t.artworkUrl);
        if (!art) continue;
        const artKey = artworkKeyOf({ artworkUrl: art });
        const titleKey = extractHomeCoreTitleKey(t.title);
        const albumKey = normalizeForComparison(t.album || '');
        const artistKey = normalizePrimaryArtistKey(t.artist);

        if (seenIds.has(t.id) || (titleKey && seenTitles.has(titleKey))) continue;
        if (artKey && seenArtworks.has(artKey)) continue;
        if (albumKey && albumKey.length >= 3 && seenAlbums.has(albumKey)) continue;
        if (artistKey && (artistCounts.get(artistKey) || 0) >= maxPerArtist) continue;

        seenIds.add(t.id);
        if (titleKey) seenTitles.add(titleKey);
        if (artKey) seenArtworks.add(artKey);
        if (albumKey && albumKey.length >= 3) seenAlbums.add(albumKey);
        if (artistKey) artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1);

        selected.push({
          ...t,
          genre: t.genre || genreTag,
          artworkUrl: art,
          highResArtworkUrl: art,
        });
      }

      // Pass 2: allow same album if artwork differs & bump artist cap slightly if still short
      if (selected.length < maxCount) {
        const relaxedCap = maxPerArtist + 1;
        for (const t of candidates) {
          if (selected.length >= maxCount) break;
          const art = upgradeArtwork(t.highResArtworkUrl || t.artworkUrl);
          if (!art) continue;
          const artKey = artworkKeyOf({ artworkUrl: art });
          const titleKey = extractHomeCoreTitleKey(t.title);
          const artistKey = normalizePrimaryArtistKey(t.artist);

          if (seenIds.has(t.id) || (titleKey && seenTitles.has(titleKey))) continue;
          if (artKey && seenArtworks.has(artKey)) continue;
          if (artistKey && (artistCounts.get(artistKey) || 0) >= relaxedCap) continue;

          seenIds.add(t.id);
          if (titleKey) seenTitles.add(titleKey);
          if (artKey) seenArtworks.add(artKey);
          if (artistKey) artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1);

          selected.push({
            ...t,
            genre: t.genre || genreTag,
            artworkUrl: art,
            highResArtworkUrl: art,
          });
        }
      }

      // Pass 3: STILL enforce unique artwork & core title so duplicate movie posters NEVER appear in a row
      if (selected.length < maxCount) {
        const maxFallbackCap = maxPerArtist + 2;
        for (const t of candidates) {
          if (selected.length >= maxCount) break;
          const art = upgradeArtwork(t.highResArtworkUrl || t.artworkUrl);
          if (!art) continue;
          const artKey = artworkKeyOf({ artworkUrl: art });
          const titleKey = extractHomeCoreTitleKey(t.title);
          const artistKey = normalizePrimaryArtistKey(t.artist);
          if (seenIds.has(t.id) || (titleKey && seenTitles.has(titleKey))) continue;
          if (artKey && seenArtworks.has(artKey)) continue;
          if (artistKey && (artistCounts.get(artistKey) || 0) >= maxFallbackCap) continue;
          seenIds.add(t.id);
          if (titleKey) seenTitles.add(titleKey);
          if (artKey) seenArtworks.add(artKey);
          if (artistKey) artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1);
          selected.push({
            ...t,
            genre: t.genre || genreTag,
            artworkUrl: art,
            highResArtworkUrl: art,
          });
        }
      }

      return selected.slice(0, maxCount);
    };

    const HOME_KNOCKOFF_FILTER =
      /\b(nu rock city|cover up|jenny clifford|live from apple music|apple\s+music\s+live:?|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|melodies\s+of\b|moments\s+with\b|sufi\s+version|tribute to|made famous by|in the style of|karaoke|instrumental|8-bit|lullaby|rockabye|sped up|slowed|reverb|nightcore|northern lights quintet|your anxiety buddy|dark vibes|sound tower|melody fall|tuneit|jima|deezer\s+sessions?|piano\s+(?:special|version|cover)|ambient\s+version|piano\s+house|chill\s+house|hypertechno|hardstyle|chipmunks?|on\s+vacation\s+version|arabic\s+version|a\s*capp?ella|acapp?ella|reggae\s+version|unreale?a?sed|zzang|ameritz|pianoflood|emeraldwave|glowave|melodyz\s+town|atlantic\s+notes|instrutalica|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|lumina\s+lux|deep\s+wave|dhruv\s+gandhi|joongle|nøvacore|novacore)\b/i;

    const HOME_HOLIDAY_REGEX =
      /\b(?:christmas|xmas|christmastime|feliz\s+navidad|carol\s+of\s+the\s+bells|home\s+alone|merry\s+guffmas|guffmas|rudolph|reindeer|frosty\s+the\s+snowman|santa\s+claus|santa\s+tell\s+me|jingle\s+bells|rockin\s+around|mistletoe|sleigh|silent\s+night|winter\s+wonderland|underneath\s+the\s+tree|all\s+i\s+want\s+for\s+christmas|last\s+christmas|white\s+christmas|holly\s+jolly|let\s+it\s+snow|kelly\s+clarkson|brenda\s+lee|burl\s+ives|andy\s+williams|bobby\s+helms|wham!|boney\s+m\.?)\b/i;

    const HOME_RSS_SPAM_RE =
      /\b(?:crewkerne|gazette|may\s+the\s+lord|soul\s+archive|archive\s+room|bismark|brother\s+joe|imael\s+angel|cali\s+bee|temper\s+city|stella\s+lefty|riley\s+green|rustic\s+drifter|guffmas|gtavi|grand\s+theft\s+auto|ministry|worship)\b/i;

    const HOME_VERIFIED_POP_RSS_ARTISTS_RE =
      /\b(?:taylor\s+swift|olivia\s+rodrigo|tate\s+mcrae|ariana\s+grande|tame\s+impala|sabrina\s+carpenter|billie\s+eilish|bruno\s+mars|lady\s+gaga|the\s+weeknd|dua\s+lipa|ed\s+sheeran|post\s+malone|harry\s+styles|doja\s+cat|drake|kendrick\s+lamar|sza|chappell\s+roan|charli\s+xcx|gracie\s+abrams|benson\s+boone|teddy\s+swims|hozier|lana\s+del\s+rey|bad\s+bunny|justin\s+bieber|shawn\s+mendes|katy\s+perry|miley\s+cyrus|adele|coldplay|imagine\s+dragons|maroon\s+5|selena\s+gomez|khalid|camila\s+cabello|sia|rihanna|beyonce|beyonc[eé]|eminem|travis\s+scott|future|metro\s+boomin|jennie|ros[eé]|lisa|jung\s+kook|bts|blackpink|stray\s+kids|morgan\s+wallen|shaboozey|alex\s+warren|lola\s+young|sombr|ravyn\s+lenae|myles\s+smith)\b/i;

    const isHomeLiveAcousticOrMashupNoise = (title: string, artist: string, album = '', query = ''): boolean => {
      const combined = `${title} ${artist} ${album}`;
      if (/[\u0600-\u06FF\u0590-\u05FF]/.test(combined)) return true;
      const coreTitle = cleanTitleForMatch(title);
      if (/\s+x\s+/i.test(coreTitle) && !/\s+x\s+/i.test(query)) return true;
      if (
        !/\b(?:live|acoustic|unplugged)\b/i.test(query) &&
        /(?:[\(\[-]\s*(?:live(?:\s+(?:in|at|from))?|acoustic|unplugged)\b|\blive\s+in\s+(?:las\s+vegas|concert|paris|london|tokyo)\b)/i.test(
          `${title} ${album}`
        )
      ) {
        return true;
      }
      if (/aashiqui[-_\s]*2[-_\s]*(?:bhojpuri|bengali|gujarati|marathi|odia|assamese)/i.test(combined)) {
        return true;
      }
      return false;
    };

    const isExpectedHomeArtistMatch = (query: string, title: string, artist: string): boolean => {
      const explicitArtists = [
        'arctic monkeys', 'kordhell', 'interworld', 'dvrst', 'hensonn', 'moondeity', 'sxmpra',
        'linkin park', 'coldplay', 'imagine dragons', 'onerepublic', 'foo fighters', 'queen',
        'fort minor', 'dean lewis', 'lewis capaldi', 'adele', 'olivia rodrigo', 'tate mcrae', 'sam smith',
        'eminem', 'kanye west', 'alan walker', 'martin garrix', 'avicii', 'calvin harris', 'marshmello', 'kygo', 'david guetta',
        'the weeknd', 'dua lipa', 'bruno mars', 'ed sheeran', 'sabrina carpenter', 'billie eilish', 'taylor swift',
        'cigarettes after sex', 'lana del rey', 'lauv', 'khalid', 'shawn mendes', 'charlie puth',
        'atif aslam', 'arijit singh', 'jubin nautiyal', 'pritam', 'vishal mishra', 'sachin jigar', 'sachin-jigar',
        'armaan malik', 'b praak', 'darshan raval', 'shreya ghoshal', 'sidhu moose', 'diljit dosanjh',
        'karan aujla', 'ap dhillon', 'shubh', 'guru randhawa', 'arjan dhillon', 'anirudh',
      ];
      const qLow = query.toLowerCase();
      const aLow = artist.toLowerCase();
      const tLow = title.toLowerCase();
      for (const ea of explicitArtists) {
        if (qLow.includes(ea)) {
          if (!aLow.includes(ea)) return false;
          if (tLow.includes(ea) && !aLow.includes(ea)) return false;
        }
      }
      return true;
    };

    const fetchItunesCategory = async (query: string, limit = 14, expectedLanguage?: string) => {
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=${limit + 10}`;
        const r = await fetch(url, { signal: AbortSignal.timeout(3800) });
        if (!r.ok) return [];
        const data = await r.json();
        const results = data?.results || [];
        const tracks: any[] = [];
        const seenTitleKeys = new Set<string>();
        const seenArtKeys = new Set<string>();
        for (const item of results) {
          if (!item?.trackName || !item?.artistName) continue;
          const tTitle = decodeHtmlEntities(item.trackName);
          const tArtist = decodeHtmlEntities(item.artistName);
          const tAlbum = decodeHtmlEntities(item.collectionName || '');
          const genreName = String(item.primaryGenreName || '').toLowerCase();
          const durSec = item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210;
          if (durSec < 75) continue;
          if (expectedLanguage === 'hindi' && /\b(?:holiday|christmas|children|christian|gospel|country|j-pop|k-pop)\b/i.test(genreName)) {
            continue;
          }
          if (
            isJunkMusicText(tTitle, query) ||
            isJunkMusicText(tArtist, query) ||
            isCorporateOrMovieArtistNoise(tArtist, tTitle, tAlbum) ||
            isFakeCompilationOrBootleg(tTitle, tArtist, tAlbum, query) ||
            isPlaylistOrCompilationAlbumServer(tAlbum, tArtist, tTitle, query) ||
            isLiveConcertAlbumServer(tAlbum, query) ||
            isCompilationArtworkUrlServer(item.artworkUrl100) ||
            isArtistNameStuffedImpostor(tTitle, tArtist, 0, 100000) ||
            HOME_KNOCKOFF_FILTER.test(`${tTitle} ${tArtist} ${tAlbum}`) ||
            HOME_HOLIDAY_REGEX.test(`${tTitle} ${tArtist} ${tAlbum}`) ||
            isHomeLiveAcousticOrMashupNoise(tTitle, tArtist, tAlbum, query) ||
            !isExpectedHomeArtistMatch(query, tTitle, tArtist)
          ) {
            continue;
          }
          if (/phonk/i.test(query) && /hilary duff|kids|soundtrack|disney/i.test(`${tArtist} ${tAlbum}`)) {
            continue;
          }
          const artwork = upgradeArtwork(item.artworkUrl100);
          if (!artwork) continue;
          const dedupKey = extractHomeCoreTitleKey(tTitle);
          const artKey = artworkKeyOf({ artworkUrl: artwork });
          if ((dedupKey && seenTitleKeys.has(dedupKey)) || (artKey && seenArtKeys.has(artKey))) continue;
          if (dedupKey) seenTitleKeys.add(dedupKey);
          if (artKey) seenArtKeys.add(artKey);
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(tTitle)}&artist=${encodeURIComponent(tArtist)}`;
          tracks.push({
            id: `itunes-home-${item.trackId}`,
            title: tTitle,
            artist: tArtist,
            album: tAlbum || undefined,
            durationSeconds: durSec,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            primarySource: 'itunes',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'itunes',
                providerTrackId: String(item.trackId),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: streamUrl,
              },
            ],
          });
          if (tracks.length >= limit) break;
        }
        return tracks;
      } catch {
        return [];
      }
    };

    const fetchSaavnCategory = async (query: string, limit = 16, expectedLanguage?: string) => {
      try {
        const results = await fetchSaavnResults(query, limit + 18, 4800);
        if (results.length === 0) return await fetchItunesCategory(query, limit, expectedLanguage);
        const tracks: any[] = [];
        const seenTitleKeys = new Set<string>();
        const seenArtKeys = new Set<string>();
        const sortedSaavn = [...results].sort(
          (a: any, b: any) => (parseInt(b?.play_count || '0', 10) || 0) - (parseInt(a?.play_count || '0', 10) || 0)
        );
        for (const item of sortedSaavn) {
          if (!item || !item.title) continue;
          const durSec = item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210;
          if (durSec < 75) continue;
          const { title, artist, album } = extractSaavnTrackMetadata(item);
          const itemLang = String(item.language || '').toLowerCase().trim();
          const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
          if (expectedLanguage === 'hindi' && plays > 0 && plays < 25000) continue;
          if (expectedLanguage === 'party' && plays > 0 && plays < 50000) continue;
          if (expectedLanguage === 'devotional' && plays > 0 && plays < 5000) continue;
          if (!expectedLanguage && plays > 0 && plays < 10000) continue;
          if (
            expectedLanguage === 'hindi' &&
            itemLang &&
            /^(?:bhojpuri|bengali|gujarati|marathi|odia|oriya|assamese|rajasthani|maithili|chhattisgarhi|kannada|malayalam|tamil|telugu|punjabi|haryanvi)$/i.test(
              itemLang
            )
          ) {
            continue;
          }
          if (
            expectedLanguage === 'hindi' &&
            /(?:bhojpuri|bengali|gujarati|marathi|odia|assamese|arabic)\s*(?:version|song)?/i.test(
              `${title} ${album} ${item.image || ''}`
            )
          ) {
            continue;
          }
          if (
            artist === 'Unknown Artist' ||
            isJunkMusicText(title, query) ||
            isJunkMusicText(artist, query) ||
            isFakeCompilationOrBootleg(title, artist, album, query) ||
            isPlaylistOrCompilationAlbumServer(album, artist, title, query) ||
            isLiveConcertAlbumServer(album, query) ||
            isCompilationArtworkUrlServer(item.image) ||
            isArtistNameStuffedImpostor(title, artist, plays, 0) ||
            HOME_KNOCKOFF_FILTER.test(`${title} ${artist} ${album}`) ||
            HOME_HOLIDAY_REGEX.test(`${title} ${artist} ${album}`) ||
            isHomeLiveAcousticOrMashupNoise(title, artist, album, query) ||
            !isExpectedHomeArtistMatch(query, title, artist)
          ) {
            continue;
          }
          const artwork = upgradeArtwork(item.image);
          if (!artwork) continue;
          const dedupKey = extractHomeCoreTitleKey(title);
          const artKey = artworkKeyOf({ artworkUrl: artwork });
          if ((dedupKey && seenTitleKeys.has(dedupKey)) || (artKey && seenArtKeys.has(artKey))) continue;
          if (dedupKey) seenTitleKeys.add(dedupKey);
          if (artKey) seenArtKeys.add(artKey);
          const directDec = item.more_info?.encrypted_media_url ? decryptSaavnUrl(item.more_info.encrypted_media_url) : '';
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}${directDec ? `&streamUrl=${encodeURIComponent(directDec)}` : ''}`;

          tracks.push({
            id: `saavn-home-${item.id}`,
            title,
            artist,
            album: album || undefined,
            durationSeconds: durSec,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            playCount: plays || undefined,
            language: itemLang || undefined,
            primarySource: 'saavn',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'saavn',
                providerTrackId: String(item.id),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: streamUrl,
              },
            ],
          });
        }
        if (tracks.length < 4) {
          const fallback = await fetchItunesCategory(query, limit, expectedLanguage);
          for (const ft of fallback) {
            const dk = extractHomeCoreTitleKey(ft.title);
            const ak = artworkKeyOf(ft);
            if ((dk && seenTitleKeys.has(dk)) || (ak && seenArtKeys.has(ak))) continue;
            if (dk) seenTitleKeys.add(dk);
            if (ak) seenArtKeys.add(ak);
            tracks.push(ft);
            if (tracks.length >= limit) break;
          }
          return tracks;
        }
        return tracks;
      } catch {
        return await fetchItunesCategory(query, limit, expectedLanguage);
      }
    };

    const fetchDeezerCategory = async (query: string, limit = 16) => {
      try {
        const url = `https://api.deezer.com/search/track?q=${encodeURIComponent(query)}&limit=${limit + 10}`;
        const r = await fetch(url, { signal: AbortSignal.timeout(3500) });
        if (!r.ok) return await fetchItunesCategory(query, limit);
        const data = await r.json();
        const rawResults = Array.isArray(data?.data) ? data.data : [];
        const results = [...rawResults].sort((a: any, b: any) => (b?.rank || 0) - (a?.rank || 0));
        const tracks: any[] = [];
        const seenTitleKeys = new Set<string>();
        const seenArtKeys = new Set<string>();
        for (const item of results) {
          if (!item.title || !item.preview) continue;
          const albumTitle = item.album?.title || '';
          const artist = item.artist?.name || 'Artist';
          const dzRank = item.rank || 0;
          const rawDzArt = item.album?.cover_xl || item.album?.cover_big || item.album?.cover_medium || '';
          if (
            isJunkMusicText(item.title, query) ||
            isJunkMusicText(artist, query) ||
            isCorporateOrMovieArtistNoise(artist, item.title, albumTitle) ||
            isFakeCompilationOrBootleg(item.title, artist, albumTitle, query) ||
            isPlaylistOrCompilationAlbumServer(albumTitle, artist, item.title, query) ||
            isLiveConcertAlbumServer(albumTitle, query) ||
            isCompilationArtworkUrlServer(rawDzArt) ||
            isArtistNameStuffedImpostor(item.title, artist, 0, dzRank) ||
            HOME_KNOCKOFF_FILTER.test(`${item.title} ${artist} ${albumTitle}`) ||
            HOME_HOLIDAY_REGEX.test(`${item.title} ${artist} ${albumTitle}`) ||
            isHomeLiveAcousticOrMashupNoise(item.title, artist, albumTitle, query) ||
            !isExpectedHomeArtistMatch(query, item.title, artist)
          ) {
            continue;
          }
          const artwork = upgradeArtwork(rawDzArt);
          if (!artwork) continue;
          const dedupKey = extractHomeCoreTitleKey(item.title);
          const artKey = artworkKeyOf({ artworkUrl: artwork });
          if ((dedupKey && seenTitleKeys.has(dedupKey)) || (artKey && seenArtKeys.has(artKey))) continue;
          if (dedupKey) seenTitleKeys.add(dedupKey);
          if (artKey) seenArtKeys.add(artKey);
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(item.title)}&artist=${encodeURIComponent(artist)}`;

          tracks.push({
            id: `deezer-home-${item.id}`,
            title: item.title,
            artist,
            album: albumTitle || undefined,
            durationSeconds: item.duration || 210,
            rank: dzRank,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(item.id),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: streamUrl,
              },
            ],
          });
          if (tracks.length >= limit) break;
        }
        if (tracks.length < 4) {
          const fallback = await fetchItunesCategory(query, limit);
          for (const ft of fallback) {
            const dk = extractHomeCoreTitleKey(ft.title);
            const ak = artworkKeyOf(ft);
            if ((dk && seenTitleKeys.has(dk)) || (ak && seenArtKeys.has(ak))) continue;
            if (dk) seenTitleKeys.add(dk);
            if (ak) seenArtKeys.add(ak);
            tracks.push(ft);
            if (tracks.length >= limit) break;
          }
          return tracks;
        }
        return tracks;
      } catch {
        return await fetchItunesCategory(query, limit);
      }
    };

    let baseCatalog: {
      national: any;
      international: any;
      party: any[];
      trending: any[];
      recommendedBase: any[];
      topCharts: any[];
      featuredArtists: any[];
    } | null =
      !forceRefresh &&
      homeBaseCache &&
      homeBaseCache.cycleKey === cycleKey &&
      homeBaseCache.refreshNonce === homeFeedRefreshNonce &&
      Date.now() - homeBaseCache.timestamp < 12 * 60 * 60 * 1000
        ? homeBaseCache.data
        : null;

    if (!baseCatalog) {
      // 12-hour rotating broad multi-artist & popular authentic studio query pools
      const bollywoodQueries = pickDailyQueries(
        [
          'Arijit Singh',
          'Pritam',
          'Vishal Mishra',
          'Jubin Nautiyal',
          'Sachin-Jigar',
          'Atif Aslam',
          'Armaan Malik',
          'Shreya Ghoshal',
          'Mithoon',
          'KK',
          'Sonu Nigam',
          'Amit Trivedi',
        ],
        6,
        `${seedBase}:bollywood`
      );

      const punjabiQueries = pickDailyQueries(
        [
          'Diljit Dosanjh',
          'Karan Aujla',
          'AP Dhillon',
          'Sidhu Moose Wala',
          'Shubh',
          'Guru Randhawa',
          'Arjan Dhillon',
          'Talwiinder',
        ],
        5,
        `${seedBase}:punjabi`
      );

      const haryanviQueries = pickDailyQueries(
        [
          'Dhanda Nyoliwala',
          'Masoom Sharma',
          'Renuka Panwar',
          'Khasa Aala Chahar',
          'Gulzaar Chhaniwala',
          'Sumit Goswami',
          'Raju Punjabi',
          'KD Desi Rock',
          'Ajay Hooda',
          'Bintu Pabra',
          'Amit Saini Rohtakiya',
        ],
        5,
        `${seedBase}:haryanvi`
      );

      const devotionalQueries = pickDailyQueries(
        [
          'Hanuman Chalisa Gulshan Kumar',
          'Shiv Tandav Stotram',
          'Krishna Bhajan Jaya Kishori',
          'Hansraj Raghuwanshi Mera Bhola',
          'Anuradha Paudwal Aarti Bhajan',
          'Lakhbir Singh Lakkha Bhajan',
          'Gayatri Mantra Anuradha Paudwal',
          'Mere Ghar Ram Aaye Hain',
        ],
        5,
        `${seedBase}:devotional`
      );

      const regionalQueries = pickDailyQueries(
        [
          'Anirudh Ravichander',
          'A R Rahman Tamil',
          'Sid Sriram Telugu',
          'Devi Sri Prasad Telugu',
          'Yuvan Shankar Raja',
          'Thaman S Telugu',
        ],
        5,
        `${seedBase}:regional`
      );

      const partyQueries = pickDailyQueries(
        [
          'Kala Chashma Badshah',
          'Kar Gayi Chull',
          'Ghungroo War',
          'Tauba Tauba Karan Aujla',
          'Bijlee Bijlee Harrdy Sandhu',
          'Bom Diggy Diggy',
          'Badtameez Dil',
          'Nashe Si Chadh Gayi',
          'Dua Lipa Levitating',
          'Bruno Mars Uptown Funk',
          'Pitbull Give Me Everything',
          'Calvin Harris Summer',
        ],
        6,
        `${seedBase}:party`
      );

      const phonkQueries = pickDailyQueries(
        [
          'DVRST',
          'Kordhell',
          'Hensonn',
          'MoonDeity',
          'INTERWORLD',
          'SXMPRA',
          'Ghostface Playa',
        ],
        5,
        `${seedBase}:phonk`
      );

      const romanticQueries = pickDailyQueries(
        [
          'Ed Sheeran',
          'Arijit Singh Love',
          'Shawn Mendes',
          'Darshan Raval',
          'Charlie Puth',
          'Bruno Mars',
          'Sachet Parampara',
        ],
        5,
        `${seedBase}:romantic`
      );

      const relaxQueries = pickDailyQueries(
        [
          'Billie Eilish',
          'Lauv',
          'Cigarettes After Sex',
          'Prateek Kuhad',
          'Khalid',
          'Lana Del Rey',
          'Coldplay',
        ],
        5,
        `${seedBase}:relax`
      );

      const sadQueries = pickDailyQueries(
        [
          'Adele',
          'Lewis Capaldi',
          'B Praak',
          'Dean Lewis',
          'Olivia Rodrigo',
          'Tate McRae',
          'Sam Smith',
        ],
        5,
        `${seedBase}:sad`
      );

      const motivQueries = pickDailyQueries(
        [
          'Eminem',
          'The Score Unstoppable',
          'Linkin Park',
          'Imagine Dragons',
          'Fort Minor Remember The Name',
          'Kanye West',
          'Zinda Bhaag Milkha',
          'Kar Har Maidaan Fateh',
        ],
        5,
        `${seedBase}:motiv`
      );

      const rockQueries = pickDailyQueries(
        [
          'Imagine Dragons',
          'Coldplay',
          'OneRepublic',
          'Arctic Monkeys',
          'Linkin Park',
          'Foo Fighters',
          'Queen',
        ],
        5,
        `${seedBase}:rock`
      );

      const edmQueries = pickDailyQueries(
        [
          'Alan Walker',
          'Martin Garrix',
          'Avicii',
          'Calvin Harris',
          'Marshmello',
          'Kygo',
          'David Guetta',
        ],
        5,
        `${seedBase}:edm`
      );

      const fetchIntlOrIndianCategory = (q: string, limit = 16) =>
        /\b(arijit|darshan|sachet|prateek|b\s*praak|zinda\s+bhaag|kar\s+har\s+maidaan|bollywood|hindi|badshah|karan\s+aujla|harrdy|kala\s+chashma|kar\s+gayi\s+chull|ghungroo|tauba\s+tauba|bijlee|bom\s+diggy|badtameez|nashe\s+si)\b/i.test(
          q
        )
          ? fetchSaavnCategory(q, limit)
          : fetchDeezerCategory(q, limit);

      const [
        bollyLists,
        punjabiLists,
        haryanviLists,
        devotionalLists,
        regionalLists,
        partyLists,
        deezerChartRes,
        itunesRssRes,
        itunesUkRssRes,
        phonkLists,
        romanticSaavnLists,
        relaxSaavnLists,
        sadLists,
        motivSaavnLists,
        rockLists,
        edmLists,
        dailyGlobalExtra,
        curatedPopSupplement,
        curatedGlobalSupplement,
      ] = await Promise.all([
        Promise.all(bollywoodQueries.map((q) => fetchSaavnCategory(q, 16, 'hindi'))),
        Promise.all(punjabiQueries.map((q) => fetchSaavnCategory(q, 16))),
        Promise.all(haryanviQueries.map((q) => fetchSaavnCategory(q, 12))),
        Promise.all(devotionalQueries.map((q) => fetchSaavnCategory(q, 14, 'devotional'))),
        Promise.all(regionalQueries.map((q) => fetchSaavnCategory(q, 14))),
        Promise.all(partyQueries.map((q) => fetchIntlOrIndianCategory(q, 14))),
        fetch('https://api.deezer.com/chart/0/tracks?limit=35', { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => ({ data: [] })),
        fetch('https://itunes.apple.com/us/rss/topsongs/limit=35/json', { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => ({ feed: { entry: [] } })),
        fetch('https://itunes.apple.com/gb/rss/topsongs/limit=35/json', { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => ({ feed: { entry: [] } })),
        Promise.all(phonkQueries.map((q) => fetchDeezerCategory(q, 14))),
        Promise.all(romanticQueries.map((q) => fetchIntlOrIndianCategory(q, 16))),
        Promise.all(relaxQueries.map((q) => fetchIntlOrIndianCategory(q, 16))),
        Promise.all(sadQueries.map((q) => fetchIntlOrIndianCategory(q, 16))),
        Promise.all(motivQueries.map((q) => fetchIntlOrIndianCategory(q, 16))),
        Promise.all(rockQueries.map((q) => fetchDeezerCategory(q, 16))),
        Promise.all(edmQueries.map((q) => fetchDeezerCategory(q, 16))),
        fetchDeezerCategory(
          pickDailyQueries(['The Weeknd', 'Dua Lipa', 'Bruno Mars', 'Post Malone', 'Sabrina Carpenter'], 1, `${seedBase}:gextra`)[0],
          14
        ),
        (() => {
          const fetchCuratedHit = async (
            fetcher: (q: string, limit?: number) => Promise<any[]>,
            artist: string,
            title: string,
            limit: number
          ) => {
            const list = await fetcher(`${artist} ${title}`, limit);
            const aToks = normalizeForComparison(artist).split(' ').filter((w) => w.length >= 2);
            const tToks = normalizeForComparison(title).split(' ').filter((w) => w.length >= 3);
            return (list || []).filter((t: any) => {
              const ca = normalizeForComparison(t?.artist || '');
              const ct = normalizeForComparison(t?.title || '');
              const artistOk = aToks.length === 0 || aToks.every((w) => hasWholeWord(ca, w));
              const titleOk =
                tToks.length === 0 ||
                tToks.filter((w) => hasWholeWord(ct, w)).length >= Math.min(tToks.length, Math.max(1, Math.ceil(tToks.length * 0.5)));
              return artistOk && titleOk;
            });
          };
          return Promise.all([
            ...[
              ['Sabrina Carpenter', 'Espresso'],
              ['Bruno Mars', 'Die With A Smile'],
              ['Billie Eilish', 'Birds of a Feather'],
              ['Ed Sheeran', 'Shape of You'],
              ['Taylor Swift', 'Cruel Summer'],
              ['Ariana Grande', 'we cant be friends'],
            ].map(([a, t]) => fetchCuratedHit(fetchDeezerCategory, a, t, 5)),
            ...[
              ['Dua Lipa', 'Houdini'],
              ['Chappell Roan', 'Good Luck Babe'],
              ['Benson Boone', 'Beautiful Things'],
              ['Harry Styles', 'As It Was'],
              ['Olivia Rodrigo', 'vampire'],
              ['Gracie Abrams', 'That So True'],
              ['Tate McRae', 'greedy'],
              ['Teddy Swims', 'Lose Control'],
            ].map(([a, t]) => fetchCuratedHit(fetchItunesCategory, a, t, 6)),
          ]);
        })(),
        Promise.all(
          [
            ['The Weeknd', 'Blinding Lights'],
            ['Dua Lipa', 'Levitating'],
            ['Tame Impala', 'Dracula'],
            ['Lady Gaga', 'Abracadabra'],
          ].map(async ([a, t]) => {
            const list = await fetchDeezerCategory(`${a} ${t}`, 6);
            const aToks = normalizeForComparison(a).split(' ').filter((w) => w.length >= 2);
            return (list || []).filter((item: any) => aToks.every((w) => hasWholeWord(normalizeForComparison(item?.artist || ''), w)));
          })
        ),
      ]);

      // Process International Global (Deezer chart + filtered UK RSS + curated global hits)
      const rawGlobal: any[] = [];
      for (const globalGroup of curatedGlobalSupplement) {
        for (const t of (globalGroup || []).slice(0, 2)) {
          rawGlobal.push(t);
        }
      }
      if (Array.isArray(deezerChartRes?.data)) {
        for (const t of deezerChartRes.data) {
          if (!t.title) continue;
          const artist = t.artist?.name || 'Artist';
          const album = t.album?.title || undefined;
          const rawDzArt = t.album?.cover_xl || t.album?.cover_big || t.album?.cover_medium || '';
          if (
            isJunkMusicText(t.title, 'global') ||
            isJunkMusicText(artist, 'global') ||
            isCorporateOrMovieArtistNoise(artist, t.title, album || '') ||
            isFakeCompilationOrBootleg(t.title, artist, album, 'global') ||
            isPlaylistOrCompilationAlbumServer(album, artist, t.title, 'global') ||
            isLiveConcertAlbumServer(album, 'global') ||
            isCompilationArtworkUrlServer(rawDzArt) ||
            isArtistNameStuffedImpostor(t.title, artist, 0, t.rank || 0) ||
            HOME_KNOCKOFF_FILTER.test(`${t.title} ${artist} ${album || ''}`) ||
            HOME_HOLIDAY_REGEX.test(`${t.title} ${artist} ${album || ''}`) ||
            isHomeLiveAcousticOrMashupNoise(t.title, artist, album || '', 'global')
          ) {
            continue;
          }
          const artwork = upgradeArtwork(rawDzArt);
          if (!artwork) continue;
          rawGlobal.push({
            id: `deezer-global-${t.id}`,
            title: t.title,
            artist,
            album,
            durationSeconds: t.duration || 210,
            rank: t.rank || 0,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(t.id),
                streamUrl: `/api/stream/audio?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(artist)}`,
                isFullTrack: true,
                isDownloadable: true,
              },
            ],
          });
        }
      }
      const isVerifiedRssEntry = (title: string, artist: string, album: string | undefined, categoryTag: string): boolean => {
        if (!title || !artist) return false;
        const combined = `${title} ${artist} ${album || ''}`;
        if (
          isJunkMusicText(title, categoryTag) ||
          isJunkMusicText(artist, categoryTag) ||
          isCorporateOrMovieArtistNoise(artist, title, album || '') ||
          isFakeCompilationOrBootleg(title, artist, album, categoryTag) ||
          isPlaylistOrCompilationAlbumServer(album, artist, title, categoryTag) ||
          isLiveConcertAlbumServer(album, categoryTag) ||
          HOME_KNOCKOFF_FILTER.test(combined) ||
          HOME_HOLIDAY_REGEX.test(combined) ||
          HOME_RSS_SPAM_RE.test(combined) ||
          isHomeLiveAcousticOrMashupNoise(title, artist, album || '', categoryTag)
        ) {
          return false;
        }
        const albStr = String(album || '').trim();
        const isSingleRelease = /\s-\s*Single$/i.test(albStr) || !albStr;
        if ((categoryTag === 'pop' || categoryTag === 'global' || isSingleRelease) && !HOME_VERIFIED_POP_RSS_ARTISTS_RE.test(artist)) {
          return false;
        }
        return true;
      };

      const ukEntries = itunesUkRssRes?.feed?.entry || [];
      if (Array.isArray(ukEntries)) {
        for (const e of ukEntries) {
          const title = e['im:name']?.label;
          const artist = e['im:artist']?.label;
          const album = e['im:collection']?.['im:name']?.label || undefined;
          const rawArt = e['im:image']?.[2]?.label || '';
          const artwork = upgradeArtwork(rawArt);
          if (title && artist && artwork && isVerifiedRssEntry(title, artist, album, 'global')) {
            const slug = sanitizeFilename(`${artist}_${title}`).toLowerCase();
            const rssId = e.id?.attributes?.['im:id'] || slug;
            rawGlobal.push({
              id: `itunes-global-${rssId}`,
              title,
              artist,
              album,
              durationSeconds: 210,
              artworkUrl: artwork,
              highResArtworkUrl: artwork,
              primarySource: 'itunes',
              playbackType: 'full',
              hasOfficialVideo: true,
              availableSources: [
                {
                  provider: 'itunes',
                  providerTrackId: String(rssId),
                  streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
                  isFullTrack: true,
                  isDownloadable: true,
                },
              ],
            });
          }
        }
      }

      // Process International Pop (curated pop chart hits + holiday-filtered US Apple RSS)
      const rawPop: any[] = [];
      const seenPopKeys = new Set<string>();
      for (const popGroup of curatedPopSupplement) {
        for (const t of (popGroup || []).slice(0, 3)) {
          const slug = sanitizeFilename(`${t.artist}_${t.title}`).toLowerCase();
          if (!seenPopKeys.has(slug)) {
            seenPopKeys.add(slug);
            rawPop.push(t);
          }
        }
      }
      const entries = itunesRssRes?.feed?.entry || [];
      if (Array.isArray(entries)) {
        for (const e of entries) {
          const title = e['im:name']?.label;
          const artist = e['im:artist']?.label;
          const album = e['im:collection']?.['im:name']?.label || undefined;
          const rawArt = e['im:image']?.[2]?.label || '';
          const artwork = upgradeArtwork(rawArt);
          if (title && artist && artwork && isVerifiedRssEntry(title, artist, album, 'pop')) {
            const slug = sanitizeFilename(`${artist}_${title}`).toLowerCase();
            if (seenPopKeys.has(slug)) continue;
            seenPopKeys.add(slug);
            const rssId = e.id?.attributes?.['im:id'] || slug;
            rawPop.push({
              id: `itunes-pop-${rssId}`,
              title,
              artist,
              album,
              durationSeconds: 210,
              artworkUrl: artwork,
              highResArtworkUrl: artwork,
              primarySource: 'itunes',
              playbackType: 'full',
              hasOfficialVideo: true,
              availableSources: [
                {
                  provider: 'itunes',
                  providerTrackId: String(rssId),
                  streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
                  isFullTrack: true,
                  isDownloadable: true,
                },
              ],
            });
          }
        }
      }

      const DEVOTIONAL_HOME_TITLE_REGEX =
        /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|gayatri|hanuman|bajrang|ganesh|ganpati|shiv\s*tandav|mahadev|bhole|bholenath|bhandari|kanha|radhe|achyutam|raghupati|mere\s+ghar\s+ram|har\s+har\s+shambhu|vaishno|sherawali|sai\s+baba|namah|namo\s+namo|devotional|bhakti)\b/i;
      const DEVOTIONAL_HOME_ARTIST_REGEX =
        /\b(lakhbir\s+singh|lakkha|anup\s+jalota|jaya\s+kishori|hansraj\s+raghuwanshi|narendra\s+chanchal|gulshan\s+kumar|hariharan|anuradha\s+paudwal|suresh\s+wadkar)\b/i;

      const filteredDevotionalLists = (devotionalLists || []).map((list: any[]) =>
        (list || []).filter(
          (t: any) =>
            DEVOTIONAL_HOME_TITLE_REGEX.test(`${t?.title || ''} ${t?.album || ''}`) ||
            DEVOTIONAL_HOME_ARTIST_REGEX.test(t?.artist || '')
        )
      );

      const national = {
        bollywood: mergeDiverseCategory(bollyLists, 16, undefined, 2, 'bollywood', 'Bollywood'),
        punjabi: mergeDiverseCategory(punjabiLists, 16, undefined, 2, 'punjabi', 'Punjabi'),
        haryanvi: mergeDiverseCategory(haryanviLists, 16, undefined, 2, 'haryanvi', 'Haryanvi'),
        devotional: mergeDiverseCategory(filteredDevotionalLists, 16, undefined, 2, 'devotional', 'Devotional'),
        regional: mergeDiverseCategory(regionalLists, 16, undefined, 2, 'regional', 'South Indian'),
      };

      const party = mergeDiverseCategory(partyLists, 16, undefined, 2, 'party', 'Party');

      const international = {
        global: mergeDiverseCategory([rawGlobal, dailyGlobalExtra], 16, undefined, 2, 'global', 'Global Pop'),
        pop: mergeDiverseCategory([rawPop], 16, undefined, 2, 'pop', 'Pop'),
        party,
        phonk: mergeDiverseCategory(phonkLists, 16, undefined, 2, 'phonk', 'Phonk'),
        romantic: mergeDiverseCategory(romanticSaavnLists, 16, undefined, 2, 'romantic', 'Romantic'),
        relax: mergeDiverseCategory(relaxSaavnLists, 16, undefined, 2, 'relax', 'Chill'),
        sad: mergeDiverseCategory(sadLists, 16, undefined, 2, 'sad', 'Sad'),
        motivational: mergeDiverseCategory(motivSaavnLists, 16, undefined, 2, 'motivational', 'Motivational'),
        rock: mergeDiverseCategory(rockLists, 16, undefined, 2, 'rock', 'Rock'),
        electronic: mergeDiverseCategory(edmLists, 16, undefined, 2, 'electronic', 'Electronic'),
      };

      // Trending Now: Interleave 12-hour rotated highlights from national + global charts
      const trending = mergeDiverseCategory(
        [
          national.bollywood.slice(0, 5),
          international.global.slice(0, 5),
          national.punjabi.slice(0, 5),
          party.slice(0, 4),
          international.pop.slice(0, 5),
          national.haryanvi.slice(0, 4),
          international.phonk.slice(0, 4),
          national.regional.slice(0, 3),
          international.electronic.slice(0, 3),
          international.romantic.slice(0, 3),
          national.devotional.slice(0, 2),
        ],
        16,
        undefined,
        1,
        'trending'
      );

      const trendingArtworks = new Set(trending.map((t) => artworkKeyOf(t)).filter(Boolean));

      const recommendedBase = mergeDiverseCategory(
        [
          international.pop.slice(1, 6),
          national.bollywood.slice(1, 6),
          party.slice(0, 5),
          national.punjabi.slice(0, 4),
          international.relax.slice(0, 4),
          international.rock.slice(0, 4),
        ],
        16,
        trendingArtworks,
        2,
        'recommended'
      );

      const topCharts = mergeDiverseCategory(
        [
          national.bollywood.slice(0, 6),
          international.global.slice(0, 6),
          national.punjabi.slice(0, 6),
          party.slice(0, 4),
          national.haryanvi.slice(0, 4),
          international.pop.slice(0, 5),
        ],
        18,
        undefined,
        2,
        'topcharts'
      );

      // Build Featured Artists roster
      const ARTIST_SPOTLIGHT_POOL: Array<{ name: string; genre: string; region: 'national' | 'international' | 'moods' }> = [
        { name: 'Arijit Singh', genre: 'Bollywood · Romantic', region: 'national' },
        { name: 'Diljit Dosanjh', genre: 'Punjabi · Pop', region: 'national' },
        { name: 'Shreya Ghoshal', genre: 'Bollywood · Classical', region: 'national' },
        { name: 'Karan Aujla', genre: 'Punjabi · Hip-Hop', region: 'national' },
        { name: 'Masoom Sharma', genre: 'Haryanvi Hits', region: 'national' },
        { name: 'Anirudh Ravichander', genre: 'South Indian · OST', region: 'national' },
        { name: 'Pritam', genre: 'Bollywood · Composer', region: 'national' },
        { name: 'Sidhu Moose Wala', genre: 'Punjabi · Anthems', region: 'national' },
        { name: 'Jubin Nautiyal', genre: 'Bollywood · Soul', region: 'national' },
        { name: 'Atif Aslam', genre: 'Romantic · Sufi', region: 'national' },
        { name: 'Dhanda Nyoliwala', genre: 'Haryanvi · Rap', region: 'national' },
        { name: 'The Weeknd', genre: 'Global Pop · Synth', region: 'international' },
        { name: 'Taylor Swift', genre: 'Global Pop', region: 'international' },
        { name: 'Billie Eilish', genre: 'Alternative · Chill', region: 'moods' },
        { name: 'Imagine Dragons', genre: 'Rock · Anthems', region: 'international' },
        { name: 'Alan Walker', genre: 'Electronic · EDM', region: 'international' },
        { name: 'Dua Lipa', genre: 'Dance Pop', region: 'international' },
        { name: 'Ed Sheeran', genre: 'Acoustic · Pop', region: 'moods' },
        { name: 'DVRST', genre: 'Drift Phonk', region: 'moods' },
        { name: 'Eminem', genre: 'Hip-Hop · Motivational', region: 'moods' },
      ];

      const LABEL_BLOCK_REGEX = /^(various artists?|t-?series|zee music|sony music|saregama|tips|yrf|speed records|desi melodies|white hill|times music|soundtrack|unknown artist)$/i;
      const categoryBuckets: Array<{ tracks: any[]; genre: string; region: 'national' | 'international' | 'moods' }> = [
        { tracks: national.bollywood, genre: 'Bollywood', region: 'national' },
        { tracks: national.punjabi, genre: 'Punjabi', region: 'national' },
        { tracks: national.haryanvi, genre: 'Haryanvi', region: 'national' },
        { tracks: national.regional, genre: 'South Indian', region: 'national' },
        { tracks: international.global, genre: 'Global Charts', region: 'international' },
        { tracks: international.pop, genre: 'Pop', region: 'international' },
        { tracks: party, genre: 'Party Hits', region: 'moods' },
        { tracks: international.rock, genre: 'Rock', region: 'international' },
        { tracks: international.electronic, genre: 'Electronic', region: 'international' },
        { tracks: international.phonk, genre: 'Drift Phonk', region: 'moods' },
        { tracks: international.romantic, genre: 'Romantic', region: 'moods' },
        { tracks: international.relax, genre: 'Chill & Lo-fi', region: 'moods' },
      ];

      const fallbackTrackByArtist = new Map<string, { artwork: string; title: string; genre: string; region: 'national' | 'international' | 'moods' }>();
      const discoveredExtras: Array<{ name: string; genre: string; region: 'national' | 'international' | 'moods' }> = [];

      for (const bucket of categoryBuckets) {
        for (const tr of bucket.tracks || []) {
          const names = splitArtistCreditsPreservingDuos(tr?.artist)
            .filter((s) => s.length >= 2 && s.length <= 42 && !LABEL_BLOCK_REGEX.test(s) && !isCorporateOrMovieArtistNoise(s, tr?.title, tr?.album));
          for (const n of names) {
            const k = normalizeForComparison(n);
            if (!k) continue;
            if (!fallbackTrackByArtist.has(k)) {
              fallbackTrackByArtist.set(k, {
                artwork: upgradeArtwork(tr.highResArtworkUrl || tr.artworkUrl),
                title: tr.title,
                genre: bucket.genre,
                region: bucket.region,
              });
              discoveredExtras.push({ name: n, genre: bucket.genre, region: bucket.region });
            }
          }
        }
      }

      const rotatedSpotlight = seededShuffle(ARTIST_SPOTLIGHT_POOL, `${seedBase}:artists`);
      const candidateArtistsMap = new Map<string, { name: string; genre: string; region: 'national' | 'international' | 'moods' }>();
      for (const item of [...rotatedSpotlight, ...discoveredExtras]) {
        const k = normalizeForComparison(item.name);
        if (k && !candidateArtistsMap.has(k)) {
          candidateArtistsMap.set(k, item);
        }
        if (candidateArtistsMap.size >= 24) break;
      }

      const candidateArtists = Array.from(candidateArtistsMap.values()).slice(0, 18);
      const portraitBatchPromise = mapWithConcurrency(
        candidateArtists,
        isVercelRuntime ? 10 : 6,
        async (item, idx) => {
          const k = normalizeForComparison(item.name);
          const trackFallback = fallbackTrackByArtist.get(k);
          const portrait = await resolveVerifiedArtistPortrait(item.name, isVercelRuntime ? 1800 : 2400);
          const imageUrl = portrait?.imageUrl || '';
          const fanCount = portrait?.fanCount;
          const id = portrait?.deezerId
            ? `deezer-artist-${portrait.deezerId}`
            : `home-artist-${idx}-${sanitizeFilename(item.name).toLowerCase()}`;

          return {
            id,
            name: portrait?.name || item.name,
            imageUrl,
            genre: item.genre,
            region: item.region,
            fanCount,
            popularTrack: trackFallback?.title,
            verified: true,
          };
        }
      );

      const fallbackArtistsOnTimeout = () =>
        candidateArtists.map((item, idx) => ({
          id: `home-artist-${idx}-${sanitizeFilename(item.name).toLowerCase()}`,
          name: item.name,
          imageUrl: '',
          genre: item.genre,
          region: item.region,
          popularTrack: fallbackTrackByArtist.get(normalizeForComparison(item.name))?.title,
          verified: true,
        }));

      const featuredArtists = isVercelRuntime
        ? await Promise.race([
            portraitBatchPromise,
            new Promise<any[]>((resolve) => setTimeout(() => resolve(fallbackArtistsOnTimeout()), 3000)),
          ])
        : await portraitBatchPromise;

      const allHomeSections = [
        ...trending,
        ...recommendedBase,
        ...topCharts,
        ...party,
        ...national.bollywood,
        ...national.punjabi,
        ...national.haryanvi,
        ...national.devotional,
        ...national.regional,
        ...international.global,
        ...international.pop,
        ...international.phonk,
        ...international.romantic,
        ...international.relax,
        ...international.sad,
        ...international.motivational,
        ...international.rock,
        ...international.electronic,
      ];
      if (isVercelRuntime) {
        await Promise.race([
          resolveAuthenticArtworkForTracks(allHomeSections, 24),
          new Promise<void>((resolve) => setTimeout(resolve, 2800)),
        ]);
      } else {
        await resolveAuthenticArtworkForTracks(allHomeSections, 48);
      }
      stripRemainingCompilationBanners(allHomeSections);

      baseCatalog = {
        national,
        international,
        party,
        trending,
        recommendedBase,
        topCharts,
        featuredArtists,
      };
      homeBaseCache = {
        data: baseCatalog,
        cycleKey,
        refreshNonce: homeFeedRefreshNonce,
        timestamp: Date.now(),
      };
    }

    // Build personalized "Picked For You" shelf overlay tailored to the user's actual listening taste
    let recommended = baseCatalog.recommendedBase;
    const hasPersonalSignals =
      userArtists.length > 0 || userGenres.length > 0 || userLanguages.length > 0 || Boolean(userVibe);
    let tasteLabel = 'Picked For You';

    if (hasPersonalSignals) {
      const fetchIntlOrIndianCategoryFallback = async (artistName: string): Promise<any[]> => {
        const [saavnList, dzList] = await Promise.all([
          fetchSaavnCategory(artistName, 8).catch(() => []),
          fetchDeezerCategory(artistName, 8).catch(() => []),
        ]);
        return seededShuffle([...saavnList, ...dzList], `${seedBase}:userart:${artistName}`).slice(0, 8);
      };

      const fetchUserArtistHits = async (artistName: string): Promise<any[]> => {
        const key = `${cycleKey}:${normalizeForComparison(artistName)}`;
        const cached = homeArtistPersonalizationCache.get(key);
        if (cached && cached.expiresAt > Date.now()) return cached.tracks;
        const hits = await Promise.race([
          fetchIntlOrIndianCategoryFallback(artistName),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 2400)),
        ]);
        homeArtistPersonalizationCache.set(key, {
          tracks: hits,
          expiresAt: Date.now() + 30 * 60 * 1000,
        });
        return hits;
      };

      const customArtistTrackBatches = await Promise.all(
        userArtists.slice(0, 3).map((a) => fetchUserArtistHits(a))
      );

      const excludeSet = new Set(excludeTitles.filter(Boolean));
      const genreBucketMap: Record<string, any[]> = {
        devotional: baseCatalog.national.devotional,
        bhajan: baseCatalog.national.devotional,
        bollywood: baseCatalog.national.bollywood,
        hindi: baseCatalog.national.bollywood,
        punjabi: baseCatalog.national.punjabi,
        haryanvi: baseCatalog.national.haryanvi,
        regional: baseCatalog.national.regional,
        tamil: baseCatalog.national.regional,
        telugu: baseCatalog.national.regional,
        party: baseCatalog.party,
        phonk: baseCatalog.international.phonk,
        romantic: baseCatalog.international.romantic,
        chill: baseCatalog.international.relax,
        relax: baseCatalog.international.relax,
        sad: baseCatalog.international.sad,
        motivational: baseCatalog.international.motivational,
        workout: baseCatalog.international.motivational,
        rock: baseCatalog.international.rock,
        electronic: baseCatalog.international.electronic,
        edm: baseCatalog.international.electronic,
        pop: baseCatalog.international.pop,
        english: baseCatalog.international.global,
        global: baseCatalog.international.global,
      };

      const tasteMatchedShelves: any[][] = [];
      for (const g of [...userGenres, userVibe].filter(Boolean)) {
        const gk = g.toLowerCase();
        for (const [mapKey, tracks] of Object.entries(genreBucketMap)) {
          if (gk.includes(mapKey) || mapKey.includes(gk)) {
            tasteMatchedShelves.push(tracks.slice(0, 8));
          }
        }
      }
      for (const lang of userLanguages) {
        const lk = lang.toLowerCase();
        if (lk === 'hindi' || lk === 'bollywood') tasteMatchedShelves.push(baseCatalog.national.bollywood.slice(0, 8));
        else if (lk === 'punjabi') tasteMatchedShelves.push(baseCatalog.national.punjabi.slice(0, 8));
        else if (lk === 'haryanvi') tasteMatchedShelves.push(baseCatalog.national.haryanvi.slice(0, 8));
        else if (lk === 'devotional') tasteMatchedShelves.push(baseCatalog.national.devotional.slice(0, 8));
        else if (lk === 'english') tasteMatchedShelves.push(baseCatalog.international.global.slice(0, 8));
      }

      const combinedPersonalized = mergeDiverseCategory(
        [...customArtistTrackBatches, ...tasteMatchedShelves, baseCatalog.recommendedBase],
        18,
        undefined,
        2,
        `personal:${userArtists.slice(0, 2).join(',')}`
      ).filter((t: any) => !excludeSet.has(extractHomeCoreTitleKey(t.title || '')));

      if (combinedPersonalized.length >= 4) {
        recommended = combinedPersonalized.slice(0, 16);
      }

      const headlineGenre = userGenres[0] || (userVibe ? userVibe.replace(/-/g, ' ') : '');
      if (userArtists[0]) {
        tasteLabel = `Picked For You · ${userArtists[0]}`;
      } else if (headlineGenre) {
        tasteLabel = `Picked For You · ${headlineGenre.replace(/\b\w/g, (c) => c.toUpperCase())}`;
      }
    }

    const payload = {
      dailyDate,
      cycleKey,
      nextRefreshAt,
      personalized: hasPersonalSignals,
      tasteLabel,
      refreshNonce: homeFeedRefreshNonce,
      trending: baseCatalog.trending,
      recommended,
      party: baseCatalog.party,
      topCharts: baseCatalog.topCharts,
      featuredArtists: baseCatalog.featuredArtists,
      national: baseCatalog.national,
      international: baseCatalog.international,
    };
    res.setHeader(
      'Cache-Control',
      forceRefresh || hasPersonalSignals ? 'no-store' : 'public, max-age=120, s-maxage=300, stale-while-revalidate=1800'
    );
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch home feed' });
  }
});

// Load More songs dynamically for any Home category without repeating existing artwork or IDs
app.get('/api/home/category-more', async (req: Request, res: Response) => {
  const category = String(req.query.category || '').toLowerCase().trim();
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const tzOffsetMin = parseInt(String(req.query.tzOffset || '0'), 10) || 0;
  const dateKey = getTwelveHourCycleInfo(tzOffsetMin).cycleKey;

  const CATEGORY_QUERY_POOLS: Record<string, string[][]> = {
    trending: [
      ['Jubin Nautiyal', 'Taylor Swift', 'Sidhu Moose Wala'],
      ['The Weeknd', 'Pritam', 'Badshah'],
      ['Diljit Dosanjh', 'Dua Lipa', 'Arijit Singh'],
    ],
    party: [
      ['Kala Chashma Badshah', 'Dua Lipa Levitating', 'Tauba Tauba Karan Aujla'],
      ['Bruno Mars Uptown Funk', 'Ghungroo War', 'Bijlee Bijlee Harrdy Sandhu'],
      ['Pitbull Give Me Everything', 'Badtameez Dil', 'Morni Banke Guru Randhawa'],
    ],
    bollywood: [
      ['Jubin Nautiyal', 'Atif Aslam', 'Sachin Jigar'],
      ['KK Bollywood', 'Armaan Malik', 'Mithoon'],
      ['Sonu Nigam', 'Shankar Ehsaan Loy', 'Mohit Chauhan'],
    ],
    punjabi: [
      ['Sidhu Moose Wala', 'Guru Randhawa', 'Amrit Maan'],
      ['Garry Sandhu', 'Arjan Dhillon', 'Talwiinder'],
      ['Harrdy Sandhu', 'Jass Manak', 'Parmish Verma'],
    ],
    haryanvi: [
      ['Khasa Aala Chahar', 'Raju Punjabi', 'Dhanda Nyoliwala', 'Renuka Panwar'],
      ['Bintu Pabra', 'KD Desi Rock', 'Ajay Hooda', 'Masoom Sharma'],
      ['Amit Saini Rohtakiya', 'Gulzaar Chhaniwala', 'Sumit Goswami', 'Sapna Choudhary Haryanvi'],
    ],
    devotional: [
      ['Krishna Bhajan Jaya Kishori', 'Mata Rani Bhajan Lakkha', 'Hariharan Hanuman Chalisa'],
      ['Raghupati Raghav bhajan', 'Gayatri Mantra peaceful', 'Hansraj Raghuwanshi Shiv'],
      ['Mere Ghar Ram Aaye Hain', 'Anuradha Paudwal Aarti', 'Anup Jalota Bhajan'],
    ],
    regional: [
      ['Devi Sri Prasad Telugu', 'Yuvan Shankar Raja', 'G V Prakash'],
      ['Thaman S Telugu', 'Shankar Ehsaan Loy', 'Vijay Antony'],
      ['Harris Jayaraj', 'Ilaiyaraaja', 'Sushin Shyam'],
    ],
    global: [
      ['Dua Lipa', 'Harry Styles', 'Post Malone'],
      ['Doja Cat', 'Drake', 'Sabrina Carpenter'],
      ['Bruno Mars', 'Billie Eilish', 'Kendrick Lamar'],
    ],
    pop: [
      ['Taylor Swift', 'Ariana Grande', 'Olivia Rodrigo'],
      ['Justin Bieber', 'Katy Perry', 'Miley Cyrus'],
      ['Shawn Mendes', 'Selena Gomez', 'Dua Lipa'],
    ],
    phonk: [
      ['SXMPRA', 'Pharmacist', 'MC Orsen'],
      ['INTERWORLD', 'RAIZHELL', 'Ghostface Playa'],
      ['Kordhell', 'DVRST', 'Hensonn'],
    ],
    romantic: [
      ['Arijit Singh Love', 'Ed Sheeran', 'Darshan Raval'],
      ['Charlie Puth', 'Sachet Parampara', 'Armaan Malik'],
      ['Atif Aslam', 'John Legend', 'Vishal Mishra'],
    ],
    relax: [
      ['Khalid', 'Daniel Caesar', 'Prateek Kuhad'],
      ['Alec Benjamin', 'James Arthur', 'Lana Del Rey'],
      ['Shawn Mendes', 'Frank Ocean', 'Anuv Jain'],
    ],
    sad: [
      ['B Praak', 'Dean Lewis', 'Giveon'],
      ['Olivia Rodrigo', 'Tate McRae', 'KK'],
      ['Arijit Singh Sad', 'Lewis Capaldi', 'Joji'],
    ],
    motivational: [
      ['NF', 'Skillet', 'Kanye West'],
      ['Imagine Dragons', 'David Guetta', '50 Cent'],
      ['Kar Har Maidaan Fateh', 'Lakshya Title Track', 'Bhaag Milkha Bhaag'],
    ],
    rock: [
      ['OneRepublic', 'Foo Fighters', 'Green Day'],
      ['Metallica', 'AC DC', 'Arctic Monkeys'],
      ['Linkin Park', 'Muse', 'Queen'],
    ],
    electronic: [
      ['Marshmello', 'Kygo', 'David Guetta'],
      ['The Chainsmokers', 'Tiesto', 'Swedish House Mafia'],
      ['Zedd', 'Illenium', 'Calvin Harris'],
    ],
  };

  const CATEGORY_GENRE_LABELS: Record<string, string> = {
    party: 'Party',
    bollywood: 'Bollywood',
    punjabi: 'Punjabi',
    haryanvi: 'Haryanvi',
    devotional: 'Devotional',
    regional: 'South Indian',
    global: 'Global Pop',
    pop: 'Pop',
    phonk: 'Phonk',
    romantic: 'Romantic',
    relax: 'Chill',
    sad: 'Sad',
    motivational: 'Motivational',
    rock: 'Rock',
    electronic: 'Electronic',
  };

  const pools = CATEGORY_QUERY_POOLS[category] || CATEGORY_QUERY_POOLS.trending;
  const dayOffset = hashSeedString(`${dateKey}:${category}`) % pools.length;
  const queries = pools[(page - 1 + dayOffset) % pools.length];
  const categoryGenreTag = CATEGORY_GENRE_LABELS[category];

  const INTERNATIONAL_MORE_CATEGORIES = new Set([
    'global',
    'pop',
    'party',
    'phonk',
    'rock',
    'electronic',
    'sad',
    'romantic',
    'relax',
    'motivational',
    'trending',
  ]);
  const useIntlProviders = INTERNATIONAL_MORE_CATEGORIES.has(category);

  try {
    const resultsPerQuery = await Promise.all(
      queries.map(async (q) => {
        const [saavnItems, deezerItems, itunesItems] = await Promise.all([
          fetchSaavnResults(q, 10, 3200),
          useIntlProviders
            ? fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=8`, { signal: AbortSignal.timeout(2800) })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => (Array.isArray(d?.data) ? d.data : []))
                .catch(() => [])
            : Promise.resolve([]),
          useIntlProviders
            ? fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=8`, { signal: AbortSignal.timeout(2800) })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => (Array.isArray(d?.results) ? d.results : []))
                .catch(() => [])
            : Promise.resolve([]),
        ]);

        const mapped: any[] = [];

        const isHolidayNoise = (t: string, a: string, alb?: string) =>
          (category === 'global' || category === 'pop' || category === 'trending') &&
          /\b(?:christmas|xmas|christmastime|feliz\s+navidad|carol\s+of\s+the\s+bells|home\s+alone|merry\s+guffmas|guffmas|santa\s+claus|santa\s+tell\s+me|jingle\s+bells|rockin\s+around|mistletoe|sleigh|silent\s+night|winter\s+wonderland|underneath\s+the\s+tree|all\s+i\s+want\s+for\s+christmas|last\s+christmas|white\s+christmas|holly\s+jolly|let\s+it\s+snow|kelly\s+clarkson|wham!)\b/i.test(
            `${t} ${a} ${alb || ''}`
          );

        const isDevotionalLeak = (t: string, a: string, alb?: string) =>
          category === 'bollywood' &&
          /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|gayatri|hanuman|bajrang|ganesh|ganpati|shiva?\s*tandav|shiv\s*stotra|bholenath|shree\s*ram|jai\s*shri\s*ram|devotional|bhakti)\b/i.test(
            `${t} ${a} ${alb || ''}`
          );

        const isCategoryMoreMashupOrDubNoise = (t: string, a: string, alb?: string, rawImg = '', lang = '') => {
          const combined = `${t} ${a} ${alb || ''} ${rawImg}`;
          if (/[\u0600-\u06FF\u0590-\u05FF]/.test(combined)) return true;
          const coreT = cleanTitleForMatch(t);
          if (/\s+x\s+/i.test(coreT) && !/\s+x\s+/i.test(q)) return true;
          if (/(?:[\(\[-]\s*(?:live(?:\s+(?:in|at|from))?|acoustic|unplugged)\b|\blive\s+in\s+(?:las\s+vegas|concert|paris|london|tokyo)\b)/i.test(`${t} ${alb || ''}`)) {
            return true;
          }
          if (/aashiqui[-_\s]*2[-_\s]*(?:bhojpuri|bengali|gujarati|marathi|odia|assamese)/i.test(combined)) {
            return true;
          }
          if (
            category === 'bollywood' &&
            /(?:bhojpuri|bengali|gujarati|marathi|odia|assamese|arabic)\s*(?:version|song)?/i.test(combined)
          ) {
            return true;
          }
          if (
            category === 'bollywood' &&
            lang &&
            /^(?:bhojpuri|bengali|gujarati|marathi|odia|oriya|assamese|rajasthani|maithili|chhattisgarhi|kannada|malayalam|tamil|telugu|punjabi|haryanvi)$/i.test(
              lang
            )
          ) {
            return true;
          }
          return false;
        };

        const HOME_MORE_KNOCKOFF_RE =
          /\b(nu rock city|cover up|jenny clifford|live from apple music|apple\s+music\s+live:?|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|melodies\s+of\b|moments\s+with\b|sufi\s+version|tribute to|made famous by|in the style of|karaoke|instrumental|8-bit|lullaby|rockabye|sped up|slowed|reverb|nightcore|northern lights quintet|your anxiety buddy|dark vibes|sound tower|melody fall|tuneit|jima|deezer\s+sessions?|piano\s+(?:special|version|cover)|ambient\s+version|piano\s+house|chill\s+house|hypertechno|hardstyle|chipmunks?|on\s+vacation\s+version|arabic\s+version|zzang|ameritz|pianoflood|emeraldwave|glowave|melodyz\s+town|atlantic\s+notes|instrutalica|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|lumina\s+lux|deep\s+wave|dhruv\s+gandhi|joongle|nøvacore|novacore)\b/i;

        for (const d of deezerItems) {
          if (!d?.title || !d?.artist?.name) continue;
          const title = decodeHtmlEntities(d.title);
          const artist = decodeHtmlEntities(d.artist.name);
          const album = decodeHtmlEntities(d.album?.title || '') || undefined;
          const dzRank = d.rank || 0;
          const rawDzArt = d.album?.cover_xl || d.album?.cover_big || d.album?.cover_medium || '';
          if (
            isJunkMusicText(title, q) ||
            isJunkMusicText(artist, q) ||
            isKnownCoverOrKnockoffArtist(artist, q) ||
            isUnrequestedJunkOrSlopTrack({ title, artist, album, query: q }) ||
            isCorporateOrMovieArtistNoise(artist, title, album || '') ||
            isFakeCompilationOrBootleg(title, artist, album, q) ||
            isPlaylistOrCompilationAlbumServer(album, artist, title, q) ||
            isLiveConcertAlbumServer(album, q) ||
            isCompilationArtworkUrlServer(rawDzArt) ||
            isArtistNameStuffedImpostor(title, artist, 0, dzRank) ||
            HOME_MORE_KNOCKOFF_RE.test(`${title} ${artist} ${album || ''}`) ||
            isHolidayNoise(title, artist, album) ||
            isDevotionalLeak(title, artist, album) ||
            isCategoryMoreMashupOrDubNoise(title, artist, album, rawDzArt)
          ) {
            continue;
          }
          const artwork = normalizeServerArtworkUrl(rawDzArt);
          if (!artwork) continue;
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
          mapped.push({
            id: `deezer-more-${d.id}`,
            title,
            artist,
            album,
            durationSeconds: d.duration || 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            genre: categoryGenreTag,
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(d.id),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: streamUrl,
              },
            ],
          });
        }

        for (const item of saavnItems) {
          if (!item || !item.title) continue;
          const { title, artist, album } = extractSaavnTrackMetadata(item);
          const plays = item.play_count ? parseInt(item.play_count, 10) : 0;
          const itemLang = String(item.language || '').toLowerCase().trim();
          if (
            artist === 'Unknown Artist' ||
            isJunkMusicText(title, q) ||
            isJunkMusicText(artist, q) ||
            isKnownCoverOrKnockoffArtist(artist, q) ||
            isUnrequestedJunkOrSlopTrack({ title, artist, album, query: q }) ||
            isFakeCompilationOrBootleg(title, artist, album, q) ||
            isPlaylistOrCompilationAlbumServer(album, artist, title, q) ||
            isLiveConcertAlbumServer(album, q) ||
            isCompilationArtworkUrlServer(item.image || '') ||
            isArtistNameStuffedImpostor(title, artist, plays, 0) ||
            HOME_MORE_KNOCKOFF_RE.test(`${title} ${artist} ${album || ''}`) ||
            isHolidayNoise(title, artist, album) ||
            isDevotionalLeak(title, artist, album) ||
            isCategoryMoreMashupOrDubNoise(title, artist, album, item.image || '', itemLang)
          ) {
            continue;
          }
          if (
            (category === 'phonk' || category === 'rock' || category === 'electronic' || category === 'global' || category === 'pop') &&
            plays < 100000
          ) {
            continue;
          }
          if (category === 'bollywood' && plays > 0 && plays < 15000) {
            continue;
          }
          if (plays > 0 && plays < 5000) {
            continue;
          }
          if (
            category === 'devotional' &&
            !/\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|gayatri|hanuman|bajrang|ganesh|ganpati|shiva?|shankara?|shambhu|mahadev|bhole|bholenath|bhandari|krishna|kanha|radha|radhe|shyam|govind|gopal|keshav|achyutam|raghupati|ram|raam|siya|durga|devi|ambey|maiya|vaishno|sherawali|lakshmi|saraswati|sai\s+baba|narayan|namah|namo\s+namo|devotional|bhakti|har\s+har)\b/i.test(
              `${title} ${album || ''} ${artist}`
            )
          ) {
            continue;
          }
          const artwork = normalizeServerArtworkUrl(item.image || '');
          if (!artwork) continue;
          const directDec = item.more_info?.encrypted_media_url ? decryptSaavnUrl(item.more_info.encrypted_media_url) : '';
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}${directDec ? `&streamUrl=${encodeURIComponent(directDec)}` : ''}`;
          mapped.push({
            id: `saavn-more-${item.id}`,
            title,
            artist,
            album: album || undefined,
            durationSeconds: item.more_info?.duration ? parseInt(item.more_info.duration, 10) : 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            genre: categoryGenreTag,
            primarySource: 'saavn',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'saavn',
                providerTrackId: String(item.id),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: streamUrl,
              },
            ],
          });
        }

        for (const it of itunesItems) {
          if (!it?.trackName || !it?.artistName) continue;
          const title = decodeHtmlEntities(it.trackName);
          const artist = decodeHtmlEntities(it.artistName);
          const album = decodeHtmlEntities(it.collectionName || '') || undefined;
          if (
            isJunkMusicText(title, q) ||
            isJunkMusicText(artist, q) ||
            isKnownCoverOrKnockoffArtist(artist, q) ||
            isUnrequestedJunkOrSlopTrack({ title, artist, album, query: q }) ||
            isCorporateOrMovieArtistNoise(artist, title, album || '') ||
            isFakeCompilationOrBootleg(title, artist, album, q) ||
            isPlaylistOrCompilationAlbumServer(album, artist, title, q) ||
            isLiveConcertAlbumServer(album, q) ||
            isCompilationArtworkUrlServer(it.artworkUrl100 || '') ||
            isArtistNameStuffedImpostor(title, artist, 0, 100000) ||
            HOME_MORE_KNOCKOFF_RE.test(`${title} ${artist} ${album || ''}`) ||
            isHolidayNoise(title, artist, album) ||
            isDevotionalLeak(title, artist, album) ||
            isCategoryMoreMashupOrDubNoise(title, artist, album, it.artworkUrl100 || '')
          ) {
            continue;
          }
          const artwork = normalizeServerArtworkUrl(it.artworkUrl100 || '');
          if (!artwork) continue;
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
          mapped.push({
            id: `itunes-more-${it.trackId}`,
            title,
            artist,
            album,
            durationSeconds: it.trackTimeMillis ? Math.round(it.trackTimeMillis / 1000) : 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            genre: categoryGenreTag,
            primarySource: 'itunes',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'itunes',
                providerTrackId: String(it.trackId),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: streamUrl,
              },
            ],
          });
        }

        return seededShuffle(mapped, `${dateKey}:${category}:${page}:${q}`);
      })
    );

    const combined = interleaveLists(resultsPerQuery);
    const unique: any[] = [];
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const seenArtworks = new Set<string>();
    const artistCounts = new Map<string, number>();
    const maxArtistMore = category === 'haryanvi' ? 2 : 3;

    for (const t of combined) {
      const tk = normalizeForComparison(
        cleanTitleForMatch(t.title)
          .replace(/\s*[-–—]\s*(?:piano|special|arabic|punjabi|bengali|bhojpuri|tamil|telugu|hindi|english|acoustic|unplugged|reprise|ambient|lofi|lo-fi|chipmunks?|hardstyle|hypertechno|version).*$/i, '')
      );
      const rawArt = String(t.artworkUrl || '').trim();
      const dzArtMatch = rawArt.match(/\/images\/cover\/([a-z0-9]+)\//i);
      const ak = dzArtMatch?.[1]
        ? `dzcover:${dzArtMatch[1].toLowerCase()}`
        : rawArt.split('?')[0].replace(/-\d+x\d+\./, '.').replace(/\/\d+x\d+bb/, '/artwork').toLowerCase();
      const artistKey = normalizePrimaryArtistKey(t.artist);
      if (seenIds.has(t.id) || (tk && seenTitles.has(tk)) || (ak && seenArtworks.has(ak))) continue;
      if (artistKey && (artistCounts.get(artistKey) || 0) >= maxArtistMore) continue;
      seenIds.add(t.id);
      if (tk) seenTitles.add(tk);
      if (ak) seenArtworks.add(ak);
      if (artistKey) artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1);
      unique.push(t);
      if (unique.length >= 12) break;
    }

    await resolveAuthenticArtworkForTracks(unique, 18, category);
    stripRemainingCompilationBanners(unique, category);
    applyCrossTrackArtworkCollisionGuard(unique, category);
    res.json({ tracks: unique, category, page, dailyDate: dateKey });
  } catch (err) {
    res.status(500).json({ tracks: [], error: 'Failed to load more tracks' });
  }
});



function cleanTitleForMatch(rawTitle: string): string {
  const decoded = (rawTitle || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
  const stripped = decoded
    .replace(/\s*[\(\[]\s*(?:from|feat\.?|ft\.?|with|official|audio|video|lyric|lyrics|version|title track|ost|original).*?[\)\]]/gi, '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .replace(/\s*\[[^\]]*\]\s*$/g, '')
    .replace(/\bofficial\b/gi, '')
    .trim();
  return stripped || decoded;
}

function cleanArtistForMatch(rawArtist: string): string {
  return (rawArtist || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .split(',')[0]
    .split('&')[0]
    .split(/\bx\b/i)[0]
    .replace(/feat\..*|ft\..*|with\s+.*/i, '')
    .trim();
}

const ARTIST_STOP_WORDS = new Set([
  'the', 'and', 'with', 'feat', 'for', 'new', 'old', 'big', 'lil',
  'mr', 'ms', 'mrs', 'dr', 'dj', 'mc', 'sir', 'king', 'queen',
  'official', 'music', 'records', 'artist', 'unknown', 'ft',
  'shri', 'sri', 'pandit', 'pt', 'pujya', 'bhaishri', 'bhaishree',
]);

function extractSignificantArtistTokens(normalizedArtist: string, minLen = 3): string[] {
  const raw = normalizedArtist.split(' ').filter((w) => w.length >= minLen);
  const filtered = raw.filter((w) => !ARTIST_STOP_WORDS.has(w));
  return filtered.length > 0 ? filtered : raw;
}

const VARIANT_MODIFIER_WORDS = [
  'nightcore', 'daycore', 'techno', 'hypertechno', 'hardstyle', 'sped up', 'speed up', 'sped-up', 'slowed', 'slowed down', 'reverb', 'reverbed',
  'lofi', 'lo-fi', 'lo fi', 'low fidelity', 'ambient', 'ambient version', 'piano house', 'chill house', 'stutter', 'dnb flip', 'flip',
  '8d', '9d', '16d', '24d', '8-bit', '8 bit', '16-bit', 'karaoke', 'melody karaoke', 'instrumental karaoke', 'instrumental', 'tribute',
  'cover', 'covers', 'rendition', 'fingerstyle', 'orchestral', 'orchestral version', 'piano version', 'piano special', 'guitar version', 'flute version',
  'violin version', 'cello version', 'sax version', 'saxophone', 'harmonica', 'ukulele', 'kalimba', 'music box',
  'remix', 'mashup', 'bootleg', 'ringtone', 'parody', 'chipmunk', 'chipmunks',
  'remake', 're-recorded', 're recorded', 'fixed version', 'on vacation version', 'acoustic', 'acoustic session', 'live acoustic', 'unplugged', 'teaser', 'promo', 'trailer', 'happy diwali',
  'bass boosted', 'club mix', 'dj mix', 'recreated', 'reprise', 'quintet', 'quartet', 'orchestra', 'filmorchester', 'philharmonic', 'philharmoniker', 'symphony',
  'unofficial', 'vocals only', 'acapella', 'acappella', 'a capella', 'a cappella', 'inspired by', 'reimagined',
  'reggae', 'reggaeton', 'bossa', 'salsa', 'unreleased', 'unrealesed', 'leaked', 'demo', 'version by',
  'choreography', 'tutorial', 'jukebox', 'medley', 'female version', 'male version', 'stripped', 'stripped back',
  'tiktok classics', 'classics version', 'memes & viral', 'snack', 'live session', 'live',
  'sad version', 'english version', 'hindi version', 'punjabi version', 'bengali version',
  'reaction', 'vlog', 'hair', 'dyed', 'makeup', '1 hour', '1hr', 'synthwave', 'chiptune',
];

const KNOCKOFF_LABEL_REGEX = /\b(zzang|hit crew|ameritz|sing king|cover band|it'?s a cover up|jenny clifford|nu rock city|glowave|instrutalica|novacore|nøvacore|void district|atlantic notes|arcade player|lullaby|rockabye|tribute|northern lights quintet|your anxiety buddy|dark vibes|sound tower|melody fall|louselv|dr0ve|mr\.?\s*\$ks|pianoflood|emeraldwave|melodyz\s+town|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|joongle|lumina\s+lux|deep\s+wave|dhruv\s+gandhi|7clouds|lee\s+wright|darlyn\s+joy|itamar\s+junior|minh\s+prime|refinery29|reggaesta|filmorchester|warner classics)\b/i;

function buildAudioStreamCacheKey(title: string, artist: string, saavnId = ''): string {
  const norm = `${normalizeForComparison(title)}|${normalizeForComparison(artist)}|${saavnId.trim()}`;
  const hash = CryptoJS.SHA1(norm).toString().slice(0, 14);
  const slug = sanitizeFilename(`${artist}_${title}`)
    .toLowerCase()
    .replace(/\s+/g, '_')
    .slice(0, 40)
    .replace(/_+$/g, '');
  return `${slug || 'track'}_${hash}`;
}

function hasWholeWord(normalizedHaystack: string, token: string): boolean {
  if (!normalizedHaystack || !token) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(normalizedHaystack);
}

function hasUnrequestedVersionParen(candTitle: string, reqTitle: string): boolean {
  if (!/\(\s*[^)]*\bversion\b[^)]*\)|\[\s*[^]]*\bversion\b[^]]*\]/i.test(candTitle)) {
    return false;
  }
  if (/\bversion\b/i.test(reqTitle)) {
    return false;
  }
  return !/\(\s*(?:album|original|single|radio|hindi|english)\s+version\s*\)/i.test(candTitle);
}

function doesPreviewMatchTrack(
  candTitle: string,
  candArtist: string,
  reqTitle: string,
  reqArtist: string,
  expectedDurationSec = 0,
  candDurationSec = 0
): boolean {
  const reqNormTitle = normalizeForComparison(cleanTitleForMatch(reqTitle));
  const candNormTitle = normalizeForComparison(cleanTitleForMatch(candTitle));
  if (!reqNormTitle || !candNormTitle) return false;

  if (expectedDurationSec >= 60 && candDurationSec > 0) {
    const diff = Math.abs(candDurationSec - expectedDurationSec);
    const ratio = candDurationSec / expectedDurationSec;
    if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) return false;
  }

  const isOriginalReq = !extractTrackVariantTag(reqTitle);
  const candMetaLower = `${candTitle || ''} ${candArtist || ''}`.toLowerCase();
  if (KNOCKOFF_LABEL_REGEX.test(candMetaLower) || isKnownCoverOrKnockoffArtist(candArtist, `${reqTitle} ${reqArtist}`)) return false;
  if (isOriginalReq && (extractTrackVariantTag(candTitle) || hasUnrequestedVersionParen(candTitle, reqTitle))) return false;
  if (isOriginalReq && (isJunkMusicText(candTitle, reqTitle, candArtist) || isUnrequestedJunkOrSlopTrack({ title: candTitle, artist: candArtist, query: `${reqTitle} ${reqArtist}` }))) return false;

  const reqArtistNorm = normalizeForComparison(cleanArtistForMatch(reqArtist));
  const candArtistNorm = normalizeForComparison(candArtist || '');
  const candAllNorm = normalizeForComparison(`${candArtist || ''} ${candTitle || ''}`);
  if (reqArtistNorm && !/^(?:various|unknown|artist)/i.test(reqArtistNorm)) {
    const aTokens = extractSignificantArtistTokens(reqArtistNorm, 2);
    if (aTokens.length > 0) {
      const artistMatchedDirectly =
        aTokens.length <= 2
          ? aTokens.every((w) => hasWholeWord(candArtistNorm, w)) || aTokens.every((w) => hasWholeWord(candAllNorm, w))
          : aTokens.filter((w) => hasWholeWord(candArtistNorm, w)).length / aTokens.length >= 0.66;
      if (!artistMatchedDirectly) {
        return false;
      }
    }
  }

  const reqTokensAll = reqNormTitle.split(' ').filter((w) => w.length >= 2);
  const reqTokens = Array.from(new Set(reqTokensAll));
  const reqAllWordsSet = new Set(reqNormTitle.split(' ').filter(Boolean));
  const allArtistToks = normalizeForComparison(reqArtist).split(' ').filter((w) => w.length >= 2);
  const candWords = candNormTitle.split(' ').filter((w) => w.length >= 2);
  const genericPreviewTags = new Set(['official', 'audio', 'video', 'lyric', 'lyrics', 'hd', '4k', 'music', 'song', 'full', 'topic', 'vevo', 'mv']);
  const extraCandWords = candWords.filter(
    (w) =>
      !reqAllWordsSet.has(w) &&
      !reqTokens.includes(w) &&
      !allArtistToks.includes(w) &&
      !ARTIST_STOP_WORDS.has(w) &&
      !genericPreviewTags.has(w)
  );

  if (reqTokens.length <= 1) {
    if (candNormTitle !== reqNormTitle && extraCandWords.length > 0) {
      return false;
    }
    if (reqTokens.length === 1 && candNormTitle !== reqNormTitle) {
      return false;
    }
  } else {
    if (!reqTokens.every((w) => hasWholeWord(candNormTitle, w))) return false;
    if (extraCandWords.length > (reqTokens.length <= 2 ? 0 : 1)) return false;
  }

  return true;
}

async function fetchSaavnMasterById(
  saavnId: string,
  reqTitle = '',
  reqArtist = '',
  expectedDurationSec = 0
): Promise<string | null> {
  const cleanId = (saavnId || '').replace(/^saavn-(?:home-|more-)?/, '').trim();
  if (!cleanId) return null;
  try {
    const url = `https://www.jiosaavn.com/api.php?__call=song.getDetails&pids=${encodeURIComponent(cleanId)}&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
    const res = await fetch(url, {
      headers: SAAVN_HEADERS,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const song = Array.isArray(data?.songs) ? data.songs[0] : data?.[cleanId];
    if (!song) return null;

    if (reqTitle) {
      const meta = extractSaavnTrackMetadata(song);
      const dur = parseInt(song?.more_info?.duration || '0', 10) || 0;
      if (expectedDurationSec >= 60 && dur > 0) {
        const diff = Math.abs(dur - expectedDurationSec);
        const ratio = dur / expectedDurationSec;
        if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) {
          return null;
        }
      }
      const reqTitleLower = decodeHtmlEntities(reqTitle).toLowerCase();
      const metaCombined = `${meta.title} ${meta.artist} ${meta.album || ''} ${song.subtitle || ''} ${song.more_info?.label || ''}`.toLowerCase();
      const hasUnrequestedVariantWord = VARIANT_MODIFIER_WORDS.some(
        (mod) => !reqTitleLower.includes(mod) && new RegExp(`\\b${escapeRegExp(mod)}\\b`, 'i').test(metaCombined)
      );
      if (
        hasUnrequestedVariantWord ||
        hasUnrequestedVersionParen(meta.title, reqTitle) ||
        isJunkMusicText(meta.title, reqTitle, meta.artist) ||
        isFakeCompilationOrBootleg(meta.title, meta.artist, meta.album, reqTitle) ||
        isKnownCoverOrKnockoffArtist(meta.artist, `${reqTitle} ${reqArtist}`) ||
        KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE.test(`${meta.title} ${meta.artist} ${meta.album || ''} ${song.more_info?.label || ''}`) ||
        KNOCKOFF_LABEL_REGEX.test(`${meta.title} ${meta.artist} ${meta.album || ''} ${song.more_info?.label || ''}`)
      ) {
        return null;
      }
      const reqT = cleanTitleForLookup(reqTitle);
      const songT = cleanTitleForLookup(meta.title);
      const reqWords = reqT.split(' ').filter((w) => w.length >= 2);
      if (reqWords.length > 0 && songT && !reqWords.some((w) => songT.includes(w))) {
        return null;
      }
      if (reqArtist && !/unknown|various|artist/i.test(reqArtist) && meta.artist !== 'Unknown Artist') {
        const reqA = extractSignificantArtistTokens(normalizeForComparison(cleanArtistForMatch(reqArtist)), 3);
        const songA = normalizeForComparison(`${meta.artist} ${song.subtitle || ''} ${song.more_info?.singers || ''} ${song.more_info?.music || ''}`);
        if (reqA.length > 0 && songA && !reqA.some((w) => songA.includes(w)) && songT !== reqT) {
          return null;
        }
      }
    }

    const enc = song?.more_info?.encrypted_media_url || song?.encrypted_media_url;
    if (enc) {
      const dec = await resolveWorkingSaavnUrl(enc);
      if (dec && dec.startsWith('http')) return dec;
    }
  } catch {
    // fallback to search
  }
  return null;
}

function scoreSaavnCandidate(item: any, rawTitle: string, rawArtist: string, expectedDurationSec = 0): number {
  if (!item?.title || !item?.more_info?.encrypted_media_url) return -1;
  const dur = parseInt(item.more_info?.duration || '0', 10);
  if (!dur || dur < 75) return -1; // Reject short previews/teasers

  const candTitleRaw = decodeHtmlEntities(item.title);
  const candTitleLower = candTitleRaw.toLowerCase();
  const reqTitleLower = decodeHtmlEntities(rawTitle).toLowerCase();
  const subtitleLower = decodeHtmlEntities(item.subtitle || '').toLowerCase();
  const albumRaw = decodeHtmlEntities(item.more_info?.album || '');
  const albumLower = albumRaw.toLowerCase();
  const labelLower = decodeHtmlEntities(item.more_info?.label || '').toLowerCase();
  const plays = parseInt(item.play_count || '0', 10) || 0;

  // Reject knockoff / karaoke / tribute labels
  const primaryArtistsArr = Array.isArray(item.more_info?.artistMap?.primary_artists)
    ? item.more_info.artistMap.primary_artists.map((a: any) => decodeHtmlEntities(a.name)).filter(Boolean)
    : [];
  const allArtistsArr = [
    ...primaryArtistsArr,
    ...(item.more_info?.artistMap?.artists || []).map((a: any) => decodeHtmlEntities(a.name)),
    decodeHtmlEntities(item.more_info?.music),
    decodeHtmlEntities(item.more_info?.singers),
    decodeHtmlEntities(item.subtitle),
  ].filter(Boolean);
  const rawPrimaryArtistStr = primaryArtistsArr.join(', ');
  const primArtistStr = normalizeForComparison(primaryArtistsArr.join(' '));
  const allArtistStr = normalizeForComparison(allArtistsArr.join(' '));
  const impostorCheckArtistStr = rawPrimaryArtistStr || decodeHtmlEntities(item.more_info?.singers || '');

  if (
    KNOCKOFF_LABEL_REGEX.test(labelLower) ||
    KNOCKOFF_LABEL_REGEX.test(allArtistStr) ||
    KNOCKOFF_LABEL_REGEX.test(candTitleLower) ||
    KNOCKOFF_LABEL_REGEX.test(albumLower) ||
    isArtistNameStuffedImpostor(candTitleRaw, impostorCheckArtistStr, plays, 0) ||
    isKnownCoverOrKnockoffArtist(impostorCheckArtistStr, `${rawTitle} ${rawArtist}`)
  ) {
    return -1;
  }

  // Strictly reject unwanted remixes, nightcore, techno, sped up, slowed, lofi, covers, karaoke, TikTok Classics, Live unless requested
  const allowStudioRemix = shouldAllowStudioRemixEdition(candTitleRaw, impostorCheckArtistStr, albumRaw, rawTitle, plays);
  const subtitleNoAlbum = albumLower && subtitleLower.endsWith(albumLower)
    ? subtitleLower.slice(0, subtitleLower.length - albumLower.length).trim()
    : subtitleLower;
  const titleAndArtistMeta = `${candTitleLower} ${subtitleNoAlbum}`;
  for (const mod of VARIANT_MODIFIER_WORDS) {
    if (allowStudioRemix && (mod === 'remix' || mod === 'rework')) continue;
    if (!reqTitleLower.includes(mod) && new RegExp(`\\b${escapeRegExp(mod)}\\b`, 'i').test(titleAndArtistMeta)) {
      return -1;
    }
  }
  const STRICT_ALBUM_REMAKE_RE =
    /\b(?:tiktok\s+classics?|classics\s+version|memes\s*&\s*viral|filmorchester|philharmonic|orchestral|symphony|slowed\s+down|stripped\s+back|re-?recorded|karaoke|tribute|lullab(?:y|ies)|8[\s-]?bit|live\s+acoustic|acoustic\s+session|acoustic\s*-\s*ep|piano\s+(?:special|version|cover)|ambient\s+version)\b/i;
  if (
    !reqTitleLower.includes('version') &&
    (hasUnrequestedVersionParen(candTitleRaw, rawTitle) ||
      (!STRICT_ALBUM_REMAKE_RE.test(reqTitleLower) && STRICT_ALBUM_REMAKE_RE.test(`${albumLower} ${labelLower}`)))
  ) {
    return -1;
  }
  if (isJunkMusicText(candTitleLower, rawTitle, impostorCheckArtistStr)) return -1;

  // Whole-word Title matching with deduplicated tokens + extra-word guard (stops "Jeena Jeena" -> "Ek Pal Ka Jeena" & "No Roots" -> "No Roots to Hold")
  const reqNormTitle = normalizeForComparison(cleanTitleForMatch(rawTitle));
  const candNormTitle = normalizeForComparison(cleanTitleForMatch(candTitleRaw));
  const reqLookup = cleanTitleForLookup(rawTitle);
  const candLookup = cleanTitleForLookup(candTitleRaw);
  if (!reqNormTitle || !candNormTitle) return -1;

  let score = 0;
  const reqTokensAll = reqNormTitle.split(' ').filter((w) => w.length >= 2);
  const reqTokens = Array.from(new Set(reqTokensAll));
  const candTokensAll = candNormTitle.split(' ').filter((w) => w.length >= 2);
  const candUniqueSet = new Set(candTokensAll);
  const extraCandWords = Array.from(candUniqueSet).filter((w) => !reqTokens.includes(w));

  if (candNormTitle === reqNormTitle || (reqLookup && candLookup === reqLookup)) {
    score += 220;
    if (/\b(?:remix|rmix|rework)\b/i.test(reqTitleLower)) {
      score += /\b(?:remix|rmix|rework)\b/i.test(candTitleLower) ? 140 : -90;
    } else if (/\b(?:remix|rmix|rework)\b/i.test(candTitleLower)) {
      score -= 60;
    }
  } else if (reqTokens.length === 1) {
    // Handles single-word and repeated-word titles like "Bones" or "Jeena Jeena" strictly
    const startsExact = candNormTitle.startsWith(`${reqNormTitle} `) && extraCandWords.length <= 1;
    if (startsExact && candTokensAll.length <= reqTokensAll.length + 1) {
      score += 120;
    } else {
      return -1;
    }
  } else if (reqTokens.length > 0 && reqTokens.every((w) => hasWholeWord(candNormTitle, w))) {
    const maxExtra = reqTokens.length <= 2 ? 0 : 1;
    if (extraCandWords.length > maxExtra) {
      return -1;
    }
    score += extraCandWords.length === 0 ? 150 : 110;
  } else if (
    reqTokens.length >= 5 &&
    reqTokens.filter((w) => hasWholeWord(candNormTitle, w)).length / reqTokens.length >= 0.8 &&
    extraCandWords.length <= 1
  ) {
    score += 95;
  } else {
    return -1; // Title mismatch
  }

  // Duration sanity guard when caller supplies expected track duration (rejects wrong versions / medleys / different songs)
  if (expectedDurationSec >= 60 && dur > 0) {
    const diff = Math.abs(dur - expectedDurationSec);
    const ratio = dur / expectedDurationSec;
    if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) {
      return -1;
    }
    if (diff <= 8) score += 85;
    else if (diff <= 18) score += 35;
    else score -= 110;
  }

  // Whole-word Artist matching (handles multi-artist credits & minor devotional spelling differences)
  const reqArtistClean = cleanArtistForMatch(rawArtist);
  const reqArtistNorm = normalizeForComparison(reqArtistClean);
  const allReqArtistsNorm = normalizeForComparison(decodeHtmlEntities(rawArtist));
  const isGenericReqArtist = !reqArtistNorm || /^(various artists?|unknown artist|traditional|devotional)$/i.test(reqArtistNorm);
  const rawArtistsList = Array.isArray(item.more_info?.artistMap?.artists)
    ? item.more_info.artistMap.artists
    : [];
  const performerFromMap = rawArtistsList
    .filter((a: any) => !a?.role || /^(singer|primary_artists?|featured_artists?|vocals?)$/i.test(String(a.role)))
    .map((a: any) => decodeHtmlEntities(a.name))
    .filter(Boolean);
  const singerArtistArr = [
    ...primaryArtistsArr,
    ...performerFromMap,
    decodeHtmlEntities(item.more_info?.singers),
  ].filter(Boolean);
  const singerArtistStr = normalizeForComparison(singerArtistArr.join(' '));

  if (!isGenericReqArtist) {
    const aTokens = extractSignificantArtistTokens(reqArtistNorm, 3);
    const fullTokens = extractSignificantArtistTokens(allReqArtistsNorm, 3);
    const matchesPrimary = aTokens.length > 0 && aTokens.every((tok) => hasWholeWord(primArtistStr, tok));
    const matchesPrimaryAny = aTokens.length > 0 && aTokens.some((tok) => hasWholeWord(primArtistStr, tok));
    const matchesAnyPrimary = fullTokens.length > 0 && fullTokens.some((tok) => hasWholeWord(primArtistStr, tok));
    const matchesSinger =
      (aTokens.length > 0 && aTokens.some((tok) => hasWholeWord(singerArtistStr, tok))) ||
      (fullTokens.length > 0 && fullTokens.some((tok) => hasWholeWord(singerArtistStr, tok)));
    const matchesMusicDirectorFallback =
      primaryArtistsArr.length === 0 &&
      ((aTokens.length > 0 && aTokens.some((tok) => hasWholeWord(allArtistStr, tok))) ||
        (fullTokens.length > 0 && fullTokens.some((tok) => hasWholeWord(allArtistStr, tok))));

    if (plays > 0 && plays < 1500 && !matchesPrimary) {
      return -1;
    }

    if (matchesPrimary) score += 165;
    else if (matchesPrimaryAny) score += 135;
    else if (matchesAnyPrimary) score += 120;
    else if (matchesSinger) score += 90;
    else if (matchesMusicDirectorFallback) score += 75;
    else if (
      primaryArtistsArr.length === 0 &&
      candNormTitle === reqNormTitle &&
      reqTokens.length >= 2 &&
      aTokens.some((t) => allArtistStr.includes(t.slice(0, Math.min(5, t.length))))
    ) {
      score += 65;
    } else return -1;
  }

  // Prefer authentic studio albums over viral/playlist compilation repackagings
  if (albumRaw && isPlaylistOrCompilationAlbumServer(albumRaw, impostorCheckArtistStr, candTitleRaw, rawTitle)) {
    score -= 180;
  } else if (albumRaw) {
    score += 45;
  }

  // Studio quality, play count & original-cut bonuses (official masters beat low-play uploads & knockoffs)
  if (dur >= 90 && dur <= 560) score += 40;
  if (labelLower && !labelLower.includes('lyric') && !labelLower.includes('karaoke')) score += 30;
  if (normalizeForComparison(candTitleRaw) === reqNormTitle) score += 20;
  if (plays > 0) score += Math.min(100, Math.floor(Math.log10(plays + 1) * 12));
  if (plays > 0 && plays < 500) score -= 220;
  else if (plays > 0 && plays < 5000) score -= 110;

  return score;
}

async function findBestSaavnMasterUrl(
  rawTitle: string,
  rawArtist: string,
  saavnId = '',
  expectedDurationSec = 0
): Promise<string | null> {
  if (saavnId) {
    const exactById = await fetchSaavnMasterById(saavnId, rawTitle, rawArtist, expectedDurationSec);
    if (exactById) return exactById;
  }

  const cleanT = cleanTitleForMatch(rawTitle);
  const cleanA = cleanArtistForMatch(rawArtist);
  if (!cleanT) return null;

  const querySet = new Set<string>();
  // Split multi-artist credits early so JioSaavn receives crisp artist queries instead of jammed multi-credit strings
  const splitArtists = decodeHtmlEntities(rawArtist || '')
    .split(/[,;&]+|\b(?:feat|ft|featuring|with|x)\b\.?/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && !/^(?:various|unknown|artist|original)$/i.test(s));
  for (const part of splitArtists.slice(0, 3)) {
    querySet.add(`${cleanT} ${part}`);
  }
  if (cleanA) querySet.add(`${cleanT} ${cleanA}`);
  querySet.add(cleanT);

  const queries = Array.from(querySet).slice(0, 4);
  const resultBatches = await Promise.all(
    queries.map((q) => fetchSaavnResults(q, 15, 2600).catch(() => []))
  );

  let bestItem: any = null;
  let bestScore = -1;
  const seenIds = new Set<string>();
  for (const batch of resultBatches) {
    for (const item of batch) {
      const id = String(item?.id || '');
      if (id && seenIds.has(id)) continue;
      if (id) seenIds.add(id);
      const sc = scoreSaavnCandidate(item, rawTitle, rawArtist, expectedDurationSec);
      if (sc > bestScore) {
        bestScore = sc;
        bestItem = item;
      }
    }
  }

  const minScore = cleanA ? 230 : 150;
  if (bestItem && bestScore >= minScore) {
    const dec = await resolveWorkingSaavnUrl(bestItem.more_info.encrypted_media_url);
    if (dec && dec.startsWith('http')) {
      return dec;
    }
  }
  return null;
}

async function fetchAudiusStreamUrl(rawTitle: string, rawArtist = '', expectedDurationSec = 0): Promise<string | null> {
  const cleanT = cleanTitleForMatch(rawTitle);
  const cleanA = cleanArtistForMatch(rawArtist);
  const query = `${cleanT} ${cleanA}`.trim();
  if (!query) return null;

  try {
    const searchUrl = `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&limit=8&app_name=novamusic`;
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      const tracks = data?.data;
      if (Array.isArray(tracks) && tracks.length > 0) {
        const reqLower = rawTitle.toLowerCase();
        const isOriginalReq = !/\b(cover|remix|slowed|reverb|lofi|lo-fi|nightcore|sped up|karaoke|instrumental|recreated|reprise|acapella|vocals only|stripped|version)\b/i.test(reqLower);
        const isLongDevotionalReq = /\b(bhajan|aarti|chalisa|mantra|stotra|stotram|kirtan|qawwali)\b/i.test(reqLower);
        const titleTokens = normalizeForComparison(cleanT).split(' ').filter((w) => w.length >= 2);
        const artistTokens = extractSignificantArtistTokens(normalizeForComparison(cleanA), 2);

        for (const item of tracks) {
          if (!item?.id || !item?.title) continue;
          if (!item.duration || item.duration < 75 || (!isLongDevotionalReq && item.duration > 420)) continue;
          if (expectedDurationSec >= 60) {
            const diff = Math.abs(item.duration - expectedDurationSec);
            const ratio = item.duration / expectedDurationSec;
            if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) continue;
          }
          const tLower = `${item.title || ''} ${item.user?.name || ''}`.toLowerCase();
          if (
            isOriginalReq &&
            (extractTrackVariantTag(item.title) ||
              hasUnrequestedVersionParen(item.title, rawTitle) ||
              isJunkMusicText(item.title, rawTitle, item.user?.name || '') ||
              /\b(cover|fingerstyle|karaoke|instrumental|tribute|slowed|reverb|reverbed|nightcore|sped up|lofi|lo-fi|low fidelity|remix|mashup|8d|live|recreated|reprise|a\s*capp?ella|acapp?ella|vocals only|quintet|quartet|orchestra|filmorchester|philharmonic|symphony|edit|bootleg|violin|remake|re-recorded|stripped|chipmunks?|dj|hardstyle|hypertechno|piano|guitar|flute|ambient|club|extended|1\s*hour|1hr|loop|fixed|reggae|reggaeton|bossa|salsa|unreale?a?sed|leaked?|demo|version\s+by|flip|tiktok|classics\s+version|memes)\b/i.test(
                tLower
              ))
          ) {
            continue;
          }
          if (KNOCKOFF_LABEL_REGEX.test(tLower)) continue;
          const tNorm = normalizeForComparison(cleanTitleForMatch(item.title));
          const reqNormT = normalizeForComparison(cleanT);
          const uploaderOnlyNorm = normalizeForComparison(`${item.user?.name || ''} ${item.user?.handle || ''}`);
          const uploaderCompact = uploaderOnlyNorm.replace(/\s+/g, '');
          const reqArtistCompact = normalizeForComparison(cleanA).replace(/\s+/g, '');
          if (titleTokens.length === 1) {
            if (tNorm !== reqNormT) continue;
          } else if (titleTokens.length > 1) {
            if (!titleTokens.every((w) => hasWholeWord(tNorm, w))) continue;
            const reqAllTitleWords = new Set(reqNormT.split(' ').filter(Boolean));
            const allArtistToks = normalizeForComparison(rawArtist).split(' ').filter((w) => w.length >= 2);
            const extraToks = tNorm
              .split(' ')
              .filter(
                (w) =>
                  w.length >= 1 &&
                  !reqAllTitleWords.has(w) &&
                  !titleTokens.includes(w) &&
                  !artistTokens.includes(w) &&
                  !allArtistToks.includes(w) &&
                  !ARTIST_STOP_WORDS.has(w)
              );
            if (extraToks.length > (titleTokens.length <= 2 ? 0 : 1)) continue;
          }
          if (artistTokens.length > 0) {
            const uploaderMatches =
              (artistTokens.length <= 2
                ? artistTokens.every((w) => hasWholeWord(uploaderOnlyNorm, w))
                : artistTokens.some((w) => hasWholeWord(uploaderOnlyNorm, w))) ||
              (reqArtistCompact.length >= 4 && uploaderCompact.includes(reqArtistCompact));
            if (!uploaderMatches) continue;
            if (isOriginalReq && item.user?.is_verified !== true && uploaderCompact !== reqArtistCompact) {
              const handleCompact = normalizeForComparison(item.user?.handle || '').replace(/\s+/g, '');
              if (handleCompact !== reqArtistCompact) continue;
            }
          }

          return `https://discoveryprovider.audius.co/v1/tracks/${item.id}/stream?app_name=novamusic`;
        }
      }
    }
  } catch {}
  return null;
}

let soundcloudClientId = 'c0lcDb60e4gNCrZY24mdmz9uWo1Ih29e';
let soundcloudClientFetchTime = 0;
let scClientPromise: Promise<string> | null = null;

async function getFreshSoundCloudClientId(forceRefresh = false): Promise<string> {
  if (!forceRefresh && soundcloudClientId && soundcloudClientFetchTime > 0 && Date.now() - soundcloudClientFetchTime < 18000000) {
    return soundcloudClientId;
  }
  if (scClientPromise && !forceRefresh) return scClientPromise;

  const runner = (async () => {
    try {
      const fetchTimeout = isVercelRuntime ? 2200 : 4000;
      const page = await fetch('https://soundcloud.com', { signal: AbortSignal.timeout(fetchTimeout) }).then((r) => r.text());
      const scriptUrls = (page.match(/https:\/\/[a-z0-9-]+\.sndcdn\.com\/assets\/[a-zA-Z0-9-]+\.js/g) || []).reverse();
      // Scan newest JS bundles in parallel batches of 3 for ~2s discovery
      for (let i = 0; i < Math.min(scriptUrls.length, isVercelRuntime ? 6 : 9); i += 3) {
        const batch = scriptUrls.slice(i, i + 3);
        const found = await Promise.all(
          batch.map(async (s) => {
            try {
              const js = await fetch(s, { signal: AbortSignal.timeout(isVercelRuntime ? 2400 : 4500) }).then((r) => r.text());
              const m = js.match(/client_id\s*:\s*"([a-zA-Z0-9]{32})"/);
              return m?.[1] || '';
            } catch {
              return '';
            }
          })
        );
        const valid = found.find(Boolean);
        if (valid) {
          soundcloudClientId = valid;
          soundcloudClientFetchTime = Date.now();
          return soundcloudClientId;
        }
      }
    } catch {}
    return soundcloudClientId;
  })();

  scClientPromise = runner.finally(() => {
    scClientPromise = null;
  });
  return scClientPromise;
}

// Pre-warm SoundCloud client ID on long-lived servers (lazy on serverless)
if (!isVercelRuntime) {
  void getFreshSoundCloudClientId().catch(() => {});
}

function isPreviewStreamUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return (
    lower.includes('dzcdn.net') ||
    lower.includes('itunes.apple.com') ||
    lower.includes('audio-ssl.itunes') ||
    lower.includes('apple.com') ||
    lower.includes('/preview') ||
    lower.includes('preview.')
  );
}

async function findAccurateAudioStreamUrl(title: string, artist: string, expectedDurationSec = 0): Promise<string | null> {
  const cleanTitle = cleanTitleForMatch(title);
  const cleanArtist = cleanArtistForMatch(artist);
  if (!cleanTitle) return null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const clientId = await getFreshSoundCloudClientId(attempt > 0);
    if (!clientId) return null;

    try {
      const query = `${cleanTitle} ${cleanArtist}`.trim();
      const searchUrl = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${clientId}&limit=15`;
      const res = await fetch(searchUrl, { signal: AbortSignal.timeout(4000) });
      if ((res.status === 401 || res.status === 403) && attempt === 0) {
        soundcloudClientFetchTime = 0;
        continue;
      }
      if (!res.ok) return null;
      const data = await res.json();
      const tracks = data?.collection || [];

      const isOriginal = !/\b(remix|mashup|slowed|reverb|lofi|lo-fi|nightcore|sped up|speed up|cover|acoustic|live|stripped|version)\b/i.test(title);
      const isLongDevotionalReq = /\b(bhajan|aarti|chalisa|mantra|stotra|stotram|kirtan|qawwali|classical)\b/i.test(title);
      const titleWords = normalizeForComparison(cleanTitle).split(' ').filter((w) => w.length >= 2);
      const artistWords = extractSignificantArtistTokens(normalizeForComparison(cleanArtist), 2);

      const SC_GENERIC_TAGS = new Set([
        'official', 'audio', 'video', 'music', 'lyric', 'lyrics', 'hd', '4k', 'original', 'single', 'album',
        'master', 'remastered', 'explicit', 'clean', 'radio', 'feat', 'ft', 'featuring', 'with', 'prod', 'hq',
        'topic', 'vevo', 'by', 'out', 'now',
      ]);
      const SC_OFFICIAL_LABEL_RE =
        /\b(?:t\s*series|tseries|sony\s*music|sonymusic|zee\s*music|zeemusic|saregama|yrf|yash\s*raj|tips|speed\s*records|universal\s*music|warner\s*music|atlantic\s*records|columbia\s*records|republic\s*records|interscope|island\s*records|xl\s*recordings|rca\s*records|def\s*jam|vevo|darkroom|xo|capitol\s*records|polydor|parlophone|virgin\s*records|epic\s*records|spinnin|monstercat|ncs|nocopyrightsounds)\b/i;
      const reqArtistCompact = normalizeForComparison(cleanArtist).replace(/\s+/g, '');

      // Filter out 30s Go+ SNIP previews, wrong titles/artists, amateur covers, genre remakes, leaks & long loops
      const scored = tracks
        .filter((t: any) => {
          if (!t?.title || !t?.media?.transcodings?.length) return false;
          if (t.policy === 'SNIP' || !t.duration || t.duration < 75000) return false;
          if (!isLongDevotionalReq && t.duration > 380000) return false;
          if (expectedDurationSec >= 60) {
            const scDurSec = Math.round(t.duration / 1000);
            const diff = Math.abs(scDurSec - expectedDurationSec);
            const ratio = scDurSec / expectedDurationSec;
            if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) return false;
          }
          const validTranscodings = t.media.transcodings.filter((tr: any) => !tr.snipped && !String(tr.url || '').includes('/preview'));
          if (validTranscodings.length === 0) return false;

          const tLower = `${t.title || ''} ${t.user?.username || ''} ${t.user?.permalink || ''}`.toLowerCase();
          if (/\b(karaoke|tribute|fingerstyle|instrumental|8d audio|parody|ringtone|teaser|snippet|type beat|bass boosted|cover by|male version|female version|recreated|reprise|quintet|quartet|orchestra|filmorchester|philharmonic|symphony|vocals only|a\s*capp?ella|acapp?ella|unofficial|1\s*hour|1hr|full\s+song|fixed\s+version|ai\s+cover)\b/i.test(tLower)) return false;
          if (KNOCKOFF_LABEL_REGEX.test(tLower)) return false;
          if (
            isOriginal &&
            (Boolean(extractTrackVariantTag(t.title)) ||
              hasUnrequestedVersionParen(t.title, title) ||
              isJunkMusicText(t.title, title, t.user?.username || '') ||
              isFakeCompilationOrBootleg(t.title, t.user?.username || '', '', title) ||
              /\b(remix|remake|re-recorded|stripped|bootleg|hardstyle|hypertechno|chipmunks?|loop|dm|slowed|reverb|reverbed|nightcore|daycore|sped up|speed up|lofi|lo-fi|low fidelity|cover|mashup|live|concert|unplugged|acoustic|flip|rework|piano|guitar|violin|flute|cello|ambient|chill house|fan edit|edit|vip|reggae|reggaeton|bossa|salsa|cumbia|bachata|jazz|metal|punk|dubstep|drill|dnb|unreale?a?sed|leaked?|demo|version\s+by|pitched|bbc|tiny\s+desk|radio\s+1|lounge|tiktok|classics\s+version|memes|vaporwave|synthwave|chiptune|snack|twin\s+ver)\b/i.test(tLower) ||
              /\(\s*[^)]*\bby\s+[a-z]/i.test(String(t.title || '')))
          ) {
            return false;
          }
          return true;
        })
        .map((t: any) => {
          let score = 0;
          const candCleanNorm = normalizeForComparison(cleanTitleForMatch(t.title));
          const tNorm = normalizeForComparison(t.title);
          const uploaderNorm = normalizeForComparison(t.user?.username || '');
          const permalinkNorm = normalizeForComparison(t.user?.permalink || '');
          const uploaderAll = `${uploaderNorm} ${permalinkNorm}`.trim();
          const uploaderCompact = uploaderNorm.replace(/\s+/g, '');
          const permalinkCompact = permalinkNorm.replace(/\s+/g, '');
          const combined = `${tNorm} ${uploaderAll}`;
          const reqNormTitle = normalizeForComparison(cleanTitle);

          // Reject extra unrelated words in title (e.g. "true blue - billie eilish" must never match "BLUE")
          const reqAllTitleWords = new Set(reqNormTitle.split(' ').filter(Boolean));
          const allArtistToks = normalizeForComparison(artist).split(' ').filter((w) => w.length >= 2);
          const candWords = candCleanNorm.split(' ').filter((w) => w.length >= 1);
          const extraWords = candWords.filter(
            (w) =>
              !reqAllTitleWords.has(w) &&
              !titleWords.includes(w) &&
              !artistWords.includes(w) &&
              !allArtistToks.includes(w) &&
              !ARTIST_STOP_WORDS.has(w) &&
              !SC_GENERIC_TAGS.has(w)
          );
          if (extraWords.length > (titleWords.length === 1 ? 0 : 1)) {
            return { t, score: -1 };
          }

          if (candCleanNorm === reqNormTitle) {
            score += 170;
          } else if (titleWords.length === 1) {
            const artistPresentInTitle =
              artistWords.length > 0 && artistWords.every((w) => hasWholeWord(tNorm, w));
            if (artistPresentInTitle && hasWholeWord(candCleanNorm, reqNormTitle) && extraWords.length === 0) {
              score += 150;
            } else {
              return { t, score: -1 };
            }
          } else if (titleWords.length > 0 && titleWords.every((w) => hasWholeWord(candCleanNorm, w))) {
            score += 135;
          } else {
            return { t, score: -1 };
          }

          if (artistWords.length > 0) {
            const allMatch = artistWords.every((w) => hasWholeWord(combined, w));
            const anyMatch = artistWords.some((w) => w.length >= 2 && hasWholeWord(combined, w));
            if (allMatch) score += 120;
            else if (anyMatch) score += 95;
            else return { t, score: -1 };

            if (isOriginal) {
              const uploaderMatchesArtist =
                artistWords.every((w) => hasWholeWord(uploaderAll, w)) ||
                (reqArtistCompact.length >= 4 &&
                  (uploaderCompact.includes(reqArtistCompact) || permalinkCompact.includes(reqArtistCompact)));
              const isVerifiedAccount = t.user?.verified === true;
              const isExactIndieMatch =
                reqArtistCompact.length >= 4 &&
                (uploaderCompact === reqArtistCompact || permalinkCompact === reqArtistCompact);
              const isVerifiedOfficialLabel = isVerifiedAccount && SC_OFFICIAL_LABEL_RE.test(uploaderAll);
              if (!((isVerifiedAccount && uploaderMatchesArtist) || isVerifiedOfficialLabel || isExactIndieMatch)) {
                return { t, score: -1 };
              }
            }
          }

          if (t.duration >= 90000 && t.duration <= 420000) score += 50;
          else if (t.duration > 480000) score -= 90;

          if (expectedDurationSec >= 60) {
            const scDiff = Math.abs(Math.round(t.duration / 1000) - expectedDurationSec);
            if (scDiff <= 8) score += 60;
            else if (scDiff <= 18) score += 25;
          }

          const validTranscodings = t.media.transcodings.filter((tr: any) => !tr.snipped);
          if (validTranscodings.some((tr: any) => tr.format?.protocol === 'progressive')) {
            score += 25;
          }
          return { t, score };
        })
        .filter((x: any) => x.score >= (artistWords.length > 0 ? 225 : 150))
        .sort((a: any, b: any) => b.score - a.score);

      for (const item of scored.slice(0, 3)) {
        const validTranscodings = item.t.media.transcodings.filter((tr: any) => !tr.snipped && !String(tr.url || '').includes('/preview'));
        const progressive = validTranscodings.find((tr: any) => tr.format?.protocol === 'progressive');
        const allowHls = HAS_FFMPEG && !isVercelRuntime;
        const hlsAac = allowHls
          ? validTranscodings.find((tr: any) => tr.format?.protocol === 'hls' && String(tr.format?.mime_type || '').includes('mp4a'))
          : undefined;
        const hlsAny = allowHls
          ? validTranscodings.find((tr: any) => tr.format?.protocol === 'hls')
          : undefined;
        const targetTranscoding = progressive || hlsAac || hlsAny;
        if (!targetTranscoding) continue;
        try {
          const streamInfoRes = await fetch(`${targetTranscoding.url}?client_id=${clientId}`, { signal: AbortSignal.timeout(3000) });
          if (streamInfoRes.ok) {
            const streamInfo = await streamInfoRes.json();
            if (streamInfo.url && streamInfo.url.startsWith('http')) {
              return streamInfo.url;
            }
          }
        } catch {}
      }
      return null;
    } catch (err) {
      console.warn('Direct SoundCloud v2 audio resolution error:', err);
      return null;
    }
  }
  return null;
}

async function extractDirectDailymotionMp4Url(pageUrl: string): Promise<string> {
  const m = pageUrl.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/i);
  if (!m?.[1]) return '';
  try {
    const metaRes = await fetch(`https://www.dailymotion.com/player/metadata/video/${m[1]}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!metaRes.ok) return '';
    const meta = await metaRes.json();
    const qualities = meta?.qualities || {};
    for (const q of ['720', '480', '380', '240']) {
      const list = qualities[q];
      if (!Array.isArray(list)) continue;
      const mp4 = list.find((item: any) => String(item?.type || '').includes('mp4') && String(item?.url || '').startsWith('http'));
      if (mp4?.url) return mp4.url;
    }
  } catch {}
  return '';
}

// Fast full-length official audio mirror fallback (Dailymotion / Rutube -> yt-dlp or pure HTTP progressive fallback)
const mirrorAudioCache = new Map<string, { url: string; ts: number }>();
async function findFullLengthMirrorAudioUrl(rawTitle: string, rawArtist: string, expectedDurationSec = 0): Promise<string | null> {
  const cleanT = cleanTitleForMatch(rawTitle);
  const cleanA = cleanArtistForMatch(rawArtist);
  if (!cleanT) return null;

  const cacheKey = `${cleanT.toLowerCase()}:::${cleanA.toLowerCase()}:::${expectedDurationSec || 0}`;
  const cached = mirrorAudioCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 600000) {
    return cached.url;
  }

  const query = `${cleanT} ${cleanA}`.trim();
  const pageUrls: string[] = [];

  try {
    const [dmRes, rtRes] = await Promise.all([
      fetch(`https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}&fields=id,title,duration,owner.username&limit=6`, {
        signal: AbortSignal.timeout(3500),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`https://rutube.ru/api/search/video/?query=${encodeURIComponent(query)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(3500),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);

    const isOriginalMirror = !/\b(cover|remix|live|acoustic|slowed|reverb|lofi|lo-fi|nightcore|sped up|karaoke|instrumental|chipmunk|stripped|version)\b/i.test(rawTitle);
    const isLongDevotionalReq = /\b(bhajan|aarti|chalisa|mantra|stotra|stotram|kirtan|qawwali)\b/i.test(rawTitle);
    const tWords = normalizeForComparison(cleanT).split(' ').filter((w) => w.length >= 2);
    const aWords = extractSignificantArtistTokens(normalizeForComparison(cleanA), 2);
    const MIRROR_GENERIC_TAGS = new Set(['official', 'music', 'video', 'audio', 'lyric', 'lyrics', 'hd', '4k', 'full', 'song', 'track', 'mv', 'feat', 'ft', 'featuring', 'with']);

    const scoreCandidate = (candTitle: string, owner: string, dur: number): number => {
      if (!candTitle || dur < 75 || (!isLongDevotionalReq && dur > 420)) return -1;
      if (expectedDurationSec >= 60) {
        const diff = Math.abs(dur - expectedDurationSec);
        const ratio = dur / expectedDurationSec;
        if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) return -1;
      }
      const lower = `${candTitle} ${owner}`.toLowerCase();
      if (KNOCKOFF_LABEL_REGEX.test(lower)) return -1;
      if (isJunkMusicText(candTitle, rawTitle, owner)) return -1;
      if (
        isOriginalMirror &&
        (Boolean(extractTrackVariantTag(candTitle)) ||
          hasUnrequestedVersionParen(candTitle, rawTitle) ||
          /\b(cover|remix|remake|re-recorded|stripped|karaoke|instrumental|chipmunks?|parody|slowed|reverb|reverbed|nightcore|sped\s+up|speed\s+up|lofi|lo-fi|low\s+fidelity|live|acoustic|unplugged|piano|guitar|violin|orchestra|filmorchester|philharmonic|symphony|a\s*capp?ella|acapp?ella|reggae|reggaeton|bossa|salsa|unreale?a?sed|leaked?|demo|version\s+by|reaction|reacts?|vlog|dyed|hair|makeup|challenge|tutorial|1\s*hour|1hr|sponge|8d|hardstyle|hypertechno|mashup|bootleg|flip|ai\s+cover|pitched|edit|tiktok|classics\s+version|memes)\b/i.test(
            lower
          ))
      ) {
        return -1;
      }
      const candNorm = normalizeForComparison(cleanTitleForMatch(candTitle));
      const combNorm = normalizeForComparison(`${candTitle} ${owner}`);
      if (tWords.length > 0 && !tWords.every((w) => hasWholeWord(candNorm, w))) return -1;
      if (aWords.length > 0) {
        const aMatched =
          aWords.length <= 2
            ? aWords.every((w) => hasWholeWord(combNorm, w))
            : aWords.filter((w) => hasWholeWord(combNorm, w)).length / aWords.length >= 0.66;
        if (!aMatched) return -1;
      }

      // Guard against non-song vlogs/tutorials & wrong titles (e.g. "true blue", "I Dyed My Hair Billie Eilish Blue")
      const reqAllTitleWords = new Set(normalizeForComparison(cleanT).split(' ').filter(Boolean));
      const allArtistToks = normalizeForComparison(rawArtist).split(' ').filter((w) => w.length >= 2);
      const candWords = candNorm.split(' ').filter((w) => w.length >= 1);
      const extraWords = candWords.filter(
        (w) =>
          !reqAllTitleWords.has(w) &&
          !tWords.includes(w) &&
          !aWords.includes(w) &&
          !allArtistToks.includes(w) &&
          !ARTIST_STOP_WORDS.has(w) &&
          !MIRROR_GENERIC_TAGS.has(w)
      );
      if (extraWords.length > (tWords.length <= 2 ? 0 : 1)) return -1;

      return (tWords.length * 40) + (aWords.length > 0 ? 100 : 0) - (extraWords.length * 15);
    };

    const rtCandidates = (rtRes?.results || [])
      .map((item: any) => ({ url: item?.id ? `https://rutube.ru/video/${item.id}/` : '', score: scoreCandidate(item?.title || '', item?.author?.name || '', Number(item?.duration || 0)) }))
      .filter((x: any) => x.url && x.score > 0)
      .sort((a: any, b: any) => b.score - a.score);
    for (const c of rtCandidates.slice(0, 2)) pageUrls.push(c.url);

    const dmCandidates = (dmRes?.list || [])
      .map((item: any) => ({ url: item?.id ? `https://www.dailymotion.com/video/${item.id}` : '', score: scoreCandidate(item?.title || '', item?.['owner.username'] || '', Number(item?.duration || 0)) }))
      .filter((x: any) => x.url && x.score > 0)
      .sort((a: any, b: any) => b.score - a.score);
    for (const c of dmCandidates.slice(0, 2)) pageUrls.push(c.url);
  } catch {}

  if (pageUrls.length === 0) return null;

  // Serverless pure-HTTP progressive MP4 fallback when yt-dlp isn't available
  for (const pageUrl of pageUrls) {
    if (pageUrl.includes('dailymotion.com')) {
      const dmDirect = await extractDirectDailymotionMp4Url(pageUrl);
      if (dmDirect) {
        mirrorAudioCache.set(cacheKey, { url: dmDirect, ts: Date.now() });
        return dmDirect;
      }
    }
  }

  const ytDlpBin = await ensureYtDlpBinary();
  if (!ytDlpBin) return null;

  for (const pageUrl of pageUrls.slice(0, 2)) {
    const resolved = await new Promise<string>((resolve) => {
      const proc = spawn(
        ytDlpBin,
        ['--no-playlist', '--no-warnings', '-f', 'bestaudio/best[height<=480]/best', '-g', pageUrl],
        { stdio: ['ignore', 'pipe', 'ignore'] }
      );
      let out = '';
      proc.stdout?.on('data', (c) => { out += c.toString(); });
      const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve(''); }, 9000);
      proc.on('close', () => {
        clearTimeout(timer);
        const u = out.split(/\r?\n/).find((l) => l.trim().startsWith('http'))?.trim() || '';
        resolve(u);
      });
      proc.on('error', () => { clearTimeout(timer); resolve(''); });
    });
    if (resolved) {
      mirrorAudioCache.set(cacheKey, { url: resolved, ts: Date.now() });
      return resolved;
    }
  }
  return null;
}

// Fast HTTP 206 Range pass-through for progressive AAC/MP4/MP3 CDNs (zero FFmpeg CPU, instant start + seeking)
async function proxyProgressiveAudio(
  sourceUrl: string,
  req: Request,
  res: Response,
  opts?: { downloadFilename?: string; forceChunked?: boolean; contentTypeOverride?: string }
): Promise<boolean> {
  if (!sourceUrl || sourceUrl.includes('.m3u8') || sourceUrl.includes('/playlist')) {
    return false;
  }

  const shouldCapChunk =
    isVercelRuntime ||
    Boolean(opts?.forceChunked) ||
    req.query.chunked === '1';

  const controller = new AbortController();
  let connectTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    controller.abort();
  }, 12000);

  try {
    const forwardHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
    };
    const clientRange = req.headers.range;
    let isSuffixRange = false;
    if (shouldCapChunk) {
      if (clientRange && clientRange.startsWith('bytes=')) {
        const rangeVal = clientRange.replace('bytes=', '').trim();
        const [startStr, endStr] = rangeVal.split('-');
        if (startStr === '' && endStr !== '') {
          isSuffixRange = true;
          forwardHeaders['Range'] = clientRange;
        } else {
          const startNum = Math.max(0, parseInt(startStr, 10) || 0);
          const parsedEnd = endStr && endStr.trim() !== '' ? parseInt(endStr, 10) : NaN;
          const cappedEnd =
            !isNaN(parsedEnd) && parsedEnd >= startNum
              ? Math.min(parsedEnd, startNum + VERCEL_CHUNK_BYTES - 1)
              : startNum + VERCEL_CHUNK_BYTES - 1;
          forwardHeaders['Range'] = `bytes=${startNum}-${cappedEnd}`;
        }
      } else {
        forwardHeaders['Range'] = `bytes=0-${VERCEL_CHUNK_BYTES - 1}`;
      }
    } else if (clientRange) {
      forwardHeaders['Range'] = clientRange;
    }

    const upstream = await fetch(sourceUrl, {
      headers: forwardHeaders,
      signal: controller.signal,
    });
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }

    if (!upstream.ok || !upstream.body) {
      return false;
    }

    const rawCt = (upstream.headers.get('content-type') || '').toLowerCase();
    // Reject HTML/JSON/text error responses pretending to be 200 OK
    if (rawCt.includes('text/html') || rawCt.includes('application/json') || rawCt.includes('mpegurl')) {
      return false;
    }

    const cl = upstream.headers.get('content-length');
    const cr = upstream.headers.get('content-range');
    // Reject tiny < 16KB responses on full non-range requests
    if (!cr && cl && parseInt(cl, 10) > 0 && parseInt(cl, 10) < 16000) {
      return false;
    }

    const lowerUrl = sourceUrl.toLowerCase();
    const contentType =
      opts?.contentTypeOverride ||
      (lowerUrl.includes('.mp4') || lowerUrl.includes('.m4a') || rawCt.includes('mp4')
        ? 'audio/mp4'
        : lowerUrl.includes('.ogg') || lowerUrl.includes('.opus') || rawCt.includes('ogg')
          ? 'audio/ogg'
          : lowerUrl.includes('.aac') || rawCt.includes('aac')
            ? 'audio/aac'
            : rawCt.startsWith('audio/')
              ? rawCt
              : 'audio/mpeg');

    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Disposition',
      'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes',
      'Cache-Control': 'public, max-age=3600',
    };
    if (opts?.downloadFilename) {
      const safeAscii = opts.downloadFilename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '');
      headers['Content-Disposition'] = `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(opts.downloadFilename)}`;
    }

    const upstreamLen = cl ? parseInt(cl, 10) : 0;
    const VERCEL_SAFE_MAX_BYTES = 3_900_000;
    // If upstream ignored Range and returned >3.9MB 200 OK on Vercel, redirect audio playback directly to CDN so 4.5MB serverless limit is never hit
    if (isVercelRuntime && upstream.status !== 206 && upstreamLen > VERCEL_SAFE_MAX_BYTES && !opts?.downloadFilename) {
      try {
        void upstream.body.cancel();
      } catch {}
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
      res.setHeader('Vary', 'Origin, Sec-Fetch-Mode');
      res.redirect(302, sourceUrl);
      return true;
    }

    // If client didn't ask for Range and entire file fit inside the capped chunk, return 200 OK cleanly
    let statusCode = upstream.status === 206 ? 206 : 200;
    const rangeMetaMatch = cr?.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
    if (!clientRange && !isSuffixRange && rangeMetaMatch) {
      const start = parseInt(rangeMetaMatch[1], 10);
      const end = parseInt(rangeMetaMatch[2], 10);
      const total = rangeMetaMatch[3] === '*' ? NaN : parseInt(rangeMetaMatch[3], 10);
      if (start === 0 && !isNaN(total) && end + 1 >= total && req.query.chunked !== '1') {
        statusCode = 200;
        headers['Content-Length'] = String(total);
      } else {
        if (cl) headers['Content-Length'] = cl;
        headers['Content-Range'] = cr!;
      }
    } else {
      if (cl) headers['Content-Length'] = cl;
      if (cr) headers['Content-Range'] = cr;
    }

    res.writeHead(statusCode, headers);

    const reader = upstream.body.getReader();
    const abortUpstream = () => {
      try { controller.abort(); } catch {}
      try { void reader.cancel(); } catch {}
    };
    const handleClientClose = () => {
      if (!res.writableFinished) {
        abortUpstream();
      }
    };
    res.once('close', handleClientClose);
    res.once('error', abortUpstream);

    let streamedBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (res.writableEnded || res.destroyed) {
        abortUpstream();
        break;
      }
      if (isVercelRuntime && streamedBytes + value.byteLength > VERCEL_SAFE_MAX_BYTES) {
        const remaining = VERCEL_SAFE_MAX_BYTES - streamedBytes;
        if (remaining > 0) {
          res.write(Buffer.from(value.subarray(0, remaining)));
        }
        abortUpstream();
        break;
      }
      streamedBytes += value.byteLength;
      if (!res.write(Buffer.from(value))) {
        await new Promise<void>((resolve) => {
          const onDone = () => {
            res.off('drain', onDone);
            res.off('close', onDone);
            resolve();
          };
          res.once('drain', onDone);
          res.once('close', onDone);
        });
      }
    }
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
    return true;
  } catch {
    if (res.headersSent) {
      if (!res.writableEnded && !res.destroyed) {
        try { res.end(); } catch {}
      }
      return true;
    }
    return false;
  } finally {
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
  }
}

const audioMaterializeInFlight = new Map<string, Promise<boolean>>();

// Transcode HLS / non-MP3-progressive streams safely: single-flight HTTP 206 materialization for seekable finite duration
async function transcodeAndStream(
  sourceUrl: string,
  cacheFile: string,
  req: Request,
  res: Response,
  expectedDurationSec = 0
): Promise<boolean> {
  if (fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 600000) {
    streamMediaFile(cacheFile, req, res, 'audio/mpeg');
    return true;
  }
  if (!HAS_FFMPEG) {
    return false;
  }

  const isHls = sourceUrl.includes('.m3u8') || sourceUrl.includes('/playlist');
  const shouldMaterializeSeekable =
    !isVercelRuntime &&
    req.query.pipe !== '1' &&
    (expectedDurationSec === 0 || expectedDurationSec <= 480);

  if (shouldMaterializeSeekable) {
    let job = audioMaterializeInFlight.get(cacheFile);
    if (!job) {
      job = new Promise<boolean>((resolve) => {
        const dir = path.dirname(cacheFile);
        if (!fs.existsSync(dir)) {
          try { fs.mkdirSync(dir, { recursive: true }); } catch {}
        }
        const tempCache = `${cacheFile}.tmp_${Date.now()}.mp3`;
        const ffmpegArgs = [
          '-y',
          '-thread_queue_size', '1024',
          '-fflags', '+discardcorrupt+genpts',
          ...(isHls ? [] : ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '2']),
          '-i', sourceUrl,
          '-vn',
          '-c:a', 'libmp3lame',
          '-b:a', '256k',
          '-ar', '44100',
          '-id3v2_version', '3',
          tempCache,
        ];
        const ff = spawn(FFMPEG_PATH, ffmpegArgs, { stdio: ['ignore', 'ignore', 'ignore'] });
        let settled = false;
        const finish = (ok: boolean) => {
          if (!settled) {
            settled = true;
            resolve(ok);
          }
        };
        const timer = setTimeout(() => {
          try { ff.kill(); } catch {}
          try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
          finish(false);
        }, 26000);

        ff.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0 && fs.existsSync(tempCache) && fs.statSync(tempCache).size > 600000) {
            try {
              fs.renameSync(tempCache, cacheFile);
              finish(true);
              return;
            } catch {}
          }
          try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
          finish(false);
        });
        ff.on('error', () => {
          clearTimeout(timer);
          try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
          finish(false);
        });
      }).finally(() => {
        audioMaterializeInFlight.delete(cacheFile);
      });
      audioMaterializeInFlight.set(cacheFile, job);
    }

    const materialized = await job;
    if (res.destroyed || res.writableEnded) {
      return materialized;
    }
    if (materialized && fs.existsSync(cacheFile) && fs.statSync(cacheFile).size > 600000) {
      streamMediaFile(cacheFile, req, res, 'audio/mpeg');
      return true;
    }
  }

  return new Promise<boolean>((resolve) => {
    const tempCache = `${cacheFile}.tmp_${Date.now()}.mp3`;
    const isHls = sourceUrl.includes('.m3u8') || sourceUrl.includes('/playlist');

    const ffmpegArgs = [
      '-y',
      '-thread_queue_size', '1024',
      '-fflags', '+discardcorrupt+genpts',
      ...(isHls ? [] : ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '2']),
      '-i', sourceUrl,
      '-vn',
      '-c:a', 'libmp3lame',
      '-b:a', '320k',
      '-ar', '44100',
      '-id3v2_version', '3',
      '-f', 'mp3',
      'pipe:1',
    ];

    const ff = spawn(FFMPEG_PATH, ffmpegArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
    const fileWriteStream = fs.createWriteStream(tempCache);
    fileWriteStream.on('error', () => {});
    res.on('error', () => {});

    let headersCommitted = false;
    let settled = false;
    let abortKillTimer: ReturnType<typeof setTimeout> | null = null;
    const prebufferChunks: Buffer[] = [];
    let prebufferBytes = 0;

    const finishResolve = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };

    const startupTimer = setTimeout(() => {
      if (!headersCommitted) {
        try { ff.kill(); } catch {}
        try { fileWriteStream.end(); } catch {}
        try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
        finishResolve(false);
      }
    }, 12000);

    const flushInitialBuffer = () => {
      if (headersCommitted) return;
      headersCommitted = true;
      clearTimeout(startupTimer);
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Accept-Ranges': 'none',
          'Cache-Control': 'no-cache',
        });
      }
      finishResolve(true);
      for (const buf of prebufferChunks) {
        try {
          if (!res.writableEnded && !res.destroyed) res.write(buf);
        } catch {}
      }
      prebufferChunks.length = 0;
    };

    ff.stdout?.on('data', (chunk: Buffer) => {
      if (!chunk || chunk.length === 0) return;
      try {
        if (!fileWriteStream.destroyed) {
          fileWriteStream.write(chunk);
        }
      } catch {}

      if (!headersCommitted) {
        prebufferChunks.push(chunk);
        prebufferBytes += chunk.length;
        // Pre-buffer ~32KB (~1.0s audio) so player decoder never underruns on initial HLS segment transition
        if (prebufferBytes >= 32768) {
          flushInitialBuffer();
        }
        return;
      }

      try {
        if (!res.writableEnded && !res.destroyed) {
          res.write(chunk);
        }
      } catch {}
    });

    ff.stdout?.on('end', () => {
      if (!headersCommitted && prebufferBytes > 0) {
        flushInitialBuffer();
      }
      if (headersCommitted) {
        try {
          if (!res.writableEnded && !res.destroyed) res.end();
        } catch {}
      }
      try { fileWriteStream.end(); } catch {}
    });

    ff.on('close', (code) => {
      clearTimeout(startupTimer);
      if (abortKillTimer) {
        clearTimeout(abortKillTimer);
        abortKillTimer = null;
      }
      try { fileWriteStream.end(); } catch {}
      if (!headersCommitted) {
        try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
        finishResolve(false);
        return;
      }
      if (code === 0 && fs.existsSync(tempCache) && fs.statSync(tempCache).size > 900000) {
        try { fs.renameSync(tempCache, cacheFile); } catch {}
      } else {
        try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
      }
    });

    ff.on('error', () => {
      clearTimeout(startupTimer);
      try { fileWriteStream.end(); } catch {}
      try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
      finishResolve(false);
    });

    res.once('close', () => {
      if (res.writableFinished) return;
      clearTimeout(startupTimer);
      if (abortKillTimer) clearTimeout(abortKillTimer);
      abortKillTimer = setTimeout(() => {
        abortKillTimer = null;
        try {
          if (!fs.existsSync(cacheFile) && ff.exitCode === null) {
            ff.kill();
          }
        } catch {}
      }, 6000);
      if (!headersCommitted) {
        finishResolve(false);
      }
    });
  });
}

// Memory cache of recently resolved full-length stream URLs for instant replay & scrubbing
const resolvedAudioUrlCache = new Map<string, { url: string; ts: number }>();

async function canDirectRedirectAudio(sourceUrl: string, req: Request): Promise<boolean> {
  if (!sourceUrl || !sourceUrl.startsWith('https://')) return false;
  if (sourceUrl.includes('.m3u8') || sourceUrl.includes('/playlist')) return false;
  const wantsCors =
    String(req.headers['sec-fetch-mode'] || '').toLowerCase() === 'cors' ||
    Boolean(req.headers.origin);
  const reqOrigin = String(req.headers.origin || '').trim();
  const probeOrigin = reqOrigin || (req.headers.host ? `https://${req.headers.host}` : 'https://vovamusic-v1.vercel.app');
  const baseProbeHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
  };
  if (wantsCors) {
    baseProbeHeaders.Origin = probeOrigin;
  }
  try {
    let probe = await fetch(sourceUrl, {
      method: 'HEAD',
      headers: baseProbeHeaders,
      signal: AbortSignal.timeout(2500),
    }).catch(() => null);

    if (!probe || !probe.ok) {
      probe = await fetch(sourceUrl, {
        method: 'GET',
        headers: {
          ...baseProbeHeaders,
          Range: 'bytes=0-1023',
        },
        signal: AbortSignal.timeout(2500),
      }).catch(() => null);
      try {
        await probe?.body?.cancel();
      } catch {}
    }

    if (!probe || !probe.ok) return false;
    const rawCt = String(probe.headers.get('content-type') || '').toLowerCase();
    if (rawCt.includes('text/html') || rawCt.includes('application/json') || rawCt.includes('mpegurl') || rawCt.includes('text/plain')) {
      return false;
    }
    const cl = parseInt(probe.headers.get('content-length') || '0', 10);
    const cr = probe.headers.get('content-range');
    if (!cr && cl > 0 && cl < 16000) return false;

    const acao = String(probe.headers.get('access-control-allow-origin') || '').trim();
    if (wantsCors && acao !== '*' && (!reqOrigin || acao !== reqOrigin)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function deliverAudioStream(
  sourceUrl: string,
  cacheFile: string,
  req: Request,
  res: Response,
  expectedDurationSec = 0
): Promise<boolean> {
  if (!sourceUrl || !sourceUrl.startsWith('http')) return false;
  const isHls = sourceUrl.includes('.m3u8') || sourceUrl.includes('/playlist');
  if (!isHls) {
    if (isVercelRuntime && req.query.proxy !== '1') {
      const canRedirect = await canDirectRedirectAudio(sourceUrl, req);
      if (canRedirect) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
        res.setHeader('Vary', 'Origin, Sec-Fetch-Mode');
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.redirect(302, sourceUrl);
        return true;
      }
    }
    const proxied = await proxyProgressiveAudio(sourceUrl, req, res);
    if (proxied) return true;
  }
  return transcodeAndStream(sourceUrl, cacheFile, req, res, expectedDurationSec);
}

// Native media stream for audio (Full length, complete songs - NO 30s LIMIT! Instant Progressive Stream)
app.get('/api/stream/audio', async (req: Request, res: Response) => {
  try {
    const title = decodeHtmlEntities(req.query.title as string || '');
    const artist = decodeHtmlEntities(req.query.artist as string || '');
    const saavnId = (req.query.saavnId as string || '').trim();
    const youtubeId = (req.query.youtubeId as string || '').trim();
    const rawDuration = parseFloat(String(req.query.duration || '0'));
    const expectedDurationSec = Number.isFinite(rawDuration) && rawDuration >= 45 && rawDuration <= 3600
      ? Math.round(rawDuration)
      : 0;

    if (!title && !artist && !saavnId && !youtubeId) {
      res.status(400).send('Missing title or artist');
      return;
    }

    const cleanKey = buildAudioStreamCacheKey(title, artist, saavnId || youtubeId);
    const cacheFile = `/tmp/audio_cache/v12_${cleanKey}.mp3`;
    const explicitStreamUrl = (req.query.streamUrl as string || '').trim();

    // 1. Serve immediately from v12 hash-isolated cache ONLY if > 600KB (full-length track)
    if (fs.existsSync(cacheFile)) {
      const sz = fs.statSync(cacheFile).size;
      if (sz > 600000) {
        return streamMediaFile(cacheFile, req, res, 'audio/mpeg');
      } else {
        try { fs.unlinkSync(cacheFile); } catch {}
      }
    }

    const resolvedCacheEntry = resolvedAudioUrlCache.get(cleanKey);
    if (resolvedCacheEntry && Date.now() - resolvedCacheEntry.ts < 900000) {
      if (await deliverAudioStream(resolvedCacheEntry.url, cacheFile, req, res, expectedDurationSec)) return;
      resolvedAudioUrlCache.delete(cleanKey);
    }

    const cleanT = cleanTitleForMatch(title);
    const cleanA = cleanArtistForMatch(artist);

    // 2. Fast-path explicit verified full-length CDN URL if already attached (e.g. direct decrypted Saavn master)
    if (explicitStreamUrl && explicitStreamUrl.startsWith('http') && !isPreviewStreamUrl(explicitStreamUrl)) {
      if (await deliverAudioStream(explicitStreamUrl, cacheFile, req, res, expectedDurationSec)) {
        resolvedAudioUrlCache.set(cleanKey, { url: explicitStreamUrl, ts: Date.now() });
        return;
      }
    }

    // 3. Query JioSaavn (exact track ID first, then verified title + artist + duration match with _320 -> _160 fallback)
    // Only bypass JioSaavn for literal DJ crossovers / mashups / speed-altered edits, NOT official studio remixes like "KALYANI (Remix)".
    const skipSaavnForCrossoverOrEdit =
      !saavnId &&
      Boolean(
        extractCrossoverOperands(title) ||
          /\b(?:mashup|dark\s*flip|flip|bootleg|nightcore|daycore|8d|9d|bass\s*boosted|sped\s*up|speed\s*up|slowed(?:\s+down)?|lo[\s-]?fi|phonk)\b/i.test(
            title
          )
      );
    if (saavnId || (cleanT && !skipSaavnForCrossoverOrEdit)) {
      try {
        const saavnMaster = await findBestSaavnMasterUrl(title, artist, saavnId, expectedDurationSec);
        if (saavnMaster && (await deliverAudioStream(saavnMaster, cacheFile, req, res, expectedDurationSec))) {
          resolvedAudioUrlCache.set(cleanKey, { url: saavnMaster, ts: Date.now() });
          return;
        }
      } catch (err) {
        console.warn('Saavn stream resolution error:', err);
      }
    }

    // 4. Full-length verified SoundCloud fallback (strictly whole-word matched, no covers/edits/SNIP)
    if (cleanT) {
      try {
        const fullLengthStreamUrl = await findAccurateAudioStreamUrl(title, artist, expectedDurationSec);
        if (fullLengthStreamUrl && (await deliverAudioStream(fullLengthStreamUrl, cacheFile, req, res, expectedDurationSec))) {
          resolvedAudioUrlCache.set(cleanKey, { url: fullLengthStreamUrl, ts: Date.now() });
          return;
        }
      } catch (err) {
        console.warn('Full length stream resolution error:', err);
      }
    }

    // 5. Verified Audius full-length fallback (strict title + artist + >=75s duration check)
    if (cleanT) {
      try {
        const audiusStream = await fetchAudiusStreamUrl(title, artist, expectedDurationSec);
        if (audiusStream && (await deliverAudioStream(audiusStream, cacheFile, req, res, expectedDurationSec))) {
          resolvedAudioUrlCache.set(cleanKey, { url: audiusStream, ts: Date.now() });
          return;
        }
      } catch {}
    }

    // 6. Verified Full-Length Official Audio Mirror fallback (Rutube / Dailymotion full song audio via yt-dlp)
    if (cleanT) {
      try {
        const mirrorStream = await findFullLengthMirrorAudioUrl(title, artist, expectedDurationSec);
        if (mirrorStream && (await deliverAudioStream(mirrorStream, cacheFile, req, res, expectedDurationSec))) {
          resolvedAudioUrlCache.set(cleanKey, { url: mirrorStream, ts: Date.now() });
          return;
        }
      } catch {}
    }

    // 6.5. Explicit YouTube Video audio fallback for viral crossovers (e.g. "Sajan Sajan x Batman") via yt-dlp
    if (/^[a-zA-Z0-9_-]{8,16}$/.test(youtubeId)) {
      try {
        const ytDlpBin = await ensureYtDlpBinary();
        const cookiesPath = getActiveYouTubeCookiesPath();
        const ytArgs = [
          '--no-playlist',
          '--no-warnings',
          ...(cookiesPath ? ['--cookies', cookiesPath] : []),
          '-f',
          'bestaudio/best',
          '-g',
          `https://www.youtube.com/watch?v=${youtubeId}`,
        ];
        const ytAudioUrl = await new Promise<string>((resolve) => {
          const proc = spawn(ytDlpBin, ytArgs, { stdio: ['ignore', 'pipe', 'ignore'] });
          let out = '';
          proc.stdout?.on('data', (c) => { out += c.toString(); });
          const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve(''); }, 9000);
          proc.on('close', () => {
            clearTimeout(timer);
            const u = out.split(/\r?\n/).find((l) => l.trim().startsWith('http'))?.trim() || '';
            resolve(u);
          });
          proc.on('error', () => { clearTimeout(timer); resolve(''); });
        });
        if (ytAudioUrl && (await deliverAudioStream(ytAudioUrl, cacheFile, req, res, expectedDurationSec))) {
          resolvedAudioUrlCache.set(cleanKey, { url: ytAudioUrl, ts: Date.now() });
          return;
        }
      } catch {}
    }

    // 6.75. Verified full-length YouTube audio search fallback before dropping to 30s previews
    if (cleanT && !isVercelRuntime) {
      try {
        const ytDlpBin = await ensureYtDlpBinary();
        if (ytDlpBin) {
          const cookiesPath = getActiveYouTubeCookiesPath();
          const searchTarget = `ytsearch3:${cleanT} ${cleanA || ''} official audio`.trim();
          const metaLines = await new Promise<string[]>((resolve) => {
            const proc = spawn(
              ytDlpBin,
              [
                '--no-playlist',
                '--no-warnings',
                '--flat-playlist',
                '--print',
                '%(id)s\t%(duration)s\t%(title)s\t%(uploader)s',
                ...(cookiesPath ? ['--cookies', cookiesPath] : []),
                searchTarget,
              ],
              { stdio: ['ignore', 'pipe', 'ignore'] }
            );
            let out = '';
            proc.stdout?.on('data', (c) => { out += c.toString(); });
            const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve([]); }, 7000);
            proc.on('close', () => {
              clearTimeout(timer);
              resolve(out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
            });
            proc.on('error', () => { clearTimeout(timer); resolve([]); });
          });

          const isLongDevotionalReq = /\b(bhajan|aarti|chalisa|mantra|stotra|stotram|kirtan|qawwali|classical)\b/i.test(title);
          let matchedYtId = '';
          for (const line of metaLines) {
            const [vid, durRaw, vTitle = '', vUploader = ''] = line.split('\t');
            const dur = parseFloat(durRaw || '0');
            if (!vid || !/^[a-zA-Z0-9_-]{11}$/.test(vid)) continue;
            if (!isFinite(dur) || dur < 75 || (!isLongDevotionalReq && dur > 480)) continue;
            if (isJunkMusicText(vTitle, title, vUploader)) continue;
            if (!doesPreviewMatchTrack(vTitle, vUploader, title, artist, expectedDurationSec, dur)) continue;
            matchedYtId = vid;
            break;
          }

          if (matchedYtId) {
            const ytAudioUrl = await new Promise<string>((resolve) => {
              const proc = spawn(
                ytDlpBin,
                [
                  '--no-playlist',
                  '--no-warnings',
                  ...(cookiesPath ? ['--cookies', cookiesPath] : []),
                  '-f',
                  'bestaudio/best',
                  '-g',
                  `https://www.youtube.com/watch?v=${matchedYtId}`,
                ],
                { stdio: ['ignore', 'pipe', 'ignore'] }
              );
              let out = '';
              proc.stdout?.on('data', (c) => { out += c.toString(); });
              const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve(''); }, 9000);
              proc.on('close', () => {
                clearTimeout(timer);
                resolve(out.split(/\r?\n/).find((l) => l.trim().startsWith('http'))?.trim() || '');
              });
              proc.on('error', () => { clearTimeout(timer); resolve(''); });
            });
            if (ytAudioUrl && (await deliverAudioStream(ytAudioUrl, cacheFile, req, res, expectedDurationSec))) {
              resolvedAudioUrlCache.set(cleanKey, { url: ytAudioUrl, ts: Date.now() });
              return;
            }
          }
        }
      } catch {}
    }

    // 7. Never fall back to 30-second previews or silence.mp3; signal HTTP 404 cleanly so player handles error/skip
    if (!res.headersSent) {
      res.status(404).send('Audio stream unavailable');
    }
  } catch (err) {
    console.warn('Audio stream route error:', err);
    if (!res.headersSent) {
      res.status(500).end();
    } else if (!res.destroyed) {
      res.destroy();
    }
  }
});

// Resolve and cache full-length master MP3 audio file for exact playback/download consistency
async function ensureCachedMasterAudio(
  rawTitle: string,
  rawArtist: string,
  explicitStreamUrl = '',
  saavnId = ''
): Promise<{ filePath?: string; directUrl?: string }> {
  const decodedTitle = decodeHtmlEntities(rawTitle || 'track');
  const decodedArtist = decodeHtmlEntities(rawArtist || '');
  const title = sanitizeFilename(decodedTitle);
  const artist = sanitizeFilename(decodedArtist);
  const cleanKey = buildAudioStreamCacheKey(decodedTitle, decodedArtist, saavnId);
  const cachedAudio = `/tmp/audio_cache/v12_${cleanKey}.mp3`;

  if (fs.existsSync(cachedAudio) && fs.statSync(cachedAudio).size > 250000) {
    return { filePath: cachedAudio };
  }

  let sourceUrl = '';
  if (explicitStreamUrl && explicitStreamUrl.startsWith('http') && !isPreviewStreamUrl(explicitStreamUrl)) {
    sourceUrl = explicitStreamUrl;
  }
  if (!sourceUrl) {
    try {
      sourceUrl = (await findBestSaavnMasterUrl(decodedTitle, decodedArtist, saavnId)) || '';
    } catch {}
  }
  if (!sourceUrl) {
    try {
      sourceUrl = (await findAccurateAudioStreamUrl(decodedTitle, decodedArtist)) || '';
    } catch {}
  }
  if (!sourceUrl) {
    try {
      sourceUrl = (await fetchAudiusStreamUrl(decodedTitle, decodedArtist)) || '';
    } catch {}
  }
  if (!sourceUrl) {
    try {
      sourceUrl = (await findFullLengthMirrorAudioUrl(decodedTitle, decodedArtist)) || '';
    } catch {}
  }

  if (sourceUrl && sourceUrl.startsWith('http')) {
    if (!HAS_FFMPEG || isVercelRuntime) {
      return { directUrl: sourceUrl };
    }
    const isHls = sourceUrl.includes('.m3u8') || sourceUrl.includes('/playlist');
    const tempCache = `/tmp/audio_cache/dl_${cleanKey}_${Date.now()}.mp3`;
    const ok = await new Promise<boolean>((resolve) => {
      const ff = spawn(
        FFMPEG_PATH,
        [
          '-y',
          ...(isHls ? [] : ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '3']),
          '-i', sourceUrl,
          '-vn',
          '-c:a', 'libmp3lame',
          '-b:a', '320k',
          '-ar', '44100',
          '-id3v2_version', '3',
          tempCache,
        ],
        { stdio: ['ignore', 'ignore', 'ignore'] }
      );
      const timer = setTimeout(() => {
        try { ff.kill(); } catch {}
        resolve(false);
      }, 45000);
      ff.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0 && fs.existsSync(tempCache) && fs.statSync(tempCache).size > 250000);
      });
      ff.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
    });

    if (ok && fs.existsSync(tempCache)) {
      try {
        fs.renameSync(tempCache, cachedAudio);
        return { filePath: cachedAudio };
      } catch {
        return { filePath: tempCache };
      }
    } else {
      try { if (fs.existsSync(tempCache)) fs.unlinkSync(tempCache); } catch {}
    }
    return { directUrl: sourceUrl };
  }

  return {};
}

function buildVideoCacheKey(rawTitle: string, rawArtist: string, saavnId = ''): string {
  const norm = `${rawArtist.trim().toLowerCase()}|${rawTitle.trim().toLowerCase()}|${saavnId.trim()}`;
  const hash = CryptoJS.MD5(norm).toString().slice(0, 12);
  const slug = sanitizeFilename(`${rawTitle}_${rawArtist}`)
    .toLowerCase()
    .replace(/\s+/g, '_')
    .slice(0, 36)
    .replace(/_+$/g, '');
  return `${slug || 'track'}_${hash}`;
}

interface RealVideoResult {
  ok: boolean;
  filePath?: string;
  source?: 'youtube' | 'rutube' | 'dailymotion';
  resolution?: string;
  code?: 'YOUTUBE_BOT_CHECK' | 'NO_VIDEO_MATCH' | 'DOWNLOAD_FAILED';
  needsCookies?: boolean;
  youtubeId?: string;
  youtubeUrl?: string;
  error?: string;
}

const realVideoInFlight = new Map<string, Promise<RealVideoResult>>();
const USER_YT_COOKIES_FILE = '/tmp/video_cache/yt_user_cookies.txt';

function ensureVideoCacheDir() {
  const dir = '/tmp/video_cache';
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getActiveYouTubeCookiesPath(inlineCookiesTxt?: string): string | null {
  ensureVideoCacheDir();
  if (inlineCookiesTxt && inlineCookiesTxt.trim().length > 20) {
    try {
      fs.writeFileSync(USER_YT_COOKIES_FILE, inlineCookiesTxt.trim() + '\n', { mode: 0o600 });
      return USER_YT_COOKIES_FILE;
    } catch {}
  }

  if (process.env.YOUTUBE_COOKIES && process.env.YOUTUBE_COOKIES.trim().length > 20) {
    const envCookieFile = '/tmp/video_cache/yt_env_cookies.txt';
    try {
      fs.writeFileSync(envCookieFile, process.env.YOUTUBE_COOKIES.trim() + '\n', { mode: 0o600 });
      return envCookieFile;
    } catch {}
  }

  const candidates = [
    process.env.YOUTUBE_COOKIES_PATH || '',
    USER_YT_COOKIES_FILE,
    path.join(PROJECT_ROOT, 'cookies.txt'),
    '/tmp/yt_cookies.txt',
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).size > 20) {
        return p;
      }
    } catch {}
  }
  return null;
}

interface VideoQualityProbe {
  width: number;
  height: number;
  videoBitrateKbps: number;
  label: string;
}

function formatResolutionLabel(width: number, height: number): string {
  if (width >= 1800 || height >= 1000) return '1080p Full HD MP4';
  if (width >= 1150 || height >= 640) return '720p HD MP4';
  if (width >= 760 || height >= 460) return '480p SD MP4';
  if (height > 0) return `${height}p MP4`;
  return 'Official Video MP4';
}

function isAcceptableHdVideo(probe: VideoQualityProbe): boolean {
  if (probe.width > 0 || probe.height > 0) {
    const isHdDims = probe.width >= 1150 || probe.height >= 640;
    if (!isHdDims) return false;
  }
  if (probe.videoBitrateKbps > 0 && probe.videoBitrateKbps < 480) {
    return false;
  }
  return true;
}

async function probeVideoQuality(filePath: string): Promise<VideoQualityProbe> {
  if (FFPROBE_PATH) {
    const ffprobeRes = await new Promise<VideoQualityProbe | null>((resolve) => {
      const proc = spawn(
        FFPROBE_PATH,
        ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,bit_rate', '-of', 'csv=p=0', filePath],
        { stdio: ['ignore', 'pipe', 'ignore'] }
      );
      let out = '';
      proc.stdout?.on('data', (c) => {
        out += c.toString();
      });
      const timer = setTimeout(() => {
        try { proc.kill(); } catch {}
        resolve(null);
      }, 3000);
      proc.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 || !out.trim()) return resolve(null);
        const parts = out.trim().split(/\r?\n/)[0].split(',').map((s) => parseInt(s.trim(), 10));
        const width = isFinite(parts[0]) && parts[0] > 0 ? parts[0] : 0;
        const height = isFinite(parts[1]) && parts[1] > 0 ? parts[1] : 0;
        const bps = isFinite(parts[2]) && parts[2] > 0 ? parts[2] : 0;
        const videoBitrateKbps = bps > 0 ? Math.round(bps / 1000) : 0;
        if (!width && !height) return resolve(null);
        resolve({ width, height, videoBitrateKbps, label: formatResolutionLabel(width, height) });
      });
      proc.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
    });
    if (ffprobeRes) return ffprobeRes;
  }

  // Portable fallback using bundled FFMPEG_PATH (ffmpeg-static) when ffprobe is absent
  return new Promise((resolve) => {
    const proc = spawn(FFMPEG_PATH, ['-hide_banner', '-i', filePath], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let errText = '';
    proc.stderr?.on('data', (c) => {
      errText = (errText + c.toString()).slice(-3000);
    });
    const timer = setTimeout(() => {
      try { proc.kill(); } catch {}
      resolve({ width: 0, height: 0, videoBitrateKbps: 0, label: 'Official Video MP4' });
    }, 3500);
    proc.on('close', () => {
      clearTimeout(timer);
      const videoLine = errText.split(/\r?\n/).find((l) => /Video:/i.test(l)) || '';
      const dimMatch = videoLine.match(/(\d{3,4})x(\d{3,4})/);
      const brMatch = videoLine.match(/(\d+)\s*kb\/s/i);
      const width = dimMatch ? parseInt(dimMatch[1], 10) : 0;
      const height = dimMatch ? parseInt(dimMatch[2], 10) : 0;
      const videoBitrateKbps = brMatch ? parseInt(brMatch[1], 10) : 0;
      resolve({ width, height, videoBitrateKbps, label: formatResolutionLabel(width, height) });
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve({ width: 0, height: 0, videoBitrateKbps: 0, label: 'Official Video MP4' });
    });
  });
}

async function probeVideoResolutionLabel(filePath: string): Promise<string> {
  const probed = await probeVideoQuality(filePath);
  return probed.label;
}

// Purge any legacy low-res or ultra-low-bitrate video cache entries on startup
try {
  if (fs.existsSync('/tmp/video_cache')) {
    for (const file of fs.readdirSync('/tmp/video_cache')) {
      if (file.endsWith('.mp4') && /^real_(?:yt|rt|dm)_/.test(file)) {
        const fullP = path.join('/tmp/video_cache', file);
        void probeVideoQuality(fullP).then((q) => {
          if (!isAcceptableHdVideo(q)) {
            try { fs.unlinkSync(fullP); } catch {}
          }
        });
      }
    }
  }
} catch {}

async function extractRealYouTubeMp4(
  videoId: string,
  cookiesPath: string | null
): Promise<{ ok: boolean; filePath?: string; resolution?: string; botBlocked?: boolean; error?: string }> {
  const videoCacheDir = ensureVideoCacheDir();
  const destMp4 = path.join(videoCacheDir, `real_yt_${videoId}.mp4`);
  if (fs.existsSync(destMp4) && fs.statSync(destMp4).size > 300000) {
    const q = await probeVideoQuality(destMp4);
    if (isAcceptableHdVideo(q)) {
      return { ok: true, filePath: destMp4, resolution: q.label };
    }
    try { fs.unlinkSync(destMp4); } catch {}
  }

  const ytDlpBin = await ensureYtDlpBinary();
  const tempBase = path.join(videoCacheDir, `tmp_yt_${videoId}_${Date.now()}`);
  const tempOutTemplate = `${tempBase}.%(ext)s`;
  const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;

  const args = [
    '--no-playlist',
    '--no-warnings',
    '--ffmpeg-location', FFMPEG_PATH,
    ...(cookiesPath ? ['--cookies', cookiesPath] : []),
    '-S', 'res:1080,fps,br',
    '-f', 'bv*[height>=1000][height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height>=1000][height<=1080]+ba/bv*[height>=1000][ext=mp4]+ba[ext=m4a]/bv*[height>=1000]+ba/bv*[height>=720][height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height>=720][height<=1080]+ba/b[height>=720]/bv*+ba/b',
    '--merge-output-format', 'mp4',
    '-o', tempOutTemplate,
    ytUrl,
  ];

  const runResult = await new Promise<{ code: number | null; stderr: string }>((resolve) => {
    const proc = spawn(ytDlpBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let errTail = '';
    proc.stderr?.on('data', (chunk) => {
      errTail = (errTail + chunk.toString()).slice(-1200);
    });
    const timer = setTimeout(() => {
      try { proc.kill(); } catch {}
      resolve({ code: -1, stderr: 'YouTube video download timed out.' });
    }, 115000);
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stderr: errTail });
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: err?.message || 'yt-dlp execution failed' });
    });
  });

  const producedFile = [`${tempBase}.mp4`, `${tempBase}.mkv`, `${tempBase}.webm`].find(
    (p) => fs.existsSync(p) && fs.statSync(p).size > 300000
  );

  if (runResult.code === 0 && producedFile && producedFile.endsWith('.mp4')) {
    const q = await probeVideoQuality(producedFile);
    if (isAcceptableHdVideo(q)) {
      try {
        fs.renameSync(producedFile, destMp4);
        return { ok: true, filePath: destMp4, resolution: q.label };
      } catch {
        return { ok: true, filePath: producedFile, resolution: q.label };
      }
    }
    try { fs.unlinkSync(producedFile); } catch {}
  }

  for (const ext of ['.mp4', '.mkv', '.webm', '.part', '.ytdl']) {
    try {
      if (fs.existsSync(`${tempBase}${ext}`)) fs.unlinkSync(`${tempBase}${ext}`);
    } catch {}
  }

  const botBlocked = /sign in to confirm you.?re not a bot|cookies-from-browser|precondition check failed/i.test(
    runResult.stderr
  );
  return {
    ok: false,
    botBlocked,
    error: botBlocked
      ? 'YouTube requires authentication cookies from this server IP ("Sign in to confirm you’re not a bot").'
      : runResult.stderr.trim() || 'Could not extract video stream from YouTube.',
  };
}

function isNonOfficialVideoCandidateTitle(rawTitle: string, targetTitle: string): boolean {
  const titleLower = rawTitle.toLowerCase();
  const targetLower = targetTitle.toLowerCase();
  const rejectRe =
    /(status|whatsapp|reels|shorts|trailer|teaser|reaction|karaoke|cover|instrumental|slowed|reverb|8d\s|8k\s|mashup|nightcore|unboxing|interview|lyric(s|al)?|with\s*lyrics|lyrics\s*with|\baudio\b|official\s*audio|full\s*audio|chipmunk|lofi|remix|dance\s*steps|harmonica|drum\s*performance|best\s*songs|top\s*\d+|songs\s*collection|english\s*version|bengali\s*version|unplugged|live\s+at|concert)/i;
  if (rejectRe.test(titleLower) && !/(cover|karaoke|slowed|reverb|mashup|lofi|remix|lyrics|unplugged|live)/i.test(targetLower)) {
    return true;
  }
  return false;
}

function scoreOfficialMirrorCandidate(
  candTitle: string,
  ownerName: string,
  durationSec: number,
  targetTitle: string,
  targetArtist: string,
  opts?: { verified?: boolean; minDuration?: number; maxDuration?: number }
): number {
  const minDur = opts?.minDuration ?? 105;
  const maxDur = /chalisa|bhajan|symphony/i.test(targetTitle) ? 680 : opts?.maxDuration ?? 480;
  if (!candTitle || durationSec < minDur || durationSec > maxDur) return -1;
  if (isNonOfficialVideoCandidateTitle(candTitle, targetTitle)) return -1;

  const titleLower = candTitle.toLowerCase();
  const ownerLower = (ownerName || '').toLowerCase();
  const cleanCand = cleanTitleForLookup(candTitle);
  const cleanTarget = cleanTitleForLookup(targetTitle);
  const titleWords = cleanTarget.split(/\s+/).filter((w) => w.length >= 2);
  if (titleWords.length === 0) return -1;

  const matchedTitleWords = titleWords.filter((w) => cleanCand.includes(w) || titleLower.includes(w)).length;
  if (matchedTitleWords / titleWords.length < 0.75) return -1;

  const cleanArtist = cleanTitleForLookup(targetArtist);
  const artistWords = cleanArtist
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^(feat|ft|with|and|the|official)$/i.test(w));
  const combined = `${titleLower} ${ownerLower}`;
  if (artistWords.length > 0 && !artistWords.some((w) => combined.includes(w))) {
    return -1;
  }

  let score = 200 + matchedTitleWords * 40;
  if (opts?.verified) score += 120;
  if (
    /(vevo|t-series|tseries|sony\s*music|zee\s*music|saregama|yrf|tips\s*official|universal|warner|atlantic|columbia|republic|interscope|purecharts|rtl2)/i.test(
      `${ownerLower} ${titleLower}`
    )
  ) {
    score += 100;
  }
  if (/official\s*(music\s*)?video|full\s*video|clip|hd\s*video/i.test(titleLower)) score += 90;
  return score;
}

async function extractRealRutubeMp4(
  rawTitle: string,
  rawArtist: string
): Promise<{ ok: boolean; filePath?: string; resolution?: string }> {
  const cleanT = cleanTitleForLookup(rawTitle) || rawTitle;
  const cleanA = cleanArtistForMatch(rawArtist);
  const queries = [
    `${cleanT} ${cleanA} official video`.trim(),
    `${cleanT} ${cleanA}`.trim(),
  ].filter(Boolean);

  try {
    const candidateMap = new Map<string, { item: any; score: number }>();
    for (const q of queries) {
      const searchRes = await fetch(
        `https://rutube.ru/api/search/video/?query=${encodeURIComponent(q)}`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!searchRes.ok) continue;
      const searchData = await searchRes.json();
      const candidates = Array.isArray(searchData?.results) ? searchData.results : [];
      for (const item of candidates) {
        if (!item?.id) continue;
        const score = scoreOfficialMirrorCandidate(
          String(item?.title || ''),
          String(item?.author?.name || ''),
          Number(item?.duration || 0),
          rawTitle,
          rawArtist,
          { verified: Boolean(item?.is_official) }
        );
        if (score > 0) {
          const prev = candidateMap.get(String(item.id));
          if (!prev || score > prev.score) {
            candidateMap.set(String(item.id), { item, score });
          }
        }
      }
      const topScore = Math.max(0, ...Array.from(candidateMap.values()).map((c) => c.score));
      if (topScore >= 320 && candidateMap.size >= 2) break;
    }

    const topCandidates = Array.from(candidateMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    if (topCandidates.length === 0) return { ok: false };

    const ytDlpBin = await ensureYtDlpBinary();
    const videoCacheDir = ensureVideoCacheDir();

    for (const { item: cand } of topCandidates) {
      const destMp4 = path.join(videoCacheDir, `real_rt_${cand.id}.mp4`);
      if (fs.existsSync(destMp4) && fs.statSync(destMp4).size > 500000) {
        const cachedProbe = await probeVideoQuality(destMp4);
        if (isAcceptableHdVideo(cachedProbe)) {
          return { ok: true, filePath: destMp4, resolution: cachedProbe.label };
        }
        try { fs.unlinkSync(destMp4); } catch {}
      }

      const tempPrefix = `tmp_rt_${cand.id}_${Date.now()}`;
      const tempBase = path.join(videoCacheDir, tempPrefix);
      const tempOut = `${tempBase}.%(ext)s`;
      const rtUrl = `https://rutube.ru/video/${cand.id}/`;

      const args = [
        '--no-playlist',
        '--no-warnings',
        '-N', '12',
        '--ffmpeg-location', FFMPEG_PATH,
        '-S', 'res:1080,tbr',
        '-f', 'bv*[height>=1000][height<=1080]+ba/best[height>=1000][height<=1080]/bv*[height>=720][height<=1080]+ba/best[height>=720][height<=1080]/best[height<=1080]/best',
        '--merge-output-format', 'mp4',
        '-o', tempOut,
        rtUrl,
      ];

      const runResult = await new Promise<boolean>((resolve) => {
        const proc = spawn(ytDlpBin, args, { stdio: ['ignore', 'ignore', 'ignore'] });
        const timer = setTimeout(() => {
          try { proc.kill(); } catch {}
          resolve(false);
        }, 115000);
        proc.on('close', (code) => {
          clearTimeout(timer);
          resolve(code === 0 && fs.existsSync(`${tempBase}.mp4`) && fs.statSync(`${tempBase}.mp4`).size > 500000);
        });
        proc.on('error', () => {
          clearTimeout(timer);
          resolve(false);
        });
      });

      if (runResult && fs.existsSync(`${tempBase}.mp4`)) {
        const probe = await probeVideoQuality(`${tempBase}.mp4`);
        if (isAcceptableHdVideo(probe)) {
          try {
            fs.renameSync(`${tempBase}.mp4`, destMp4);
            return { ok: true, filePath: destMp4, resolution: probe.label };
          } catch {
            return { ok: true, filePath: `${tempBase}.mp4`, resolution: probe.label };
          }
        }
        try { fs.unlinkSync(`${tempBase}.mp4`); } catch {}
      }

      try {
        for (const entry of fs.readdirSync(videoCacheDir)) {
          if (entry.startsWith(tempPrefix)) {
            try { fs.unlinkSync(path.join(videoCacheDir, entry)); } catch {}
          }
        }
      } catch {}
    }
  } catch {}
  return { ok: false };
}

function scoreDailymotionMusicVideo(item: any, targetTitle: string, targetArtist: string): number {
  const base = scoreOfficialMirrorCandidate(
    String(item?.title || ''),
    String(item?.['owner.username'] || ''),
    Number(item?.duration || 0),
    targetTitle,
    targetArtist,
    { verified: Boolean(item?.verified), minDuration: 95, maxDuration: 680 }
  );
  if (base <= 0) return base;
  const fmts: string[] = Array.isArray(item?.available_formats) ? item.available_formats : [];
  if (fmts.includes('hd1080')) return base + 140;
  if (fmts.includes('hd720')) return base + 40;
  if (fmts.length > 0 && !fmts.includes('hd720') && !fmts.includes('hd1080')) return -1;
  return base;
}

async function extractRealDailymotionMp4(
  rawTitle: string,
  rawArtist: string
): Promise<{ ok: boolean; filePath?: string; resolution?: string; error?: string }> {
  const cleanT = cleanTitleForLookup(rawTitle) || rawTitle;
  const cleanA = cleanArtistForMatch(rawArtist);
  const queries = [
    `${cleanT} ${cleanA} official video`.trim(),
    `${cleanT} ${cleanA}`.trim(),
  ].filter(Boolean);

  try {
    const candidateMap = new Map<string, { item: any; score: number }>();
    for (const q of queries) {
      const searchRes = await fetch(
        `https://api.dailymotion.com/videos?search=${encodeURIComponent(q)}&fields=id,title,duration,owner.username,verified,available_formats&limit=12`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (!searchRes.ok) continue;
      const searchData = await searchRes.json();
      const candidates = Array.isArray(searchData?.list) ? searchData.list : [];
      for (const item of candidates) {
        if (!item?.id) continue;
        const score = scoreDailymotionMusicVideo(item, rawTitle, rawArtist);
        if (score > 0) {
          const prev = candidateMap.get(String(item.id));
          if (!prev || score > prev.score) {
            candidateMap.set(String(item.id), { item, score });
          }
        }
      }
      const topScore = Math.max(0, ...Array.from(candidateMap.values()).map((c) => c.score));
      if (topScore >= 340) break;
    }

    const topCandidates = Array.from(candidateMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    if (topCandidates.length === 0) return { ok: false };

    const ytDlpBin = await ensureYtDlpBinary();
    const videoCacheDir = ensureVideoCacheDir();

    for (const { item: best } of topCandidates) {
      const destMp4 = path.join(videoCacheDir, `real_dm_${best.id}.mp4`);
      if (fs.existsSync(destMp4) && fs.statSync(destMp4).size > 500000) {
        const probe = await probeVideoQuality(destMp4);
        if (isAcceptableHdVideo(probe)) {
          return { ok: true, filePath: destMp4, resolution: probe.label };
        }
        try { fs.unlinkSync(destMp4); } catch {}
      }

      const dmUrl = `https://www.dailymotion.com/video/${best.id}`;
      const streamUrl = await new Promise<string>((resolve) => {
        const proc = spawn(
          ytDlpBin,
          [
            '--no-playlist',
            '--no-warnings',
            '-S', 'res:1080,tbr',
            '-f', 'best[height>=1000][height<=1080]/best[width>=1800]/best[height>=720][height<=1080]/best[width>=1150]/best[height<=1080]/best',
            '-g',
            dmUrl,
          ],
          { stdio: ['ignore', 'pipe', 'ignore'] }
        );
        let out = '';
        proc.stdout?.on('data', (c) => { out += c.toString(); });
        const timer = setTimeout(() => { try { proc.kill(); } catch {} resolve(''); }, 15000);
        proc.on('close', () => {
          clearTimeout(timer);
          resolve(out.split(/\r?\n/).find((l) => l.startsWith('http')) || '');
        });
        proc.on('error', () => { clearTimeout(timer); resolve(''); });
      });

      if (!streamUrl) continue;

      const tempMp4 = `${destMp4}.tmp_${Date.now()}.mp4`;
      const runRemux = (withBsf: boolean) =>
        new Promise<boolean>((resolve) => {
          const ffArgs = [
            '-y',
            '-i',
            streamUrl,
            '-c',
            'copy',
            ...(withBsf ? ['-bsf:a', 'aac_adtstoasc'] : []),
            '-movflags',
            '+faststart',
            tempMp4,
          ];
          const ff = spawn(FFMPEG_PATH, ffArgs, { stdio: ['ignore', 'ignore', 'ignore'] });
          const timer = setTimeout(() => { try { ff.kill(); } catch {} resolve(false); }, 95000);
          ff.on('close', (code) => {
            clearTimeout(timer);
            resolve(code === 0 && fs.existsSync(tempMp4) && fs.statSync(tempMp4).size > 500000);
          });
          ff.on('error', () => { clearTimeout(timer); resolve(false); });
        });

      let muxOk = await runRemux(true);
      if (!muxOk) {
        try { if (fs.existsSync(tempMp4)) fs.unlinkSync(tempMp4); } catch {}
        muxOk = await runRemux(false);
      }

      if (muxOk && fs.existsSync(tempMp4)) {
        const probe = await probeVideoQuality(tempMp4);
        if (!isAcceptableHdVideo(probe)) {
          try { fs.unlinkSync(tempMp4); } catch {}
          continue;
        }
        try {
          fs.renameSync(tempMp4, destMp4);
          return { ok: true, filePath: destMp4, resolution: probe.label };
        } catch {
          return { ok: true, filePath: tempMp4, resolution: probe.label };
        }
      } else {
        try { if (fs.existsSync(tempMp4)) fs.unlinkSync(tempMp4); } catch {}
      }
    }
  } catch {}
  return { ok: false };
}

async function downloadRealOfficialVideo(params: {
  rawTitle: string;
  rawArtist: string;
  videoId?: string;
  cookiesTxt?: string;
}): Promise<RealVideoResult> {
  const cookiesPath = getActiveYouTubeCookiesPath(params.cookiesTxt);
  let resolvedVideoId = (params.videoId || '').trim();
  if (!resolvedVideoId && params.rawTitle) {
    try {
      resolvedVideoId = (await resolveYouTubeVideoId(params.rawTitle, params.rawArtist)) || '';
    } catch {}
  }

  if (isVercelRuntime || !HAS_FFMPEG) {
    const ytUrl = resolvedVideoId ? `https://www.youtube.com/watch?v=${resolvedVideoId}` : undefined;
    return {
      ok: false,
      code: 'DOWNLOAD_FAILED',
      youtubeId: resolvedVideoId || undefined,
      youtubeUrl: ytUrl,
      error:
        'MP4 video file download requires desktop/VPS binaries (ffmpeg + yt-dlp) unavailable on serverless hosting. You can still stream official music videos directly inside the player!',
    };
  }

  const dedupKey = resolvedVideoId ? `yt_${resolvedVideoId}` : buildVideoCacheKey(params.rawTitle || 'track', params.rawArtist || '');
  const existing = realVideoInFlight.get(dedupKey);
  if (existing) return existing;

  const task = (async (): Promise<RealVideoResult> => {
    try {
      let ytBotBlocked = false;
      let ytErr = '';

      if (resolvedVideoId) {
        const ytRes = await extractRealYouTubeMp4(resolvedVideoId, cookiesPath);
        if (ytRes.ok && ytRes.filePath) {
          const resolution = ytRes.resolution || (await probeVideoResolutionLabel(ytRes.filePath));
          return {
            ok: true,
            filePath: ytRes.filePath,
            source: 'youtube',
            resolution,
            youtubeId: resolvedVideoId,
          };
        }
        ytBotBlocked = Boolean(ytRes.botBlocked);
        ytErr = ytRes.error || '';
      }

      // High-definition 720p/1080p official music video source (cookie-free)
      if (params.rawTitle) {
        const rtRes = await extractRealRutubeMp4(params.rawTitle, params.rawArtist || '');
        if (rtRes.ok && rtRes.filePath) {
          return {
            ok: true,
            filePath: rtRes.filePath,
            source: 'rutube',
            resolution: rtRes.resolution || '1080p Full HD MP4',
            youtubeId: resolvedVideoId || undefined,
          };
        }

        // Secondary official mirror (strictly verified against lyrics/cover/remix fakes)
        const dmRes = await extractRealDailymotionMp4(params.rawTitle, params.rawArtist || '');
        if (dmRes.ok && dmRes.filePath) {
          return {
            ok: true,
            filePath: dmRes.filePath,
            source: 'dailymotion',
            resolution: dmRes.resolution || '720p HD MP4',
            youtubeId: resolvedVideoId || undefined,
          };
        }
      }

      const ytUrl = resolvedVideoId ? `https://www.youtube.com/watch?v=${resolvedVideoId}` : undefined;
      if (ytBotBlocked) {
        return {
          ok: false,
          code: 'YOUTUBE_BOT_CHECK',
          needsCookies: true,
          youtubeId: resolvedVideoId || undefined,
          youtubeUrl: ytUrl,
          error:
            'YouTube blocked direct server download (bot check on cloud IP) and no HD official mirror was found. Import Netscape YouTube cookies.txt to download the 1080p YouTube MP4 directly, or watch the video in the player.',
        };
      }

      return {
        ok: false,
        code: resolvedVideoId ? 'DOWNLOAD_FAILED' : 'NO_VIDEO_MATCH',
        youtubeId: resolvedVideoId || undefined,
        youtubeUrl: ytUrl,
        error: ytErr || 'No downloadable official music video stream was found for this song.',
      };
    } finally {
      realVideoInFlight.delete(dedupKey);
    }
  })();

  realVideoInFlight.set(dedupKey, task);
  return task;
}

// Check or store Netscape YouTube cookies for authenticated yt-dlp video extraction
app.get('/api/youtube/cookies/status', (_req: Request, res: Response) => {
  const activePath = getActiveYouTubeCookiesPath();
  res.json({ configured: Boolean(activePath) });
});

app.post('/api/youtube/cookies', (req: Request, res: Response) => {
  const cookiesTxt = typeof req.body?.cookiesTxt === 'string' ? req.body.cookiesTxt.trim() : '';
  if (!cookiesTxt) {
    try {
      if (fs.existsSync(USER_YT_COOKIES_FILE)) fs.unlinkSync(USER_YT_COOKIES_FILE);
    } catch {}
    res.json({ ok: true, configured: Boolean(getActiveYouTubeCookiesPath()) });
    return;
  }

  if (!/youtube\.com|google\.com/i.test(cookiesTxt) || cookiesTxt.length < 30) {
    res.status(400).json({ ok: false, error: 'Please paste valid Netscape-format cookies.txt exported from youtube.com.' });
    return;
  }

  const savedPath = getActiveYouTubeCookiesPath(cookiesTxt);
  res.json({ ok: Boolean(savedPath), configured: Boolean(savedPath) });
});

// Prepare real official music video MP4 before download (NO fake static cover-image video generation)
app.all('/api/video/prepare', async (req: Request, res: Response) => {
  try {
    const src = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : req.query;
    const rawTitle = String(src.title || 'track').trim();
    const rawArtist = String(src.artist || '').trim();
    const videoId = String(src.videoId || '').trim();
    if (videoId && !isValidYouTubeVideoId(videoId)) {
      res.status(400).json({ ok: false, code: 'INVALID_VIDEO_ID', error: 'Invalid video ID.' });
      return;
    }
    const cookiesTxt = typeof src.cookiesTxt === 'string' ? src.cookiesTxt : undefined;

    const result = await downloadRealOfficialVideo({
      rawTitle,
      rawArtist,
      videoId,
      cookiesTxt,
    });

    if (!result.ok || !result.filePath || !fs.existsSync(result.filePath)) {
      res.status(result.needsCookies ? 403 : 404).json({
        ok: false,
        code: result.code || 'DOWNLOAD_FAILED',
        needsCookies: Boolean(result.needsCookies),
        youtubeId: result.youtubeId,
        youtubeUrl: result.youtubeUrl,
        error: result.error || 'Could not download official music video.',
      });
      return;
    }

    const stat = fs.statSync(result.filePath);
    const title = sanitizeFilename(rawTitle);
    const artist = sanitizeFilename(rawArtist);
    const baseName = artist ? `${artist} - ${title}` : title;
    const filename = `${baseName} (Official Video).mp4`;
    const cachedKey = path.basename(result.filePath);
    const downloadUrl = `/api/download?type=video&cachedKey=${encodeURIComponent(cachedKey)}&title=${encodeURIComponent(rawTitle)}&artist=${encodeURIComponent(rawArtist)}`;

    res.json({
      ok: true,
      source: result.source,
      resolution: result.resolution || 'Official Video MP4',
      youtubeId: result.youtubeId,
      cachedKey,
      downloadUrl,
      filename,
      fileSizeBytes: stat.size,
    });
  } catch (err) {
    console.warn('Video prepare route error:', err);
    if (!res.headersSent) {
      res.status(500).json({ ok: false, code: 'PREPARE_ERROR', error: 'Could not prepare official video.' });
    }
  }
});

// Native media stream for real official music video MP4 when available
app.get('/api/stream/video', async (req: Request, res: Response) => {
  try {
    const title = (req.query.title as string || '').trim();
    const artist = (req.query.artist as string || '').trim();
    const videoId = (req.query.videoId as string || '').trim();
    if (videoId && !isValidYouTubeVideoId(videoId)) {
      res.status(400).json({ ok: false, code: 'INVALID_VIDEO_ID', error: 'Invalid video ID.' });
      return;
    }

    const result = await downloadRealOfficialVideo({
      rawTitle: title || 'track',
      rawArtist: artist,
      videoId,
    });
    if (result.ok && result.filePath && fs.existsSync(result.filePath)) {
      return streamMediaFile(result.filePath, req, res, 'video/mp4');
    }
    res.status(result.needsCookies ? 403 : 404).json({
      ok: false,
      code: result.code,
      needsCookies: Boolean(result.needsCookies),
      error: result.error || 'Official video stream unavailable for direct proxy.',
    });
  } catch (err) {
    console.warn('Video stream route error:', err);
    if (!res.headersSent) {
      res.status(500).json({ ok: false, code: 'STREAM_ERROR', error: 'Official video stream failed.' });
    }
  }
});

// Download endpoint: Real MP3 Audio & Real Official Music Video MP4 files with byte-range resumption
app.get('/api/download', async (req: Request, res: Response) => {
  try {
    const rawTitle = ((req.query.title as string) || 'track').trim();
    const rawArtist = ((req.query.artist as string) || '').trim();
    const title = sanitizeFilename(rawTitle);
    const artist = sanitizeFilename(rawArtist);
    const type = (req.query.type as string) === 'video' ? 'video' : 'audio';
    const videoIdParam = (req.query.videoId as string || '').trim();
    const explicitStreamUrl = (req.query.streamUrl as string || '').trim();
    const saavnIdParam = (req.query.saavnId as string || '').trim();
    const cachedKeyParam = path.basename((req.query.cachedKey as string || '').trim());

    const downloadFilename = artist ? `${artist} - ${title}` : title;

    // Case 1: Audio Download (Instant 320kbps Master MP3 matching active playback)
    if (type === 'audio') {
      const resolved = await ensureCachedMasterAudio(rawTitle, rawArtist, explicitStreamUrl, saavnIdParam);
      if (resolved.filePath && fs.existsSync(resolved.filePath)) {
        return streamMediaFile(resolved.filePath, req, res, 'audio/mpeg', `${downloadFilename}.mp3`);
      }
      if (resolved.directUrl) {
        if (isVercelRuntime || req.headers.range || req.query.chunked === '1') {
          const proxied = await proxyProgressiveAudio(resolved.directUrl, req, res, {
            downloadFilename: `${downloadFilename}.mp3`,
            forceChunked: isVercelRuntime,
          });
          if (proxied) return;
          if (isVercelRuntime) {
            return res.redirect(302, resolved.directUrl);
          }
        }
        try {
          const remote = await fetch(resolved.directUrl, { signal: AbortSignal.timeout(20000) });
          if (remote.ok && remote.body) {
            const safeAscii = `${downloadFilename}.mp3`.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '');
            res.setHeader('Content-Disposition', `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(`${downloadFilename}.mp3`)}`);
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Accept-Ranges', 'bytes');
            const { Readable } = await import('stream');
            const nodeStream = Readable.fromWeb(remote.body as unknown as import('stream/web').ReadableStream);
            nodeStream.on('error', () => {
              if (!res.headersSent) res.status(502).end();
              else if (!res.destroyed) res.destroy();
            });
            req.on('close', () => nodeStream.destroy());
            return nodeStream.pipe(res);
          }
        } catch {}
      }

      res.status(502).json({ error: 'Audio download could not be generated' });
      return;
    }

    // Case 2: Cached or video download (strict video ID & directory confinement)
    if (videoIdParam && !isValidYouTubeVideoId(videoIdParam)) {
      res.status(400).json({ ok: false, code: 'INVALID_VIDEO_ID', error: 'Invalid video ID.' });
      return;
    }
    const rawCachedKey = String(req.query.cachedKey || '').trim();
    if (rawCachedKey && (rawCachedKey !== cachedKeyParam || rawCachedKey.includes('..'))) {
      res.status(400).json({ ok: false, code: 'INVALID_CACHE_KEY', error: 'Invalid cache key.' });
      return;
    }
    if (cachedKeyParam && /^real_(?:yt|rt|dm)_[A-Za-z0-9_-]{4,80}\.mp4$/.test(cachedKeyParam)) {
      const cacheRoot = path.resolve('/tmp/video_cache');
      const directCachedPath = path.resolve(cacheRoot, cachedKeyParam);
      if (
        directCachedPath.startsWith(cacheRoot + path.sep) &&
        fs.existsSync(directCachedPath) &&
        fs.statSync(directCachedPath).size > 300000
      ) {
        return streamMediaFile(directCachedPath, req, res, 'video/mp4', `${downloadFilename} (Official Video).mp4`);
      }
    }

    const videoResult = await downloadRealOfficialVideo({
      rawTitle,
      rawArtist,
      videoId: videoIdParam,
    });

    if (videoResult.ok && videoResult.filePath && fs.existsSync(videoResult.filePath)) {
      return streamMediaFile(videoResult.filePath, req, res, 'video/mp4', `${downloadFilename} (Official Video).mp4`);
    }

    res.status(videoResult.needsCookies ? 403 : 404).json({
      ok: false,
      code: videoResult.code,
      needsCookies: Boolean(videoResult.needsCookies),
      youtubeUrl: videoResult.youtubeUrl,
      error: videoResult.error || 'Real official video download unavailable',
    });
    return;
  } catch (err) {
    console.warn('Download route error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Download failed due to unexpected server error' });
    } else if (!res.destroyed) {
      res.destroy();
    }
  }
});

// Album tracks lookup endpoint (iTunes + Deezer)
app.get('/api/album/:albumId/tracks', async (req: Request, res: Response) => {
  const rawAlbumId = String(req.params.albumId || '').trim();
  const cleanId = rawAlbumId.replace(/^(itunes|deezer)-/, '');
  if (!cleanId) {
    res.json({ tracks: [] });
    return;
  }

  try {
    if (rawAlbumId.startsWith('deezer-')) {
      const r = await fetch(`https://api.deezer.com/album/${encodeURIComponent(cleanId)}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) {
        const albumData = await r.json();
        const rawCover = albumData.cover_xl || albumData.cover_big || albumData.cover_medium || '';
        const isCompAlbum =
          isPlaylistOrCompilationAlbumServer(albumData.title, albumData.artist?.name) ||
          isLiveConcertAlbumServer(albumData.title) ||
          isCompilationArtworkUrlServer(rawCover);
        const cover = isCompAlbum ? '' : normalizeServerArtworkUrl(rawCover);
        const items = albumData.tracks?.data || [];
        const tracks = items.map((t: any) => {
          const artistName = t.artist?.name || albumData.artist?.name || 'Unknown Artist';
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(artistName)}`;
          return {
            id: `deezer-${t.id}`,
            title: t.title,
            artist: artistName,
            album: isCompAlbum ? undefined : albumData.title,
            durationSeconds: t.duration || 210,
            artworkUrl: cover,
            highResArtworkUrl: cover,
            primarySource: 'deezer',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'deezer',
                providerTrackId: String(t.id),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(t.title)}&artist=${encodeURIComponent(artistName)}`,
              },
            ],
          };
        });
        if (isCompAlbum) {
          await resolveAuthenticArtworkForTracks(tracks.slice(0, 12), 8);
          stripRemainingCompilationBanners(tracks);
        }
        res.json({ tracks });
        return;
      }
    }

    // Default / iTunes album lookup
    const r = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(cleanId)}&entity=song`, {
      signal: AbortSignal.timeout(4000),
    });
    if (r.ok) {
      const data = await r.json();
      const tracks = (data?.results || [])
        .filter((item: any) => item.wrapperType === 'track')
        .map((item: any) => {
          const rawArt = item.artworkUrl100 || '';
          const isCompAlbum =
            isPlaylistOrCompilationAlbumServer(item.collectionName, item.artistName, item.trackName) ||
            isLiveConcertAlbumServer(item.collectionName) ||
            isCompilationArtworkUrlServer(rawArt);
          const artwork = isCompAlbum ? '' : normalizeServerArtworkUrl(rawArt);
          const streamUrl = `/api/stream/audio?title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(item.artistName)}`;
          return {
            id: `itunes-${item.trackId}`,
            title: item.trackName,
            artist: item.artistName,
            album: isCompAlbum ? undefined : item.collectionName,
            durationSeconds: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
            artworkUrl: artwork,
            highResArtworkUrl: artwork,
            releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : undefined,
            genre: item.primaryGenreName,
            primarySource: 'itunes',
            playbackType: 'full',
            hasOfficialVideo: true,
            availableSources: [
              {
                provider: 'itunes',
                providerTrackId: String(item.trackId),
                streamUrl,
                quality: 'Original Master',
                format: 'mp3',
                isFullTrack: true,
                isDownloadable: true,
                downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(item.artistName)}`,
              },
            ],
          };
        });
      stripRemainingCompilationBanners(tracks);
      res.json({ tracks });
      return;
    }
  } catch (err) {
    console.warn('Album tracks lookup failed:', err);
  }

  res.json({ tracks: [] });
});

// Serve PWA manifest explicitly in dev mode so Chrome never receives HTML
app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.json({
    id: '/',
    name: 'NovaMusic',
    short_name: 'NovaMusic',
    description: 'Advanced music streaming, video player, and discovery engine.',
    theme_color: '#090a10',
    background_color: '#090a10',
    display: 'standalone',
    start_url: '/',
    scope: '/',
    icons: [
      { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any' },
    ],
  });
});

// Safe HTTPS artwork image proxy fallback for non-CORS hosts during banner color sampling
app.get('/api/artwork/proxy', async (req: Request, res: Response) => {
  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl || rawUrl.length > 1500) {
    return res.status(400).json({ error: 'Invalid artwork url' });
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Malformed artwork url' });
  }
  if (parsed.protocol !== 'https:') {
    return res.status(400).json({ error: 'Only HTTPS artwork URLs are allowed' });
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc00:|fe80:)/i.test(host)
  ) {
    return res.status(403).json({ error: 'Blocked artwork host' });
  }

  try {
    const response = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'image/*' },
    });
    if (!response.ok) {
      return res.status(response.status).end();
    }
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      return res.status(415).json({ error: 'Not an image resource' });
    }
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > 3 * 1024 * 1024) {
      return res.status(413).json({ error: 'Image too large' });
    }
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.byteLength > 3 * 1024 * 1024) {
      return res.status(413).json({ error: 'Image too large' });
    }
    res.setHeader('Content-Type', contentType.split(';')[0] || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.send(buf);
  } catch {
    return res.status(502).json({ error: 'Failed to proxy artwork' });
  }
});

const artworkResolveEndpointCache = new BoundedTtlCache<string, { artworkUrl: string; youtubeVideoId?: string }>(400, 3600_000);

// On-demand authentic artwork resolver (returns real album cover or YouTube thumbnail URL, never SVG)
app.get('/api/artwork/resolve', async (req: Request, res: Response) => {
  const title = decodeHtmlEntities(String(req.query.title || '')).trim();
  const artist = decodeHtmlEntities(String(req.query.artist || '')).trim();
  const youtubeId = String(req.query.youtubeId || '').trim();
  if (!title) {
    return res.status(400).json({ artworkUrl: '' });
  }

  const cacheKey = `${normalizeForComparison(title)}:::${normalizeForComparison(cleanArtistForMatch(artist))}`;
  const cached = artworkResolveEndpointCache.get(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    const tempTrack: any = {
      title,
      artist: artist || 'Unknown Artist',
      artworkUrl: '',
      highResArtworkUrl: '',
      youtubeVideoId: isValidYouTubeVideoId(youtubeId) ? youtubeId : undefined,
    };
    await Promise.race([
      resolveAuthenticArtworkForTracks([tempTrack], 1, title),
      new Promise<void>((resolve) => setTimeout(resolve, 2600)),
    ]);
    const finalUrl = normalizeServerArtworkUrl(tempTrack.highResArtworkUrl || tempTrack.artworkUrl || '');
    const payload = {
      artworkUrl:
        finalUrl ||
        (tempTrack.youtubeVideoId && isValidYouTubeVideoId(tempTrack.youtubeVideoId)
          ? `https://i.ytimg.com/vi/${tempTrack.youtubeVideoId}/hqdefault.jpg`
          : ''),
      youtubeVideoId: tempTrack.youtubeVideoId,
    };
    if (payload.artworkUrl) {
      artworkResolveEndpointCache.set(cacheKey, payload);
    }
    return res.json(payload);
  } catch {
    return res.json({ artworkUrl: '' });
  }
});

// Health endpoint for deployment checks
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    isProd,
    isVercel: isVercelRuntime,
    geminiConfigured: Boolean(geminiApiKey),
    ffmpegReady: HAS_FFMPEG,
    distExists: fs.existsSync(path.join(PROJECT_ROOT, 'dist', 'index.html')),
  });
});

// Always register API JSON 404 & error handlers so both serverless (Vercel) and Node server handle errors cleanly
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled Express error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Setup Vite in Dev or Serve Static in Prod (skipped in Vercel Serverless mode)
async function startServer() {
  app.use('/videos', express.static(path.join(PROJECT_ROOT, 'public', 'videos')));
  app.use(
    express.static(path.join(PROJECT_ROOT, 'public'), {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );

  if (!isProd) {
    const vitePkg = 'vite';
    const { createServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(PROJECT_ROOT, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(?:png|svg|ico|woff2?)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/assets/')) {
        res.status(404).send('Asset not found');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NovaMusic server running on port ${PORT}`);
  });
}

if (!isVercelRuntime && process.env.SKIP_SERVER_LISTEN !== 'true') {
  void startServer();
}

export { app };
export default app;
