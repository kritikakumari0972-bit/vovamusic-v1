/**
 * Shared zero-dependency junk/knockoff filter, artist-token disambiguator,
 * compilation album detector, and same-title cover suppression helpers.
 * Safe for Node 22 ESM (explicit .ts import), Vite browser bundles, and esbuild CJS.
 */

export const COMMON_NON_DISTINCTIVE_ARTIST_TOKENS = new Set([
  'the', 'and', 'for', 'with', 'from', 'feat', 'featuring', 'ft', 'vs', 'by', 'of', 'in', 'on', 'to', 'at',
  'official', 'music', 'records', 'record', 'entertainment', 'studio', 'studios', 'band', 'group',
  'project', 'collective', 'productions', 'production', 'channel', 'artist', 'artists', 'unknown',
  'various', 'popular', 'sound', 'sounds', 'audio', 'video', 'label', 'media', 'films', 'film',
  'lil', 'baby', 'king', 'queen', 'young', 'big', 'dj', 'mc', 'mr', 'ms', 'mrs', 'dr', 'sir',
  'shri', 'shree', 'sri', 'pandit', 'pt', 'pujya', 'bhaishri', 'bhaishree', 'ustad', 'master',
  'new', 'old', 'real', 'super', 'hits', 'hit', 'club', 'squad', 'boys', 'girls', 'brothers', 'sisters',
  // High-frequency surnames that must never link two unrelated singers
  'singh', 'kumar', 'kumari', 'khan', 'sharma', 'verma', 'kapoor', 'yadav', 'devi', 'ali',
  'reddy', 'patel', 'gupta', 'mishra', 'roy', 'das', 'jain', 'nair', 'rao', 'pandey', 'tiwari',
  'joshi', 'mehta', 'bose', 'sen', 'malik', 'gill', 'sandhu', 'chowdhury', 'choudhary', 'shankar',
  'bhattacharya', 'mukherjee', 'chatterjee', 'banerjee', 'ghosh', 'kulkarni', 'deshmukh', 'iyer',
  'menon', 'pillai', 'naidu', 'varma', 'agrawal', 'agarwal', 'chauhan', 'rajput', 'thakur',
  'saxena', 'srivastava', 'dubey', 'shukla', 'tripathi', 'sinha', 'sethi', 'khanna', 'malhotra',
  'bhatia', 'arora', 'chopra', 'sood', 'garg', 'bansal', 'mittal', 'goel', 'goyal', 'kaur',
  'ram', 'lal', 'nath', 'prasad', 'raj', 'dev', 'kashyap', 'saini', 'dhillon', 'sidhu', 'randhawa',
  'shetty', 'hegde', 'pawar', 'jadhav', 'shinde', 'chavan', 'ansari', 'qureshi', 'sheikh', 'ahmed',
  'ahmad', 'hussain', 'hassan', 'syed', 'mirza', 'begum', 'dutta', 'dey', 'saha', 'paul',
]);

