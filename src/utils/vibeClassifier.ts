import { Track } from '../types/music';
import {
  REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
  isEraAuthenticArtist,
} from '../services/ai/classicCatalogRegistry.ts';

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
  | '90s English'
  | 'Sufi'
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
  '90s Bollywood',
  '90s English',
  'Sufi',
]);

// Unambiguous devotional terms (safe against artist names like Udit Narayan, Shankar Mahadevan, Devi Sri Prasad)
const EXPLICIT_DEVOTIONAL_REGEX =
  /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|amritvani|ashtakam|sahastranam|sundarkand|gayatri|mrityunjay|bhakti|satsang|katha|gurbani|shabad|waheguru|satnam|ardas|devotional|spiritual|aaradhana|prarthana|namaskar|shlok|paath|dohavali|chaupai|ek\s+onkar|hari\s+om|om\s+jai|har\s+har(?:\s+mahadev|\s+shambhu)?|namah|namo\s+namo|namoh|achyutam\s+keshavam|mera\s+bhola\s+hai\s+bhandari|shiv\s+tandav|mere\s+ghar\s+ram\s+aaye|ram\s+siya\s+ram|sukhkarta|vakratunda|gajanana|raghupati\s+raghav|jai\s+shri\s+ram|jai\s+hanuman|om\s+namah\s+shivaya|hare\s+krishna|hare\s+rama|bhole\s+bhandari|khatu\s+shyam|khatu\s+wale|shyam\s+baba|haare\s+ka\s+sahara|banke\s+bihari|radha\s+rani|radhe\s+radhe|radhe\s+krishna|mere\s+mahadev|bhole\s+baba|govind\s+bolo|narayan\s+mil\s+jayega|chalo\s+bulawa|tune\s+mujhe\s+bulaya|o\s+paalanhaare|madhurashtakam|lingashtakam|mahishasura\s+mardini|hanuman\s+bahuk|sai\s+baba|sai\s+ram|vaishno\s+devi|sherawali\s+maiya|pawanputra|anjani\s+putra)\b/i;

const DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX =
  /\b(hanuman|bajrang|bajrangbali|ganesh|ganpati|shiva?|shankara?|shambhu|mahadev|mahakal|bhole|bholenath|parvati|gauri|krishna|kanha|radha|radhe|shyam|govind|gopal|keshav|madhav|murari|damodar|ram|raam|ramayan|durga|devi|ambey|ambe|maiya|navratri|mahakali|saraswati|lakshmi|laxmi|narayan|vishnu|narasimha|jagannath|vrindavan|barsana|kedarnath|ujjain|shirdi)\b/i;

const DEVOTIONAL_CONTEXT_CUE_REGEX =
  /\b(jai|shri|shree|om|bolo|bhajan|aarti|arti|chalisa|mantra|stotra|kirtan|stuti|vandana|bhakti|naam|darbar|mandir|dham|tandav|katha|paath|mere|wale|baba|rani|bihari|nandan|sarkar|kripa|sharan|charan|charno|darshan|seva|maharaj)\b/i;

const EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX =
  /\b(lakhbir\s+singh|lakkha|anup\s+jalota|jaya\s+kishori|hansraj\s+raghuwanshi|narendra\s+chanchal|rasraj|indresh\s+upadhyay|devkinandan|bageshwar|prem\s+bhushan|tripti\s+shakya|sanjo\s+baghel|swasti\s+mehul|trilok\s+chand|babita\s+sharma|kanhaiya\s+mittal|sanjay\s+mittal|pradeep\s+mishra|rajesh\s+rathi|mukesh\s+bagda|sheetal\s+pandey|upasana\s+mehta|chitra\s+vichitra|gaurav\s+krishna|mridul\s+krishna|vinod\s+agarwal|madhavas|ravindra\s+jain|shailendra\s+bharti|vipin\s+sachdeva|premanand|pujya|brahma\s+kumaris|iskcon|narci)\b/i;

