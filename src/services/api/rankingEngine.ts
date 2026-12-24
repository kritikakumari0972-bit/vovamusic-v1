import { Track, SearchIntent } from '../../types/music';
import { MatchingEngine } from './matchingEngine';
import { isCompilationArtworkUrl, isPlaylistOrCompilationAlbum } from '../../utils/artworkHelper';
import {
  areSpacelessEqual,
  areTitleEquivalent,
  artistsShareVerifiedPerson,
  computeCatalogPopularityScore,
  detectEraIntent,
  extractCrossoverOperands,
  extractTrackVariantTag,
  hasUnrequestedFeatVariant,
  isCanonicalClassicTitle,
  isEraAuthenticArtist,
  isExplicitCrossoverOrEditQuery,
  isTributeOrImpostorArtist,
  matchesCanonicalClassicOriginal,
  matchesCanonicalOriginalArtist,
  normalizeEffectiveDeezerRank,
  REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
  resolveCanonicalClassicTitleKey,
} from '../ai/songDetectorGuardrails';
import {
  COMMON_NON_DISTINCTIVE_ARTIST_TOKENS,
  extractDistinctiveArtistTokens,
  hasWholeWordToken,
  isUnrequestedJunkOrSlopTrack,
  parseQueryEditAllowances,
  PURE_COVER_BAND_OR_ALBUM_RE,
  queryExplicitlyNamesArtist,
  shouldAllowStudioRemixEdition,
  shouldSuppressSameTitleCoverTrack,
} from '../ai/junkMusicFilter';

