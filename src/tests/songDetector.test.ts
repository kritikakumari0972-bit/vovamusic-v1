import { describe, it, expect } from 'vitest';
import {
  measureLyricMatchQualityStrict,
  isEmojiOrStylizedSpamCandidate,
  isTributeOrImpostorArtist,
  stripWebsiteWatermarkTags,
  stripFeaturedCredits,
  extractTrackVariantTag,
  normalizeEffectiveDeezerRank,
  computeCatalogPopularityScore,
  artistsShareVerifiedPerson,
  normalizeSourceFamily,
  hasGroundedQueryRelationship,
  isQualifiedDetectionWinner,
  isVerifiedTrackRelevant,
  shouldUseMovieSoundtrackMode,
  tokenFuzzySim,
  areSpacelessEqual,
  generateSpacedQueryVariants,
  extractCrossoverOperands,
  isExplicitCrossoverOrEditQuery,
  areTitleEquivalent,
  hasUnrequestedFeatVariant,
} from '../services/ai/songDetectorGuardrails';
import { isPlaylistOrCompilationAlbum } from '../utils/artworkHelper';

describe('Song Detector Guardrails & Anti-Hallucination Regression Suite', () => {
  it('1. Rejects stopword-only traps in lyric matching while matching genuine lyrics', () => {
    const alecLyrics = `
This night is cold in the kingdom
I can feel you fade away
From the kitchen to the bathroom sink and
Your steps keep me awake
Don't cut me down, throw me out, leave me here to waste
I once was a man with dignity and grace
Now I'm slipping through the cracks of your cold embrace
So please, please
Could you find a way to let me down slowly?
`;
    const falseClue = measureLyricMatchQualityStrict(
      alecLyrics,
      'english song where they sing about saturday night'
    );
    expect(falseClue.exactSubstring).toBe(false);
    expect(falseClue.ratio).toBe(0);

    const realMatch = measureLyricMatchQualityStrict(
      alecLyrics,
      'could you find a way to let me down slowly'
    );
    expect(realMatch.exactSubstring).toBe(true);
    expect(realMatch.ratio).toBe(1);
  });

  it('2. Detects genuine Hindi and English partial lyrics via LRCLIB-style text', () => {
    const humsafarLyrics = `
Sun mere humsafar
Kya tujhe itni si bhi khabar
Ki teri saansein chalti jidhar
Rahunga bas wahin umr bhar
Tu safar mera
Hai tu hi meri manzil
Tere bina guzara
Ae dil hai mushkil
`;
    const hindiMatch = measureLyricMatchQualityStrict(
      humsafarLyrics,
      'tu safar mera hai tu hi meri manzil'
    );
    expect(hindiMatch.exactSubstring).toBe(true);
    expect(hindiMatch.ratio).toBe(1);

    const rihannaLyrics = `
Yellow diamonds in the light
Now we're standing side by side
As your shadow crosses mine
We found love in a hopeless place
We found love in a hopeless place
`;
    const engMatch = measureLyricMatchQualityStrict(
      rihannaLyrics,
      'we found love in a hopeless place'
    );
    expect(engMatch.exactSubstring).toBe(true);
    expect(engMatch.ratio).toBe(1);
  });

  it('3. Blocks Unicode math-bold, enclosed vanity letters, and emoji-laden spam candidates', () => {
    expect(
      isEmojiOrStylizedSpamCandidate(
        'The Jupiter 2011 Incident Soundtrack 🥹🗣️🔥',
        '𝗥𝗜𝗗𝗭𝗩𝗘𝗥𝗦𝗘 🅴'
      )
    ).toBe(true);

    expect(
      isEmojiOrStylizedSpamCandidate('Sad Vibes 💔😢🥀', 'Mixtape Channel')
    ).toBe(true);

    expect(isEmojiOrStylizedSpamCandidate("Let's Go Crazy", 'Prince')).toBe(false);
    expect(isEmojiOrStylizedSpamCandidate('Tum Hi Ho', 'Arijit Singh')).toBe(false);
  });

  it('4. Rejects ungrounded gibberish & fake matches via hasGroundedQueryRelationship and isQualifiedDetectionWinner', () => {
    const princeGround = hasGroundedQueryRelationship({
      title: "Let's Go Crazy",
      artist: 'Prince',
      album: 'Purple Rain',
      rawQuery: 'purple banana flying over mars singing loudly',
      cleanQuery: 'purple banana flying over mars singing loudly',
    });
    expect(princeGround.grounded).toBe(false);

    const gibberishWinner = isQualifiedDetectionWinner({
      title: "Let's Go Crazy",
      artist: 'Prince',
      album: 'Purple Rain',
      lyricsMatched: false,
      detectedFromMode: 'lyrics',
      score: 4300,
      sources: new Set(['ytm']),
      rawQuery: 'purple banana flying over mars singing loudly',
      cleanQuery: 'purple banana flying over mars singing loudly',
    });
    expect(gibberishWinner).toBe(false);

    const alecWinner = isQualifiedDetectionWinner({
      title: 'Let Me Down Slowly',
      artist: 'Alec Benjamin',
      lyricsMatched: false,
      detectedFromMode: 'lyrics',
      score: 3900,
      sources: new Set(['lrclib']),
      rawQuery: 'english song where they sing about saturday night',
      cleanQuery: 'english song where they sing about saturday night',
      lyricRatio: 0,
      lyricExact: false,
    });
    expect(alecWinner).toBe(false);
  });

  it('5. Approves real phonetic typos, song+movie combos, and verified lyric winners', () => {
    expect(tokenFuzzySim('lites', 'lights')).toBeGreaterThanOrEqual(0.9);
    expect(tokenFuzzySim('jvani', 'jawani')).toBeGreaterThanOrEqual(0.75);

    expect(
      isQualifiedDetectionWinner({
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        album: 'After Hours',
        lyricsMatched: false,
        detectedFromMode: 'typo',
        score: 3600,
        sources: new Set(['saavn', 'itunes']),
        rawQuery: 'blinding lites weeknd',
        cleanQuery: 'blinding lites weeknd',
      })
    ).toBe(true);

    expect(
      isQualifiedDetectionWinner({
        title: 'Sheila Ki Jawani',
        artist: 'Vishal-Shekhar, Sunidhi Chauhan',
        album: 'Tees Maar Khan',
        lyricsMatched: false,
        detectedFromMode: 'typo',
        score: 3200,
        sources: new Set(['saavn']),
        rawQuery: 'shila ki jvani',
        cleanQuery: 'shila ki jvani',
      })
    ).toBe(true);

    expect(
      isQualifiedDetectionWinner({
        title: 'Chaleya',
        artist: 'Arijit Singh, Shilpa Rao',
        album: 'Jawan',
        lyricsMatched: false,
        detectedFromMode: 'catalog',
        score: 3900,
        sources: new Set(['saavn', 'itunes']),
        rawQuery: 'chaleya jawan',
        cleanQuery: 'chaleya jawan',
      })
    ).toBe(true);

    expect(
      isQualifiedDetectionWinner({
        title: 'Humsafar',
        artist: 'Akhil Sachdeva',
        album: 'Badrinath Ki Dulhania',
        lyricsMatched: true,
        detectedFromMode: 'lyrics',
        score: 4500,
        sources: new Set(['lrclib']),
        rawQuery: 'tu safar mera hai tu hi meri manzil',
        cleanQuery: 'tu safar mera hai tu hi meri manzil',
        lyricRatio: 1,
        lyricExact: true,
      })
    ).toBe(true);
  });

  it('6. Prevents artist, ambiguous single-word hit, and song+movie queries from being hijacked into Movie mode', () => {
    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'arijit singh',
        cleanQuery: 'arijit singh',
        isExplicitMovieCue: false,
        movieTitle: 'Laal Singh Chaddha',
        movieTrackCount: 5,
        movieTopPlays: 5000000,
        hasMatchingPopularArtist: true,
        hasExactNonMovieHitSong: false,
        queryContainsSpecificSongTitle: false,
      })
    ).toBe(false);

    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'queen',
        cleanQuery: 'queen',
        isExplicitMovieCue: false,
        movieTitle: 'Queen',
        movieTrackCount: 8,
        movieTopPlays: 2000000,
        hasMatchingPopularArtist: true,
        hasExactNonMovieHitSong: true,
        queryContainsSpecificSongTitle: true,
      })
    ).toBe(false);

    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'rockstar',
        cleanQuery: 'rockstar',
        isExplicitMovieCue: false,
        movieTitle: 'Rockstar',
        movieTrackCount: 10,
        movieTopPlays: 4000000,
        hasMatchingPopularArtist: false,
        hasExactNonMovieHitSong: true,
        queryContainsSpecificSongTitle: true,
      })
    ).toBe(false);

    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'chaleya jawan',
        cleanQuery: 'chaleya jawan',
        isExplicitMovieCue: false,
        movieTitle: 'Jawan',
        movieTrackCount: 6,
        movieTopPlays: 9000000,
        hasMatchingPopularArtist: false,
        hasExactNonMovieHitSong: false,
        queryContainsSpecificSongTitle: true,
      })
    ).toBe(false);

    // Explicit movie cue MUST trigger Movie Soundtrack mode
    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'rockstar movie',
        cleanQuery: 'rockstar',
        isExplicitMovieCue: true,
        movieTitle: 'Rockstar',
        movieTrackCount: 10,
        movieTopPlays: 4000000,
        hasMatchingPopularArtist: false,
        hasExactNonMovieHitSong: false,
        queryContainsSpecificSongTitle: false,
      })
    ).toBe(true);

    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'animal movie',
        cleanQuery: 'animal',
        isExplicitMovieCue: true,
        movieTitle: 'Animal',
        movieTrackCount: 8,
        movieTopPlays: 8000000,
        hasMatchingPopularArtist: false,
        hasExactNonMovieHitSong: false,
        queryContainsSpecificSongTitle: false,
      })
    ).toBe(true);

    // Unambiguous multi-word movie allowlist
    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'yeh jawaani hai deewani',
        cleanQuery: 'yeh jawaani hai deewani',
        isExplicitMovieCue: false,
        movieTitle: 'Yeh Jawaani Hai Deewani',
        movieTrackCount: 9,
        movieTopPlays: 9000000,
        hasMatchingPopularArtist: false,
        hasExactNonMovieHitSong: false,
        queryContainsSpecificSongTitle: false,
      })
    ).toBe(true);

    expect(
      shouldUseMovieSoundtrackMode({
        rawQuery: 'aashiqui 2',
        cleanQuery: 'aashiqui 2',
        isExplicitMovieCue: false,
        movieTitle: 'Aashiqui 2',
        movieTrackCount: 11,
        movieTopPlays: 9000000,
        hasMatchingPopularArtist: false,
        hasExactNonMovieHitSong: false,
        queryContainsSpecificSongTitle: false,
      })
    ).toBe(true);
  });

  it('7. Normalizes source families to stop self-consensus loops and strictly checks verified track relevance', () => {
    expect(normalizeSourceFamily('ytm-song')).toBe('ytm');
    expect(normalizeSourceFamily('ytm-card')).toBe('ytm');
    expect(normalizeSourceFamily('ytm-verified')).toBe('ytm');
    expect(normalizeSourceFamily('saavn-exact')).toBe('saavn');
    expect(normalizeSourceFamily('lrc')).toBe('lrclib');
    expect(normalizeSourceFamily('gemini-clue')).toBe('gemini');

    // Wrong song/artist MUST fail verification even if rawScore is moderate
    expect(
      isVerifiedTrackRelevant({
        trackTitle: 'Unrelated Random Track',
        trackArtist: 'Random Artist',
        rawScore: 950,
        targetTitle: 'Starboy',
        targetArtist: 'The Weeknd',
      })
    ).toBe(false);

    expect(
      isVerifiedTrackRelevant({
        trackTitle: 'Starboy',
        trackArtist: 'Cover Band Nobody',
        rawScore: 950,
        targetTitle: 'Starboy',
        targetArtist: 'The Weeknd',
      })
    ).toBe(false);

    expect(
      isVerifiedTrackRelevant({
        trackTitle: 'Starboy',
        trackArtist: 'The Weeknd, Daft Punk',
        rawScore: 3400,
        targetTitle: 'Starboy',
        targetArtist: 'The Weeknd',
      })
    ).toBe(true);
  });

  it('8. Rejects tribute impostor artists, strips site watermarks, and separates studio originals from acoustic/reloaded/salsa variants', () => {
    expect(isTributeOrImpostorArtist("Hello I'm Adele")).toBe(true);
    expect(isTributeOrImpostorArtist('Originally Performed By Lata Mangeshkar')).toBe(true);
    expect(isTributeOrImpostorArtist('Goldplay.live')).toBe(true);
    expect(isTributeOrImpostorArtist('Adele')).toBe(false);
    expect(isTributeOrImpostorArtist('Pritam, Arijit Singh')).toBe(false);

    expect(
      isVerifiedTrackRelevant({
        trackTitle: 'Someone Like You',
        trackArtist: "Hello I'm Adele",
        rawScore: 3400,
        targetTitle: 'Someone Like You',
        targetArtist: 'Adele',
      })
    ).toBe(false);

    expect(stripWebsiteWatermarkTags('Pritam, Mohit Chauhan [FusionBD.Com]')).toBe('Pritam, Mohit Chauhan');
    expect(stripWebsiteWatermarkTags('Alka Yagnik (PagalWorld.com)')).toBe('Alka Yagnik');
    expect(stripFeaturedCredits('Oo Antava Oo Oo Antava (feat. Allu Arjun & Samantha)')).toBe('Oo Antava Oo Oo Antava');

    expect(extractTrackVariantTag('Pasoori')).toBe('');
    expect(extractTrackVariantTag('Pasoori (Acoustic)')).toBe('acoustic');
    expect(extractTrackVariantTag('Tum Se Hi (Reloaded) (From "Sadak 2")')).toBe('reloaded');
    expect(extractTrackVariantTag('Despacito (Versión Salsa)')).toBe('latin-alt');
    expect(extractTrackVariantTag('Channa Mereya (Lo-Fi Mix)')).toBe('lofi-speed');
    expect(extractTrackVariantTag('Tum Hi Ho (DJ Remix)')).toBe('remix');
    expect(extractTrackVariantTag('Bachna Ae Haseeno - Phonk')).toBe('phonk');
    expect(extractTrackVariantTag('Mere Naseeb Mein (Dumber Mix)')).toBe('remix');
    expect(extractTrackVariantTag('Golden Hour (Indian Version)')).toBe('alt-version');
    expect(extractTrackVariantTag('Shayad (Film Version)')).toBe('alt-version');
    expect(extractTrackVariantTag('Bol Na Halke HALKE(MUSIC)')).toBe('instrumental');
    expect(extractTrackVariantTag('O Haseena Zulfon Wali (Revival)')).toBe('reloaded');
    expect(extractTrackVariantTag('Kaun Tujhe (Armaan Malik Version)')).toBe('alt-version');
    expect(extractTrackVariantTag('Stitches (Album Version)')).toBe('');
    expect(extractTrackVariantTag('Handwritten (Revisited)')).toBe('');
  });

  it('9. Normalizes Deezer 100k spam ranks, scores popularity logarithmically, and blocks first-name soundalikes while allowing high-rank composer fallbacks', () => {
    expect(normalizeEffectiveDeezerRank(100000)).toBe(0);
    expect(normalizeEffectiveDeezerRank(899965)).toBe(899965);

    const obscureScore = computeCatalogPopularityScore({ playCount: 4, deezerRank: 100000, sourceCount: 1 });
    const blockbusterScore = computeCatalogPopularityScore({ playCount: 47_252_831, deezerRank: 271_000, sourceCount: 2 });
    const ultraHitScore = computeCatalogPopularityScore({ playCount: 221_702_425, deezerRank: 0, sourceCount: 1 });
    expect(obscureScore).toBeLessThan(-2000);
    expect(blockbusterScore).toBeGreaterThan(2500);
    expect(ultraHitScore).toBeGreaterThan(2700);

    // Block first-name soundalikes like Atif Aslam vs Aatif Rehman / Atif Rashid / Hafiz Atif Alam Qadri
    expect(artistsShareVerifiedPerson('Atif Aslam', 'Aatif Rehman').isFirstNameSoundalikeMismatch).toBe(true);
    expect(artistsShareVerifiedPerson('Atif Aslam', 'Atif Rashid').isFirstNameSoundalikeMismatch).toBe(true);
    expect(artistsShareVerifiedPerson('Atif Aslam', 'Hafiz Atif Alam Qadri').isFirstNameSoundalikeMismatch).toBe(true);
    expect(artistsShareVerifiedPerson('Atif Aslam', 'Atif Aslam, Sachin-Jigar').matched).toBe(true);

    // Reject first-name soundalike cover even with high synthetic rawScore
    expect(
      isVerifiedTrackRelevant({
        trackTitle: 'Tajdar-E-Haram',
        trackArtist: 'Aatif Rehman',
        rawScore: 3000,
        targetTitle: 'Tajdar-E-Haram',
        targetArtist: 'Atif Aslam',
        playCount: 250000,
      })
    ).toBe(false);

    // Allow exact high-rank soundtrack composer credit (e.g. Shankar-Ehsaan-Loy for Bol Na Halke Halke)
    expect(
      isVerifiedTrackRelevant({
        trackTitle: 'Bol Na Halke Halke',
        trackArtist: 'Shankar-Ehsaan-Loy',
        trackAlbum: 'Jhoom Barabar Jhoom',
        rawScore: 2250,
        targetTitle: 'Bol Na Halke Halke',
        targetArtist: 'Rahat Fateh Ali Khan, Mahalaxmi Iyer',
        deezerRank: 267032,
      })
    ).toBe(true);
  });

  it('10. Handles compound-word variants, viral crossovers, impostor suffixes, and inflated Deezer rank traps', () => {
    expect(areSpacelessEqual('badboy', 'Bad Boy')).toBe(true);
    expect(areSpacelessEqual('superstar', 'Super Star')).toBe(true);
    expect(areSpacelessEqual('dilruba', 'dil ka rishta')).toBe(false);

    expect(generateSpacedQueryVariants('badboy')).toContain('bad boy');
    expect(generateSpacedQueryVariants('badboy badshah')).toContain('bad boy badshah');

    expect(extractCrossoverOperands('sajan sajan x batman')).toEqual({
      isCrossover: true,
      left: 'sajan sajan',
      right: 'batman',
    });
    expect(extractCrossoverOperands('Shape of You')).toBeNull();
    expect(isExplicitCrossoverOrEditQuery('sajan sajan x batman')).toBe(true);

    expect(isTributeOrImpostorArtist('Post Malone Zombie')).toBe(true);
    expect(isTributeOrImpostorArtist('Post Malone')).toBe(false);

    // Inflated Deezer rank paired with 3 plays on Saavn MUST NOT score as a real blockbuster
    expect(
      computeCatalogPopularityScore({ playCount: 3, deezerRank: 611075, sourceCount: 1 })
    ).toBeLessThan(-1000);
  });

  it('11. Grounds phonetic typos (kesria arjit), matches The-prefixed equivalents, flags unrequested feat remixes, and shields new compilation banners', () => {
    const kesariyaGround = hasGroundedQueryRelationship({
      title: 'Kesariya',
      artist: 'Pritam, Arijit Singh',
      album: 'Brahmastra',
      rawQuery: 'kesria arjit',
      cleanQuery: 'kesria arjit',
    });
    expect(kesariyaGround.grounded).toBe(true);

    expect(
      isQualifiedDetectionWinner({
        title: 'Kesariya',
        artist: 'Pritam, Arijit Singh',
        album: 'Brahmastra',
        lyricsMatched: false,
        detectedFromMode: 'typo',
        score: 3600,
        sources: new Set(['saavn', 'deezer']),
        rawQuery: 'kesria arjit',
        cleanQuery: 'kesria arjit',
      })
    ).toBe(true);

    expect(areTitleEquivalent('The Spectre', 'spectre')).toBe(true);
    expect(areTitleEquivalent('Bad Boy', 'badboy')).toBe(true);
    expect(areTitleEquivalent('Dilruba', 'dilruba dilnasheen')).toBe(false);

    expect(hasUnrequestedFeatVariant('bad guy (with Justin Bieber)', 'bad guy')).toBe(true);
    expect(hasUnrequestedFeatVariant('bad guy (with Justin Bieber)', 'bad guy justin bieber')).toBe(false);
    expect(hasUnrequestedFeatVariant('Tu Hai Kahan (feat. ZAYN)', 'tu hai kahan')).toBe(true);
    expect(hasUnrequestedFeatVariant('Tu Hai Kahan', 'tu hai kahan')).toBe(false);

    for (const alb of [
      'Reformed',
      'Friendship Day Special',
      'Until the morning 2',
      'Bollywood Through The Years',
      'Chase Da Passion (Remix)',
      'Best song: October 2024',
      'Pyaar Ki Kashti Mein',
    ]) {
      expect(isPlaylistOrCompilationAlbum(alb, 'Artist', 'Song')).toBe(true);
    }
  });

  it('12. Preserves 70s/80s/90s canonical originals over remakes, resolves Hinglish phonetics, and classifies era intent', async () => {
    const {
      detectEraIntent,
      isEraAuthenticArtist,
      matchesCanonicalOriginalArtist,
      matchesCanonicalClassicOriginal,
      REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE,
      cleanNaturalLanguageMusicQueryStrict,
      canonicalClassicTitleKey,
      CANONICAL_CLASSIC_TITLE_ALIASES,
    } = await import('../services/ai/songDetectorGuardrails');

    const era90 = detectEraIntent('tip tip barsa paani 90s original');
    expect(era90.wantsClassicEra).toBe(true);
    expect(era90.wantsOriginalVersion).toBe(true);
    expect(era90.targetDecade).toBe('1990s');

    expect(isEraAuthenticArtist('Kumar Sanu, Alka Yagnik')).toBe(true);
    expect(isEraAuthenticArtist('Backstreet Boys')).toBe(true);
    expect(isEraAuthenticArtist('Tanishk Bagchi, Neha Kakkar')).toBe(false);

    expect(matchesCanonicalOriginalArtist('Tip Tip Barsa Paani', 'Alka Yagnik, Udit Narayan', 'Mohra')).toBe(true);
    expect(matchesCanonicalClassicOriginal('Dilbar', 'Alka Yagnik', 'Sirf Tum')).toBe(true);
    expect(REMAKE_ARTIST_OR_ALBUM_EXCLUSION_RE.test('Dilbar (From "Satyameva Jayate") Tanishk Bagchi')).toBe(true);

    // Hinglish phonetic equivalence & canonical alias normalization
    expect(tokenFuzzySim('tuje', 'tujhe')).toBeGreaterThanOrEqual(0.8);
    expect(CANONICAL_CLASSIC_TITLE_ALIASES[canonicalClassicTitleKey('pehle nasha')]).toBe('pehla nasha');
    expect(cleanNaturalLanguageMusicQueryStrict('find old 90s song pehle nasha')).toContain('pehle nasha');
  });
});


