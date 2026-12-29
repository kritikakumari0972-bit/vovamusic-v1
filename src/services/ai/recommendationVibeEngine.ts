import {
  REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
  isEraAuthenticArtist,
} from './classicCatalogRegistry.ts';

export type RecommendationMode = 'familiar' | 'balanced' | 'discover';

export interface RecommendationVibeSpec {
  clusterName: string;
  genreTag: string;
  defaultLang: string;
  pool: string[];
  useDeezer: boolean;
  useItunes?: boolean;
  strictVibe?: boolean;
}

// Unambiguous devotional terms (safe against artist names like Udit Narayan, Shankar Mahadevan, Devi Sri Prasad)
export const EXPLICIT_DEVOTIONAL_REGEX =
  /\b(bhajan|aarti|arti|chalisa|mantra|stotra|stotram|kirtan|stuti|vandana|amritwani|amritvani|ashtakam|sahastranam|sundarkand|gayatri|mrityunjay|bhakti|satsang|katha|gurbani|shabad|waheguru|satnam|ardas|devotional|spiritual|aaradhana|prarthana|namaskar|shlok|paath|dohavali|chaupai|ek\s+onkar|hari\s+om|om\s+jai|har\s+har(?:\s+mahadev|\s+shambhu)?|namah|namo\s+namo|namoh|achyutam\s+keshavam|mera\s+bhola\s+hai\s+bhandari|shiv\s+tandav|mere\s+ghar\s+ram\s+aaye|ram\s+siya\s+ram|sukhkarta|vakratunda|gajanana|raghupati\s+raghav|jai\s+shri\s+ram|jai\s+hanuman|om\s+namah\s+shivaya|hare\s+krishna|hare\s+rama|bhole\s+bhandari|khatu\s+shyam|khatu\s+wale|shyam\s+baba|haare\s+ka\s+sahara|banke\s+bihari|radha\s+rani|radhe\s+radhe|radhe\s+krishna|mere\s+mahadev|bhole\s+baba|govind\s+bolo|narayan\s+mil\s+jayega|chalo\s+bulawa|tune\s+mujhe\s+bulaya|o\s+paalanhaare|madhurashtakam|lingashtakam|mahishasura\s+mardini|hanuman\s+bahuk|sai\s+baba|sai\s+ram|vaishno\s+devi|sherawali\s+maiya|pawanputra|anjani\s+putra)\b/i;

export const DEITY_WITH_DEVOTIONAL_CONTEXT_REGEX =
  /\b(hanuman|bajrang|bajrangbali|ganesh|ganpati|shiva?|shankara?|shambhu|mahadev|mahakal|bhole|bholenath|parvati|gauri|krishna|kanha|radha|radhe|shyam|govind|gopal|keshav|madhav|murari|damodar|ram|raam|ramayan|durga|devi|ambey|ambe|maiya|navratri|mahakali|saraswati|lakshmi|laxmi|narayan|vishnu|narasimha|jagannath|vrindavan|barsana|kedarnath|ujjain|shirdi)\b/i;

export const DEVOTIONAL_CONTEXT_CUE_REGEX =
  /\b(jai|shri|shree|om|bolo|bhajan|aarti|arti|chalisa|mantra|stotra|kirtan|stuti|vandana|bhakti|naam|darbar|mandir|dham|tandav|katha|paath|mere|wale|baba|rani|bihari|nandan|sarkar|kripa|sharan|charan|charno|darshan|seva|maharaj)\b/i;

export const EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX =
  /\b(lakhbir\s+singh|lakkha|anup\s+jalota|jaya\s+kishori|hansraj\s+raghuwanshi|narendra\s+chanchal|rasraj|indresh\s+upadhyay|devkinandan|bageshwar|prem\s+bhushan|tripti\s+shakya|sanjo\s+baghel|swasti\s+mehul|trilok\s+chand|babita\s+sharma|kanhaiya\s+mittal|sanjay\s+mittal|pradeep\s+mishra|rajesh\s+rathi|mukesh\s+bagda|sheetal\s+pandey|upasana\s+mehta|chitra\s+vichitra|gaurav\s+krishna|mridul\s+krishna|vinod\s+agarwal|madhavas|ravindra\s+jain|shailendra\s+bharti|vipin\s+sachdeva|premanand|pujya|brahma\s+kumaris|iskcon|narci)\b/i;

export const SECULAR_FILM_OR_POP_ARTIST_REGEX =
  /\b(udit\s+narayan|kumar\s+sanu|alka\s+yagnik|abhijeet|kavita\s+krishnamurthy|lata\s+mangeshkar|kishore\s+kumar|mohammed\s+rafi|asha\s+bhosle|sadhana\s+sargam|arijit\s+singh|shreya\s+ghoshal|sonu\s+nigam|pritam|vishal[\s-]+shekhar|shankar[\s-]+ehsaan[\s-]+loy|shankar\s+mahadevan|devi\s+sri\s+prasad|a\.?\s*r\.?\s*rahman|atif\s+aslam|mohit\s+chauhan|badshah|honey\s+singh|diljit|karan\s+aujla)\b/i;

export const DEVOTIONAL_REJECT_REGEX =
  /\b(dj\s*mix|club\s*mix|party\s*mix|item\s*song|breakup|mashup|slowed\s*\+?\s*reverb|drift\s*phonk|bollywood\s*love|romantic\s*hits|ram\s+jaane|ram\s+lakhan|om\s+shanti\s+om|radha\s+kaise\s+na\s+jale|ram\s+leela|goliyon\s+ki\s+raasleela)\b/i;

