/**
 * Dynamic artwork & portrait helper: guarantees every track, album, and artist
 * renders crisp high-resolution imagery without cross-contamination or UI card mocks.
 */
import {
  EXTRA_COMPILATION_ALBUM_RE,
  isArtistColonOrAnthologyAlbum,
  isGenericMoodSoundtrackAlbum,
} from '../services/ai/junkMusicFilter';

const EDITORIAL_PALETTES = [
  ['#1e1b4b', '#4338ca', '#06b6d4'],
  ['#3b0764', '#7e22ce', '#ec4899'],
  ['#0f172a', '#0369a1', '#22d3ee'],
  ['#450a0a', '#be123c', '#fb923c'],
  ['#064e3b', '#0f766e', '#38bdf8'],
  ['#311042', '#9333ea', '#6366f1'],
  ['#1c1917', '#b45309', '#f59e0b'],
  ['#172554', '#2563eb', '#a855f7'],
];

const ARTIST_PALETTES = [
  ['#311042', '#7c3aed', '#c084fc'],
  ['#0f172a', '#0284c7', '#38bdf8'],
  ['#3b0764', '#be185d', '#f472b6'],
  ['#064e3b', '#059669', '#34d399'],
  ['#1e1b4b', '#4f46e5', '#818cf8'],
  ['#451a03', '#d97706', '#fbbf24'],
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

const COMPILATION_URL_SLUG_RE =
  /(?:old[-_ ]?(?:is[-_ ]?)?gold|popular[-_ ]?hits?|hot[-_ ]?hits?|soulful[-_ ]?hits?|dreamlight[-_ ]?concerts|canciones[-_ ]?de[-_ ]?hace[-_ ]?un[-_ ]?tiempo|grandes[-_ ]?[eé]xitos|[eé]xitos[-_ ]?de[-_ ]|m[uú]sicas[-_ ]?para|chansons[-_ ]?de|most[-_ ]?(?:popular|liked|played)|top[-_ ]?(?:hits?|\d+|songs?|charts?|bollywood|punjabi|hindi|haryanvi)|best[-_ ]?(?:of|song)[-_ ]|greatest[-_ ]?hits?|all[-_ ]?time[-_ ]?(?:hits?|best|fav|classics?)|golden[-_ ]?(?:collection|hits?|era)|evergreen[-_ ]?(?:hits?|songs?|classics?)|super[-_ ]?hits?|chartbusters?|hits[-_ ]?of[-_ ]|hits[-_ ]?collection|(?:diamond|platinum|gold|silver|tour)[-_ ]?collection|the[-_ ]?(?:ultimate|best)[-_ ]|the[-_ ]?[a-z]+[-_ ](?:[a-z]+[-_ ])?collection|collection[-_ ]?vol|voice[-_ ]of[-_ ]|soulful[-_ ]?voice|shape[-_ ]of[-_ ]pop|lovestruck[-_ ]hindi[-_ ]20\d\d|artist[-_ ]spotlight|couple[-_ ]dance[-_ ]bollywood|hidden[-_ ]?gems|rediscovered[-_ ]?gems|talented[-_ ][a-z]+|star[-_ ]?studded|game[-_ ]?day[-_ ]?rap|pura[-_ ]?poes|rap[-_ ]?anglo|dinner[-_ ]?with[-_ ]?the[-_ ]?parents|javeda[-_ ]?sufiaana|i[-_ ]?popstar|friendship[-_ ]?day[-_ ]?special|through[-_ ]?the[-_ ]?years|until[-_ ]?the[-_ ]?morning|chase[-_ ]?da[-_ ]?passion|pyaar[-_ ]?ki[-_ ]?kashti|pyaar[-_ ]?ka[-_ ]?jaadu|happy[-_ ]?vibes|battle[-_ ]?of[-_ ]?bands|winter[-_ ]?coffee[-_ ]?house|sukoon[-_ ]?(?:and|&)[-_ ]?chai|mehfil[-_ ]?e[-_ ]?sangeet|heartbeat[-_ ]?diaries|(?:winter|summer|autumn|spring)[-_ ]?diaries|ninetys[-_ ]?love|love[-_ ]?ballads[-_ ]?collection|one[-_ ]?love[-_ ]?one[-_ ]?life|yaadon[-_ ]?ka[-_ ]?safar|endless[-_ ]?love[-_ ]?tracks?|konjam[-_ ]?paatu|gujju[-_ ]?dance|ram[-_ ]?aagman[-_ ]?special|bhajan[-_ ]?sangrah|bhajan[-_ ]?amrit|mangalwar[-_ ]?special|janmotsav[-_ ]?bhajans?|krishna[-_ ]?bhajan[-_ ]?by[-_ ]?legends|shree[-_ ]?krishna[-_ ]?bhajan|aashiqui[-_ ]?2[-_ ]?(?:bhojpuri|bengali|gujarati|marathi|odia|assamese)|fiesta[-_ ]?de[-_ ]?la[-_ ]?nieve|\d{1,2}[-_ ]?(?:am|pm)[-_ ]?mix|at[-_ ]?\d{1,2}[-_ ]?(?:am|pm)|soft[-_ ]?romance|jhoom[-_ ]?with|vibes[-_ ]?with|yaaron[-_ ]?ki[-_ ]?yaariyan|mijaaz[-_ ]?e[-_ ]?|horoscope[-_ ]?tunes|karwa[-_ ]?chauth[-_ ]?20\d\d|[-_ ]remixes[-_ ]|the[-_ ]?highlights|kids?[-_ ]?club|ritorno[-_ ]?al[-_ ]?futuro|in[-_ ]?the[-_ ]?words[-_ ]?of|my[-_ ]?serenity[-_ ]?song|monsoon[-_ ]?mood|cozy[-_ ]?fall[-_ ]?feels|rupture[-_ ]?amoureuse|hashtag[-_ ]?trending|hits[-_ ]?en[-_ ]?ingl|driving[-_ ]?on[-_ ]?a[-_ ]?sunny|vibes[-_ ]?for[-_ ]?late[-_ ]?night|pov[-_ ]?it'?s[-_ ]?20\d\d|with[-_ ]?love[-_ ]?[-_]|love[-_ ]?on[-_ ]?repeat|love[-_ ]?mode[-_ ]?on|heartbeats[-_ ]?bollywood|dil[-_ ]?se[-_ ]?dance|(?:ram[-_ ]?navami|janmashtami|shivratri|navratri|jayanti)[-_ ]?special[-_ ]?bhajans?|peaceful[-_ ]?mantras?|calm[-_ ]?devotional|playlist|jukebox|non[-_ ]?stop|nonstop|mixtape|anthology|various[-_ ]?artists?|essential[-_ ]|ultimate[-_ ]?(?:hits?|collection)|midnight[-_ ]?romance|mumbai[-_ ]?monsoon|monsoon[-_ ]?drive|romantic[-_ ]?(?:classics|hits|songs|khan)|sad[-_ ]?songs[-_ ]?for|sad[-_ ]?love|love[-_ ]?(?:songs|hits)|party[-_ ]?mix|motivational[-_ ]?hits|bhajan[-_ ]?collection|bhajans?[-_ ]?(?:and|&)[-_ ]?aartis?|traditional[-_ ]?bhajan|diwali[-_ ]?traditional|bollywood[-_ ]?anthems|film[-_ ]?songs|nightout[-_ ]?sounds|yrf[-_ ]?top|hindi[-_ ]?hit|saregama[-_ ]?carvaan|rewind[-_ ]?\d{2,4}|back[-_ ]?to[-_ ]?the[-_ ]?\d{2}s|90s[-_ ]?(?:hits?|gold|love|romantic|evergreen)|80s[-_ ]?(?:hits?|gold|love|romantic|evergreen)|valentine[-_ ]?special|melodies[-_ ]?of|moments[-_ ]?with|(?:many[-_ ]?)?moods[-_ ]?of|birthday[-_ ]?special|king[-_ ]?of[-_ ]?romance|revival[-_ ]?vol|unwind[-_ ]?mix|t[-_ ]?series[-_ ]?acoustics|covers[-_ ]?at[-_ ]?work|soft[-_ ]?bollywood[-_ ]?covers|apple[-_ ]?music[-_ ]?live|disc[-_ ]?\d+[-_ ]?live|live[-_ ]?from[-_ ]?(?:mexico|london|paris|tokyo|los[-_ ]?angeles|new[-_ ]?york|sydney)|coverz|summer[-_ ]?days[-_ ]?soundtrack|vision[-_ ]?board[-_ ]?frequencies|nkotbsb|pump[-_ ]?up[-_ ]?songs|all[-_ ]?rounder|parichay[-_ ]?an[-_ ]?inr?oduction|breeze[-_ ]?of[-_ ]?bossa|study[-_ ]?session|for[-_ ]?babies|piano[-_ ]?chill|pyar[-_ ]?wali[-_ ]?groove|desi[-_ ]?hip[-_ ]?hop[-_ ]?vibes|divine[-_ ]?melodies|bhakti[-_ ]?geet|silent[-_ ]?waves|world[-_ ]?music[-_ ]?day|classic[-_ ]?hindi[-_ ]?soundtracks?|love[-_ ]?dose[-_ ]?arijit)/i;

const COMPILATION_ALBUM_NAME_RE =
  /\b(?:popular\s+hits?|most\s+popular|top\s+hits?|top\s+songs?|top\s*\d+|hot\s+hits?|canciones\s+de\s+hace\s+un\s+tiempo|grandes\s+[eé]xitos|[eé]xitos\s+de\b|m[uú]sicas\s+para\b|chansons\s+de\b|chart\s*toppers?|old\s+(?:is\s+)?gold|golden\s+(?:hits?|collection|era|classics?|oldies|melodies)|gold\s+(?:collection|hits?|classics?)|best\s+of\b|best\s+song\s*:|the\s+very\s+best|greatest\s+hits?|all[\s-]*time\s+(?:hits?|best|classics?|fav(?:ou)?rites?)|evergreen\s+(?:hits?|songs?|classics?|melodies|love)|super\s*hits?|chartbusters?|mega\s+(?:hits?|party\s+mix)|blockbuster\s+hits?|viral\s+hits?|trending\s+(?:now|hits?|songs?)|most\s+(?:played|liked|streamed)|ultimate\s+(?:hits?|collection|playlist)|(?:the\s+)?(?:diamond|platinum|gold|silver|ultimate|complete|definitive|essential|tour)\s+collection|the\s+ultimate\s*[-–]\s*[a-z]+|the\s+(?:[a-z]+\s+){1,3}collection(?:\s+vol\.?\s*\d+)?|collection\s+vol\.?\s*\d+|voice\s+of\s+(?:[a-z.'-]+\s*){1,4}(?:,?\s*vol\.?\s*\d+)?|soulful\s+voice(?:\s*-\s*[a-z\s.'-]+)?|shape\s+of\s+pop|artist\s+spotlight(?:\s*-\s*[a-z]+)?|couple\s+dance(?:\s+bollywood)?|hidden\s+gems(?:\s+bollywood)?|rediscovered\s+gems(?:\s*[:\-]\s*[a-z\s.'-]+)?|talented\s+(?:madhuri\s+dixit|shah\s*rukh|salman|aamir|hrithik|ranbir|ranveer|alia|deepika|kajol|katrina|kareena|priyanka|akshay|amitabh|arijit|shreya|lata|kishore|rafi|alka|udit|sonu)|star\s+studded(?:\s+truth)?|game\s+day\s+rap|pura\s+poes[ií]a(?:\s+rap\s+anglo)?|rap\s+anglo|dinner\s+with\s+the\s+parents|javeda\s+sufiaana|i[\s-]*popstar(?::|\s+vol|\s+episode)|(?:episode\.?\s*\d+)|battle\s+of\s+bands|pyaar\s+ka\s+jaadu|happy\s+vibes|thodi\s+dhoop\s+thoda\s+sukoon|winter\s+coffee\s+house|sukoon\s*(?:&|and)\s*chai|friendship\s+day\s+special|through\s+the\s+years|until\s+the\s+morning\s*\d*|chase\s+da\s+passion|pyaar\s+ki\s+kashti\s+mein|mehfil[\s-]+e[\s-]+sangeet|heartbeat\s+diaries|(?:winter|summer|autumn|spring)\s+diaries|ninetys\s+love|eightys\s+love|seventys\s+love|love\s+ballads\s+collection|one\s+love\s+one\s+life|yaadon\s+ka\s+safar|endless\s+love\s+tracks?|konjam\s+paatu\s+konjam\s+kadhal|gujju\s+dance|fiesta\s+de\s+la\s+nieve|ram\s+aagman\s+special|bhajan\s+sangrah|bhajan\s+amrit|mangalwar\s+special|janmotsav\s+bhajans?|krishna\s+bhajan\s+by\s+legends|(?:ganga|shree\s+ram|shri\s+ram|shree\s+krishna|shri\s+krishna|mahalaxmi|hanuman\s+ji\s+ke)\s+bhajans?(?:\s*[-–]\s*vol\.?\s*\d+)?|zen\s+party\s+music(?:\s+hit)?|deezer\s+sessions|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+20\d\d|\d{1,2}\s*(?:am|pm)\s+mix|at\s+\d{1,2}\s*(?:am|pm)|soft\s+romance(?:\s+bollywood)?|(?:vibes|jhoom|moments|evenings|nights)\s+with\b|yaaron\s+ki\s+yaariyan|mijaaz[\s-]+e[\s-]+|horoscope\s+tunes(?::\s*[a-z]+)?|karwa\s+chauth\s+20\d\d|(?:arijit|shreya|atif|sonu|kk|pritam|udit|kishore|rafi|lata)'?s\s+aura|the\s+hits(?:\s*[-–—]{1,2}\s*chapter|\b)|remixes|the\s+highlights|(?:the\s+)?essential\b|anthology|complete\s+collection|collection\s+of\b|playlist|jukebox|non[\s-]*stop|mixtape|various\s+artists?|medley|world\s+music\s+day|kids?\s+club|ritorno\s+al\s+futuro|20\d\d\s+[èe]\s+il\s+nuovo\s+20\d\d|in\s+the\s+words\s+of\b|my\s+serenity\s+song|a\s+musical\s+tribute\b|now\s+that'?s\s+what\s+i\s+call|ministry\s+of\s+sound|apple\s+music\s+live:?|carvaan|legends\s+of\b|melodies\s+of\b|moments\s+with\b|(?:many\s+)?moods\s+of\b|birthday\s+special\b|king\s+of\s+romance\b|revival\s+vol\.?\s*\d+|romantic\s+khan'?s?|valentine'?s?\s+special|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|sufi\s+version|unplugged\s+version|traditional\s+bhajans?|bhajans?\s*(?:&|and)\s*aartis?|hindi\s+film\s+songs?|hindi\s+hit\s+love|nightout\s+sounds?|monsoon\s+mood|cozy\s+fall\s+feels|rupture\s+amoureuse|hashtag\s+trending|hits\s+en\s+ingl[eé]s|driving\s+on\s+a\s+sunny|vibes\s+for\s+late\s+night(?:\s+drives)?|pov:\s*it'?s\s+20\d\d\s+again|with\s+love\s*-\s*[a-z]+|love\s+on\s+repeat|love\s+mode\s+on|heartbeats\s+bollywood|dil\s+se\s+dance|(?:ram\s+navami|shri\s+krishna\s+janmashtami|janmashtami|mahashivratri|shivratri|navratri|hanuman\s+jayanti|ganesh\s+chaturthi)\s+special\s+bhajans?|peaceful\s+mantras?|calm\s+devotional\s+chants?|rewind\s*\d{2,4}|back\s+to\s+the\s+\d{2}s|\d{2}s\s+(?:gold|hits?|bollywood|love\s+songs?|romantic|evergreen|sadabahar|specials?|classics?)|hits\s+(?:of|from)\b|hits[\s,]+vol\.?\s*\d+|anthems[\s,(]+vol\.?\s*\d+|sings\s+for\b.*hits?|zzang|ameritz|pianoflood|emeraldwave|glowave|melodyz\s+town|atlantic\s+notes|instrutalica|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|lumina\s+lux|deep\s+wave|dhruv\s+gandhi)\b/i;

const THEME_COMPILATION_ALBUM_RE =
  /\b(?:romantic|sad|love|party|monsoon|midnight|morning|evening|night|rain|drive|road\s*trip|workout|gym|fitness|wedding|sangeet|diwali|navratri|holi|valentine'?s?|patriotic|bhakti|bhajan|classic|retro|bollywood|punjabi|haryanvi|hindi|bengali|telugu|tamil|english|pop|lofi|lo-fi|chill|sadabahar|indie|desi|motivational|soft|unwind|acoustic(?:s)?|sufi|fall|sunny|late\s+night|peaceful|calm|devotional|winter|summer|autumn|spring|ninetys|eightys|seventys)\b(?:\s+\w+){0,2}\s+(?:classics?|hits?|mix|songs?|vibes?|special|spical|drive|drives|diaries|collection|fav(?:ou)?rites?|playlist|anthems?|gold|covers?|acoustics?|melodies|memories|sessions?|mood|feels|life|on\s+repeat|mode\s+on|bhajans?|mantras?|chants?|tributes?|love\s+hits?|tracks?|ballads?)\b|\b(?:romantic|love|evergreen|golden|magical)\s+(?:khan'?s?|kapoor'?s?|hits|oldies|gems)\b/i;

export const LIVE_CONCERT_ALBUM_NAME_RE =
  /\b(?:apple\s+music\s+live:?|live\s+from\s+(?!the\s+moon\b)[a-z]|live\s+at\s+(?!my\s+own\b)[a-z]|live\s+in\s+(?:concert|paris|london|tokyo|texas|las\s+vegas)|disc\s+\d+\s+live|tour\s+collection|queen\s+rock\s+montreal|t[\s-]*series\s+acoustics|rock\s+am\s+ring|tiny\s+desk|stone\s+and\s+echo|deezer\s+sessions)\b/i;

export function isBlankArtistPlaceholderUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return true;
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  return (
    /\/images\/artist\/\/|\/artist\/\/\d+x\d+/i.test(trimmed) ||
    trimmed.includes('d41d8cd98f00b204e9800998ecf8427e') ||
    /artist[-_]default/i.test(trimmed) ||
    /default[-_]artist/i.test(trimmed)
  );
}

export function isCompilationArtworkUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  return COMPILATION_URL_SLUG_RE.test(rawUrl);
}

export function isLiveConcertAlbum(albumTitle?: string, query?: string): boolean {
  const alb = String(albumTitle || '').trim();
  if (!alb) return false;
  const q = String(query || '').toLowerCase();
  if (/\b(?:live|concert|unplugged|acoustic|tour)\b/i.test(q)) return false;
  return LIVE_CONCERT_ALBUM_NAME_RE.test(alb);
}

export function isPlaylistOrCompilationAlbum(
  albumTitle?: string,
  artistName?: string,
  _trackTitle?: string,
  query?: string
): boolean {
  const alb = (albumTitle || '').trim();
  const art = (artistName || '').trim();
  const q = (query || '').trim().toLowerCase();

  if (art && /^(?:various artists?|va)$/i.test(art)) {
    return true;
  }
  if (!alb) return false;

  // Never falsely block genuine movie/series titles like "Hit 2", "Hit - 3", "HIT: The Second Case", "Single", "EP"
  if (/^(?:hit\s*[-:]?\s*\d+|hit\s*:\s*the\s+\w+\s+case|single|ep)$/i.test(alb)) {
    return false;
  }

  if (/^(?:top|top\s+charts|old\s*gold|old\s*is\s*gold|chartbusters?|super\s*hits?|jukebox|playlist|greatest\s+hits|the\s+highlights|soft\s+life|reformed)$/i.test(alb)) {
    return true;
  }
  if (/\(\s*remix\s*\)\s*$/i.test(alb) && _trackTitle && !/\bremix\b/i.test(_trackTitle) && !/\bremix\b/i.test(q)) {
    return true;
  }
  if (/\b(?:202[4-9]\s+remastered|remastered\s+202[4-9])\b/i.test(alb) && !/\bremaster/i.test(q)) {
    return true;
  }

  // Multi-segment pipe SEO playlist spam (e.g. "Song | 90s Love Songs | Evergreen Romantic Hits")
  if ((alb.match(/\|/g) || []).length >= 2) {
    return true;
  }

  const albLower = alb.toLowerCase();
  if (albLower === 'lovestruck' && _trackTitle && !/lovestruck/i.test(_trackTitle)) {
    return true;
  }

  if (
    _trackTitle &&
    !/\b(?:soundtrack|motion\s+picture|ost)\b/i.test(alb)
  ) {
    const fromMatch = String(_trackTitle).match(/[\(\[]\s*from\s+["'‘“]+([^"'\”\)\]]{3,})["'’”]*\s*[\)\]]/i);
    if (fromMatch?.[1]) {
      const movieNorm = fromMatch[1].toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
      const albNorm = albLower.replace(/[^a-z0-9\s]/g, ' ').trim();
      const movieWords = movieNorm.split(/\s+/).filter(w => w.length >= 3);
      if (movieWords.length > 0 && !movieWords.some(w => albNorm.includes(w))) {
        return true;
      }
    }
  }

  if (
    EXTRA_COMPILATION_ALBUM_RE.test(alb) ||
    isArtistColonOrAnthologyAlbum(alb, art, _trackTitle) ||
    isGenericMoodSoundtrackAlbum(alb)
  ) {
    return true;
  }

  if (q && q.length >= 4 && albLower === q && !/\|/.test(alb)) {
    return false;
  }

  if (
    COMPILATION_ALBUM_NAME_RE.test(alb) ||
    THEME_COMPILATION_ALBUM_RE.test(alb) ||
    /\bhits(?:\s*(?:\(|\[|,|-|:|\bvol|\b20\d\d|\b19\d\d|\bhindi|\bpunjabi|\bharyanvi|\benglish|\btamil|\btelugu|\bbengali|\bedition))?\s*$/i.test(alb)
  ) {
    return true;
  }

  if (
    /\b(?:midnight\s+romance\s+bollywood|mumbai\s+monsoon\s+drive|sad\s+songs\s+for\s+empty|acoustic\s+covers?|t[\s-]*series\s+acoustics|soft\s+bollywood\s+covers|the\s+unwind\s+mix|grand\s+theft\s+auto\s*(?:vi|6)|gtavi|young\s+manhood|donatable\s+organs|sad\s+hours|dua\s+lipa\s*-\s*live\s+from|dinner\s+with\s+the\s+parents|pura\s+poes[ií]a|game\s+day\s+rap|rediscovered\s+gems|javeda\s+sufiaana)\b/i.test(
      alb
    )
  ) {
    return true;
  }

  return false;
}

export function normalizeArtworkUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Reject SVG fallback URIs, generic placeholders, blank artist silhouettes, cropped UI mock screenshots, stock URLs, and playlist compilation banners
  if (
    trimmed === 'undefined' ||
    trimmed === 'null' ||
    trimmed.startsWith('data:image/svg') ||
    trimmed.includes('icon.svg') ||
    trimmed.includes('default-track') ||
    trimmed.includes('now_playing_cover') ||
    trimmed.includes('/assets/ui/') ||
    trimmed.includes('images.unsplash.com') ||
    /-unknown-(?:19|20)\d{2}-/i.test(trimmed) ||
    isBlankArtistPlaceholderUrl(trimmed) ||
    isCompilationArtworkUrl(trimmed)
  ) {
    return '';
  }

  // Allow user-uploaded raster images (PNG/JPEG/WebP) as custom cover art
  if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }

  // Allow non-UI local bundled assets if any (e.g. /assets/images/*)
  if (trimmed.startsWith('/assets/')) {
    return trimmed;
  }

  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return '';
  }

  // Upgrade http -> https and low-res thumbnails -> 500/600px masters
  let normalized = trimmed
    .replace(/^http:\/\//i, 'https://')
    .replace(/\b(?:30x30bb|60x60bb|100x100bb|170x170bb)\b/gi, '600x600bb')
    .replace(/(?:_|\b)(?:50x50|150x150|250x250)(?=\.|_|$)/gi, (m) =>
      m.startsWith('_') ? '_500x500' : '500x500'
    )
    .replace(/150x150/g, '500x500')
    .replace(/50x50/g, '500x500')
    .replace(/250x250/g, '500x500');

  // Avoid fragile unverified maxresdefault YouTube boxes
  if (/^https?:\/\/i\.ytimg\.com\/vi\/[^/]+\/maxresdefault\.jpg/i.test(normalized)) {
    normalized = normalized.replace(/\/maxresdefault\.jpg/i, '/hqdefault.jpg');
  }

  return normalized;
}

export function generateDistinctiveArtworkUrl(title: string, artist = ''): string {
  const hash = hashString(`${title}_${artist}`);
  const [c1, c2, c3] = EDITORIAL_PALETTES[hash % EDITORIAL_PALETTES.length];
  const angle = (hash % 4) * 45;

  const monogram = (title || 'M')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'M';

  const cleanTitle = (title || 'Audio Track').slice(0, 22).replace(/[<>&"']/g, '');
  const cleanArtist = (artist || 'Master').slice(0, 22).replace(/[<>&"']/g, '');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform="rotate(${angle} .5 .5)">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="55%" stop-color="${c2}" />
        <stop offset="100%" stop-color="${c3}" />
      </linearGradient>
      <linearGradient id="vignette" x1="0%" y1="100%" x2="0%" y2="0%">
        <stop offset="0%" stop-color="#05060f" stop-opacity="0.88" />
        <stop offset="55%" stop-color="#05060f" stop-opacity="0.18" />
        <stop offset="100%" stop-color="#05060f" stop-opacity="0.25" />
      </linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#bg)" />
    <circle cx="300" cy="245" r="158" fill="#000000" fill-opacity="0.22" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2" />
    <circle cx="300" cy="245" r="112" fill="none" stroke="#ffffff" stroke-opacity="0.10" stroke-width="1.5" />
    <circle cx="300" cy="245" r="64" fill="#ffffff" fill-opacity="0.12" />
    <circle cx="300" cy="245" r="16" fill="#05060f" fill-opacity="0.7" />
    <rect width="600" height="600" fill="url(#vignette)" />
    <text x="42" y="84" font-family="system-ui, -apple-system, sans-serif" font-size="38" font-weight="800" fill="#ffffff" fill-opacity="0.6" letter-spacing="3">${monogram}</text>
    <text x="42" y="515" font-family="system-ui, -apple-system, sans-serif" font-size="34" font-weight="800" fill="#ffffff" letter-spacing="-0.5">${cleanTitle}</text>
    <text x="42" y="554" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="500" fill="#cbd5e1" fill-opacity="0.9">${cleanArtist}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generates a dedicated editorial monogram portrait SVG when an artist's verified photo is unavailable.
 * Never displays song titles, album covers, or generic vinyl graphics.
 */
export function generateArtistAvatarUrl(artistName: string): string {
  const cleanName = (artistName || 'Artist').trim();
  const hash = hashString(cleanName.toLowerCase());
  const [c1, c2, c3] = ARTIST_PALETTES[hash % ARTIST_PALETTES.length];
  const words = cleanName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(' ')
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (cleanName.slice(0, 2) || 'AR').toUpperCase();

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500">
    <defs>
      <radialGradient id="g" cx="35%" cy="28%" r="75%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.9" />
        <stop offset="48%" stop-color="${c2}" />
        <stop offset="100%" stop-color="${c1}" />
      </radialGradient>
    </defs>
    <rect width="500" height="500" fill="url(#g)" />
    <circle cx="250" cy="250" r="196" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="2" />
    <circle cx="250" cy="250" r="142" fill="#05060f" fill-opacity="0.22" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5" />
    <text x="250" y="276" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="136" font-weight="800" fill="#ffffff" fill-opacity="0.95" letter-spacing="4">${initials}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getArtistAvatarUrl(artistName: string, imageUrl?: string): string {
  const normalized = normalizeArtworkUrl(imageUrl);
  if (normalized) {
    return normalized;
  }
  return generateArtistAvatarUrl(artistName);
}

export function getTrackArtwork(track?: {
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  highResArtworkUrl?: string;
  customArtworkUrl?: string;
  youtubeVideoId?: string;
}): string {
  if (!track) return generateDistinctiveArtworkUrl('Nova Music', 'Studio');

  const customCover = normalizeArtworkUrl(track.customArtworkUrl);
  if (customCover) {
    return customCover;
  }

  const normalized =
    normalizeArtworkUrl(track.highResArtworkUrl) || normalizeArtworkUrl(track.artworkUrl);

  if (normalized) {
    return normalized;
  }

  if (track.youtubeVideoId && /^[a-zA-Z0-9_-]{8,16}$/.test(track.youtubeVideoId)) {
    return `https://i.ytimg.com/vi/${track.youtubeVideoId}/hqdefault.jpg`;
  }

  return generateDistinctiveArtworkUrl(track.title || 'Track', track.artist || 'Artist');
}