export class RankingEngine {
  /**
   * Rank a list of tracks based on query relevance, authenticity, and playback availability
   */
  public static rank(tracks: Track[], intent: SearchIntent, rawQuery: string): Track[] {
    const rawNormalized = MatchingEngine.normalize(rawQuery);
    const cleanNormalized = MatchingEngine.normalize(intent.cleanQuery || rawQuery);
    const queryTokens = cleanNormalized.split(' ').filter((t) => t.length > 1);

    const allow = parseQueryEditAllowances(rawQuery);
    const userWantsRemix = allow.allowRemix || allow.allowPhonk;
    const userWantsSlowed = allow.allowSlowed || allow.allowLofi;
    const userWantsCover = allow.allowCover || allow.allowAcoustic;
    const userWantsInstrumental = allow.allowInstrumental || allow.allowKaraoke;
    const hasExplicitMovieCue = /\b(?:movie|film|soundtrack|ost|full\s+album|songs?\s+(?:from|of))\b/i.test(rawQuery);

    const explicitEditOrCrossover = isExplicitCrossoverOrEditQuery(rawNormalized);
    const qAliasKey = resolveCanonicalClassicTitleKey(cleanNormalized || rawNormalized);
    const hasExactTitleCandidateInPool = tracks.some((t) => {
      if (extractTrackVariantTag(t.title || '')) return false;
      if (
        MatchingEngine.isJunkTrack(t.title, t.artist, rawNormalized, t.album) ||
        isTributeOrImpostorArtist(t.artist, rawNormalized)
      ) {
        return false;
      }
      const tCore = MatchingEngine.extractCoreTitle(t.title);
      const tPlays = t.playCount || 0;
      const tEffRank = normalizeEffectiveDeezerRank(t.rank);
      const tProviders = new Set(t.availableSources.map((s) => s.provider)).size;
      const tIsCanon = matchesCanonicalOriginalArtist(t.title, t.artist, t.album || '');
      const tAlias = resolveCanonicalClassicTitleKey(t.title || '');
      return (
        Boolean((tCore && areTitleEquivalent(tCore, cleanNormalized)) || (qAliasKey && tAlias && tAlias === qAliasKey)) &&
        (tIsCanon || tPlays >= 100_000 || tEffRank >= 120_000 || tProviders >= 2)
      );
    });

    const scoredTracks = tracks.map((track, index) => {
      const isHardJunk =
        MatchingEngine.isJunkTrack(track.title, track.artist, rawQuery, track.album) ||
        isUnrequestedJunkOrSlopTrack({ title: track.title, artist: track.artist, album: track.album, query: rawQuery, playCount: track.playCount }) ||
        isTributeOrImpostorArtist(track.artist, rawQuery);

      let score = isHardJunk
        ? -5000
        : this.calculateScore(track, intent, rawNormalized, cleanNormalized, queryTokens, index, {
            userWantsRemix: userWantsRemix || explicitEditOrCrossover,
            userWantsSlowed: userWantsSlowed || explicitEditOrCrossover,
            userWantsCover,
            userWantsInstrumental,
            explicitEditOrCrossover,
            hasExactTitleCandidateInPool,
            hasExplicitMovieCue,
          });

      let isSuppressedCover = false;
      let isUnrequestedVariantDup = false;

      if (!intent.isCategorySearch && !isHardJunk) {
        const curCore = MatchingEngine.extractCoreTitle(track.title);
        const curAlias = resolveCanonicalClassicTitleKey(track.title || '');
        const curEffRank = normalizeEffectiveDeezerRank(track.rank);
        const curPlays = track.playCount || 0;
        const curProviders = new Set(track.availableSources.map((s) => s.provider)).size;
        const curVarTag = extractTrackVariantTag(track.title || '');
        const curIsCanon = matchesCanonicalOriginalArtist(track.title || '', track.artist || '', track.album || '');

        isSuppressedCover = tracks.some((other) => {
          if (other === track) return false;
          const oCore = MatchingEngine.extractCoreTitle(other.title);
          const oAlias = resolveCanonicalClassicTitleKey(other.title || '');
          const sameTitleOrAlias = Boolean(
            (oCore && curCore && areTitleEquivalent(oCore, curCore)) ||
              (oAlias && curAlias && oAlias === curAlias)
          );
          if (!sameTitleOrAlias) return false;
          if (
            MatchingEngine.isJunkTrack(other.title, other.artist, rawQuery, other.album) ||
            isTributeOrImpostorArtist(other.artist, rawQuery)
          ) {
            return false;
          }
          const personCheck = artistsShareVerifiedPerson(other.artist || '', track.artist || '');
          return shouldSuppressSameTitleCoverTrack({
            candidate: {
              coreTitle: curCore,
              artist: track.artist || '',
              album: track.album,
              playCount: curPlays,
              effRank: curEffRank,
              sourceCount: curProviders,
              isCanonical: curIsCanon,
              hasRegistry: Boolean(track.youtubeVideoId && (curPlays >= 50_000 || curEffRank >= 120_000)),
              variantTag: curVarTag,
            },
            other: {
              coreTitle: oCore,
              artist: other.artist || '',
              album: other.album,
              playCount: other.playCount || 0,
              effRank: normalizeEffectiveDeezerRank(other.rank),
              sourceCount: new Set(other.availableSources.map((s) => s.provider)).size,
              isCanonical: matchesCanonicalOriginalArtist(other.title || '', other.artist || '', other.album || ''),
              hasRegistry: Boolean(other.youtubeVideoId && ((other.playCount || 0) >= 50_000 || normalizeEffectiveDeezerRank(other.rank) >= 120_000)),
              variantTag: extractTrackVariantTag(other.title || ''),
            },
            query: rawQuery,
            isFirstNameSoundalikeMismatch: personCheck.isFirstNameSoundalikeMismatch,
            personMatched: personCheck.matched,
          });
        });

        if (isSuppressedCover) {
          score -= 4200;
        }

        // Suppress unrequested variant duplicates when a clean non-junk original of the same song exists
        // Never suppress when the variant is an authorized studio remix edition (e.g. KALYANI (Remix) ft. Shreya Ghoshal)
        // or explicitly carries an artist named in the query that the base sibling lacks!
        const allowStudioEditionVariant = shouldAllowStudioRemixEdition(
          track.title,
          track.artist || '',
          track.album || '',
          rawQuery,
          track.playCount || 0
        );
        if (curVarTag && !allow.allowAnyVariant && !allowStudioEditionVariant) {
          const curMatchesNamedArtist = queryExplicitlyNamesArtist(rawQuery, track.artist || '', curCore);
          const hasCleanOriginalSibling = tracks.some((other) => {
            if (other === track) return false;
            if (extractTrackVariantTag(other.title || '')) return false;
            if (
              MatchingEngine.isJunkTrack(other.title, other.artist, rawQuery, other.album) ||
              isTributeOrImpostorArtist(other.artist, rawQuery)
            ) {
              return false;
            }
            const oCore = MatchingEngine.extractCoreTitle(other.title);
            if (!(oCore && curCore && areTitleEquivalent(oCore, curCore))) return false;
            if (curMatchesNamedArtist && !queryExplicitlyNamesArtist(rawQuery, other.artist || '', oCore)) {
              return false;
            }
            return true;
          });
          if (hasCleanOriginalSibling) {
            isUnrequestedVariantDup = true;
            score -= 3200;
          }
        }

        // Demote titleless artist-only matches when exact authoritative titles exist (e.g. "Ucmamam Ki Neyleyim | Dilruba" on "dilruba")
        if (
          hasExactTitleCandidateInPool &&
          !explicitEditOrCrossover &&
          !hasExplicitMovieCue &&
          queryTokens.length <= 2 &&
          MatchingEngine.phraseTokenCoverage(cleanNormalized, curCore) === 0 &&
          !areSpacelessEqual(cleanNormalized, curCore)
        ) {
          score -= 2600;
        }
      }

      return { track, score, isHardJunk, isSuppressedCover, isUnrequestedVariantDup };
    });

    // Hard-exclude junk, suppressed same-title covers, and unrequested variant duplicates; never resurrect hard-junk via fallback
    const cleanStrict = scoredTracks.filter(
      (item) =>
        !item.isHardJunk &&
        !item.isSuppressedCover &&
        !item.isUnrequestedVariantDup &&
        item.score > 0 &&
        !(
          hasExactTitleCandidateInPool &&
          !intent.isCategorySearch &&
          (item.track.durationSeconds || 0) > 0 &&
          (item.track.durationSeconds || 0) < 75 &&
          !matchesCanonicalOriginalArtist(item.track.title || '', item.track.artist || '', item.track.album || '')
        )
    );
    const cleanRelaxed =
      cleanStrict.length > 0
        ? cleanStrict
        : scoredTracks.filter((item) => !item.isHardJunk && !item.isSuppressedCover && item.score > -500);
    const candidateList =
      cleanRelaxed.length > 0 ? cleanRelaxed : scoredTracks.filter((item) => !item.isHardJunk);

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
      hasExactTitleCandidateInPool?: boolean;
      hasExplicitMovieCue?: boolean;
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

      // 0. Dual Intent: whole-word non-stopword matching across BOTH song title AND artist (including typos/phonetic)
      const leadArtistNorm = MatchingEngine.normalize(String(track.artist || '').split(/[,&]/)[0] || '') || primaryArtist;
      const artistTokens = extractDistinctiveArtistTokens(primaryArtist, 3);
      const titleTokens = coreTitle
        .split(' ')
        .filter((w) => w.length > 2 && !COMMON_NON_DISTINCTIVE_ARTIST_TOKENS.has(w) && !/^(?:you|are|was|were|his|her|our|your|this|that|not|but|all|can|had|one|out|now|who|how|why|hai|tum|hum|mera|tera|kya|woh|yeh|mein|main)$/i.test(w));
      const titleCov = MatchingEngine.phraseTokenCoverage(coreTitle, cleanNormalized);
      const artistCov = Math.max(
        MatchingEngine.phraseTokenCoverage(primaryArtist, cleanNormalized),
        MatchingEngine.phraseTokenCoverage(leadArtistNorm, cleanNormalized)
      );

      const hasArtistInQuery =
        (artistTokens.length > 0 && artistTokens.some((tok) => hasWholeWordToken(cleanNormalized, tok))) ||
        artistCov >= 0.72;
      const hasTitleInQuery =
        (titleTokens.length > 0 && titleTokens.some((tok) => hasWholeWordToken(cleanNormalized, tok))) ||
        titleCov >= 0.72;

      if (hasTitleInQuery && hasArtistInQuery && !isObscureSelfTitledSpam) {
        score += 1500;
        if (titleCov >= 0.92 && artistCov >= 0.7) {
          score += 650;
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
      const isExactTitle =
        areTitleEquivalent(coreTitle, cleanNormalized) ||
        areTitleEquivalent(coreTitle, rawNormalized) ||
        Boolean(
          resolveCanonicalClassicTitleKey(cleanNormalized) &&
            resolveCanonicalClassicTitleKey(cleanNormalized) === resolveCanonicalClassicTitleKey(track.title || '')
        );
      if (isExactTitle) {
        score += 1350;
        if (!extractTrackVariantTag(track.title || '') && prefs.hasExactTitleCandidateInPool) {
          score += 750;
        }
      } else if (tPhon && qPhon && tPhon === qPhon) {
        score += 1050;
      } else if (
        (cleanNormalized.length >= 4 && coreTitle.startsWith(`${cleanNormalized} `)) ||
        (coreTitle.length >= 4 && cleanNormalized.startsWith(`${coreTitle} `))
      ) {
        score += 500;
      } else if (cleanNormalized.length >= 6 && hasWholeWordToken(coreTitle, cleanNormalized)) {
        score += 320;
      }

      // 2. Exact & Phonetic artist match (suppressed for obscure self-titled spam where artist merely mirrors title)
      if (!isObscureSelfTitledSpam) {
        if (primaryArtist === cleanNormalized || primaryArtist === rawNormalized) {
          score += 850;
        } else if (aPhon && qPhon && aPhon === qPhon) {
          score += 740;
        } else if (
          (cleanNormalized.length >= 4 && hasWholeWordToken(fullArtist, cleanNormalized)) ||
          (fullArtist.length >= 4 && hasWholeWordToken(cleanNormalized, fullArtist)) ||
          (leadArtistNorm.length >= 4 && hasWholeWordToken(cleanNormalized, leadArtistNorm))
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
        if (!prefs.hasExactTitleCandidateInPool || prefs.hasExplicitMovieCue || isExactTitle) {
          score += prefs.hasExplicitMovieCue ? 1450 : 950;
        }
      }

      // Penalize soundalikes when user asked for Title + Artist (extra tokens present) and neither title nor album matches
      if (unmatchedQueryTokens > 0 && queryTokens.length >= 2 && !hasArtistInQuery && !isMovieAlbumMatch && matchedTokens < queryTokens.length) {
        const perTok = prefs.hasExactTitleCandidateInPool && !isExactTitle ? 320 : 140;
        score -= Math.min(900, unmatchedQueryTokens * perTok);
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

    const allowNamedStudioEdition =
      shouldAllowStudioRemixEdition(track.title, track.artist || '', track.album || '', rawNormalized, track.playCount || 0) ||
      (Boolean(extractTrackVariantTag(track.title || '')) &&
        queryExplicitlyNamesArtist(rawNormalized, track.artist || '', coreTitle));

    // 4. Version preference & authenticity
    if (version === 'original') {
      if (!explicitVariantWanted) {
        score += intent.isCategorySearch ? 300 : 220;
      }
    } else if (version === 'remix') {
      if (
        prefs.userWantsRemix ||
        (allowNamedStudioEdition && queryExplicitlyNamesArtist(rawNormalized, track.artist || '', coreTitle))
      ) {
        score += 1800;
      } else if (allowNamedStudioEdition) {
        score += 80;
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
      !allowNamedStudioEdition &&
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
    const isClassicTitle = isCanonicalClassicTitle(track.title || '');
    const isUnrequestedRemake =
      !isCanonOrig &&
      !isEraClassic &&
      (PURE_COVER_BAND_OR_ALBUM_RE.test(`${track.artist || ''} ${track.album || ''}`) ||
        (isClassicTitle && REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test(`${track.artist || ''} ${track.album || ''}`))) &&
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