export const INDIAN_OR_HINGLISH_MARKERS_RE =
  /\b(tum|tera|tere|teri|dil|pyar|pyaar|ishq|mohabbat|zindagi|sanam|hum|aaj|kal|mere|mera|meri|kya|kaise|kyun|jaan|khuda|rabba|yaar|sapna|chand|raat|subah|barsaat|saawan|dupatta|mehboob|dhadkan|ashiq|aashiqui|tadap|judai|bekhayali|channa|kesariya|hawayein|satranga|pehle|apna|raataan|arijit|shreya|jubin|atif|sonu\s+nigam|udit\s+narayan|kumar\s+sanu|alka\s+yagnik|kishore\s+kumar|lata\s+mangeshkar|mohammed\s+rafi|asha\s+bhosle|pritam|vishal|sachet|parampara|mithoon|armaan\s+malik|mohit\s+chauhan|shaan|sunidhi|shilpa\s+rao|b\s+praak|jaani|palak\s+muchhal|tulsi\s+kumar|stebin\s+ben|asees\s+kaur|javed\s+ali|papon|ankit\s+tiwari|himesh|kk|roop\s+kumar|diljit|karan\s+aujla|sidhu\s+moose|ap\s+dhillon|shubh|badshah|honey\s+singh|guru\s+randhawa|sumit\s+goswami|masoom\s+sharma|renuka\s+panwar|rahat\s+fateh|nusrat\s+fateh|jagjit\s+singh|kailash\s+kher|anuv\s+jain|prateek\s+kuhad|anirudh|sid\s+sriram|devi\s+sri|thaman|yuvan|rahman|bhajan|aarti|chalisa|mantra)\b/i;