function normalizeLoose(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCommonMusicTypos(raw: string): string {
  return String(raw || '')
    .replace(/\b(?:gosal|ghosal|ghoshall)\b/gi, 'ghoshal')
    .replace(/\b(?:sherya|sreya)\b/gi, 'shreya')
    .replace(/\barjit\b/gi, 'arijit')
    .replace(/\biran\s+khan\b/gi, 'imran khan')
    .replace(/\bnautial\b/gi, 'nautiyal')
    .replace(/\bmangeskar\b/gi, 'mangeshkar')
    .replace(/\bdosanj\b/gi, 'dosanjh')
    .replace(/\baujlaa\b/gi, 'aujla')
    .replace(/\bbadshaah\b/gi, 'badshah')
    .replace(/\bkesriya\b/gi, 'kesariya')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCoreCatalogLookupQuery(raw: string): string {
  const withoutParenFeat = normalizeCommonMusicTypos(raw).replace(
    /[\(\[]\s*(?:feat\.?|ft\.?|featuring)\b[^)\]]*[\)\]]/gi,
    ' '
  );
  const cleanedFull = normalizeLoose(normalizeCommonMusicTypos(raw));
  const cleaned = normalizeLoose(withoutParenFeat);
  if (!cleaned) return '';
  const words = cleanedFull.split(' ').filter(Boolean);
  if (words.length < 3) return '';
  const core = cleaned
    .replace(/\b(?:with|feat|featuring|ft|by|from|of|in|the|and|version|ver|edition|full|official|audio|video|song|songs|track|tracks|lyrics?|lyrical|hindi|english|tamil|telugu|malayalam|kannada|bengali|punjabi|marathi|gujarati|bhojpuri|female|male|original|gaana|music)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const coreWords = core.split(' ').filter((w) => w.length >= 2);
  if (coreWords.length < 2 || core === cleanedFull) return '';
  return core;
}

export function extractDistinctiveArtistTokens(artist: string, minLen = 3): string[] {
  const tokens = normalizeLoose(artist)
    .split(' ')
    .filter((w) => w.length >= minLen && !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(w));
  return Array.from(new Set(tokens));
}

export function hasWholeWordToken(normalizedHaystack: string, token: string): boolean {
  if (!normalizedHaystack || !token) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(normalizedHaystack);
}

export interface QueryEditAllowances {
  allowRemix: boolean;
  allowSlowed: boolean;
  allowLofi: boolean;
  allowCover: boolean;
  allowAcoustic: boolean;
  allowLive: boolean;
  allowInstrumental: boolean;
  allowKaraoke: boolean;
  allowPhonk: boolean;
  allowMashup: boolean;
  allowCrossover: boolean;
  allowAltVersion: boolean;
  allowReprise: boolean;
  allowBeat: boolean;
  allowRemaster: boolean;
  allowBossa: boolean;
  allowLullaby: boolean;
  allowAcapella: boolean;
  allowAnyVariant: boolean;
}

export function parseQueryEditAllowances(query = ''): QueryEditAllowances {
  const q = normalizeLoose(query);
  const raw = String(query || '').toLowerCase();
  const allowCrossover = /\s+x\s+/i.test(raw) || /\bcrossover\b|\bvs\b/.test(q);
  const allowRemix = /\b(?:remixe?s?|re[\s-]?mixe?s?|rmix|reworks?|bootlegs?|club\s+mix|dj\s+mix|dhol\s+mix|dance\s+mix|vip\s+mix|extended\s+mix|party\s+mix|house|techno|hardstyle|hypertechno|hardtekk|future\s+bass|edm|dj)\b/.test(q) || allowCrossover;
  const allowSlowed = /\b(?:slowed|reverb|reverbed|sped\s+up|speed\s+up|nightcore|daycore|pitched)\b/.test(q);
  const allowLofi = /\b(?:lofi|lo\s+fi|low\s+fidelity|study\s+session|chill\s+beats)\b/.test(q);
  const allowCover = /\b(?:cover(?:s|z)?|covered|tribute|renditions?|reply|remake|sanam|boyce\s+avenue|our\s+last\s+night|first\s+to\s+eleven|postmodern\s+jukebox|geek\s+music|amalee|jalraj|shirley\s+setia|siddharth\s+slathia)\b/.test(q);
  const allowAcoustic = /\b(?:acoustics?|unplugged|restrung)\b/.test(q);
  const allowLive = /\b(?:live|concerts?|tours?|mtv\s+unplugged|tiny\s+desk|sessions?|first\s+take)\b/.test(q);
  const allowInstrumental = /\b(?:instrumentals?|piano|guitar|flute|violin|cello|ukulele|harp|kalimba|saxophone|sax|harmonica|orchestral|orchestra|music\s+box|bgm|8\s*bit|16\s*bit|chiptune|synthwave|fingerstyle)\b/.test(q);
  const allowKaraoke = /\b(?:karaoke|backing\s+tracks?|sing\s+along|minus\s+one)\b/.test(q);
  const allowPhonk = /\b(?:phonks?|drift\s+phonk|brazilian\s+phonk|aggressive\s+phonk|gym\s+phonk|ultrafunk|brazilian\s+funk|funk\s+remix|montagems?)\b/.test(q);
  const allowMashup = /\b(?:mashups?|medleys?|flip|dark\s+flip|dnb\s+flip)\b/.test(q) || allowCrossover;
  const allowAltVersion = /\b(?:version|female|male|sad\s+version|sufi|arabic|punjabi\s+version|hindi\s+version|english\s+version|tamil\s+version|telugu\s+version|bengali\s+version|bhojpuri\s+version|korean\s+version|spanish\s+version|film\s+version|trending\s+version|tv\s+(?:size|version|edit)|edited|alternate|reggaeton|reggae|salsa|country\s+version|rock\s+version|metal\s+version|rap\s+version|ambient\s+version)\b/.test(q);
  const allowReprise = /\b(?:reprise|reloaded|revisited|reimagined|recreated|revival|202\d\s+version)\b/.test(q);
  const allowBeat = /\b(?:type\s+beats?|free\s+beats?|with\s+beats|instrumental\s+beats?|beats\s+by|bass\s+boosted|boosted|8d|9d|16d|24d|32d)\b/.test(q);
  const allowRemaster = /\bremaster(?:ed)?\b/.test(q);
  const allowBossa = /\bbossa\b/.test(q);
  const allowLullaby = /\b(?:lullab(?:y|ies)|for\s+babies|baby\s+sleep|for\s+kids|sleep\s+music|for\s+sleep)\b/.test(q);
  const allowAcapella = /\b(?:acapellas?|acappellas?|a\s+capella|a\s+cappella|vocals?\s+only)\b/.test(q);

  return {
    allowRemix,
    allowSlowed,
    allowLofi,
    allowCover,
    allowAcoustic,
    allowLive,
    allowInstrumental,
    allowKaraoke,
    allowPhonk,
    allowMashup,
    allowCrossover,
    allowAltVersion,
    allowReprise,
    allowBeat,
    allowRemaster,
    allowBossa,
    allowLullaby,
    allowAcapella,
    allowAnyVariant:
      allowRemix || allowSlowed || allowLofi || allowCover || allowAcoustic || allowLive ||
      allowInstrumental || allowKaraoke || allowPhonk || allowMashup || allowAltVersion ||
      allowReprise || allowBeat || allowBossa || allowLullaby || allowAcapella,
  };
}

export const KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE =
  /\b(?:geek\s+music|l'?orchestra\s+cinematique|theishter|animenz|fonzi\s+m|ru'?s\s+piano|amalee|samuel\s+kim|lucas\s+king|pianodeuss|r3\s+music\s+box|orgel\s+sound|music\s+box\s+mania|grissini\s+project|pellek|jonathan\s+young|caleb\s+hyles|natewantstobattle|jubyphonic|will\s+stetson|sati\s+akura|studio\s+yuraki|studio\s+megaane|bongo\s+cat|sandaru\s+sathsara|clay\s+k\s+slider|laza\s+bossa|the\s+lullabeats|lullabeats|lullaby\s+bab(?:y|ies)|lullaby\s+nation|lullaby\s+dream|twinkle\s+twinkle|rockabye\s+baby|sweet\s+little\s+band|kidz\s+bop|kids\s+bop|mini\s+pop\s+kids|kidzone|sing\s+king|karafun|stingray\s+karaoke|party\s+tyme\s+karaoke|mega\s+tracks\s+karaoke|sunfly|zoom\s+karaoke|prosound|ameritz|zzang|the\s+hit\s+crew|hit\s+crew|the\s+karaoke\s+channel|boyce\s+avenue|kurt\s+hugo\s+schneider|madilyn\s+bailey|conor\s+maynard|leroy\s+sanchez|first\s+to\s+eleven|our\s+last\s+night|no\s+resolve|alex\s+goot|sam\s+tsui|j\.?fla|emma\s+heesters|jasmine\s+thompson|sofia\s+karlberg|anthem\s+lights|acoustictrench|the\s+piano\s+guys|brooklyn\s+duo|simply\s+three|2cellos|piano\s+dreamers|francesco\s+parrino|costantino\s+carrara|gamazda|music\s+travel\s+love|scary\s+pockets|postmodern\s+jukebox|frog\s+leap\s+studios|vitamin\s+string\s+quartet|midnite\s+string\s+quartet|pickin'?\s+on|8[\s-]?bit\s+universe|8[\s-]?bit\s+arcade|arcade\s+player|united\s+studio\s+orchestra|countdown\s+singers|the\s+covers?\s+band|smooth\s+jazz\s+all\s+stars|party\s+hit\s+kings|tribute\s+players|power\s+music(?:\s+workout)?|music\s+lab\s+collective|chart\s+trax|midifine|cc\s+entertainment|studio\s+sound\s+group|sanam\s*\(band\)|jalraj|shirley\s+setia|siddharth\s+slathia|shilpa\s+anand|the\s+unknown\s+songbird|sax\s+girl|brefin\s+neutor|remix\s+kingz|tommymuzzic|sandeep\s+hits|slow\s+hindi|tuneit|ajima|little\s+fictions|fenekot|amazonics|ashley\s+price|luana\s+santosx|k\.attacks_an|amritbeatx|dhruv\s+gandhi|glowave|pianoflood|emeraldwave|melodyz\s+town|atlantic\s+notes|instrutalica|whoss\s+records|allude\s+collective|chartwave|vynx\s+dance|hardaf|lumina\s+lux|deep\s+wave|novacore|nøvacore|void\s+district|joongle|jenny\s+clifford|ragged\s+insomnia|nu\s+rock\s+city|northern\s+lights\s+quintet|your\s+anxiety\s+buddy|dark\s+vibes|sad\s+vibes|lofi\s+vibes|melody\s+fall|revolutionary\s+singer|sound\s+tower|goldplay|ted\s+sheeran|ed\s+sheerand|lankybox|btunes|reggaesta|coverz|vincofficial|neoma\s+grupo|jay\s+speaks|the\s+nostal\s+days|flowwprod|ony9rmx|fayv|vibie|mirshad\s+bin\s+moideen|kuvi\s+muzic|vdj\s+fly|heiseicityradio|kids\s+of\s+the\s+forest|nickytine|7clouds|john\s+goldblum|stephan\s+moccio|monohori\s+singh|superstar\s+202\d|sleepy\s+baby|baby\s+lullaby|baby\s+sleep|peaceful\s+baby|relaxing\s+piano|anupam\s+amod|reggaeneration|the\s+academy\s+allstars|academy\s+allstars|acoustic\s+heartstrings|acoustic\s+sunsets|dev\s+filmy\s+music|ambient\s+aura|dreamy\s+dynamics|calming\s+cadence|tranquil\s+tones|peaceful\s+pulses|gentle\s+grooves|soothing\s+soundscapes|mellow\s+melodies|max\s+box\s+official|vanz\s+artiste|manav\s+p\.?\s*m|kritisundar\s+dhibar|sukhneet\s+kaur|manik\s+pandita|abinash\s+babu|slowed\s+vibes|reverb\s+king|suno\s+ai|udio\s+ai|dj\s+tapori|dj\s+remix\s+king|trending\s+reels|viral\s+shorts|capcut\s+music|status\s+zone|bass\s+club\s+official|tiktok\s+sounds|yt\s+shorts\s+music)\b|ch[oó]r\s+politechniki/i;

export const ARTIST_NOISE_DOT_SUFFIX_RE =
  /\.(?:piano|guitar|flute|violin|sax|cello|live|band|official|music|covers?|beats?|lofi|remix)\b/i;

export const PURE_COVER_BAND_OR_ALBUM_RE =
  /\b(?:sanam\s*\(band\)|jalraj|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|unwind\s+mix|covers?\s+at\s+work|soft\s+bollywood\s+covers?|(?:bollywood|classic|retro|old)\s+revisited|revisited\s+vol|dil\s+vil\s+pyar\s+vyar|shirley\s+setia|siddharth\s+slathia|shilpa\s+anand|steven\s+williams|recreated|coverz)\b/i;

const SAFE_X_TITLE_ALLOWLIST_RE =
  /\b(?:spy\s+x\s+family|hunter\s+x\s+hunter|high\s+school\s+dxd|generation\s+x|monsta\s+x|tomorrow\s+x\s+together|lil\s+nas\s+x|x\s+gon|mr\.?\s+x|planet\s+x|space\s+x|triple\s+x|macross\s+x|project\s+x|malcolm\s+x|megaman\s+x|mega\s+man\s+x|racer\s+x|static[\s-]+x|x[\s-]+men|final\s+fantasy\s+x)\b/i;

export function isKnownCoverOrKnockoffArtist(artist: string, query = ''): boolean {
  const raw = String(artist || '').trim();
  if (!raw) return false;
  const qNorm = normalizeLoose(query);
  const credits = raw
    .split(/[,;&\/]+|\b(?:feat|ft|featuring|with)\.?\b/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const qAllow = parseQueryEditAllowances(query);
  for (const credit of credits) {
    const cNorm = normalizeLoose(credit);
    if (!cNorm) continue;
    // Always preserve if user explicitly named this artist
    if (qNorm && (qNorm.includes(cNorm) || (cNorm.length >= 6 && hasWholeWordToken(qNorm, cNorm)))) {
      continue;
    }
    if (cNorm === 'sanam' || cNorm === 'sanam band') {
      if (qNorm && hasWholeWordToken(qNorm, 'sanam')) continue;
      return true;
    }
    if (cNorm === 'jima') return true;
    if (ARTIST_NOISE_DOT_SUFFIX_RE.test(credit)) return true;
    const m = credit.match(KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE);
    if (m) {
      const matchedPhrase = normalizeLoose(m[0]);
      if (matchedPhrase === 'mirshad bin moideen' && (qAllow.allowSlowed || qAllow.allowLofi)) {
        continue;
      }
      if (!qNorm || !matchedPhrase || !qNorm.includes(matchedPhrase)) {
        return true;
      }
    }
  }
  return false;
}

export function isUnrequestedXMashupTitle(title: string, query = ''): boolean {
  const raw = String(title || '').trim();
  if (!raw) return false;
  const allow = parseQueryEditAllowances(query);
  if (allow.allowMashup || allow.allowCrossover || allow.allowRemix) return false;
  if (SAFE_X_TITLE_ALLOWLIST_RE.test(raw)) return false;
  // Strip featured credits & parenthetical "(From ...)" so artist collabs like "(feat. Lil Nas X)" don't trigger
  const stripped = raw
    .replace(/[\(\[]\s*(?:feat|ft|featuring|with)\.?\s+[^)\]]+[\)\]]/gi, ' ')
    .replace(/[\(\[]\s*from\s+[^)\]]+[\)\]]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /[a-z0-9]{2,}\.?\s+[x×]\s+[a-z0-9]{2,}/i.test(stripped);
}

