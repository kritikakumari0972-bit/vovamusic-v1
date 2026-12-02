import CryptoJS from 'crypto-js';
import { Track, PlaybackSource } from '../../types/music';
import { TrackNormalizer } from './trackNormalizer';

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
            .map((item: any) => this.mapSaavnItem(item));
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

    // Extract primary artist and movie/album with full singer names
    let artist = 'Unknown Artist';
    let album = item.more_info?.album || undefined;

    if (Array.isArray(item.more_info?.artistMap?.primary_artists) && item.more_info.artistMap.primary_artists.length > 0) {
      artist = item.more_info.artistMap.primary_artists.map((a: any) => a.name).join(', ');
    } else if (subtitle && subtitle.includes(' - ')) {
      const parts = subtitle.split(' - ');
      artist = parts[0].trim();
      if (parts[1] && !album) {
        album = parts[1].trim();
      }
    } else if (item.more_info?.music) {
      artist = TrackNormalizer.cleanText(item.more_info.music);
    } else if (subtitle) {
      artist = subtitle.trim();
    }

    // High quality 500x500 image
    const artwork = item.image ? String(item.image).replace('150x150', '500x500').replace('50x50', '500x500') : '/icon.svg';

    // Keep decrypted URL available only as secondary fallback; route playback via verified backend master resolver
    if (item.more_info?.encrypted_media_url) {
      this.decryptMediaUrl(item.more_info.encrypted_media_url);
    }

    const durationSeconds = item.more_info?.duration
      ? parseInt(item.more_info.duration, 10)
      : 210;

    const source: PlaybackSource = {
      provider: 'saavn',
      providerTrackId: String(item.id),
      streamUrl: `/api/stream/audio?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
      quality: 'Original Master',
      format: 'mp3',
      isFullTrack: true,
      isDownloadable: true,
      downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`,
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