export function isStrictlyDevotionalTrack(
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

export function inferRecommendationSeedLanguage(rawText: string): string {
  const s = String(rawText || '').trim();
  if (!s) return '';
  if (/[\u0900-\u097F]/.test(s)) return 'hindi';
  if (/[\u3040-\u30FF]/.test(s)) return 'japanese';
  if (/[\uAC00-\uD7AF]/.test(s)) return 'korean';
  if (/[\u0B80-\u0BFF\u0C00-\u0C7F\u0D00-\u0D7F\u0C80-\u0CFF]/.test(s)) return 'tamil';
  if (/\bharyanvi\b/i.test(s)) return 'haryanvi';
  if (/\bpunjabi\b/i.test(s)) return 'punjabi';
  if (INDIAN_OR_HINGLISH_MARKERS_RE.test(s)) return 'hindi';
  if (
    /[àâæçéèêëîïôœùûüÿ]|(?:^|\s)(?:n'oublie|je\s+t'aime|avec\s+toi|pourquoi|toujours|chanson|mylène)\b/i.test(
      s
    )
  ) {
    return 'french';
  }
  if (
    /[ñáíóúü¿¡]|(?:^|\s)(?:corazón|te\s+amo|contigo|siempre|despacito|bailando|quiero)\b/i.test(s)
  ) {
    return 'spanish';
  }
  if (/[a-zA-Z]{2,}/.test(s) && !/\b(bollywood|hindi|desi|sufi|ghazal|bhakti)\b/i.test(s)) {
    return 'english';
  }
  return '';
}

export function resolveRecommendationVibeSpec(
  ctxRaw: string,
  seedMeta?: { title: string; artist: string; genre: string }
): RecommendationVibeSpec | null {
  const ctx = String(ctxRaw || '').toLowerCase();

  if (
    seedMeta
      ? isStrictlyDevotionalTrack(seedMeta.title, seedMeta.artist, '', seedMeta.genre)
      : EXPLICIT_DEVOTIONAL_REGEX.test(ctx) ||
        EXCLUSIVE_DEVOTIONAL_ARTIST_REGEX.test(ctx) ||
        /\b(devotional|bhakti|bhajan|aarti|chalisa)\b/i.test(ctx)
  ) {
    return {
      clusterName: 'Devotional, Bhajans & Peace',
      genreTag: 'Devotional',
      defaultLang: 'hindi',
      useDeezer: false,
      useItunes: false,
      strictVibe: true,
      pool: [
        'Hanuman Chalisa Gulshan Kumar',
        'Hariharan Hanuman Chalisa bhajan',
        'Hansraj Raghuwanshi Mera Bhola Hai Bhandari',
        'Achyutam Keshavam Krishna bhajan',
        'Shiv Tandav Stotram Shankar Mahadevan',
        'Mere Ghar Ram Aaye Hain',
        'Har Har Shambhu Shiv Mahadeva',
        'Gayatri Mantra Anuradha Paudwal',
        'Jaya Kishori Krishna Bhajan',
        'Lakhbir Singh Lakkha Mata Bhajan',
        'Kanhaiya Mittal Khatu Shyam Bhajan',
        'Maithili Thakur Ram Bhajan',
        'Indresh Upadhyay Krishna Bhajan',
        'Rasraj Ji Maharaj Sundarkand Hanuman',
        'Ram Siya Ram Sachet Parampara',
        'Kailash Kher Babam Bam Shiva',
        'Namo Namo Shankara Kedarnath',
        'Anup Jalota Aisi Lagi Lagan',
        'Om Jai Jagdish Hare Aarti',
        'Radhe Radhe Barsane Wali Radha',
        'Narayan Mil Jayega Jubin Nautiyal',
        'Sukh Karta Dukh Harta Ganesh Aarti',
      ],
    };
  }

  // Strict leading + trailing word boundaries on LiSA / Ado / Anime so "Mona Lisa" or "Aditi" never misfires!
  if (
    /\b(anime|naruto|demon\s+slayer|suzume|radwimps|yoasobi|lisa\s+(?:gurenge|homura|crossing\s+field|unlasting|adamas|oath\s+sign)|kenshi\s+yonezu|j-?pop|one\s+piece|attack\s+on\s+titan|jujutsu|your\s+name|ghibli|ado|sawano|aimer|official\s+hige|kana-boon|creepy\s+nuts)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Anime, J-Pop & Soundtracks',
      genreTag: 'Anime',
      defaultLang: 'japanese',
      useDeezer: true,
      useItunes: true,
      strictVibe: true,
      pool: [
        'RADWIMPS suzume sparkle',
        'YOASOBI idol yaosobi',
        'Kenshi Yonezu kick back',
        'LiSA gurenge',
        'Aimer zankyosanka',
        'Official HIGE DANdism',
        'Kana-Boon silhouette',
      ],
    };
  }

  if (
    /\b(bts|blackpink|stray\s+kids|newjeans|twice|jungkook|jimin|seventeen|aespa|k-?pop|korean|le\s+sserafim|enhypen)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'K-Pop & Korean Hits',
      genreTag: 'K-Pop',
      defaultLang: 'korean',
      useDeezer: true,
      useItunes: true,
      strictVibe: true,
      pool: [
        'BTS dynamite butter',
        'Jungkook seven standing next to you',
        'BLACKPINK how you like that',
        'NewJeans super shy hype boy',
        'Stray Kids lalalala',
        'TWICE what is love',
        'aespa supernova',
      ],
    };
  }

  if (
    /\b(sumit\s+goswami|gulzaar(?:\s+chhaniwala)?|masoom\s+sharma|renuka\s+panwar|dhanda\s+nyoliwala|khasa\s+aala\s+chahar|kp\s+kundu|raj\s+mawar|sapna\s+choudhary|haryanvi|raju\s+punjabi)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Haryanvi & Desi Anthems',
      genreTag: 'Haryanvi',
      defaultLang: 'haryanvi',
      useDeezer: false,
      strictVibe: true,
      pool: [
        'Sumit Goswami Feelings Yaar Purane',
        'Masoom Sharma 2 Khatole',
        'Dhanda Nyoliwala Russian Bandana',
        'Gulzaar Chhaniwala Filter Shot',
        'Khasa Aala Chahar hits',
        'Renuka Panwar 52 Gaj Ka Daman',
        'Raju Punjabi Desi Desi Na Bolya Kar',
      ],
    };
  }

  // UK Desi / Urban Punjabi-Hindi Pop (Imran Khan, Bilal Saeed, Zack Knight, Arjun, Mickey Singh, The PropheC)
  // Kept distinct from heavy modern Punjabi drill/hip-hop so "Bewafa" / "Amplifier" gets melodic Desi Urban peers!
  if (
    /\b(imran\s+khan|bilal\s+saeed|the\s+prophec|prophec|zack\s+knight|mickey\s+singh|arjun\s+(?:coomaraswamy|kanungo)|pav\s+dharia)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Desi Urban & Punjabi Pop',
      genreTag: 'Punjabi',
      defaultLang: 'punjabi',
      useDeezer: true,
      useItunes: true,
      pool: [
        'Imran Khan Satisfya Bewafa Amplifier',
        'Bilal Saeed 12 Saal Adhi Adhi Raat',
        'The PropheC Vibe Kina Chir',
        'Zack Knight Bom Diggy',
        'Mickey Singh Rani Phone',
        'Pav Dharia Na Ja',
        'Guru Randhawa Lahore High Rated',
        'Harrdy Sandhu Backbone Kya Baat Ay',
        'B Praak Mann Bharrya Qismat',
        'Atif Aslam Doorie',
      ],
    };
  }

  if (
    /\b(jass\s+manak|garry\s+sandhu|mankirt\s+aulakh|babbu\s+maan|diljit(?:\s+dosanjh)?|karan\s+aujla|ap\s+dhillon|shubh|sidhu\s+moose(?:\s+wala)?|guru\s+randhawa|ammy\s+virk|harrdy\s+sandhu|parmish\s+verma|talwiinder|cheema\s+y|gurinder\s+gill|punjabi)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Punjabi Club & Anthems',
      genreTag: 'Punjabi',
      defaultLang: 'punjabi',
      useDeezer: true,
      useItunes: true,
      pool: [
        'Diljit Dosanjh Lover Born to Shine',
        'Karan Aujla Softly Tauba Tauba',
        'AP Dhillon Brown Munde Excuses',
        'Shubh Cheques Still Rollin',
        'Sidhu Moose Wala 295 So High',
        'Talwiinder Khayaal Wishes',
        'Guru Randhawa Lahore High Rated',
        'Harrdy Sandhu Bijlee Bijlee',
        'Ammy Virk Qismat',
        'Jass Manak Prada Lehanga',
      ],
    };
  }

  if (
    /\b(jagjit\s+singh|pankaj\s+udhas|mehdi\s+hassan|ghulam\s+ali|nusrat\s+fateh\s+ali|rahat\s+fateh\s+ali|kailash\s+kher|wadali\s+brothers|abida\s+parveen|ghazal|qawwali|sufi)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Sufi, Ghazal & Timeless Soul',
      genreTag: 'Sufi',
      defaultLang: 'hindi',
      useDeezer: false,
      strictVibe: true,
      pool: [
        'Jagjit Singh Tum Itna Jo Muskura',
        'Nusrat Fateh Ali Khan Tumhe Dillagi',
        'Rahat Fateh Ali Khan Afreen Afreen',
        'Kailash Kher Teri Deewani',
        'Pankaj Udhas Chitthi Aayi Hai',
        'A R Rahman Kun Faya Kun',
      ],
    };
  }

  if (
    /\b(backstreet\s+boys|nirvana|oasis|celine\s+dion|whitney\s+houston|george\s+michael|michael\s+jackson|mariah\s+carey|nsync|spice\s+girls|bryan\s+adams|bon\s+jovi|metallica|guns\s+n\s+roses|red\s+hot\s+chili\s+peppers|aerosmith|roxette|phil\s+collins|elton\s+john|madonna|britney\s+spears|rick\s+astley|kate\s+bush|cranberries|ace\s+of\s+base|90s\s+english|80s\s+english|70s\s+english|80s\s+pop|90s\s+pop|80s\s+rock|90s\s+rock|classic\s+rock|retro\s+english)\b/i.test(
      ctx
    ) ||
    /\*nsync|r\.e\.m\./i.test(ctx)
  ) {
    return {
      clusterName: '80s & 90s Classic English Hits',
      genreTag: '90s English',
      defaultLang: 'english',
      useDeezer: true,
      useItunes: true,
      strictVibe: true,
      pool: [
        'Backstreet Boys I Want It That Way',
        'Celine Dion My Heart Will Go On',
        'Nirvana Smells Like Teen Spirit',
        'Oasis Wonderwall',
        'George Michael Careless Whisper',
        'Whitney Houston I Will Always Love You',
        'Bryan Adams Summer Of 69',
      ],
    };
  }

  if (
    /\b(kishore(?:\s+kumar)?|lata\s+mangeshkar|rafi|mohammed\s+rafi|asha\s+bhosle|kumar\s+sanu|udit\s+narayan|alka\s+yagnik|abhijeet|kavita\s+krishnamurthy|sadhana\s+sargam|anuradha\s+paudwal|nadeem[\s-]*shravan|jatin[\s-]*lalit|anu\s+malik|viju\s+shah|r\s*d\s*burman|lucky\s+ali|hariharan|mukesh|manna\s+dey|hemant\s+kumar|geeta\s+dutt|90s|80s|70s|old\s+hindi|retro\s+bollywood|classic\s+hindi|evergreen|purana)\b/i.test(
      ctx
    ) ||
    isEraAuthenticArtist(ctx)
  ) {
    return {
      clusterName: '90s & Evergreen Bollywood',
      genreTag: '90s Bollywood',
      defaultLang: 'hindi',
      useDeezer: false,
      strictVibe: true,
      pool: [
        'Kumar Sanu Tujhe Dekha To',
        'Udit Narayan Pehla Nasha',
        'Alka Yagnik Tip Tip Barsa Paani',
        'Abhijeet Zara Sa Jhoom Loon Main',
        'Kavita Krishnamurthy Tu Cheez Badi Hai Mast',
        'Kishore Kumar Mere Sapno Ki Rani',
        'Lata Mangeshkar Lag Ja Gale',
        'A R Rahman Tu Hi Re Bombay',
        'Sonu Nigam Sandese Aate Hain',
        'Mohammed Rafi Baharo Phool Barsao',
        'Asha Bhosle Chura Liya Hai Tumne',
        'Lucky Ali O Sanam',
        'KK Pyaar Ke Pal',
        'Nadeem Shravan Mera Dil Bhi Kitna',
        'Jatin Lalit Chand Sifarish',
        'Udit Narayan Ae Mere Humsafar',
        'Sadhana Sargam Pehla Nasha',
        'Hariharan Bharat Humko Jaan Se',
      ],
    };
  }

  // Note: Check South Indian BEFORE Sad so "Devi Sri Prasad" is NEVER swallowed by "sad"!
  if (
    /\b(anirudh(?:\s+ravichander)?|sid\s+sriram|a\.?\s*r\.?\s*rahman|yuvan(?:\s+shankar)?|thaman(?:\s+s)?|devi\s+sri(?:\s+prasad)?|dsp|tollywood|kollywood|tamil|telugu|malayalam|kannada|south\s+indian)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'South Indian Chartbusters',
      genreTag: 'South Indian',
      defaultLang: 'tamil',
      useDeezer: true,
      strictVibe: true,
      pool: [
        'Anirudh Ravichander Hukum Arabic Kuthu',
        'A R Rahman Kun Faya Kun Tere Bina',
        'Sid Sriram Srivalli Inkem Inkem',
        'Devi Sri Prasad Oo Antava Saami',
        'Thaman S Buttabomma Kurchi Madathapetti',
        'Anirudh Ravichander Vaathi Coming Why This Kolaveri',
        'Yuvan Shankar Raja Rowdy Baby',
        'Anirudh Ravichander Chuttamalle Manasilaayo',
        'Sushin Shyam Illuminati Aavesham',
        'M M Keeravani Naatu Naatu',
      ],
    };
  }

  if (
    /\b(party|club|dance\s+hits|bhangra|kala\s+chashma|kar\s+gayi\s+chull|badtameez\s+dil|abhi\s+toh\s+party|saturday\s+saturday|london\s+thumakda|ghungroo|nashe\s+si\s+chadh|dj\s+waley\s+babu|bom\s+diggy|aankh\s+marey|morni\s+banke|saki\s+saki|garmi|bijlee\s+bijlee|lamberghini|gallan\s+goodiyaan|tamma\s+tamma|hookah\s+bar|dil\s+chori|high\s+heels|munni\s+badnaam|sheila\s+ki\s+jawani|desi\s+boyz|subha\s+hone\s+na\s+de|lat\s+lag\s+gayee|batameez)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Party, Club & Dance Hits',
      genreTag: 'Party',
      defaultLang: 'hindi',
      useDeezer: false,
      pool: [
        'Kala Chashma Badshah',
        'Kar Gayi Chull Kapoor and Sons',
        'Badtameez Dil Pritam',
        'Ghungroo Arijit Singh',
        'London Thumakda Amit Trivedi',
        'Abhi Toh Party Shuru Hui Hai',
        'Aankh Marey Neha Kakkar',
        'Gallan Goodiyaan Dil Dhadakne Do',
        'Subha Hone Na De Desi Boyz',
        'Dil Chori Yo Yo Honey Singh',
        'Tamma Tamma Again Badrinath',
        'Nashe Si Chadh Gayi Befikre',
        'Hookah Bar Himesh Reshammiya',
        'Morni Banke Guru Randhawa',
        'Matargashti Tamasha Mohit Chauhan',
        'Sooraj Dooba Hai Arijit Singh',
        'Balam Pichkari Yeh Jawaani Hai Deewani',
        'Dilliwaali Girlfriend Pritam',
      ],
    };
  }

  // Strict \b boundaries around sad/heartbreak/judai/bewafa so "Devi Sri Prasad" / "Sadhana" NEVER match!
  if (
    /\b(sad|heartbreak|melancholy|judai|bewafa|agar\s+tum\s+saath|channa\s+mereya|tujhe\s+kitna\s+chahne|phir\s+bhi\s+tumko\s+chaahunga|hamari\s+adhuri|humnava\s+mere|kalank|bekhayali|kaun\s+tujhe|ae\s+dil\s+hai\s+mushkil)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Sad & Deep Emotions',
      genreTag: 'Sad',
      defaultLang: 'hindi',
      useDeezer: true,
      pool: [
        'Channa Mereya Arijit Singh',
        'Agar Tum Saath Ho Arijit Singh',
        'Tujhe Kitna Chahne Lage',
        'Hamari Adhuri Kahani',
        'Humnava Mere Jubin Nautiyal',
        'Phir Bhi Tumko Chaahunga',
        'Bekhayali Kabir Singh Sachet Tandon',
        'Kaun Tujhe MS Dhoni Palak Muchhal',
        'Kalank Title Track Arijit Singh',
        'Tadap Tadap KK Hum Dil De Chuke',
        'Bhula Dena Mustafa Zahid',
        'Zaroori Tha Rahat Fateh Ali Khan',
        'Main Dhoondne Ko Zamaane Mein',
        'Pachtaoge Arijit Singh Jaani',
        'Tu Jaane Na Atif Aslam',
        'Sach Keh Raha Hai Deewana KK',
        'Roke Na Ruke Naina Arijit',
        'Jag Soona Soona Lage Rahat Fateh',
      ],
    };
  }

  if (
    /\b(gym|workout|motivational|motivation|fitness|kar\s+har\s+maidaan|zinda\s+bhaag|brothers\s+anthem|apna\s+time\s+aayega|chak\s+de\s+india|lakshya|sulthan|dangal|unstoppable\s+sia)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Motivational & Gym Power',
      genreTag: 'Motivational',
      defaultLang: 'hindi',
      useDeezer: true,
      pool: [
        'Kar Har Maidaan Fateh',
        'Zinda Bhaag Milkha Bhaag',
        'Brothers Anthem Vishal Dadlani',
        'Apna Time Aayega Divine',
        'Chak De India Sukhwinder Singh',
        'Lakshya Shankar Mahadevan',
        'Sultan Title Track Sukhwinder',
        'Dangal Title Track Daler Mehndi',
        'Aarambh Hai Prachand Gulaal',
        'Hall of Fame The Script',
        'Unstoppable Sia',
        'Believer Imagine Dragons',
        'Till I Collapse Eminem',
        'Aashayein Iqbal KK',
      ],
    };
  }

  if (
    /\b(romantic|love\s+songs|tum\s+hi\s+ho|kesariya|raataan\s+lambiyan|tera\s+ban\s+jaunga|apna\s+bana\s+le|tujh\s+mein\s+rab|tera\s+hone\s+laga|pehle\s+bhi\s+main|satranga|zaalima|husn|jo\s+tum\s+mere\s+ho)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Romantic & Love Melodies',
      genreTag: 'Romantic',
      defaultLang: 'hindi',
      useDeezer: true,
      pool: [
        'Kesariya Arijit Singh',
        'Tum Hi Ho Arijit Singh',
        'Raataan Lambiyan Jubin Nautiyal',
        'Apna Bana Le Arijit Singh',
        'Pehle Bhi Main Vishal Mishra',
        'Satranga Arijit Singh',
        'Tera Ban Jaunga Kabir Singh',
        'Tujh Mein Rab Dikhta Hai Roop Kumar',
        'Tera Hone Laga Hoon Atif Aslam',
        'Mast Magan Arijit Singh',
        'Subhanallah Yeh Jawaani Hai Deewani',
        'Shayad Love Aaj Kal Pritam',
        'Tum Se Hi Jab We Met Mohit Chauhan',
        'O Maahi Dunki Arijit Singh',
        'Pee Loon Once Upon a Time Mohit Chauhan',
        'Hawayein Jab Harry Met Sejal',
        'Dil Diyan Gallan Atif Aslam',
        'Ranjha Shershaah B Praak Jasleen',
      ],
    };
  }

  if (
    /\b(arijit(?:\s+singh)?|atif\s+aslam|jubin(?:\s+nautiyal)?|shreya(?:\s+ghoshal)?|darshan\s+raval|pritam|vishal\s+mishra|sachin-jigar|arma?an\s+malik|sonu\s+nigam|kk|mohit\s+chauhan|sachet|parampara|shilpa\s+rao|sunidhi|tulsi\s+kumar|mithoon|javed\s+ali|asees\s+kaur|stebin\s+ben|palak\s+muchhal|amit\s+trivedi|bollywood|hindi)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Bollywood Melodies & Soul',
      genreTag: 'Bollywood',
      defaultLang: 'hindi',
      useDeezer: true,
      pool: [
        'Arijit Singh Kesariya Chaleya',
        'Pritam Ae Dil Hai Mushkil',
        'Atif Aslam Jeene Laga Hoon',
        'Vishal Mishra Pehle Bhi Main',
        'Jubin Nautiyal Lut Gaye',
        'Mohit Chauhan Tum Se Hi',
        'Shreya Ghoshal Teri Meri',
        'Armaan Malik Bol Do Na Zara',
        'KK Zara Sa Jannat',
        'Sachin Jigar Apna Bana Le',
        'Sonu Nigam Abhi Mujh Mein Kahin',
        'Darshan Raval Tera Zikr',
        'Mithoon Phir Mohabbat',
        'Amit Trivedi Namo Namo',
        'Shilpa Rao Ghungroo Chaleya',
        'Sachet Tandon Maiyya Mainu',
        'Javed Ali Jashn E Bahaara',
        'Papon Moh Moh Ke Dhaage',
      ],
    };
  }

  if (
    /\b(divine|kr\$na|krsna|raftaar|seedhe\s+maut|mc\s+stan|emiway|ikky|badshah|honey\s+singh|bohemia|eminem|drake|kendrick|travis\s+scott|kanye|21\s+savage|metro\s+boomin|hip.?hop|rap)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Hip-Hop & Rap Sessions',
      genreTag: 'Hip-Hop',
      defaultLang: 'english',
      useDeezer: true,
      useItunes: true,
      pool: [
        'DIVINE Kohinoor Mirchi',
        'KR$NA No Cap',
        'Kendrick Lamar Not Like Us HUMBLE',
        'Drake Gods Plan',
        'Travis Scott FEIN Goosebumps',
        'Eminem Lose Yourself Without Me',
        'Eminem Mockingbird Stan',
        'Kanye West Flashing Lights',
        '21 Savage Redrum',
        'J Cole No Role Modelz',
        'Metro Boomin Superhero',
        'Future Mask Off',
      ],
    };
  }

  if (
    /\b(kordhell|dvrst|hensonn|pharmacist|baila\s+lento|interworld|moon\s*deity|sxmpra|playaphonk|ghostface\s+playa|phonk|drift)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Drift Phonk & Night Drive',
      genreTag: 'Phonk',
      defaultLang: 'english',
      useDeezer: true,
      useItunes: true,
      strictVibe: true,
      pool: [
        'Kordhell Murder In My Mind',
        'DVRST Close Eyes',
        'Hensonn Sahara',
        'INTERWORLD Metamorphosis',
        'MoonDeity Neon Blade',
      ],
    };
  }

  if (
    /\b(alan\s+walker|marshmello|martin\s+garrix|calvin\s+harris|david\s+guetta|chainsmokers|kygo|avicii|skrillex|tiesto|illenium|edm|electronic|house|trance)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Electronic & Dance Pulse',
      genreTag: 'Electronic',
      defaultLang: 'english',
      useDeezer: true,
      useItunes: true,
      pool: [
        'Alan Walker Faded Alone',
        'Avicii Wake Me Up Levels',
        'Calvin Harris Summer Feel So Close',
        'The Chainsmokers Closer Roses',
        'Martin Garrix Animals Scared to Be Lonely',
        'Zedd Clarity Stay',
        'Kygo Firestone Higher Love',
        'Marshmello Happier Silence',
        'David Guetta Titanium',
        'Clean Bandit Rather Be Symphony',
      ],
    };
  }

  if (
    /\b(the\s+weeknd|dua\s+lipa|bruno\s+mars|ed\s+sheeran|taylor\s+swift|billie\s+eilish|ariana\s+grande|justin\s+bieber|post\s+malone|shawn\s+mendes|harry\s+styles|charlie\s+puth|olivia\s+rodrigo|sza|sabrina\s+carpenter|adele|ruth\s+b|jvke|conan\s+gray|benson\s+boone|teddy\s+swims|stephen\s+sanchez|tate\s+mcrae|sia|katy\s+perry|lady\s+gaga|rihanna|selena\s+gomez|miley\s+cyrus|sam\s+smith|lewis\s+capaldi|dean\s+lewis|james\s+arthur|pop)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Global Pop & Chart Hits',
      genreTag: 'Pop',
      defaultLang: 'english',
      useDeezer: true,
      useItunes: true,
      pool: [
        'The Weeknd Blinding Lights Starboy',
        'The Weeknd Save Your Tears Die For You',
        'Bruno Mars Die With A Smile Locked Out of Heaven',
        'Dua Lipa Levitating Dont Start Now',
        'Ed Sheeran Shivers Photograph',
        'Billie Eilish Birds of a Feather Lovely',
        'Justin Bieber Stay Ghost Peaches',
        'Taylor Swift Cruel Summer Blank Space',
        'Harry Styles As It Was Watermelon Sugar',
        'Charlie Puth Attention We Dont Talk Anymore',
        'Post Malone Circles Sunflower',
        'Sabrina Carpenter Espresso Please Please Please',
        'Olivia Rodrigo Drivers License Vampire',
        'Benson Boone Beautiful Things',
        'Teddy Swims Lose Control',
        'Lewis Capaldi Someone You Loved',
        'Adele Set Fire to the Rain Easy on Me',
        'Shawn Mendes Treat You Better Mercy',
      ],
    };
  }

  if (
    /\b(alice\s+merton|imagine\s+dragons|onerepublic|coldplay|linkin\s+park|arctic\s+monkeys|tame\s+impala|queen|the\s+neighbourhood|glass\s+animals|vance\s+joy|hozier|twenty\s+one\s+pilots|rock|alternative|indie)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Rock, Indie & Alternative',
      genreTag: 'Rock',
      defaultLang: 'english',
      useDeezer: true,
      useItunes: true,
      pool: [
        'Imagine Dragons Thunder Whatever It Takes',
        'Imagine Dragons Bones Enemy Demons',
        'Coldplay Viva La Vida Yellow',
        'Coldplay Fix You The Scientist',
        'OneRepublic Counting Stars I Aint Worried',
        'Arctic Monkeys Do I Wanna Know 505',
        'Linkin Park Numb In The End',
        'Twenty One Pilots Stressed Out Heathens',
        'The Neighbourhood Sweater Weather Daddy Issues',
        'Glass Animals Heat Waves',
        'Tame Impala The Less I Know The Better',
        'Hozier Take Me to Church Too Sweet',
        'Vance Joy Riptide',
        'Alice Merton No Roots',
        'Queen Bohemian Rhapsody Dont Stop Me Now',
      ],
    };
  }

  if (
    /\b(lofi|lo-fi|chill|acoustic|ambient|relax|sleep|prateek\s+kuhad|anuv\s+jain|cigarettes\s+after\s+sex|joji)\b/i.test(
      ctx
    )
  ) {
    return {
      clusterName: 'Chill & Acoustic Sessions',
      genreTag: 'Chill',
      defaultLang: 'hindi',
      useDeezer: true,
      pool: [
        'Anuv Jain Husn Baarishein Alag Aasmaan',
        'Prateek Kuhad Kasoor Cold Mess',
        'Cigarettes After Sex Apocalypse',
        'Joji Glimpse of Us Slow Dancing',
        'Mitraz Akhiyaan Gulaab Junoon',
        'Dikshant Aankhon Se Batana',
        'Zaeden Tere Bina',
        'Abdul Hannan Iraaday Bikhra',
      ],
    };
  }

  return null;
}

