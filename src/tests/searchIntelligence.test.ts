import { describe, it, expect } from 'vitest';
import {
  BoundedTtlCache,
  containsDevanagari,
  transliterateDevanagariToLatin,
  parseSupportedMusicUrl,
  stripConversationalMusicNoise,
  expandCompoundMusicTokens,
  buildLyricSearchWindows,
  analyzeMusicQuery,
  mergeSearchSuggestions,
  buildMatchReasonLabel,
} from '../services/ai/searchIntelligence';

describe('searchIntelligence', () => {
  it('transliterates Hindi Devanagari titles to searchable Hinglish', () => {
    expect(containsDevanagari('तुम ही हो')).toBe(true);
    expect(containsDevanagari('tum hi ho')).toBe(false);
    expect(transliterateDevanagariToLatin('तुम ही हो')).toBe('tum hi ho');
    expect(transliterateDevanagariToLatin('केसरिया')).toBe('kesariya');
    expect(transliterateDevanagariToLatin('hello world')).toBe('hello world');
  });

  it('parses supported music URLs including embedded share text', () => {
    const sp = parseSupportedMusicUrl(
      'Check this song out! https://open.spotify.com/intl-en/track/0VjIjW4GlUZAMYd2vXMi3b?si=abc123!'
    );
    expect(sp?.platform).toBe('spotify');
    expect(sp?.trackId).toBe('0VjIjW4GlUZAMYd2vXMi3b');
    expect(sp?.sourceName).toBe('Spotify');

    const yt = parseSupportedMusicUrl('https://youtu.be/dQw4w9WgXcQ?t=12');
    expect(yt?.platform).toBe('youtube');
    expect(yt?.videoId).toBe('dQw4w9WgXcQ');

    const ytm = parseSupportedMusicUrl('https://music.youtube.com/watch?v=BddP6PYo2gs');
    expect(ytm?.platform).toBe('youtube_music');
    expect(ytm?.videoId).toBe('BddP6PYo2gs');

    const am = parseSupportedMusicUrl(
      'https://music.apple.com/us/album/blinding-lights/1499378108?i=1499378115'
    );
    expect(am?.platform).toBe('apple_music');
    expect(am?.trackId).toBe('1499378115');
    expect(am?.slugTitle).toBe('blinding lights');

    const dz = parseSupportedMusicUrl('https://www.deezer.com/en/track/908604612');
    expect(dz?.platform).toBe('deezer');
    expect(dz?.trackId).toBe('908604612');

    const sv = parseSupportedMusicUrl('https://www.jiosaavn.com/song/kesariya/NQ8xZ0Z1B1I');
    expect(sv?.platform).toBe('jiosaavn');
    expect(sv?.slugTitle).toBe('kesariya');

    const sc = parseSupportedMusicUrl('https://soundcloud.com/theweeknd/blinding-lights');
    expect(sc?.platform).toBe('soundcloud');
    expect(sc?.slugTitle).toContain('blinding lights');
  });

  it('rejects spoofed, private, credentialed, non-HTTP, and malformed URLs', () => {
    expect(parseSupportedMusicUrl('https://evil-spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b')).toBeNull();
    expect(parseSupportedMusicUrl('https://evil-youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseSupportedMusicUrl('https://spotify.com.evil.org/track/0VjIjW4GlUZAMYd2vXMi3b')).toBeNull();
    expect(parseSupportedMusicUrl('http://127.0.0.1/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseSupportedMusicUrl('http://localhost:3000/track/0VjIjW4GlUZAMYd2vXMi3b')).toBeNull();
    expect(parseSupportedMusicUrl('javascript:alert(1)')).toBeNull();
    expect(parseSupportedMusicUrl('ftp://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b')).toBeNull();
    expect(parseSupportedMusicUrl('https://user:pass@open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b')).toBeNull();
    expect(parseSupportedMusicUrl('https://www.youtube.com/watch?v=short')).toBeNull();
  });

  it('strips conversational Hinglish/English noise and expands compounds', () => {
    expect(stripConversationalMusicNoise('bro please find konsa gaana hai channa mereya')).toBe(
      'channa mereya'
    );
    expect(stripConversationalMusicNoise('please find the song kesariya')).toBe('kesariya');
    expect(stripConversationalMusicNoise('hey bro play the song tum hi ho')).toBe('tum hi ho');
    expect(stripConversationalMusicNoise('what song goes like could you find a way')).toBe(
      'could you find a way'
    );
    expect(stripConversationalMusicNoise('could you find a way to let me down slowly')).toBe(
      'could you find a way to let me down slowly'
    );
    for (const exactTitle of [
      'Play Date',
      'Play With Fire',
      'Play Hard',
      'Hey Ya',
      'Hey Brother',
      'Hey Jude',
      'Please Please Please',
      'Please Forgive Me',
      'Please Dont Go',
      'From The Start',
      'For A Reason',
      'Of All Time',
      'About Damn Time',
      'Song 2',
      'Listen To Your Heart',
      'Tell Me Why',
      'Find Your Love',
      'Search & Rescue',
      'Batao Yaad Hai',
      'Bhai Mere Bhai',
      'Yaar Tera Superstar',
      'Name Of Love',
    ]) {
      expect(stripConversationalMusicNoise(exactTitle)).toBe(exactTitle);
    }
    expect(expandCompoundMusicTokens('tumhiho')).toContain('tum hi ho');
    expect(expandCompoundMusicTokens('blindinglights')).toContain('blinding lights');
    expect(expandCompoundMusicTokens('kesariya')).toEqual([]);
  });

  it('builds overlapping lyric windows and analyzes queries accurately', () => {
    const windows = buildLyricSearchWindows('tu safar mera hai tu hi meri manzil tere bina guzara');
    expect(windows.length).toBeGreaterThanOrEqual(2);
    expect(windows.some((w) => w.includes('safar'))).toBe(true);
    expect(windows.some((w) => w.includes('guzara'))).toBe(true);
    expect(buildLyricSearchWindows('short query')).toEqual([]);

    const analyzed = analyzeMusicQuery('yellow saree rain song');
    expect(analyzed.looksLikeClue).toBe(true);
    expect(analyzed.looksLikeUrl).toBe(false);

    const urlAnalyzed = analyzeMusicQuery('listen https://youtu.be/dQw4w9WgXcQ');
    expect(urlAnalyzed.looksLikeUrl).toBe(true);
    expect(urlAnalyzed.embeddedUrl?.videoId).toBe('dQw4w9WgXcQ');
  });

  it('enforces TTL expiry and LRU eviction in BoundedTtlCache', () => {
    const cache = new BoundedTtlCache<string, number>(2, 5000);
    cache.set('a', 1, 5000, 1000);
    cache.set('b', 2, 5000, 1100);
    // Touch 'a' so 'b' becomes least-recently-used
    expect(cache.get('a', 1200)).toBe(1);
    cache.set('c', 3, 5000, 1300);
    expect(cache.get('b', 1400)).toBeUndefined();
    expect(cache.get('a', 1400)).toBe(1);
    expect(cache.get('c', 1400)).toBe(3);
    // Expires after TTL
    expect(cache.get('a', 7000)).toBeUndefined();
  });

  it('merges suggestions, deduplicates, upgrades missing art, filters junk & loose fuzzy Deezer picks', () => {
    const merged = mergeSearchSuggestions({
      query: 'kesar',
      ytCorrected: 'kesariya',
      ytSuggestions: [
        'kesariya',
        'Kesariya',
        'kesariya whatsapp status',
        'kesariya mp3 download',
        'kesari new episode',
        'kesari serial',
        'kesariya arijit',
      ],
      saavnSongs: [
        { id: '1', title: 'Kesariya', subtitle: 'Brahmastra · Arijit Singh', image: '' },
        { id: '2', title: 'Kesariya', subtitle: 'Duplicate · Arijit Singh', image: 'https://img/real.jpg' },
      ],
      deezerTracks: [
        { id: 'd1', title: 'Les AR', artist: 'Jamaloff', image: 'https://img/d1.jpg' },
      ],
      saavnArtists: [{ id: 'a1', title: 'Arijit Singh', image: 'https://img/a1.jpg' }],
    });
    expect(merged.corrected).toBe('kesariya');
    expect(merged.suggestions.some((s) => /whatsapp status|mp3 download|new episode|serial/i.test(s))).toBe(false);
    expect(merged.suggestions.filter((s) => s.toLowerCase() === 'kesariya').length).toBe(1);
    expect(merged.quickPicks.length).toBe(2);
    expect(merged.quickPicks[0].type).toBe('track');
    expect(merged.quickPicks[0].artworkUrl).toBe('https://img/real.jpg');
    expect(merged.quickPicks.some((p) => p.title === 'Les AR')).toBe(false);
    expect(merged.quickPicks[1].type).toBe('artist');

    expect(buildMatchReasonLabel('lyrics')).toBe('Lyrics match');
    expect(buildMatchReasonLabel('url', 'Spotify')).toBe('From Spotify');
    expect(buildMatchReasonLabel('clue')).toBe('Clue match');
    expect(buildMatchReasonLabel('typo')).toBe('Spell-corrected');
  });
});
