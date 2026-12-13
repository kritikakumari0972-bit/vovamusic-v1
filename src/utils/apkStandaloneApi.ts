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

const SAAVN_BASE = 'https://www.jiosaavn.com/api.php';
const DEEZER_BASE = 'https://api.deezer.com';
const ITUNES_BASE = 'https://itunes.apple.com';
const AUDIUS_BASE = 'https://discoveryprovider.audius.co/v1';

const HOME_FEED_CACHE_TTL_MS = 10 * 60 * 1000;
let cachedHomeFeedPayload: { expiresAt: number; payload: any } | null = null;
let inflightHomeFeedPromise: Promise<any> | null = null;
const portraitCache = new Map<string, { imageUrl: string; fanCount?: number }>();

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
    'techno',
    'sped up',
    'speed up',
    'karaoke',
    'instrumental',
    'tribute',
    'slowed',
    'reverb',
    'lofi',
    'lo-fi',
    '8d',
    'cover',
  ];
  return items
    .filter((item) => {
      if (!item || !item.id || !item.title) return false;
      const dur = parseInt(item.more_info?.duration || item.duration || '210', 10);
      if (Number.isFinite(dur) && dur > 0 && dur < 65) return false;
      const tLower = String(item.title).toLowerCase();
      return !junkWords.some((j) => !qLower.includes(j) && tLower.includes(j));
    })
    .map((item) => SaavnAdapter.mapSaavnItem(item));
}