const SECULAR_FILM_OR_POP_ARTIST_REGEX =
  /\b(udit\s+narayan|kumar\s+sanu|alka\s+yagnik|abhijeet|kavita\s+krishnamurthy|lata\s+mangeshkar|kishore\s+kumar|mohammed\s+rafi|asha\s+bhosle|sadhana\s+sargam|arijit\s+singh|shreya\s+ghoshal|sonu\s+nigam|pritam|vishal[\s-]+shekhar|shankar[\s-]+ehsaan[\s-]+loy|shankar\s+mahadevan|devi\s+sri\s+prasad|a\.?\s*r\.?\s*rahman|atif\s+aslam|mohit\s+chauhan|badshah|honey\s+singh|diljit|karan\s+aujla)\b/i;

const DEVOTIONAL_REJECT_REGEX =
  /\b(dj\s*mix|club\s*mix|party\s*mix|item\s*song|breakup|mashup|slowed\s*\+?\s*reverb|drift\s*phonk|bollywood\s*love|romantic\s*hits|ram\s+jaane|ram\s+lakhan|om\s+shanti\s+om|radha\s+kaise\s+na\s+jale|ram\s+leela|goliyon\s+ki\s+raasleela)\b/i;

export function isDevotionalTrack(
  title: string,
  artist: string,
  album = '',
  genreStr = ''
): boolean {
  const titleAlbum = `${title || ''} ${album || ''}`;
  if (DEVOTIONAL_REJECT_REGEX.test(titleAlbum)) return false;
  if (/\b(devotional|bhakti|bhajan)\b/i.test(genreStr)) return true;
  if (EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX.test(artist || '')) return true;
  if (EXPLICIT_DEVOTIONAL_REGEX.test(titleAlbum)) return true;
  if (
    DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX.test(titleAlbum) &&
    DEVOTIONAL_CONTEXT_CUE_REGEX.test(titleAlbum) &&
    !SECULAR_FILM_OR_POP_ARTIST_REGEX.test(artist || '')
  ) {
    return true;
  }
  if (
    /\b(hariharan|gulshan\s+kumar|anuradha\s+paudwal|maithili\s+thakur|suresh\s+wadkar|jubin\s+nautiyal|kailash\s+kher|b\s+praak|sachet|parampara|arijit\s+singh|sonu\s+nigam|shreya\s+ghoshal|sukhwinder\s+singh|shankar\s+mahadevan|pandit\s+jasraj)\b/i.test(
      artist || ''
    ) &&
    (EXPLICIT_DEVOTIONAL_REGEX.test(titleAlbum) ||
      (DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX.test(titleAlbum) &&
        DEVOTIONAL_CONTEXT_CUE_REGEX.test(titleAlbum)))
  ) {
    return true;
  }
  return false;
}

const SUFI_GHAZAL_REGEX =
  /\b(sufi|qawwali|qawali|ghazal|kalam|nusrat\s+fateh|rahat\s+fateh|abida\s+parveen|jagjit\s+singh|pankaj\s+udhas|ghulam\s+ali|mehdi\s+hassan|sabri\s+brothers|wadali\s+brothers|kailash\s+kher|rabbi\s+shergill|kavita\s+seth|rekha\s+bhardwaj|harshdeep\s+kaur|kun\s+faya\s+kun|tajdar|afreen|dama\s+dam|chaap\s+tilak|bhar\s+do\s+jholi|tere\s+bin\s+nahi\s+lagda|chithhi\s+na\s+koi\s+sandesh|hothon\s+se\s+chhu\s+lo|tum\s+itna\s+jo\s+muskura)\b/i;

const NINETIES_ENGLISH_REGEX =
  /\b(backstreet\s+boys|nsync|\*nsync|spice\s+girls|britney\s+spears|whitney\s+houston|celine\s+dion|mariah\s+carey|george\s+michael|bryan\s+adams|roxette|savage\s+garden|westlife|boyzone|blue\b|a1\b|vengaboys|aqua\b|ace\s+of\s+base|nirvana|pearl\s+jam|soundgarden|red\s+hot\s+chili|oasis\b|blur\b|r\.?e\.?m\.?|goo\s+goo\s+dolls|matchbox\s+twenty|counting\s+crows|the\s+cranberries|tlc\b|destiny'?s\s+child|boys\s+ii\s+men|boyz\s+ii\s+men|richard\s+marx|phil\s+collins|modern\s+talking|michael\s+learns|mltr|rick\s+astley|a-ha|eurythmics|enigma\b|corrs|natalie\s+imbruglia|shania\s+twain|careless\s+whisper|my\s+heart\s+will\s+go\s+on|i\s+want\s+it\s+that\s+way|everybody\s+wants\s+to\s+rule|take\s+on\s+me|summer\s+of\s+'?69|hotel\s+california|november\s+rain|wonderwall|zombie\b|iris\b)\b/i;

