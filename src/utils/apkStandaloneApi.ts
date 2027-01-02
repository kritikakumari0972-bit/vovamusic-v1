import { Album, Artist, Track } from '../types/music';
import { nativeHttpBinary, nativeHttpJson, nativeHttpText } from './nativeHttp';
import { SaavnAdapter } from '../services/api/saavnAdapter';
import { TrackNormalizer } from '../services/api/trackNormalizer';
import { MatchingEngine } from '../services/api/matchingEngine';
import { RankingEngine } from '../services/api/rankingEngine';
import { SearchOrchestrator } from '../services/api/searchOrchestrator';
import {
  isCompilationArtworkUrl,
  isPlaylistOrCompilationAlbum,
  normalizeArtworkUrl,
} from './artworkHelper';
import {
  extractCleanTitleAndArtists,
  sanitizeLyricsText,
  sanitizeSyncedLrc,
  selectBestLyricsCandidate,
} from './lyricsMatcher';
import {
  extractPrimaryArtistForQuery,
  findVerifiedOfficialVideo,
  isDisallowedVideoTitle,
  isThirdPartyUnofficialChannel,
  isTrustedOfficialMusicChannel,
  isValidYouTubeVideoId,
  parseYouTubeViewCount,
  scoreOfficialVideoCandidate,
} from './officialVideoMatcher';
import {
  areTracksTasteCompatible,
  classifyTrackVibe,
  getVibeClusterDisplayName,
  inferTrackLanguage,
  isDevotionalTrack,
  parseReleaseYear,
  STRICT_ISOLATED_VIBES,
} from './vibeClassifier';
import {
  SEMANTIC_SONG_CLUE_RULES,
  CANONICAL_ORIGINAL_SEARCH_HINTS,
  REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
  isEraAuthenticArtist,
  detectEraIntent,
  matchesCanonicalOriginalArtist,
  matchesCanonicalClassicOriginal,
  measureLyricMatchQualityStrict,
  isQualifiedDetectionWinner,
  extractCoreTitleStrict,
  cleanTitleForLookupStrict,
  normalizeTextForMatch,
  phraseCoverageStrict,
  tokenFuzzySim,
  cleanNaturalLanguageMusicQueryStrict,
  isEmojiOrStylizedSpamCandidate,
  isTributeOrImpostorArtist,
  extractTrackVariantTag,
  computeCatalogPopularityScore,
  generateSpacedQueryVariants,
  canonicalClassicTitleKey,
  extractContentTokens,
  hasUnrequestedSequelOrPartNumber,
  stripFeaturedCredits,
} from '../services/ai/songDetectorGuardrails';
import { buildCoreCatalogLookupQuery } from '../services/ai/junkMusicFilter';
import {
  analyzeMusicQuery,
  mergeSearchSuggestions,
  parseSupportedMusicUrl,
  transliterateDevanagariToLatin,
  containsDevanagari,
} from '../services/ai/searchIntelligence';

const SAAVN_BASE = 'https://www.jiosaavn.com/api.php';
const SAAVN_REGION_HEADERS: Record<string, string> = {
  'Accept-Language': 'en-IN,en;q=0.9',
  'X-Forwarded-For': '49.36.0.1',
  'X-Real-IP': '49.36.0.1',
};
const DEEZER_BASE = 'https://api.deezer.com';
const ITUNES_BASE = 'https://itunes.apple.com';
const AUDIUS_BASE = 'https://discoveryprovider.audius.co/v1';

let cachedHomeFeedPayload: { cycleKey: string; nextRefreshAt: number; payload: any } | null = null;
let inflightHomeFeedPromise: Promise<any> | null = null;
const portraitCache = new Map<string, { imageUrl: string; fanCount?: number }>();

function getStandalone12HourCycle(tzOffsetMinutes = 0): { cycleKey: string; dailyDate: string; nextRefreshAt: number } {
  const safeOffset = Number.isFinite(tzOffsetMinutes) ? Math.max(-840, Math.min(840, Math.round(tzOffsetMinutes))) : 0;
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
  return {
    cycleKey,
    dailyDate,
    nextRefreshAt: nextSlotLocalShifted + safeOffset * 60_000,
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-novamusic-mode': 'apk-standalone',
    },
  });
}

function cleanQueryText(raw: string): string {
  return String(raw || '')
    .replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function filterCleanSaavnItems(items: any[], queryContext = ''): Track[] {
  const qLower = queryContext.toLowerCase();
  if (!Array.isArray(items)) return [];
  const junkWords = [
    'nightcore',
    'daycore',
    'techno',
    'hypertechno',
    'hardstyle',
    'sped up',
    'speed up',
    'karaoke',
    'instrumental',
    'tribute',
    'slowed',
    'reverb',
    'reverbed',
    'lofi',
    'lo-fi',
    '8d',
    'cover',
    'chipmunk',
    'piano special',
    'piano house',
    'chill house',
    'ambient version',
    'on vacation version',
    'low fidelity',
    'dnb flip',
    'a cappella',
    'a capella',
    'reggae version',
    'unreleased',
    'unrealesed',
    'tiktok classics',
    'classics version',
    'memes & viral',
    'filmorchester',
    'philharmonic',
    'stripped back',
    're-recorded',
    'zzang',
    'ameritz',
    'pianoflood',
    'emeraldwave',
    'glowave',
    'hardaf',
  ];
  return items
    .filter((item) => {
      if (!item || !item.id || !item.title) return false;
      const dur = parseInt(item.more_info?.duration || item.duration || '210', 10);
      if (Number.isFinite(dur) && dur > 0 && dur < 65) return false;
      const metaCombined = `${item.title || ''} ${item.subtitle || ''} ${item.more_info?.album || ''} ${item.more_info?.label || ''}`.toLowerCase();
      return !junkWords.some((j) => !qLower.includes(j) && metaCombined.includes(j));
    })
    .map((item) => SaavnAdapter.mapSaavnItem(item));
}

async function querySaavnViaAutocompleteAndAlbums(query: string, limit = 12): Promise<Track[]> {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  const autoUrl = `${SAAVN_BASE}?__call=autocomplete.get&_format=json&_marker=0&cc=in&includeMetaTags=1&query=${encodeURIComponent(cleanQ)}`;
  const albUrl = `${SAAVN_BASE}?__call=search.getAlbumResults&api_version=4&_format=json&_marker=0&ctx=web6dot0&cc=in&q=${encodeURIComponent(cleanQ)}&n=5`;

  const [autoData, albData] = await Promise.all([
    nativeHttpJson<any>(autoUrl, { timeoutMs: 4500, headers: SAAVN_REGION_HEADERS }).catch(() => null),
    nativeHttpJson<any>(albUrl, { timeoutMs: 4500, headers: SAAVN_REGION_HEADERS }).catch(() => null),
  ]);

  const pidSet = new Set<string>();
  const albumIdSet = new Set<string>();
  for (const s of Array.isArray(autoData?.songs?.data) ? autoData.songs.data : []) {
    if (s?.id) pidSet.add(String(s.id));
  }
  for (const a of Array.isArray(autoData?.albums?.data) ? autoData.albums.data.slice(0, 5) : []) {
    if (a?.id) albumIdSet.add(String(a.id));
    for (const p of String(a?.more_info?.song_pids || '').split(',').map((x) => x.trim()).filter(Boolean)) {
      pidSet.add(p);
    }
  }
  for (const a of Array.isArray(albData?.results) ? albData.results.slice(0, 4) : []) {
    if (a?.id) albumIdSet.add(String(a.id));
  }

  const pidsList = Array.from(pidSet).slice(0, 14);
  const albumIds = Array.from(albumIdSet).slice(0, pidsList.length >= 4 ? 2 : 3);
  if (pidsList.length === 0 && albumIds.length === 0) return [];

  const [songDet, ...albDets] = await Promise.all([
    pidsList.length > 0
      ? nativeHttpJson<any>(
          `${SAAVN_BASE}?__call=song.getDetails&_format=json&_marker=0&cc=in&api_version=4&ctx=web6dot0&pids=${encodeURIComponent(pidsList.join(','))}`,
          { timeoutMs: 5500, headers: SAAVN_REGION_HEADERS }
        ).catch(() => null)
      : Promise.resolve(null),
    ...albumIds.map((id) =>
      nativeHttpJson<any>(
        `${SAAVN_BASE}?__call=content.getAlbumDetails&_format=json&_marker=0&cc=in&api_version=4&ctx=web6dot0&albumid=${encodeURIComponent(id)}`,
        { timeoutMs: 5500, headers: SAAVN_REGION_HEADERS }
      ).catch(() => null)
    ),
  ]);

  const rawItems: any[] = [];
  if (Array.isArray(songDet?.songs)) {
    rawItems.push(...songDet.songs);
  } else if (songDet && typeof songDet === 'object') {
    for (const pid of pidsList) {
      if (songDet[pid]?.title) rawItems.push(songDet[pid]);
    }
  }
  for (const alb of albDets) {
    const list = Array.isArray(alb?.list) ? alb.list : Array.isArray(alb?.songs) ? alb.songs : [];
    rawItems.push(...list);
  }

  return filterCleanSaavnItems(rawItems, cleanQ).slice(0, limit);
}

async function querySaavnSongs(query: string, limit = 20, page = 1): Promise<Track[]> {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  const url = `${SAAVN_BASE}?__call=search.getResults&q=${encodeURIComponent(
    cleanQ
  )}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=${page}`;
  const data = await nativeHttpJson<any>(url, { timeoutMs: 9000, headers: SAAVN_REGION_HEADERS });
  const results = Array.isArray(data?.results) ? data.results : [];
  const primary = filterCleanSaavnItems(results, cleanQ);

  // If page 1 search.getResults returned few non-compilation tracks, hydrate via autocomplete + album details
  const studioCount = primary.filter(
    (t) => Boolean(t.artworkUrl) && !isPlaylistOrCompilationAlbum(t.album, t.artist, t.title, cleanQ)
  ).length;
  if (page === 1 && studioCount < 3) {
    const extra = await querySaavnViaAutocompleteAndAlbums(cleanQ, limit);
    if (extra.length > 0) {
      const seen = new Set(primary.map((t) => t.id));
      for (const item of extra) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          primary.push(item);
        }
      }
    }
  }

  return primary.slice(0, limit);
}

function mapDeezerTrack(item: any): Track {
  const title = TrackNormalizer.cleanText(item?.title || 'Untitled');
  const artist = TrackNormalizer.cleanText(item?.artist?.name || 'Unknown Artist');
  const albumTitle = item?.album?.title ? TrackNormalizer.cleanText(item.album.title) : undefined;
  const rawArt = normalizeArtworkUrl(
    item?.album?.cover_xl || item?.album?.cover_big || item?.album?.cover_medium || ''
  );
  const artwork =
    isPlaylistOrCompilationAlbum(albumTitle, artist, title) || isCompilationArtworkUrl(rawArt)
      ? ''
      : rawArt;
  const duration = Number(item?.duration || 210);
  const streamUrl = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(
    artist
  )}`;

  const sources: Track['availableSources'] = [
    {
      provider: 'deezer',
      providerTrackId: String(item.id),
      streamUrl,
      quality: 'Original Master',
      format: 'mp3',
      isFullTrack: true,
      isDownloadable: true,
      downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(
        title
      )}&artist=${encodeURIComponent(artist)}`,
    },
  ];
  if (item?.preview) {
    sources.push({
      provider: 'deezer',
      providerTrackId: `preview-${item.id}`,
      streamUrl: item.preview,
      quality: '30s Preview',
      format: 'mp3',
      isFullTrack: false,
      isDownloadable: false,
    });
  }

  return TrackNormalizer.createTrack({
    id: `deezer-${item.id}`,
    title,
    artist,
    artistId: item?.artist?.id ? `deezer-artist-${item.artist.id}` : undefined,
    album: albumTitle,
    albumId: item?.album?.id ? `deezer-${item.album.id}` : undefined,
    durationSeconds: Number.isFinite(duration) && duration > 0 ? duration : 210,
    artworkUrl: artwork,
    highResArtworkUrl: artwork,
    genre: 'Pop',
    rank: typeof item?.rank === 'number' ? item.rank : undefined,
    primarySource: 'deezer',
    availableSources: sources,
    playbackType: 'full',
    hasOfficialVideo: true,
  });
}

async function queryDeezerSongs(query: string, limit = 15): Promise<Track[]> {
  if (!query.trim()) return [];
  const url = `${DEEZER_BASE}/search?q=${encodeURIComponent(query.trim())}&limit=${limit}`;
  const data = await nativeHttpJson<any>(url, { timeoutMs: 9000 });
  if (!Array.isArray(data?.data)) return [];
  return data.data.filter((x: any) => x && x.id && x.title).map(mapDeezerTrack);
}

async function queryITunesSongs(query: string, limit = 15): Promise<Track[]> {
  if (!query.trim()) return [];
  const url = `${ITUNES_BASE}/search?term=${encodeURIComponent(query.trim())}&entity=song&limit=${limit}`;
  const data = await nativeHttpJson<any>(url, { timeoutMs: 9000 });
  if (!Array.isArray(data?.results)) return [];
  return data.results
    .filter((item: any) => item && item.trackId && item.trackName)
    .map((item: any) => {
      const title = String(item.trackName || 'Untitled');
      const artist = String(item.artistName || 'Unknown Artist');
      const rawArt = normalizeArtworkUrl(item.artworkUrl100 || '');
      const artwork =
        isPlaylistOrCompilationAlbum(item.collectionName, artist, title, query) ||
        isCompilationArtworkUrl(item.artworkUrl100)
          ? ''
          : rawArt;
      const duration = item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210;
      const sources: Track['availableSources'] = [
        {
          provider: 'itunes',
          providerTrackId: String(item.trackId),
          streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(
            artist
          )}`,
          quality: 'Original Master',
          format: 'mp3',
          isFullTrack: true,
          isDownloadable: true,
          downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(
            title
          )}&artist=${encodeURIComponent(artist)}`,
        },
      ];
      if (item.previewUrl) {
        sources.push({
          provider: 'itunes',
          providerTrackId: `preview-${item.trackId}`,
          streamUrl: item.previewUrl,
          quality: '30s Preview',
          format: 'm4a',
          isFullTrack: false,
          isDownloadable: false,
        });
      }
      return TrackNormalizer.createTrack({
        id: `itunes-${item.trackId}`,
        title,
        artist,
        album: item.collectionName,
        albumId: item.collectionId ? `itunes-${item.collectionId}` : undefined,
        durationSeconds: duration,
        artworkUrl: artwork,
        highResArtworkUrl: artwork,
        releaseDate: item.releaseDate ? String(item.releaseDate).slice(0, 10) : undefined,
        genre: item.primaryGenreName,
        primarySource: 'itunes',
        availableSources: sources,
        playbackType: 'full',
        hasOfficialVideo: true,
      });
    });
}

