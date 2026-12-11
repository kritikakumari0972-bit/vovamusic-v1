import { Track, Artist, Album, PlaybackSource, MusicSource } from '../../types/music';
import { normalizeArtworkUrl } from '../../utils/artworkHelper';

export class TrackNormalizer {
  /**
   * Normalize text fields
   */
  public static cleanText(text: string | null | undefined): string {
    if (!text) return '';
    return text
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
  }

  /**
   * Create canonical track object
   */
  public static createTrack(params: {
    id: string;
    title: string;
    artist: string;
    artistId?: string;
    album?: string;
    albumId?: string;
    durationSeconds: number;
    artworkUrl: string;
    highResArtworkUrl?: string;
    releaseDate?: string;
    genre?: string;
    language?: string;
    isrc?: string;
    primarySource: MusicSource;
    availableSources: PlaybackSource[];
    playbackType: 'full' | 'preview' | 'video' | 'downloaded';
    hasOfficialVideo?: boolean;
    youtubeVideoId?: string;
    videoUrl?: string;
    explicit?: boolean;
    playCount?: number;
    rank?: number;
  }): Track {
    const cleanTitle = this.cleanText(params.title);
    const cleanArtist = this.cleanText(params.artist);
    const cleanAlbum = params.album ? this.cleanText(params.album) : undefined;
    const cleanArtwork = normalizeArtworkUrl(params.artworkUrl);
    const cleanHighRes = normalizeArtworkUrl(params.highResArtworkUrl) || cleanArtwork;

    return {
      id: params.id,
      title: cleanTitle || 'Untitled Track',
      artist: cleanArtist || 'Unknown Artist',
      artistId: params.artistId,
      album: cleanAlbum,
      albumId: params.albumId,
      durationSeconds: Math.max(15, params.durationSeconds || 180),
      artworkUrl: cleanArtwork,
      highResArtworkUrl: cleanHighRes,
      releaseDate: params.releaseDate,
      genre: params.genre || 'Music',
      language: params.language,
      isrc: params.isrc,
      primarySource: params.primarySource,
      availableSources: params.availableSources.length > 0 ? params.availableSources : [],
      playbackType: params.playbackType,
      hasOfficialVideo: params.hasOfficialVideo ?? true,
      youtubeVideoId: params.youtubeVideoId,
      videoUrl: params.videoUrl,
      explicit: params.explicit,
      playCount: params.playCount,
      rank: params.rank,
    };
  }

  /**
   * Create canonical artist object
   */
  public static createArtist(params: {
    id: string;
    name: string;
    imageUrl: string;
    genre?: string;
    fanCount?: number;
    totalAlbums?: number;
  }): Artist {
    return {
      id: params.id,
      name: this.cleanText(params.name),
      imageUrl: normalizeArtworkUrl(params.imageUrl),
      genre: params.genre || 'Popular Artist',
      fanCount: params.fanCount,
      totalAlbums: params.totalAlbums,
      verified: true,
    };
  }

  /**
   * Create canonical album object
   */
  public static createAlbum(params: {
    id: string;
    title: string;
    artist: string;
    artistId?: string;
    artworkUrl: string;
    highResArtworkUrl?: string;
    releaseDate?: string;
    totalTracks?: number;
    genre?: string;
  }): Album {
    const cleanArtwork = normalizeArtworkUrl(params.artworkUrl);
    const cleanHighRes = normalizeArtworkUrl(params.highResArtworkUrl) || cleanArtwork;
    return {
      id: params.id,
      title: this.cleanText(params.title),
      artist: this.cleanText(params.artist),
      artistId: params.artistId,
      artworkUrl: cleanArtwork,
      highResArtworkUrl: cleanHighRes,
      releaseDate: params.releaseDate || '',
      totalTracks: params.totalTracks || 1,
      genre: params.genre || 'Music',
    };
  }
}
