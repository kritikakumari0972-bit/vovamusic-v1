import CryptoJS from 'crypto-js';
import { Track, PlaybackSource } from '../../types/music';
import { TrackNormalizer } from './trackNormalizer';
import {
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';

const DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

export class SaavnAdapter {
  private static decryptMediaUrl(encryptedBase64: string): string {
    try {
      const decrypted = CryptoJS.DES.decrypt(
        encryptedBase64,
        DES_KEY,
        {
          mode: CryptoJS.mode.ECB,
          padding: CryptoJS.pad.Pkcs7,
        }
      );
      const url = decrypted.toString(CryptoJS.enc.Utf8);
      if (url && url.startsWith('http')) {
        // Upgrade from 96kbps to 320kbps master quality
        return url.replace('_96.mp4', '_320.mp4');
      }
      return url;
    } catch (e) {
      console.warn('Saavn media decryption error:', e);
      return '';
    }
  }

  public static async search(query: string, limit = 25): Promise<Track[]> {
    if (!query.trim()) return [];

    // First try backend proxy (to avoid any browser CORS issues)
    try {
      const backendUrl = `/api/saavn/search?q=${encodeURIComponent(query)}&limit=${limit}`;
      const res = await fetch(backendUrl);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
          return data.tracks;
        }
      }
    } catch {}

    // Direct browser fetch fallback
    try {
      const directUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&q=${encodeURIComponent(query)}&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=1`;
      const res = await fetch(directUrl);
      if (res.ok) {
        const data = await res.json();
        const results = data?.results || [];
        const qLower = query.toLowerCase();
        if (Array.isArray(results)) {
          return results
            .filter((item: any) => {
              if (!item || !item.id || !item.title) return false;
              const dur = parseInt(item.more_info?.duration || '210', 10);
              if (dur < 75) return false;
              const tLower = String(item.title).toLowerCase();
              const junk = ['nightcore', 'techno', 'sped up', 'speed up', 'karaoke', 'instrumental', 'tribute', 'slowed', 'reverb', 'lofi', 'lo-fi', '8d', 'cover'];
              return !junk.some((j) => !qLower.includes(j) && tLower.includes(j));
            })
            .map((item: any) => this.mapSaavnItem(item))
            .sort((a, b) => {
              const aComp = isPlaylistOrCompilationAlbum(a.album, a.artist, a.title, query) ? 1 : 0;
              const bComp = isPlaylistOrCompilationAlbum(b.album, b.artist, b.title, query) ? 1 : 0;
              return aComp - bComp;
            });
        }
      }
    } catch (err) {
      console.warn('Direct Saavn search failed:', err);
    }

    return [];
  }

  public static mapSaavnItem(item: any): Track {
    const title = TrackNormalizer.cleanText(item.title);
    const subtitle = item.subtitle ? TrackNormalizer.cleanText(item.subtitle) : '';

    // Extract primary artist and movie/album without ever leaking song title or corporate label as artist
    let artist = '';
    let album = item.more_info?.album ? TrackNormalizer.cleanText(item.more_info.album) : undefined;
    const isCorpOrJunk = (s: string) =>
      /^(?:super cassettes|t[\s-]?series|sony music|zee music|saregama|tips|yrf|speed records|various artists?|unknown artist)$/i.test(s.trim()) ||
      /\b(?:private limited|pvt\.?\s*ltd\.?)\b/i.test(s);

    const primaryArtists = Array.isArray(item.more_info?.artistMap?.primary_artists)
      ? item.more_info.artistMap.primary_artists
          .map((a: any) => TrackNormalizer.cleanText(a?.name || ''))
          .filter((n: string) => n && !isCorpOrJunk(n))
      : [];

    if (primaryArtists.length > 0) {
      artist = primaryArtists.join(', ');
    } else if (Array.isArray(item.more_info?.artistMap?.artists) && item.more_info.artistMap.artists.length > 0) {
      const singerNames = item.more_info.artistMap.artists
        .filter((a: any) => !a?.role || /^(?:singer|primary_artists?|featured_artists?|music|vocals?)$/i.test(String(a.role)))
        .map((a: any) => TrackNormalizer.cleanText(a?.name || ''))
        .filter((n: string) => n && !isCorpOrJunk(n) && n.toLowerCase() !== title.toLowerCase());
      if (singerNames.length > 0) artist = Array.from(new Set(singerNames)).slice(0, 3).join(', ');
    }

    if (!artist && item.more_info?.singers) {
      artist = TrackNormalizer.cleanText(item.more_info.singers);
    }

    if (!artist && subtitle && subtitle.includes(' - ')) {
      const parts = subtitle.split(' - ').map((p) => p.trim()).filter(Boolean);
      const p0Lower = (parts[0] || '').toLowerCase();
      const titleLower = title.toLowerCase();
      if (parts[0] && p0Lower !== titleLower && !p0Lower.startsWith(titleLower) && !isCorpOrJunk(parts[0])) {
        artist = parts[0];
        if (parts[1] && !album) album = parts[1];
      } else if (parts[1] && parts[1].toLowerCase() !== titleLower && !/^(?:single|ep|album)$/i.test(parts[1]) && !isCorpOrJunk(parts[1])) {
        artist = parts[1];
      }
    }

    if (!artist && item.more_info?.music && !isCorpOrJunk(item.more_info.music)) {
      artist = TrackNormalizer.cleanText(item.more_info.music);
    }

    if (!artist || artist.toLowerCase() === title.toLowerCase()) {
      artist = 'Unknown Artist';
    }

    // High quality 500x500 image, rejecting playlist/compilation banner graphics
    const rawArtwork = normalizeArtworkUrl(item.image);
    const artwork =
      isPlaylistOrCompilationAlbum(album, artist, title) || isCompilationArtworkUrl(item.image)
        ? ''
        : rawArtwork;

    const directUrl = item.more_info?.encrypted_media_url
      ? this.decryptMediaUrl(item.more_info.encrypted_media_url)
      : '';

    const durationSeconds = item.more_info?.duration
      ? parseInt(item.more_info.duration, 10)
      : 210;

    const streamPath = `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}${directUrl ? `&streamUrl=${encodeURIComponent(directUrl)}` : ''}`;
    const source: PlaybackSource = {
      provider: 'saavn',
      providerTrackId: String(item.id),
      streamUrl: streamPath,
      quality: 'Original Master',
      format: 'mp3',
      isFullTrack: true,
      isDownloadable: true,
      downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&saavnId=${encodeURIComponent(String(item.id))}`,
    };

    return TrackNormalizer.createTrack({
      id: `saavn-${item.id}`,
      title,
      artist,
      album,
      durationSeconds,
      artworkUrl: artwork,
      highResArtworkUrl: artwork,
      releaseDate: item.year ? String(item.year) : undefined,
      genre: item.language ? item.language.toUpperCase() : 'Indian Music',
      language: item.language,
      primarySource: 'saavn',
      availableSources: [source],
      playbackType: 'full',
      playCount: item.play_count ? parseInt(item.play_count, 10) : undefined,
      hasOfficialVideo: true,
    });
  }
}
