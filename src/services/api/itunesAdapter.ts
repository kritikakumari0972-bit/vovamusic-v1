import { Track, PlaybackSource } from '../../types/music';
import { TrackNormalizer } from './trackNormalizer';
import {
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';

export class ITunesAdapter {
  private static async fetchWithTimeout(url: string, timeoutMs = 7000): Promise<Response> {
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

  public static async search(query: string, limit = 35): Promise<Track[]> {
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=${limit}`;
      const response = await this.fetchWithTimeout(url);
      if (!response.ok) return [];

      const data = await response.json();
      if (!data?.results || !Array.isArray(data.results)) return [];

      return data.results
        .filter((item: any) => item && item.trackId && item.trackName)
        .map((item: any) => this.mapITunesTrack(item))
        .sort((a: Track, b: Track) => {
          const aComp = isPlaylistOrCompilationAlbum(a.album, a.artist, a.title, query) ? 1 : 0;
          const bComp = isPlaylistOrCompilationAlbum(b.album, b.artist, b.title, query) ? 1 : 0;
          return aComp - bComp;
        });
    } catch (error) {
      console.warn('iTunes search error:', error);
      return [];
    }
  }

  public static async getArtistTracks(artistName: string, limit = 25): Promise<Track[]> {
    return this.search(artistName, limit);
  }

  private static mapITunesTrack(item: any): Track {
    const rawArt = normalizeArtworkUrl(item.artworkUrl100 || '');
    const artwork100 =
      isPlaylistOrCompilationAlbum(item.collectionName, item.artistName, item.trackName) ||
      isCompilationArtworkUrl(item.artworkUrl100)
        ? ''
        : rawArt;
    const highRes = artwork100;
    const duration = item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210;

    const fullStreamUrl = `/api/stream/audio?title=${encodeURIComponent(item.trackName || '')}&artist=${encodeURIComponent(item.artistName || '')}`;
    const fullDownloadUrl = `/api/download?type=audio&title=${encodeURIComponent(item.trackName || '')}&artist=${encodeURIComponent(item.artistName || '')}`;

    const sources: PlaybackSource[] = [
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
      title: item.trackName || 'Untitled Track',
      artist: item.artistName || 'Unknown Artist',
      artistId: item.artistId ? `itunes-artist-${item.artistId}` : undefined,
      album: item.collectionName,
      albumId: item.collectionId ? `itunes-album-${item.collectionId}` : undefined,
      durationSeconds: duration,
      artworkUrl: artwork100,
      highResArtworkUrl: highRes,
      releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : undefined,
      genre: item.primaryGenreName || 'Pop',
      isrc: item.isrc,
      primarySource: 'itunes',
      availableSources: sources,
      playbackType: 'full',
      hasOfficialVideo: true,
      explicit: item.trackExplicitness === 'explicit',
    });
  }
}
