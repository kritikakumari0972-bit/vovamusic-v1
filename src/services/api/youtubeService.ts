import {
  extractPrimaryArtistForQuery,
  findVerifiedOfficialVideo,
  isDisallowedVideoTitle,
  isSafeMediaOrLinkUrl,
  isThirdPartyUnofficialChannel,
  isTrustedOfficialMusicChannel,
  isValidYouTubeVideoId,
  scoreOfficialVideoCandidate,
} from '../../utils/officialVideoMatcher';

export interface YouTubeVideoResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  duration?: string;
  durationSeconds?: number;
  viewCount?: number;
  isOfficial: boolean;
  publishedTimeText?: string;
}

export interface ResolveVideoOptions {
  durationSeconds?: number;
  album?: string;
}

function formatDuration(seconds?: number): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export class YouTubeService {
  private static readonly INVIDIOUS_INSTANCES = [
    'https://inv.nadeko.net/api/v1',
    'https://invidious.nerdvpn.de/api/v1',
    'https://vid.priv.au/api/v1',
  ];

  private static videoCache = new Map<string, string | null>();

  public static async searchVideo(query: string, artist?: string): Promise<YouTubeVideoResult[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const regHit = findVerifiedOfficialVideo(cleanQuery, artist);
    const merged: YouTubeVideoResult[] = [];
    const seen = new Set<string>();

    if (regHit && isValidYouTubeVideoId(regHit.videoId)) {
      merged.push({
        videoId: regHit.videoId,
        title: regHit.title,
        channelTitle: regHit.channel,
        thumbnailUrl: `https://i.ytimg.com/vi/${regHit.videoId}/hqdefault.jpg`,
        isOfficial: true,
      });
      seen.add(regHit.videoId);
    }

    // 1. Query high-precision backend YouTube search
    try {
      const searchQuery = `${cleanQuery} ${artist || ''}`.trim();
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(searchQuery)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results) && data.results.length > 0) {
          for (const item of data.results) {
            const vid = String(item?.youtubeVideoId || item?.id?.replace(/^youtube-/, '') || '').trim();
            if (!isValidYouTubeVideoId(vid) || seen.has(vid)) continue;
            const channel = String(item?.channel || item?.artist || 'YouTube').trim();
            const rawTitle = String(item?.rawTitle || item?.title || '').trim();
            if (!rawTitle || isThirdPartyUnofficialChannel(channel) || isDisallowedVideoTitle(rawTitle, cleanQuery)) {
              continue;
            }
            const rawThumb = String(item?.artworkUrl || '').trim();
            const thumb = isSafeMediaOrLinkUrl(rawThumb)
              ? rawThumb
              : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
            seen.add(vid);
            merged.push({
              videoId: vid,
              title: String(item?.title || rawTitle),
              channelTitle: channel,
              thumbnailUrl: thumb,
              duration: formatDuration(item?.durationSeconds),
              durationSeconds: typeof item?.durationSeconds === 'number' ? item.durationSeconds : undefined,
              viewCount: typeof item?.viewCount === 'number' ? item.viewCount : undefined,
              isOfficial: Boolean(item?.isOfficial),
              publishedTimeText: typeof item?.publishedTimeText === 'string' ? item.publishedTimeText : undefined,
            });
          }
          if (merged.length > 0) return merged.slice(0, 8);
        }
      }
    } catch {}

    if (merged.length > 0) return merged;

    // 2. Query public Invidious instances as secondary fallback (strictly filtered for official uploads)
    for (const base of this.INVIDIOUS_INSTANCES) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        const searchQuery = `${cleanQuery} ${extractPrimaryArtistForQuery(artist)} official music video`.trim();
        const url = `${base}/search?q=${encodeURIComponent(searchQuery)}&type=video`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);

        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const candidates: YouTubeVideoResult[] = [];
          for (const item of data) {
            const vid = String(item?.videoId || '').trim();
            if (!isValidYouTubeVideoId(vid) || seen.has(vid)) continue;
            if (item?.liveNow || item?.isUpcoming) continue;
            const channel = String(item?.author || '').trim();
            const title = String(item?.title || '').trim();
            const len = typeof item?.lengthSeconds === 'number' ? item.lengthSeconds : 0;
            const views = typeof item?.viewCount === 'number' ? item.viewCount : 0;
            if (!title || len < 60 || len > 900) continue;
            if (/-\s*topic$/i.test(channel) || isThirdPartyUnofficialChannel(channel)) continue;
            if (isDisallowedVideoTitle(title, cleanQuery)) continue;
            const isTrusted = isTrustedOfficialMusicChannel(channel);
            const isOfficial = Boolean(isTrusted || item?.authorVerified);
            if (!isOfficial) continue;

            const rawThumb = String(item?.videoThumbnails?.[0]?.url || '').trim();
            const thumb = isSafeMediaOrLinkUrl(rawThumb)
              ? rawThumb
              : `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
            seen.add(vid);
            candidates.push({
              videoId: vid,
              title,
              channelTitle: channel || 'YouTube',
              thumbnailUrl: thumb,
              duration: formatDuration(len),
              durationSeconds: len,
              viewCount: views,
              isOfficial,
              publishedTimeText: typeof item?.publishedText === 'string' ? item.publishedText : undefined,
            });
          }
          if (candidates.length > 0) {
            return candidates.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0)).slice(0, 8);
          }
        }
      } catch {
        // try next
      }
    }

    return [];
  }

  public static async resolveVideoId(
    title: string,
    artist?: string,
    opts?: ResolveVideoOptions
  ): Promise<string | null> {
    const cleanTitle = title.trim();
    if (!cleanTitle) return null;

    const durBucket =
      typeof opts?.durationSeconds === 'number' && opts.durationSeconds > 0
        ? Math.round(opts.durationSeconds / 30)
        : 0;
    const key = `v2:${cleanTitle}:::${artist || ''}:::${opts?.album || ''}:::${durBucket}`.toLowerCase();
    if (this.videoCache.has(key)) {
      return this.videoCache.get(key) ?? null;
    }

    // 1. Artist-verified registry check
    const regHit = findVerifiedOfficialVideo(cleanTitle, artist);
    if (regHit && isValidYouTubeVideoId(regHit.videoId)) {
      this.videoCache.set(key, regHit.videoId);
      return regHit.videoId;
    }

    // 2. Query backend high-precision scored resolver
    try {
      const params = new URLSearchParams({
        title: cleanTitle,
        artist: (artist || '').trim(),
      });
      if (opts?.album?.trim()) params.set('album', opts.album.trim());
      if (typeof opts?.durationSeconds === 'number' && opts.durationSeconds > 0) {
        params.set('duration', String(Math.round(opts.durationSeconds)));
      }
      const res = await fetch(`/api/youtube/resolve?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (isValidYouTubeVideoId(data?.videoId)) {
          this.videoCache.set(key, data.videoId);
          return data.videoId;
        }
      }
    } catch {
      // fall through to client search fallback
    }

    // 3. Live search fallback (strict official scoring, NEVER blind results[0])
    try {
      const results = await this.searchVideo(cleanTitle, artist);
      let bestId: string | null = null;
      let bestScore = -1;
      for (const r of results) {
        const evaluated = scoreOfficialVideoCandidate(
          {
            videoId: r.videoId,
            rawTitle: r.title,
            title: r.title,
            channelTitle: r.channelTitle,
            durationSeconds: r.durationSeconds,
            viewCount: r.viewCount,
            isVerified: r.isOfficial,
            publishedTimeText: r.publishedTimeText,
          },
          {
            title: cleanTitle,
            artist,
            album: opts?.album,
            durationSeconds: opts?.durationSeconds,
          }
        );
        if (evaluated.score > bestScore) {
          bestScore = evaluated.score;
          bestId = r.videoId;
        }
      }
      if (bestId && bestScore >= 420 && isValidYouTubeVideoId(bestId)) {
        this.videoCache.set(key, bestId);
        return bestId;
      }
    } catch {
      //
    }

    this.videoCache.set(key, null);
    return null;
  }

  public static getEmbedUrl(videoIdOrQuery: string, isQuery = false, autoplay = true): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://localhost:3000';
    const baseParams = `autoplay=${autoplay ? 1 : 0}&controls=0&disablekb=1&fs=0&enablejsapi=1&origin=${encodeURIComponent(origin)}&rel=0&cc_load_policy=0&iv_load_policy=3&hl=en&playsinline=1`;
    if (isQuery) {
      return `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(`${videoIdOrQuery} official music video`)}&${baseParams}`;
    }
    const safeId = isValidYouTubeVideoId(videoIdOrQuery) ? videoIdOrQuery.trim() : '';
    if (!safeId) return 'about:blank';
    return `https://www.youtube-nocookie.com/embed/${safeId}?${baseParams}`;
  }
}
