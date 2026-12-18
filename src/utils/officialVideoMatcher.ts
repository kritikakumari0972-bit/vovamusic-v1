export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function isValidYouTubeVideoId(value: unknown): value is string {
  return typeof value === 'string' && YOUTUBE_VIDEO_ID_RE.test(value.trim());
}

export function isSafeMediaOrLinkUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}

export interface VerifiedOfficialVideo {
  videoId: string;
  title: string;
  channel: string;
  artists: string[];
}

export interface OfficialVideoCandidate {
  youtubeVideoId?: string;
  videoId?: string;
  rawTitle?: string;
  title?: string;
  channel?: string;
  channelTitle?: string;
  artist?: string;
  durationSeconds?: number;
  viewCount?: number;
  views?: string;
  isVerifiedArtist?: boolean;
  isVerified?: boolean;
  isLive?: boolean;
  isUpcoming?: boolean;
  isTopic?: boolean;
  publishedTimeText?: string;
}

export interface OfficialVideoTarget {
  title: string;
  artist?: string;
  album?: string;
  durationSeconds?: number;
}

// Verified via YouTube oEmbed + official channel checks (NO dead IDs, lyric videos, or re-uploaders)
export const VERIFIED_OFFICIAL_VIDEOS: Record<string, VerifiedOfficialVideo> = {
  'feelings': {
    videoId: 'AZmAgoir1Tc',
    title: 'Sumit Goswami - Feelings | KHATRI (Official Video)',
    channel: 'Sony Music India',
    artists: ['sumit goswami', 'khatri'],
  },
  'feelings sumit goswami': {
    videoId: 'AZmAgoir1Tc',
    title: 'Sumit Goswami - Feelings | KHATRI (Official Video)',
    channel: 'Sony Music India',
    artists: ['sumit goswami'],
  },
  '52 gaj ka daman': {
    videoId: 'CZt-rVn2BJs',
    title: '52 GAJ KA DAMAN | Pranjal Dahiya | Aman Jaji | Renuka Panwar',
    channel: 'Desi Records',
    artists: ['renuka panwar', 'pranjal dahiya', 'aman jaji'],
  },
  'filter shot': {
    videoId: 'ztNkwPMCfqc',
    title: 'Gulzaar Chhaniwala - Filter Shot (Full Video)',
    channel: 'Sonotek',
    artists: ['gulzaar chhaniwala'],
  },
  'kesariya': {
    videoId: 'BddP6PYo2gs',
    title: 'Kesariya - Brahmāstra | Arijit Singh | Pritam',
    channel: 'Sony Music India',
    artists: ['arijit singh', 'pritam', 'amitabh bhattacharya'],
  },
  'apna bana le': {
    videoId: 'ElZfdU54Cp8',
    title: 'Apna Bana Le - Bhediya | Arijit Singh | Sachin-Jigar',
    channel: 'Zee Music Company',
    artists: ['arijit singh', 'sachin jigar', 'sachin-jigar'],
  },
  'tum hi ho': {
    videoId: 'IJq0yyWug1k',
    title: 'Tum Hi Ho - Aashiqui 2 (Full Video Song) | Arijit Singh',
    channel: 'T-Series',
    artists: ['arijit singh', 'mithoon'],
  },
  'chaleya': {
    videoId: 'VAdGW7QDJiU',
    title: 'JAWAN: Chaleya (Hindi) | Arijit Singh, Shilpa Rao | Anirudh',
    channel: 'T-Series',
    artists: ['arijit singh', 'shilpa rao', 'anirudh'],
  },
  'ghungroo': {
    videoId: 'qFkNATtc3mc',
    title: 'Ghungroo Song | WAR | Arijit Singh, Shilpa Rao',
    channel: 'YRF',
    artists: ['arijit singh', 'shilpa rao', 'vishal shekhar'],
  },
  'hanuman chalisa': {
    videoId: 'AETFvQonfV8',
    title: 'Shree Hanuman Chalisa | Hariharan | Gulshan Kumar',
    channel: 'T-Series Bhakti Sagar',
    artists: ['hariharan', 'gulshan kumar'],
  },
  'shree hanuman chalisa': {
    videoId: 'AETFvQonfV8',
    title: 'Shree Hanuman Chalisa | Hariharan | Gulshan Kumar',
    channel: 'T-Series Bhakti Sagar',
    artists: ['hariharan', 'gulshan kumar'],
  },
  'brown munde': {
    videoId: 'VNs_cCtdbPc',
    title: 'Brown Munde - AP Dhillon | Gurinder Gill | Shinda Kahlon',
    channel: 'APDHILLON',
    artists: ['ap dhillon', 'gurinder gill', 'shinda kahlon'],
  },
  'excuses': {
    videoId: 'vX2cDW8LUWk',
    title: 'Excuses (Official Video) | AP Dhillon | Gurinder Gill | Intense',
    channel: 'Intense',
    artists: ['ap dhillon', 'gurinder gill', 'intense'],
  },
  'proper patola': {
    videoId: 'YmXJp4RtBCM',
    title: 'Proper Patola - Official Video | Diljit Dosanjh, Badshah, Aastha Gill',
    channel: 'Sony Music India',
    artists: ['diljit dosanjh', 'badshah', 'aastha gill'],
  },
  'kala chashma': {
    videoId: 'k4yXQkG2s1E',
    title: 'Kala Chashma | Baar Baar Dekho | Badshah, Neha Kakkar',
    channel: 'Zee Music Company',
    artists: ['badshah', 'neha kakkar', 'amar arshi', 'prem hardeep'],
  },
  'buzz': {
    videoId: 'dUaCEs3HfdI',
    title: 'Aastha Gill - Buzz feat. Badshah (Official Music Video)',
    channel: 'Sony Music India',
    artists: ['aastha gill', 'badshah'],
  },
  'blinding lights': {
    videoId: '4NRXx6U8ABQ',
    title: 'The Weeknd - Blinding Lights (Official Video)',
    channel: 'TheWeekndVEVO',
    artists: ['the weeknd', 'weeknd'],
  },
  'starboy': {
    videoId: '34Na4j8AVgA',
    title: 'The Weeknd - Starboy ft. Daft Punk (Official Video)',
    channel: 'TheWeekndVEVO',
    artists: ['the weeknd', 'weeknd', 'daft punk'],
  },
  'shape of you': {
    videoId: 'JGwWNGJdvx8',
    title: 'Ed Sheeran - Shape of You (Official Music Video)',
    channel: 'Ed Sheeran',
    artists: ['ed sheeran'],
  },
  'levitating': {
    videoId: 'TUVcZfQe-Kw',
    title: 'Dua Lipa - Levitating Featuring DaBaby (Official Music Video)',
    channel: 'Dua Lipa',
    artists: ['dua lipa', 'dababy'],
  },
  'believer': {
    videoId: '7wtfhZwyrcc',
    title: 'Imagine Dragons - Believer (Official Music Video)',
    channel: 'ImagineDragonsVEVO',
    artists: ['imagine dragons'],
  },
  'enemy': {
    videoId: 'D9G1VOjN_84',
    title: 'Imagine Dragons x J.I.D - Enemy (Official Music Video)',
    channel: 'ImagineDragonsVEVO',
    artists: ['imagine dragons', 'j.i.d', 'jid'],
  },
  'bones': {
    videoId: 'TO-_3tck2tg',
    title: 'Imagine Dragons - Bones (Official Music Video)',
    channel: 'ImagineDragonsVEVO',
    artists: ['imagine dragons'],
  },
  'radioactive': {
    videoId: 'ktvTqknDobU',
    title: 'Imagine Dragons - Radioactive',
    channel: 'ImagineDragonsVEVO',
    artists: ['imagine dragons'],
  },
  'demons': {
    videoId: 'mWRsgZuwf_8',
    title: 'Imagine Dragons - Demons (Official Music Video)',
    channel: 'ImagineDragonsVEVO',
    artists: ['imagine dragons'],
  },
  'thunder': {
    videoId: 'fKopy74weus',
    title: 'Imagine Dragons - Thunder',
    channel: 'ImagineDragonsVEVO',
    artists: ['imagine dragons'],
  },
  'die with a smile': {
    videoId: 'kPa7bsKwL-c',
    title: 'Lady Gaga, Bruno Mars - Die With A Smile (Official Music Video)',
    channel: 'LadyGagaVEVO',
    artists: ['lady gaga', 'bruno mars'],
  },
  'espresso': {
    videoId: 'eVli-tstM5E',
    title: 'Sabrina Carpenter - Espresso',
    channel: 'SabrinaCarpenterVEVO',
    artists: ['sabrina carpenter'],
  },
  'please please please': {
    videoId: 'cF1Na4AIecM',
    title: 'Sabrina Carpenter - Please Please Please',
    channel: 'SabrinaCarpenterVEVO',
    artists: ['sabrina carpenter'],
  },
  'birds of a feather': {
    videoId: 'V9PVRfjEBTI',
    title: 'Billie Eilish - BIRDS OF A FEATHER (Official Music Video)',
    channel: 'BillieEilishVEVO',
    artists: ['billie eilish'],
  },
  'despacito': {
    videoId: 'kJQP7kiw5Fk',
    title: 'Luis Fonsi - Despacito ft. Daddy Yankee',
    channel: 'LuisFonsiVEVO',
    artists: ['luis fonsi', 'daddy yankee'],
  },
  'bad guy': {
    videoId: 'DyDfgMOUjCI',
    title: 'Billie Eilish - bad guy',
    channel: 'BillieEilishVEVO',
    artists: ['billie eilish'],
  },
  'night changes': {
    videoId: 'syFZfO_wfMQ',
    title: 'One Direction - Night Changes',
    channel: 'OneDirectionVEVO',
    artists: ['one direction'],
  },
  'raataan lambiyan': {
    videoId: 'gvyUuxdRdR4',
    title: 'Raataan Lambiyan – Official Video | Shershaah | Jubin Nautiyal, Asees Kaur',
    channel: 'Sony Music India',
    artists: ['jubin nautiyal', 'asees kaur', 'tanishk bagchi'],
  },
  'dil diyan gallan': {
    videoId: 'SAcpESN_Fk4',
    title: 'Dil Diyan Gallan Song | Tiger Zinda Hai | Atif Aslam',
    channel: 'YRF',
    artists: ['atif aslam', 'vishal shekhar'],
  },
  'pasoori': {
    videoId: '5Eqb_-j3FDA',
    title: 'Coke Studio | Season 14 | Pasoori | Ali Sethi x Shae Gill',
    channel: 'Coke Studio Pakistan',
    artists: ['ali sethi', 'shae gill'],
  },
  'perfect': {
    videoId: '2Vv-BfVoq4g',
    title: 'Ed Sheeran - Perfect (Official Music Video)',
    channel: 'Ed Sheeran',
    artists: ['ed sheeran'],
  },
  'someone you loved': {
    videoId: 'zABLecsR5UE',
    title: 'Lewis Capaldi - Someone You Loved',
    channel: 'LewisCapaldiVEVO',
    artists: ['lewis capaldi'],
  },
  'stay': {
    videoId: 'kTJczUoc26U',
    title: 'The Kid LAROI, Justin Bieber - STAY (Official Video)',
    channel: 'TheKidLAROIVEVO',
    artists: ['the kid laroi', 'kid laroi', 'justin bieber'],
  },
  'as it was': {
    videoId: 'H5v3kku4y6Q',
    title: 'Harry Styles - As It Was (Official Video)',
    channel: 'HarryStylesVEVO',
    artists: ['harry styles'],
  },
  'flowers': {
    videoId: 'G7KNmW9a75Y',
    title: 'Miley Cyrus - Flowers (Official Video)',
    channel: 'MileyCyrusVEVO',
    artists: ['miley cyrus'],
  },
  'see you again': {
    videoId: 'RgKAFK5djSk',
    title: 'Wiz Khalifa - See You Again ft. Charlie Puth (Official Video)',
    channel: 'Wiz Khalifa Music',
    artists: ['wiz khalifa', 'charlie puth'],
  },
  'faded': {
    videoId: '60ItHLz5WEA',
    title: 'Alan Walker - Faded',
    channel: 'Alan Walker',
    artists: ['alan walker'],
  },
  'closer': {
    videoId: '0zGcUoRlhmw',
    title: 'The Chainsmokers - Closer (Official Video) ft. Halsey',
    channel: 'ChainsmokersVEVO',
    artists: ['the chainsmokers', 'chainsmokers', 'halsey'],
  },
  'senorita': {
    videoId: 'Pkh8UtuejGw',
    title: 'Shawn Mendes, Camila Cabello - Señorita',
    channel: 'ShawnMendesVEVO',
    artists: ['shawn mendes', 'camila cabello'],
  },
  'memories': {
    videoId: 'SlPhMPnQ58k',
    title: 'Maroon 5 - Memories (Official Video)',
    channel: 'Maroon5VEVO',
    artists: ['maroon 5'],
  },
  'channa mereya': {
    videoId: '284Ov7ysmfA',
    title: 'Channa Mereya Full Video - Ae Dil Hai Mushkil | Arijit Singh | Pritam',
    channel: 'Sony Music India',
    artists: ['arijit singh', 'pritam'],
  },
  'tera ban jaunga': {
    videoId: 'mQiiw7uRngk',
    title: 'Full Song: Tera Ban Jaunga | Kabir Singh | Tulsi Kumar, Akhil Sachdeva',
    channel: 'T-Series',
    artists: ['akhil sachdeva', 'tulsi kumar'],
  },
  'aaj ki raat': {
    videoId: 'hxMNYkLN7tI',
    title: 'Aaj Ki Raat - Full Song | Stree 2 | Madhubanti Bagchi, Divya Kumar',
    channel: 'Saregama Music',
    artists: ['madhubanti bagchi', 'sachin jigar', 'divya kumar'],
  },
  'tauba tauba': {
    videoId: 'LK7-_dgAVQE',
    title: 'Tauba Tauba | Bad Newz | Karan Aujla',
    channel: 'Saregama Music',
    artists: ['karan aujla'],
  },
  'lover': {
    videoId: 'mH_LFkWxpI0',
    title: 'Diljit Dosanjh: Lover (Official Music Video)',
    channel: 'Diljit Dosanjh',
    artists: ['diljit dosanjh'],
  },
  'g.o.a.t.': {
    videoId: 'cl0a3i2wFcc',
    title: 'Diljit Dosanjh - G.O.A.T. (Official Music Video)',
    channel: 'Diljit Dosanjh',
    artists: ['diljit dosanjh'],
  },
  'goat': {
    videoId: 'cl0a3i2wFcc',
    title: 'Diljit Dosanjh - G.O.A.T. (Official Music Video)',
    channel: 'Diljit Dosanjh',
    artists: ['diljit dosanjh'],
  },
  'peaches': {
    videoId: 'tQ0yjYUFKAE',
    title: 'Justin Bieber - Peaches ft. Daniel Caesar, Giveon',
    channel: 'JustinBieberVEVO',
    artists: ['justin bieber', 'daniel caesar', 'giveon'],
  },
  'hawayein': {
    videoId: 'lBACSadCKaQ',
    title: 'Hawayein Full Video - Jab Harry Met Sejal | Arijit Singh | Pritam',
    channel: 'SonyMusicIndiaVEVO',
    artists: ['arijit singh', 'pritam'],
  },
  'husn': {
    videoId: 'gJLVTKhTnog',
    title: 'Anuv Jain - HUSN (Official Video)',
    channel: 'Anuv Jain',
    artists: ['anuv jain'],
  },
  'jo tum mere ho': {
    videoId: 'ilNt2bikxDI',
    title: 'Anuv Jain - JO TUM MERE HO (Official Video)',
    channel: 'Anuv Jain',
    artists: ['anuv jain'],
  },
  'softly': {
    videoId: 'cWMxCE2HTag',
    title: 'Karan Aujla - SOFTLY (Official Music Video)',
    channel: 'Karan Aujla',
    artists: ['karan aujla', 'ikky'],
  },
  'for a reason': {
    videoId: '-YlmnPh-6rE',
    title: 'For A Reason (Official Video) | Karan Aujla | Ikky',
    channel: 'Rehaan Records',
    artists: ['karan aujla', 'ikky'],
  },
  'obsessed': {
    videoId: 'ZAp3xJ7GsY8',
    title: 'Obsessed - Riar Saab, Abhijay Sharma (Official Music Video)',
    channel: 'Riar Saab',
    artists: ['riar saab', 'abhijay sharma'],
  },
  'heeriye': {
    videoId: 'RLzC55ai0eo',
    title: 'Heeriye (Official Video) | Jasleen Royal ft. Arijit Singh',
    channel: 'Jasleen Royal',
    artists: ['jasleen royal', 'arijit singh'],
  },
  'satranga': {
    videoId: 'HrnrqYxYrbk',
    title: 'ANIMAL: SATRANGA (Song) | Arijit Singh | Shreyas Puranik',
    channel: 'T-Series',
    artists: ['arijit singh', 'shreyas puranik'],
  },
  'pehle bhi main': {
    videoId: 'iAIBF2ngbWY',
    title: 'ANIMAL: Pehle Bhi Main (Full Video) | Vishal Mishra',
    channel: 'T-Series',
    artists: ['vishal mishra', 'raj shekhar'],
  },
  'o maahi': {
    videoId: 'Etkd-07gnxM',
    title: 'Dunki: O Maahi (Full Video) | Arijit Singh | Pritam',
    channel: 'T-Series',
    artists: ['arijit singh', 'pritam'],
  },
  'sajni': {
    videoId: 'AFTIVN8rRbI',
    title: 'Sajni (Full Video) | Laapataa Ladies | Arijit Singh, Ram Sampath',
    channel: 'T-Series',
    artists: ['arijit singh', 'ram sampath'],
  },
  'naatu naatu': {
    videoId: '4_eEgJhsBMo',
    title: 'Full Video: Naatu Naatu Song (Telugu) | RRR | M M Keeravaani',
    channel: 'T-Series Telugu',
    artists: ['rahul sipligunj', 'kaala bhairava', 'keeravaani', 'keeravani'],
  },
  'raabta': {
    videoId: '-d9nvq3402M',
    title: 'Raabta (Kehte Hain Khuda) Full Song Video | Agent Vinod | Arijit Singh',
    channel: 'T-Series',
    artists: ['arijit singh', 'pritam'],
  },
};