const SEO_SPAM_ARTIST_SUFFIX_RE =
  /\b(?:songs?|hits?|playlist|jukebox|mp3|full\s+album|all\s+songs?|best\s+songs?|top\s+songs?|nonstop|non[\s-]*stop)\s*$/i;

const KNOWN_SEARCHED_ARTIST_SPAM_RE =
  /\b(?:atif\s+aslam|arijit\s+singh|shreya\s+ghoshal|sonu\s+nigam|jubin\s+nautiyal|neha\s+kakkar|diljit\s+dosanjh|sidhu\s+moose\s*wala|karan\s+aujla|badshah|honey\s+singh|kishore\s+kumar|lata\s+mangeshkar|mohammed\s+rafi|kumar\s+sanu|udit\s+narayan|alka\s+yagnik|darshan\s+raval|armaan\s+malik|taylor\s+swift|ed\s+sheeran|the\s+weeknd|imagine\s+dragons|dua\s+lipa|billie\s+eilish|bruno\s+mars|eminem|drake|justin\s+bieber|alan\s+walker|linkin\s+park|coldplay|sabrina\s+carpenter|ali\s+sethi|pritam|a\.?\s*r\.?\s*rahman)\b/i;

/**
 * Detects SEO spam-farm uploads titled "<Famous Artist> Songs", "<Artist> Hits",
 * or literally named after the queried artist by an unrelated artist/album (e.g.
 * "Atif Aslam Songs" by Dreamy Dynamics, or "laundry room organization" on album "atif aslam songs").
 */
export function isSeoArtistSongsTitleSpam(
  title?: string,
  artist?: string,
  query?: string,
  album?: string
): boolean {
  const tNorm = normalizeLoose(title || '');
  const aNorm = normalizeLoose(artist || '');
  const albNorm = normalizeLoose(album || '');
  const qNorm = normalizeLoose(query || '');

  // Album stuffed with "<famous artist> songs/hits/playlist"
  if (albNorm && SEO_SPAM_ARTIST_SUFFIX_RE.test(albNorm)) {
    const albBase = albNorm.replace(SEO_SPAM_ARTIST_SUFFIX_RE, '').trim();
    if (albBase && KNOWN_SEARCHED_ARTIST_SPAM_RE.test(albBase) && !aNorm.includes(albBase)) {
      return true;
    }
    if (qNorm && albBase === qNorm && aNorm && !aNorm.includes(qNorm) && !qNorm.includes(aNorm)) {
      return true;
    }
  }

  if (!tNorm) return false;

  // Title literally named "<famous artist> songs/hits/playlist" or bare "<famous artist>" by someone else
  const tBase = tNorm.replace(SEO_SPAM_ARTIST_SUFFIX_RE, '').trim();
  const hasSpamSuffix = SEO_SPAM_ARTIST_SUFFIX_RE.test(tNorm);
  if (tBase && KNOWN_SEARCHED_ARTIST_SPAM_RE.test(tBase)) {
    const artistIsThatPerson = aNorm && (aNorm.includes(tBase) || hasWholeWordToken(aNorm, tBase));
    if (!artistIsThatPerson && (hasSpamSuffix || tNorm === tBase)) {
      return true;
    }
  }

  // Generic query-mirroring spam: title === "<query> songs" or title === "<query>" by a totally different artist
  if (qNorm && qNorm.length >= 5 && hasSpamSuffix && tBase === qNorm && aNorm && !aNorm.includes(qNorm)) {
    return true;
  }

  return false;
}