async function queryAudiusSongs(query: string, limit = 10): Promise<Track[]> {
  if (!query.trim()) return [];
  const url = `${AUDIUS_BASE}/tracks/search?query=${encodeURIComponent(
    query.trim()
  )}&limit=${limit}&app_name=novamusic`;
  const data = await nativeHttpJson<any>(url, { timeoutMs: 8500 });
  if (!Array.isArray(data?.data)) return [];
  return data.data
    .filter((item: any) => item && item.id && item.title)
    .map((item: any) => {
      const streamUrl = `${AUDIUS_BASE}/tracks/${item.id}/stream?app_name=novamusic`;
      const title = String(item.title || 'Untitled');
      const artist = String(item.user?.name || item.user?.handle || 'Audius Artist');
      const rawArt = normalizeArtworkUrl(
        item.artwork?.['1000x1000'] || item.artwork?.['480x480'] || item.artwork?.['150x150'] || ''
      );
      const artwork =
        isPlaylistOrCompilationAlbum(undefined, artist, title, query) || isCompilationArtworkUrl(rawArt)
          ? ''
          : rawArt;
      return TrackNormalizer.createTrack({
        id: `audius-${item.id}`,
        title,
        artist,
        durationSeconds: typeof item.duration === 'number' ? Math.round(item.duration) : 180,
        artworkUrl: artwork,
        highResArtworkUrl: artwork,
        genre: item.genre || 'Electronic',
        primarySource: 'audius',
        availableSources: [
          {
            provider: 'audius',
            providerTrackId: String(item.id),
            streamUrl,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
            downloadUrl: streamUrl,
          },
        ],
        playbackType: 'full',
        playCount: typeof item.play_count === 'number' ? item.play_count : undefined,
      });
    });
}

export function extractDirectCdnFromStreamPath(rawStreamUrl?: string): string {
  if (!rawStreamUrl || typeof rawStreamUrl !== 'string') return '';
  const trimmed = rawStreamUrl.trim();
  if (/^https?:\/\//i.test(trimmed) && !trimmed.includes('/api/stream/audio')) {
    return trimmed;
  }
  const qIdx = trimmed.indexOf('?');
  if (qIdx !== -1 && trimmed.includes('/api/stream/audio')) {
    try {
      const params = new URLSearchParams(trimmed.slice(qIdx + 1));
      const inner = params.get('streamUrl') || '';
      if (
        inner &&
        /^https?:\/\//i.test(inner) &&
        !/^https?:\/\/(?:localhost|127\.0\.0\.1)/i.test(inner) &&
        !inner.includes('/api/')
      ) {
        return inner;
      }
    } catch {}
  }
  return '';
}

const STANDALONE_ARTIST_STOP_WORDS = new Set([
  'the', 'and', 'with', 'feat', 'for', 'new', 'old', 'big', 'lil',
  'mr', 'ms', 'mrs', 'dr', 'dj', 'mc', 'sir', 'king', 'queen',
  'official', 'music', 'records', 'artist', 'unknown', 'ft',
]);

function significantArtistWords(normArtist: string): string[] {
  const raw = normArtist.split(/\s+/).filter((w) => w.length >= 2);
  const filtered = raw.filter((w) => !STANDALONE_ARTIST_STOP_WORDS.has(w));
  return filtered.length > 0 ? filtered : raw;
}

function isStandaloneMatchedTrack(cand: Track, reqTitle: string, reqArtist: string, expectedDurationSec = 0): boolean {
  const isOriginal = !/\b(cover|remix|slowed|reverb|lofi|lo-fi|nightcore|sped up|karaoke|instrumental|chipmunk|hardstyle|live|acoustic|stripped|version)\b/i.test(reqTitle);
  const metaLower = `${cand.title} ${cand.artist} ${cand.album || ''}`.toLowerCase();
  if (
    MatchingEngine.isFakeCompilationOrBootleg(cand.title, cand.artist, cand.album, reqTitle) ||
    (isOriginal && MatchingEngine.isJunkTrack(cand.title, cand.artist, reqTitle, cand.album))
  ) {
    return false;
  }
  if (
    isOriginal &&
    (/\b(cover|remix|remake|karaoke|instrumental|tribute|slowed|reverb|reverbed|nightcore|sped up|lofi|lo-fi|low fidelity|dnb flip|mashup|chipmunks?|hardstyle|hypertechno|piano special|piano house|chill house|ambient version|on vacation version|a\s*capp?ella|acapp?ella|reggae|reggaeton|bossa|salsa|unreale?a?sed|leaked?|demo|version\s+by|1 hour|loop|tiktok\s+classics?|classics\s+version|memes\s*&\s*viral|filmorchester|philharmonic|orchestral|symphony|stripped\s+back|re-?recorded|live(?:\s+(?:at|in|from|version|session|acoustic))?)\b/i.test(
      metaLower
    ) ||
      (/\(\s*[^)]*\bversion\b[^)]*\)/i.test(cand.title) && !/\(\s*(?:album|original|single|radio)\s+version\s*\)/i.test(cand.title)))
  ) {
    return false;
  }
  if (expectedDurationSec >= 60 && cand.durationSeconds && cand.durationSeconds > 0) {
    const diff = Math.abs(cand.durationSeconds - expectedDurationSec);
    const ratio = cand.durationSeconds / expectedDurationSec;
    if (diff > 32 && (ratio < 0.8 || ratio > 1.24)) return false;
  }
  const reqNormT = MatchingEngine.extractCoreTitle(reqTitle);
  const candNormT = MatchingEngine.extractCoreTitle(cand.title);
  if (!reqNormT || !candNormT) return false;
  const reqWords = reqNormT.split(/\s+/).filter((w) => w.length >= 2);
  const candWords = candNormT.split(/\s+/).filter((w) => w.length >= 2);
  if (reqWords.length === 1) {
    if (candNormT !== reqNormT) return false;
  } else {
    const hasAll = reqWords.every((w) => new RegExp(`(?:^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`).test(candNormT));
    if (!hasAll) return false;
    const extraWords = candWords.filter((w) => !reqWords.includes(w));
    if (extraWords.length > (reqWords.length <= 2 ? 0 : 1)) return false;
  }
  const reqNormA = MatchingEngine.normalize(MatchingEngine.extractPrimaryArtist(reqArtist));
  const candNormA = MatchingEngine.normalize(cand.artist);
  if (reqNormA && !/unknown|various|artist/i.test(reqNormA)) {
    const aWords = significantArtistWords(reqNormA);
    if (aWords.length > 0 && !aWords.some((w) => new RegExp(`(?:^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`).test(candNormA))) {
      return false;
    }
  }
  return true;
}

/**
 * Resolves a playable full-length HTTPS CDN audio URL directly from JioSaavn or Audius
 * inside the Android APK without needing any remote proxy server.
 */
