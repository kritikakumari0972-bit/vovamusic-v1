import { LyricsData, LyricLine } from '../../types/music';
import { dbService } from '../storage/indexedDbService';
import { parseEnhancedLrcWords } from '../../utils/lyricsEngine';
import {
  extractCleanTitleAndArtists,
  sanitizeLyricsText,
  selectBestLyricsCandidate,
} from '../../utils/lyricsMatcher';

const WATERMARK_LINE_REGEX = /(?:lyrics?\s*(?:powered|provided|licensed)\s*by|musixmatch|lrclib|genius\.com|azlyrics|lyricsmint|all\s*rights\s*reserved|www\.[a-z0-9.-]+\.[a-z]{2,})/i;

const memoryLyricsCache = new Map<string, LyricsData>();

export class LyricsService {
  public static getMemoryCached(trackId: string): LyricsData | null {
    return memoryLyricsCache.get(trackId) ?? null;
  }

  private static setMemoryCached(trackId: string, data: LyricsData): void {
    if (memoryLyricsCache.size >= 60) {
      const oldest = memoryLyricsCache.keys().next().value;
      if (oldest) memoryLyricsCache.delete(oldest);
    }
    memoryLyricsCache.set(trackId, data);
  }

  private static cleanText(raw: string): string {
    return sanitizeLyricsText(raw);
  }

  private static isCachedTimelineValid(cached: LyricsData, durationSeconds?: number): boolean {
    if (!durationSeconds || durationSeconds < 30 || !cached.synced || cached.lines.length === 0) {
      return true;
    }
    const lastLineMs = cached.lines[cached.lines.length - 1]?.timeMs ?? 0;
    // Reject stale cached lyrics that belong to an extended mix or much longer version
    return lastLineMs <= (durationSeconds + 40) * 1000;
  }

  private static parseLrc(lrcText: string): LyricLine[] {
    const lines = lrcText.split('\n');
    const result: LyricLine[] = [];
    const timeRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const inlineWordTagRegex = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;
    const metaTagRegex = /^\[(?:ti|ar|al|au|by|length|re|ve|id):.*\]$/i;
    let offsetMs = 0;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const offsetMatch = trimmed.match(/^\[offset:([+-]?\d+)\]$/i);
      if (offsetMatch) {
        offsetMs = parseInt(offsetMatch[1], 10) || 0;
        continue;
      }
      if (metaTagRegex.test(trimmed)) continue;

      const cleanedText = trimmed
        .replace(timeRegex, '')
        .replace(inlineWordTagRegex, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (cleanedText && WATERMARK_LINE_REGEX.test(cleanedText)) continue;

      let match: RegExpExecArray | null;
      timeRegex.lastIndex = 0;
      while ((match = timeRegex.exec(trimmed)) !== null) {
        const minutes = parseInt(match[1], 10);
        const seconds = parseInt(match[2], 10);
        const rawFrac = match[3] || '0';
        const fraction =
          rawFrac.length === 1
            ? parseInt(rawFrac, 10) * 100
            : rawFrac.length === 2
            ? parseInt(rawFrac, 10) * 10
            : parseInt(rawFrac.slice(0, 3), 10);
        const timeMs = Math.max(0, minutes * 60000 + seconds * 1000 + fraction + offsetMs);
        const words = parseEnhancedLrcWords(trimmed, timeMs, offsetMs);

        result.push({
          timeMs,
          text: cleanedText || '♪ ♪ ♪',
          ...(words ? { words } : {}),
        });
      }
    }

    const sorted = result.sort((a, b) => a.timeMs - b.timeMs);
    const deduped: LyricLine[] = [];
    for (const item of sorted) {
      const prev = deduped[deduped.length - 1];
      if (prev && Math.abs(prev.timeMs - item.timeMs) < 120) {
        if (prev.text === '♪ ♪ ♪' && item.text !== '♪ ♪ ♪') {
          deduped[deduped.length - 1] = item;
        }
        continue;
      }
      if (prev && prev.text === '♪ ♪ ♪' && item.text === '♪ ♪ ♪') {
        continue;
      }
      deduped.push(item);
    }
    return deduped;
  }

