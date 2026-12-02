export interface YouTubeVideoResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  duration?: string;
  isOfficial: boolean;
  publishedTimeText?: string;
}

// Curated verified official YouTube music videos with expected artists to prevent cross-artist mismatches
const VERIFIED_VIDEO_REGISTRY: Record<string, { videoId: string; title: string; channel: string; artists: string[] }> = {
  'kesariya': { videoId: 'BddP6PYo2gs', title: 'Kesariya - Official Video | Brahmāstra | Arijit Singh', channel: 'Sony Music India', artists: ['arijit singh', 'pritam'] },
  'apna bana le': { videoId: 'ElZfdU54Cp8', title: 'Apna Bana Le - Bhediya | Varun, Kriti | Arijit Singh', channel: 'Zee Music Company', artists: ['arijit singh', 'sachin'] },
  'tum hi ho': { videoId: 'IJq0yyWug1k', title: 'Tum Hi Ho Full Video Song Aashiqui 2 | Arijit Singh', channel: 'T-Series', artists: ['arijit singh', 'mithoon'] },
  'chaleya': { videoId: 'VAdGW7QDJUI', title: 'Chaleya (Hindi) | Jawan | Shah Rukh Khan | Nayanthara | Atlee | Anirudh | Arijit Singh', channel: 'T-Series', artists: ['arijit singh', 'shilpa rao', 'anirudh'] },
  'ghungroo': { videoId: 'qFkNATtc3mc', title: 'Ghungroo Song | WAR | Hrithik Roshan, Vaani Kapoor | Arijit Singh, Shilpa Rao', channel: 'YRF', artists: ['arijit singh', 'shilpa rao', 'vishal'] },
  'hanuman chalisa': { videoId: 'AETFvQonfV8', title: 'Shree Hanuman Chalisa by Hariharan | Gulshan Kumar', channel: 'T-Series Bhakti Sagar', artists: ['hariharan', 'gulshan kumar'] },
  'shree hanuman chalisa': { videoId: 'AETFvQonfV8', title: 'Shree Hanuman Chalisa by Hariharan | Gulshan Kumar', channel: 'T-Series Bhakti Sagar', artists: ['hariharan', 'gulshan kumar'] },
  'achyutam keshavam': { videoId: 'vV8R22Q2f1Q', title: 'Achyutam Keshavam Krishna Damodaram | Spiritual Bhajan', channel: 'Spiritual Mantra', artists: ['spiritual', 'shreya', 'bhajan'] },
  'brown munde': { videoId: 'VNs_cCtdbPc', title: 'Brown Munde - AP DHILLON | GURINDER GILL | SHINDA KAHLON', channel: 'Run-Up Records', artists: ['ap dhillon', 'gurinder gill', 'shinda'] },
  'excuses': { videoId: 'vX2cDW8LUWk', title: 'Excuses - AP Dhillon | Gurinder Gill | Intense', channel: 'Run-Up Records', artists: ['ap dhillon', 'gurinder gill'] },
  'proper patola': { videoId: 'k4yXQkG2s1E', title: 'Proper Patola - Official Music Video | Diljit Dosanjh', channel: 'Sony Music India', artists: ['diljit dosanjh', 'badshah', 'aastha gill'] },
  'blinding lights': { videoId: '4NRXx6U8ABQ', title: 'The Weeknd - Blinding Lights (Official Video)', channel: 'TheWeekndVEVO', artists: ['the weeknd', 'weeknd'] },
  'starboy': { videoId: '34Na4j8AVgA', title: 'The Weeknd - Starboy ft. Daft Punk (Official Music Video)', channel: 'TheWeekndVEVO', artists: ['the weeknd', 'weeknd', 'daft punk'] },
  'shape of you': { videoId: 'JGwWNGJdvx8', title: 'Ed Sheeran - Shape of You (Official Music Video)', channel: 'Ed Sheeran', artists: ['ed sheeran'] },
  'levitating': { videoId: 'TUVcZfQe-Kw', title: 'Dua Lipa - Levitating (Official Music Video)', channel: 'Dua Lipa', artists: ['dua lipa', 'dababy'] },
  'believer': { videoId: '7wtfhZwyrcc', title: 'Imagine Dragons - Believer (Official Music Video)', channel: 'ImagineDragonsVEVO', artists: ['imagine dragons'] },
  'enemy': { videoId: 'D9G1VOjN_84', title: 'Imagine Dragons x J.I.D - Enemy (Official Music Video)', channel: 'ImagineDragonsVEVO', artists: ['imagine dragons', 'jid'] },
  'baila lento': { videoId: 'VxkOd7z96-k', title: 'sma$her & MC DA$ILVA - BAILA LENTO', channel: '7clouds Phonk', artists: ['smasher', 'sma$her', 'da$ilva'] },
  'bones': { videoId: 'TO-_3tck2tg', title: 'Imagine Dragons - Bones (Official Music Video)', channel: 'ImagineDragonsVEVO', artists: ['imagine dragons'] },
  'radioactive': { videoId: 'ktvTqknDobU', title: 'Imagine Dragons - Radioactive (Official Music Video)', channel: 'ImagineDragonsVEVO', artists: ['imagine dragons'] },
  'demons': { videoId: 'mWRsgZuwf_8', title: 'Imagine Dragons - Demons (Official Music Video)', channel: 'ImagineDragonsVEVO', artists: ['imagine dragons'] },
  'thunder': { videoId: 'fKopy74weus', title: 'Imagine Dragons - Thunder (Official Music Video)', channel: 'ImagineDragonsVEVO', artists: ['imagine dragons'] },
  'die with a smile': { videoId: 'kPa7bsKwL-c', title: 'Lady Gaga, Bruno Mars - Die With A Smile (Official Video)', channel: 'LadyGagaVEVO', artists: ['lady gaga', 'bruno mars'] },
  'espresso': { videoId: 'eVli-tstM5E', title: 'Sabrina Carpenter - Espresso (Official Video)', channel: 'SabrinaCarpenterVEVO', artists: ['sabrina carpenter'] },
  'birds of a feather': { videoId: 'd5gf9dXbPi0', title: 'Billie Eilish - BIRDS OF A FEATHER (Official Video)', channel: 'BillieEilishVEVO', artists: ['billie eilish'] },
  'despacito': { videoId: 'kJQP7kiw5Fk', title: 'Luis Fonsi - Despacito ft. Daddy Yankee (Official Music Video)', channel: 'Luis Fonsi', artists: ['luis fonsi', 'daddy yankee'] },
  'bad guy': { videoId: 'DyDfgMOUjCI', title: 'Billie Eilish - bad guy (Official Music Video)', channel: 'Billie Eilish', artists: ['billie eilish'] },
  'kala chashma': { videoId: '0WtRNGubWGA', title: 'Kala Chashma | Baar Baar Dekho | Sidharth Malhotra, Katrina Kaif | Badshah', channel: 'Zee Music Company', artists: ['badshah', 'neha kakkar', 'amar arshi'] },
  'raataan lambiyan': { videoId: 'gvyUuxdRdR4', title: 'Raataan Lambiyan - Shershaah | Sidharth, Kiara | Jubin Nautiyal, Asees Kaur', channel: 'Sony Music India', artists: ['jubin nautiyal', 'asees kaur', 'tanishk'] },
  'teraa suroor': { videoId: '2b43jY7q3b0', title: 'Tera Suroor - Himesh Reshammiya', channel: 'T-Series', artists: ['himesh reshammiya'] },
  'dil diyan gallan': { videoId: 'SAcpESN_Fk4', title: 'Dil Diyan Gallan Song | Tiger Zinda Hai | Salman Khan, Katrina Kaif | Atif Aslam', channel: 'YRF', artists: ['atif aslam', 'vishal'] },
  'pasoori': { videoId: '5Eqb_-j3FDA', title: 'Coke Studio | Season 14 | Pasoori | Ali Sethi x Shae Gill', channel: 'Coke Studio', artists: ['ali sethi', 'shae gill'] },
  'perfect': { videoId: '2Vv-BfVoq4g', title: 'Ed Sheeran - Perfect (Official Music Video)', channel: 'Ed Sheeran', artists: ['ed sheeran'] },
  'someone you loved': { videoId: 'zABLecsR5UE', title: 'Lewis Capaldi - Someone You Loved (Official Video)', channel: 'LewisCapaldiVEVO', artists: ['lewis capaldi'] },
  'stay': { videoId: 'kTJczUoc26U', title: 'The Kid LAROI, Justin Bieber - STAY (Official Video)', channel: 'TheKidLaroiVEVO', artists: ['kid laroi', 'justin bieber'] },
  'as it was': { videoId: 'H5v3kku4y6Q', title: 'Harry Styles - As It Was (Official Video)', channel: 'HarryStylesVEVO', artists: ['harry styles'] },
  'flowers': { videoId: 'G7KNmW9a75Y', title: 'Miley Cyrus - Flowers (Official Video)', channel: 'MileyCyrusVEVO', artists: ['miley cyrus'] },
  'feelings': { videoId: 'AZmAgoir1Tc', title: 'Feelings - Sumit Goswami | Khatri | KHATRI (Official Video)', channel: 'Sony Music India', artists: ['sumit goswami', 'khatri'] },
  'feelings sumit goswami': { videoId: 'AZmAgoir1Tc', title: 'Feelings - Sumit Goswami | Khatri | KHATRI (Official Video)', channel: 'Sony Music India', artists: ['sumit goswami'] },
  '52 gaj ka daman': { videoId: 'CZt-rVn2BJS', title: '52 GAJ KA DAMAN | PRANJAL DAHIYA | AMAN JAJI | RENUKA PANWAR', channel: 'Desi Records', artists: ['renuka panwar', 'pranjal', 'aman jaji'] },
  'filter shot': { videoId: 'z8v9yN6n9yQ', title: 'Filter Shot - Gulzaar Chhaniwala | Official Music Video', channel: 'Gulzaar Chhaniwala', artists: ['gulzaar chhaniwala'] },
  'tora': { videoId: 'e2Q6fP5rRQI', title: 'Tora - Sumit Goswami | Khatri | Official Music Video', channel: 'Sony Music India', artists: ['sumit goswami', 'khatri'] },
  'army': { videoId: 'n0D216a6K7U', title: 'Army - Sumit Goswami | Official Music Video', channel: 'Sony Music India', artists: ['sumit goswami'] },
  'aaj ki raat': { videoId: 'hxMNYkLN7tI', title: 'Aaj Ki Raat | Stree 2 | Tamannaah | Rajkummar | Sachin-Jigar | Madhubanti', channel: 'Saregama Music', artists: ['madhubanti', 'sachin', 'divya kumar'] },
  'tauba tauba': { videoId: 'LK7-_dgAVQE', title: 'Tauba Tauba | Bad Newz | Vicky Kaushal | Triptii Dimri | Karan Aujla', channel: 'Saregama Music', artists: ['karan aujla'] },
  'lover': { videoId: 'mH_LFkWxpI0', title: 'Diljit Dosanjh: Lover (Official Music Video) MoonChild Era', channel: 'Diljit Dosanjh', artists: ['diljit dosanjh'] },
  'hawayein': { videoId: 'cYOB941gyXI', title: 'Hawayein - Jab Harry Met Sejal | Shah Rukh Khan, Anushka Sharma | Arijit Singh', channel: 'Sony Music India', artists: ['arijit singh', 'pritam'] },
  'raabta': { videoId: 'z-diRlhsnjU', title: 'Raabta (Kehte Hain Khuda) - Agent Vinod | Saif Ali Khan, Kareena Kapoor | Arijit Singh', channel: 'T-Series', artists: ['arijit singh', 'pritam'] },
  'husn': { videoId: 'gJLVTKhTnog', title: 'Anuv Jain - HUSN (Official Video)', channel: 'Anuv Jain', artists: ['anuv jain'] },
  'jo tum mere ho': { videoId: 'wmUJwQdryGg', title: 'Anuv Jain - JO TUM MERE HO (Official Video)', channel: 'Anuv Jain', artists: ['anuv jain'] },
  'softly': { videoId: 'cWMxCE2HTag', title: 'Softly - Karan Aujla (Official Music Video)', channel: 'Warner Music India', artists: ['karan aujla', 'ikky'] },
};

