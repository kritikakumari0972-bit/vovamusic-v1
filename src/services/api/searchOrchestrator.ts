import { Track, Artist, Album, SearchIntent } from '../../types/music';
import { ITunesAdapter } from './itunesAdapter';
import { SaavnAdapter } from './saavnAdapter';
import { AudiusAdapter } from './audiusAdapter';
import { MatchingEngine } from './matchingEngine';
import { RankingEngine } from './rankingEngine';
import {
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import {
  extractCrossoverOperands,
  generateSpacedQueryVariants,
  isExplicitCrossoverOrEditQuery,
  normalizeEffectiveDeezerRank,
} from '../ai/songDetectorGuardrails';
import {
  normalizeCommonMusicTypos,
  buildCoreCatalogLookupQuery,
  queryExplicitlyNamesArtist,
} from '../ai/junkMusicFilter';

export interface ComprehensiveSearchResults {
  intent: SearchIntent;
  artists: Artist[];
  albums: Album[];
  tracks: Track[];
  aiResult?: AiDetectionResult | null;
}

const GENERIC_LABEL_REGEX =
  /\b(t[\s-]?series|sony music|zee music|saregama|yrf|yash raj|tips official|speed records|eros now|vevo|universal music|warner music|atlantic records|columbia records|super cassettes|private limited|pvt\.?\s*ltd\.?|various artists|unknown artist|official artist|nova music|revere records|white hill|geet mp3|goldmines|des[iy] melodies|shemaroo|btunes|set india|malik al|music video)\b|\b\w+\s+(?:records|creations?|entertainment|films|productions?|music company)\b/i;

const MOVIE_TITLE_NOISE_REGEX =
  /^(?:bhediya|brahmastra|aashiqui\s*2|dil\s*se|stree\s*2|jawan|pathaan|animal|kabir\s*singh|shershaah|rockstar|yeh\s*jawaani\s*hai\s*deewani|tamasha|ae\s*dil\s*hai\s*mushkil|adhm|kapoor\s*&\s*sons|jab\s*we\s*met|blackmail|sadak\s*2)$/i;

const INTACT_DUO_SPLIT_PATTERNS: Array<{ re: RegExp; canonical: string }> = [
  { re: /\bvishal\s*(?:&|and|-)\s*shekhar\b/gi, canonical: 'Vishal-Shekhar' },
  { re: /\bsachin\s*(?:&|and|-)\s*jigar\b/gi, canonical: 'Sachin-Jigar' },
  { re: /\bsachet\s*(?:&|and|-)\s*parampara\b/gi, canonical: 'Sachet-Parampara' },
  { re: /\bnadeem\s*(?:&|and|-)\s*shravan\b/gi, canonical: 'Nadeem-Shravan' },
  { re: /\bjatin\s*(?:&|and|-)\s*lalit\b/gi, canonical: 'Jatin-Lalit' },
  { re: /\bajay\s*(?:&|and|-)\s*atul\b/gi, canonical: 'Ajay-Atul' },
  { re: /\bshankar\s*[-]?\s*ehsaan\s*[-]?\s*loy\b/gi, canonical: 'Shankar-Ehsaan-Loy' },
  { re: /\bkalyanji\s*(?:&|and|-)\s*anandji\b/gi, canonical: 'Kalyanji-Anandji' },
  { re: /\blaxmikant\s*(?:&|and|-)\s*pyarelal\b/gi, canonical: 'Laxmikant-Pyarelal' },
  { re: /\bsalim\s*(?:&|and|-)\s*sulaiman\b/gi, canonical: 'Salim-Sulaiman' },
  { re: /\bmeet\s+bros\b/gi, canonical: 'Meet Bros' },
  { re: /\bnikhil\s*(?:&|and|-)\s*vinay\b/gi, canonical: 'Nikhil-Vinay' },
];

const ARTIST_INTENT_CUE_REGEX =
  /^(?:all\s+|best\s+of\s+|top\s+|latest\s+|popular\s+|hit\s+|hits\s+(?:of|by)\s+|songs?\s+(?:of|by)\s+|tracks?\s+(?:of|by)\s+|music\s+(?:of|by)\s+)+/i;

export class SearchOrchestrator {
  private static comprehensiveCache = new Map<string, { data: ComprehensiveSearchResults; ts: number }>();
  private static aiDetectCache = new Map<string, { data: AiDetectionResult | null; ts: number }>();
  private static readonly CLIENT_CACHE_TTL_MS = 2 * 60 * 1000;

  /**
   * Extract clean artist search subject from natural-language artist phrases
   * e.g. "songs by Arijit Singh" -> "Arijit Singh"
   */
  public static extractArtistSubject(rawQuery: string): { cleanArtistQuery: string; hasArtistCue: boolean } {
    const trimmed = rawQuery.trim();
    if (!trimmed) return { cleanArtistQuery: '', hasArtistCue: false };

    const explicitByMatch = trimmed.match(/\b(?:songs?|tracks?|hits?|music|albums?|best|top|collection)\s+(?:by|of|from)\s+(.+)$/i);
    if (explicitByMatch && explicitByMatch[1]?.trim()) {
      return { cleanArtistQuery: explicitByMatch[1].trim(), hasArtistCue: true };
    }

    const stripped = trimmed
      .replace(ARTIST_INTENT_CUE_REGEX, '')
      .replace(/\b(songs?|tracks?|hits?|music|discography|albums?|singer|artist|playlist)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const hasArtistCue =
      stripped.length >= 2 && stripped.toLowerCase() !== trimmed.toLowerCase();

    return {
      cleanArtistQuery: stripped || trimmed,
      hasArtistCue,
    };
  }

  /**
   * Split compound track artist credits (e.g. "Arijit Singh, Pritam") into individual artist names
   */
  public static splitArtistCredits(artistField?: string): string[] {
    if (!artistField || typeof artistField !== 'string') return [];
    let working = artistField
      .replace(/\(feat\.?[^)]+\)/gi, ' ')
      .replace(/\[feat\.?[^\]]+\]/gi, ' ');

    const placeholders: Array<{ token: string; value: string }> = [];
    INTACT_DUO_SPLIT_PATTERNS.forEach((duo, idx) => {
      if (duo.re.test(working)) {
        const token = `__DUO_${idx}__`;
        working = working.replace(duo.re, token);
        placeholders.push({ token, value: duo.canonical });
      }
    });

    const parts = working
      .replace(/\b(feat\.?|ft\.?|featuring|with)\b/gi, ',')
      .split(/[,;&\/]+|\s+\bx\b\s+/i)
      .map((name) => {
        let restored = name.replace(/\s+/g, ' ').trim();
        for (const p of placeholders) {
          if (restored.includes(p.token)) {
            restored = restored.replace(new RegExp(p.token, 'g'), p.value);
          }
        }
        return restored.replace(/^[\s.,;:|/\\-]+|[\s.,;:|/\\-]+$/g, '').trim();
      })
      .filter((name) => name.length >= 2 && !GENERIC_LABEL_REGEX.test(name) && !MOVIE_TITLE_NOISE_REGEX.test(name));

    const seen = new Set<string>();
    return parts.filter((p) => {
      const k = p.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  /**
   * Smart Artist Detection & Scoring: merges catalog artists, AI-detected artists,
   * and performing singers extracted from top matching tracks.
   */
  public static detectAndMergeArtists(
    existingArtists: Artist[],
    tracks: Track[],
    rawQuery: string,
    aiArtistNames: string[] = []
  ): { artists: Artist[]; primaryArtist: Artist | null; isArtistQuery: boolean } {
    const parsedForCategory = this.parseIntent(rawQuery);
    const { cleanArtistQuery, hasArtistCue } = this.extractArtistSubject(rawQuery);
    const qNorm = MatchingEngine.normalize(cleanArtistQuery || rawQuery);
    const qTokens = qNorm.split(' ').filter((w) => w.length >= 2);

    type CandidateArtist = Artist & { _score: number };
    const artistMap = new Map<string, CandidateArtist>();

    const songTitleSet = new Set(
      (tracks || []).slice(0, 12).map((t) => MatchingEngine.extractCoreTitle(t.title)).filter(Boolean)
    );
    const albumNameSet = new Set(
      (tracks || []).slice(0, 12).map((t) => MatchingEngine.normalize(t.album || '')).filter(Boolean)
    );

    const upsertArtist = (incoming: Partial<Artist> & { name: string }, bonusScore = 0) => {
      const cleanName = incoming.name.trim();
      if (!cleanName || GENERIC_LABEL_REGEX.test(cleanName) || MOVIE_TITLE_NOISE_REGEX.test(cleanName)) return;
      const key = MatchingEngine.normalize(cleanName);
      if (!key) return;
      // Reject movie/album tags or song titles accidentally leaked into artist credits (e.g. "Bhediya", "Shape of You")
      if (songTitleSet.has(key) && key !== qNorm && (incoming.matchedTrackCount || 0) === 0) return;
      if (albumNameSet.has(key) && key !== qNorm && key.length >= 4 && !incoming.fanCount) return;

      const sanitizedIncomingArt = normalizeArtworkUrl(incoming.imageUrl);
      const existing = artistMap.get(key);
      if (existing) {
        if (!normalizeArtworkUrl(existing.imageUrl) && sanitizedIncomingArt) {
          existing.imageUrl = sanitizedIncomingArt;
        }
        if (!existing.totalAlbums && incoming.totalAlbums) {
          existing.totalAlbums = incoming.totalAlbums;
        }
        if (!existing.fanCount && incoming.fanCount) {
          existing.fanCount = incoming.fanCount;
        }
        if (!existing.genre || existing.genre === 'Music' || existing.genre === 'Popular Artist') {
          if (incoming.genre && incoming.genre !== 'Music') {
            existing.genre = incoming.genre;
          }
        }
        if (incoming.verified) existing.verified = true;
        existing.matchedTrackCount = (existing.matchedTrackCount || 0) + (incoming.matchedTrackCount || 0);
        existing._score += bonusScore;
      } else {
        artistMap.set(key, {
          id: incoming.id || `detected-artist-${encodeURIComponent(key)}`,
          name: cleanName,
          imageUrl: sanitizedIncomingArt,
          genre: incoming.genre || 'Artist',
          fanCount: incoming.fanCount,
          totalAlbums: incoming.totalAlbums,
          followersCount: incoming.followersCount,
          matchedTrackCount: incoming.matchedTrackCount || 0,
          verified: incoming.verified,
          _score: bonusScore,
        });
      }
    };

    const topTracks = (tracks || []).slice(0, 18);

    // Check whether the user's query matches a song title whose performers differ from the query text
    const queryMatchesTrackPerformer = topTracks.slice(0, 6).some((tr) =>
      this.splitArtistCredits(tr.artist).some((c) => {
        const cNorm = MatchingEngine.normalize(c);
        return Boolean(
          cNorm &&
            qNorm &&
            (cNorm === qNorm ||
              (qNorm.length >= 4 && cNorm.includes(qNorm)) ||
              (cNorm.length >= 4 && qNorm.includes(cNorm)) ||
              MatchingEngine.phraseTokenCoverage(qNorm, cNorm) >= 0.78)
        );
      })
    );
    const hasExactSongTitleMatch = topTracks.slice(0, 5).some((tr) => {
      const coreTitle = MatchingEngine.extractCoreTitle(tr.title);
      return Boolean(
        coreTitle &&
          qNorm &&
          (coreTitle === qNorm ||
            (qNorm.length >= 4 && coreTitle.startsWith(qNorm)) ||
            (coreTitle.length >= 4 && qNorm.startsWith(coreTitle)) ||
            MatchingEngine.phraseTokenCoverage(qNorm, coreTitle) >= 0.85)
      );
    });
    const isSongTitleSearch = Boolean(!hasArtistCue && hasExactSongTitleMatch && !queryMatchesTrackPerformer);

    // 1. Seed catalog artists (from Deezer / iTunes / backend response)
    for (const art of existingArtists || []) {
      if (!art?.name) continue;
      upsertArtist(art, art.verified ? 180 : 80);
    }

    // 2. Seed AI-detected primary & featured artists
    for (let i = 0; i < aiArtistNames.length; i++) {
      for (const credit of this.splitArtistCredits(aiArtistNames[i])) {
        upsertArtist(
          { name: credit, verified: true, genre: 'Artist' },
          i === 0 ? 1200 : 650
        );
      }
    }

    // 3. Extract performing artists from the top matched tracks (strictly NEVER leak song covers into artist portraits)
    for (let idx = 0; idx < topTracks.length; idx++) {
      const tr = topTracks[idx];
      const credits = this.splitArtistCredits(tr.artist);

      for (let cIdx = 0; cIdx < credits.length; cIdx++) {
        const credit = credits[cIdx];
        let trackWeight = Math.max(110, 750 - idx * 45);
        if (idx === 0) {
          trackWeight = cIdx === 0 ? 2200 : cIdx === 1 ? 1900 : 950;
        } else if (idx === 1) {
          trackWeight = cIdx <= 1 ? 1300 : 650;
        } else if (idx === 2) {
          trackWeight = cIdx <= 1 ? 950 : 450;
        }

        upsertArtist(
          {
            name: credit,
            imageUrl: '',
            genre: tr.genre && tr.genre !== 'Music' ? tr.genre : 'Artist',
            matchedTrackCount: 1,
            verified: tr.primarySource === 'saavn' || tr.primarySource === 'deezer' || tr.primarySource === 'itunes',
          },
          trackWeight
        );
      }
    }

    const hasTrackMatchedArtists = Array.from(artistMap.values()).some(
      (a) => (a.matchedTrackCount || 0) > 0
    );

    // 4. Compute smart relevance score for every detected artist
    const scored: CandidateArtist[] = [];
    for (const art of artistMap.values()) {
      const artNorm = MatchingEngine.normalize(art.name);
      if (!artNorm) continue;

      const hasMatchedTracks = (art.matchedTrackCount || 0) > 0;
      const artTokens = artNorm.split(' ').filter((w) => w.length >= 2);
      let matchedTokens = 0;
      for (const tok of qTokens) {
        if (artTokens.some((at) => MatchingEngine.wordFuzzySimilarity(at, tok) >= 0.78)) {
          matchedTokens++;
        }
      }

      // Prune zero-track string-match noise when searching for a song (e.g. "Kesariya Rajasthan", "Sapphire Slows", "Ben Howard")
      if (!hasMatchedTracks && hasTrackMatchedArtists) {
        if (isSongTitleSearch) {
          continue;
        }
        const strongNameHit =
          artNorm === qNorm ||
          (qNorm.length >= 4 && artNorm.startsWith(qNorm)) ||
          (artTokens.length > 0 && matchedTokens >= artTokens.length);
        if (!strongNameHit) {
          continue;
        }
      }

      let score = art._score;
      const fuzzyArtistCov = qNorm ? MatchingEngine.phraseTokenCoverage(qNorm, artNorm) : 0;

      if (qNorm && (!isSongTitleSearch || hasArtistCue)) {
        if (artNorm === qNorm) {
          score += 5000;
        } else if (artNorm.startsWith(qNorm) || (qNorm.length >= 4 && qNorm.startsWith(artNorm))) {
          score += 2600;
        } else if (fuzzyArtistCov >= 0.85) {
          score += 2100;
        } else if (qNorm.length >= 4 && artNorm.includes(qNorm)) {
          score += 1700;
        } else if (artNorm.length >= 4 && qNorm.includes(artNorm)) {
          score += 1400;
        }

        score += matchedTokens * 450;
        if (artTokens.length > 0 && matchedTokens >= artTokens.length) {
          score += 900;
        }
      }

      if (art.matchedTrackCount && art.matchedTrackCount > 0) {
        score += Math.min(2000, art.matchedTrackCount * 320);
      }
      if (art.fanCount && art.fanCount > 0) {
        score += Math.min(600, Math.floor(Math.log10(art.fanCount) * 90));
      }
      if (art.totalAlbums && art.totalAlbums > 0) {
        score += Math.min(250, art.totalAlbums * 12);
      }
      if (normalizeArtworkUrl(art.imageUrl)) {
        score += 200;
      }

      art._score = score;
      scored.push(art);
    }

    scored.sort((a, b) => b._score - a._score);

    const primaryCandidate = scored[0] || null;
    let isArtistQuery = false;
    if (!parsedForCategory.isCategorySearch && primaryCandidate && qNorm && !isSongTitleSearch) {
      const pNorm = MatchingEngine.normalize(primaryCandidate.name);
      const exactOrStrongPrefix =
        pNorm === qNorm ||
        pNorm.startsWith(qNorm) ||
        (qNorm.length >= 4 && qNorm.includes(pNorm)) ||
        MatchingEngine.phraseTokenCoverage(qNorm, pNorm) >= 0.84;

      if (
        exactOrStrongPrefix ||
        primaryCandidate._score >= 2800 ||
        (hasArtistCue && primaryCandidate._score >= 1600)
      ) {
        isArtistQuery = true;
      }
    }

    const cleanArtists: Artist[] = scored.slice(0, 12).map(({ _score, ...artist }) => artist);

    return {
      artists: cleanArtists,
      primaryArtist: cleanArtists[0] || null,
      isArtistQuery,
    };
  }

  /**
   * Natural Language Query Intent Parser (Preserves exact song, artist & category phrases!)
   */
  public static parseIntent(rawQuery: string): SearchIntent {
    const q = rawQuery.toLowerCase().trim();
    const { cleanArtistQuery, hasArtistCue } = this.extractArtistSubject(rawQuery);
    const intent: SearchIntent = {
      rawQuery,
      cleanQuery: rawQuery,
      targetType: hasArtistCue ? 'artist' : 'song',
      artistName: hasArtistCue ? cleanArtistQuery : undefined,
    };

    const categoryPhrase = (core: string, allowBareSingle = false) =>
      new RegExp(
        allowBareSingle
          ? `^(?:(?:best|top|latest|new|all|popular|trending|superhit|hit|famous|favorite|favourite|old|classic|evergreen|nonstop|non-stop|hindi|indian|english|des[iy]|morning|night|late\\s+night|mood)\\s+)*(?:${core})(?:\\s+(?:${core}))*(?:\\s+(?:songs?|tracks?|music|hits?|playlist|mix|vibes?|anthems?|collection|jukebox|special|beats|tunes|melodies|geet|gaane|gana))+(?:\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*)?$|^(?:(?:best|top|latest|new|all|popular|trending|superhit|hit|famous|old|classic|evergreen|nonstop|non-stop|hindi|indian|english|des[iy]|morning|night|late\\s+night|mood)\\s+)+(?:${core})(?:\\s+(?:${core}))*$|^(?:${core})(?:\\s+(?:${core}))*$`
          : `^(?:(?:best|top|latest|new|all|popular|trending|superhit|hit|famous|favorite|favourite|old|classic|evergreen|nonstop|non-stop|hindi|indian|english|des[iy]|morning|night|late\\s+night|mood)\\s+)*(?:${core})(?:\\s+(?:${core}))*(?:\\s+(?:songs?|tracks?|music|hits?|playlist|mix|vibes?|anthems?|collection|jukebox|special|beats|tunes|melodies|geet|gaane|gana))+(?:\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*)?$|^(?:(?:best|top|latest|new|all|popular|trending|superhit|hit|famous|old|classic|evergreen|nonstop|non-stop|hindi|indian|english|des[iy]|morning|night|late\\s+night|mood)\\s+)+(?:${core})(?:\\s+(?:${core}))*$|^songs?\\s+(?:for|of)\\s+(?:${core})(?:\\s+(?:${core}))*$`,
        'i'
      );

    // Category / mood detection: specific devotional titles like "Hanuman Chalisa" stay in exact song search mode
    const SPECIFIC_DEVOTIONAL_SONG_REGEX =
      /\b(?:hanuman\s+chalisa|shree?\s+hanuman\s+chalisa|shiv\s+tandav|gayatri\s+mantra|achyutam\s+keshavam|mera\s+bhola|mere\s+ghar\s+ram|ram\s+siya\s+ram|om\s+jai\s+jagdish|sukhkarta\s+dukhaharta|mahishasura\s+mardini|hanuman\s+ashtak|sankat\s+mochan|bajrang\s+baan)\b|(?:हनुमान\s+चालीसा|श्री\s+हनुमान\s+चालीसा|शिव\s+तांडव|गायत्री\s+मंत्र|अच्युतम\s+केशवम|राम\s+सिया\s+राम|ओम\s+जय\s+जगदीश)/i;

    if (SPECIFIC_DEVOTIONAL_SONG_REGEX.test(q)) {
      intent.isDevotional = true;
      intent.isCategorySearch = false;
      intent.genre = 'Devotional';
    } else if (
      categoryPhrase('(?:bhajan|bhajans|bhakti|kirtan|devotional|gurbani|shabad|morning\\s+prayer|arti|aarti)', true).test(q) ||
      /^(?:bhajan|bhajans|bhakti|devotional|kirtan|aarti|chalisa|mantra|stotra)\s+(?:songs?|hits?|tracks?|music|geet|playlist|collection)$|(?:morning\s+prayer|peaceful\s+morning|भजन|आरती|भक्ति|कीर्तन)/i.test(q)
    ) {
      intent.isDevotional = true;
      intent.isCategorySearch = true;
      intent.genre = 'Devotional';
      intent.targetType = 'bhajan';
    } else if (
      categoryPhrase('(?:phonks?|drift\\s+phonk|brazilian\\s+phonk|aggressive\\s+phonk|gym\\s+phonk|cowbell\\s+phonk|montagems?)', true).test(q) ||
      /\b(?:phonks?|drift\s+phonk|brazilian\s+phonk|aggressive\s+phonk|gym\s+phonk|cowbell\s+phonk)\b/i.test(q)
    ) {
      intent.isCategorySearch = true;
      intent.genre = 'Phonk';
    } else if (
      categoryPhrase('(?:party|club|dance|dj|bhangra|disco|nachne|weekend|wedding|sangeet|barati|mehfil|after\\s*party)').test(q) ||
      /^(?:party|party\s+(?:songs?|hits?|tracks?|music|playlist|mix|vibes?|anthems?)|club\s+(?:songs?|hits?|tracks?)|dance\s+(?:songs?|hits?|tracks?)|superhit\s+party|party\s+dance|bhangra\s+(?:songs?|hits?)|dj\s+(?:songs?|hits?|tracks?|mix)|wedding\s+(?:songs?|hits?)|sangeet\s+(?:songs?|hits?))$/i.test(q)
    ) {
      intent.isParty = true;
      intent.isCategorySearch = true;
      intent.genre = 'Party';
      intent.targetType = 'party';
    } else if (
      categoryPhrase('(?:sad|heartbreak|broken|breakup|emotional|alone|crying|dard|bewafa|judai)').test(q) ||
      /^(?:sad\s+(?:songs?|hits?|tracks?|vibes?|playlist)|heartbreak\s+(?:songs?|hits?)|sad\s+emotional|emotional\s+(?:songs?|hits?))$/i.test(q)
    ) {
      intent.isSad = true;
      intent.isCategorySearch = true;
      intent.genre = 'Sad';
      intent.mood = 'sad';
    } else if (
      categoryPhrase('(?:romantic|love|ishq|pyar|mohabbat|romance|valentine|couple)').test(q) ||
      /^(?:romantic\s+(?:songs?|hits?|tracks?|hindi|vibes?)|love\s+(?:songs?|hits?|tracks?))$/i.test(q)
    ) {
      intent.isRomantic = true;
      intent.isCategorySearch = true;
      intent.genre = 'Romantic';
      intent.mood = 'romantic';
    } else if (categoryPhrase('(?:gym|workout|motivational|motivation|fitness|exercise|running|pump|power|training)').test(q) || /^(?:gym|workout|motivational)(?:\s+(?:songs?|hits?|tracks?|music|beats|playlist))?$/i.test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Motivational';
      intent.mood = 'motivational';
    } else if (categoryPhrase('(?:chill|lofi|lo-fi|relax|relaxing|study|focus|sleep|calm|peaceful|ambient|acoustic)').test(q) || /^(?:lofi|lo-fi|chill\s+(?:songs?|vibes?|beats|hits)|lofi\s+(?:songs?|beats))$/i.test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Chill';
      intent.mood = 'chill';
    } else if (categoryPhrase('(?:road\\s+trip|long\\s+drive|drive|travel|travelling|journey|car|highway)').test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Travel';
    } else if (
      /\b(?:90s|80s|70s|retro|old)\b/i.test(q) &&
      /\b(?:english|pop|rock|hollywood|western|american)\b/i.test(q) &&
      !/\b(?:hindi|bollywood|punjabi|desi)\b/i.test(q)
    ) {
      intent.isCategorySearch = true;
      intent.genre = '90s English';
    } else if (categoryPhrase('(?:70s|80s|90s|2000s|retro|old\\s+hindi|evergreen|classic\\s+hindi|golden\\s+era|purane?)', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = '90s Bollywood';
    } else if (categoryPhrase('(?:sufi|qawwali|ghazal)', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Sufi';
    } else if (categoryPhrase('haryanvi|ragni', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Haryanvi';
    } else if (categoryPhrase('punjabi|bhangra', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Punjabi';
    } else if (categoryPhrase('bollywood|hindi', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Bollywood';
    } else if (categoryPhrase('(?:south\\s+indian|tamil|telugu|malayalam|kannada|tollywood|kollywood)', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'South Indian';
    } else if (categoryPhrase('(?:hip\\s*hop|rap)', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Hip-Hop';
    } else if (categoryPhrase('(?:rock|indie|alternative)').test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Rock';
    } else if (categoryPhrase('(?:edm|electronic|house|trance|techno)').test(q) || /^edm$/i.test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Electronic';
    } else if (categoryPhrase('(?:anime|j-?pop)').test(q) || /^j-?pop$/i.test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'Anime';
    } else if (categoryPhrase('(?:k-?pop|korean)', true).test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'K-Pop';
    } else if (categoryPhrase('(?:english\\s+pop|english|western\\s+pop|pop|hollywood|international)').test(q)) {
      intent.isCategorySearch = true;
      intent.genre = 'English Pop';
    }

    if (intent.isCategorySearch) {
      intent.artistName = undefined;
    }

    // Video intent flag
    if (/(official video|music video)\b/i.test(q)) {
      intent.wantsOfficialVideo = true;
      intent.targetType = 'video';
    }

    return intent;
  }

  /**
   * Execute multi-provider search with deduplication, ranking, and resilience
   */
  public static async searchComprehensive(
    rawQuery: string,
    signal?: AbortSignal,
    options?: { skipAiDetect?: boolean }
  ): Promise<ComprehensiveSearchResults> {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      return {
        intent: { rawQuery: '', cleanQuery: '', targetType: 'song' },
        artists: [],
        albums: [],
        tracks: [],
      };
    }

    const cacheKey = `${trimmed.toLowerCase()}::${options?.skipAiDetect ? 'skip' : 'full'}`;
    const cached = this.comprehensiveCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < this.CLIENT_CACHE_TTL_MS) {
      return cached.data;
    }

    const intent = this.parseIntent(trimmed);
    const query = intent.cleanQuery || trimmed;
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    const coreLookupQuery = buildCoreCatalogLookupQuery(trimmed);
    const normalizedForLookup = normalizeCommonMusicTypos(trimmed);
    const effectiveWordCount = (coreLookupQuery || normalizedForLookup)
      .split(/\s+/)
      .filter(Boolean).length;
    const { hasArtistCue } = this.extractArtistSubject(trimmed);
    const hasHardNonTitleSyntax =
      /https?:\/\/[^\s]+/i.test(trimmed) ||
      /[\u0900-\u097F]/.test(trimmed) ||
      Boolean(extractCrossoverOperands(trimmed)) ||
      /^(lyrics?:|what song|which song|who sings|who sang|find song|song where|song that|konsa gaana|gaana konsa|kaun\s*sa gaana|woh wala|wo wala)/i.test(trimmed) ||
      /\b(lyrics?:?|chorus|verse|goes like|movie\s+songs?|film\s+songs?|soundtrack|ost|full\s+album|season\s+\d|episode\s+\d|scene|saree|whistl|humming|entry\s+song)\b/i.test(trimmed);
    const looksLikeExplicitClue =
      hasHardNonTitleSyntax ||
      /\b(kdrama|anime|bgm|ringtone|90s|80s|70s)\b/i.test(trimmed);
    const looksLikeLyricOrPrompt =
      !options?.skipAiDetect &&
      !intent.isCategorySearch &&
      !hasArtistCue &&
      (looksLikeExplicitClue || effectiveWordCount >= 5 || generateSpacedQueryVariants(trimmed).length > 0);

    // 1. Query unified catalog search + merged AI song detection seamlessly
    try {
      const skipParam = options?.skipAiDetect || looksLikeLyricOrPrompt ? '&skipAiDetect=true' : '';
      const comprehensivePromise = fetch(`/api/search/comprehensive?q=${encodeURIComponent(query)}${skipParam}`, { signal });
      const aiPromise = looksLikeLyricOrPrompt
        ? this.detectWithAi(trimmed, signal)
        : Promise.resolve(null);

      const [resSettled, aiSettled] = await Promise.allSettled([comprehensivePromise, aiPromise]);

      let artists: Artist[] = [];
      let albums: Album[] = [];
      let rawTracks: Track[] = [];
      let aiResult: AiDetectionResult | null =
        aiSettled.status === 'fulfilled' ? aiSettled.value : null;

      if (resSettled.status === 'fulfilled' && resSettled.value.ok) {
        const data = await resSettled.value.json();
        artists = data.artists || [];
        albums = (data.albums || []).filter(
          (alb: Album) =>
            alb?.title &&
            !isPlaylistOrCompilationAlbum(alb.title, alb.artist, undefined, trimmed) &&
            !isCompilationArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl)
        );
        rawTracks = data.tracks || [];

        if (data.correctedQuery) {
          intent.correctedQuery = data.correctedQuery;
        }
        if (data.suggestions) {
          intent.suggestions = data.suggestions;
        }
        if (typeof data.isCategorySearch === 'boolean') {
          intent.isCategorySearch = Boolean(intent.isCategorySearch || data.isCategorySearch);
        }
        if (typeof data.isArtistQuery === 'boolean') {
          intent.isArtistQuery = intent.isCategorySearch ? false : data.isArtistQuery;
        }
        if (data.primaryArtist && !intent.isCategorySearch) {
          intent.detectedPrimaryArtist = data.primaryArtist;
        }
      }

      // Automatic fallback AI detection when catalog search returns no results or only obscure low-play single-source matches
      const qCoreNorm = MatchingEngine.extractCoreTitle(coreLookupQuery || normalizedForLookup);
      const isDirectExactTrack = (tr: Track) => {
        const tCore = MatchingEngine.extractCoreTitle(tr.title);
        if (!qCoreNorm || !tCore) return false;
        if (
          tCore === qCoreNorm ||
          (MatchingEngine.phraseTokenCoverage(qCoreNorm, tCore) >= 0.85 &&
            MatchingEngine.phraseTokenCoverage(tCore, qCoreNorm) >= 0.72)
        ) {
          return true;
        }
        const comb = `${tCore} ${MatchingEngine.normalize(normalizeCommonMusicTypos(tr.artist))}`;
        return (
          Math.max(wordCount, effectiveWordCount) >= 2 &&
          MatchingEngine.phraseTokenCoverage(tCore, qCoreNorm) >= 0.8 &&
          MatchingEngine.phraseTokenCoverage(qCoreNorm, comb) >= 0.8
        );
      };
      const hasStrongCatalogHit = rawTracks.slice(0, 8).some((tr) => {
        if (MatchingEngine.isJunkTrack(tr.title, tr.artist, trimmed, tr.album)) return false;
        const effRank = normalizeEffectiveDeezerRank(tr.rank);
        const sourcesCount = new Set((tr.availableSources || []).map((s) => s.provider)).size;
        const tCore = MatchingEngine.extractCoreTitle(tr.title);
        const isExactSingleStudio =
          Boolean(qCoreNorm && tCore && tCore === qCoreNorm) &&
          (tr.primarySource === 'saavn' || tr.primarySource === 'deezer' || tr.primarySource === 'itunes') &&
          !(tr.playCount && tr.playCount > 0 && tr.playCount < 1_000);
        const hasPop =
          (tr.playCount || 0) >= 5_000 ||
          effRank >= 80_000 ||
          sourcesCount >= 2 ||
          isExactSingleStudio;
        return hasPop && isDirectExactTrack(tr);
      });
      if (
        !options?.skipAiDetect &&
        !intent.isCategorySearch &&
        !aiResult &&
        (rawTracks.length === 0 || !hasStrongCatalogHit) &&
        trimmed.length >= 4 &&
        !signal?.aborted
      ) {
        aiResult = await this.detectWithAi(trimmed, signal);
      }

      const aiConflictsWithDirectCatalog = Boolean(
        hasStrongCatalogHit &&
          !hasHardNonTitleSyntax &&
          effectiveWordCount <= 6 &&
          aiResult?.verifiedTrack &&
          !isDirectExactTrack(aiResult.verifiedTrack) &&
          !queryExplicitlyNamesArtist(trimmed, aiResult.verifiedTrack.artist)
      );
      const aiHasValidMatch = Boolean(
        aiResult?.success &&
          aiResult?.verifiedTrack &&
          (aiResult?.aiDetection?.confidencePercent || 0) >= 75 &&
          !aiConflictsWithDirectCatalog
      );
      const aiArtistNames: string[] = [];
      if (aiHasValidMatch && aiResult) {
        const aiTracks: Track[] = [];
        if (aiResult.verifiedTrack) aiTracks.push(aiResult.verifiedTrack);
        if (Array.isArray(aiResult.relatedTracks)) aiTracks.push(...aiResult.relatedTracks);

        if (aiResult.aiDetection?.canonicalArtist) {
          aiArtistNames.push(aiResult.aiDetection.canonicalArtist);
        }
        if (Array.isArray(aiResult.aiDetection?.featuredArtists)) {
          aiArtistNames.push(...aiResult.aiDetection.featuredArtists);
        }

        if (!intent.correctedQuery && aiResult.aiDetection?.canonicalTitle && aiResult.aiDetection?.detectedFromMode !== 'catalog' && aiResult.aiDetection?.detectedFromMode !== 'movie') {
          const titleAlreadyInQuery = MatchingEngine.phraseTokenCoverage(trimmed, aiResult.aiDetection.canonicalTitle) >= 0.72;
          if (!titleAlreadyInQuery || aiResult.aiDetection?.detectedFromMode === 'typo') {
            const detectedLabel = aiResult.aiDetection.canonicalArtist
              ? `${aiResult.aiDetection.canonicalTitle} ${aiResult.aiDetection.canonicalArtist}`
              : aiResult.aiDetection.canonicalTitle;
            if (detectedLabel.toLowerCase() !== trimmed.toLowerCase()) {
              intent.correctedQuery = detectedLabel;
            }
          }
        }

        // Merge verified AI detection tracks alongside catalog matches without wiping out strong direct catalog hits
        const mode = aiResult.aiDetection?.detectedFromMode;
        const detTitle = aiResult.aiDetection?.canonicalTitle || '';
        const coreDetTitle = detTitle ? MatchingEngine.extractCoreTitle(detTitle) : '';
        const shouldFilterUnrelatedRaw =
          Boolean(detTitle) &&
          mode !== 'movie' &&
          aiTracks.length > 0 &&
          (mode === 'url' || ((mode === 'lyrics' || mode === 'clue') && (!hasStrongCatalogHit || hasHardNonTitleSyntax)));
        const filteredRaw = shouldFilterUnrelatedRaw
          ? rawTracks.filter((tr) => {
              const coreTrTitle = MatchingEngine.extractCoreTitle(tr.title);
              return (
                (coreDetTitle &&
                  coreTrTitle &&
                  (coreTrTitle === coreDetTitle ||
                    MatchingEngine.phraseTokenCoverage(coreDetTitle, coreTrTitle) >= 0.55)) ||
                MatchingEngine.phraseTokenCoverage(detTitle, tr.title) >= 0.55
              );
            })
          : rawTracks;
        rawTracks = [...aiTracks, ...filteredRaw];
      }

      const isCrossoverQuery = Boolean(extractCrossoverOperands(trimmed));
      const effectiveQuery =
        !isCrossoverQuery &&
        aiHasValidMatch &&
        (!hasStrongCatalogHit || hasHardNonTitleSyntax) &&
        aiResult?.aiDetection?.detectedFromMode !== 'movie' &&
        aiResult?.aiDetection?.searchKeywords
          ? aiResult.aiDetection.searchKeywords
          : trimmed;
      const mergedTracks = MatchingEngine.deduplicateAndMerge(rawTracks, effectiveQuery);
      const rankedTracks = RankingEngine.rank(mergedTracks, intent, effectiveQuery);
      let finalTracks =
        rankedTracks.length > 0
          ? rankedTracks
          : rawTracks.filter((t) => !MatchingEngine.isJunkTrack(t.title, t.artist, trimmed, t.album));

      if (aiHasValidMatch && aiResult?.verifiedTrack && !intent.isCategorySearch && aiResult.aiDetection?.detectedFromMode !== 'movie') {
        const vTrack = aiResult.verifiedTrack;
        const detMode = aiResult.aiDetection?.detectedFromMode;
        const mustPinDetectedTop =
          detMode === 'url' ||
          (detMode === 'typo' && !hasStrongCatalogHit) ||
          isExplicitCrossoverOrEditQuery(trimmed) ||
          ((detMode === 'lyrics' || detMode === 'clue') && (!hasStrongCatalogHit || hasHardNonTitleSyntax));
        const vIdx = finalTracks.findIndex(
          (t) => t.id === vTrack.id || MatchingEngine.isSameRecording(t, vTrack, effectiveQuery)
        );
        const topMatchesQueryDirectly =
          finalTracks.length > 0 &&
          (isDirectExactTrack(finalTracks[0]) ||
            MatchingEngine.phraseTokenCoverage(trimmed, `${finalTracks[0].title} ${finalTracks[0].artist}`) >= 0.72);
        const topHasEqualOrBetterAuthority =
          !mustPinDetectedTop &&
          vIdx !== 0 &&
          topMatchesQueryDirectly &&
          (hasStrongCatalogHit ||
            (finalTracks[0].playCount || 0) >= 100_000 ||
            normalizeEffectiveDeezerRank(finalTracks[0].rank) >= 120_000);
        if (!topHasEqualOrBetterAuthority) {
          if (vIdx > 0) {
            const [pinned] = finalTracks.splice(vIdx, 1);
            finalTracks = [pinned, ...finalTracks];
          } else if (vIdx === -1 && (!hasStrongCatalogHit || mustPinDetectedTop)) {
            finalTracks = [vTrack, ...finalTracks];
          }
        }
      }

      const artistDetection = this.detectAndMergeArtists(artists, finalTracks, trimmed, aiArtistNames);
      intent.isArtistQuery = intent.isCategorySearch
        ? false
        : Boolean(intent.isArtistQuery || artistDetection.isArtistQuery);
      if (artistDetection.primaryArtist && !intent.isCategorySearch) {
        intent.detectedPrimaryArtist = artistDetection.primaryArtist;
      }

      const responsePayload: ComprehensiveSearchResults = {
        intent,
        artists: artistDetection.artists,
        albums,
        tracks: finalTracks,
        aiResult,
      };
      if (finalTracks.length > 0 || artistDetection.artists.length > 0) {
        if (this.comprehensiveCache.size > 120) {
          const oldest = this.comprehensiveCache.keys().next().value;
          if (oldest) this.comprehensiveCache.delete(oldest);
        }
        this.comprehensiveCache.set(cacheKey, { data: responsePayload, ts: Date.now() });
      }
      return responsePayload;
    } catch (e) {
      console.warn('Backend search failed, activating client fallback:', e);
    }

    // 2. Client-side multi-provider fallback if backend search fails
    try {
      const [saavnRes, itunesRes, audiusRes] = await Promise.allSettled([
        SaavnAdapter.search(query, 25),
        ITunesAdapter.search(query, 25),
        AudiusAdapter.search(query, 15),
      ]);

      const clientTracks: Track[] = [];
      if (saavnRes.status === 'fulfilled') clientTracks.push(...saavnRes.value);
      if (itunesRes.status === 'fulfilled') clientTracks.push(...itunesRes.value);
      if (audiusRes.status === 'fulfilled') clientTracks.push(...audiusRes.value);

      const merged = MatchingEngine.deduplicateAndMerge(clientTracks);
      const ranked = RankingEngine.rank(merged, intent, trimmed);
      const artistDetection = this.detectAndMergeArtists([], ranked, trimmed);
      intent.isArtistQuery = artistDetection.isArtistQuery;
      if (artistDetection.primaryArtist) {
        intent.detectedPrimaryArtist = artistDetection.primaryArtist;
      }

      return {
        intent,
        artists: artistDetection.artists,
        albums: [],
        tracks: ranked,
      };
    } catch {
      return {
        intent,
        artists: [],
        albums: [],
        tracks: [],
      };
    }
  }

  /**
   * Simple track search for backward compatibility
   */
  public static async search(rawQuery: string): Promise<{ intent: SearchIntent; tracks: Track[] }> {
    const results = await this.searchComprehensive(rawQuery);
    return {
      intent: results.intent,
      tracks: results.tracks,
    };
  }

  /**
   * AI-powered deep music search and detection system
   */
  public static async detectWithAi(rawQuery: string, signal?: AbortSignal): Promise<AiDetectionResult | null> {
    const trimmed = rawQuery.trim();
    if (!trimmed) return null;

    const cacheKey = trimmed.toLowerCase();
    const cached = this.aiDetectCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < this.CLIENT_CACHE_TTL_MS) {
      return cached.data;
    }

    try {
      const res = await fetch('/api/ai/music-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
        signal,
      });
      if (res.ok) {
        const data = (await res.json()) as AiDetectionResult;
        if (this.aiDetectCache.size > 120) {
          const oldest = this.aiDetectCache.keys().next().value;
          if (oldest) this.aiDetectCache.delete(oldest);
        }
        this.aiDetectCache.set(cacheKey, { data, ts: Date.now() });
        return data;
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        console.warn('AI detect request failed:', e);
      }
    }
    return null;
  }
}

export interface AiDetectionResult {
  success: boolean;
  query: string;
  aiDetection: {
    canonicalTitle: string;
    canonicalArtist: string;
    featuredArtists?: string[];
    albumOrMovie?: string;
    releaseYear?: string;
    language?: string;
    genre?: string;
    heardLyrics?: string;
    matchedLyricSnippet?: string;
    detectedFromMode?: 'lyrics' | 'url' | 'clue' | 'movie' | 'catalog' | 'voice' | 'typo';
    matchReason?: string;
    sourceName?: string;
    confidencePercent: number;
    explanation: string;
    searchKeywords: string;
    alternativeQueries?: string[];
    similarRecommended?: Array<{ title: string; artist: string; reason?: string }>;
  } | null;
  verifiedTrack: Track | null;
  relatedTracks: Track[];
  alternativeMatches?: Track[];
  provider: string;
  error?: string;
}