  public static async getLyrics(
    trackId: string,
    trackTitle: string,
    artistName: string,
    durationSeconds?: number,
    options?: { forceRefresh?: boolean; signal?: AbortSignal }
  ): Promise<LyricsData | null> {
    if (!options?.forceRefresh) {
      const memCached = memoryLyricsCache.get(trackId);
      if (memCached && this.isCachedTimelineValid(memCached, durationSeconds)) return memCached;

      const cached = await dbService.getCachedLyrics(trackId);
      const isLegacyPseudoSync = Boolean(cached?.provider && /lyrics\.ovh/i.test(cached.provider));
      if (cached && !isLegacyPseudoSync && this.isCachedTimelineValid(cached, durationSeconds)) {
        const sanitized: LyricsData = {
          ...cached,
          lines: cached.lines
            .filter((l) => !WATERMARK_LINE_REGEX.test(l.text))
            .map((l) => ({
              ...l,
              text: l.text.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '').trim() || '♪ ♪ ♪',
            })),
          plainLyrics: cached.plainLyrics ? this.cleanText(cached.plainLyrics) : undefined,
          provider: '',
        };
        this.setMemoryCached(trackId, sanitized);
        return sanitized;
      }
    }

    const { cleanTitle, baseTitleNoVariants, primaryArtist, artistSearchQueries } =
      extractCleanTitleAndArtists(trackTitle, artistName);
    const lookupTitle = cleanTitle || trackTitle.trim();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7500);
    const onExternalAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const durParam = durationSeconds && durationSeconds > 0 ? `&duration=${Math.round(durationSeconds)}` : '';
      // Pass full artist credits so backend/APK can match primary vocalist or featured singers
      const backendUrl = `/api/lyrics?title=${encodeURIComponent(lookupTitle)}&artist=${encodeURIComponent(artistName || primaryArtist)}${durParam}`;
      const res = await fetch(backendUrl, { signal: controller.signal });

      let data: any = null;
      if (res.ok) {
        data = await res.json();
      } else {
        const candidates: any[] = [];
        const queries = [
          `https://lrclib.net/api/search?q=${encodeURIComponent(`${lookupTitle} ${primaryArtist}`.trim())}`,
        ];
        if (artistSearchQueries[1]) {
          queries.push(
            `https://lrclib.net/api/search?q=${encodeURIComponent(`${baseTitleNoVariants} ${artistSearchQueries[1]}`.trim())}`
          );
        }
        const results = await Promise.allSettled(
          queries.map((u) => fetch(u, { signal: controller.signal }).then((r) => (r.ok ? r.json() : null)))
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) {
            candidates.push(...r.value);
          }
        }
        const picked = selectBestLyricsCandidate(candidates, trackTitle, artistName, durationSeconds);
        data = (picked.synced ?? picked.plain)?.candidate ?? null;
      }

      if (!data) return null;

      const hasSynced = Boolean(data.syncedLyrics && String(data.syncedLyrics).length > 20);
      const lines = hasSynced ? this.parseLrc(data.syncedLyrics) : [];
      const plain = data.plainLyrics ? this.cleanText(data.plainLyrics) : undefined;

      if (lines.length === 0 && !plain) return null;

      const lyricsData: LyricsData = {
        trackId,
        title: trackTitle,
        artist: artistName,
        synced: hasSynced && lines.length > 0,
        lines,
        plainLyrics: plain,
        provider: '',
      };

      this.setMemoryCached(trackId, lyricsData);
      await dbService.saveCachedLyrics(trackId, lyricsData);
      return lyricsData;
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('Lyrics fetch failed:', err);
      }
      return null;
    } finally {
      clearTimeout(timeoutId);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

