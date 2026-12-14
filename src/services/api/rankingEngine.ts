import { Track, SearchIntent } from '../../types/music';
import { MatchingEngine } from './matchingEngine';
import { isCompilationArtworkUrl, isPlaylistOrCompilationAlbum } from '../../utils/artworkHelper';
import {
  areSpacelessEqual,
  areTitleEquivalent,
  computeCatalogPopularityScore,
  detectEraIntent,
  extractCrossoverOperands,
  extractTrackVariantTag,
  hasUnrequestedFeatVariant,
  isEraAuthenticArtist,
  isExplicitCrossoverOrEditQuery,
  isTributeOrImpostorArtist,
  matchesCanonicalClassicOriginal,
  matchesCanonicalOriginalArtist,
  normalizeEffectiveDeezerRank,
  REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
} from '../ai/songDetectorGuardrails';

export class RankingEngine {
  /**
   * Rank a list of tracks based on query relevance, authenticity, and playback availability
   */
  public static rank(tracks: Track[], intent: SearchIntent, rawQuery: string): Track[] {
    const rawNormalized = MatchingEngine.normalize(rawQuery);
    const cleanNormalized = MatchingEngine.normalize(intent.cleanQuery || rawQuery);
    const queryTokens = cleanNormalized.split(' ').filter((t) => t.length > 1);

    const userWantsRemix = /\b(remix|club mix|dj|mashup|dhol mix|phonk)\b/i.test(rawNormalized);
    const userWantsSlowed = /\b(slowed|reverb|lofi|lo-fi|chill)\b/i.test(rawNormalized);
    const userWantsCover = /\b(cover|acoustic|tribute|version|reloaded)\b/i.test(rawNormalized);
    const userWantsInstrumental = /\b(instrumental|karaoke|piano)\b/i.test(rawNormalized);

    const explicitEditOrCrossover = isExplicitCrossoverOrEditQuery(rawNormalized);
    const hasExactTitleCandidateInPool = tracks.some((t) => {
      if (extractTrackVariantTag(t.title || '')) return false;
      const tCore = MatchingEngine.extractCoreTitle(t.title);
      const tPlays = t.playCount || 0;
      const tEffRank = normalizeEffectiveDeezerRank(t.rank);
      const tProviders = new Set(t.availableSources.map((s) => s.provider)).size;
      return (
        Boolean(tCore && areTitleEquivalent(tCore, cleanNormalized)) &&
        (tPlays >= 100_000 || tEffRank >= 120_000 || tProviders >= 2)
      );
    });

    const scoredTracks = tracks.map((track, index) => {
      let score = this.calculateScore(track, intent, rawNormalized, cleanNormalized, queryTokens, index, {
        userWantsRemix: userWantsRemix || explicitEditOrCrossover,
        userWantsSlowed: userWantsSlowed || explicitEditOrCrossover,
        userWantsCover,
        userWantsInstrumental,
        explicitEditOrCrossover,
      });

      if (!intent.isCategorySearch && score > -500) {
        const curCore = MatchingEngine.extractCoreTitle(track.title);
        const curArtist = MatchingEngine.normalize(track.artist);
        const curEffRank = normalizeEffectiveDeezerRank(track.rank);
        const curPlays = track.playCount || 0;
        const curProviders = new Set(track.availableSources.map((s) => s.provider)).size;
        const hasStrongSameTitleOther = tracks.some((other) => {
          if (other === track) return false;
          const oCore = MatchingEngine.extractCoreTitle(other.title);
          if (!oCore || !areTitleEquivalent(oCore, curCore)) return false;
          if (extractTrackVariantTag(other.title || '')) return false;
          const oArtist = MatchingEngine.normalize(other.artist);
          if (!oArtist || oArtist === curArtist) return false;
          const oEffRank = normalizeEffectiveDeezerRank(other.rank);
          const oPlays = other.playCount || 0;
          const oProviders = new Set(other.availableSources.map((s) => s.provider)).size;
          const otherAuthoritative =
            oPlays >= 1_500_000 ||
            oEffRank >= 220_000 ||
            (oProviders >= 2 && oEffRank >= 120_000) ||
            Boolean(other.youtubeVideoId && (oEffRank >= 120_000 || oPlays >= 50_000));
          const sharesArtistTok = curArtist
            .split(' ')
            .some((tok) => tok.length >= 4 && oArtist.includes(tok));
          const curMinorLowPlaySpam =
            !track.youtubeVideoId && !sharesArtistTok && curPlays > 0 && curPlays < 5_000;
          const curMinor =
            curMinorLowPlaySpam ||
            (!track.youtubeVideoId &&
              curPlays < 50_000 &&
              curEffRank < 320_000 &&
              curProviders <= 1 &&
              !sharesArtistTok);
          return otherAuthoritative && curMinor;
        });
        if (hasStrongSameTitleOther) {
          score -= 2600;
        }
        // Demote titleless artist-only matches when exact authoritative titles exist (e.g. "Ucmamam Ki Neyleyim | Dilruba" on "dilruba")
        if (
          hasExactTitleCandidateInPool &&
          !explicitEditOrCrossover &&
          queryTokens.length <= 2 &&
          MatchingEngine.phraseTokenCoverage(cleanNormalized, curCore) === 0 &&
          !areSpacelessEqual(cleanNormalized, curCore)
        ) {
          score -= 2600;
        }
      }

      return { track, score };
    });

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
      explicitEditOrCrossover?: boolean;
    }
  ): number {
    let score = 0;

    const coreTitle = MatchingEngine.extractCoreTitle(track.title);
    const primaryArtist = MatchingEngine.extractPrimaryArtist(track.artist);
    const fullTitle = MatchingEngine.normalize(track.title);
    const fullArtist = MatchingEngine.normalize(track.artist);
    const album = MatchingEngine.normalize(track.album || '');
    const version = MatchingEngine.classifyVersion(track.title, track.artist);
    const effRank = normalizeEffectiveDeezerRank(track.rank);
    const isObscureSelfTitledSpam =
      !intent.isCategorySearch &&
      coreTitle.length >= 4 &&
      areTitleEquivalent(coreTitle, primaryArtist) &&
      (track.playCount || 0) < 100_000 &&
      effRank < 250_000;

    // Severe penalty for detected junk, karaoke, instrumental, nightcore, 9d, bootleg, or amateur versions
    if (
      MatchingEngine.isJunkTrack(track.title, track.artist, rawNormalized, track.album) ||
      isTributeOrImpostorArtist(track.artist, rawNormalized)
    ) {
      return -1000;
    }

    const isCompRelease =
      isPlaylistOrCompilationAlbum(track.album, track.artist, track.title, rawNormalized) ||
      isCompilationArtworkUrl(track.highResArtworkUrl || track.artworkUrl);
    if (isCompRelease) {
      score -= 1200;
    } else if (
      track.album &&
      /\b(?:apple\s+music\s+live:?|rock\s+montreal|live\s+(?:at|in|from\s+(?!the\s+moon\b))|in\s+concert|disc\s+\d+\s+live|tour\s+collection|tiny\s+desk|t[\s-]*series\s+acoustics|the\s+unwind\s+mix|covers?\s+at\s+work|(?:bollywood|classic|retro|old)\s+revisited|revisited\s+vol)\b/i.test(track.album)
    ) {
      score -= 900;
    } else if (track.album) {
      score += 180;
      const fromMatch = track.title.match(/[\(\[]\s*from\s+["'‘“]+([^"'\”\)\]]{3,})["'’”]*\s*[\)\]]/i);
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
      const leadArtistNorm = MatchingEngine.normalize(String(track.artist || '').split(/[,&]/)[0] || '') || primaryArtist;
      const artistTokens = primaryArtist.split(' ').filter((w) => w.length > 2);
      const titleTokens = coreTitle.split(' ').filter((w) => w.length > 2);
      const titleCov = MatchingEngine.phraseTokenCoverage(coreTitle, cleanNormalized);
      const artistCov = Math.max(
        MatchingEngine.phraseTokenCoverage(primaryArtist, cleanNormalized),
        MatchingEngine.phraseTokenCoverage(leadArtistNorm, cleanNormalized)
      );

      const hasArtistInQuery =
        (artistTokens.length > 0 && artistTokens.some((tok) => cleanNormalized.includes(tok))) ||
        artistCov >= 0.72;
      const hasTitleInQuery =
        (titleTokens.length > 0 && titleTokens.some((tok) => cleanNormalized.includes(tok))) ||
        titleCov >= 0.72;

      if (hasTitleInQuery && hasArtistInQuery && !isObscureSelfTitledSpam) {
        score += 1500; // Undisputed authentic master match!
        if (titleCov >= 0.92 && artistCov >= 0.7) {
          score += 650; // Complete clean title + artist match without extra title words ("Bad Boy" over "Bad Boy X Bad Girl")
        }
      }

      const crossoverOps = extractCrossoverOperands(rawNormalized);
      if (crossoverOps) {
        const combCand = `${fullTitle} ${fullArtist}`;
        const leftCov = MatchingEngine.phraseTokenCoverage(crossoverOps.left, combCand);
        const rightCov = MatchingEngine.phraseTokenCoverage(crossoverOps.right, combCand);
        if (leftCov >= 0.72 && rightCov >= 0.72) {
          score += 3200;
        } else if ((leftCov >= 0.72) !== (rightCov >= 0.72)) {
          score -= 1400;
        }
      }

      // 1. Exact & Phonetic & Spaceless compound title match ("badboy" === "bad boy")
      if (
        areTitleEquivalent(coreTitle, cleanNormalized) ||
        areTitleEquivalent(coreTitle, rawNormalized)
      ) {
        score += 1150;
      } else if (tPhon && qPhon && tPhon === qPhon) {
        score += 920;
      } else if (coreTitle.startsWith(cleanNormalized) || cleanNormalized.startsWith(coreTitle)) {
        score += 500;
      } else if (cleanNormalized.length >= 6 && coreTitle.includes(cleanNormalized)) {
        score += 320;
      }

      // 2. Exact & Phonetic artist match (suppressed for obscure self-titled spam where artist merely mirrors title)
      if (!isObscureSelfTitledSpam) {
        if (primaryArtist === cleanNormalized || primaryArtist === rawNormalized) {
          score += 850;
        } else if (aPhon && qPhon && aPhon === qPhon) {
          score += 740;
        } else if (
          fullArtist.includes(cleanNormalized) ||
          cleanNormalized.includes(fullArtist) ||
          (leadArtistNorm.length >= 3 && cleanNormalized.includes(leadArtistNorm))
        ) {
          score += 420;
        }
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

      // Movie / Album match boost (never award OST boost to self-titled/featuring single covers like "Passive" or "Tu Hai Kahan (feat. ZAYN)")
      const isSingleAlbum = /\b(?:single|ep|remix|deluxe)\b|\b(?:feat|ft|featuring|with)\.?(?:\s|$)/i.test(track.album || '');
      const albumCore = MatchingEngine.extractCoreTitle(track.album || '');
      const isSelfTitled = Boolean(album && coreTitle && (album === coreTitle || (albumCore && albumCore === coreTitle)));
      const albumCov = album ? MatchingEngine.phraseTokenCoverage(cleanNormalized, album) : 0;
      const isMovieAlbumMatch = Boolean(
        album &&
          !isSingleAlbum &&
          !isSelfTitled &&
          !isCompRelease &&
          (album === cleanNormalized || albumCov >= 0.72)
      );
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

    const explicitVariantWanted =
      prefs.userWantsRemix ||
      prefs.userWantsSlowed ||
      prefs.userWantsCover ||
      prefs.userWantsInstrumental ||
      Boolean(prefs.explicitEditOrCrossover);

    // 4. Version preference & authenticity
    if (version === 'original') {
      if (!explicitVariantWanted) {
        score += intent.isCategorySearch ? 300 : 220;
      }
    } else if (version === 'remix') {
      if (prefs.userWantsRemix) {
        score += 1800;
      } else {
        score -= 450;
      }
    } else if (version === 'slowed') {
      if (prefs.userWantsSlowed) {
        score += 1800;
      } else {
        score -= 450;
      }
    } else if (version === 'cover') {
      if (prefs.userWantsCover) {
        score += 1800;
      } else {
        score -= 550;
      }
    } else if (version === 'instrumental') {
      if (prefs.userWantsInstrumental) {
        score += 1800;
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

    // 7. Normalized Deezer rank & unified logarithmic JioSaavn popularity scoring (filters rank=100k & sub-15k spam)
    const varTag = extractTrackVariantTag(track.title || '');
    if (
      varTag &&
      !prefs.explicitEditOrCrossover &&
      !prefs.userWantsRemix &&
      !prefs.userWantsSlowed &&
      !prefs.userWantsCover &&
      !prefs.userWantsInstrumental
    ) {
      score -= 1400;
    }

    if (hasUnrequestedFeatVariant(track.title || '', rawNormalized)) {
      score -= (track.playCount || 0) === 0 ? 1100 : 550;
    }
    if (isObscureSelfTitledSpam) {
      score -= 3200;
    }

    const eraIntent = detectEraIntent(rawNormalized);
    const applyOriginalBoost = !explicitVariantWanted;
    const isCanonOrig = matchesCanonicalOriginalArtist(track.title || '', track.artist || '', track.album || '');
    const isEraClassic = isEraAuthenticArtist(track.artist || '');
    const isClassicOrig =
      applyOriginalBoost &&
      (eraIntent.wantsOriginalVersion || eraIntent.wantsClassicEra) &&
      matchesCanonicalClassicOriginal(track.title || '', track.artist || '', track.album || '');
    const isUnrequestedRemake =
      !isCanonOrig &&
      !isEraClassic &&
      REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${track.artist || ''} ${track.album || ''}`) &&
      !REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(rawNormalized);

    if (isCanonOrig && applyOriginalBoost) score += 850;
    if (isEraClassic && applyOriginalBoost && (eraIntent.wantsOriginalVersion || eraIntent.wantsClassicEra)) score += 950;
    if (isClassicOrig) score += 1600;
    if (isUnrequestedRemake && applyOriginalBoost) {
      score -= eraIntent.wantsOriginalVersion || eraIntent.wantsClassicEra ? 2200 : 950;
    }
    const trYear = parseInt(String(track.releaseDate || '').slice(0, 4), 10) || 0;
    if (applyOriginalBoost && (eraIntent.wantsOriginalVersion || eraIntent.wantsClassicEra) && trYear > 1940 && trYear <= 2006 && !isUnrequestedRemake) {
      score += 750;
    }

    score += computeCatalogPopularityScore({
      playCount: track.playCount,
      deezerRank: effRank,
      sourceCount: uniqueProviders,
      hasRegistry: Boolean(track.youtubeVideoId),
      isCanonicalArtist: isCanonOrig && applyOriginalBoost,
      isClassicOrig,
    });

    // 8. Official Video views bonus (e.g. 500M+ views)
    if (track.views && (track.views.includes('M') || track.views.includes('B') || track.views.includes('crore'))) {
      score += 220;
    }

    return score;
  }
}