export function parseReleaseYear(releaseDate?: string | null): number {
  const m = String(releaseDate || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : 0;
}

export type InferredTrackLanguage =
  | 'hindi'
  | 'english'
  | 'punjabi'
  | 'haryanvi'
  | 'south'
  | 'korean'
  | 'japanese'
  | null;

export function inferTrackLanguage(track?: Track | null): InferredTrackLanguage {
  if (!track) return null;
  const langRaw = String(track.language || '').trim().toLowerCase();
  if (langRaw) {
    if (langRaw.includes('haryanvi')) return 'haryanvi';
    if (langRaw.includes('punjabi')) return 'punjabi';
    if (langRaw.includes('hindi') || langRaw.includes('urdu') || langRaw.includes('bollywood')) return 'hindi';
    if (langRaw.includes('english')) return 'english';
    if (/tamil|telugu|malayalam|kannada/.test(langRaw)) return 'south';
    if (langRaw.includes('korean')) return 'korean';
    if (langRaw.includes('japanese')) return 'japanese';
  }

  const vibe = classifyTrackVibe(track);
  if (vibe === 'Haryanvi') return 'haryanvi';
  if (vibe === 'Punjabi') return 'punjabi';
  if (vibe === 'South Indian') return 'south';
  if (vibe === 'K-Pop') return 'korean';
  if (vibe === 'Anime') return 'japanese';
  if (vibe === '90s English') return 'english';
  if (vibe === '90s Bollywood' || vibe === 'Bollywood' || vibe === 'Sufi') return 'hindi';

  const text = `${track.title || ''} ${track.artist || ''} ${track.album || ''}`.toLowerCase();
  if (
    /\b(tum|tera|tere|teri|dil|pyar|pyaar|ishq|mohabbat|zindagi|sanam|hum|aaj|kal|mere|mera|meri|kya|kaise|kyun|jaan|khuda|rabba|yaar|sapna|chand|raat|subah|barsaat|saawan|dupatta|mehboob|dhadkan|ashiq|aashiqui|tadap|judai|bekhayali|channa|kesariya|arijit|shreya|jubin|atif|darshan raval|sonu nigam|udit narayan|kumar sanu|alka yagnik|kishore kumar|lata mangeshkar|mohammed rafi|asha bhosle|pritam|vishal|sachet|mithoon|armaan malik|mohit chauhan|shaan|sunidhi|b praak|jaani|palak muchhal|tulsi kumar|stebin ben|asees kaur|tanishk|sachin-jigar|javed ali|kailash kher|lucky ali|himesh|amit trivedi|neha kakkar|shilpa rao)\b/.test(
      text
    )
  ) {
    return 'hindi';
  }
  if (
    vibe === 'Pop' ||
    vibe === 'Rock' ||
    vibe === 'Electronic' ||
    vibe === 'Phonk' ||
    /\b(the weeknd|ed sheeran|taylor swift|dua lipa|bruno mars|justin bieber|billie eilish|eminem|drake|kendrick|travis scott|post malone|coldplay|imagine dragons|onerepublic|linkin park|adele|lewis capaldi|sam smith|dean lewis|james arthur|maroon 5|harry styles|olivia rodrigo|sabrina carpenter|tate mcrae|benson boone|teddy swims|alan walker|marshmello|chainsmokers|calvin harris|david guetta|john legend|christina perri|ruth b|jvke|conan gray|the neighbourhood|passenger|stephen sanchez|lord huron|lana del rey|hozier|alec benjamin|vance joy|arctic monkeys|tame impala|rihanna|lady gaga|katy perry|shawn mendes|charlie puth|selena gomez|miley cyrus|sia|camila cabello|zayn|the kid laroi)\b/.test(
      text
    )
  ) {
    return 'english';
  }
  return null;
}

export function classifyTrackVibe(track?: Track | null): TrackVibeCategory | null {
  if (!track) return null;

  const genreRaw = String(track.genre || '').trim();
  const genreLower = genreRaw.toLowerCase();
  const titleAlbum = `${track.title || ''} ${track.album || ''}`;
  const full = `${titleAlbum} ${track.artist || ''} ${genreRaw}`;
  const releaseYear = parseReleaseYear(track.releaseDate);
  const langLower = String(track.language || '').trim().toLowerCase();

  // 1. Strict Devotional/Bhakti FIRST — without falsely catching secular film artists/titles
  if (isDevotionalTrack(track.title || '', track.artist || '', track.album || '', genreLower)) {
    return 'Devotional';
  }

  // 2. Check Sufi / Ghazal / Qawwali before generic Bollywood/90s
  if (/sufi|ghazal|qawwali/i.test(genreLower) || SUFI_GHAZAL_REGEX.test(full)) {
    return 'Sufi';
  }

  // 3. Respect explicit normalized category genres stamped by backend
  if (/phonk/i.test(genreLower)) return 'Phonk';
  if (/haryanvi/i.test(genreLower)) return 'Haryanvi';
  if (/anime|j-?pop/i.test(genreLower)) return 'Anime';
  if (/k-?pop|korean/i.test(genreLower)) return 'K-Pop';
  if (/south\s*indian|tamil|telugu|malayalam|kannada|kollywood|tollywood/i.test(genreLower)) {
    return 'South Indian';
  }
  if (/90s\s*english|80s\s*english|retro\s*english|classic\s*english|classic\s*hits/i.test(genreLower)) {
    return '90s English';
  }
  if (/90s|80s|70s|retro|old\s*(?:hindi|bollywood|classic)/i.test(genreLower)) {
    return langLower === 'english' ? '90s English' : '90s Bollywood';
  }

  // 4. Era-authentic detection using classic catalog registry + release year (before generic modern genres!)
  const isEraArtist = isEraAuthenticArtist(track.artist || '');
  if (NINETIES_ENGLISH_REGEX.test(full) || (isEraArtist && langLower === 'english')) {
    return '90s English';
  }
  if (releaseYear >= 1950 && releaseYear <= 2005 && langLower === 'english' && !/phonk|anime|k-?pop/i.test(genreLower)) {
    return '90s English';
  }
  if (
    (isEraArtist && langLower !== 'english' && (!releaseYear || releaseYear <= 2006)) ||
    (releaseYear >= 1950 &&
      releaseYear <= 2005 &&
      (langLower === 'hindi' || langLower === 'urdu' || /bollywood|hindi|retro|soundtrack/i.test(genreLower)) &&
      !REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(full))
  ) {
    return '90s Bollywood';
  }

  if (/\bparty\b|\bdance\b|\bclub\b/i.test(genreLower)) return 'Party';
  if (/\bpunjabi\b/i.test(genreLower)) return 'Punjabi';
  if (/\bromantic\b/i.test(genreLower)) return 'Romantic';
  if (/\b(sad|heartbreak|melancholy)\b/i.test(genreLower)) return 'Sad';
  if (/\b(motivational|gym|workout)\b/i.test(genreLower)) return 'Motivational';
  if (/\b(hip-?hop|rap)\b/i.test(genreLower)) return 'Hip-Hop';
  if (/\b(electronic|edm)\b/i.test(genreLower)) return 'Electronic';
  if (/\brock\b/i.test(genreLower)) return 'Rock';
  if (/\b(chill|lo-?fi|relax)\b/i.test(genreLower)) return 'Chill';
  if (/\bpop\b/i.test(genreLower)) return 'Pop';
  if (/\bbollywood\b/i.test(genreLower)) return 'Bollywood';

  // 5. Infer from title + artist markers (strict word boundaries prevent false substring hits)
  if (/\b(phonk|drift|kordhell|dvrst|hensonn|interworld|sxmpra|moondeity|playaphonk|ghostface\s+playa|pharmacist)\b/i.test(full)) {
    return 'Phonk';
  }
  if (/\b(haryanvi|ragni|sumit\s+goswami|gulzaar|masoom\s+sharma|renuka\s+panwar|dhanda\s+nyoliwala|khasa\s+aala\s+chahar|raj\s+mawar|sapna\s+choudhary|raju\s+punjabi)\b/i.test(full)) {
    return 'Haryanvi';
  }
  if (/\b(anime|naruto|demon\s+slayer|suzume|radwimps|yoasobi|lisa\s+(?:gurenge|homura|crossing\s+field|unlasting|adamas|oath\s+sign)|kenshi\s+yonezu|one\s+piece|attack\s+on\s+titan|jujutsu|ghibli)\b/i.test(full)) {
    return 'Anime';
  }
  if (/\b(bts|blackpink|stray\s+kids|newjeans|twice|jungkook|jimin|seventeen|aespa|le\s+sserafim|enhypen|k-?pop)\b/i.test(full)) {
    return 'K-Pop';
  }
  if (/\b(anirudh|sid\s+sriram|ar\s+rahman|a\.?r\.?\s*rahman|yuvan|thaman|devi\s+sri|dsp|tollywood|kollywood|tamil|telugu)\b/i.test(full)) {
    return 'South Indian';
  }
  if (/\b(imran\s+khan|bilal\s+saeed|prophec|jass\s+manak|garry\s+sandhu|mankirt\s+aulakh|babbu\s+maan|diljit|karan\s+aujla|ap\s+dhillon|shubh|sidhu\s+moose|guru\s+randhawa|ammy\s+virk|harrdy\s+sandhu|parmish\s+verma|talwiinder|punjabi)\b/i.test(full)) {
    return 'Punjabi';
  }
  if (
    (!releaseYear || releaseYear <= 2006) &&
    /\b(kishore|lata\s+mangeshkar|rafi|asha\s+bhosle|kumar\s+sanu|udit\s+narayan|alka\s+yagnik|abhijeet|kavita\s+krishnamurthy|sadhana\s+sargam|anuradha\s+paudwal|nadeem-shravan|jatin-lalit|anu\s+malik|viju\s+shah|lucky\s+ali|bappi\s+lahiri|s\.?\s*p\.?\s*balasubrahmanyam|retro|90s)\b/i.test(
      full
    )
  ) {
    return '90s Bollywood';
  }
  if (/\b(kala\s+chashma|kar\s+gayi\s+chull|badtameez\s+dil|abhi\s+toh\s+party|saturday\s+saturday|london\s+thumakda|ghungroo|nashe\s+si\s+chadh|dj\s+waley\s+babu|bom\s+diggy|aankh\s+marey|morni\s+banke|saki\s+saki|garmi|bijlee\s+bijlee|lamberghini|gallan\s+goodiyaan|tamma\s+tamma|badshah|honey\s+singh|yo\s+yo|mika\s+singh|neha\s+kakkar|tony\s+kakkar)\b/i.test(full)) {
    return 'Party';
  }
  if (/\b(channa\s+mereya|agar\s+tum\s+saath\s+ho|bekhayali|phir\s+bhi\s+tumko|hamari\s+adhuri|tujhe\s+kitna\s+chahne|ae\s+dil\s+hai\s+mushkil|kaun\s+tujhe|mann\s+bharya|qismat|filhall|thukra\s+ke\s+mera\s+pyaar|b\s+praak|jaani|lewis\s+capaldi|someone\s+you\s+loved|someone\s+like\s+you|dean\s+lewis|james\s+arthur|sam\s+smith|stay\s+with\s+me|lord\s+huron|the\s+night\s+we\s+met)\b/i.test(full)) {
    return 'Sad';
  }
  if (/\b(tum\s+hi\s+ho|kesariya|raataan\s+lambiyan|apna\s+bana\s+le|shayad|agar\s+tum\s+mil\s+jao|tere\s+hawale|ve\s+maahi|pehli\s+nazar|tera\s+hone\s+laga\s+hoon|khuda\s+jaane|main\s+agar\s+kahoon|zaalima|mast\s+magan|subhanallah|tu\s+jaane\s+na|until\s+i\s+found\s+you|stephen\s+sanchez|die\s+with\s+a\s+smile|john\s+legend|all\s+of\s+me|a\s+thousand\s+years|christina\s+perri|thinking\s+out\s+loud|perfect)\b/i.test(full)) {
    return 'Romantic';
  }
  if (/\b(arijit|atif\s+aslam|jubin|shreya|darshan\s+raval|pritam|vishal\s+mishra|vishal[\s-]+shekhar|shankar[\s-]+ehsaan|sachet[\s-]+parampara|sachin-jigar|arman\s+malik|armaan\s+malik|sonu\s+nigam|kk|mohit\s+chauhan|shaan|sunidhi\s+chauhan|mithoon|papon|javed\s+ali|asees\s+kaur|tulsi\s+kumar|stebin\s+ben|palak\s+muchhal|rochak\s+kohli|amaal\s+mallik|neeti\s+mohan|shilpa\s+rao|himesh\s+reshammiya|ajay[\s-]+atul|amit\s+trivedi|bollywood)\b/i.test(full)) {
    return 'Bollywood';
  }
  if (/\b(divine|kr\$na|krsna|raftaar|seedhe\s+maut|mc\s+stan|emiway|eminem|drake|kendrick|travis\s+scott|kanye|21\s+savage|metro\s+boomin|future|lil\s+baby|j\.?\s*cole|hip.?hop)\b/i.test(full)) {
    return 'Hip-Hop';
  }
  if (/\b(alan\s+walker|marshmello|martin\s+garrix|calvin\s+harris|david\s+guetta|chainsmokers|kygo|avicii|skrillex|tiesto|illenium|zedd|alesso|dj\s+snake|major\s+lazer|clean\s+bandit|lost\s+frequencies|galantis|kshmr|edm)\b/i.test(full)) {
    return 'Electronic';
  }
  if (/\b(the\s+weeknd|dua\s+lipa|bruno\s+mars|ed\s+sheeran|taylor\s+swift|billie\s+eilish|ariana\s+grande|justin\s+bieber|post\s+malone|shawn\s+mendes|harry\s+styles|charlie\s+puth|olivia\s+rodrigo|sza|sabrina\s+carpenter|adele|maroon\s+5|tate\s+mcrae|benson\s+boone|teddy\s+swims|katy\s+perry|lady\s+gaga|rihanna|selena\s+gomez|camila\s+cabello|miley\s+cyrus|doja\s+cat|the\s+kid\s+laroi|lauv|sia|halsey|khalid|ellie\s+goulding|zayn|stephen\s+sanchez|jvke|ruth\s+b|conan\s+gray|lana\s+del\s+rey|hozier|alec\s+benjamin|passenger|chappell\s+roan|gracie\s+abrams)\b/i.test(full)) {
    return 'Pop';
  }
  if (/\b(alice\s+merton|imagine\s+dragons|onerepublic|coldplay|linkin\s+park|arctic\s+monkeys|tame\s+impala|queen|twenty\s+one\s+pilots|fall\s+out\s+boy|the\s+neighbourhood|glass\s+animals|green\s+day|foo\s+fighters|radiohead|the\s+killers|vance\s+joy|keane)\b/i.test(full)) {
    return 'Rock';
  }
  if (/\b(lofi|lo-fi|prateek\s+kuhad|anuv\s+jain|cigarettes\s+after\s+sex|joji|kasoor|baarishein|husn)\b/i.test(full)) {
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
      return '70s–90s Evergreen Bollywood';
    case '90s English':
      return '80s–90s Classic English Hits';
    case 'Sufi':
      return 'Sufi, Qawwali & Ghazal Soul';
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
 * Checks whether a candidate track belongs in the user's interest/taste profile for the active seed track.
 * Enforces strict era, language, and genre boundaries even when classifyTrackVibe returns null.
 */
export function areTracksTasteCompatible(
  seed?: Track | null,
  candidate?: Track | null
): boolean {
  if (!seed || !candidate) return true;
  if (candidate.id === seed.id) return true;

  const sv = classifyTrackVibe(seed);
  const cv = classifyTrackVibe(candidate);
  const candMeta = `${candidate.title || ''} ${candidate.artist || ''} ${candidate.album || ''}`;
  const candYear = parseReleaseYear(candidate.releaseDate);
  const seedLang = inferTrackLanguage(seed);
  const candLang = inferTrackLanguage(candidate);

  if (sv && STRICT_ISOLATED_VIBES.has(sv)) {
    if (sv === '90s Bollywood') {
      if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(candMeta)) return false;
      if (candYear >= 2016 && !isEraAuthenticArtist(candidate.artist || '')) return false;
      if (cv === '90s Bollywood') return true;
      if (cv === 'Sufi' && (candYear === 0 || candYear <= 2006)) return true;
      return false;
    }
    if (sv === '90s English') {
      if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(candMeta)) return false;
      if (candYear >= 2015 && !isEraAuthenticArtist(candidate.artist || '')) return false;
      if (cv === '90s English') return true;
      if (cv === 'Rock' && candYear > 0 && candYear <= 2004) return true;
      return false;
    }
    if (sv === 'Sufi') {
      return cv === 'Sufi' || (cv === '90s Bollywood' && SUFI_GHAZAL_REGEX.test(candMeta));
    }
    return cv === sv;
  }

  // Non-strict seed vibes must never pull in isolated vibes unless same vibe
  if (cv && STRICT_ISOLATED_VIBES.has(cv) && cv !== sv) {
    if (
      cv === 'Devotional' ||
      cv === 'Phonk' ||
      cv === 'Haryanvi' ||
      cv === 'Anime' ||
      cv === 'K-Pop' ||
      cv === 'South Indian'
    ) {
      return false;
    }
    if (cv === '90s English' && seedLang !== 'english') return false;
    if ((cv === '90s Bollywood' || cv === 'Sufi') && seedLang === 'english') return false;
  }

  // Keep English streams strictly isolated from Indian/Asian catalog classifications
  if (
    seedLang === 'english' &&
    (cv === 'Bollywood' ||
      cv === 'Punjabi' ||
      cv === '90s Bollywood' ||
      cv === 'Sufi' ||
      cv === 'Haryanvi' ||
      cv === 'South Indian' ||
      cv === 'Devotional')
  ) {
    return false;
  }

  // Keep Punjabi club tracks out of Hindi Sad / Romantic / Bollywood streams unless seed is Punjabi or Party
  if (
    seedLang === 'hindi' &&
    sv !== 'Party' &&
    sv !== 'Punjabi' &&
    (cv === 'Punjabi' || candLang === 'punjabi')
  ) {
    return false;
  }

  // Mood conflict prevention
  if (sv === 'Party' && (cv === 'Sad' || cv === 'Chill' || cv === 'Sufi')) return false;
  if ((sv === 'Sad' || sv === 'Chill') && (cv === 'Party' || cv === 'Phonk' || cv === 'Electronic' || cv === 'Hip-Hop' || cv === 'Rock' || cv === 'Motivational')) {
    return false;
  }
  if (sv === 'Romantic' && (cv === 'Party' || cv === 'Phonk' || cv === 'Electronic' || cv === 'Hip-Hop' || cv === 'Rock' || cv === 'Motivational')) {
    return false;
  }
  if (sv === 'Motivational' && (cv === 'Sad' || cv === 'Chill' || cv === 'Romantic')) return false;

  // Strict language fence when seed language is clear and candidate contradicts it
  if (seedLang && candLang && seedLang !== candLang) {
    if (seedLang === 'english') return false;
    if (seedLang === 'hindi' && (candLang === 'english' || candLang === 'haryanvi' || candLang === 'south' || candLang === 'korean' || candLang === 'japanese')) {
      return false;
    }
    if (seedLang === 'punjabi' && (candLang === 'english' || candLang === 'south' || candLang === 'korean' || candLang === 'japanese')) {
      return false;
    }
  }

  return true;
}

/**
 * Ensures clicking a track inside a mixed feed (or playing a Devotional/strict-vibe track)
 * never carries unrelated genres along in the queue.
 */
export function filterQueueForTrackVibe(track: Track, candidateQueue: Track[]): Track[] {
  if (!candidateQueue || candidateQueue.length === 0) return [track];
  const seedVibe = classifyTrackVibe(track);
  if (!seedVibe) return candidateQueue;

  const seedAlbumLow = String(track.album || '').trim().toLowerCase();

  if (STRICT_ISOLATED_VIBES.has(seedVibe)) {
    const sameVibe = candidateQueue.filter(
      (item) =>
        item.id === track.id ||
        (seedAlbumLow && item.album && item.album.trim().toLowerCase() === seedAlbumLow) ||
        areTracksTasteCompatible(track, item)
    );
    return sameVibe.length > 0 ? sameVibe : [track];
  }

  const conflictingStrict = candidateQueue.filter((item) => {
    if (item.id === track.id) return true;
    if (seedAlbumLow && item.album && item.album.trim().toLowerCase() === seedAlbumLow) return true;
    return areTracksTasteCompatible(track, item);
  });

  return conflictingStrict.length > 0 ? conflictingStrict : [track];
}

