import { Track } from '../../types/music';

export type VersionType = 'original' | 'remix' | 'slowed' | 'cover' | 'live' | 'instrumental';

export class MatchingEngine {
  /**
   * Normalize a text string for fuzzy comparison
   */
  public static normalize(text: string): string {
    if (!text) return '';
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // remove diacritics
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/[\(\)\[\]\{\}\-–—_\.:,"'’“”!\\\/|?#*~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Strip common noise words (e.g. "From 'Movie'", "Official Audio", "Full Song", "| 4K", YouTube tags)
   */
  public static extractCoreTitle(title: string): string {
    if (!title) return '';
    let clean = title
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'");

    // Remove (From "Movie") or [From "Movie"]
    clean = clean.replace(/[\(\[]\s*from\s+["'][^"']+["']\s*[\)\]]/gi, '');
    clean = clean.replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, '');

    // Remove common video/audio suffixes and resolutions
    clean = clean.replace(/[\(\[]\s*(official\s*(music\s*)?video|official\s*audio|full\s*(song|video|track)|lyric(s|al)?(\s*video)?|audio|video|4k|8k|hd|1080p|remastered|visualizer|acoustic(\s*version)?|live|unplugged|mashup|remix)\s*[\)\]]/gi, '');
    clean = clean.replace(/\s*-\s*(official\s*(music\s*)?video|official\s*audio|full\s*song|video|acoustic|live).*$/gi, '');
    clean = clean.replace(/\s+by\s+.*$/i, '');

    // YouTube pipe separation: take the primary song title part
    if (clean.includes('|')) {
      const parts = clean.split('|').map((p) => p.trim()).filter(Boolean);
      clean = parts[0];
    }

    // Strip noise phrases
    clean = clean.replace(/\b(full\s*(video|song)|official\s*(music\s*)?video|lyric(al)?\s*video|4k|8k|1080p|uhd)\b/gi, '');

    return this.normalize(clean);
  }

  /**
   * Extract primary artist name without featured/collaborator clutter
   */
  public static extractPrimaryArtist(artist: string): string {
    if (!artist) return '';
    const clean = artist
      .split(',')[0]
      .split('&')[0]
      .split(';')[0]
      .replace(/feat\..*/i, '')
      .replace(/ft\..*/i, '')
      .replace(/featuring.*/i, '');
    return this.normalize(clean);
  }

  /**
   * Classify the version type of a track
   */
  public static classifyVersion(title: string, artist?: string): VersionType {
    const combined = `${title} ${artist || ''}`.toLowerCase();

    if (/\b(remix|club mix|dj mix|dj |mashup|re-mix|dhol mix|mix|afro house|dubstep|techno)\b/i.test(combined)) {
      return 'remix';
    }
    if (/\b(slowed|reverb|slowed\s*\+\s*reverb|lofi|lo-fi|flip|chillout|sped up|nightcore)\b/i.test(combined)) {
      return 'slowed';
    }
    if (/\b(cover|tribute|rendition|acoustic|country version|rock version|metal version|interpretation|sessions|cover version)\b/i.test(combined)) {
      return 'cover';
    }
    if (/\b(live|in concert|unplugged|live at|live version|recorded live)\b/i.test(combined)) {
      return 'live';
    }
    if (/\b(instrumental|karaoke|backing track|piano version|orchestral|tabata|guitar version|meditation)\b/i.test(combined)) {
      return 'instrumental';
    }

    return 'original';
  }

  /**
   * Determine if two tracks represent the exact same recording or canonical release
   */
  /**
   * Determine if two tracks represent the exact same recording or canonical release
   */
  public static isSameRecording(a: Track, b: Track, _query?: string): boolean {
    // 1. If both have identical ISRC code, it's definitely the same recording
    if (a.isrc && b.isrc && a.isrc === b.isrc) {
      return true;
    }

    const aTitle = this.extractCoreTitle(a.title);
    const bTitle = this.extractCoreTitle(b.title);
    if (!aTitle || !bTitle) return false;

    // Both must have the same version classification (e.g. don't merge original with remix)
    const aVer = this.classifyVersion(a.title, a.artist);
    const bVer = this.classifyVersion(b.title, b.artist);
    if (aVer !== bVer) return false;

    const titleExact = aTitle === bTitle;
    let titleFuzzy = false;

    // Strict fuzzy matching: only if titles are close in length and share 80%+ of words
    if (!titleExact) {
      const minLen = Math.min(aTitle.length, bTitle.length);
      const maxLen = Math.max(aTitle.length, bTitle.length);
      if (minLen >= 4 && minLen / maxLen >= 0.75) {
        const tokensA = aTitle.split(' ').filter((w) => w.length > 2);
        const tokensB = bTitle.split(' ').filter((w) => w.length > 2);
        if (tokensA.length > 0 && tokensB.length > 0) {
          const overlap = tokensA.filter((tok) => tokensB.includes(tok)).length;
          if (overlap / Math.max(tokensA.length, tokensB.length) >= 0.75) {
            titleFuzzy = true;
          }
        }
      }
    }

    if (!titleExact && !titleFuzzy) return false;

    const aArtistNorm = this.normalize(a.artist);
    const bArtistNorm = this.normalize(b.artist);

    const aTokens = aArtistNorm.split(' ').filter((w) => w.length > 2);
    const bTokens = bArtistNorm.split(' ').filter((w) => w.length > 2);

    const isLabelA = /t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|universal|warner|atlantic|columbia/i.test(aArtistNorm);
    const isLabelB = /t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|universal|warner|atlantic|columbia/i.test(bArtistNorm);
    const isGenericA = !aArtistNorm || aArtistNorm === 'unknown artist' || aArtistNorm === 'official artist';
    const isGenericB = !bArtistNorm || bArtistNorm === 'unknown artist' || bArtistNorm === 'official artist';

    // If one track has a record label or generic artist, only exact core title match means it is the official video
    if (isLabelA || isLabelB || isGenericA || isGenericB) {
      return titleExact;
    }

    // Artist token overlap (e.g. "Mithoon, Arijit Singh" and "Arijit Singh, Mithoon")
    const hasArtistOverlap = aTokens.some((tok) => bTokens.includes(tok));
    if (hasArtistOverlap) {
      return true;
    }

    return false;
  }

  /**
   * Detect and reject unwanted fake, karaoke, instrumental, chipmunk, and amateur junk tracks
   */
  public static isJunkTrack(title: string, artist?: string, query?: string): boolean {
    const q = (query || '').toLowerCase().trim();
    const t = (title || '').toLowerCase().trim();
    const a = (artist || '').toLowerCase().trim();
    const combined = `${t} ${a}`;

    const junkKeywords = [
      'teaser',
      'audio teaser',
      'trailer',
      'promo',
      'motion poster',
      'short version',
      'shorts',
      'status video',
      'whatsapp status',
      'status',
      'bgm',
      'leak',
      'snippet',
      'soundtrack snippet',
      'behind the scenes',
      'making of',
      'making video',
      'vlog',
      'reaction',
      'unboxing',
      'edit',
      'loop',
      'guitar loop',
      'sample loop',
      'lullaby',
      'music therapy',
      'dog music',
      'pet music',
      'sleep music',
      'relaxation',
      'meditation music',
      'karaoke',
      'instrumental',
      'backing track',
      'nightcore',
      'daycore',
      'ambient version',
      '8d audio',
      '9d audio',
      '16d audio',
      '24d audio',
      '8d',
      '9d',
      '16d',
      'slowed',
      'super slowed',
      'slowed reverb',
      'slowed + reverb',
      'slowed down',
      'reverb',
      'reverbed',
      'lofi flip',
      'lo-fi',
      'piano version',
      'piano arrangement',
      'guitar version',
      'flute version',
      'violin version',
      'orchestral version',
      'ringtone',
      'dialogue',
      'interview',
      'tribute',
      'tribute to',
      'piano tribute',
      'parody',
      'chipmunk',
      'cover band',
      'tribute band',
      'acoustic cover',
      'acoustic version',
      'acoustic',
      'extended version',
      'extended mix',
      'techno',
      'ambient version',
      'ambient',
      'afro house',
      'tabata',
      'bootleg',
      'folk fusion',
      'sped up',
      'speed up',
      'bass boosted',
      'workout',
      'fitness',
      'in the style of',
      'originally performed by',
      'made famous by',
      'as made famous by',
      'sound-alike',
      'tribute version',
      'cover version',
      'music lab collective',
      'power music workout',
      'power music',
      'smooth jazz tribute',
      'rock tribute',
      'string quartet',
      'lullaby dream',
    ];

    const optionalModifiers = [
      'remix',
      'mashup',
      'dj mix',
      'club mix',
      'dhol mix',
      'dance mix',
      'film version',
      'cover',
      'rendition',
    ];

    for (const kw of junkKeywords) {
      if (!q.includes(kw) && combined.includes(kw)) {
        return true;
      }
    }

    for (const mod of optionalModifiers) {
      if (!q.includes(mod) && combined.includes(mod)) {
        return true;
      }
    }

    // Reject known lullaby, tribute, karaoke, and novelty copycat artists unless explicitly searched
    const tributeOrLullabyArtist = /\b(twinkle twinkle|rockabye baby|sweet little band|lullaby baby|lullaby nation|kidzone|the hit crew|hit crew|the karaoke channel|sing king|ameritz|midifine|party hit kings|tribute players|zoom karaoke|sunfly|prosound|chart trax|smooth jazz all stars|cc entertainment|studio sound group|the covers band|countdown singers|united studio orchestra|sleepy baby|baby lullaby|baby sleep|peaceful baby|relaxing piano|white noise|delta waves|binaural beats|asmr sleep|vitamin string quartet|pickin' on series)\b/i;
    if (!tributeOrLullabyArtist.test(q) && tributeOrLullabyArtist.test(combined)) {
      return true;
    }

    return false;
  }

  /**
   * Deduplicate list of tracks, merging sources for identical recordings
   */
  public static deduplicateAndMerge(tracks: Track[], query?: string): Track[] {
    const canonicalList: Track[] = [];

    for (const track of tracks) {
      // 1. Purge junk, amateur, teasers, and fake tracks completely
      if (this.isJunkTrack(track.title, track.artist, query)) {
        continue;
      }

      const existing = canonicalList.find((c) => this.isSameRecording(c, track, query));

      if (existing) {
        // Merge available sources
        for (const src of track.availableSources) {
          if (!existing.availableSources.some((s) => s.provider === src.provider && s.providerTrackId === src.providerTrackId)) {
            existing.availableSources.push(src);
          }
        }

        // Upgrade playback type if the new track provides full track
        if (track.playbackType === 'full' && existing.playbackType !== 'full') {
          existing.playbackType = 'full';
          existing.primarySource = track.primarySource;
        }

        // Upgrade artwork if existing is generic or low res
        if ((!existing.highResArtworkUrl || existing.highResArtworkUrl.includes('icon.svg')) && track.highResArtworkUrl) {
          existing.highResArtworkUrl = track.highResArtworkUrl;
          existing.artworkUrl = track.artworkUrl;
        }

        // Upgrade artist if existing is generic record label or unknown
        if (
          (/t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|unknown/i.test(existing.artist) || existing.artist.length < 5) &&
          track.artist &&
          !/t series|sony|zee|saregama|yrf|tips|speed|eros|vevo|official|unknown/i.test(track.artist)
        ) {
          existing.artist = track.artist;
        }

        // Preserve YouTube video ID & view count if found
        if (!existing.youtubeVideoId && track.youtubeVideoId) {
          existing.youtubeVideoId = track.youtubeVideoId;
          existing.hasOfficialVideo = true;
        }
        if (!existing.views && track.views) {
          existing.views = track.views;
        }
      } else {
        canonicalList.push({
          ...track,
          availableSources: [...track.availableSources],
        });
      }
    }

    return canonicalList;
  }
}