const GENERIC_ARTIST_TOKENS = new Set([
  'the',
  'and',
  'feat',
  'ft',
  'featuring',
  'with',
  'official',
  'music',
  'records',
  'record',
  'songs',
  'song',
  'band',
  'group',
  'studio',
  'studios',
  'production',
  'productions',
  'entertainment',
  'films',
  'film',
  'brothers',
  'sisters',
  'various',
  'artists',
  'artist',
  'singh',
  'kaur',
  'kumar',
  'kumari',
  'sharma',
  'khan',
  'kapoor',
  'verma',
  'patel',
  'gupta',
  'rao',
  'das',
  'roy',
  'sen',
  'ali',
  'ram',
  'raj',
  'dev',
  'son',
  'gill',
  'sandhu',
  'sidhu',
  'bhatt',
  'joshi',
  'mishra',
  'tiwari',
  'yadav',
  'pandey',
  'nair',
  'reddy',
  'iyer',
  'menon',
  'jain',
  'agarwal',
  'malhotra',
  'mehta',
  'khanna',
  'chopra',
  'bose',
  'dutta',
  'shetty',
  'deol',
  'malik',
  'ahmed',
  'hussain',
  'shah',
  'lil',
  'big',
  'bad',
  'kid',
  'young',
  'king',
  'queen',
  'dj',
  'mc',
  'dr',
  'mr',
  'ms',
  'mrs',
  'sir',
  'lady',
  'baby',
  'boy',
  'girl',
  'one',
  'two',
  'new',
  'old',
  'john',
  'chris',
  'david',
  'james',
  'alex',
  'mike',
  'nick',
  'sam',
  'dan',
  'mark',
  'paul',
  'taylor',
  'brown',
  'smith',
  'jones',
  'williams',
  'martin',
  'lee',
  'kim',
  'park',
  'choi',
  'karan',
  'rohit',
  'amit',
  'sumit',
  'rahul',
  'vishal',
  'neha',
  'priya',
  'pooja',
  'shreya',
  'sunidhi',
]);