export function matchesStrictRecommendationVibe(params: {
  title: string;
  artist: string;
  album: string;
  candLang: string;
  effectiveLang: string;
  vibeSpec: RecommendationVibeSpec;
}): boolean {
  const { title, artist, album, candLang, effectiveLang, vibeSpec } = params;
  const hay = `${title || ''} ${artist || ''} ${album || ''}`;

  if (vibeSpec.genreTag !== 'Devotional' && isStrictlyDevotionalTrack(title, artist, album)) {
    return false;
  }
  if (
    vibeSpec.genreTag !== 'Phonk' &&
    /\b(?:montagem|automotivo|bail[aã]o|proibid[aã]o|mandel[aã]o|danada\s+me\s+ligando|funk\s+(?:de|do|da|paulista|carioca))\b/i.test(
      hay
    )
  ) {
    return false;
  }
  if (vibeSpec.genreTag === 'Party' || vibeSpec.genreTag === 'Motivational') {
    if (
      /\b(sad|heartbreak|judai|bewafa|pachtaoge|channa\s+mereya|hamari\s+adhuri|tadap|tears|broken\s+heart)\b/i.test(
        hay
      )
    ) {
      return false;
    }
  }
  if (vibeSpec.genreTag === 'Sad') {
    if (
      /\b(party|dj\s+mix|club\s+mix|item\s+song|bhangra|saturday\s+saturday|abhi\s+toh\s+party|chammak\s+challo|nashe\s+si\s+chadh|kala\s+chashma|kar\s+gayi\s+chull|badtameez\s+dil|ghungroo|sheila\s+ki\s+jawani|munni\s+badnaam|garmi|aankh\s+marey|saki\s+saki|london\s+thumakda|bom\s+diggy|dj\s+waley\s+babu|lungi\s+dance|gallan\s+goodiyaan|hookah\s+bar|subha\s+hone\s+na\s+de|mangal\s+rang|ramayana|sadda\s+move|sadda\s+dil|sadda\s+haq|ganpati|bappa|morya)\b/i.test(
        hay
      )
    ) {
      return false;
    }
  }

  if (effectiveLang === 'english' && INDIAN_OR_HINGLISH_MARKERS_RE.test(hay)) {
    return false;
  }
  if (
    effectiveLang === 'english' &&
    /\b(bollywood|bhojpuri|haryanvi|tollywood|kollywood|despacito|bailando|reggaeton)\b/i.test(hay)
  ) {
    return false;
  }

  if (effectiveLang && candLang) {
    const l = candLang.toLowerCase();
    if (
      effectiveLang === 'english' &&
      /\b(hindi|punjabi|haryanvi|bhojpuri|bihari|gujarati|marathi|assamese|tamil|telugu|malayalam|kannada|korean|japanese|spanish|french|portuguese|arabic)\b/.test(
        l
      )
    ) {
      return false;
    }
    if (
      effectiveLang === 'hindi' &&
      /\b(english|haryanvi|bhojpuri|tamil|telugu|malayalam|kannada|spanish|french|korean|japanese|portuguese)\b/.test(
        l
      )
    ) {
      return false;
    }
    if (
      effectiveLang === 'hindi' &&
      (vibeSpec.genreTag === 'Romantic' ||
        vibeSpec.genreTag === 'Sad' ||
        vibeSpec.genreTag === '90s Bollywood') &&
      /\bpunjabi\b/.test(l)
    ) {
      return false;
    }
    if (
      (effectiveLang === 'punjabi' || effectiveLang === 'haryanvi') &&
      /\b(bhojpuri|tamil|telugu|malayalam|kannada|spanish|french|korean|japanese|portuguese)\b/.test(
        l
      )
    ) {
      return false;
    }
  }

  if (!vibeSpec.strictVibe) return true;
  switch (vibeSpec.genreTag) {
    case '90s Bollywood': {
      if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(hay)) return false;
      if (
        /\b(sumit\s+goswami|masoom\s+sharma|renuka\s+panwar|dhanda\s+nyoliwala|khasa\s+aala|gulzaar|mc\s+stan|ap\s+dhillon|karan\s+aujla|shubh|sidhu\s+moose|kordhell|dvrst|bts|blackpink|radwimps|yoasobi)\b/i.test(
          hay
        )
      ) {
        return false;
      }
      if (
        candLang &&
        /\b(english|spanish|korean|japanese|tamil|telugu|malayalam|kannada|haryanvi)\b/i.test(candLang)
      ) {
        return false;
      }
      return true;
    }
    case '90s English': {
      if (REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(hay)) return false;
      if (
        /\b(arijit\s+singh|neha\s+kakkar|badshah|honey\s+singh|diljit|sumit\s+goswami|masoom\s+sharma|bhojpuri|haryanvi)\b/i.test(
          hay
        )
      ) {
        return false;
      }
      if (
        candLang &&
        /\b(hindi|punjabi|haryanvi|bhojpuri|tamil|telugu|korean|japanese)\b/i.test(candLang)
      ) {
        return false;
      }
      return true;
    }
    case 'Sufi':
      return /\b(sufi|qawwali|ghazal|jagjit|pankaj\s+udhas|mehdi\s+hassan|ghulam\s+ali|nusrat|rahat\s+fateh|kailash\s+kher|wadali|abida|kun\s+faya|afreen|maula|khwaja|tajdar|piya)\b/i.test(
        hay
      );
    case 'Devotional':
      return isStrictlyDevotionalTrack(title, artist, album);
    case 'Phonk':
      return /\b(phonk|drift|cowbell|memphis|kordhell|dvrst|hensonn|interworld|sxmpra|moondeity|playaphonk|ghostface|pharmacist|raizhell|mc\s+orsen)\b/i.test(
        hay
      );
    case 'Haryanvi':
      return /\b(haryanvi|ragni|sumit\s+goswami|masoom\s+sharma|renuka\s+panwar|dhanda\s+nyoliwala|khasa\s+aala|gulzaar|raju\s+punjabi|bintu\s+pabra|ajay\s+hooda|amit\s+saini|sapna\s+choudhary|raj\s+mawar|kd\s+desi|haryana|jaat|desi|badmashi)\b/i.test(
        hay
      );
    case 'Anime':
      return /\b(anime|naruto|demon\s+slayer|suzume|radwimps|yoasobi|lisa|kenshi\s+yonezu|aimer|official\s+hige|kana-boon|creepy\s+nuts|ado|sawano|one\s+piece|jujutsu|attack\s+on\s+titan|ghibli|j-?pop)\b/i.test(
        hay
      );
    case 'K-Pop':
      return /\b(bts|blackpink|stray\s+kids|newjeans|twice|jungkook|jimin|seventeen|aespa|le\s+sserafim|enhypen|fifty\s+fifty|ive|txt|exo|korean|k-?pop)\b/i.test(
        hay
      );
    case 'South Indian':
      return /\b(anirudh|sid\s+sriram|rahman|yuvan|thaman|devi\s+sri|dsp|tamil|telugu|malayalam|kannada|kollywood|tollywood|harris\s+jayaraj|ilaiyaraaja|sushin|prasad)\b/i.test(
        hay
      );
    default:
      return true;
  }
}

