import { Track } from '../types/music';

export type TrackVibeCategory =
  | 'Devotional'
  | 'Phonk'
  | 'Haryanvi'
  | 'Anime'
  | 'K-Pop'
  | 'South Indian'
  | 'Party'
  | 'Punjabi'
  | '90s Bollywood'
  | 'Bollywood'
  | 'Romantic'
  | 'Sad'
  | 'Motivational'
  | 'Hip-Hop'
  | 'Electronic'
  | 'Pop'
  | 'Rock'
  | 'Chill';

export const STRICT_ISOLATED_VIBES = new Set<TrackVibeCategory>([
  'Devotional',
  'Phonk',
  'Haryanvi',
  'Anime',
  'K-Pop',
  'South Indian',
]);

const DEVOTIONAL_CORE_REGEX =
  /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|amritvani|ashtakam|sahastranam|sundarkand|gayatri|mrityunjay|bhakti|satsang|katha|gurbani|shabad|waheguru|satnam|ardas|hanuman|bajrang|pawanputra|anjani|ganesh|ganpati|gajanana|vakratunda|sukhkarta|shiva?|shankara?|shambhu|mahadev|bhole|bholenath|bhandari|parvati|gauri|krishna|kanha|radha|radhe|shyam|govind|gopal|keshav|keshavam|madhav|murari|damodar|achyutam|raghupati|raghav|raghunandan|siya|ram|raam|ramayan|janaki|durga|devi|ambey|ambe|maiya|vaishno|sherawali|navratri|mahakali|saraswati|lakshmi|laxmi|narayan|vishnu|namah|namo\s+namo|namoh|prabhu|bhagwan|ishwar|venkatesh|narasimha|narsingh|khatu|salasar|shirdi|sai\s+baba|jagannath|vrindavan|kedarnath|devotional|spiritual|aaradhana|prarthana|namaskar|shlok|paath|dohavali|chaupai|meera|ek\s+onkar|hari\s+om|om\s+jai|har\s+har)\b/i;

const EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX =
  /\b(lakhbir\s+singh|lakkha|anup\s+jalota|jaya\s+kishori|hansraj\s+raghuwanshi|narendra\s+chanchal|rasraj|indresh\s+upadhyay|devkinandan|bageshwar|prem\s+bhushan|tripti\s+shakya|sanjo\s+baghel|swasti\s+mehul|trilok\s+chand|babita\s+sharma|pujya|brahma\s+kumaris|iskcon|narci)\b/i;

export function classifyTrackVibe(track?: Track | null): TrackVibeCategory | null {
  if (!track) return null;

  const genreRaw = String(track.genre || '').trim();
  const genreLower = genreRaw.toLowerCase();
  const titleAlbum = `${track.title || ''} ${track.album || ''}`;
  const full = `${titleAlbum} ${track.artist || ''} ${genreRaw}`;

  // 1. Check strict Devotional/Bhakti FIRST using genre or devotional title/exclusive artists
  if (
    /devotional|bhajan|bhakti/i.test(genreLower) ||
    DEVOTIONAL_CORE_REGEX.test(titleAlbum) ||
    EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX.test(track.artist || '')
  ) {
    return 'Devotional';
  }

  // 2. Respect explicit normalized category genres stamped by backend
  if (/phonk/i.test(genreLower)) return 'Phonk';
  if (/haryanvi/i.test(genreLower)) return 'Haryanvi';
  if (/anime|j-?pop/i.test(genreLower)) return 'Anime';
  if (/k-?pop|korean/i.test(genreLower)) return 'K-Pop';
  if (/south\s*indian|tamil|telugu|malayalam|kannada|kollywood|tollywood/i.test(genreLower)) {
    return 'South Indian';
  }
  if (/party|dance|club/i.test(genreLower)) return 'Party';
  if (/punjabi/i.test(genreLower)) return 'Punjabi';
  if (/90s|retro/i.test(genreLower)) return '90s Bollywood';
  if (/romantic/i.test(genreLower)) return 'Romantic';
  if (/sad/i.test(genreLower)) return 'Sad';
  if (/motivational|gym|workout/i.test(genreLower)) return 'Motivational';
  if (/hip-?hop|rap/i.test(genreLower)) return 'Hip-Hop';
  if (/electronic|edm/i.test(genreLower)) return 'Electronic';
  if (/rock/i.test(genreLower)) return 'Rock';
  if (/chill|lo-?fi|relax/i.test(genreLower)) return 'Chill';
  if (/pop/i.test(genreLower)) return 'Pop';
  if (/bollywood/i.test(genreLower)) return 'Bollywood';

  // 3. Infer from title + artist markers
  if (/phonk|drift|kordhell|dvrst|hensonn|interworld|sxmpra|moondeity|playaphonk|ghostface playa|pharmacist/i.test(full)) {
    return 'Phonk';
  }
  if (/haryanvi|ragni|sumit goswami|gulzaar|masoom sharma|renuka panwar|dhanda nyoliwala|khasa aala chahar|raj mawar|sapna choudhary|raju punjabi/i.test(full)) {
    return 'Haryanvi';
  }
  if (/anime|naruto|demon slayer|suzume|radwimps|yoasobi|kenshi yonezu|one piece|attack on titan|jujutsu|ghibli/i.test(full)) {
    return 'Anime';
  }
  if (/\bbts\b|blackpink|stray kids|newjeans|twice\b|jungkook|jimin|seventeen|aespa|le sserafim|enhypen|k-?pop/i.test(full)) {
    return 'K-Pop';
  }
  if (/anirudh|sid sriram|ar rahman|a\.?r\.?\s*rahman|yuvan|thaman|devi sri|tollywood|kollywood|tamil|telugu/i.test(full)) {
    return 'South Indian';
  }
  if (/imran khan|bilal saeed|prophec|jass manak|garry sandhu|mankirt aulakh|babbu maan|diljit|karan aujla|ap dhillon|shubh|sidhu moose|guru randhawa|ammy virk|harrdy sandhu|parmish verma|talwiinder|punjabi/i.test(full)) {
    return 'Punjabi';
  }
  if (/kishore|lata mangeshkar|\brafi\b|asha bhosle|kumar sanu|udit narayan|alka yagnik|jagjit singh|ghazal|90s|retro/i.test(full)) {
    return '90s Bollywood';
  }
  if (/kala chashma|kar gayi chull|badtameez dil|abhi toh party|saturday saturday|london thumakda|ghungroo|nashe si chadh|dj waley babu|bom diggy|aankh marey|morni banke|saki saki|garmi|bijlee bijlee|lamberghini|gallan goodiyaan|tamma tamma/i.test(full)) {
    return 'Party';
  }
  if (/arijit|atif aslam|jubin|shreya|darshan raval|pritam|vishal mishra|sachin-jigar|arman malik|sonu nigam|\bkk\b|mohit chauhan|kesariya|tum hi ho|bollywood/i.test(full)) {
    return 'Bollywood';
  }
  if (/divine\b|kr\$na|krsna|raftaar|seedhe maut|mc stan|emiway|eminem|drake|kendrick|travis scott|kanye|21 savage|metro boomin|hip.?hop/i.test(full)) {
    return 'Hip-Hop';
  }
  if (/alan walker|marshmello|martin garrix|calvin harris|david guetta|chainsmokers|kygo|avicii|skrillex|tiesto|illenium|\bedm\b/i.test(full)) {
    return 'Electronic';
  }
  if (/the weeknd|dua lipa|bruno mars|ed sheeran|taylor swift|billie eilish|ariana grande|justin bieber|post malone|shawn mendes|harry styles|charlie puth|olivia rodrigo|\bsza\b|sabrina carpenter/i.test(full)) {
    return 'Pop';
  }
  if (/imagine dragons|onerepublic|coldplay|linkin park|arctic monkeys|tame impala|queen/i.test(full)) {
    return 'Rock';
  }
  if (/lofi|lo-fi|prateek kuhad|anuv jain|cigarettes after sex|joji/i.test(full)) {
    return 'Chill';
  }

  return null;
}