const EXPLICIT_ALTERNATE_VARIANT_RE =
  /\b(?:remix|recreated|remake|reprise|live|concert|unplugged|acoustic|cover|karaoke|slowed|reverb|sped\s*up|speed\s*up|nightcore|lofi|lo[\s-]*fi|mashup|medley|instrumental|piano|guitar|violin|flute|8d|16d|bass\s*boosted|lyric|lyrics|lyrical|stripped|orchestral|demo)\b/i;

const TRUSTED_OFFICIAL_LABEL_RE =
  /(?:vevo$|\bt[\s-]*series\b|\bsony\s*music\b|\bzee\s*music\b|\byrf\b|\byash\s*raj\b|\btips\s*(?:official|films|punjabi|bhojpuri|marathi|gujarati|tamil|telugu|industries)\b|\bsaregama\b|\bspeed\s*records\b|\bdesi\s*music\s*factory\b|\bplay\s*dmf\b|\bdesi\s*melodies\b|\bdm\s*-\s*desi\s*melodies\b|\bdesi\s*records\b|\bwhite\s*hill\b|\baditya\s*music\b|\blahari\s*music\b|\bthink\s*music\b|\bsun\s*tv\b|\bjunglee\s*music\b|\beros\s*now\b|\bshemaroo\b|\bultra\s*bollywood\b|\bultra\s*music\b|\bhumble\s*music\b|\bgeet\s*mp3\b|\bjass\s*records\b|\brehaan\s*records\b|\brun[\s-]*up\s*records\b|\bsagahits\b|\btimes\s*music\b|\bsvf\b|\bishtar\s*music\b|\bvenus\b|\bpanorama\s*music\b|\bvyrl\s*(?:originals|punjabi|haryanvi)?\b|\bcoke\s*studio\b|\bnescafe\s*basement\b|\bsonotek\b|\bpop\s*chartbusters\b|\bharyanvi\s*maina\b|\bmor\s*haryanvi\b|\bnav\s*haryanvi\b|\bsingle\s*track\s*studios\b|\bbrown\s*town\s*music\b|\bcrown\s*records\b|\blokdhun\b|\bmuz?ik247\b|\bmanorama\s*music\b|\bmango\s*music\b|\bmrt\s*music\b|\bdharma\s*productions\b|\bred\s*chillies\b|\bartiste\s*first\b|\bmass\s*appeal\b|\bgully\s*gang\b|\bkalamkaar\b|\bazadi\s*records\b|\bbantai\s*records\b|\bwarner\s*music\b|\buniversal\s*music\b|\batlantic\s*records\b|\brepublic\s*records\b|\binterscope\b|\bcolumbia\s*records\b|\brca\s*records\b|\bcapitol\s*records\b|\bisland\s*records\b|\bdef\s*jam\b|\bparlophone\b|\belektra\b|\bfueled\s*by\s*ramen\b|\bepic\s*records\b|\barista\s*records\b|\bgeffen\s*records\b|\bvirgin\s*(?:music|records)\b|\bpolydor\b|\bdomino\s*recording\b|\bxl\s*recordings\b|\b4ad\b|\bsub\s*pop\b|\bmatador\s*records\b|\bepitaph\b|\broadrunner\s*records\b|\bnuclear\s*blast\b|\bnapalm\s*records\b|\bspinnin['’]?\s*records\b|\bmonstercat\b|\barmada\s*music\b|\bnocopyrightsounds\b|\bhybe\s*labels\b|\bsmtown\b|\bjyp\s*entertainment\b|\byg\s*entertainment\b|\bstarship\s*(?:tv|entertainment)\b|\b1thek\b|\bstone\s*music\b|\bgenie\s*music\b|\brimas\s*entertainment\b|\bovo\s*sound\b|\bcactus\s*jack\b|\btop\s*dawg\b|\bdreamville\b|\bquality\s*control\b|\bmahra\s*tora\b|\bgaane\s*sune\s*ansune\b|\b90'?s\s*gaane\b|\brdc\s*(?:media|rajasthani|haryanvi)\b|\bndj\s*film\b|\bdesi\s*geet\b|\bgem\s*tunes\b|\bdivo\s*music\b)/i;

const THIRD_PARTY_UNOFFICIAL_CHANNEL_RE =
  /(?:\blyrics?\b|\blyrical\b|\b7clouds\b|\bindie\s*india\b|\bfan\s*club\b|\bfandom\b|\bfanpage\b|\bfans\b|\bstan\b|\bstatus\b|\bwhatsapp\b|\beditz\b|\bedits\b|\bamv\b|\bkaraoke\b|\bsing\s*king\b|\bcovers?\b|\btribute\b|\bpiano\b|\bguitar\b|\bviolin\b|\bflute\b|\bchords\b|\bslowed\b|\breverb\b|\bnightcore\b|\bdaycore\b|\bphonk\b|\bringtone\b|\bjukebox\b|\bplaylist\b|\bnon[\s-]*stop\b|\bshorts\b|\breels\b|\breact(?:ion|s)?\b|\btoonism\b|\bgroovora\b|\bworld\s*famous\b|\bcakes\s*(?:&|and)\s*eclairs\b|\bpizza\s*music\b|\bplugin\s*vibes\b|\bjust\s*music\b|\bearth\s*lyrics\b|\bzaini\b|\bunique\s*vibes\b|\bchill\s*tracks\b|\blatin\s*hype\b|\bcassiopeia\b|\bshadow\s*music\b|\blatinnow\b|\bdope\s*lyrics\b|\btaj\s*tracks\b|\btrending\s*tracks\b|\broyal\s*vibes\b|\bsyrebral\s*vibes\b|\bcloudkid\b|\baura\s*music\b|\bvibe[sz]?\b|\blofi\b|\blo[\s-]*fi\b|\bmusic\s*(?:world|beats|zone|hub|lover|station|box|terminal)\b|\bsong\s*(?:lyrics|status|world)\b|\bbollywood\s*hits\b|\bhindi\s*hits\b|\bpunjabi\s*hits\b|\bmem(?:e|es)\b|\btrap\s*nation\b|\bchill\s*nation\b|\bbass\s*nation\b|\bmrsuicidesheep\b|\bproximity\b|\bgenius\b|\bcolorsxstudios\b|\bbbc\s*(?:music|radio)\b|\bmtv\b|\brolling\s*stone\b)/i;

const GENERIC_ALBUM_NOISE_RE =
  /^(?:single|ep|greatest\s*hits|best\s*of.*|top\s*\d+.*|various\s*artists?|unknown.*|original\s*motion\s*picture\s*soundtrack)$/i;

export function normalizeUnicodeText(raw: string): string {
  if (!raw) return '';
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´]/g, "'");
}