export function hashRecSeedString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Computes balanced, non-monoculture score so verified hits rotate meaningfully across
 * sessions rather than letting the exact same 6 static pool songs lock slots 1-6 forever.
 */
export function computeRecommendationCandidateScore(params: {
  playCount?: number;
  deezerRank?: number;
  isAiPick?: boolean;
  aiArtistMatch?: boolean;
  source?: 'graph' | 'related_artist' | 'ai' | 'vibe' | 'taste' | 'album' | 'artist_top';
  mode: RecommendationMode;
  isTasteArtist: boolean;
  isSeedArtist: boolean;
  sameLangMatch: boolean;
  adjacentLangMatch: boolean;
  langMismatch: boolean;
  durationSec?: number;
  isClassicVibe?: boolean;
  isClassicArtist?: boolean;
  candYear?: number;
  sessionSeed: string;
  itemId: string;
}): number {
  let score = 0;

  if (params.isAiPick) {
    score += 78;
    if (params.aiArtistMatch) score += 22;
  }

  if (params.source === 'graph' || params.source === 'related_artist') {
    score += params.mode === 'familiar' ? 28 : params.mode === 'discover' ? 54 : 44;
  } else if (params.source === 'artist_top') {
    score += params.mode === 'discover' ? 8 : params.mode === 'familiar' ? 46 : 36;
  } else if (params.source === 'taste') {
    score += params.mode === 'discover' ? 4 : params.mode === 'familiar' ? 48 : 38;
  } else if (params.source === 'vibe') {
    score += 18;
  }

  if (params.isClassicVibe) {
    if (params.isClassicArtist) score += 50;
    if (params.candYear && params.candYear > 1945 && params.candYear <= 2006) score += 32;
    else if (params.candYear && params.candYear >= 2016 && !params.isClassicArtist) score -= 50;
  }

  if (params.isTasteArtist) score += params.mode === 'discover' ? -24 : params.mode === 'familiar' ? 54 : 36;
  if (params.isSeedArtist) {
    if (params.mode === 'familiar') score += 30;
    else if (params.mode === 'discover') score -= 24;
    else score += 16;
  }

  // Calibrated popularity ceiling (+56 max, not +95) so one 500M-stream track doesn't choke out
  // fresh related-artist picks and user favorites forever.
  const pc = params.playCount || 0;
  if (pc >= 15_000_000) score += 56;
  else if (pc >= 2_000_000) score += 48;
  else if (pc >= 200_000) score += 36;
  else if (pc >= 20_000) score += 20;
  else if (pc > 0 && pc < 3_000) score -= 65;

  const dr = params.deezerRank || 0;
  if (dr >= 500_000) score += 54;
  else if (dr >= 250_000) score += 44;
  else if (dr >= 90_000) score += 26;
  else if (dr > 0 && dr < 30_000) score -= 55;

  if (params.sameLangMatch) score += 34;
  else if (params.adjacentLangMatch) score += 10;
  else if (params.langMismatch) score -= 60;

  if (params.durationSec && params.durationSec >= 135 && params.durationSec <= 340) {
    score += 10;
  }

  // Meaningful session-seed rotation variance among already-qualified candidates
  if (score >= 20) {
    score += hashRecSeedString(`${params.sessionSeed}:${params.itemId}`) % 38;
  }

  return score;
}