export function isUnrequestedJunkOrSlopTrack(params: {
  title?: string;
  artist?: string;
  album?: string;
  query?: string;
  playCount?: number;
}): boolean {
  const title = String(params.title || '').trim();
  const artist = String(params.artist || '').trim();
  const album = String(params.album || '').trim();
  const query = String(params.query || '').trim();
  const qNorm = normalizeLoose(query);
  const allow = parseQueryEditAllowances(query);
  const combined = `${title} ${artist} ${album}`.trim();
  const titleAndAlbum = `${title} ${album}`.trim();
  if (!combined) return false;

  if (isKnownCoverOrKnockoffArtist(artist, query)) return true;

  // Check album for known cover-farm branding (unless queried)
  if (album && KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE.test(album)) {
    const m = album.match(KNOWN_COVER_OR_KNOCKOFF_ARTIST_RE);
    const matched = m ? normalizeLoose(m[0]) : '';
    if (matched === 'mirshad bin moideen' && (allow.allowSlowed || allow.allowLofi)) {
      // Allow official slowed/reverb producer credits when explicitly requested
    } else if (!qNorm || !matched || !qNorm.includes(matched)) return true;
  }

  // Always block pure non-music spam, jukeboxes, Reels/Shorts/CapCut edits, and AI slop unless explicitly typed in query
  const nonMusicSpamRe =
    /\b(?:whatsapp\s+status(?:\s+video)?|status\s+video|ringtone|caller\s+tune|teaser|trailer|motion\s+poster|making\s+of|making\s+video|behind\s+the\s+scenes|interview|podcast|reaction|tutorial|how\s+to\s+play|guitar\s+chords|piano\s+chords|guitar\s+tabs|audio\s+film|audio\s+story|full\s+movie\s+audio|(?:\d+|one|two|three|five)\s*hours?(?:\s+(?:non[\s-]?stop|songs?|mix|loop))?|1\s*hr|10\s*hr|white\s+noise|binaural\s+beats|delta\s+waves|asmr|music\s+therapy|dog\s+music|pet\s+music|meditation\s+music|tabata|parody|spoof|chipmunks?|roblox\s+song|lankybox|unreleased|unrealesed|leaked|snippet|soundtrack\s+snippet|jhankar|ai\s+cover|ai\s+version|ai\s+voice|ai\s+generated|suno\s*ai|udio\s*ai|the\s+masked\s+singer|amv|dreamworks\s+animation|laundry\s+room|room\s+organization|house\s+cleaning|deep\s+cleaning|dish\s+washing|folding\s+clothes|decluttering|chore\s+music|with\s+dialogue|movie\s+dialogue|film\s+dialogue|dialogue\s+mix|shayari\s+version|shinchan\s+voice|doraemon\s+voice|cartoon\s+voice|girl\s+voice|boy\s+voice|baby\s+voice|robot\s+voice|funny\s+voice|in\s+[a-z]{3,18}\s+voice|capcut(?:\s+(?:template|edit|trend))?|velocity\s+edit|alight\s+motion|edit\s+audio|trending\s+reels|reels\s+song|yt\s+shorts|youtube\s+shorts|full\s+jukebox|audio\s+jukebox|video\s+jukebox|non[\s-]?stop\s+jukebox|top\s+(?:10|15|20|25|30|50|100)\s+(?:songs?|hits?|bhajans?|tracks?)|car\s+bass\s+mix|full\s+bass\s+mix|dj\s+tapori|banjo\s+mix|dholki\s+mix|halgi\s+mix|pad\s+mix|mp3\s+song|full\s+hd\s+(?:song|video)|1080p|4k\s+(?:ultra\s+)?(?:hd\s+)?video|free\s+download|earrape|meme\s+song|roast\s+song|tiktok\s+classics(?:\s+version)?|memes\s*&\s*viral(?:\s+hits)?|filmorchester)\b|הזמר\s+במסכה/i;
  if (nonMusicSpamRe.test(combined)) {
    const m = combined.match(nonMusicSpamRe);
    const matched = m ? normalizeLoose(m[0]) : '';
    if (!qNorm || !matched || !qNorm.includes(matched)) return true;
  }

  // Block SEO playlist/spam titles stuffed with "<query/artist> songs|hits|playlist|collection|jukebox|mp3"
  if (isSeoArtistSongsTitleSpam(title, artist, query, album)) {
    return true;
  }

  // Unrequested cover / tribute / sound-alike / rendition / reply tags
  if (!allow.allowCover) {
    if (
      /\b(?:coverz|covers?|covered\s+by|cover\s+by|tribute|made\s+famous\s+by|originally\s+performed\s+by|in\s+the\s+style\s+of|sound[\s-]?alike|rendition|piano\s+rendition|english\s+rendition|hindi\s+rendition|female\s+reply|male\s+reply|reply\s+version|inspired\s+by(?!\s+(?:the\s+)?(?:motion\s+picture|film|movie|series|show|anime|game|original))|version\s+by)\b/i.test(
        combined
      )
    ) {
      return true;
    }
  }

  if (!allow.allowKaraoke && /\b(?:karaoke|backing\s+track|sing[\s-]?along|minus\s+one)\b/i.test(combined)) {
    return true;
  }

  if (!allow.allowLullaby && /\b(?:lullab(?:y|ies)|for\s+babies|for\s+kids|for\s+sleep|sleep\s+music|baby\s+sleep)\b/i.test(combined)) {
    return true;
  }

  if (!allow.allowBossa && /\b(?:breeze\s+of\s+bossa|bossa\s+nova\s+(?:version|cover|mix))\b/i.test(combined)) {
    return true;
  }

  if (
    !allow.allowInstrumental &&
    /\b(?:piano\s+(?:chill|special|version|cover|arrangement|rendition|tribute|house)|arr\.?\s+[^)\]]{0,40}\s+for\s+piano|\bfor\s+piano\b|guitar\s+(?:version|cover|loop)|flute\s+(?:version|cover|fusion)|violin\s+(?:version|cover)|cello\s+(?:version|cover)|ukulele\s+(?:version|cover)|harp\s+(?:version|cover)|kalimba\s+(?:version|cover)|saxophone\s+(?:version|cover)|soprano\s+saxophone|harmonica\s+(?:version|cover)|orchestral\s+(?:version|cover)|music\s+box|8[\s-]?bit|16[\s-]?bit|chiptune|synthwave|instrumental|string\s+quartet|fingerstyle|sample\s+loop|folk\s+fusion)\b/i.test(
      combined
    )
  ) {
    return true;
  }

  if (
    !allow.allowBeat &&
    /\b(?:type\s+beat|free\s+beat|with\s+beats|beats\s+by|bass\s+boosted|(?:\d+d)\s*audio|\b(?:8d|9d|16d|24d|32d)\b)\b/i.test(
      titleAndAlbum
    )
  ) {
    return true;
  }

  if (!allow.allowPhonk && /\b(?:phonk|ultrafunk|brazilian\s+funk|montagem)\b/i.test(combined)) {
    return true;
  }

  if (
    !allow.allowRemix &&
    !shouldAllowStudioRemixEdition(title, artist, album, query, params.playCount || 0) &&
    /\b(?:remix|rmix|rework|bootleg|future\s+bass|slap\s+house|tech\s+house|afro\s+house|deep\s+house|piano\s+house|chill\s+house|hardstyle|hypertechno|hardtekk|techno|(?:club|dj|dhol|dance|dancehall|dub(?:\s*up)?|party|mega|trap|house|tapori)\s+mix|tiktok\s+(?:remix|edit))\b/i.test(
      titleAndAlbum
    )
  ) {
    return true;
  }

  if (
    !allow.allowSlowed &&
    /\b(?:super\s+slowed|slowed(?:\s+down)?|reverb|reverbed|sped\s+up|speed\s+up|nightcore|daycore|pitched\s+(?:up|down))\b/i.test(
      titleAndAlbum
    )
  ) {
    return true;
  }

  if (
    !allow.allowLofi &&
    /\b(?:lo[\s-]?fi|low\s+fidelity|study\s+session|for\s+study)\b/i.test(titleAndAlbum)
  ) {
    return true;
  }

  if (!allow.allowMashup && /\b(?:mashup|dnb\s+flip|lofi\s+flip|lo-fi\s+flip|dark\s+flip|trap\s+flip|house\s+flip|drill\s+flip|phonk\s+flip|bass\s+flip)\b|\(\s*[^)]*\bflip\b[^)]*\)/i.test(titleAndAlbum)) {
    return true;
  }

  if (!allow.allowAcapella && /\b(?:vocals?\s*only|acapp?ella|a\s*capp?ella)\b/i.test(titleAndAlbum)) {
    return true;
  }

  if (
    !allow.allowAcoustic &&
    /(?:[\(\[]\s*[^)\]]*\b(?:unplugged|acoustic|restrung)\b[^)\]]*[\)\]]|\s+[-–—]\s*(?:unplugged|acoustic|restrung)\b|\b(?:acoustic\s+(?:version|cover|session)|unplugged\s+(?:version|cover|session)|t[\s-]*series\s+acoustics|mtv\s+unplugged)\b)/i.test(
      titleAndAlbum
    )
  ) {
    return true;
  }

  if (
    !allow.allowLive &&
    Boolean(query) &&
    /(?:[\(\[]\s*[^)\]]*\b(?:live(?:\s*(?:at|in|from|version|session|acoustic|\/acoustic|performance))?|in\s+concert)\b[^)\]]*[\)\]]|\s+[-–—]\s*live(?:\s+(?:at|in|from|version|session|20\d\d|19\d\d))?\b|\blive\s+(?:from\s+(?!the\s+moon\b)(?:the\s+)?[a-z]{3,}|at\s+(?:the\s+)?(?:royal\s+albert|wembley|madison|o2|apollo|bbc|coachella)|in\s+(?:vegas|las\s+vegas|concert|paris|london|tokyo|texas|mexico|madrid|berlin|new\s+york)|\/acoustic)\b|\bapple\s+music\s+live\b)/i.test(
      titleAndAlbum
    )
  ) {
    return true;
  }

  if (
    !allow.allowAltVersion &&
    /\b(?:punjabi|hindi|english|arabic|tamil|telugu|bengali|bhojpuri|kannada|malayalam|marathi|gujarati|spanish|korean|french|indian|sufi|film|on\s+vacation|reggae|reggaeton|ambient|country|rock|metal|rap|extended|short|trending|tiktok\s+classics|classics|stripped\s+back)\s+version\b/i.test(
      title
    )
  ) {
    return true;
  }

  if (
    !allow.allowAltVersion &&
    /\b(?:punjabi|hindi|english|arabic|tamil|telugu|bengali|bhojpuri)\s+(?:female|male)\s+version\b/i.test(
      title
    )
  ) {
    return true;
  }

  if (
    !allow.allowReprise &&
    /\b(?:reimagined|recreated|revisited|reloaded|restrung|re[\s-]*recorded|stripped\s+back|20(?:1\d|2\d)\s+version)\b/i.test(
      title
    )
  ) {
    return true;
  }

  // Unrequested "Song A x Song B" mashups
  if (isUnrequestedXMashupTitle(title, query)) {
    return true;
  }

  return false;
}

