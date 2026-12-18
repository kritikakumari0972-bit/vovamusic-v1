export type MusicSource = 'audius' | 'itunes' | 'saavn' | 'openmusic' | 'youtube' | 'deezer' | 'stream' | 'local';

export type PlaybackType = 'full' | 'preview' | 'video' | 'downloaded' | 'local';

export interface PlaybackSource {
  provider: MusicSource;
  providerTrackId: string;
  streamUrl?: string;
  videoUrl?: string;
  youtubeId?: string;
  quality?: string;
  format?: 'mp3' | 'm4a' | 'flac' | 'wav' | 'ogg' | 'opus' | 'aac' | 'alac' | 'wma' | 'aiff' | 'mp4' | 'stream';
  isFullTrack: boolean;
  isDownloadable: boolean;
  downloadUrl?: string;
  fileSizeBytes?: number;
}

export interface TrackAudioSpecs {
  format?: string;
  codec?: string;
  bitrateKbps?: number;
  sampleRateHz?: number;
  bitDepth?: number;
  channels?: number;
  fileSizeBytes?: number;
  isLossless?: boolean;
  isMeasuredFromHeader?: boolean;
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
  trackNumber?: number;
  bpm?: number;
  musicalKey?: string;
  mood?: string;
  rating?: number;
  addedAt?: number;
  folderName?: string;
  isLocalFile?: boolean;
  customArtworkUrl?: string;
  audioSpecs?: TrackAudioSpecs;
  recommendationReason?: string;
  recommendationSource?: 'graph' | 'related_artist' | 'ai' | 'vibe' | 'taste' | 'album';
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

export type SmartPlaylistRuleField =
  | 'title'
  | 'artist'
  | 'album'
  | 'genre'
  | 'year'
  | 'bpm'
  | 'durationSeconds'
  | 'playCount'
  | 'favorite'
  | 'format'
  | 'rating';

export type SmartPlaylistOperator =
  | 'contains'
  | 'equals'
  | 'startsWith'
  | 'gt'
  | 'lt'
  | 'isTrue'
  | 'isFalse';

export interface SmartPlaylistRule {
  id: string;
  field: SmartPlaylistRuleField;
  operator: SmartPlaylistOperator;
  value: string;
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
  folderName?: string;
  isSmart?: boolean;
  smartMatch?: 'all' | 'any';
  smartRules?: SmartPlaylistRule[];
  smartLimit?: number;
}

export interface LyricWord {
  timeMs: number;
  endMs?: number;
  text: string;
}

export interface LyricLine {
  timeMs: number;
  text: string;
  words?: LyricWord[];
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
  sha256?: string;
  verifiedIntegrity?: boolean;
  folderName?: string;
  audioSpecs?: TrackAudioSpecs;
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