export function cleanVideoTitleForLookup(raw: string): string {
  if (!raw) return '';
  return normalizeUnicodeText(raw)
    .toLowerCase()
    .replace(/\b([a-z])\.([a-z])\.([a-z])(?:\.([a-z]))?\.?\b/g, '$1$2$3$4')
    .replace(/([a-z0-9])!([a-z0-9])/g, '$1i$2')
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/\s*[\(\[].*?[\)\]]/g, '')
    .replace(/\s*[-–—]\s*(official|music|video|audio|lyric|lyrics|lyrical|hd|4k|8k|remastered|full\s*video|full\s*song).*$/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSearchTokens(raw: string): string[] {
  return normalizeUnicodeText(raw)
    .toLowerCase()
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function foldRepeatedChars(word: string): string {
  if (word.length < 4) return word;
  return word.replace(/(.)\1+/g, '$1');
}

function tokenMatchesList(targetToken: string, candidateTokens: string[]): boolean {
  if (candidateTokens.includes(targetToken)) return true;
  if (targetToken.length >= 4) {
    const folded = foldRepeatedChars(targetToken);
    return candidateTokens.some((ct) => ct.length >= 4 && foldRepeatedChars(ct) === folded);
  }
  return false;
}

export function splitArtistNames(rawArtist?: string): string[] {
  if (!rawArtist) return [];
  return normalizeUnicodeText(rawArtist)
    .replace(/\b(?:feat\.?|ft\.?|featuring|with|starring|prod\.?|by|x)\b/gi, ',')
    .replace(/\s*[&,;|/]\s*/g, ',')
    .replace(/\s*\([^)]*\)/g, '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && !/^(?:unknown|various artists?|va|official artist)$/i.test(s));
}

export function extractPrimaryArtistForQuery(rawArtist?: string): string {
  const names = splitArtistNames(rawArtist);
  if (names.length === 0) return '';
  return names.slice(0, 2).join(' ');
}

function stripChannelSuffixes(channel: string): string {
  return normalizeUnicodeText(channel)
    .toLowerCase()
    .replace(/vevo$/i, '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\b(?:official|music|channel|tv|records|melodies|entertainment|videos?)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function artistPhraseMatchesNormalizedText(artistPhrase: string, hayNorm: string, hayTokens: string[]): boolean {
  const aNorm = normalizeUnicodeText(artistPhrase)
    .toLowerCase()
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!aNorm) return false;

  const aNoSpace = aNorm.replace(/\s+/g, '');
  const hayNoSpace = hayNorm.replace(/\s+/g, '');

  // Exact full phrase with word boundaries
  if (hayNorm === aNorm) return true;
  if (` ${hayNorm} `.includes(` ${aNorm} `)) return true;
  // Exact spaceless match for handles like APDHILLON, TheWeeknd, SabrinaCarpenter
  if (aNoSpace.length >= 5 && (hayNoSpace === aNoSpace || hayTokens.some((t) => t === aNoSpace))) return true;

  const aTokens = aNorm.split(/\s+/).filter(Boolean);
  if (aTokens.length === 0) return false;

  // All tokens of a multi-word artist name present (e.g. "Arijit Singh" -> both "arijit" & "singh")
  if (aTokens.length >= 2 && aTokens.every((t) => tokenMatchesList(t, hayTokens))) {
    return true;
  }

  // Distinctive single token (e.g. "Arijit", "Pritam", "Aujla", "Dhillon", "Atif", "Sheeran", "Weeknd")
  const distinctive = aTokens.filter((t) => t.length >= 4 && !GENERIC_ARTIST_TOKENS.has(t));
  if (distinctive.length > 0 && distinctive.every((t) => tokenMatchesList(t, hayTokens))) {
    return true;
  }

  // Short unique artist token (3 chars like "JID", "SZA", "BTS", "H.E.R.") only if entire artist name is 1 token
  if (aTokens.length === 1 && aTokens[0].length >= 2 && !GENERIC_ARTIST_TOKENS.has(aTokens[0])) {
    return tokenMatchesList(aTokens[0], hayTokens);
  }

  return false;
}

export function channelMatchesTargetArtist(channel: string, targetArtist?: string): boolean {
  if (!channel || !targetArtist) return false;
  if (/-\s*topic$/i.test(channel.trim())) return false;
  const stripped = stripChannelSuffixes(channel);
  if (!stripped || stripped.length < 2) return false;
  const chanTokens = stripped.split(/\s+/).filter(Boolean);
  const chanCompact = stripped.replace(/\s+/g, '');

  const artists = splitArtistNames(targetArtist);
  for (const artist of artists) {
    const aNorm = normalizeUnicodeText(artist)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!aNorm) continue;
    const aCompact = aNorm.replace(/\s+/g, '');
    if (chanCompact === aCompact) return true;
    // Also check if channel is "artist - extra" or "artist x ..." with high overlap
    const rawArtistTokens = aNorm.split(/\s+/).filter(Boolean);
    const distinctiveTokens = rawArtistTokens.filter((t) => !GENERIC_ARTIST_TOKENS.has(t));
    const aTokens = distinctiveTokens.length > 0 ? distinctiveTokens : rawArtistTokens;
    if (aTokens.length === 0) continue;
    const matched = aTokens.filter((t) => tokenMatchesList(t, chanTokens)).length;
    if (matched === aTokens.length && chanTokens.length <= rawArtistTokens.length + 2) {
      return true;
    }
    if (aCompact.length >= 6 && chanCompact.includes(aCompact) && chanCompact.length <= aCompact.length + 6) {
      return true;
    }
  }
  return false;
}

export function isTrustedOfficialMusicChannel(channel: string): boolean {
  if (!channel) return false;
  const trimmed = normalizeUnicodeText(channel).trim();
  if (!trimmed || /-\s*topic$/i.test(trimmed)) return false;
  if (THIRD_PARTY_UNOFFICIAL_CHANNEL_RE.test(trimmed)) return false;
  return TRUSTED_OFFICIAL_LABEL_RE.test(trimmed);
}

export function isThirdPartyUnofficialChannel(channel: string): boolean {
  if (!channel) return false;
  const trimmed = normalizeUnicodeText(channel).trim();
  if (!trimmed) return false;
  return THIRD_PARTY_UNOFFICIAL_CHANNEL_RE.test(trimmed);
}

export function parseYouTubeViewCount(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.round(raw);
  if (typeof raw !== 'string' || !raw.trim()) return 0;
  const text = raw.replace(/,/g, '').trim().toUpperCase();
  const compact = text.match(/(\d+(?:\.\d+)?)\s*([KMBT])\b/);
  if (compact) {
    const val = parseFloat(compact[1]);
    const mult =
      compact[2] === 'T' ? 1e12 : compact[2] === 'B' ? 1e9 : compact[2] === 'M' ? 1e6 : 1e3;
    return Number.isFinite(val) ? Math.round(val * mult) : 0;
  }
  const plain = text.match(/(\d+)/);
  if (plain) {
    const val = parseInt(plain[1], 10);
    return Number.isFinite(val) ? val : 0;
  }
  return 0;
}

const DISALLOWED_TITLE_RULES: Array<{ test: RegExp; allowWhenTargetMatches?: RegExp }> = [
  {
    test: /(?:\blyrics?\b|\blyrical\b|\blyrcial\b|\blyricl\b|\blyircal\b|\blyirics?\b|with\s+lyric|lyric\s*video|lyrics\s*video|on\s+screen\s+lyric)/i,
    allowWhenTargetMatches: /\b(?:lyric|lyrics|lyrical)\b/i,
  },
  {
    test: /(?:\bkaraoke\b|\bsing[\s-]*along\b|\bminus\s*one\b|\bbacking\s*track\b|\bacapella\b|\ba\s+capella\b)/i,
    allowWhenTargetMatches: /\b(?:karaoke|acapella|a\s+capella)\b/i,
  },
  {
    test: /(?:\bcover\b|\bcovers\b|\btribute\b|\bparody\b|\bspoof\b|\bai\s+(?:cover|version)\b|\bfan[\s-]*(?:made|video|edit|mv)\b|\bamv\b|\bgmv\b|\beditz\b|\b(?:sad|whatsapp|status)\s*(?:video|song|edit)\b|\bwhatsapp\b|\bstatus\b|\breels?\b|\bshorts?\b|#shorts|\btiktok\b|\bringtone\b|\bbgm\b|\bbackground\s*music\b|\btransition\s*edit\b|\bvideo\s*edit\b)/i,
    allowWhenTargetMatches: /\b(?:cover|tribute|parody|amv|bgm|ringtone)\b/i,
  },
  {
    test: /(?:\bslowed\b|\breverb\b|\bsped\s*up\b|\bspeed\s*up\b|\bnightcore\b|\bdaycore\b|\bchipmunk\b|\b(?:3d|8d|16d|32d)\s*(?:audio|song|music)?\b|\bbass\s*boosted\b|\bpitched\b|\blofi\b|\blo[\s-]*fi\b|\b(?:1|2|3|5|8|10)\s*hours?\b|\b1\s*hr\b|\bloop\b|\bnon[\s-]*stop\b|\bmashup\b|\bmedley\b|\bjukebox\b|\bplaylist\b|\bjhankar\b|\bcompilation\b)/i,
    allowWhenTargetMatches: /\b(?:slowed|reverb|sped\s*up|speed\s*up|nightcore|lofi|lo[\s-]*fi|mashup|medley|8d|16d)\b/i,
  },
  {
    test: /(?:\bremix\b|\bremake\b|\brecreated\b|\breimagined\b|\breprise\b|\bunplugged\b|\bacoustic\b|\bstripped\b|\binstrumental\b|\bpiano\s*(?:cover|version|tutorial|arrangement|only)\b|\bguitar\s*(?:cover|version|tutorial|chords|lesson)\b|\bviolin\s*(?:cover|version)\b|\bflute\s*(?:cover|version)\b|\bharmonica\b|\bdrum\s*(?:cover|performance)\b|\bukulele\b|\bsaxophone\b|\borchestral\b|\bmusic\s*box\b|\btutorial\b|\bhow\s+to\s+play\b|\bchords?\b|\btabs\b|\bchipmunks?\b|\bdj\s+(?:remix|mix|song|version)\b)/i,
    allowWhenTargetMatches: /\b(?:remix|reprise|unplugged|acoustic|stripped|instrumental|piano|guitar|orchestral|dj)\b/i,
  },
  {
    test: /(?:\blive\s+(?:at|in|from|performance|session|concert|version|video|on|lounge|show|tour)\b|\(\s*live\s*\)|\[\s*live\s*\]|\bconcert\b|\bfestival\b|\bheadline\s+set\b|\btiny\s*desk\b|\bmtv\s*unplugged\b|\bvevo\s*(?:ctrl|dscvr|presents)\b|\bstage\s*performance\b|\bawards?\s*(?:show|performance|20\d\d)\b|\bfacebook\s*concert\b|\bcoachella\b|\bglastonbury\b|\bgrammys?\b|\bfallon\b|\bkimmel\b|\bsnl\b|\bgraham\s*norton\b|\bbbc\s*radio\b)/i,
    allowWhenTargetMatches: /\b(?:live|concert|festival|unplugged|session|tour)\b/i,
  },
  {
    test: /(?:\bofficial\s*audio\b|\baudio\s*only\b|\baudio\s*song\b|\bfull\s*audio\b|\bfull\s*song\s*audio\b|\baudio\s*track\b|\(\s*audio\s*\)|\[\s*audio\s*\]|\bprovided\s+to\s+youtube\b|\bvisuali[sz]er\b|\bstatic\s*video\b)/i,
    allowWhenTargetMatches: /\b(?:audio|visuali[sz]er)\b/i,
  },
  {
    test: /(?:\breact(?:ion|s|ing)?\b|\breview\b|\bbreakdown\b|\bexplained\b|\bmeaning\b|\bbehind\s+the\s+scenes\b|\bbts\s*(?:video|making)\b|\bmaking\s*(?:of|video)\b|\bteaser\b|\btrailer\b|\bpromo\b|\bglimpse\b|\bsneak\s*peek\b|\bfirst\s*look\b|\bpreview\b|\bsnippet\b|\bleaked\b|\binterview\b|\bpodcast\b|\bdialogue\b|\bprank\b|\broast\b|\bcomedy\b|\bdance\s*(?:cover|practice|steps|choreography|tutorial|routine)\b|\bchoreography\b|\bzumba\b|\bworkout\s*(?:mix|video)\b|\bclean\s*(?:version|music\s*video|edit)\b|\bcensored\b|\bsong\s*promo\b|\bdeleted\s*scene\b|\bmotion\s*poster\b|\bshort\s*film\b|\bfull\s*movie\b|\bmovie\s*scene\b|\broblox\b|\bminecraft\b|\bfortnite\b|\bgacha\b|\bsubway\s*surfers\b)/i,
    allowWhenTargetMatches: /\b(?:teaser|trailer|clean|dance\s*practice)\b/i,
  },
  {
    test: /\b(?:female|male|duet|sad|slow|dj|english|hindi|bengali|tamil|telugu|malayalam|kannada|marathi|gujarati|punjabi|bhojpuri|korean|spanish|arabic|urdu|french|japanese|russian|odia|assamese|haryanvi)\s+version\b/i,
    allowWhenTargetMatches: /\b(?:female|male|duet|sad|version|hindi|tamil|telugu|punjabi|english|bengali|malayalam|kannada|marathi|korean|spanish)\b/i,
  },
  {
    test: /\b(?:best\s+songs|top\s*\d+|songs?\s*collection|audio\s*jukebox|video\s*jukebox|hit\s*songs)\b/i,
  },
];

export function isDisallowedVideoTitle(rawTitle: string, targetTitle = ''): boolean {
  const norm = normalizeUnicodeText(rawTitle).toLowerCase();
  const targetNorm = normalizeUnicodeText(targetTitle).toLowerCase();
  if (!norm) return true;
  for (const rule of DISALLOWED_TITLE_RULES) {
    if (rule.test.test(norm)) {
      if (rule.allowWhenTargetMatches && rule.allowWhenTargetMatches.test(targetNorm)) {
        continue;
      }
      return true;
    }
  }
  return false;
}

export function findVerifiedOfficialVideo(title: string, artist?: string): VerifiedOfficialVideo | null {
  if (!title) return null;
  if (EXPLICIT_ALTERNATE_VARIANT_RE.test(normalizeUnicodeText(title))) {
    return null;
  }

  const coreTitle = cleanVideoTitleForLookup(title);
  const coreWithArtist = cleanVideoTitleForLookup(`${title} ${artist || ''}`);
  const normArtist = normalizeUnicodeText(artist || '')
    .toLowerCase()
    .replace(/([a-z0-9])\$([a-z0-9])/g, '$1s$2')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const artistTokens = normArtist ? normArtist.split(/\s+/).filter(Boolean) : [];

  const checkEntry = (entry?: VerifiedOfficialVideo): VerifiedOfficialVideo | null => {
    if (!entry || !isValidYouTubeVideoId(entry.videoId)) return null;
    if (!normArtist || entry.artists.length === 0) return entry;
    const matched = entry.artists.some((a) => artistPhraseMatchesNormalizedText(a, normArtist, artistTokens));
    return matched ? entry : null;
  };

  return checkEntry(VERIFIED_OFFICIAL_VIDEOS[coreWithArtist]) || checkEntry(VERIFIED_OFFICIAL_VIDEOS[coreTitle]);
}

export function extractPrimaryTitleSegment(rawTitle: string, targetArtist?: string): string {
  const stripped = normalizeUnicodeText(rawTitle)
    .replace(/[\(\[][^)\]]*[\)\]]/g, ' ')
    .split('|')[0]
    .trim();

  // Strip common official prefixes like "Full Song:", "Full Video:", "LYRICAL:", "JAWAN:", "ANIMAL:", "Dunki:"
  const afterColon = stripped.includes(':')
    ? stripped.replace(/^(?:full\s*(?:video|song)|official\s*video|video\s*song|song|new\s*song)\s*:\s*/i, '')
    : stripped;

  const dashParts = afterColon.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
  if (dashParts.length >= 2 && targetArtist) {
    const artists = splitArtistNames(targetArtist);
    let idx = 0;
    while (idx < dashParts.length - 1) {
      const partTokens = normalizeSearchTokens(dashParts[idx]);
      const partNorm = partTokens.join(' ');
      const isArtistPart =
        partTokens.length > 0 &&
        artists.some((a) => artistPhraseMatchesNormalizedText(a, partNorm, partTokens));
      if (!isArtistPart) break;
      idx++;
    }
    return dashParts[idx] || dashParts[0];
  }
  return dashParts[0] || afterColon;
}

