import { Track, PlaybackSource } from '../../types/music';
import { TrackNormalizer } from './trackNormalizer';
import { normalizeArtworkUrl } from '../../utils/artworkHelper';

const AUDIUS_APP_NAME = 'novamusic';
const AUDIUS_BASE = 'https://discoveryprovider.audius.co/v1';

export class AudiusAdapter {
  private static async fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(id);
      return res;
    } catch (err) {
      clearTimeout(id);
      throw err;
    }
  }

  public static async search(query: string, limit = 20): Promise<Track[]> {
    try {
      const url = `${AUDIUS_BASE}/tracks/search?query=${encodeURIComponent(query)}&limit=${limit}&app_name=${AUDIUS_APP_NAME}`;
      const response = await this.fetchWithTimeout(url);
      if (!response.ok) return [];

      const data = await response.json();
      if (!data?.data || !Array.isArray(data.data)) return [];

      return data.data
        .filter((item: any) => item && item.id && item.title)
        .map((item: any) => this.mapAudiusTrack(item));
    } catch (error) {
      console.warn('Audius search error:', error);
      return [];
    }
  }

  public static async getTrending(limit = 25, genre?: string): Promise<Track[]> {
    try {
      let url = `${AUDIUS_BASE}/tracks/trending?limit=${limit}&app_name=${AUDIUS_APP_NAME}`;
      if (genre) {
        url += `&genre=${encodeURIComponent(genre)}`;
      }
      const response = await this.fetchWithTimeout(url);
      if (!response.ok) return [];

      const data = await response.json();
      if (!data?.data || !Array.isArray(data.data)) return [];

      return data.data
        .filter((item: any) => item && item.id && item.title)
        .map((item: any) => this.mapAudiusTrack(item));
    } catch (error) {
      console.warn('Audius trending error:', error);
      return [];
    }
  }

  private static mapAudiusTrack(item: any): Track {
    const streamUrl = `${AUDIUS_BASE}/tracks/${item.id}/stream?app_name=${AUDIUS_APP_NAME}`;
    const artwork = normalizeArtworkUrl(
      item.artwork
        ? item.artwork['1000x1000'] || item.artwork['480x480'] || item.artwork['150x150']
        : ''
    );
    const highResArtwork = normalizeArtworkUrl(item.artwork?.['1000x1000']) || artwork;

    const duration = typeof item.duration === 'number' ? Math.round(item.duration) : 180;
    const isDownloadable = Boolean(item.downloadable || item.is_downloadable);

    const source: PlaybackSource = {
      provider: 'audius',
      providerTrackId: String(item.id),
      streamUrl,
      quality: 'Original Master',
      format: 'mp3',
      isFullTrack: true,
      isDownloadable,
      downloadUrl: isDownloadable ? streamUrl : undefined,
    };

    return TrackNormalizer.createTrack({
      id: `audius-${item.id}`,
      title: item.title || 'Untitled Track',
      artist: item.user?.name || item.user?.handle || 'Audius Artist',
      artistId: item.user?.id ? `audius-user-${item.user.id}` : undefined,
      durationSeconds: duration,
      artworkUrl: artwork,
      highResArtworkUrl: highResArtwork,
      releaseDate: item.release_date || (item.created_at ? item.created_at.slice(0, 10) : undefined),
      genre: item.genre || 'Electronic',
      primarySource: 'audius',
      availableSources: [source],
      playbackType: 'full',
      playCount: item.play_count,
    });
  }
}