export async function resolveDirectAudioUrlStandalone(params: {
  title?: string;
  artist?: string;
  saavnId?: string;
  directUrl?: string;
}): Promise<string> {
  const embedded = extractDirectCdnFromStreamPath(params.directUrl);
  if (embedded) return embedded;

  const title = cleanQueryText(params.title || '');
  const artist = cleanQueryText(params.artist || '');
  const saavnId = String(params.saavnId || '').replace(/^saavn-(?:home-|more-)?/, '').trim();
  if (saavnId) {
    try {
      const detailUrl = `${SAAVN_BASE}?__call=song.getDetails&pids=${encodeURIComponent(
        saavnId
      )}&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
      const detail = await nativeHttpJson<any>(detailUrl, { timeoutMs: 8500, headers: SAAVN_REGION_HEADERS });
      const songObj = Array.isArray(detail?.songs)
        ? detail.songs[0]
        : detail?.[saavnId] || detail?.songs?.[saavnId];
      if (songObj) {
        const mapped = SaavnAdapter.mapSaavnItem(songObj);
        if (!title || isStandaloneMatchedTrack(mapped, title, artist)) {
          const direct = extractDirectCdnFromStreamPath(mapped.availableSources?.[0]?.streamUrl);
          if (direct) return direct;
        }
      }
    } catch {}
  }

  const searchQuery = [title, artist].filter(Boolean).join(' ').trim();
  if (!searchQuery) return '';

  // 1. Search JioSaavn (320kbps full master AAC/MP4) with multi-artist query fallbacks and strict verification
  try {
    const querySet = new Set<string>();
    querySet.add(searchQuery);
    if (artist) {
      const splitArtists = artist
        .split(/[,;&]+|\b(?:feat|ft|featuring|with|x)\b\.?/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3 && !/^(?:various|unknown|artist|original)$/i.test(s));
      for (const part of splitArtists.slice(0, 3)) {
        if (title) querySet.add(`${title} ${part}`);
      }
    }
    if (title) querySet.add(title);

    const normTitle = MatchingEngine.extractCoreTitle(title || searchQuery);
    const normArtist = MatchingEngine.normalize(MatchingEngine.extractPrimaryArtist(artist));
    const sigArtistWords = significantArtistWords(normArtist);

    for (const q of Array.from(querySet)) {
      const candidates = await querySaavnSongs(q, 15, 1);
      if (candidates.length === 0) continue;

      const ranked = candidates
        .filter((c) => isStandaloneMatchedTrack(c, title || searchQuery, artist))
        .map((t) => {
          let s = 0;
          const ct = MatchingEngine.extractCoreTitle(t.title);
          const na = MatchingEngine.normalize(t.artist);
          if (normTitle && ct === normTitle) s += 90;
          else if (normTitle && (ct.includes(normTitle) || normTitle.includes(ct))) s += 55;
          if (sigArtistWords.length > 0 && sigArtistWords.some((w) => new RegExp(`(?:^|\\s)${w}(?:\\s|$)`).test(na))) {
            s += 60;
          } else if (!normArtist) {
            s += 40;
          }
          if ((t.playCount || 0) >= 5000) s += 20;
          else if ((t.playCount || 0) > 0 && (t.playCount || 0) < 500) s -= 80;
          if (extractDirectCdnFromStreamPath(t.availableSources?.[0]?.streamUrl)) s += 20;
          return { t, s };
        })
        .filter((x) => x.s >= 110)
        .sort((a, b) => b.s - a.s);

      for (const c of ranked) {
        const direct = extractDirectCdnFromStreamPath(c.t.availableSources?.[0]?.streamUrl);
        if (direct) return direct;
      }
    }
  } catch {}

  // 2. Fallback to Audius full open stream (strictly matched, never blind tracks[0])
  try {
    const audiusTracks = await queryAudiusSongs(searchQuery, 8);
    const matchedAudius = audiusTracks.find(
      (t) =>
        isStandaloneMatchedTrack(t, title || searchQuery, artist) &&
        (!t.durationSeconds || t.durationSeconds <= 420) &&
        t.availableSources?.[0]?.streamUrl
    );
    if (matchedAudius?.availableSources?.[0]?.streamUrl) {
      return matchedAudius.availableSources[0].streamUrl;
    }
  } catch {}

  return '';
}

const CATEGORY_QUERY_MAP: Record<string, string[]> = {
  trending: ['arijit singh', 'the weeknd', 'diljit dosanjh', 'sabrina carpenter', 'badshah'],
  party: [
    'kala chashma badshah',
    'kar gayi chull',
    'ghungroo war',
    'nashe si chadh gayi',
    'london thumakda',
    'morni banke',
    'bijlee bijlee',
    'brown munde ap dhillon',
    'tauba tauba karan aujla',
    'dua lipa levitating',
    'bruno mars uptown funk',
    'calvin harris summer',
  ],
  bollywood: ['arijit singh', 'pritam', 'vishal mishra', 'jubin nautiyal', 'sachin jigar'],
  '90s_bollywood': ['kumar sanu alka yagnik 90s hits', 'udit narayan 90s bollywood', 'kishore kumar lata mangeshkar evergreen'],
  '90s_english': ['backstreet boys westlife 90s', 'bryan adams roxette classic', 'whitney houston celine dion'],
  sufi: ['nusrat fateh ali khan sufi', 'rahat fateh ali khan', 'jagjit singh ghazals'],
  punjabi: ['diljit dosanjh', 'karan aujla', 'ap dhillon', 'shubh', 'sidhu moose wala'],
  haryanvi: ['dhanda nyoliwala', 'masoom sharma', 'sumit goswami', 'renuka panwar'],
  devotional: ['hanuman chalisa gulshan kumar', 'krishna bhajan jaya kishori', 'hansraj raghuwanshi', 'anuradha paudwal aarti'],
  regional: ['anirudh ravichander', 'a r rahman tamil', 'sid sriram telugu', 'devi sri prasad telugu'],
  global: ['the weeknd', 'taylor swift', 'billie eilish', 'dua lipa', 'sabrina carpenter'],
  pop: ['sabrina carpenter', 'dua lipa', 'ed sheeran', 'bruno mars'],
  phonk: ['dvrst', 'kordhell', 'hensonn', 'interworld', 'moondeity', 'ghostface playa', 'sxmpra', 'pharmacist'],
  romantic: ['arijit singh love', 'ed sheeran', 'darshan raval', 'charlie puth'],
  relax: ['prateek kuhad', 'anuv jain', 'lauv', 'khalid'],
  sad: ['arijit singh', 'b praak', 'lewis capaldi', 'adele'],
  motivational: ['kar har maidaan fateh', 'imagine dragons', 'eminem', 'zinda bhaag milkha'],
  rock: ['imagine dragons', 'linkin park', 'coldplay', 'onerepublic'],
  electronic: ['alan walker', 'marshmello', 'martin garrix', 'david guetta'],
};

async function fetchCategoryTracks(categoryKey: string, limit = 16, page = 1): Promise<Track[]> {
  const pool = CATEGORY_QUERY_MAP[categoryKey] || [categoryKey || 'top hits'];
  const selectedQueries: string[] = [];
  const queryTake = Math.min(5, pool.length);
  for (let i = 0; i < queryTake; i++) {
    selectedQueries.push(pool[(page - 1 + i) % pool.length]);
  }
  const useDeezer =
    categoryKey === 'global' ||
    categoryKey === 'pop' ||
    categoryKey === 'rock' ||
    categoryKey === 'electronic' ||
    categoryKey === 'phonk' ||
    categoryKey === 'party';

  const batches = await Promise.allSettled(
    selectedQueries.flatMap((q) => [
      querySaavnSongs(q, Math.max(10, Math.ceil(limit / 2)), 1),
      useDeezer ? queryDeezerSongs(q, 10) : Promise.resolve([]),
    ])
  );

  const combined: Track[] = [];
  for (const b of batches) {
    if (b.status === 'fulfilled' && Array.isArray(b.value)) {
      combined.push(...b.value);
    }
  }

  const deduped = MatchingEngine.deduplicateAndMerge(combined, categoryKey);
  const selected: Track[] = [];
  const artworkCounts = new Map<string, number>();
  const seenTitles = new Set<string>();
  const artistCounts = new Map<string, number>();

  for (const t of deduped) {
    if (selected.length >= limit) break;
    if (
      MatchingEngine.isJunkTrack(t.title, t.artist, categoryKey, t.album) ||
      MatchingEngine.isFakeCompilationOrBootleg(t.title, t.artist, t.album, categoryKey) ||
      isPlaylistOrCompilationAlbum(t.album, t.artist, t.title, categoryKey)
    ) {
      continue;
    }
    const rawArt = String(t.highResArtworkUrl || t.artworkUrl || '').trim();
    if (!rawArt) continue;
    const dzMatch = rawArt.match(/\/images\/cover\/([a-z0-9]+)\//i);
    const artKey = dzMatch?.[1]
      ? `dzcover:${dzMatch[1].toLowerCase()}`
      : rawArt.split('?')[0].replace(/-\d+x\d+\./, '.').replace(/\/\d+x\d+bb/, '/artwork').toLowerCase();
    const titleKey = MatchingEngine.extractCoreTitle(t.title)
      .replace(/\b(?:piano|special|arabic|punjabi|bengali|bhojpuri|tamil|telugu|ambient|chipmunks?|hardstyle|hypertechno|version)\b/gi, '')
      .trim();
    const artistKey = MatchingEngine.extractPrimaryArtist(t.artist);
    if (titleKey && seenTitles.has(titleKey)) continue;
    if ((artworkCounts.get(artKey) || 0) >= 2) continue;
    if (artistKey && (artistCounts.get(artistKey) || 0) >= 2) continue;
    if (titleKey) seenTitles.add(titleKey);
    artworkCounts.set(artKey, (artworkCounts.get(artKey) || 0) + 1);
    if (artistKey) artistCounts.set(artistKey, (artistCounts.get(artistKey) || 0) + 1);
    selected.push(t);
  }
  return selected;
}

async function resolveArtistPortrait(name: string): Promise<{ imageUrl: string; fanCount?: number }> {
  const clean = name.trim();
  const key = clean.toLowerCase();
  if (!clean) return { imageUrl: '' };
  if (portraitCache.has(key)) return portraitCache.get(key)!;

  try {
    const dz = await nativeHttpJson<any>(
      `${DEEZER_BASE}/search/artist?q=${encodeURIComponent(clean)}&limit=5`,
      { timeoutMs: 7000 }
    );
    const items = Array.isArray(dz?.data) ? dz.data : [];
    const exact =
      items.find((a: any) => String(a?.name || '').toLowerCase() === key) || items[0];
    const img = normalizeArtworkUrl(exact?.picture_xl || exact?.picture_big || exact?.picture_medium);
    if (img) {
      const val = {
        imageUrl: img,
        fanCount: typeof exact?.nb_fan === 'number' ? exact.nb_fan : undefined,
      };
      portraitCache.set(key, val);
      return val;
    }
  } catch {}

  try {
    const sv = await nativeHttpJson<any>(
      `${SAAVN_BASE}?__call=search.getArtistResults&q=${encodeURIComponent(
        clean
      )}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=4`,
      { timeoutMs: 7000 }
    );
    const items = Array.isArray(sv?.results) ? sv.results : [];
    const exact =
      items.find((a: any) => String(a?.name || '').toLowerCase() === key) || items[0];
    const img = normalizeArtworkUrl(exact?.image);
    if (img) {
      const val = { imageUrl: img };
      portraitCache.set(key, val);
      return val;
    }
  } catch {}

  const empty = { imageUrl: '' };
  portraitCache.set(key, empty);
  return empty;
}

async function buildStandaloneHomeFeed(params?: URLSearchParams): Promise<any> {
  const tzOffsetMin = parseInt(params?.get('tzOffset') || String(new Date().getTimezoneOffset()), 10) || 0;
  const forceRefresh = params?.get('refresh') === '1' || params?.get('refresh') === 'true';
  const { cycleKey, dailyDate, nextRefreshAt } = getStandalone12HourCycle(tzOffsetMin);

  let basePayload: any =
    !forceRefresh &&
    cachedHomeFeedPayload &&
    cachedHomeFeedPayload.cycleKey === cycleKey &&
    Date.now() < cachedHomeFeedPayload.nextRefreshAt
      ? cachedHomeFeedPayload.payload
      : null;

  if (!basePayload) {
    if (inflightHomeFeedPromise) {
      basePayload = await inflightHomeFeedPromise;
    } else {
      const slotOffset = cycleKey.endsWith(':12') ? 2 : 1;
      inflightHomeFeedPromise = (async () => {
        try {
          const [
            trendingRes,
            chartDzRes,
            artistDzRes,
            bollywood,
            punjabi,
            haryanvi,
            devotional,
            regional,
            party,
            global,
            pop,
            phonk,
            romantic,
            relax,
            sad,
            motivational,
            rock,
            electronic,
          ] = await Promise.all([
            fetchCategoryTracks('trending', 16, slotOffset),
            nativeHttpJson<any>(`${DEEZER_BASE}/chart/0/tracks?limit=18`, { timeoutMs: 8500 }).catch(
              () => null
            ),
            nativeHttpJson<any>(`${DEEZER_BASE}/chart/0/artists?limit=14`, { timeoutMs: 8500 }).catch(
              () => null
            ),
            fetchCategoryTracks('bollywood', 16, slotOffset),
            fetchCategoryTracks('punjabi', 16, slotOffset),
            fetchCategoryTracks('haryanvi', 14, slotOffset),
            fetchCategoryTracks('devotional', 14, slotOffset),
            fetchCategoryTracks('regional', 14, slotOffset),
            fetchCategoryTracks('party', 16, slotOffset),
            fetchCategoryTracks('global', 16, slotOffset),
            fetchCategoryTracks('pop', 14, slotOffset),
            fetchCategoryTracks('phonk', 14, slotOffset),
            fetchCategoryTracks('romantic', 14, slotOffset),
            fetchCategoryTracks('relax', 14, slotOffset),
            fetchCategoryTracks('sad', 14, slotOffset),
            fetchCategoryTracks('motivational', 14, slotOffset),
            fetchCategoryTracks('rock', 14, slotOffset),
            fetchCategoryTracks('electronic', 14, slotOffset),
          ]);

          const chartTracksFromDz: Track[] = Array.isArray(chartDzRes?.data)
            ? chartDzRes.data.filter((x: any) => x && x.id && x.title).map(mapDeezerTrack)
            : [];

          const trending = trendingRes.length > 0 ? trendingRes : [...bollywood, ...global].slice(0, 16);
          const topCharts =
            chartTracksFromDz.length > 0
              ? MatchingEngine.deduplicateAndMerge([...trending.slice(0, 8), ...chartTracksFromDz]).slice(
                  0,
                  18
                )
              : trending;

          const featuredArtists: Array<{
            id: string;
            name: string;
            imageUrl: string;
            genre?: string;
            region?: 'national' | 'international' | 'moods';
            fanCount?: number;
            popularTrack?: string;
            verified?: boolean;
          }> = [];

          const seedArtistNames: Array<{ name: string; genre: string; region: 'national' | 'international' }> = [
            { name: 'Arijit Singh', genre: 'Bollywood', region: 'national' },
            { name: 'Shreya Ghoshal', genre: 'Bollywood', region: 'national' },
            { name: 'Diljit Dosanjh', genre: 'Punjabi', region: 'national' },
            { name: 'Karan Aujla', genre: 'Punjabi', region: 'national' },
            { name: 'AP Dhillon', genre: 'Punjabi', region: 'national' },
            { name: 'Anirudh Ravichander', genre: 'South Indian', region: 'national' },
            { name: 'The Weeknd', genre: 'Global Pop', region: 'international' },
            { name: 'Sabrina Carpenter', genre: 'Pop', region: 'international' },
          ];

          const resolvedSeedPortraits = await Promise.all(
            seedArtistNames.map(async (item, idx) => {
              const info = await resolveArtistPortrait(item.name);
              return {
                id: `featured-${idx}-${item.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
                name: item.name,
                imageUrl: info.imageUrl,
                genre: item.genre,
                region: item.region,
                fanCount: info.fanCount,
                verified: true,
              };
            })
          );

          featuredArtists.push(...resolvedSeedPortraits);

          if (Array.isArray(artistDzRes?.data)) {
            for (const art of artistDzRes.data) {
              if (!art?.name) continue;
              const img = normalizeArtworkUrl(art.picture_xl || art.picture_big || art.picture_medium);
              if (featuredArtists.some((f) => f.name.toLowerCase() === String(art.name).toLowerCase())) {
                continue;
              }
              featuredArtists.push({
                id: `dz-art-${art.id}`,
                name: String(art.name),
                imageUrl: img,
                genre: 'Global Charts',
                region: 'international',
                fanCount: typeof art.nb_fan === 'number' ? art.nb_fan : undefined,
                verified: true,
              });
            }
          }

          const recommendedBase = MatchingEngine.deduplicateAndMerge([
            ...bollywood.slice(0, 4),
            ...party.slice(0, 4),
            ...punjabi.slice(0, 4),
            ...pop.slice(0, 4),
          ]).slice(0, 16);

          const payload = {
            dailyDate,
            cycleKey,
            nextRefreshAt,
            trending,
            recommended: recommendedBase,
            party,
            topCharts,
            featuredArtists,
            national: {
              bollywood,
              punjabi,
              haryanvi,
              devotional,
              regional,
            },
            international: {
              global,
              pop,
              party,
              phonk,
              romantic,
              relax,
              sad,
              motivational,
              rock,
              electronic,
            },
          };

          cachedHomeFeedPayload = {
            cycleKey,
            nextRefreshAt,
            payload,
          };
          return payload;
        } finally {
          inflightHomeFeedPromise = null;
        }
      })();
      basePayload = await inflightHomeFeedPromise;
    }
  }

  const userArtists = (params?.get('artists') || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 5);
  const userGenres = (params?.get('genres') || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const userLanguages = (params?.get('languages') || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const userVibe = (params?.get('vibe') || '').trim().toLowerCase();
  const excludeTitleKeys = new Set(
    (params?.get('exclude') || '')
      .split(',')
      .map((s) => extractCoreTitleStrict(cleanTitleForLookupStrict(s)))
      .filter(Boolean)
  );
  const avoidArtistKeys = new Set(
    (params?.get('avoidArtists') || '')
      .split(',')
      .map((s) => getStandalonePrimaryArtistKey(s))
      .filter((k) => k.length >= 2)
  );

  if (userArtists.length === 0 && userGenres.length === 0 && userLanguages.length === 0 && !userVibe) {
    return { ...basePayload, personalized: false, tasteLabel: 'Picked For You' };
  }

  const artistResults = await Promise.allSettled(
    userArtists
      .filter((a) => !avoidArtistKeys.has(getStandalonePrimaryArtistKey(a)))
      .slice(0, 3)
      .map((a) => querySaavnSongs(a, 7, 1))
  );
  const customTracks: Track[] = [];
  for (const r of artistResults) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      customTracks.push(...r.value);
    }
  }

  const genrePools: Record<string, Track[]> = {
    devotional: basePayload.national?.devotional || [],
    bollywood: basePayload.national?.bollywood || [],
    punjabi: basePayload.national?.punjabi || [],
    haryanvi: basePayload.national?.haryanvi || [],
    party: basePayload.party || [],
    phonk: basePayload.international?.phonk || [],
    romantic: basePayload.international?.romantic || [],
    chill: basePayload.international?.relax || [],
    sad: basePayload.international?.sad || [],
    motivational: basePayload.international?.motivational || [],
    rock: basePayload.international?.rock || [],
    electronic: basePayload.international?.electronic || [],
    pop: basePayload.international?.pop || [],
    global: basePayload.international?.global || [],
  };

  const matchedGenreTracks: Track[] = [];
  for (const g of [...userGenres, userVibe].filter(Boolean)) {
    for (const [k, list] of Object.entries(genrePools)) {
      if (g.includes(k) || k.includes(g)) {
        matchedGenreTracks.push(...list.slice(0, 10));
      }
    }
  }

  const wantsDevotional = userVibe.includes('devotional') || userGenres.some((g) => g.includes('devotional'));
  const wantsEnglishOnly =
    userLanguages.length > 0 &&
    userLanguages.every((l) => l === 'english') &&
    !userGenres.some((g) => /bollywood|hindi|punjabi|haryanvi|sufi|devotional/.test(g));
  const wantsHindiOnly =
    userLanguages.length > 0 &&
    userLanguages.every((l) => l === 'hindi' || l === 'punjabi') &&
    !userGenres.some((g) => /english|k-?pop|anime|phonk/.test(g));

  const isCompatiblePersonalTrack = (t: Track): boolean => {
    if (!t || !t.title || !t.artist) return false;
    const tk = extractCoreTitleStrict(cleanTitleForLookupStrict(t.title));
    if (tk && excludeTitleKeys.has(tk)) return false;
    const ak = getStandalonePrimaryArtistKey(t.artist);
    if (ak && avoidArtistKeys.has(ak)) return false;

    const dev = isDevotionalTrack(t.title, t.artist, t.album || '', t.genre || '');
    if (wantsDevotional && !dev) return false;
    if (!wantsDevotional && dev) return false;

    const tLang = inferTrackLanguage(t) || String(t.language || '').toLowerCase();
    if (wantsEnglishOnly && (tLang === 'hindi' || tLang === 'punjabi')) return false;
    if (wantsHindiOnly && tLang === 'english') return false;
    return true;
  };

  const compatiblePersonal = MatchingEngine.deduplicateAndMerge([
    ...customTracks,
    ...matchedGenreTracks,
  ]).filter(isCompatiblePersonalTrack);

  const personalWithBackfill =
    compatiblePersonal.length >= 10
      ? compatiblePersonal
      : MatchingEngine.deduplicateAndMerge([
          ...compatiblePersonal,
          ...(basePayload.recommended || []).filter(isCompatiblePersonalTrack),
        ]);

  const personalizedRec = interleaveByPrimaryArtist(personalWithBackfill).slice(0, 16);

  const tasteLabel = userArtists[0]
    ? `Picked For You · ${userArtists[0]}`
    : userGenres[0]
    ? `Picked For You · ${userGenres[0].replace(/\b\w/g, (c) => c.toUpperCase())}`
    : 'Picked For You';

  return {
    ...basePayload,
    personalized: true,
    tasteLabel,
    recommended: personalizedRec,
  };
}

