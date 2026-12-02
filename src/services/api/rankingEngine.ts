import { Track, SearchIntent } from '../../types/music';
import { MatchingEngine } from './matchingEngine';

export class RankingEngine {
  /**
   * Rank a list of tracks based on query relevance, authenticity, and playback availability
   */
  public static rank(tracks: Track[], intent: SearchIntent, rawQuery: string): Track[] {
    const rawNormalized = MatchingEngine.normalize(rawQuery);
    const cleanNormalized = MatchingEngine.normalize(intent.cleanQuery || rawQuery);
    const queryTokens = cleanNormalized.split(' ').filter((t) => t.length > 1);

    const userWantsRemix = /\b(remix|club mix|dj|mashup|dhol mix)\b/i.test(rawNormalized);
    const userWantsSlowed = /\b(slowed|reverb|lofi|lo-fi|chill)\b/i.test(rawNormalized);
    const userWantsCover = /\b(cover|acoustic|tribute)\b/i.test(rawNormalized);
    const userWantsInstrumental = /\b(instrumental|karaoke|piano)\b/i.test(rawNormalized);

    const scoredTracks = tracks.map((track, index) => ({
      track,
      score: this.calculateScore(track, intent, rawNormalized, cleanNormalized, queryTokens, index, {
        userWantsRemix,
        userWantsSlowed,
        userWantsCover,
        userWantsInstrumental,
      }),
    }));

    // Filter out junk/zero relevance tracks (unless query was empty or very short)
    const validScored = scoredTracks.filter((item) => item.score > 0);
    const candidateList = validScored.length > 0 ? validScored : scoredTracks;

    return candidateList.sort((a, b) => b.score - a.score).map((item) => item.track);
  }