export const EXTRA_COMPILATION_ALBUM_RE =
  /\b(?:summer\s+days\s+soundtrack|winter\s+days\s+soundtrack|morning\s+coffee\s+soundtrack|workout\s+soundtrack|road\s*trip\s+soundtrack|study\s+soundtrack|chill\s+soundtrack|party\s+soundtrack|classic\s+hindi\s+soundtracks?|hindi\s+soundtracks?\s*:|vision\s+board\s+frequencies(?:\s+\d{4})?|nkotbsb|pump\s+up\s+songs?|all\s+rounder|parichay\s*[-–—]\s*an\s+inr?oduction|musical\s+geniuses|breeze\s+of\s+bossa|study\s+session|for\s+babies|piano\s+chill|pyar\s+wali\s+groove|desi\s+hip[\s-]*hop\s+vibes|divine\s+melodies|hanuman\s+bhakti\s+geet|bhakti\s+geet|coverz|ghoomar\s+vol\.?\s*\d+|world\s+music\s+day|best\s+of\s+bollywood|bollywood\s+hits|volume\s+(?:[2-9]|\d{2,})|hits\s*&\s*memories|memories\s+vol\.?\s*\d+|superhits\s+of|evergreen\s+classics|golden\s+voices|timeless\s+classics|feel\s+good\s+(?:hits|vibes|songs|pop)|throwback\s+(?:hits|pop|thursday|classics|20\d\d|90s|00s)|mood\s+booster|chill\s+out\s+(?:hits|vibes|mix|sessions)|driving\s+(?:hits|songs|anthem|playlist)|late\s+night\s+(?:vibes|feels|drives|chill)|coffee\s+house\s+(?:hits|vibes|chill)|hits?\s+furious|hit\s+explosion|morning\s+hanuman\s+bhajans?|meri\s+aawaaz\s+hi\s+pehchaan|love\s+dose\s+(?:arijit|armaan|shreya|atif|kk|sonu|jubin|neha|badshah|honey)|revisited\s+sanam|orphan\s+loops|music\s+from\s*:\s*8\s+mile|loose\s+yourself|re[\s-]*imagined|indian\s+trap|acoustic\s+guitar\s+renditions?|from\s+the\s+first\s+take|full\s+jukebox|non[\s-]?stop\s+jukebox|trending\s+reels|viral\s+shorts|capcut\s+hits?|tiktok\s+classics|memes\s*&\s*viral(?:\s+hits)?)\b|^silent\s+waves$|^soundtrack\s+20\d\d$/i;

const MAJOR_COMPILATION_COLON_ARTISTS_RE =
  /\b(?:arijit\s+singh|shreya\s+ghoshal|atif\s+aslam|pritam|sonu\s+nigam|kishore\s+kumar|lata\s+mangeshkar|mohammed\s+rafi|kumar\s+sanu|udit\s+narayan|alka\s+yagnik|jubin\s+nautiyal|neha\s+kakkar|kk|shaan|darshan\s+raval|armaan\s+malik|ankit\s+tiwari|badshah|diljit\s+dosanjh|yo\s+yo\s+honey\s+singh|honey\s+singh|a\.?\s*r\.?\s*rahman|mohit\s+chauhan|asha\s+bhosle|mukesh|jagjit\s+singh|vishal\s+mishra|b\s+praak|sachet\s+tandon|mithoon|sunidhi\s+chauhan|shankar\s+jaikishan|r\.?\s*d\.?\s*burman|s\.?\s*d\.?\s*burman|rahat\s+fateh\s+ali\s+khan)\b/i;

/**
 * Detects label playlist/anthology albums formatted like "Love Dose : Arijit Singh"
 * or multi-movie anthologies listing 2+ release years like "Movie A (1954), Movie B (1960)".
 */
export function isArtistColonOrAnthologyAlbum(
  albumTitle?: string,
  artistName?: string,
  trackTitle?: string
): boolean {
  const alb = String(albumTitle || '').trim();
  if (!alb) return false;

  // Multi-year anthology: e.g. "Dhobi Doctor (1954), Dil Apna Aur Preet Parai (1960), Volume 31"
  const yearParenMatches = alb.match(/\((?:19|20)\d{2}\)/g);
  if (yearParenMatches && yearParenMatches.length >= 2) {
    return true;
  }

  // Note: "Just Lose It" is only a compilation-like single B-side when the track is NOT "Just Lose It"
  if (/^just\s+lose\s+it$/i.test(alb)) {
    const tNorm = normalizeLoose(trackTitle || '');
    return Boolean(tNorm && !tNorm.includes('just lose it'));
  }

  const colonIdx = alb.indexOf(':');
  if (colonIdx >= 2 && colonIdx <= 40) {
    const left = alb.slice(0, colonIdx).trim();
    const right = alb.slice(colonIdx + 1).trim();
    if (left && right) {
      const leftNorm = normalizeLoose(left);
      const rightNorm = normalizeLoose(right);
      const tNorm = normalizeLoose(trackTitle || '');
      const aNorm = normalizeLoose(artistName || '');
      const trackMatchesLeft = Boolean(tNorm && leftNorm && (tNorm.includes(leftNorm) || leftNorm.includes(tNorm)));
      if (!trackMatchesLeft) {
        if (MAJOR_COMPILATION_COLON_ARTISTS_RE.test(rightNorm)) {
          return true;
        }
        if (aNorm && rightNorm.split(' ').length >= 2 && (rightNorm === aNorm || hasWholeWordToken(aNorm, rightNorm))) {
          return true;
        }
        const artTokens = extractDistinctiveArtistTokens(aNorm, 3);
        if (artTokens.length >= 2 && artTokens.filter((tok) => hasWholeWordToken(rightNorm, tok)).length >= 2) {
          return true;
        }
      }
    }
  }

  // "Title - Artist (Vol. 5)" or "Kishore Da - All Rounder"
  if (/\b(?:kishore\s+da|lata\s+ji|rafi\s+sahab|pancham\s+da)\s*[-–—:]/i.test(alb)) {
    return true;
  }

  return false;
}

export function isGenericMoodSoundtrackAlbum(albumTitle?: string): boolean {
  const alb = String(albumTitle || '').trim();
  if (!alb) return false;
  if (/\bsoundtracks\b/i.test(alb)) return true; // plural anthology ("Classic Hindi Soundtracks")
  return /\b(?:summer|winter|spring|autumn|fall|sunny|rainy|monsoon|morning|evening|night|midnight|weekend|holiday|vacation|workout|gym|running|cardio|study|focus|sleep|chill|relax|coffee|dinner|cooking|party|road\s*trip|driving|commute|wedding|romantic|sad|happy|feel\s*good|throwback|vibes?|mood|days?)\s+soundtrack\b/i.test(
    alb
  );
}

export interface CanonicalAlbumAnchor {
  title: string;
  artist: string;
  album: string;
}