async function handleComprehensiveSearch(q: string): Promise<any> {
  const trimmed = q.trim();
  const intent = SearchOrchestrator.parseIntent(trimmed);
  if (!trimmed) {
    return {
      artists: [],
      albums: [],
      tracks: [],
      primaryArtist: null,
      isArtistQuery: false,
      isCategorySearch: false,
    };
  }

  const extraCatQueries: string[] = [];
  if (intent.isCategorySearch) {
    if (/90s\s*english/i.test(intent.genre || '') || /\b(90s|80s|70s|old|retro)\b.*\benglish\b/i.test(trimmed)) {
      extraCatQueries.push(...(CATEGORY_QUERY_MAP['90s_english'] || []));
    } else if (/90s/i.test(intent.genre || '') || /\b(90s|80s|70s|retro|purane|old)\b/i.test(trimmed)) {
      extraCatQueries.push(...(CATEGORY_QUERY_MAP['90s_bollywood'] || []));
    } else if (/sufi/i.test(intent.genre || '') || /sufi|ghazal|qawwali/i.test(trimmed)) {
      extraCatQueries.push(...(CATEGORY_QUERY_MAP['sufi'] || []));
    }
  }

  const coreLookupQ = intent.isCategorySearch ? '' : buildCoreCatalogLookupQuery(trimmed);
  const useCoreLookup =
    Boolean(coreLookupQ) &&
    coreLookupQ.length >= 2 &&
    coreLookupQ.toLowerCase() !== trimmed.toLowerCase();

  const [
    saavnTracksRes,
    saavnAlbumsRes,
    saavnArtistsRes,
    deezerTracksRes,
    itunesTracksRes,
    coreSaavnRes,
    coreDeezerRes,
    ...extraBatches
  ] = await Promise.allSettled([
    querySaavnSongs(trimmed, 25, 1),
    nativeHttpJson<any>(
      `${SAAVN_BASE}?__call=search.getAlbumResults&q=${encodeURIComponent(
        useCoreLookup ? coreLookupQ : trimmed
      )}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=10`,
      { timeoutMs: 8500 }
    ),
    nativeHttpJson<any>(
      `${SAAVN_BASE}?__call=search.getArtistResults&q=${encodeURIComponent(
        trimmed
      )}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=8`,
      { timeoutMs: 8500 }
    ),
    queryDeezerSongs(trimmed, 18),
    queryITunesSongs(trimmed, 18),
    useCoreLookup ? querySaavnSongs(coreLookupQ, 18, 1) : Promise.resolve([] as Track[]),
    useCoreLookup ? queryDeezerSongs(coreLookupQ, 14) : Promise.resolve([] as Track[]),
    ...extraCatQueries.slice(0, 2).flatMap((cq) => [
      querySaavnSongs(cq, 12, 1),
      queryDeezerSongs(cq, 10),
    ]),
  ]);

  const rawTracks: Track[] = [];
  if (saavnTracksRes.status === 'fulfilled') rawTracks.push(...saavnTracksRes.value);
  if (coreSaavnRes.status === 'fulfilled') rawTracks.push(...coreSaavnRes.value);
  if (deezerTracksRes.status === 'fulfilled') rawTracks.push(...deezerTracksRes.value);
  if (coreDeezerRes.status === 'fulfilled') rawTracks.push(...coreDeezerRes.value);
  if (itunesTracksRes.status === 'fulfilled') rawTracks.push(...itunesTracksRes.value);
  for (const eb of extraBatches) {
    if (eb.status === 'fulfilled' && Array.isArray(eb.value)) {
      rawTracks.push(...eb.value);
    }
  }

  const merged = MatchingEngine.deduplicateAndMerge(rawTracks, trimmed).filter((t) => {
    if (intent.isCategorySearch) return true;
    return !hasUnrequestedSequelOrPartNumber(t.title || '', trimmed);
  });
  const ranked = RankingEngine.rank(merged, intent, trimmed);
  const finalTracks = ranked.length > 0 ? ranked : merged;

  const albums: Album[] = [];
  if (saavnAlbumsRes.status === 'fulfilled' && Array.isArray(saavnAlbumsRes.value?.results)) {
    for (const a of saavnAlbumsRes.value.results) {
      if (!a?.id || !a?.title) continue;
      const title = TrackNormalizer.cleanText(a.title);
      const artist = TrackNormalizer.cleanText(a.more_info?.music || a.subtitle || 'Various');
      const art = normalizeArtworkUrl(a.image);
      if (isPlaylistOrCompilationAlbum(title, artist)) continue;
      albums.push({
        id: `saavn-${a.id}`,
        title,
        artist,
        artworkUrl: art,
        highResArtworkUrl: art,
        releaseDate: String(a.year || ''),
        totalTracks: parseInt(a.more_info?.song_count || '8', 10) || 8,
        genre: a.language ? String(a.language).toUpperCase() : undefined,
      });
    }
  }

  const seedArtists: Artist[] = [];
  if (saavnArtistsRes.status === 'fulfilled' && Array.isArray(saavnArtistsRes.value?.results)) {
    for (const art of saavnArtistsRes.value.results) {
      if (!art?.name) continue;
      const img = normalizeArtworkUrl(art.image);
      seedArtists.push({
        id: `saavn-artist-${art.id || art.name}`,
        name: TrackNormalizer.cleanText(art.name),
        imageUrl: img,
        verified: true,
      });
    }
  }

  const detected = SearchOrchestrator.detectAndMergeArtists(seedArtists, finalTracks, trimmed);
  const hydratedArtists = await Promise.all(
    detected.artists.slice(0, 8).map(async (art) => {
      if (normalizeArtworkUrl(art.imageUrl)) return art;
      const info = await resolveArtistPortrait(art.name);
      return {
        ...art,
        imageUrl: info.imageUrl || art.imageUrl,
        fanCount: art.fanCount || info.fanCount,
      };
    })
  );

  const primaryArtist = detected.primaryArtist
    ? hydratedArtists.find((a) => a.name.toLowerCase() === detected.primaryArtist?.name.toLowerCase()) ||
      detected.primaryArtist
    : null;

  return {
    artists: hydratedArtists,
    albums: albums.slice(0, 10),
    tracks: finalTracks,
    primaryArtist,
    isArtistQuery: Boolean(intent.isCategorySearch ? false : detected.isArtistQuery),
    isCategorySearch: Boolean(intent.isCategorySearch),
  };
}

async function handleArtistDiscography(artistName: string): Promise<any> {
  const cleanName = decodeURIComponent(artistName || '').trim();
  if (!cleanName) return { artist: { name: '', imageUrl: '' }, albums: [], tracks: [] };

  const [portrait, saavnTracks, dzSearch, itunesTracks] = await Promise.all([
    resolveArtistPortrait(cleanName),
    querySaavnSongs(cleanName, 25, 1),
    nativeHttpJson<any>(
      `${DEEZER_BASE}/search/artist?q=${encodeURIComponent(cleanName)}&limit=3`,
      { timeoutMs: 8000 }
    ).catch(() => null),
    queryITunesSongs(cleanName, 20),
  ]);

  let dzTracks: Track[] = [];
  let dzAlbums: Album[] = [];
  const dzArtistId = dzSearch?.data?.[0]?.id;
  if (dzArtistId) {
    const [topRes, albRes] = await Promise.all([
      nativeHttpJson<any>(`${DEEZER_BASE}/artist/${dzArtistId}/top?limit=20`, { timeoutMs: 8000 }).catch(
        () => null
      ),
      nativeHttpJson<any>(`${DEEZER_BASE}/artist/${dzArtistId}/albums?limit=16`, {
        timeoutMs: 8000,
      }).catch(() => null),
    ]);
    if (Array.isArray(topRes?.data)) {
      dzTracks = topRes.data.filter((x: any) => x && x.id && x.title).map(mapDeezerTrack);
    }
    if (Array.isArray(albRes?.data)) {
      dzAlbums = albRes.data
        .filter((a: any) => a && a.id && a.title && !isPlaylistOrCompilationAlbum(a.title, cleanName))
        .map((a: any) => ({
          id: `deezer-${a.id}`,
          title: TrackNormalizer.cleanText(a.title),
          artist: cleanName,
          artworkUrl: normalizeArtworkUrl(a.cover_xl || a.cover_big || a.cover_medium),
          highResArtworkUrl: normalizeArtworkUrl(a.cover_xl || a.cover_big),
          releaseDate: String(a.release_date || ''),
          totalTracks: Number(a.nb_tracks || 10),
        }));
    }
  }

  const intent = SearchOrchestrator.parseIntent(cleanName);
  const merged = MatchingEngine.deduplicateAndMerge(
    [...saavnTracks, ...dzTracks, ...itunesTracks],
    cleanName
  );
  const ranked = RankingEngine.rank(merged, intent, cleanName);

  // Also extract albums from Saavn/iTunes tracks when Deezer had none
  if (dzAlbums.length === 0) {
    const seenAlb = new Set<string>();
    for (const tr of ranked) {
      if (!tr.album || !tr.albumId || isPlaylistOrCompilationAlbum(tr.album, cleanName)) continue;
      const k = tr.album.toLowerCase();
      if (seenAlb.has(k)) continue;
      seenAlb.add(k);
      dzAlbums.push({
        id: tr.albumId,
        title: tr.album,
        artist: cleanName,
        artworkUrl: tr.highResArtworkUrl || tr.artworkUrl,
        highResArtworkUrl: tr.highResArtworkUrl || tr.artworkUrl,
        releaseDate: tr.releaseDate || '',
        totalTracks: 8,
      });
    }
  }

  return {
    artist: {
      name: cleanName,
      imageUrl: portrait.imageUrl,
      fanCount: portrait.fanCount,
    },
    albums: dzAlbums.slice(0, 14),
    tracks: ranked.slice(0, 35),
  };
}

async function handleAlbumTracks(albumIdRaw: string): Promise<any> {
  const albumId = decodeURIComponent(albumIdRaw || '').trim();
  if (!albumId) return { tracks: [] };

  if (albumId.startsWith('deezer-')) {
    const id = albumId.replace(/^deezer-/, '');
    const data = await nativeHttpJson<any>(`${DEEZER_BASE}/album/${encodeURIComponent(id)}`, {
      timeoutMs: 9000,
    });
    const list = Array.isArray(data?.tracks?.data) ? data.tracks.data : [];
    const albumArt = normalizeArtworkUrl(data?.cover_xl || data?.cover_big || data?.cover_medium);
    const tracks = list.map((item: any) =>
      mapDeezerTrack({
        ...item,
        album: item.album || { id: data.id, title: data.title, cover_xl: albumArt },
      })
    );
    return { tracks };
  }

  if (albumId.startsWith('itunes-')) {
    const id = albumId.replace(/^itunes-/, '');
    const data = await nativeHttpJson<any>(
      `${ITUNES_BASE}/lookup?id=${encodeURIComponent(id)}&entity=song`,
      { timeoutMs: 9000 }
    );
    const list = Array.isArray(data?.results)
      ? data.results.filter((x: any) => x?.wrapperType === 'track')
      : [];
    const tracks = list.map((item: any) => {
      const title = String(item.trackName || 'Untitled');
      const artist = String(item.artistName || 'Unknown');
      const rawArt = normalizeArtworkUrl(item.artworkUrl100 || '');
      const art =
        isPlaylistOrCompilationAlbum(item.collectionName, artist, title) ||
        isCompilationArtworkUrl(item.artworkUrl100)
          ? ''
          : rawArt;
      return TrackNormalizer.createTrack({
        id: `itunes-${item.trackId}`,
        title,
        artist,
        album: item.collectionName,
        durationSeconds: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210,
        artworkUrl: art,
        highResArtworkUrl: art,
        primarySource: 'itunes',
        availableSources: [
          {
            provider: 'itunes',
            providerTrackId: String(item.trackId),
            streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(
              artist
            )}`,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
            downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(
              title
            )}&artist=${encodeURIComponent(artist)}`,
          },
        ],
        playbackType: 'full',
      });
    });
    return { tracks };
  }

  const saavnAlbumId = albumId.replace(/^saavn-/, '');
  const data = await nativeHttpJson<any>(
    `${SAAVN_BASE}?__call=content.getAlbumDetails&albumid=${encodeURIComponent(
      saavnAlbumId
    )}&_format=json&_marker=0&api_version=4&ctx=web6dot0`,
    { timeoutMs: 9000 }
  );
  const list = Array.isArray(data?.list) ? data.list : Array.isArray(data?.songs) ? data.songs : [];
  return { tracks: filterCleanSaavnItems(list, '') };
}