export function scoreOfficialVideoCandidate(
  cand: OfficialVideoCandidate,
  target: OfficialVideoTarget
): { score: number; isOfficial: boolean; reason?: string } {
  const videoId = String(cand.youtubeVideoId || cand.videoId || '').trim();
  if (!isValidYouTubeVideoId(videoId)) return { score: -1, isOfficial: false, reason: 'invalid_id' };
  if (cand.isLive || cand.isUpcoming) return { score: -1, isOfficial: false, reason: 'live_or_upcoming' };

  const rawTitle = String(cand.rawTitle || cand.title || '').trim();
  const channel = String(cand.channel || cand.channelTitle || '').trim();
  if (!rawTitle) return { score: -1, isOfficial: false, reason: 'empty_title' };
  if (cand.isTopic || /-\s*topic$/i.test(channel)) return { score: -1, isOfficial: false, reason: 'topic_channel' };

  if (isThirdPartyUnofficialChannel(channel)) {
    return { score: -1, isOfficial: false, reason: 'unofficial_channel' };
  }
  if (isDisallowedVideoTitle(rawTitle, target.title)) {
    return { score: -1, isOfficial: false, reason: 'disallowed_title' };
  }

  // Duration sanity
  const targetDur = typeof target.durationSeconds === 'number' && target.durationSeconds > 0 ? target.durationSeconds : 0;
  const candDur = typeof cand.durationSeconds === 'number' && cand.durationSeconds > 0 ? cand.durationSeconds : 0;
  const minDur = targetDur > 0 && targetDur < 95 ? Math.max(40, targetDur - 25) : 75;
  const maxDur = targetDur > 480 ? Math.min(1800, targetDur + 240) : 900;
  if (candDur > 0 && (candDur < minDur || candDur > maxDur)) {
    return { score: -1, isOfficial: false, reason: 'duration_out_of_range' };
  }

  // Title matching (NFKD-normalized, word-boundary with doubled-letter tolerance)
  const cleanTargetTitle = cleanVideoTitleForLookup(target.title);
  const allTargetTokens = cleanTargetTitle.split(/\s+/).filter(Boolean);
  const titleTokens = allTargetTokens.filter((w) => w.length >= 2 || /^\d+$/.test(w));
  if (titleTokens.length === 0) return { score: -1, isOfficial: false, reason: 'empty_target_title' };

  const candFullTokens = normalizeSearchTokens(rawTitle);
  const matchedTitleTokens = titleTokens.filter((w) => tokenMatchesList(w, candFullTokens)).length;
  const titleRatio = matchedTitleTokens / titleTokens.length;
  const requiredRatio = titleTokens.length <= 2 ? 1.0 : 0.75;
  if (titleRatio < requiredRatio) {
    return { score: -1, isOfficial: false, reason: 'title_mismatch' };
  }

  // Require the lead song title (before "|" and before trailing video/feat credits) to contain the target title
  const beforePipe = normalizeUnicodeText(rawTitle).split('|')[0] || rawTitle;
  const descriptorIdx = beforePipe.search(
    /\b(?:official\s*(?:music\s*)?video|full\s*video(?:\s*song)?|video\s*song|full\s*song\s*video|music\s*video|full\s*song)\b|\(\s*song\s*\)|\b(?:feat\.?|ft\.?|featuring)\b/i
  );
  let leadSongText = beforePipe;
  if (descriptorIdx > 0) {
    const prefix = beforePipe.slice(0, descriptorIdx).replace(/[\s\-:([\]]+$/g, '').trim();
    if (
      prefix.length >= 2 &&
      !/^(?:full|official|new|latest|hindi|punjabi|tamil|telugu|original|hd|4k|video|song|music)$/i.test(prefix)
    ) {
      leadSongText = prefix;
    }
  }
  const leadSongTokens = normalizeSearchTokens(leadSongText);
  const segMatchedCount = titleTokens.filter((w) => tokenMatchesList(w, leadSongTokens)).length;
  const isCokeStudio = /\bcoke\s*studio\b/i.test(beforePipe);
  if (!isCokeStudio && segMatchedCount / titleTokens.length < requiredRatio) {
    return { score: -1, isOfficial: false, reason: 'title_only_in_metadata_suffix' };
  }

  // For multi-word titles, prevent scattered accidental word matches across a different song's title
  // (e.g. "Naam Hai Tera ... Aap Kaa Surroor" matching "Teraa Suroor")
  if (!isCokeStudio && titleTokens.length >= 2) {
    const tokenMatchesAt = (targetToken: string, candToken: string): boolean =>
      candToken === targetToken ||
      (targetToken.length >= 4 &&
        candToken.length >= 4 &&
        foldRepeatedChars(candToken) === foldRepeatedChars(targetToken));
    const positionLists = titleTokens
      .map((w) => {
        const idxs: number[] = [];
        for (let i = 0; i < leadSongTokens.length; i++) {
          if (tokenMatchesAt(w, leadSongTokens[i])) idxs.push(i);
        }
        return idxs;
      })
      .filter((list) => list.length > 0);
    if (positionLists.length >= 2) {
      let bestSpan = Infinity;
      const pointers = new Array<number>(positionLists.length).fill(0);
      while (true) {
        let minVal = Infinity;
        let maxVal = -Infinity;
        let minListIdx = 0;
        for (let i = 0; i < positionLists.length; i++) {
          const val = positionLists[i][pointers[i]];
          if (val < minVal) {
            minVal = val;
            minListIdx = i;
          }
          if (val > maxVal) maxVal = val;
        }
        bestSpan = Math.min(bestSpan, maxVal - minVal);
        pointers[minListIdx]++;
        if (pointers[minListIdx] >= positionLists[minListIdx].length) break;
      }
      const maxAllowedSpan = titleTokens.length === 2 ? 2 : titleTokens.length + 1;
      if (bestSpan > maxAllowedSpan) {
        return { score: -1, isOfficial: false, reason: 'title_tokens_scattered' };
      }
    }
  }

  // Guard single-word titles against matching a completely different song (e.g. "Stay" vs "Stay With Me")
  const primarySegment = extractPrimaryTitleSegment(rawTitle, target.artist);
  const segTokens = normalizeSearchTokens(primarySegment);
  const cleanCandTitle = cleanVideoTitleForLookup(primarySegment);
  const foldPhrase = (s: string) => s.split(/\s+/).filter(Boolean).map(foldRepeatedChars).join(' ');
  const isExactSegment = cleanCandTitle === cleanTargetTitle || foldPhrase(cleanCandTitle) === foldPhrase(cleanTargetTitle);

  let score = Math.round(titleRatio * 180);
  if (isExactSegment) {
    score += 110;
  } else if (titleTokens.length === 1 && segTokens.length >= 3) {
    // Allow movie prefix before colon like "Dunki: O Maahi" or "WAR", but penalize multi-word unrelated titles
    const hasMovieColon = rawTitle.split('|')[0].includes(':');
    if (!hasMovieColon) {
      score -= 120;
    }
  } else if (
    ` ${segTokens.join(' ')} `.includes(` ${cleanTargetTitle} `) ||
    ` ${foldPhrase(segTokens.join(' '))} `.includes(` ${foldPhrase(cleanTargetTitle)} `)
  ) {
    score += 55;
  }

  // Reject unrequested alternate featured artist mismatch when primary target artist doesn't ask for it
  const targetNormLower = normalizeUnicodeText(target.title).toLowerCase();
  const rawNormLower = normalizeUnicodeText(rawTitle).toLowerCase();
  if (
    /\b(?:ft\.?|feat\.?|featuring)\s+[a-z]/i.test(rawNormLower) &&
    !/\b(?:ft\.?|feat\.?|featuring)\b/i.test(targetNormLower) &&
    target.artist
  ) {
    const featMatch = rawNormLower.match(/\b(?:ft\.?|feat\.?|featuring)\s+([a-z0-9]+)/i);
    const featWord = featMatch?.[1] || '';
    const targetArtistTokens = normalizeSearchTokens(target.artist);
    if (featWord.length >= 3 && !tokenMatchesList(featWord, targetArtistTokens)) {
      score -= 75;
    }
  }

  // Artist verification
  const targetArtists = splitArtistNames(target.artist);
  const combinedNorm = `${candFullTokens.join(' ')} ${normalizeSearchTokens(channel).join(' ')}`.trim();
  const combinedTokens = combinedNorm ? combinedNorm.split(/\s+/) : [];
  const matchesChanArtist = channelMatchesTargetArtist(channel, target.artist);
  const isTrustedLabel = isTrustedOfficialMusicChannel(channel);
  const isVerifiedIndieLabel =
    !isTrustedLabel &&
    Boolean(cand.isVerified) &&
    /\b(?:records?|music|entertainment|films|productions|studios?)\b/i.test(channel) &&
    !THIRD_PARTY_UNOFFICIAL_CHANNEL_RE.test(channel);

  let matchedArtistsCount = 0;
  if (targetArtists.length > 0) {
    for (const a of targetArtists) {
      if (artistPhraseMatchesNormalizedText(a, combinedNorm, combinedTokens)) {
        matchedArtistsCount++;
      }
    }
    if (matchedArtistsCount === 0 && !matchesChanArtist) {
      return { score: -1, isOfficial: false, reason: 'artist_mismatch' };
    }
    score += 100 + Math.min(3, matchedArtistsCount) * 25;
  }

  // Channel authority (blocks fan channels & hijacked verified-artist re-uploaders)
  const viewCount = parseYouTubeViewCount(cand.viewCount ?? cand.views);
  const isOfficialChannel = isTrustedLabel || matchesChanArtist;
  const isVerifiedOfficialArtist = Boolean(cand.isVerifiedArtist) && matchesChanArtist;
  const isVerifiedMatchingArtist = Boolean(cand.isVerified) && matchesChanArtist;

  if (isVerifiedOfficialArtist) {
    score += 360;
  } else if (isTrustedLabel) {
    score += cand.isVerified ? 320 : 260;
  } else if (isVerifiedMatchingArtist) {
    score += 290;
  } else if (matchesChanArtist) {
    // Unverified artist-named channel: require real views so fake "Melanie  " / "Harry Styles" channels lose
    score += viewCount >= 500_000 ? 150 : viewCount >= 50_000 ? 40 : -140;
  } else if (isVerifiedIndieLabel && viewCount >= 250_000) {
    score += 200;
  } else if (cand.isVerifiedArtist && !matchesChanArtist) {
    // Hijacked/unrelated verified-artist channel re-uploading another artist's song
    return { score: -1, isOfficial: false, reason: 'unrelated_verified_artist' };
  } else {
    // Random third-party channel (never let it win as "official")
    return { score: -1, isOfficial: false, reason: 'untrusted_channel' };
  }

  // Require real authority/traction so tiny fake channels can't pass
  const isRecentRelease = Boolean(
    cand.publishedTimeText && /\b(?:second|minute|hour|day|week)s?\s+ago\b/i.test(cand.publishedTimeText)
  );
  if (viewCount >= 100_000_000) score += 190;
  else if (viewCount >= 10_000_000) score += 150;
  else if (viewCount >= 1_000_000) score += 110;
  else if (viewCount >= 200_000) score += 65;
  else if (viewCount >= 25_000) score += 20;
  else if (viewCount > 0 && viewCount < 10_000 && !isRecentRelease && !isTrustedLabel && !isVerifiedOfficialArtist) {
    return { score: -1, isOfficial: false, reason: 'low_views_unverified' };
  }

  // Explicit official video title signals (only awarded to already-authorized channels!)
  const hasExplicitVideoLabel =
    /\b(?:official\s*(?:music\s*)?video|full\s*video(?:\s*song)?|video\s*song|full\s*song\s*video|music\s*video)\b/i.test(rawNormLower);
  if (/\bofficial\s*music\s*video\b/i.test(rawNormLower)) score += 140;
  else if (/\bofficial\s*video\b/i.test(rawNormLower)) score += 120;
  else if (/\bfull\s*video(?:\s*song)?\b|\bvideo\s*song\b|\bfull\s*song\s*video\b/i.test(rawNormLower)) score += 110;
  else if (/\bmusic\s*video\b/i.test(rawNormLower)) score += 70;
  else if (/\bfull\s*song\b/i.test(rawNormLower) && isTrustedLabel) score += 35;
  else if (isOfficialChannel && (isVerifiedOfficialArtist || /vevo$/i.test(channel))) {
    // Official VEVO/OAC uploads sometimes have clean titles like "Artist - Song", but auto-generated
    // Topic/Art Tracks merged into an OAC often say "(Remastered 20xx)" without any video label.
    if (/\(\s*remaster(?:ed)?(?:\s+\d{4})?\s*\)/i.test(rawNormLower)) {
      score -= 90;
    } else {
      score += 30;
    }
  }

  if (/\b(?:4k|8k|uhd)\b/i.test(rawNormLower) && isOfficialChannel && hasExplicitVideoLabel) score += 12;

  // Duration alignment with target track
  if (targetDur > 0 && candDur > 0) {
    const diff = Math.abs(candDur - targetDur);
    if (candDur < targetDur * 0.42 && candDur < 120) {
      score -= 180;
    } else if (diff <= 15) {
      score += 45;
    } else if (diff <= 45) {
      score += 25;
    } else if (diff <= 95) {
      score += 10;
    } else if (diff > 240) {
      score -= 120;
    }
  }

  // Album / movie hint (great for Bollywood soundtracks & distinguishing original vs remake)
  if (target.album && !GENERIC_ALBUM_NOISE_RE.test(target.album.trim())) {
    const albTokens = normalizeSearchTokens(target.album).filter(
      (w) => w.length >= 3 && !/^(?:the|and|from|original|motion|picture|soundtrack|ost|deluxe|edition|version|remastered|vol)$/i.test(w)
    );
    if (albTokens.length > 0) {
      const albMatched = albTokens.filter((w) => tokenMatchesList(w, candFullTokens)).length;
      if (albMatched / albTokens.length >= 0.6) {
        score += 65;
      }
    }
  }

  const isOfficial = isVerifiedOfficialArtist || isTrustedLabel || isVerifiedMatchingArtist;
  return { score, isOfficial };
}

export function isAllowedYouTubeSearchHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'youtube.com' || h === 'www.youtube.com' || h === 'm.youtube.com' || h === 'music.youtube.com';
}
