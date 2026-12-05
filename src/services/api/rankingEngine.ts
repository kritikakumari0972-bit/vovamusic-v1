import { Track, SearchIntent } from '../../types/music';
import { MatchingEngine } from './matchingEngine';
import { isCompilationArtworkUrl, isPlaylistOrCompilationAlbum } from '../../utils/artworkHelper';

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

    // Filter out actual junk tracks, keeping legitimate catalog/soundtrack hits intact
    const validScored = scoredTracks.filter((item) => item.score > -500);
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

    // Severe penalty for detected junk, karaoke, instrumental, nightcore, 9d, bootleg, or amateur versions
    if (MatchingEngine.isJunkTrack(track.title, track.artist, rawNormalized, track.album)) {
      return -1000;
    }

    const isCompRelease =
      isPlaylistOrCompilationAlbum(track.album, track.artist, track.title, rawNormalized) ||
      isCompilationArtworkUrl(track.highResArtworkUrl || track.artworkUrl);
    if (isCompRelease) {
      score -= 1200;
    } else if (
      track.album &&
      /\b(?:apple\s+music\s+live:?|rock\s+montreal|live\s+(?:at|in|from)|in\s+concert|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|covers?\s+at\s+work|revisited)\b/i.test(track.album)
    ) {
      score -= 900;
    } else if (track.album) {
      score += 180;
      const fromMatch = track.title.match(/[\(\[]\s*from\s+["']([^"']+)["']\s*[\)\]]/i);
      if (fromMatch && track.album.toLowerCase().includes(fromMatch[1].toLowerCase().trim())) {
        score += 220;
      }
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
      const qPhon = MatchingEngine.phoneticNormalizePhrase(cleanNormalized);
      const tPhon = MatchingEngine.phoneticNormalizePhrase(coreTitle);
      const aPhon = MatchingEngine.phoneticNormalizePhrase(primaryArtist);

      // 0. Dual Intent: Does the query contain BOTH the song's title AND the song's artist (including typos/phonetic)?
      const artistTokens = primaryArtist.split(' ').filter((w) => w.length > 2);
      const titleTokens = coreTitle.split(' ').filter((w) => w.length > 2);
      const titleCov = MatchingEngine.phraseTokenCoverage(coreTitle, cleanNormalized);
      const artistCov = MatchingEngine.phraseTokenCoverage(primaryArtist, cleanNormalized);

      const hasArtistInQuery =
        (artistTokens.length > 0 && artistTokens.some((tok) => cleanNormalized.includes(tok))) ||
        artistCov >= 0.72;
      const hasTitleInQuery =
        (titleTokens.length > 0 && titleTokens.some((tok) => cleanNormalized.includes(tok))) ||
        titleCov >= 0.72;

      if (hasTitleInQuery && hasArtistInQuery) {
        score += 1500; // Undisputed authentic master match!
      }

      // 1. Exact & Phonetic title match
      if (coreTitle === cleanNormalized || coreTitle === rawNormalized) {
        score += 1050;
      } else if (tPhon && qPhon && tPhon === qPhon) {
        score += 920;
      } else if (coreTitle.startsWith(cleanNormalized) || cleanNormalized.startsWith(coreTitle)) {
        score += 500;
      } else if (cleanNormalized.length >= 6 && coreTitle.includes(cleanNormalized)) {
        score += 320;
      }

      // 2. Exact & Phonetic artist match
      if (primaryArtist === cleanNormalized || primaryArtist === rawNormalized) {
        score += 850;
      } else if (aPhon && qPhon && aPhon === qPhon) {
        score += 740;
      } else if (fullArtist.includes(cleanNormalized) || cleanNormalized.includes(fullArtist)) {
        score += 420;
      }

      // 3. Typo-tolerant & phonetic token coverage across title and artist
      let matchedTokens = 0;
      const combinedCandidates = [
        ...coreTitle.split(' ').filter(Boolean),
        ...fullTitle.split(' ').filter(Boolean),
      ];
      const artistCandidates = [
        ...primaryArtist.split(' ').filter(Boolean),
        ...fullArtist.split(' ').filter(Boolean),
      ];
      const albumCandidates = album.split(' ').filter(Boolean);

      let unmatchedQueryTokens = 0;
      for (const token of queryTokens) {
        let bestTitleSim = 0;
        for (const tc of combinedCandidates) {
          const s = MatchingEngine.wordFuzzySimilarity(token, tc);
          if (s > bestTitleSim) bestTitleSim = s;
          if (bestTitleSim >= 0.98) break;
        }
        let bestArtistSim = 0;
        for (const ac of artistCandidates) {
          const s = MatchingEngine.wordFuzzySimilarity(token, ac);
          if (s > bestArtistSim) bestArtistSim = s;
          if (bestArtistSim >= 0.98) break;
        }

        if (bestTitleSim >= 0.76) {
          matchedTokens += bestTitleSim >= 0.9 ? 1 : bestTitleSim;
          score += Math.round(45 * bestTitleSim);
        } else if (bestArtistSim >= 0.76) {
          matchedTokens += bestArtistSim >= 0.9 ? 1 : bestArtistSim;
          score += Math.round(40 * bestArtistSim);
        } else if (albumCandidates.some((al) => MatchingEngine.wordFuzzySimilarity(token, al) >= 0.85)) {
          score += 15;
        } else {
          unmatchedQueryTokens++;
        }
      }

      // Movie / Album match boost (so searching only a movie name ranks ALL original movie OST songs high)
      const albumCov = album ? MatchingEngine.phraseTokenCoverage(cleanNormalized, album) : 0;
      const isMovieAlbumMatch = Boolean(album && (album === cleanNormalized || albumCov >= 0.72));
      if (isMovieAlbumMatch) {
        score += 1350;
      }

      // Penalize soundalikes when user asked for Title + Artist (extra tokens present) and neither title nor album matches
      if (unmatchedQueryTokens > 0 && queryTokens.length >= 2 && !hasArtistInQuery && !isMovieAlbumMatch && matchedTokens < queryTokens.length) {
        score -= Math.min(350, unmatchedQueryTokens * 120);
      }

      // High token match ratio bonus
      if (queryTokens.length > 0) {
        const matchRatio = matchedTokens / queryTokens.length;
        if (matchRatio >= 0.95) {
          score += 420;
        } else if (matchRatio >= 0.6) {
          score += 200;
        } else if (matchRatio < 0.35 && queryTokens.length >= 3 && !isMovieAlbumMatch) {
          score -= 220;
        }
      }
    }

    // 4. Version preference & authenticity
    if (version === 'original') {
      score += intent.isCategorySearch ? 300 : 220;
    } else if (version === 'remix') {
      if (prefs.userWantsRemix) {
        score += 200;
      } else {
        score -= 450;
      }
    } else if (version === 'slowed') {
      if (prefs.userWantsSlowed) {
        score += 200;
      } else {
        score -= 450;
      }
    } else if (version === 'cover') {
      if (prefs.userWantsCover) {
        score += 200;
      } else {
        score -= 550;
      }
    } else if (version === 'instrumental') {
      if (prefs.userWantsInstrumental) {
        score += 200;
      } else {
        score -= 550;
      }
    }

    // 5. Playback, multi-provider consensus & Official Video availability
    const uniqueProviders = new Set(track.availableSources.map((s) => s.provider)).size;
    if (uniqueProviders >= 2) {
      score += 140 * Math.min(uniqueProviders - 1, 2);
    }
    if (track.playbackType === 'full') {
      score += 60;
    }
    if (track.availableSources.some((s) => s.isFullTrack && s.streamUrl && s.streamUrl.startsWith('http'))) {
      score += 80;
    }
    if (track.youtubeVideoId) {
      score += 50;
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
      const playBoost = Math.min(420, Math.floor(Math.log10(track.playCount) * 58));
      score += playBoost;
      // Slightly demote very low-play obscure uploads vs multi-million-play studio hits without deleting regional classics
      if (track.playCount < 15000 && uniqueProviders <= 1 && (track.rank || 0) < 150000) {
        score -= 220;
      }
    }

    // 9. Official Video views bonus (e.g. 500M+ views)
    if (track.views && (track.views.includes('M') || track.views.includes('B') || track.views.includes('crore'))) {
      score += 220;
    }

    return score;
  }
}