async function handleLyrics(params: URLSearchParams): Promise<Response> {
  const rawTitle = String(params.get('title') || '').trim();
  const rawArtist = String(params.get('artist') || '').trim();
  const durationSec = parseInt(params.get('duration') || '0', 10) || 0;

  if (!rawTitle) return jsonResponse({ error: 'Title required' }, 400);

  const { cleanTitle, baseTitleNoVariants, primaryArtist, artistSearchQueries } =
    extractCleanTitleAndArtists(rawTitle, rawArtist);
  const lookupTitle = cleanTitle || rawTitle;
  const durParam = durationSec > 0 ? `&duration=${durationSec}` : '';

  const candidates: any[] = [];
  const collect = (val: any) => {
    if (!val) return;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && !item.instrumental && (item.syncedLyrics || item.plainLyrics)) {
          candidates.push(item);
        }
      }
    } else if (!val.instrumental && (val.syncedLyrics || val.plainLyrics)) {
      candidates.push(val);
    }
  };

  try {
    const queries: Promise<any>[] = [
      primaryArtist
        ? nativeHttpJson<any>(
            `https://lrclib.net/api/get?track_name=${encodeURIComponent(lookupTitle)}&artist_name=${encodeURIComponent(primaryArtist)}${durParam}`,
            { timeoutMs: 5500 }
          ).catch(() => null)
        : Promise.resolve(null),
      nativeHttpJson<any[]>(
        `https://lrclib.net/api/search?q=${encodeURIComponent(`${lookupTitle} ${primaryArtist}`.trim())}`,
        { timeoutMs: 5500 }
      ).catch(() => null),
    ];

    if (artistSearchQueries[1]) {
      queries.push(
        nativeHttpJson<any[]>(
          `https://lrclib.net/api/search?q=${encodeURIComponent(`${baseTitleNoVariants} ${artistSearchQueries[1]}`.trim())}`,
          { timeoutMs: 5500 }
        ).catch(() => null)
      );
    } else if (baseTitleNoVariants !== lookupTitle) {
      queries.push(
        nativeHttpJson<any[]>(
          `https://lrclib.net/api/search?q=${encodeURIComponent(`${baseTitleNoVariants} ${primaryArtist}`.trim())}`,
          { timeoutMs: 5500 }
        ).catch(() => null)
      );
    }

    const settled = await Promise.all(queries);
    settled.forEach(collect);
  } catch {}

  let picked = selectBestLyricsCandidate(candidates, rawTitle, rawArtist, durationSec);

  if (!picked.synced && !picked.plain && baseTitleNoVariants) {
    try {
      const titleOnly = await nativeHttpJson<any[]>(
        `https://lrclib.net/api/search?q=${encodeURIComponent(baseTitleNoVariants)}`,
        { timeoutMs: 5000 }
      );
      collect(titleOnly);
      picked = selectBestLyricsCandidate(candidates, rawTitle, rawArtist, durationSec);
    } catch {}
  }

  if (picked.synced) {
    const c = picked.synced.candidate;
    const cleanSynced = sanitizeSyncedLrc(c.syncedLyrics || '', true);
    const cleanPlain = c.plainLyrics ? sanitizeLyricsText(c.plainLyrics) : '';
    if (cleanSynced) {
      return jsonResponse({
        trackName: String(c.trackName || lookupTitle),
        artistName: String(c.artistName || primaryArtist),
        duration: typeof c.duration === 'number' ? c.duration : undefined,
        syncedLyrics: cleanSynced,
        plainLyrics: cleanPlain || undefined,
        hasWordSync: /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/.test(cleanSynced),
        provider: '',
      });
    }
  }

  if (picked.plain) {
    const c = picked.plain.candidate;
    const cleanedPlain = sanitizeLyricsText(c.plainLyrics || '');
    if (cleanedPlain.length >= 25) {
      return jsonResponse({
        trackName: String(c.trackName || lookupTitle),
        artistName: String(c.artistName || primaryArtist),
        duration: typeof c.duration === 'number' ? c.duration : undefined,
        plainLyrics: cleanedPlain,
        syncedLyrics: null,
        provider: '',
      });
    }
  }

  // Fallback lyrics.ovh
  for (const candidateArtist of artistSearchQueries.slice(0, 2)) {
    try {
      const ovh = await nativeHttpJson<any>(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(candidateArtist)}/${encodeURIComponent(baseTitleNoVariants || lookupTitle)}`,
        { timeoutMs: 4500 }
      );
      if (ovh?.lyrics) {
        const cleaned = sanitizeLyricsText(ovh.lyrics);
        if (cleaned.length > 35 && !/^(?:error|not found|instrumental)\b/i.test(cleaned)) {
          return jsonResponse({
            trackName: lookupTitle,
            artistName: candidateArtist,
            plainLyrics: cleaned,
            syncedLyrics: null,
            provider: '',
          });
        }
      }
    } catch {}
  }

  return jsonResponse({ error: 'Lyrics not found' }, 404);
}

async function searchYouTubeHtml(query: string, limit = 18): Promise<any[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const htmlRes = await nativeHttpText(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
      { timeoutMs: 10000 }
    );
    if (htmlRes.ok && htmlRes.data) {
      const marker = 'var ytInitialData = ';
      const idx = htmlRes.data.indexOf(marker);
      if (idx !== -1) {
        const sub = htmlRes.data.slice(idx + marker.length);
        const endIdx = sub.indexOf(';</script>');
        if (endIdx !== -1) {
          const json = JSON.parse(sub.slice(0, endIdx));
          const sections =
            json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
              ?.contents || [];
          const out: any[] = [];
          const seen = new Set<string>();
          for (const sec of sections) {
            const items = sec?.itemSectionRenderer?.contents || [];
            for (const item of items) {
              const v = item?.videoRenderer;
              const vid = String(v?.videoId || '').trim();
              if (!v || !isValidYouTubeVideoId(vid) || seen.has(vid)) continue;
              const badges = Array.isArray(v.badges) ? v.badges : [];
              const isLive =
                Boolean(v.upcomingEventData) ||
                badges.some((b: any) =>
                  /LIVE|PREMIERE/i.test(String(b?.metadataBadgeRenderer?.style || b?.metadataBadgeRenderer?.label || ''))
                );
              if (isLive) continue;
              const lengthText = String(v.lengthText?.simpleText || '').trim();
              if (!lengthText) continue;
              const parts = lengthText.split(':').map(Number);
              if (parts.some((n) => !Number.isFinite(n))) continue;
              let durationSeconds = 0;
              if (parts.length === 2) durationSeconds = parts[0] * 60 + parts[1];
              else if (parts.length === 3) durationSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
              else continue;
              if (durationSeconds < 60 || durationSeconds > 900) continue;

              const title =
                v.title?.runs?.map((r: any) => String(r?.text || '')).join('').trim() || '';
              if (!title) continue;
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
              const viewCount = parseYouTubeViewCount(views);
              const publishedTimeText = String(v.publishedTimeText?.simpleText || '').trim();
              const isOfficial = !isTopic && (isVerifiedArtist || isTrustedOfficialMusicChannel(channel));

              seen.add(vid);
              out.push({
                id: `youtube-${vid}`,
                youtubeVideoId: vid,
                title,
                rawTitle: title,
                channel,
                artist: channel || 'YouTube',
                artworkUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                durationSeconds,
                views,
                viewCount,
                isOfficial,
                isVerifiedArtist,
                isVerified,
                isTopic,
                publishedTimeText,
              });
              if (out.length >= limit) break;
            }
            if (out.length >= limit) break;
          }
          if (out.length > 0) return out;
        }
      }
    }
  } catch {}
  return [];
}

function hashSeedString(seedStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getStandalonePrimaryArtistKey(artist?: string): string {
  return (
    String(artist || '')
      .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
      ?.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || ''
  );
}

function interleaveByPrimaryArtist(tracks: Track[]): Track[] {
  const buckets = new Map<string, Track[]>();
  for (const t of tracks) {
    const k = getStandalonePrimaryArtistKey(t.artist) || t.id;
    const arr = buckets.get(k) || [];
    arr.push(t);
    buckets.set(k, arr);
  }
  const queues = Array.from(buckets.values());
  const out: Track[] = [];
  let idx = 0;
  while (out.length < tracks.length) {
    let pushed = false;
    for (const q of queues) {
      if (idx < q.length) {
        out.push(q[idx]);
        pushed = true;
      }
    }
    if (!pushed) break;
    idx++;
  }
  return out;
}

async function handleRecommendations(params: URLSearchParams): Promise<any> {
  const trackTitle = cleanQueryText(
    params.get('trackTitle') || params.get('seedTitle') || params.get('title') || ''
  );
  const artist = cleanQueryText(params.get('artist') || params.get('seedArtist') || '');
  const genre = (params.get('genre') || params.get('seedGenre') || '').trim();
  const language = (params.get('language') || params.get('seedLang') || '').trim().toLowerCase();
  const tasteArtists = (params.get('tasteArtists') || params.get('engagedArtists') || '')
    .split(',')
    .map((s) => cleanQueryText(s))
    .filter(Boolean);
  const avoidArtistKeys = new Set(
    (params.get('avoidArtists') || '')
      .split(',')
      .map((s) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(Boolean)
  );
  const modeRaw = (params.get('mode') || 'balanced').trim().toLowerCase();
  const mode: 'familiar' | 'balanced' | 'discover' =
    modeRaw === 'familiar' || modeRaw === 'discover' ? modeRaw : 'balanced';
  const excludeTitles = new Set(
    [
      ...(params.get('excludeTitles') || '').split('||'),
      ...(params.get('dislikedTitles') || '').split('||'),
    ]
      .map((s) => extractCoreTitleStrict(cleanTitleForLookupStrict(s)))
      .filter(Boolean)
  );
  const sessionSeed = params.get('sessionSeed') || String(Date.now());
  const seedHash = hashSeedString(sessionSeed);

  const syntheticSeed: Track = TrackNormalizer.createTrack({
    id: `seed-${trackTitle}`,
    title: trackTitle || artist || genre || 'Music',
    artist: artist || tasteArtists[0] || '',
    genre: genre || undefined,
    language: language || undefined,
    durationSeconds: 210,
    artworkUrl: '',
    primarySource: 'saavn',
    availableSources: [],
    playbackType: 'full',
  });

  const seedVibe = classifyTrackVibe(syntheticSeed);
  const seedLang = inferTrackLanguage(syntheticSeed) || language || null;
  const primarySeedArtist = artist.split(/,|&|\bfeat\.?\b/i)[0]?.trim() || '';
  const primarySeedArtistKey = getStandalonePrimaryArtistKey(primarySeedArtist);

  const saavnQueries: string[] = [];
  const deezerQueries: string[] = [];
  const itunesQueries: string[] = [];

  const isDesiUrbanSeed =
    /\b(?:imran khan|bilal saeed|zack knight|arjun\s+(?:coomaraswamy|kanungo)|prophec|the prophec|raghav|mickey singh|jay sean|bewafa|amplifier|satisfya|aja we mahiya|pata chalgea|12 saal|kuwari)\b/i.test(
      `${trackTitle} ${artist}`
    );

  if (isDesiUrbanSeed && seedVibe !== 'Devotional') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} hit songs`);
    const desiUrbanPools = [
      'Imran Khan Bilal Saeed Punjabi urban hits',
      'Zack Knight PropheC Mickey Singh hits',
      'Guru Randhawa Sukhe Badshah Punjabi pop',
      'Arjun RDB Honey Singh classic Punjabi urban',
    ];
    saavnQueries.push(desiUrbanPools[seedHash % desiUrbanPools.length]);
    saavnQueries.push(desiUrbanPools[(seedHash + 1) % desiUrbanPools.length]);
  } else if (seedVibe === '90s Bollywood') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} 90s classic hits`);
    const classicPools = [
      'Kumar Sanu Alka Yagnik 90s hits',
      'Udit Narayan 90s Bollywood',
      'Lata Mangeshkar Kishore Kumar evergreen',
      'Nadeem Shravan Jatin Lalit hits',
      'Abhijeet Kavita Krishnamurthy 90s',
      'Rafi Sahab Asha Bhosle evergreen',
    ];
    saavnQueries.push(classicPools[seedHash % classicPools.length]);
    saavnQueries.push(classicPools[(seedHash + 2) % classicPools.length]);
  } else if (seedVibe === '90s English') {
    if (primarySeedArtist) {
      deezerQueries.push(`${primarySeedArtist} greatest hits`);
      itunesQueries.push(`${primarySeedArtist} hits`);
    }
    const engPools = [
      'Backstreet Boys Westlife 90s',
      'Bryan Adams Roxette Richard Marx',
      'Whitney Houston Celine Dion Mariah Carey',
      'Nirvana Oasis Red Hot Chili Peppers',
      'Michael Jackson George Michael 90s',
    ];
    deezerQueries.push(engPools[seedHash % engPools.length]);
    deezerQueries.push(engPools[(seedHash + 1) % engPools.length]);
    itunesQueries.push(engPools[(seedHash + 2) % engPools.length]);
  } else if (seedVibe === 'Sufi') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} sufi hits`);
    saavnQueries.push('Nusrat Fateh Ali Khan Rahat Fateh sufi');
    saavnQueries.push('Jagjit Singh Abida Parveen ghazals');
  } else if (seedVibe === 'Devotional') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} bhajan`);
    saavnQueries.push('Hanuman Chalisa Hariharan Gulshan Kumar');
    saavnQueries.push('Krishna Bhajan Morning Aarti');
  } else if (seedVibe === 'Phonk') {
    if (primarySeedArtist) {
      deezerQueries.push(`${primarySeedArtist} phonk`);
      itunesQueries.push(`${primarySeedArtist} phonk`);
    }
    deezerQueries.push('Kordhell DVRST Hennon drift phonk');
    itunesQueries.push('drift phonk workout hits');
  } else if (seedVibe === 'Haryanvi') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} haryanvi`);
    saavnQueries.push('Sumit Goswami Gulzaar Chhaniwala hits');
    saavnQueries.push('Masoom Sharma Renuka Panwar haryanvi');
  } else if (seedVibe === 'Punjabi') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} punjabi hits`);
    const punPools = [
      'Diljit Dosanjh Karan Aujla hits',
      'AP Dhillon Shubh punjabi',
      'Sidhu Moose Wala Guru Randhawa hits',
      'Harrdy Sandhu Ammy Virk punjabi',
    ];
    saavnQueries.push(punPools[seedHash % punPools.length]);
    saavnQueries.push(punPools[(seedHash + 1) % punPools.length]);
  } else if (seedVibe === 'South Indian') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} hits`);
    saavnQueries.push('Anirudh Ravichander Sid Sriram hits');
    saavnQueries.push('AR Rahman Devi Sri Prasad hits');
  } else if (seedVibe === 'K-Pop') {
    if (primarySeedArtist) {
      deezerQueries.push(`${primarySeedArtist} kpop`);
      itunesQueries.push(`${primarySeedArtist}`);
    }
    deezerQueries.push('BTS BLACKPINK NewJeans Stray Kids');
  } else if (seedVibe === 'Anime') {
    if (primarySeedArtist) {
      deezerQueries.push(`${primarySeedArtist}`);
      itunesQueries.push(`${primarySeedArtist}`);
    }
    deezerQueries.push('YOASOBI RADWIMPS Kenshi Yonezu anime');
  } else if (seedVibe === 'Sad') {
    if (seedLang === 'english') {
      if (primarySeedArtist) itunesQueries.push(`${primarySeedArtist} hits`);
      const engSadPools = [
        'Lewis Capaldi Adele heartbreaking hits',
        'Sam Smith Dean Lewis James Arthur',
        'Billie Eilish Lord Huron sad pop',
      ];
      deezerQueries.push(engSadPools[seedHash % engSadPools.length]);
      itunesQueries.push(engSadPools[(seedHash + 1) % engSadPools.length]);
    } else {
      if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} sad hits`);
      const hinSadPools = [
        'Arijit Singh sad heartbreak songs',
        'B Praak Jaani Vishal Mishra sad hindi',
        'Atif Aslam Mithoon emotional hits',
        'Darshan Raval Jubin Nautiyal sad songs',
      ];
      saavnQueries.push(hinSadPools[seedHash % hinSadPools.length]);
      saavnQueries.push(hinSadPools[(seedHash + 2) % hinSadPools.length]);
    }
  } else if (seedVibe === 'Romantic') {
    if (seedLang === 'english') {
      if (primarySeedArtist) itunesQueries.push(`${primarySeedArtist} love songs`);
      const engRomPools = [
        'Ed Sheeran John Legend Bruno Mars love',
        'Stephen Sanchez Christina Perri romantic',
      ];
      deezerQueries.push(engRomPools[seedHash % engRomPools.length]);
      itunesQueries.push(engRomPools[(seedHash + 1) % engRomPools.length]);
    } else {
      if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} romantic hits`);
      const hinRomPools = [
        'Arijit Singh Shreya Ghoshal romantic',
        'Atif Aslam Pritam love melodies',
        'Jubin Nautiyal Armaan Malik romantic',
        'Vishal Mishra Sachet Parampara love hits',
      ];
      saavnQueries.push(hinRomPools[seedHash % hinRomPools.length]);
      saavnQueries.push(hinRomPools[(seedHash + 1) % hinRomPools.length]);
    }
  } else if (seedVibe === 'Party') {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} party dance hits`);
    const partyPools = [
      'Badshah Honey Singh party dance hits',
      'Neha Kakkar Mika Singh bollywood dance',
      'Diljit Dosanjh Vishal Shekhar club hits',
    ];
    saavnQueries.push(partyPools[seedHash % partyPools.length]);
    saavnQueries.push(partyPools[(seedHash + 1) % partyPools.length]);
  } else if (seedVibe === 'Chill') {
    if (seedLang === 'english') {
      if (primarySeedArtist) itunesQueries.push(primarySeedArtist);
      deezerQueries.push('Joji Cigarettes After Sex chill indie');
      itunesQueries.push('chill acoustic pop hits');
    } else {
      if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} chill acoustic`);
      saavnQueries.push('Prateek Kuhad Anuv Jain indie chill');
      saavnQueries.push('Bollywood lofi chill acoustic');
    }
  } else if (seedVibe === 'Motivational') {
    if (seedLang === 'english') {
      deezerQueries.push('Imagine Dragons Eminem workout hits');
      itunesQueries.push('gym motivation pop rock');
    } else {
      if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} motivation`);
      saavnQueries.push('bollywood motivation workout hits');
      saavnQueries.push('Arijit Singh Sukhwinder Singh motivational');
    }
  } else if (seedVibe === 'Hip-Hop') {
    if (seedLang === 'hindi') {
      if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} hip hop`);
      saavnQueries.push('DIVINE KR$NA Raftaar Seedhe Maut');
    } else {
      if (primarySeedArtist) {
        deezerQueries.push(`${primarySeedArtist} hits`);
        itunesQueries.push(`${primarySeedArtist} rap`);
      }
      deezerQueries.push('Drake Kendrick Lamar Travis Scott Eminem');
      itunesQueries.push('hip hop rap hits');
    }
  } else if (seedLang === 'english' || seedVibe === 'Pop' || seedVibe === 'Rock' || seedVibe === 'Electronic') {
    if (primarySeedArtist) {
      deezerQueries.push(`${primarySeedArtist} top hits`);
      itunesQueries.push(`${primarySeedArtist} hits`);
    }
    for (const ta of tasteArtists.slice(0, 2)) {
      if (getStandalonePrimaryArtistKey(ta) !== primarySeedArtistKey) {
        deezerQueries.push(`${ta} songs`);
      }
    }
    if (seedVibe === 'Rock') {
      deezerQueries.push('Coldplay Imagine Dragons Linkin Park OneRepublic');
      itunesQueries.push('rock alternative hits');
    } else if (seedVibe === 'Electronic') {
      deezerQueries.push('Alan Walker Calvin Harris Marshmello Avicii');
      itunesQueries.push('electronic dance pop hits');
    } else {
      deezerQueries.push('The Weeknd Dua Lipa Taylor Swift Bruno Mars');
      itunesQueries.push('global pop top hits');
    }
  } else {
    if (primarySeedArtist) saavnQueries.push(`${primarySeedArtist} hit songs`);
    for (const ta of tasteArtists.slice(0, 2)) {
      if (getStandalonePrimaryArtistKey(ta) !== primarySeedArtistKey) {
        saavnQueries.push(`${ta} hit songs`);
      }
    }
    const bollywoodPools = [
      'Arijit Singh Pritam Shreya Ghoshal bollywood',
      'Atif Aslam Mohit Chauhan Vishal Shekhar hits',
      'Jubin Nautiyal Armaan Malik Shankar Ehsaan Loy',
    ];
    saavnQueries.push(bollywoodPools[seedHash % bollywoodPools.length]);
    saavnQueries.push(bollywoodPools[(seedHash + 1) % bollywoodPools.length]);
  }

  const dedupSaavnQueries = Array.from(new Set(saavnQueries.filter(Boolean))).slice(0, 4);
  const dedupDeezerQueries = Array.from(new Set(deezerQueries.filter(Boolean))).slice(0, 4);
  const dedupItunesQueries = Array.from(new Set(itunesQueries.filter(Boolean))).slice(0, 3);

  const deezerGraphPromise: Promise<Track[]> =
    seedVibe !== 'Devotional' && primarySeedArtist
      ? (async () => {
          try {
            const artRes = await nativeHttpJson<any>(
              `https://api.deezer.com/search/artist?q=${encodeURIComponent(primarySeedArtist)}&limit=1`,
              { timeoutMs: 2500 }
            );
            const artistId = artRes?.data?.[0]?.id;
            if (!artistId) return [];
            const [relRes, radRes] = await Promise.allSettled([
              nativeHttpJson<any>(`https://api.deezer.com/artist/${artistId}/related?limit=6`, { timeoutMs: 2500 }),
              nativeHttpJson<any>(`https://api.deezer.com/artist/${artistId}/radio?limit=14`, { timeoutMs: 2500 }),
            ]);
            const graphTracks: Track[] = [];
            if (relRes.status === 'fulfilled' && Array.isArray(relRes.value?.data)) {
              const relNames: string[] = relRes.value.data
                .map((r: any) => String(r?.name || '').trim())
                .filter((n: string) => n && !avoidArtistKeys.has(getStandalonePrimaryArtistKey(n)))
                .slice(0, 2);
              const moodSuffix =
                seedVibe === 'Sad'
                  ? 'heartbreak sad songs'
                  : seedVibe === 'Romantic'
                  ? 'romantic songs'
                  : seedVibe === 'Party'
                  ? 'party dance songs'
                  : seedVibe === 'Motivational'
                  ? 'motivational songs'
                  : seedVibe === 'Chill'
                  ? 'lofi chill songs'
                  : seedVibe === 'Sufi'
                  ? 'sufi songs'
                  : seedVibe === '90s Bollywood'
                  ? '90s hits'
                  : 'top songs';
              const relBatches = await Promise.allSettled(
                relNames.map((rn) =>
                  seedLang === 'english' || seedVibe === 'K-Pop' || seedVibe === 'Anime'
                    ? queryDeezerSongs(rn, 5)
                    : querySaavnSongs(`${rn} ${moodSuffix}`, 5, 1)
                )
              );
              for (const rb of relBatches) {
                if (rb.status === 'fulfilled') {
                  for (const tr of rb.value) {
                    graphTracks.push({
                      ...tr,
                      recommendationSource: 'related_artist',
                      recommendationReason: `Similar to ${primarySeedArtist}`,
                    });
                  }
                }
              }
            }
            if (
              radRes.status === 'fulfilled' &&
              Array.isArray(radRes.value?.data) &&
              (seedLang === 'english' || seedVibe === 'K-Pop' || seedVibe === 'Anime' || seedVibe === 'Pop')
            ) {
              for (const dt of radRes.value.data.slice(0, 10)) {
                if (!dt?.id || !dt?.title || !dt?.artist?.name) continue;
                const dTitle = String(dt.title);
                const dArtist = String(dt.artist.name);
                const dAlbum = String(dt.album?.title || '');
                const rawRadArt = normalizeArtworkUrl(
                  dt.album?.cover_xl || dt.album?.cover_big || dt.album?.cover_medium || ''
                );
                const safeRadArt =
                  isPlaylistOrCompilationAlbum(dAlbum, dArtist, dTitle) || isCompilationArtworkUrl(rawRadArt)
                    ? ''
                    : rawRadArt;
                const created = TrackNormalizer.createTrack({
                  id: `deezer-${dt.id}`,
                  title: dTitle,
                  artist: dArtist,
                  album: dAlbum,
                  durationSeconds: Number(dt.duration) || 210,
                  artworkUrl: safeRadArt,
                  highResArtworkUrl: safeRadArt,
                  rank: Number(dt.rank) || undefined,
                  language: seedLang || 'english',
                  primarySource: 'deezer',
                  playbackType: 'full',
                  availableSources: [],
                });
                graphTracks.push({
                  ...created,
                  bpm: typeof dt.bpm === 'number' && dt.bpm > 40 ? dt.bpm : undefined,
                  recommendationSource: 'graph',
                  recommendationReason: `Similar to ${primarySeedArtist}`,
                });
              }
            }
            return graphTracks;
          } catch {
            return [];
          }
        })()
      : Promise.resolve([]);

  const [saavnBatches, deezerBatches, itunesBatches, graphTracks] = await Promise.all([
    Promise.allSettled(dedupSaavnQueries.map((q) => querySaavnSongs(q, 14, 1))),
    Promise.allSettled(dedupDeezerQueries.map((q) => queryDeezerSongs(q, 14))),
    Promise.allSettled(dedupItunesQueries.map((q) => queryITunesSongs(q, 12))),
    deezerGraphPromise,
  ]);

  const raw: Track[] = [...graphTracks];
  for (const b of saavnBatches) {
    if (b.status === 'fulfilled') raw.push(...b.value);
  }
  for (const b of deezerBatches) {
    if (b.status === 'fulfilled') raw.push(...b.value);
  }
  for (const b of itunesBatches) {
    if (b.status === 'fulfilled') raw.push(...b.value);
  }

  if (raw.length < 6) {
    const fallbackQuery = dedupSaavnQueries[0] || dedupDeezerQueries[0] || dedupItunesQueries[0] || artist || 'arijit singh';
    if (fallbackQuery) {
      const [sFb, dFb, iFb] = await Promise.allSettled([
        dedupDeezerQueries.length > 0 && seedLang === 'english' ? Promise.resolve([]) : querySaavnSongs(fallbackQuery, 12, 1),
        queryDeezerSongs(fallbackQuery, 12),
        queryITunesSongs(fallbackQuery, 10),
      ]);
      if (sFb.status === 'fulfilled') raw.push(...sFb.value);
      if (dFb.status === 'fulfilled') raw.push(...dFb.value);
      if (iFb.status === 'fulfilled') raw.push(...iFb.value);
    }
  }

  const seedCoreKey = extractCoreTitleStrict(cleanTitleForLookupStrict(trackTitle));
  const merged = MatchingEngine.deduplicateAndMerge(raw).filter((t) => {
    if (!t || !t.title) return false;
    const tk = extractCoreTitleStrict(cleanTitleForLookupStrict(t.title));
    if (seedCoreKey && tk && tk === seedCoreKey) return false;
    if (tk && excludeTitles.has(tk)) return false;

    const artistKey = getStandalonePrimaryArtistKey(t.artist);
    if (artistKey && avoidArtistKeys.has(artistKey) && artistKey !== primarySeedArtistKey) {
      return false;
    }

    if (isEmojiOrStylizedSpamCandidate(t.title, t.artist)) return false;
    if (isTributeOrImpostorArtist(t.artist)) return false;
    if (isPlaylistOrCompilationAlbum(t.album, t.artist, t.title)) return false;

    const candIsDevotional = isDevotionalTrack(t.title, t.artist, t.album || '', t.genre || '');
    if (seedVibe === 'Devotional') {
      if (!candIsDevotional) return false;
    } else if (candIsDevotional) {
      return false;
    }

    // Protect classic 90s streams from 2016+ remakes and T-Series recreations
    if (seedVibe === '90s Bollywood' || seedVibe === '90s English') {
      const candMeta = `${t.title} ${t.artist} ${t.album || ''}`;
      if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(candMeta)) return false;
      const y = parseReleaseYear(t.releaseDate);
      if (y >= 2016 && !isEraAuthenticArtist(t.artist)) return false;
    }

    return true;
  });

  const compatible = merged.filter((t) => areTracksTasteCompatible(syntheticSeed, t));
  const pool =
    compatible.length >= 4
      ? compatible
      : merged.filter((t) => {
          const tv = classifyTrackVibe(t);
          if (seedVibe && STRICT_ISOLATED_VIBES.has(seedVibe)) return tv === seedVibe;
          if (!areTracksTasteCompatible(syntheticSeed, t)) return false;
          return !tv || !STRICT_ISOLATED_VIBES.has(tv);
        });
  const usable = pool.length > 0 ? pool : compatible;

  const scored = [...usable].sort((a, b) => {
    const score = (t: Track) => {
      let s = 0;
      const tv = classifyTrackVibe(t);
      if (seedVibe && tv === seedVibe) s += 40;
      if (areTracksTasteCompatible(syntheticSeed, t)) s += 25;
      const aKey = getStandalonePrimaryArtistKey(t.artist);
      const isSeedArtist = Boolean(primarySeedArtistKey && aKey === primarySeedArtistKey);
      const isTasteArtist = tasteArtists.some((ta) => getStandalonePrimaryArtistKey(ta) === aKey);
      if (mode === 'familiar') {
        if (isSeedArtist) s += 30;
        if (isTasteArtist) s += 46;
      } else if (mode === 'discover') {
        if (isSeedArtist || isTasteArtist) s -= 26;
        else if (t.recommendationSource === 'related_artist' || t.recommendationSource === 'graph') s += 20;
      } else {
        if (isSeedArtist) s += 16;
        if (isTasteArtist) s += 14;
      }
      s += Math.min(20, Math.log10((t.playCount || 0) + 1) * 2.5);
      s += (hashSeedString(`${sessionSeed}:${t.id}`) % 12);
      return s;
    };
    return score(b) - score(a);
  });

  const interleaved = interleaveByPrimaryArtist(scored);
  const clusterName =
    getVibeClusterDisplayName(seedVibe) ||
    (genre && genre.toLowerCase() !== 'music'
      ? `${genre} Mix`
      : primarySeedArtist
      ? `${primarySeedArtist} Radio`
      : 'Personalized Radio');

  return {
    seed: { title: trackTitle, artist, vibe: seedVibe },
    clusterName,
    tracks: interleaved.slice(0, 24),
  };
}