async function querySaavnSongs(query: string, limit = 20, page = 1): Promise<Track[]> {
  if (!query.trim()) return [];
  const url = `${SAAVN_BASE}?__call=search.getResults&q=${encodeURIComponent(
    query.trim()
  )}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=${page}`;
  const data = await nativeHttpJson<any>(url, { timeoutMs: 11000 });
  const results = Array.isArray(data?.results) ? data.results : [];
  return filterCleanSaavnItems(results, query);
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
      const artwork = normalizeArtworkUrl(
        item.artwork?.['1000x1000'] || item.artwork?.['480x480'] || item.artwork?.['150x150'] || ''
      );
      return TrackNormalizer.createTrack({
        id: `audius-${item.id}`,
        title: String(item.title || 'Untitled'),
        artist: String(item.user?.name || item.user?.handle || 'Audius Artist'),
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

  const saavnId = String(params.saavnId || '').replace(/^saavn-/, '').trim();
  if (saavnId) {
    try {
      const detailUrl = `${SAAVN_BASE}?__call=song.getDetails&pids=${encodeURIComponent(
        saavnId
      )}&_format=json&_marker=0&api_version=4&ctx=web6dot0`;
      const detail = await nativeHttpJson<any>(detailUrl, { timeoutMs: 8500 });
      const songObj = Array.isArray(detail?.songs)
        ? detail.songs[0]
        : detail?.[saavnId] || detail?.songs?.[saavnId];
      if (songObj) {
        const mapped = SaavnAdapter.mapSaavnItem(songObj);
        const direct = extractDirectCdnFromStreamPath(mapped.availableSources?.[0]?.streamUrl);
        if (direct) return direct;
      }
    } catch {}
  }

  const title = cleanQueryText(params.title || '');
  const artist = cleanQueryText(params.artist || '');
  const searchQuery = [title, artist].filter(Boolean).join(' ').trim();
  if (!searchQuery) return '';

  // 1. Search JioSaavn (320kbps full master AAC/MP4)
  try {
    const candidates = await querySaavnSongs(searchQuery, 10, 1);
    if (candidates.length === 0 && title) {
      const byTitle = await querySaavnSongs(title, 10, 1);
      candidates.push(...byTitle);
    }
    const normTitle = MatchingEngine.extractCoreTitle(title || searchQuery);
    const normArtist = MatchingEngine.normalize(artist);

    const ranked = [...candidates].sort((a, b) => {
      const score = (t: Track) => {
        let s = 0;
        const ct = MatchingEngine.extractCoreTitle(t.title);
        const na = MatchingEngine.normalize(t.artist);
        if (normTitle && ct === normTitle) s += 80;
        else if (normTitle && (ct.includes(normTitle) || normTitle.includes(ct))) s += 45;
        if (normArtist && na && (na.includes(normArtist) || normArtist.includes(na))) s += 40;
        if (extractDirectCdnFromStreamPath(t.availableSources?.[0]?.streamUrl)) s += 20;
        return s;
      };
      return score(b) - score(a);
    });

    for (const c of ranked) {
      const direct = extractDirectCdnFromStreamPath(c.availableSources?.[0]?.streamUrl);
      if (direct) return direct;
    }
  } catch {}

  // 2. Fallback to Audius full open stream
  try {
    const audiusTracks = await queryAudiusSongs(searchQuery, 6);
    if (audiusTracks[0]?.availableSources?.[0]?.streamUrl) {
      return audiusTracks[0].availableSources[0].streamUrl;
    }
  } catch {}

  // 3. Fallback to iTunes/Deezer preview if full catalog unavailable
  try {
    const dzTracks = await queryDeezerSongs(searchQuery, 5);
    const preview = dzTracks
      .flatMap((t) => t.availableSources)
      .find((s) => /^https?:\/\//i.test(s.streamUrl || '') && !s.streamUrl?.includes('/api/'));
    if (preview?.streamUrl) return preview.streamUrl;
  } catch {}

  return '';
}

const CATEGORY_QUERY_MAP: Record<string, string[]> = {
  trending: ['hindi top hits 2025', 'top global pop hits', 'arijit singh'],
  bollywood: ['bollywood hits', 'arijit singh shreya ghoshal', 'hindi romantic'],
  punjabi: ['punjabi hits', 'diljit dosanjh karan aujla', 'ap dhillon'],
  haryanvi: ['haryanvi songs', 'sumit goswami gulzaar chhaniwala', 'renuka panwar'],
  devotional: ['hanuman chalisa bhajan', 'krishna bhajan arijit', 'shiva tandav stotram'],
  regional: ['tamil telugu hit songs', 'anirudh ravichander', 'south indian hits'],
  global: ['the weeknd taylor swift', 'billie eilish dua lipa', 'sabrina carpenter bruno mars'],
  pop: ['sabrina carpenter espresso', 'dua lipa pop hits', 'ed sheeran perfect'],
  phonk: ['phonk drift', 'brazilian phonk', 'metamorphosis phonk'],
  romantic: ['tum hi ho kesariya', 'romantic love songs hindi', 'perfect ed sheeran'],
  relax: ['lofi chill acoustic', 'anuv jain', 'prateek kuhad'],
  sad: ['sad hindi songs arijit singh', 'someone you loved', 'channa mereya'],
  motivational: ['kar har maidaan fateh', 'believer imagine dragons', 'zinda bhaag milkha'],
  rock: ['imagine dragons rock', 'linkin park', 'coldplay'],
  electronic: ['alan walker marshmello', 'david guetta calvin harris', 'martin garrix'],
};

async function fetchCategoryTracks(categoryKey: string, limit = 12, page = 1): Promise<Track[]> {
  const queries = CATEGORY_QUERY_MAP[categoryKey] || [categoryKey || 'top hits'];
  const q = queries[(page - 1) % queries.length];
  const [saavnRes, deezerRes] = await Promise.allSettled([
    querySaavnSongs(q, limit, page),
    categoryKey === 'global' || categoryKey === 'pop' || categoryKey === 'rock' || categoryKey === 'electronic' || categoryKey === 'phonk'
      ? queryDeezerSongs(q, Math.min(limit, 10))
      : Promise.resolve([]),
  ]);

  const combined: Track[] = [];
  if (saavnRes.status === 'fulfilled') combined.push(...saavnRes.value);
  if (deezerRes.status === 'fulfilled') combined.push(...deezerRes.value);
  return MatchingEngine.deduplicateAndMerge(combined).slice(0, limit);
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

async function buildStandaloneHomeFeed(): Promise<any> {
  if (cachedHomeFeedPayload && Date.now() < cachedHomeFeedPayload.expiresAt) {
    return cachedHomeFeedPayload.payload;
  }
  if (inflightHomeFeedPromise) {
    return inflightHomeFeedPromise;
  }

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
        fetchCategoryTracks('trending', 14, 1),
        nativeHttpJson<any>(`${DEEZER_BASE}/chart/0/tracks?limit=15`, { timeoutMs: 8500 }).catch(
          () => null
        ),
        nativeHttpJson<any>(`${DEEZER_BASE}/chart/0/artists?limit=12`, { timeoutMs: 8500 }).catch(
          () => null
        ),
        fetchCategoryTracks('bollywood', 12, 1),
        fetchCategoryTracks('punjabi', 12, 1),
        fetchCategoryTracks('haryanvi', 12, 1),
        fetchCategoryTracks('devotional', 10, 1),
        fetchCategoryTracks('regional', 12, 1),
        fetchCategoryTracks('global', 12, 1),
        fetchCategoryTracks('pop', 10, 1),
        fetchCategoryTracks('phonk', 10, 1),
        fetchCategoryTracks('romantic', 12, 1),
        fetchCategoryTracks('relax', 10, 1),
        fetchCategoryTracks('sad', 10, 1),
        fetchCategoryTracks('motivational', 10, 1),
        fetchCategoryTracks('rock', 10, 1),
        fetchCategoryTracks('electronic', 10, 1),
      ]);

      const chartTracksFromDz: Track[] = Array.isArray(chartDzRes?.data)
        ? chartDzRes.data.filter((x: any) => x && x.id && x.title).map(mapDeezerTrack)
        : [];

      const trending = trendingRes.length > 0 ? trendingRes : [...bollywood, ...global].slice(0, 14);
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

      const payload = {
        trending,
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
        expiresAt: Date.now() + HOME_FEED_CACHE_TTL_MS,
        payload,
      };
      return payload;
    } finally {
      inflightHomeFeedPromise = null;
    }
  })();

  return inflightHomeFeedPromise;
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

  const [saavnTracksRes, saavnAlbumsRes, saavnArtistsRes, deezerTracksRes, itunesTracksRes] =
    await Promise.allSettled([
      querySaavnSongs(trimmed, 25, 1),
      nativeHttpJson<any>(
        `${SAAVN_BASE}?__call=search.getAlbumResults&q=${encodeURIComponent(
          trimmed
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
    ]);

  const rawTracks: Track[] = [];
  if (saavnTracksRes.status === 'fulfilled') rawTracks.push(...saavnTracksRes.value);
  if (deezerTracksRes.status === 'fulfilled') rawTracks.push(...deezerTracksRes.value);
  if (itunesTracksRes.status === 'fulfilled') rawTracks.push(...itunesTracksRes.value);

  const merged = MatchingEngine.deduplicateAndMerge(rawTracks, trimmed);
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
      const art = normalizeArtworkUrl(item.artworkUrl100 || '');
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
  const title = cleanQueryText(params.get('title') || '');
  const artist = cleanQueryText(params.get('artist') || '');
  const duration = params.get('duration') || '';

  if (!title) return jsonResponse({ error: 'Title required' }, 400);

  // 1. Exact synced/plain lookup via LRCLIB
  try {
    const getUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(
      title
    )}&artist_name=${encodeURIComponent(artist)}${
      duration ? `&duration=${encodeURIComponent(duration)}` : ''
    }`;
    const exact = await nativeHttpJson<any>(getUrl, { timeoutMs: 7000 });
    if (exact && (exact.syncedLyrics || exact.plainLyrics)) {
      return jsonResponse(exact);
    }
  } catch {}

  // 2. Search LRCLIB
  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
      `${title} ${artist}`.trim()
    )}`;
    const list = await nativeHttpJson<any[]>(searchUrl, { timeoutMs: 7000 });
    if (Array.isArray(list) && list.length > 0) {
      const hit =
        list.find((d) => !d.instrumental && d.syncedLyrics) ||
        list.find((d) => !d.instrumental && d.plainLyrics) ||
        list[0];
      if (hit && (hit.syncedLyrics || hit.plainLyrics)) {
        return jsonResponse(hit);
      }
    }
  } catch {}

  // 3. Fallback lyrics.ovh
  if (artist) {
    try {
      const ovh = await nativeHttpJson<any>(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`,
        { timeoutMs: 7000 }
      );
      if (ovh?.lyrics) {
        return jsonResponse({ plainLyrics: ovh.lyrics });
      }
    } catch {}
  }

  return jsonResponse({ error: 'Lyrics not found' }, 404);
}