export const CANONICAL_ALBUM_ANCHORS: CanonicalAlbumAnchor[] = [
  { title: 'saiyaara', artist: 'mohit chauhan', album: 'ek tha tiger' },
  { title: 'saiyaara', artist: 'sohail sen', album: 'ek tha tiger' },
  { title: 'lose yourself', artist: 'eminem', album: '8 mile' },
  { title: 'mockingbird', artist: 'eminem', album: 'encore' },
  { title: 'i want it that way', artist: 'backstreet boys', album: 'millennium' },
  { title: 'night changes', artist: 'one direction', album: 'four' },
  { title: 'the nights', artist: 'avicii', album: 'the days nights' },
  { title: 'blinding lights', artist: 'the weeknd', album: 'after hours' },
  { title: 'shape of you', artist: 'ed sheeran', album: 'divide' },
  { title: 'levitating', artist: 'dua lipa', album: 'future nostalgia' },
  { title: 'espresso', artist: 'sabrina carpenter', album: 'short n sweet' },
  { title: 'die with a smile', artist: 'lady gaga', album: 'mayhem' },
  { title: 'see you again', artist: 'wiz khalifa', album: 'furious 7' },
  { title: 'believer', artist: 'imagine dragons', album: 'evolve' },
  { title: 'counting stars', artist: 'onerepublic', album: 'native' },
  { title: 'faded', artist: 'alan walker', album: 'different world' },
  { title: 'in the end', artist: 'linkin park', album: 'hybrid theory' },
  { title: 'tum hi ho', artist: 'arijit singh', album: 'aashiqui 2' },
  { title: 'apna bana le', artist: 'arijit singh', album: 'bhediya' },
  { title: 'kesariya', artist: 'arijit singh', album: 'brahmastra' },
  { title: 'channa mereya', artist: 'arijit singh', album: 'ae dil hai mushkil' },
  { title: 'love dose', artist: 'honey singh', album: 'desi kalakaar' },
  { title: 'kalaastar', artist: 'honey singh', album: 'honey 3 0' },
  { title: 'tum se', artist: 'varun jain', album: 'teri baaton mein aisa uljha jiya' },
  { title: 'tum se hi', artist: 'mohit chauhan', album: 'jab we met' },
  { title: 'mere sapno ki rani', artist: 'kishore kumar', album: 'aradhana' },
  { title: 'mere sapnon ki rani', artist: 'kishore kumar', album: 'aradhana' },
  { title: 'pal pal dil ke paas', artist: 'kishore kumar', album: 'blackmail' },
  { title: 'ajeeb dastan hai yeh', artist: 'lata mangeshkar', album: 'dil apna aur preet parai' },
  { title: 'woh lamhe', artist: 'atif aslam', album: 'zeher' },
  { title: 'woh lamhe woh baatein', artist: 'atif aslam', album: 'zeher' },
  { title: 'pehli nazar mein', artist: 'atif aslam', album: 'race' },
  { title: 'tu jaane na', artist: 'atif aslam', album: 'ajab prem ki ghazab kahani' },
  { title: 'tera hone laga hoon', artist: 'atif aslam', album: 'ajab prem ki ghazab kahani' },
  { title: 'raataan lambiyan', artist: 'jubin nautiyal', album: 'shershaah' },
  { title: 'chaleya', artist: 'arijit singh', album: 'jawan' },
  { title: 'blue bird', artist: 'ikimonogakari', album: 'my song your song' },
  { title: 'gurenge', artist: 'lisa', album: 'leo nine' },
  { title: 'unravel', artist: 'tk from ling tosite sigure', album: 'fantastic magic' },
  { title: 'tip tip barsa paani', artist: 'udit narayan', album: 'mohra' },
  { title: 'pehla nasha', artist: 'udit narayan', album: 'jo jeeta wohi sikandar' },
  { title: 'zara zara', artist: 'bombay jayashri', album: 'rehnaa hai terre dil mein' },
  { title: 'gulabi aankhen', artist: 'mohammed rafi', album: 'the train' },
  { title: 'lag ja gale', artist: 'lata mangeshkar', album: 'woh kaun thi' },
  { title: 'hanuman chalisa', artist: 'hariharan', album: 'shri hanuman chalisa' },
  { title: 'shree hanuman chalisa', artist: 'hariharan', album: 'shri hanuman chalisa' },
  { title: 'pehle bhi main', artist: 'vishal mishra', album: 'animal' },
  { title: 'shayad', artist: 'arijit singh', album: 'love aaj kal' },
  { title: 'gerua', artist: 'arijit singh', album: 'dilwale' },
  { title: 'phir bhi tumko chaahunga', artist: 'arijit singh', album: 'half girlfriend' },
  { title: 'agar tum saath ho', artist: 'alka yagnik', album: 'tamasha' },
  { title: 'kal ho naa ho', artist: 'sonu nigam', album: 'kal ho naa ho' },
  { title: 'namo namo', artist: 'amit trivedi', album: 'kedarnath' },
  { title: 'jaan nisaar', artist: 'arijit singh', album: 'kedarnath' },
  { title: 'jaan nisaar', artist: 'amit trivedi', album: 'kedarnath' },
  { title: 'pal pal dil ke paas', artist: 'arijit singh', album: 'pal pal dil ke paas' },
  { title: 'pal pal dil ke paas title track', artist: 'arijit singh', album: 'pal pal dil ke paas' },
  { title: 'ajab si', artist: 'kk', album: 'om shanti om' },
  { title: 'aankhon mein teri', artist: 'kk', album: 'om shanti om' },
  { title: 'tere bina', artist: 'a r rahman', album: 'guru' },
  { title: 'kun faya kun', artist: 'a r rahman', album: 'rockstar' },
];

export function matchesCanonicalAlbumAnchor(title: string, artist: string, album: string): boolean {
  const t = normalizeLoose(title).replace(/\b(?:from|feat|ft|with)\b.*$/, '').trim();
  const a = normalizeLoose(artist);
  const alb = normalizeLoose(album);
  if (!t || !a || !alb) return false;
  return CANONICAL_ALBUM_ANCHORS.some(
    (anchor) =>
      (t === anchor.title || t.startsWith(`${anchor.title} `)) &&
      hasWholeWordToken(a, anchor.artist) &&
      (alb === anchor.album || hasWholeWordToken(alb, anchor.album))
  );
}

export function isSelfTitledOrEmptyAlbum(album: string | undefined, coreTitle: string): boolean {
  const albNorm = normalizeLoose(album || '')
    .replace(/\b(?:original\s+motion\s+picture\s+soundtrack|motion\s+picture\s+soundtrack|soundtrack|ost|single|ep|deluxe|edition|remastered|remaster)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const tNorm = normalizeLoose(coreTitle);
  if (!albNorm || !tNorm) return true;
  return albNorm === tNorm || albNorm.includes(tNorm) || tNorm.includes(albNorm);
}

export interface CoverSuppressionTrackInfo {
  coreTitle: string;
  artist: string;
  album?: string;
  playCount: number;
  effRank: number;
  sourceCount: number;
  isCanonical: boolean;
  hasRegistry: boolean;
  variantTag: string;
}

const STUDIO_REMIX_SPAM_BLOCK_RE =
  /\b(?:tiktok\s+(?:remix|edit)|dj\s+(?:remix|mix)|(?:club|dhol|dance|dancehall|dub(?:\s*up)?|party|mega|trap|house|tapori|banjo|dholki|halgi|pad|car\s+bass|full\s+bass)\s+mix|bootleg|future\s+bass|slap\s+house|tech\s+house|afro\s+house|deep\s+house|piano\s+house|chill\s+house|hardstyle|hypertechno|hardtekk|techno|capcut|yt\s+shorts|trending\s+reels)\b/i;

const OFFICIAL_FEATURED_STAR_VOCALISTS_RE =
  /\b(?:shreya\s+ghoshal|arijit\s+singh|sunidhi\s+chauhan|sonu\s+nigam|alka\s+yagnik|udit\s+narayan|atif\s+aslam|neha\s+kakkar|diljit\s+dosanjh|badshah|a\.?\s*r\.?\s*rahman|vishal\s+mishra|sachet\s+tandon|parampara\s+tandon|justin\s+bieber|the\s+weeknd|dua\s+lipa|ariana\s+grande|ed\s+sheeran|taylor\s+swift|nicki\s+minaj|selena\s+gomez|bruno\s+mars|lady\s+gaga)\b/i;

export function shouldAllowStudioRemixEdition(
  title: string,
  artist = '',
  album = '',
  query = '',
  playCount = 0
): boolean {
  const combined = `${title || ''} ${artist || ''} ${album || ''}`;
  if (STUDIO_REMIX_SPAM_BLOCK_RE.test(combined)) return false;
  if (!/\b(?:remix|rmix|rework)\b/i.test(`${title || ''} ${album || ''}`)) return false;
  if (/\bdj\b/i.test(artist || '') || isKnownCoverOrKnockoffArtist(artist, query)) return false;
  const allow = parseQueryEditAllowances(normalizeCommonMusicTypos(query));
  if (allow.allowRemix || allow.allowAltVersion) return true;
  if (artist && queryExplicitlyNamesArtist(query, artist, title)) return true;
  if ((playCount || 0) >= 500_000) return true;
  const coreTitle = normalizeLoose(String(title || '').replace(/[\(\[][^)\]]*[\)\]]/g, ' '));
  const isSelfTitledOrRemixAlbum =
    !album ||
    isSelfTitledOrEmptyAlbum(album, coreTitle || title) ||
    /\b(?:remix|rmix|edition)\b/i.test(album);
  return Boolean(
    isSelfTitledOrRemixAlbum &&
      artist &&
      OFFICIAL_FEATURED_STAR_VOCALISTS_RE.test(artist) &&
      /[,;&]|\b(?:feat|ft|featuring|with|x)\b/i.test(artist)
  );
}