async function parseJsonBody(init?: RequestInit): Promise<any> {
  if (!init?.body) return {};
  try {
    if (typeof init.body === 'string') return JSON.parse(init.body);
  } catch {}
  return {};
}

export async function handleApkStandaloneApi(
  pathAndQuery: string,
  init?: RequestInit
): Promise<Response> {
  const qIndex = pathAndQuery.indexOf('?');
  const pathname = qIndex === -1 ? pathAndQuery : pathAndQuery.slice(0, qIndex);
  const params = new URLSearchParams(qIndex === -1 ? '' : pathAndQuery.slice(qIndex + 1));

  if (pathname === '/api/health') {
    return jsonResponse({ ok: true, mode: 'apk-standalone' });
  }

  if (pathname === '/api/home/feed') {
    const feed = await buildStandaloneHomeFeed(params);
    return jsonResponse(feed);
  }

  if (pathname === '/api/home/category-more') {
    const cat = params.get('category') || 'trending';
    const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
    const tracks = await fetchCategoryTracks(cat, 14, page + 1);
    return jsonResponse({ tracks });
  }

  if (pathname === '/api/saavn/search') {
    const q = params.get('q') || '';
    const limit = Math.min(40, Math.max(5, parseInt(params.get('limit') || '25', 10) || 25));
    const tracks = await querySaavnSongs(q, limit, 1);
    return jsonResponse({ tracks });
  }

  if (pathname === '/api/search/suggest') {
    const q = (params.get('q') || '').trim().slice(0, 180);
    if (q.length < 2 || /https?:\/\//i.test(q)) {
      return jsonResponse({ query: q, suggestions: [], quickPicks: [], corrected: null });
    }
    const translitQ = containsDevanagari(q) ? transliterateDevanagariToLatin(q) || q : q;
    const lookupQ = buildCoreCatalogLookupQuery(translitQ) || translitQ;
    const [saavn, deezer] = await Promise.allSettled([
      querySaavnSongs(lookupQ, 8, 1),
      queryDeezerSongs(lookupQ, 6),
    ]);
    const isCleanSuggestTrack = (t: Track) =>
      Boolean(t?.title) &&
      !MatchingEngine.isJunkTrack(t.title, t.artist || '', lookupQ, t.album) &&
      !hasUnrequestedSequelOrPartNumber(t.title || '', translitQ) &&
      !isPlaylistOrCompilationAlbum(t.album, t.artist, t.title, lookupQ) &&
      !isCompilationArtworkUrl(t.highResArtworkUrl || t.artworkUrl);
    const svList = (saavn.status === 'fulfilled' ? saavn.value : []).filter(isCleanSuggestTrack);
    const dzList = (deezer.status === 'fulfilled' ? deezer.value : []).filter(isCleanSuggestTrack);
    const merged = mergeSearchSuggestions({
      query: lookupQ,
      saavnSongs: svList.slice(0, 5).map((t) => ({
        id: t.id,
        title: t.title,
        subtitle: t.artist,
        image: normalizeArtworkUrl(t.highResArtworkUrl || t.artworkUrl),
      })),
      deezerTracks: dzList.slice(0, 4).map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        image: normalizeArtworkUrl(t.highResArtworkUrl || t.artworkUrl),
      })),
      ytSuggestions: [...svList, ...dzList].map((t) => `${t.title} ${t.artist.split(',')[0].trim()}`).slice(0, 8),
    });
    return jsonResponse({ query: q, ...merged });
  }

  if (pathname === '/api/search/comprehensive') {
    const q = params.get('q') || '';
    const data = await handleComprehensiveSearch(q);
    return jsonResponse(data);
  }

  if (pathname === '/api/artist/portraits') {
    const body = await parseJsonBody(init);
    const names: string[] = Array.isArray(body?.names) ? body.names.slice(0, 20) : [];
    const entries = await Promise.all(
      names.map(async (name) => [name, await resolveArtistPortrait(String(name))] as const)
    );
    return jsonResponse({ portraits: Object.fromEntries(entries) });
  }

  const artistMatch = pathname.match(/^\/api\/artist\/([^/]+)\/discography$/);
  if (artistMatch) {
    const data = await handleArtistDiscography(artistMatch[1]);
    return jsonResponse(data);
  }

  const albumMatch = pathname.match(/^\/api\/album\/([^/]+)\/tracks$/);
  if (albumMatch) {
    const data = await handleAlbumTracks(albumMatch[1]);
    return jsonResponse(data);
  }

  if (pathname === '/api/lyrics') {
    return handleLyrics(params);
  }

  if (pathname === '/api/recommendations/user-interest') {
    if (String(init?.method || '').toUpperCase() === 'POST') {
      const body = await parseJsonBody(init);
      for (const [k, v] of Object.entries(body || {})) {
        if (v === undefined || v === null) continue;
        if (Array.isArray(v)) {
          const sep = /title|track/i.test(k) ? '||' : ',';
          params.set(k, v.map((item) => String(item)).join(sep));
        } else {
          params.set(k, String(v));
        }
      }
    }
    const data = await handleRecommendations(params);
    return jsonResponse(data);
  }

  if (pathname === '/api/youtube/search') {
    const q = (params.get('q') || '').trim().slice(0, 200);
    if (!q) return jsonResponse({ results: [] });
    const raw = await searchYouTubeHtml(/\b(?:official|video|mv)\b/i.test(q) ? q : `${q} official music video`, 18);
    const filtered = raw
      .filter((item) => {
        if (!item || !isValidYouTubeVideoId(item.youtubeVideoId) || item.isTopic) return false;
        if (isThirdPartyUnofficialChannel(item.channel || '')) return false;
        if (isDisallowedVideoTitle(item.rawTitle || item.title || '', q)) return false;
        return Boolean(item.isOfficial || (item.isVerified && (item.viewCount || 0) >= 250_000));
      })
      .sort((a, b) => {
        const diff = Number(Boolean(b.isOfficial)) - Number(Boolean(a.isOfficial));
        if (diff !== 0) return diff;
        return (b.viewCount || 0) - (a.viewCount || 0);
      })
      .slice(0, 8);
    return jsonResponse({ results: filtered });
  }

  if (pathname === '/api/youtube/resolve') {
    const title = (params.get('title') || '').trim().slice(0, 200);
    const artist = (params.get('artist') || '').trim().slice(0, 200);
    const album = (params.get('album') || '').trim().slice(0, 200);
    const durRaw = parseInt(params.get('duration') || '', 10);
    const durationSeconds = Number.isFinite(durRaw) && durRaw > 0 && durRaw <= 3600 ? durRaw : undefined;
    if (!title) return jsonResponse({ videoId: null }, 400);

    const regHit = findVerifiedOfficialVideo(title, artist);
    if (regHit && isValidYouTubeVideoId(regHit.videoId)) {
      return jsonResponse({ videoId: regHit.videoId });
    }

    const primaryArtist = extractPrimaryArtistForQuery(artist);
    const queries = Array.from(
      new Set(
        [
          `${title} ${primaryArtist} official music video`.trim(),
          `${title} ${primaryArtist} full video`.trim(),
        ].filter(Boolean)
      )
    );
    let bestId: string | null = null;
    let bestScore = -1;
    const seen = new Set<string>();
    for (const q of queries) {
      const results = await searchYouTubeHtml(q, 18);
      for (const cand of results) {
        if (!cand?.youtubeVideoId || seen.has(cand.youtubeVideoId)) continue;
        seen.add(cand.youtubeVideoId);
        const ev = scoreOfficialVideoCandidate(cand, {
          title,
          artist,
          album: album || undefined,
          durationSeconds,
        });
        if (ev.score > bestScore) {
          bestScore = ev.score;
          bestId = cand.youtubeVideoId;
        }
      }
      if (bestId && bestScore >= 780) break;
    }
    return jsonResponse({ videoId: bestId && bestScore >= 420 ? bestId : null });
  }

  if (pathname === '/api/youtube/cookies/status') {
    return jsonResponse({ configured: false, count: 0 });
  }

  if (pathname === '/api/youtube/cookies') {
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/ai/music-detect' || pathname === '/api/ai/recognize-audio') {
    const body = await parseJsonBody(init);
    const rawQuery = String(body?.query || body?.liveTranscript || params.get('query') || '').trim().slice(0, 500);
    if (!rawQuery) {
      return jsonResponse(
        {
          success: false,
          error: body?.audioBase64
            ? 'Audio clip recognition requires the online server with Gemini configured. Use voice search or type lyrics.'
            : 'Query is empty',
        },
        body?.audioBase64 ? 503 : 400
      );
    }

    const analyzed = analyzeMusicQuery(rawQuery);
    const isBroadCollection =
      analyzed.looksLikeBroadCollection ||
      (/\b(best of|top \d+|hits of|playlist|mashup|jukebox|nonstop|non-stop|collection|all songs|sad songs|romantic songs|party songs|old songs|purane gane|purane gaane|90s songs|80s songs|70s songs)\b/i.test(
        analyzed.transliterated
      ) && !/\b(?:movie|film|lyrics?|line)\b/i.test(analyzed.transliterated));
    if (isBroadCollection) {
      return jsonResponse({
        success: false,
        query: rawQuery,
        error: 'That looks like a collection request — try searching it directly or describe a specific song or lyric.',
      });
    }

    let workingQuery = analyzed.hasDevanagari ? analyzed.transliterated : rawQuery;
    let detectedFromMode: 'catalog' | 'lyrics' | 'typo' | 'clue' | 'movie' | 'url' = 'catalog';

    // 1. Resolve supported music URL metadata (including embedded share links)
    const parsedUrl = parseSupportedMusicUrl(rawQuery);
    if (parsedUrl) {
      detectedFromMode = 'url';
      try {
        if (parsedUrl.platform === 'spotify') {
          const sp = await nativeHttpJson<any>(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(parsedUrl.normalizedUrl)}`,
            { timeoutMs: 7000 }
          );
          if (sp?.title) {
            workingQuery = `${sp.title} ${sp.author_name || ''}`.trim();
          }
        } else if (parsedUrl.platform === 'youtube' || parsedUrl.platform === 'youtube_music') {
          const yt = await nativeHttpJson<any>(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(parsedUrl.normalizedUrl)}&format=json`,
            { timeoutMs: 7000 }
          );
          if (yt?.title) {
            workingQuery = String(yt.title)
              .replace(/\([^)]*(official|video|audio|lyrics|hd|4k|full song)[^)]*\)/gi, ' ')
              .replace(/\[[^\]]*(official|video|audio|lyrics|hd|4k|full song)[^\]]*\]/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          }
        } else if (parsedUrl.platform === 'deezer' && parsedUrl.trackId) {
          const dz = await nativeHttpJson<any>(`https://api.deezer.com/track/${parsedUrl.trackId}`, {
            timeoutMs: 5000,
          });
          if (dz?.title) workingQuery = `${dz.title} ${dz.artist?.name || ''}`.trim();
        } else if (parsedUrl.platform === 'apple_music' && parsedUrl.trackId) {
          const it = await nativeHttpJson<any>(
            `https://itunes.apple.com/lookup?id=${parsedUrl.trackId}&entity=song`,
            { timeoutMs: 5000 }
          );
          const hit = it?.results?.find((r: any) => r?.wrapperType === 'track') || it?.results?.[0];
          if (hit?.trackName) workingQuery = `${hit.trackName} ${hit.artistName || ''}`.trim();
          else if (parsedUrl.slugTitle) workingQuery = parsedUrl.slugTitle;
        } else if (parsedUrl.slugTitle) {
          workingQuery = parsedUrl.slugTitle;
        }
      } catch {}
    }

    // 2. Semantic movie/scene/instrument clue rule match + canonical classic alias expansion
    const cleanedNl = cleanNaturalLanguageMusicQueryStrict(workingQuery) || analyzed.cleaned || workingQuery;
    const eraIntent = detectEraIntent(workingQuery);
    let semanticMatch: (typeof SEMANTIC_SONG_CLUE_RULES)[number] | null = null;
    for (const rule of SEMANTIC_SONG_CLUE_RULES) {
      if (rule.pattern.test(workingQuery) || rule.pattern.test(cleanedNl)) {
        semanticMatch = rule;
        detectedFromMode = 'clue';
        break;
      }
    }

    const classicAliasKey = canonicalClassicTitleKey(cleanedNl);
    const canonicalHint = CANONICAL_ORIGINAL_SEARCH_HINTS[classicAliasKey] || '';
    const coreCatalogQ = buildCoreCatalogLookupQuery(cleanedNl) || stripFeaturedCredits(cleanedNl);

    const lookupQueries = Array.from(
      new Set(
        [
          semanticMatch ? `${semanticMatch.title} ${semanticMatch.artist}` : '',
          canonicalHint,
          coreCatalogQ,
          !parsedUrl && workingQuery.split(/\s+/).filter(Boolean).length <= 6 ? workingQuery : '',
          cleanedNl,
          ...analyzed.spacedVariants,
          ...generateSpacedQueryVariants(cleanedNl),
        ].filter((q) => q && q.trim().length >= 2)
      )
    ).slice(0, 4);

    // 3. Multi-source catalog + LRCLIB search in parallel
    const wordCount = workingQuery.split(/\s+/).filter(Boolean).length;
    const shouldCheckLyrics =
      wordCount >= 4 ||
      /\b(lyrics?|line|goes\s+like|sung\s+by|humming)\b/i.test(workingQuery);

    const [catalogBatches, lrcSettled] = await Promise.all([
      Promise.allSettled(
        lookupQueries.flatMap((lq) => [
          querySaavnSongs(lq, 14, 1),
          queryDeezerSongs(lq, 10),
          queryITunesSongs(lq, 10),
        ])
      ),
      shouldCheckLyrics
        ? nativeHttpJson<any[]>(
            `https://lrclib.net/api/search?q=${encodeURIComponent(cleanedNl)}`,
            { timeoutMs: 7000 }
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const poolTracks: Track[] = [];
    for (const res of catalogBatches) {
      if (res.status === 'fulfilled') poolTracks.push(...res.value);
    }

    // 4. Strict LRCLIB lyric verification & catalog hydration for lyric/mondegreen matches
    let bestLrcTitle = '';
    let bestLrcArtist = '';
    let bestLrcSnippet = '';
    let bestLrcRatio = 0;
    let bestLrcExact = false;

    if (Array.isArray(lrcSettled) && lrcSettled.length > 0) {
      for (const lrcItem of lrcSettled.slice(0, 10)) {
        const lrcText = String(lrcItem?.plainLyrics || lrcItem?.syncedLyrics || '');
        if (!lrcText) continue;
        const quality = measureLyricMatchQualityStrict(lrcText, cleanedNl);
        const scoreThis = quality.ratio + (quality.exactSubstring ? 0.5 : 0);
        const bestScore = bestLrcRatio + (bestLrcExact ? 0.5 : 0);
        if (quality.ratio >= 0.45 && scoreThis > bestScore) {
          bestLrcRatio = quality.ratio;
          bestLrcExact = quality.exactSubstring;
          bestLrcTitle = String(lrcItem.trackName || '');
          bestLrcArtist = String(lrcItem.artistName || '');
          const lines = lrcText
            .split(/\r?\n/)
            .map((l) => l.replace(/\[[^\]]+\]/g, '').trim())
            .filter((l) => l.length >= 6);
          const normClean = normalizeTextForMatch(cleanedNl);
          const tokens = extractContentTokens(normClean);
          const matchedLine =
            lines.find((l) => {
              const nl = normalizeTextForMatch(l);
              return (
                (normClean.length >= 6 && nl.includes(normClean)) ||
                tokens.filter((tk) => nl.includes(tk)).length >= Math.min(2, tokens.length)
              );
            }) || lines[0] || '';
          bestLrcSnippet = matchedLine.slice(0, 140);
        }
      }

      if (bestLrcTitle) {
        detectedFromMode = 'lyrics';
        const hitQ = `${bestLrcTitle} ${bestLrcArtist}`.trim();
        const [sLrc, dLrc, iLrc] = await Promise.allSettled([
          querySaavnSongs(hitQ, 8, 1),
          queryDeezerSongs(hitQ, 6),
          queryITunesSongs(hitQ, 6),
        ]);
        if (sLrc.status === 'fulfilled') poolTracks.push(...sLrc.value);
        if (dLrc.status === 'fulfilled') poolTracks.push(...dLrc.value);
        if (iLrc.status === 'fulfilled') poolTracks.push(...iLrc.value);
      }
    }

    const merged = MatchingEngine.deduplicateAndMerge(poolTracks, cleanedNl).filter(
      (t) =>
        !isEmojiOrStylizedSpamCandidate(t.title, t.artist) &&
        !isTributeOrImpostorArtist(t.artist, rawQuery) &&
        !hasUnrequestedSequelOrPartNumber(t.title, cleanedNl || rawQuery)
    );

    // 5. Score candidates with era preservation, canonical classic authority, and anti-remake rules
    const rankedCandidates = merged
      .map((t) => {
        let score = 0;
        const covTitle = phraseCoverageStrict(cleanedNl, t.title);
        const covFull = phraseCoverageStrict(cleanedNl, `${t.title} ${t.artist}`);
        const fuzzy = tokenFuzzySim(cleanedNl, t.title);
        score += covFull * 1800 + covTitle * 1400 + fuzzy * 650;

        const variant = extractTrackVariantTag(t.title);
        if (!variant) score += 400;
        else if (!/\b(remix|lofi|lo-fi|slowed|reverb|cover|instrumental)\b/i.test(rawQuery)) {
          score -= 900;
        }

        const isCanonicalOrig =
          matchesCanonicalOriginalArtist(t.title, t.artist, t.album || '') ||
          matchesCanonicalClassicOriginal(t.title, t.artist, t.album || '');
        if (isCanonicalOrig) score += 1500;

        if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${t.title} ${t.artist} ${t.album || ''}`)) {
          score -= eraIntent.wantsClassicEra || isCanonicalOrig ? 2400 : 1200;
        }

        const releaseYear = parseReleaseYear(t.releaseDate);
        if (eraIntent.wantsClassicEra) {
          if (isEraAuthenticArtist(t.artist)) score += 950;
          if (releaseYear >= 1960 && releaseYear <= 2005) score += 850;
          else if (releaseYear >= 2016 && !isEraAuthenticArtist(t.artist)) score -= 1800;
        }

        if (semanticMatch) {
          const semTitleMatch = phraseCoverageStrict(semanticMatch.title, t.title);
          const semArtistMatch = phraseCoverageStrict(semanticMatch.artist, t.artist);
          if (semTitleMatch >= 0.65 && semArtistMatch >= 0.45) score += 2600;
        }

        if (bestLrcTitle) {
          const lrcTitleMatch = phraseCoverageStrict(bestLrcTitle, t.title);
          const lrcArtMatch = bestLrcArtist ? phraseCoverageStrict(bestLrcArtist, t.artist) : 0.5;
          if (lrcTitleMatch >= 0.65 && lrcArtMatch >= 0.4) {
            score += 2200 + bestLrcRatio * 1000;
          }
        }

        score += Math.max(
          -1500,
          Math.min(
            1400,
            computeCatalogPopularityScore({
              playCount: t.playCount,
              deezerRank: t.rank,
              sourceCount: t.availableSources?.length || 1,
            }) * 0.45
          )
        );

        const lyricsMatched = Boolean(
          bestLrcTitle && phraseCoverageStrict(bestLrcTitle, t.title) >= 0.65 && bestLrcRatio >= 0.45
        );
        return { track: t, score, lyricsMatched };
      })
      .sort((a, b) => b.score - a.score);

    const best = rankedCandidates[0];
    const sources = new Set<string>(
      (best?.track?.availableSources || []).map((s) => s.provider).filter(Boolean)
    );
    if (sources.size === 0 && best?.track?.primarySource) sources.add(best.track.primarySource);

    const qualified =
      best &&
      isQualifiedDetectionWinner({
        title: best.track.title,
        artist: best.track.artist,
        album: best.track.album,
        lyricsMatched: best.lyricsMatched || Boolean(semanticMatch),
        detectedFromMode,
        score: best.score,
        sources,
        rawQuery,
        cleanQuery: cleanedNl,
        lyricRatio: best.lyricsMatched ? bestLrcRatio : semanticMatch ? 1 : 0,
        lyricExact: bestLrcExact || Boolean(semanticMatch),
      });

    if (!qualified || !best?.track) {
      return jsonResponse({
        success: false,
        query: rawQuery,
        error: 'Could not verify a matching track. Try typing a few exact lyric lines, the singer, or movie name.',
      });
    }

    const verifiedTrack = best.track;
    const relatedTracks = rankedCandidates
      .slice(1, 7)
      .map((r) => r.track)
      .filter((t) => t.id !== verifiedTrack.id);

    const confidencePercent = Math.min(
      98,
      Math.max(
        78,
        Math.round(
          semanticMatch || best.lyricsMatched
            ? 88 + (bestLrcRatio || 0.8) * 10
            : 80 + Math.min(18, best.score / 250)
        )
      )
    );

    const releaseYear = parseReleaseYear(verifiedTrack.releaseDate) || undefined;

    return jsonResponse({
      success: true,
      query: rawQuery,
      aiDetection: {
        canonicalTitle: verifiedTrack.title,
        canonicalArtist: verifiedTrack.artist,
        albumOrMovie: verifiedTrack.album,
        releaseYear,
        language: verifiedTrack.language,
        genre: verifiedTrack.genre,
        detectedFromMode,
        confidencePercent,
        matchedLyricSnippet: best.lyricsMatched ? bestLrcSnippet : undefined,
        explanation: semanticMatch
          ? `Identified "${verifiedTrack.title}" by ${verifiedTrack.artist} from your clue.`
          : best.lyricsMatched
          ? `Matched lyric phrase inside "${verifiedTrack.title}" by ${verifiedTrack.artist}.`
          : `Matched original recording "${verifiedTrack.title}" by ${verifiedTrack.artist}.`,
        searchKeywords: `${verifiedTrack.title} ${verifiedTrack.artist}`,
      },
      verifiedTrack,
      relatedTracks,
      provider: 'Standalone Grounded Catalog Engine',
    });
  }

  if (pathname === '/api/artwork/resolve') {
    const title = (params.get('title') || '').trim();
    const artist = (params.get('artist') || '').trim();
    const youtubeId = (params.get('youtubeId') || '').trim();
    if (!title) {
      return jsonResponse({ artworkUrl: '' }, 400);
    }
    const cleanQ = `${stripFeaturedCredits(title)} ${artist}`.trim();
    const [svRes, dzRes, itRes] = await Promise.allSettled([
      querySaavnSongs(cleanQ, 6, 1),
      queryDeezerSongs(cleanQ, 6),
      queryITunesSongs(cleanQ, 5),
    ]);
    const pool: Track[] = [
      ...(svRes.status === 'fulfilled' ? svRes.value : []),
      ...(dzRes.status === 'fulfilled' ? dzRes.value : []),
      ...(itRes.status === 'fulfilled' ? itRes.value : []),
    ].filter(
      (t) =>
        Boolean(normalizeArtworkUrl(t.highResArtworkUrl || t.artworkUrl)) &&
        !hasUnrequestedSequelOrPartNumber(t.title || '', title) &&
        !isPlaylistOrCompilationAlbum(t.album, t.artist, t.title, title) &&
        !isCompilationArtworkUrl(t.highResArtworkUrl || t.artworkUrl)
    );
    const ranked = RankingEngine.rank(pool, SearchOrchestrator.parseIntent(cleanQ), cleanQ);
    const winner = ranked[0] || pool[0];
    const winnerArt = winner ? normalizeArtworkUrl(winner.highResArtworkUrl || winner.artworkUrl) : '';
    const ytFallback = isValidYouTubeVideoId(youtubeId)
      ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
      : '';
    return jsonResponse({
      artworkUrl: winnerArt || ytFallback,
      youtubeVideoId: winner?.youtubeVideoId || (isValidYouTubeVideoId(youtubeId) ? youtubeId : undefined),
    });
  }

  if (pathname === '/api/artwork/proxy') {
    const targetUrl = params.get('url') || '';
    if (!/^https?:\/\//i.test(targetUrl)) {
      return jsonResponse({ error: 'Invalid artwork URL' }, 400);
    }
    const bin = await nativeHttpBinary(targetUrl, { timeoutMs: 10000 });
    if (!bin.ok || bin.data.byteLength === 0) {
      return jsonResponse({ error: 'Artwork fetch failed' }, 404);
    }
    const bodyBuf = bin.data.buffer.slice(
      bin.data.byteOffset,
      bin.data.byteOffset + bin.data.byteLength
    ) as ArrayBuffer;
    return new Response(bodyBuf, {
      status: 200,
      headers: {
        'content-type': bin.contentType || 'image/jpeg',
        'cache-control': 'public, max-age=86400',
      },
    });
  }

  if (pathname === '/api/download') {
    const direct = await resolveDirectAudioUrlStandalone({
      title: params.get('title') || '',
      artist: params.get('artist') || '',
      saavnId: params.get('saavnId') || '',
      directUrl: params.get('streamUrl') || '',
    });
    if (!direct) {
      return jsonResponse({ error: 'Audio source unavailable for download' }, 404);
    }
    const bin = await nativeHttpBinary(direct, {
      timeoutMs: 30000,
      signal: init?.signal ?? undefined,
    });
    if (!bin.ok || bin.data.byteLength === 0) {
      return jsonResponse({ error: 'Download fetch failed' }, bin.status || 502);
    }
    const ct =
      bin.contentType && bin.contentType.includes('audio')
        ? bin.contentType
        : direct.includes('.mp4')
        ? 'audio/mp4'
        : 'audio/mpeg';
    const bodyBuf = bin.data.buffer.slice(
      bin.data.byteOffset,
      bin.data.byteOffset + bin.data.byteLength
    ) as ArrayBuffer;
    return new Response(bodyBuf, {
      status: 200,
      headers: {
        'content-type': ct,
        'content-length': String(bin.data.byteLength),
      },
    });
  }

  return jsonResponse({ ok: false, error: `Unsupported offline route: ${pathname}` }, 404);
}