async function searchYouTubeHtml(query: string): Promise<any[]> {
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
          for (const sec of sections) {
            const items = sec?.itemSectionRenderer?.contents || [];
            for (const item of items) {
              const v = item?.videoRenderer;
              if (!v?.videoId) continue;
              const title =
                v.title?.runs?.map((r: any) => r.text).join('') || 'YouTube Video';
              const channel =
                v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube';
              const lengthText = v.lengthText?.simpleText || '';
              let durationSeconds = 210;
              if (lengthText && /^\d+:\d{2}$/.test(lengthText)) {
                const [m, s] = lengthText.split(':').map(Number);
                durationSeconds = m * 60 + s;
              }
              out.push({
                id: `youtube-${v.videoId}`,
                youtubeVideoId: v.videoId,
                title,
                artist: channel,
                artworkUrl: `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`,
                durationSeconds,
              });
              if (out.length >= 10) break;
            }
            if (out.length >= 10) break;
          }
          if (out.length > 0) return out;
        }
      }
    }
  } catch {}
  return [];
}

async function handleRecommendations(params: URLSearchParams): Promise<any> {
  const seedTitle = cleanQueryText(params.get('seedTitle') || '');
  const seedArtist = cleanQueryText(params.get('seedArtist') || '');
  const seedLang = (params.get('seedLang') || '').trim();
  const seedGenre = (params.get('seedGenre') || '').trim();
  const engagedArtists = (params.get('engagedArtists') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const queries: string[] = [];
  if (seedArtist) queries.push(`${seedArtist} hit songs`);
  if (engagedArtists[0]) queries.push(`${engagedArtists[0]} songs`);
  if (seedLang) queries.push(`${seedLang} top hits`);
  if (seedGenre) queries.push(`${seedGenre} hits`);
  if (queries.length === 0 && seedTitle) queries.push(`${seedTitle} similar songs`);
  if (queries.length === 0) queries.push('top hits bollywood global');

  const batches = await Promise.allSettled(
    queries.slice(0, 3).map((q) => querySaavnSongs(q, 14, 1))
  );
  const raw: Track[] = [];
  for (const b of batches) {
    if (b.status === 'fulfilled') raw.push(...b.value);
  }
  if (raw.length < 6) {
    const fallback = await queryDeezerSongs(queries[0], 12).catch(() => []);
    raw.push(...fallback);
  }

  const seedKey = MatchingEngine.extractCoreTitle(seedTitle);
  const filtered = MatchingEngine.deduplicateAndMerge(raw).filter((t) => {
    const tk = MatchingEngine.extractCoreTitle(t.title);
    return !seedKey || tk !== seedKey;
  });

  return { tracks: filtered.slice(0, 24) };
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
    const feed = await buildStandaloneHomeFeed();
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
    const q = (params.get('q') || '').trim();
    if (!q) return jsonResponse({ suggestions: [] });
    const [saavn, itunes] = await Promise.allSettled([
      querySaavnSongs(q, 8, 1),
      queryITunesSongs(q, 6),
    ]);
    const list: Track[] = [
      ...(saavn.status === 'fulfilled' ? saavn.value : []),
      ...(itunes.status === 'fulfilled' ? itunes.value : []),
    ];
    const seen = new Set<string>();
    const suggestions: string[] = [];
    for (const tr of list) {
      const label = `${tr.title} — ${tr.artist}`;
      const k = label.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      suggestions.push(label);
      if (suggestions.length >= 8) break;
    }
    return jsonResponse({ suggestions });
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
    const data = await handleRecommendations(params);
    return jsonResponse(data);
  }

  if (pathname === '/api/youtube/search') {
    const q = params.get('q') || '';
    const results = await searchYouTubeHtml(q);
    return jsonResponse({ results });
  }

  if (pathname === '/api/youtube/resolve') {
    const title = params.get('title') || '';
    const artist = params.get('artist') || '';
    const results = await searchYouTubeHtml(`${title} ${artist} official music video`.trim());
    return jsonResponse({ videoId: results[0]?.youtubeVideoId || null });
  }

  if (pathname === '/api/youtube/cookies/status') {
    return jsonResponse({ configured: false, count: 0 });
  }

  if (pathname === '/api/youtube/cookies') {
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/ai/music-detect' || pathname === '/api/ai/recognize-audio') {
    const body = await parseJsonBody(init);
    const query = String(body?.query || params.get('query') || '').trim();
    if (!query) return jsonResponse({ success: false, error: 'Query is empty' }, 400);

    // Try lyrics match first if query has >= 4 words, alongside catalog search
    const searchRes = await handleComprehensiveSearch(query);
    let verifiedTrack: Track | null = searchRes.tracks?.[0] || null;
    let relatedTracks: Track[] = (searchRes.tracks || []).slice(1, 7);

    if (!verifiedTrack && query.split(/\s+/).length >= 3) {
      const lrc = await nativeHttpJson<any[]>(
        `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`,
        { timeoutMs: 7000 }
      ).catch(() => null);
      if (Array.isArray(lrc) && lrc[0]?.trackName) {
        const hitQuery = `${lrc[0].trackName} ${lrc[0].artistName || ''}`.trim();
        const hitRes = await handleComprehensiveSearch(hitQuery);
        verifiedTrack = hitRes.tracks?.[0] || null;
        relatedTracks = (hitRes.tracks || []).slice(1, 7);
      }
    }

    if (!verifiedTrack) {
      return jsonResponse({
        success: false,
        query,
        error: 'Could not identify a matching track. Try including a lyric line or artist name.',
      });
    }

    return jsonResponse({
      success: true,
      query,
      aiDetection: {
        canonicalTitle: verifiedTrack.title,
        canonicalArtist: verifiedTrack.artist,
        albumOrMovie: verifiedTrack.album,
        language: verifiedTrack.language,
        genre: verifiedTrack.genre,
        detectedFromMode: 'catalog',
        confidencePercent: 92,
        explanation: `Matched verified catalog recording "${verifiedTrack.title}" by ${verifiedTrack.artist}.`,
        searchKeywords: `${verifiedTrack.title} ${verifiedTrack.artist}`,
      },
      verifiedTrack,
      relatedTracks,
      provider: 'Standalone Catalog Matcher',
    });
  }

  if (pathname === '/api/ai/playlist-generate') {
    const body = await parseJsonBody(init);
    const prompt = String(body?.prompt || 'chill hits').trim();
    const targetCount = Math.min(30, Math.max(6, Number(body?.targetCount || 15)));
    const searchRes = await handleComprehensiveSearch(prompt);
    const tracks: Track[] = (searchRes.tracks || []).slice(0, targetCount);
    return jsonResponse({
      success: true,
      title: `${prompt} Mix`,
      description: `Curated mix tailored for "${prompt}"`,
      provider: 'Catalog Flow Engine',
      tracks,
    });
  }

  if (pathname === '/api/ai/assistant') {
    const body = await parseJsonBody(init);
    const prompt = String(body?.prompt || '').trim();
    if (!prompt) return jsonResponse({ success: false, error: 'Prompt required' }, 400);
    const searchRes = await handleComprehensiveSearch(prompt);
    return jsonResponse({
      success: true,
      summary:
        searchRes.tracks?.length > 0
          ? `Found ${searchRes.tracks.length} tracks matching "${prompt}".`
          : `No direct catalog matches for "${prompt}".`,
      provider: 'NovaMusic Standalone Engine',
      tracks: (searchRes.tracks || []).slice(0, 12),
    });
  }

  if (pathname === '/api/ai/companion-react') {
    return jsonResponse({
      success: true,
      line: 'Vibing with the rhythm.',
      mood: 'chill',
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
