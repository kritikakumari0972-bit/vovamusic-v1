import { LyricsData, LyricLine } from '../../types/music';
import { dbService } from '../storage/indexedDbService';
import { parseEnhancedLrcWords } from '../../utils/lyricsEngine';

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
    if (!raw) return '';
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/^paroles de la chanson\b[^\n]*\n+/i, '')
      .replace(/^.*(?:lyrics?\s*(?:powered|provided|licensed)\s*by|copyright\s*©|all\s*rights\s*reserved|www\.[a-z0-9.-]+\.[a-z]{2,}|azlyrics|genius\.com|musixmatch|lyricsmint).*$/gim, '')
      .replace(/\byou might also like\b/gi, '')
      .replace(/\d*Embed$/gim, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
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
    // Deduplicate identical-timestamp lines & repeated consecutive empty spacers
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
      if (memCached) return memCached;

      const cached = await dbService.getCachedLyrics(trackId);
      // Skip legacy pseudo-synced Lyrics.ovh cache entries so real synced LRC can load
      const isLegacyPseudoSync = Boolean(cached?.provider && /lyrics\.ovh/i.test(cached.provider));
      if (cached && !isLegacyPseudoSync) {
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

    const cleanTitle = (
      trackTitle
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*\[[^\]]*\]/g, '')
        .replace(/\s*-\s*from\s+["']?[^"']+["']?/gi, '')
        .trim() || trackTitle.trim()
    );
    const cleanArtist = artistName.split(',')[0].split('&')[0].trim();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);
    const onExternalAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const durParam = durationSeconds ? `&duration=${Math.round(durationSeconds)}` : '';
      const backendUrl = `/api/lyrics?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}${durParam}`;
      const res = await fetch(backendUrl, { signal: controller.signal });

      let data: any = null;
      if (res.ok) {
        data = await res.json();
      } else {
        const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`;
        const searchRes = await fetch(searchUrl, { signal: controller.signal });
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          if (Array.isArray(searchData) && searchData.length > 0) {
            data =
              searchData.find((d: any) => !d.instrumental && d.syncedLyrics) ||
              searchData.find((d: any) => !d.instrumental && d.plainLyrics) ||
              searchData[0];
          }
        }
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