export function queryExplicitlyNamesArtist(query: string, artist: string, coreTitle = ''): boolean {
  const qNorm = normalizeLoose(normalizeCommonMusicTypos(query));
  if (!qNorm) return false;
  const qTokens = qNorm.split(' ').filter((w) => w.length >= 3);
  const titleTokens = coreTitle
    ? new Set(normalizeLoose(coreTitle).split(' ').filter(Boolean))
    : null;
  const distinct = extractDistinctiveArtistTokens(artist, 3).filter(
    (tok) => !titleTokens || !titleTokens.has(tok)
  );
  if (distinct.length === 0) return false;
  return distinct.some((tok) => {
    if (hasWholeWordToken(qNorm, tok)) return true;
    if (tok.length >= 5) {
      return qTokens.some((qt) => qt.length >= 5 && (qt.startsWith(tok.slice(0, 4)) && Math.abs(qt.length - tok.length) <= 2));
    }
    return false;
  });
}

export function tracksShareDistinctiveArtist(artistA: string, artistB: string): boolean {
  const normA = normalizeLoose(artistA);
  const normB = normalizeLoose(artistB);
  if (normA && normB && normA === normB) return true;
  const aTokens = extractDistinctiveArtistTokens(artistA, 3);
  const bTokens = extractDistinctiveArtistTokens(artistB, 3);
  if (aTokens.length === 0 || bTokens.length === 0) return false;
  const bSet = new Set(bTokens);
  return aTokens.some((tok) => bSet.has(tok));
}

/**
 * Decides whether `candidate` is a lower-tier same-title cover that should be hard-suppressed
 * because an authoritative original `other` with the same title/alias exists.
 * Never suppresses legitimate huge distinct originals (e.g. Tyler, The Creator's "See You Again" on Flower Boy).
 */
export function shouldSuppressSameTitleCoverTrack(params: {
  candidate: CoverSuppressionTrackInfo;
  other: CoverSuppressionTrackInfo;
  query: string;
  isFirstNameSoundalikeMismatch?: boolean;
  personMatched?: boolean;
}): boolean {
  const { candidate, other, query, isFirstNameSoundalikeMismatch, personMatched } = params;
  const allow = parseQueryEditAllowances(query);
  if (allow.allowCover || allow.allowRemix || allow.allowAltVersion || allow.allowReprise) {
    return false;
  }

  const oPlays = Math.max(0, other.playCount || 0);
  const oRank = Math.max(0, other.effRank || 0);
  const cPlays = Math.max(0, candidate.playCount || 0);
  const cRank = Math.max(0, candidate.effRank || 0);

  const candPrimary = normalizeLoose(String(candidate.artist || '').split(/[,;&]/)[0] || '');
  const otherPrimary = normalizeLoose(String(other.artist || '').split(/[,;&]/)[0] || '');
  const isTinyComposerTaggedCover =
    !candidate.isCanonical &&
    !candidate.hasRegistry &&
    cPlays > 0 &&
    cPlays < 1_000 &&
    oPlays >= 500_000 &&
    Boolean(candPrimary && otherPrimary && candPrimary !== otherPrimary);

  if (candidate.isCanonical || candidate.hasRegistry || (personMatched && !isTinyComposerTaggedCover)) {
    return false;
  }
  if (queryExplicitlyNamesArtist(query, candidate.artist, candidate.coreTitle)) {
    return false;
  }

  if (isFirstNameSoundalikeMismatch && oPlays + oRank > (cPlays + cRank) * 2) {
    return true;
  }

  // `other` must be a clean, authoritative original
  const otherIsAuthoritative =
    !other.variantTag &&
    !(oPlays > 0 && oPlays < 5_000) &&
    (other.isCanonical ||
      other.hasRegistry ||
      oPlays >= 1_500_000 ||
      oRank >= 650_000 ||
      (oPlays >= 500_000 && oRank >= 200_000) ||
      (other.sourceCount >= 2 && oRank >= 300_000) ||
      (oRank >= 250_000 && cPlays === 0 && cRank === 0));
  if (!otherIsAuthoritative) return false;

  if (!isTinyComposerTaggedCover && tracksShareDistinctiveArtist(candidate.artist, other.artist)) {
    return false;
  }
  if (isTinyComposerTaggedCover) {
    return true;
  }

  const curIsSelfTitled =
    isSelfTitledOrEmptyAlbum(candidate.album, candidate.coreTitle) ||
    Boolean(
      candidate.album &&
        (EXTRA_COMPILATION_ALBUM_RE.test(candidate.album) ||
          isArtistColonOrAnthologyAlbum(candidate.album, candidate.artist, candidate.coreTitle))
    );
  const curIsFamousDistinctAlbum =
    !curIsSelfTitled && (cPlays >= 2_500_000 || cRank >= 780_000);

  if (curIsFamousDistinctAlbum && (oRank === 0 || cRank >= oRank - 120_000)) {
    return false;
  }

  // Any explicit cover/knockoff artist is immediately suppressed
  if (isKnownCoverOrKnockoffArtist(candidate.artist, query)) {
    return true;
  }

  // Self-titled single / missing album / compilation covers (Loi, Jack Savoretti, Emily Dawn, fenekot, Deep Chills, Davies, Elisa Allart, etc.)
  if (curIsSelfTitled) {
    if (oPlays >= Math.max(1_000_000, cPlays * 10)) return true;
    if (other.isCanonical && oRank >= 800_000 && oPlays >= Math.max(1_000_000, cPlays * 4)) return true;
    if ((other.isCanonical || other.hasRegistry) && cPlays === 0 && cRank === 0) return true;
    if (oRank >= 750_000 && cRank < oRank - 100_000 && cPlays < 1_000_000) return true;
    if (
      (other.isCanonical || other.hasRegistry) &&
      cPlays < 2_000_000 &&
      (oRank === 0 ? cRank < 650_000 : cRank < oRank - 80_000 || (oPlays >= 1_000_000 && cPlays < oPlays * 0.1))
    ) {
      return true;
    }
    if (oPlays >= 100_000 && cPlays === 0 && cRank < 180_000) return true;
    if (oRank >= 250_000 && cPlays === 0 && cRank === 0) return true;
    if (cPlays > 0 && cPlays < 50_000 && (oPlays >= 500_000 || oRank >= 400_000)) return true;
    return false;
  }

  // Distinct non-self-titled album: still suppress obvious obscure covers / novelty albums / zero-rank Saavn-only knockoffs
  if (other.isCanonical && oRank >= 800_000 && cRank === 0 && oPlays >= Math.max(1_000_000, cPlays * 4)) return true;
  if (cPlays > 0 && cPlays < 50_000 && (oPlays >= 1_000_000 || oRank >= 600_000)) return true;
  if (cPlays === 0 && cRank < 200_000 && (oPlays >= 500_000 || oRank >= 500_000)) return true;
  if (oRank >= 250_000 && cPlays === 0 && cRank === 0 && !/\b(?:soundtrack|ost)\b/i.test(candidate.album || '')) {
    return true;
  }
  if (
    (other.isCanonical || other.hasRegistry) &&
    cPlays < 1_000_000 &&
    !curIsFamousDistinctAlbum &&
    (oRank >= 700_000 ? cRank < oRank - 200_000 : cRank < 450_000)
  ) {
    return true;
  }

  return false;
}

export interface SearchAlbumCandidate {
  title: string;
  artist?: string;
  totalTracks?: number;
  releaseDate?: string;
}

export interface TopTrackReference {
  coreTitle: string;
  artist: string;
  album?: string;
}

/**
 * Returns true if an album result is a cover/knockoff/unrequested-variant album that should be hidden
 * (e.g. "Blinding Lights" by Marian/Loi, "Tum Hi Ho (Soprano Saxophone Version)", "Ghoomar Vol. 5").
 */
