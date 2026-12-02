export type MusicSource = 'audius' | 'itunes' | 'saavn' | 'openmusic' | 'youtube' | 'deezer' | 'stream';

export type PlaybackType = 'full' | 'preview' | 'video' | 'downloaded';

export interface PlaybackSource {
  provider: MusicSource;
  providerTrackId: string;
  streamUrl?: string;
  videoUrl?: string;
  youtubeId?: string;
  quality?: string;
  format?: 'mp3' | 'm4a' | 'flac' | 'mp4' | 'stream';
  isFullTrack: boolean;
  isDownloadable: boolean;
  downloadUrl?: string;
  fileSizeBytes?: number;
}

export interface Track {
  id: string; // unique ID across sources e.g. audius-123 or saavn-456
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
  playbackType: PlaybackType;
  lyricsAvailable?: boolean;
  hasOfficialVideo?: boolean;
  youtubeVideoId?: string;
  videoUrl?: string;
  explicit?: boolean;
  playCount?: number;
  views?: string;
  rank?: number;
}

export interface Artist {
  id: string;
  name: string;
  imageUrl: string;
  bio?: string;
  genre?: string;
  followersCount?: number;
  fanCount?: number;
  totalAlbums?: number;
  matchedTrackCount?: number;
  verified?: boolean;
  topTracks?: Track[];
  albums?: Album[];
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  artworkUrl: string;
  highResArtworkUrl?: string;
  releaseDate: string;
  totalTracks: number;
  tracks?: Track[];
  genre?: string;
}

export interface Playlist {
  id: string;
  title: string;
  description?: string;
  coverUrl?: string;
  createdAt: number;
  updatedAt: number;
  trackIds: string[];
  tracks?: Track[];
  isCustom?: boolean;
  genre?: string;
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsData {
  trackId: string;
  title: string;
  artist: string;
  synced: boolean;
  lines: LyricLine[];
  plainLyrics?: string;
  provider: string;
}

export interface DownloadedItem {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string;
  blob: Blob;
  mimeType: string;
  fileSizeBytes: number;
  downloadedAt: number;
  durationSeconds: number;
  isVideo: boolean;
  quality: string; // e.g. "Full HD 1080p", "320kbps MP3"
  sourceProvider: MusicSource;
}

export interface SearchIntent {
  rawQuery: string;
  cleanQuery: string;
  mood?: string;
  genre?: string;
  language?: string;
  targetType?: 'song' | 'playlist' | 'artist' | 'album' | 'video' | 'bhajan' | 'party';
  artistName?: string;
  trackName?: string;
  albumName?: string;
  isDevotional?: boolean;
  isParty?: boolean;
  isSad?: boolean;
  isRomantic?: boolean;
  wantsOfficialVideo?: boolean;
  wantsFullTrackOnly?: boolean;
  isArtistQuery?: boolean;
  isCategorySearch?: boolean;
  detectedPrimaryArtist?: Artist;
  correctedQuery?: string;
  suggestions?: string[];
}

export type RepeatMode = 'off' | 'all' | 'one';