function cleanTitleForLookup(raw: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/\s*[\(\[].*?[\)\]]/g, '')
    .replace(/\s*[-–—]\s*(official|music|video|audio|lyrics|hd|4k|remastered).*$/gi, '')
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findVerifiedRegistryEntry(title: string, artist?: string) {
  const coreTitle = cleanTitleForLookup(title);
  const entry = VERIFIED_VIDEO_REGISTRY[coreTitle];
  if (!entry) return null;
  const normArtist = (artist || '').toLowerCase().replace(/[^\w\s]/g, ' ').trim();
  if (!normArtist || entry.artists.length === 0) return entry;
  const matchesArtist = entry.artists.some((a) => {
    const aNorm = a.toLowerCase().replace(/[^\w\s]/g, ' ').trim();
    return normArtist.includes(aNorm) || aNorm.split(/\s+/).some((tok) => tok.length >= 3 && normArtist.includes(tok));
  });
  return matchesArtist ? entry : null;
}

export class YouTubeService {
  private static readonly INVIDIOUS_INSTANCES = [
    'https://inv.nadeko.net/api/v1',
    'https://invidious.nerdvpn.de/api/v1',
    'https://vid.priv.au/api/v1',
  ];

  private static videoCache = new Map<string, string>();

  public static async searchVideo(query: string, artist?: string): Promise<YouTubeVideoResult[]> {
    // 1. Artist-verified registry check
    const regHit = findVerifiedRegistryEntry(query, artist);
    if (regHit) {
      return [
        {
          videoId: regHit.videoId,
          title: regHit.title,
          channelTitle: regHit.channel,
          thumbnailUrl: `https://img.youtube.com/vi/${regHit.videoId}/hqdefault.jpg`,
          isOfficial: true,
        },
      ];
    }

    // 2. Query high-precision backend YouTube search
    try {
      const searchQuery = `${query} ${artist || ''}`.trim();
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(searchQuery)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results) && data.results.length > 0) {
          return data.results.map((item: any) => ({
            videoId: item.youtubeVideoId || item.id?.replace('youtube-', ''),
            title: item.title,
            channelTitle: item.artist || 'Official Channel',
            thumbnailUrl: item.artworkUrl || `https://img.youtube.com/vi/${item.youtubeVideoId}/hqdefault.jpg`,
            duration: item.durationSeconds ? `${Math.floor(item.durationSeconds / 60)}:${(item.durationSeconds % 60).toString().padStart(2, '0')}` : undefined,
            isOfficial: true,
          }));
        }
      }
    } catch {}

    // 3. Query public Invidious instances as secondary fallback
    for (const base of this.INVIDIOUS_INSTANCES) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        const searchQuery = `${query} ${artist || ''} official music video`.trim();
        const url = `${base}/search?q=${encodeURIComponent(searchQuery)}&type=video`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);

        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return data.slice(0, 5).map((item: any) => ({
            videoId: item.videoId,
            title: item.title,
            channelTitle: item.author || 'YouTube Artist',
            thumbnailUrl: item.videoThumbnails?.[0]?.url || `https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg`,
            duration: item.lengthSeconds ? `${Math.floor(item.lengthSeconds / 60)}:${(item.lengthSeconds % 60).toString().padStart(2, '0')}` : undefined,
            isOfficial: Boolean(item.authorVerified || /official|vevo|t-series|sony music|yrf|zee music/i.test(item.author || item.title)),
            publishedTimeText: item.publishedText,
          }));
        }
      } catch {
        // try next
      }
    }

    return [];
  }

  public static async resolveVideoId(title: string, artist?: string): Promise<string | null> {
    const key = `${title}:::${artist || ''}`.toLowerCase();
    if (this.videoCache.has(key)) {
      return this.videoCache.get(key) || null;
    }

    // Artist-verified registry check
    const regHit = findVerifiedRegistryEntry(title, artist);
    if (regHit) {
      this.videoCache.set(key, regHit.videoId);
      return regHit.videoId;
    }

    // Query backend high-precision scored resolver
    try {
      const res = await fetch(`/api/youtube/resolve?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist || '')}`);
      if (res.ok) {
        const data = await res.json();
        if (data.videoId) {
          this.videoCache.set(key, data.videoId);
          return data.videoId;
        }
      }
    } catch {
      //
    }

    // Live search fallback (strict title + artist verification, NEVER blind results[0])
    try {
      const results = await this.searchVideo(title, artist);
      const normTarget = cleanTitleForLookup(title);
      const targetWords = normTarget.split(/\s+/).filter((w) => w.length >= 2);
      const normArtist = cleanTitleForLookup(artist || '');
      const artistWords = normArtist.split(/\s+/).filter((w) => w.length >= 3);

      const best = results.find((r) => {
        const candTitle = cleanTitleForLookup(r.title);
        const candCombined = `${candTitle} ${cleanTitleForLookup(r.channelTitle || '')}`;
        const hasTitle =
          targetWords.length > 0 && targetWords.every((w) => candTitle.includes(w));
        const hasArtist =
          artistWords.length === 0 || artistWords.some((w) => candCombined.includes(w));
        return hasTitle && hasArtist;
      });
      if (best?.videoId) {
        this.videoCache.set(key, best.videoId);
        return best.videoId;
      }
    } catch {
      //
    }

    return null;
  }

  public static getEmbedUrl(videoIdOrQuery: string, isQuery = false, autoplay = true): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://localhost:3000';
    if (isQuery) {
      return `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(videoIdOrQuery + ' official music video')}&autoplay=${autoplay ? 1 : 0}&enablejsapi=1&origin=${encodeURIComponent(origin)}&rel=0&cc_load_policy=0&iv_load_policy=3&playsinline=1`;
    }
    return `https://www.youtube-nocookie.com/embed/${videoIdOrQuery}?autoplay=${autoplay ? 1 : 0}&enablejsapi=1&origin=${encodeURIComponent(origin)}&rel=0&cc_load_policy=0&iv_load_policy=3&playsinline=1`;
  }
}