export function shouldSuppressCoverAlbum(params: {
  album: SearchAlbumCandidate;
  query: string;
  topTracks: TopTrackReference[];
  topArtistName?: string;
  isArtistQuery?: boolean;
}): boolean {
  const { album, query, topTracks, topArtistName } = params;
  const title = String(album.title || '').trim();
  const artist = String(album.artist || '').trim();
  if (!title) return true;

  if (isUnrequestedJunkOrSlopTrack({ title, artist, album: title, query })) {
    return true;
  }
  if (
    EXTRA_COMPILATION_ALBUM_RE.test(title) ||
    isArtistColonOrAnthologyAlbum(title, artist, '') ||
    isGenericMoodSoundtrackAlbum(title)
  ) {
    return true;
  }
  const allow = parseQueryEditAllowances(query);
  if (!allow.allowAltVersion && /\(\s*[^)]*\b(?:rap|female|male|sad|sufi|acoustic|unplugged|remix|rmix|ultrafunk|version|edition)\b[^)]*\)/i.test(title)) {
    if (!/\(\s*(?:deluxe|standard|explicit|clean|collector'?s?|anniversary|expanded|special|international|bonus|original|super\s+deluxe|complete)\s+edition\s*\)/i.test(title)) {
      return true;
    }
  }
  const albCore = normalizeLoose(title)
    .replace(/\b(?:single|ep|deluxe|edition|remastered|soundtrack|ost)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const qNorm = normalizeLoose(query);
  const collapseForAlbumEq = (s: string): string =>
    s
      .replace(/ee+/g, 'i')
      .replace(/oo+/g, 'u')
      .replace(/([a-z])\1+/g, '$1')
      .replace(/\s+/g, '');
  const albCompact = collapseForAlbumEq(albCore);
  const qCompact = collapseForAlbumEq(qNorm);

  if (
    !allow.allowCover &&
    /\bvol(?:ume)?\.?\s*(?:[2-9]|\d{2,})\b/i.test(title) &&
    Number(album.totalTracks || 1) >= 4
  ) {
    const matchesTopArt =
      (topArtistName && tracksShareDistinctiveArtist(artist, topArtistName)) ||
      topTracks.slice(0, 3).some((tr) => tracksShareDistinctiveArtist(artist, tr.artist));
    if (!matchesTopArt && !queryExplicitlyNamesArtist(query, artist, albCore)) {
      return true;
    }
  }

  // Drop same-title single/EP cover albums when the artist doesn't match any surviving top-3 canonical track's artist
  if (!allow.allowCover && !allow.allowRemix && topTracks.length > 0 && albCore) {
    const matchesTitleLoosely = (tc: string): boolean => {
      if (!tc) return false;
      if (albCore === tc || albCore.startsWith(`${tc} `) || tc.startsWith(`${albCore} `)) return true;
      const tcCompact = collapseForAlbumEq(tc);
      return albCompact.length >= 6 && tcCompact.length >= 6 && albCompact === tcCompact;
    };
    const matchingTopTracks = topTracks
      .slice(0, 3)
      .filter((tr) => matchesTitleLoosely(normalizeLoose(tr.coreTitle)));
    if (matchingTopTracks.length > 0) {
      const sharesAnyTopArtist = [...matchingTopTracks, ...topTracks.slice(0, 2)].some(
        (tr) =>
          normalizeLoose(tr.artist) === normalizeLoose(artist) ||
          tracksShareDistinctiveArtist(tr.artist, artist)
      );
      if (!sharesAnyTopArtist && !queryExplicitlyNamesArtist(query, artist, albCore)) {
        const isExactQueryOrTrack =
          albCore === qNorm ||
          (albCompact.length >= 6 && qCompact.length >= 6 && albCompact === qCompact) ||
          matchingTopTracks.some((tr) => {
            const tc = normalizeLoose(tr.coreTitle);
            return tc === albCore || (albCompact.length >= 6 && collapseForAlbumEq(tc) === albCompact);
          });
        // Keep only if it's a substantial distinct LP whose title isn't identical to the query
        if (Number(album.totalTracks || 1) <= 5 || isExactQueryOrTrack) {
          return true;
        }
      }
    }
  }

  // Drop albums with explicit "(feat. ...)" when the artist doesn't match the top track or query
  if (
    !allow.allowCover &&
    /\(\s*(?:feat|ft|featuring)\.?\s+[^)]+\)/i.test(title) &&
    topTracks.length > 0 &&
    !tracksShareDistinctiveArtist(artist, topTracks[0].artist) &&
    !queryExplicitlyNamesArtist(query, artist, albCore)
  ) {
    return true;
  }

  // On song-title searches where a strong top track exists and the user didn't search an artist,
  // drop unrelated albums from a completely different artist (e.g. rapper "Bones" albums on Imagine Dragons "Bones")
  if (
    !params.isArtistQuery &&
    !allow.allowCover &&
    !allow.allowRemix &&
    topTracks.length > 0 &&
    albCore &&
    qNorm
  ) {
    const topTr = topTracks[0];
    const topTrCore = normalizeLoose(topTr.coreTitle || '');
    const topTrAlb = normalizeLoose(topTr.album || '')
      .replace(/\b(?:single|ep|deluxe|edition|remastered|original\s+motion\s+picture\s+soundtrack|soundtrack|ost)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const isSongQuery = Boolean(topTrCore && (topTrCore === qNorm || (qNorm.length >= 4 && topTrCore.startsWith(qNorm))));
    if (isSongQuery) {
      const sharesTopArtist = tracksShareDistinctiveArtist(artist, topTr.artist);
      const matchesTopAlbum = Boolean(topTrAlb && (albCore === topTrAlb || albCore.includes(topTrAlb) || topTrAlb.includes(albCore)));
      const matchesTitleStrict = Boolean(
        albCore === qNorm ||
          (albCompact.length >= 5 && qCompact.length >= 5 && albCompact === qCompact)
      );
      if (!sharesTopArtist && !matchesTopAlbum && !matchesTitleStrict && !queryExplicitlyNamesArtist(query, artist, topTrCore || albCore)) {
        return true;
      }
    }
  }

  return false;
}

export function scoreSearchAlbum(params: {
  album: SearchAlbumCandidate;
  query: string;
  topTrack?: TopTrackReference;
  topArtistName?: string;
}): number {
  const { album, query, topTrack, topArtistName } = params;
  const titleNorm = normalizeLoose(album.title || '');
  const titleStripped = titleNorm
    .replace(/\b(?:single|ep|deluxe|edition|remastered|original\s+motion\s+picture\s+soundtrack|soundtrack|ost)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const artistNorm = normalizeLoose(album.artist || '');
  const qNorm = normalizeLoose(query);
  const totalTracks = Number(album.totalTracks || 1);

  let score = 0;
  const matchesTopArtist = Boolean(
    (topTrack && (normalizeLoose(topTrack.artist) === artistNorm || tracksShareDistinctiveArtist(topTrack.artist, artistNorm))) ||
      (topArtistName && (normalizeLoose(topArtistName) === artistNorm || tracksShareDistinctiveArtist(topArtistName, artistNorm)))
  );
  if (matchesTopArtist) score += 5000;

  if (topTrack?.album) {
    const topAlbNorm = normalizeLoose(topTrack.album)
      .replace(/\b(?:single|ep|deluxe|edition|remastered|original\s+motion\s+picture\s+soundtrack|soundtrack|ost)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (topAlbNorm && titleStripped && (titleStripped === topAlbNorm || titleStripped.includes(topAlbNorm) || topAlbNorm.includes(titleStripped))) {
      score += 4000;
    }
  }

  if (qNorm && (titleStripped === qNorm || titleNorm === qNorm)) {
    score += 2000;
  } else if (qNorm && titleStripped && (titleStripped.startsWith(`${qNorm} `) || qNorm.startsWith(`${titleStripped} `))) {
    score += 900;
  }

  if (totalTracks >= 6) score += 600;
  else if (totalTracks >= 3) score += 250;

  if (topTrack && !matchesTopArtist && !queryExplicitlyNamesArtist(query, album.artist || '', titleStripped)) {
    score -= 2500;
  }

  return score;
}