  private static calculateScore(
    track: Track,
    intent: SearchIntent,
    rawNormalized: string,
    cleanNormalized: string,
    queryTokens: string[],
    index: number,
    prefs: {
      userWantsRemix: boolean;
      userWantsSlowed: boolean;
      userWantsCover: boolean;
      userWantsInstrumental: boolean;
    }
  ): number {
    let score = 0;

    const coreTitle = MatchingEngine.extractCoreTitle(track.title);
    const primaryArtist = MatchingEngine.extractPrimaryArtist(track.artist);
    const fullTitle = MatchingEngine.normalize(track.title);
    const fullArtist = MatchingEngine.normalize(track.artist);
    const album = MatchingEngine.normalize(track.album || '');
    const version = MatchingEngine.classifyVersion(track.title, track.artist);

    // Severe penalty for detected junk, karaoke, instrumental, nightcore, 9d, or amateur versions
    if (MatchingEngine.isJunkTrack(track.title, track.artist, rawNormalized)) {
      return -1000;
    }

    if (intent.isCategorySearch) {
      // Category/Mood Search Mode: Do NOT rank by literal word match (e.g. "party" in title).
      // Reward backend curated hit order, genre fit, iconic studio masters & popularity.
      score += Math.max(0, 600 - index * 14);

      if (
        intent.genre &&
        track.genre &&
        track.genre.toLowerCase().includes(intent.genre.toLowerCase())
      ) {
        score += 550;
      }

      if (
        /\b(birthday|nursery|kids\s+song|cocomelon|lullaby|baby\s+shark|rhyme)\b/i.test(fullTitle) &&
        !/\b(birthday|kids|nursery|lullaby)\b/i.test(rawNormalized)
      ) {
        score -= 800;
      }
    } else {
      // 0. Dual Intent: Does the query contain BOTH the song's title AND the song's artist?
      // e.g. Query: "starboy the weeknd", Title: "Starboy", Artist: "The Weeknd"
      const artistTokens = primaryArtist.split(' ').filter((w) => w.length > 2);
      const titleTokens = coreTitle.split(' ').filter((w) => w.length > 2);
      const hasArtistInQuery = artistTokens.length > 0 && artistTokens.some((tok) => cleanNormalized.includes(tok));
      const hasTitleInQuery = titleTokens.length > 0 && titleTokens.some((tok) => cleanNormalized.includes(tok));

      if (hasTitleInQuery && hasArtistInQuery) {
        score += 1500; // Undisputed authentic master match!
      }

      // 1. Exact title match
      if (coreTitle === cleanNormalized || coreTitle === rawNormalized) {
        score += 1000;
      } else if (coreTitle.startsWith(cleanNormalized) || cleanNormalized.startsWith(coreTitle)) {
        score += 500;
      } else if (cleanNormalized.length >= 6 && coreTitle.includes(cleanNormalized)) {
        score += 300;
      }

      // 2. Exact artist match
      if (primaryArtist === cleanNormalized || primaryArtist === rawNormalized) {
        score += 800;
      } else if (fullArtist.includes(cleanNormalized) || cleanNormalized.includes(fullArtist)) {
        score += 400;
      }

      // 3. Token coverage across title and artist
      let matchedTokens = 0;
      for (const token of queryTokens) {
        if (coreTitle.includes(token) || fullTitle.includes(token)) {
          matchedTokens += 1;
          score += 40;
        } else if (primaryArtist.includes(token) || fullArtist.includes(token)) {
          matchedTokens += 1;
          score += 35;
        } else if (album.includes(token)) {
          score += 15;
        }
      }

      // High token match ratio bonus
      if (queryTokens.length > 0) {
        const matchRatio = matchedTokens / queryTokens.length;
        if (matchRatio >= 1.0) {
          score += 400;
        } else if (matchRatio >= 0.6) {
          score += 200;
        } else if (matchRatio < 0.35 && queryTokens.length >= 3) {
          // Penalty for irrelevant songs that only match 1 trivial word
          score -= 400;
        }
      }
    }

    // 4. Version preference & authenticity
    if (version === 'original') {
      score += intent.isCategorySearch ? 300 : 200; // strong preference for authentic originals
    } else if (version === 'remix') {
      if (prefs.userWantsRemix) {
        score += 200;
      } else {
        score -= 400; // Demote unwanted DJ remixes
      }
    } else if (version === 'slowed') {
      if (prefs.userWantsSlowed) {
        score += 200;
      } else {
        score -= 400; // Demote unwanted slowed/reverb edits
      }
    } else if (version === 'cover') {
      if (prefs.userWantsCover) {
        score += 200;
      } else {
        score -= 500; // Demote unofficial/amateur covers
      }
    } else if (version === 'instrumental') {
      if (prefs.userWantsInstrumental) {
        score += 200;
      } else {
        score -= 500; // Demote instrumentals unless requested
      }
    }

    // 5. Playback & Official Video availability
    if (track.playbackType === 'full') {
      score += 60;
    }
    if (track.availableSources.some((s) => s.isFullTrack && s.streamUrl && s.streamUrl.startsWith('http'))) {
      score += 80;
    }
    if (track.youtubeVideoId) {
      score += 50;
    }
    if (track.views && (track.views.includes('M') || track.views.includes('B') || track.views.includes('crore'))) {
      score += 60; // Popular verified video bonus
    }

    // 6. Intent-specific category boosts
    if (intent.isDevotional) {
      const isBhajanArtist = /hariharan|anuradha paudwal|anup jalota|lakhbir|gulshan kumar|ravindra jain|jaya kishori|hansraj raghuwanshi|maithili thakur|narendra chanchal/i.test(fullArtist);
      const isBhajanText = /bhajan|chalisa|aarti|mantra|stotram|ashtak|krishna|shiva|hanuman|ram|devi|ganesh|shambhu|bhakti/i.test(fullTitle + ' ' + (track.genre || ''));
      if (isBhajanArtist) score += 160;
      if (isBhajanText) score += 120;
    }

    if (intent.isParty) {
      const isPartyTrack = /party|dance|club|dhamaka|groove|bhangra|dhol|chashma|ghungroo|chull|thumakda|badtameez|nashe|saturday|morni|saki|aankh marey|goodiyaan/i.test(fullTitle + ' ' + (track.genre || ''));
      if (isPartyTrack) score += 120;
    }

    if (intent.isRomantic) {
      const isRomanticTrack = /love|romantic|ishq|pyar|dil|mohabbat|humdum|humsafar|kesariya|tum hi ho|raataan|apna bana le|ban jaunga/i.test(fullTitle + ' ' + (track.genre || ''));
      if (isRomanticTrack) score += 120;
    }

    if (intent.isSad) {
      const isSadTrack = /sad|dard|judai|bewafa|broken|tears|alone|heartbreak|channa mereya|agar tum|hamari adhuri|humnava|bekhayali|pachtaoge/i.test(fullTitle + ' ' + (track.genre || ''));
      if (isSadTrack) score += 120;
    }

    // 7. Deezer worldwide rank boost (top master tracks have rank 700k-999k)
    if (track.rank && track.rank > 0) {
      score += Math.min(650, Math.floor(track.rank / 1500));
    }

    // 8. Popularity / play count signal (JioSaavn / streaming plays)
    if (track.playCount && track.playCount > 0) {
      const playBoost = Math.min(350, Math.floor(Math.log10(track.playCount) * 50));
      score += playBoost;
    }

    // 9. Official Video views bonus (e.g. 500M+ views)
    if (track.views && (track.views.includes('M') || track.views.includes('B') || track.views.includes('crore'))) {
      score += 200;
    }

    return score;
  }
}