export function getVibeClusterDisplayName(vibe: TrackVibeCategory | null): string | null {
  switch (vibe) {
    case 'Devotional':
      return 'Devotional, Bhajans & Peace';
    case 'Phonk':
      return 'Drift Phonk & Night Drive';
    case 'Haryanvi':
      return 'Haryanvi & Desi Anthems';
    case 'Anime':
      return 'Anime, J-Pop & Soundtracks';
    case 'K-Pop':
      return 'K-Pop & Korean Hits';
    case 'South Indian':
      return 'South Indian Chartbusters';
    case 'Party':
      return 'Party, Club & Dance Hits';
    case 'Punjabi':
      return 'Punjabi Club & Anthems';
    case '90s Bollywood':
      return '90s & Evergreen Bollywood';
    case 'Bollywood':
      return 'Bollywood Melodies & Soul';
    case 'Romantic':
      return 'Romantic & Love Melodies';
    case 'Sad':
      return 'Sad & Deep Emotions';
    case 'Motivational':
      return 'Motivational & Gym Power';
    case 'Hip-Hop':
      return 'Hip-Hop & Rap Sessions';
    case 'Electronic':
      return 'Electronic & Dance Pulse';
    case 'Pop':
      return 'Global Pop & Chart Hits';
    case 'Rock':
      return 'Rock, Indie & Alternative';
    case 'Chill':
      return 'Chill & Acoustic Sessions';
    default:
      return null;
  }
}

/**
 * Ensures clicking a track inside a mixed feed (or playing a Devotional/strict-vibe track)
 * never carries unrelated genres along in the queue.
 */
export function filterQueueForTrackVibe(track: Track, candidateQueue: Track[]): Track[] {
  if (!candidateQueue || candidateQueue.length === 0) return [track];
  const seedVibe = classifyTrackVibe(track);
  if (!seedVibe) return candidateQueue;

  if (STRICT_ISOLATED_VIBES.has(seedVibe)) {
    const sameVibe = candidateQueue.filter(
      (item) => item.id === track.id || classifyTrackVibe(item) === seedVibe
    );
    return sameVibe.length > 0 ? sameVibe : [track];
  }

  // For broad categories (e.g. Party, Bollywood, Punjabi, Romantic, Sad), remove conflicting strict genres
  const conflictingStrict = candidateQueue.filter((item) => {
    if (item.id === track.id) return true;
    const itemVibe = classifyTrackVibe(item);
    if (!itemVibe) return true;
    if (itemVibe === 'Devotional' || itemVibe === 'Phonk') return false;
    if (seedVibe === 'Party' && itemVibe === 'Sad') return false;
    if (seedVibe === 'Sad' && itemVibe === 'Party') return false;
    if (seedVibe === 'Motivational' && itemVibe === 'Sad') return false;
    return true;
  });

  return conflictingStrict.length > 0 ? conflictingStrict : [track];
}
