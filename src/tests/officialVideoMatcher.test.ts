import { describe, it, expect } from 'vitest';
import {
  VERIFIED_OFFICIAL_VIDEOS,
  findVerifiedOfficialVideo,
  isAllowedYouTubeSearchHost,
  isDisallowedVideoTitle,
  isSafeMediaOrLinkUrl,
  isValidYouTubeVideoId,
  parseYouTubeViewCount,
  scoreOfficialVideoCandidate,
} from '../utils/officialVideoMatcher';

describe('officialVideoMatcher validation & security helpers', () => {
  it('validates strict 11-character YouTube video IDs', () => {
    expect(isValidYouTubeVideoId('VAdGW7QDJiU')).toBe(true);
    expect(isValidYouTubeVideoId('-YlmnPh-6rE')).toBe(true);
    expect(isValidYouTubeVideoId('k4yXQkG2s1E')).toBe(true);
    expect(isValidYouTubeVideoId('')).toBe(false);
    expect(isValidYouTubeVideoId('short')).toBe(false);
    expect(isValidYouTubeVideoId('toolongvideoid123')).toBe(false);
    expect(isValidYouTubeVideoId('../../etc/p')).toBe(false);
    expect(isValidYouTubeVideoId('--exec=id  ')).toBe(false);
    expect(isValidYouTubeVideoId('abc def1234')).toBe(false);
    expect(isValidYouTubeVideoId(null)).toBe(false);
  });

  it('blocks unsafe URL schemes and protocol-relative links', () => {
    expect(isSafeMediaOrLinkUrl('https://www.youtube.com/watch?v=BddP6PYo2gs')).toBe(true);
    expect(isSafeMediaOrLinkUrl('blob:https://example.com/1234')).toBe(true);
    expect(isSafeMediaOrLinkUrl('/api/download?type=video')).toBe(true);
    expect(isSafeMediaOrLinkUrl('//evil.example.com/x')).toBe(false);
    expect(isSafeMediaOrLinkUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeMediaOrLinkUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeMediaOrLinkUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeMediaOrLinkUrl('')).toBe(false);
  });

  it('allows only YouTube search hosts on redirects', () => {
    expect(isAllowedYouTubeSearchHost('www.youtube.com')).toBe(true);
    expect(isAllowedYouTubeSearchHost('youtube.com')).toBe(true);
    expect(isAllowedYouTubeSearchHost('m.youtube.com')).toBe(true);
    expect(isAllowedYouTubeSearchHost('music.youtube.com')).toBe(true);
    expect(isAllowedYouTubeSearchHost('youtube.com.evil.test')).toBe(false);
    expect(isAllowedYouTubeSearchHost('127.0.0.1')).toBe(false);
    expect(isAllowedYouTubeSearchHost('169.254.169.254')).toBe(false);
    expect(isAllowedYouTubeSearchHost('localhost')).toBe(false);
  });

  it('parses YouTube view counts accurately', () => {
    expect(parseYouTubeViewCount('692,887,788 views')).toBe(692887788);
    expect(parseYouTubeViewCount('1.2B views')).toBe(1200000000);
    expect(parseYouTubeViewCount('4.5M views')).toBe(4500000);
    expect(parseYouTubeViewCount('326K views')).toBe(326000);
    expect(parseYouTubeViewCount(0)).toBe(0);
    expect(parseYouTubeViewCount('')).toBe(0);
  });
});

describe('VERIFIED_OFFICIAL_VIDEOS registry integrity', () => {
  it('contains only valid 11-char video IDs and populated metadata', () => {
    for (const [key, entry] of Object.entries(VERIFIED_OFFICIAL_VIDEOS)) {
      expect(isValidYouTubeVideoId(entry.videoId), `invalid ID for ${key}`).toBe(true);
      expect(entry.title.trim().length, `empty title for ${key}`).toBeGreaterThan(0);
      expect(entry.channel.trim().length, `empty channel for ${key}`).toBeGreaterThan(0);
      expect(entry.artists.length, `empty artists for ${key}`).toBeGreaterThan(0);
    }
  });

  it('resolves previously broken or swapped songs to their verified official videos', () => {
    expect(findVerifiedOfficialVideo('Chaleya', 'Arijit Singh, Shilpa Rao')?.videoId).toBe('VAdGW7QDJiU');
    expect(findVerifiedOfficialVideo('Proper Patola', 'Diljit Dosanjh, Badshah')?.videoId).toBe('YmXJp4RtBCM');
    expect(findVerifiedOfficialVideo('Kala Chashma', 'Badshah, Neha Kakkar')?.videoId).toBe('k4yXQkG2s1E');
    expect(findVerifiedOfficialVideo('Channa Mereya', 'Arijit Singh, Pritam')?.videoId).toBe('284Ov7ysmfA');
    expect(findVerifiedOfficialVideo('Hawayein', 'Arijit Singh, Pritam')?.videoId).toBe('lBACSadCKaQ');
    expect(findVerifiedOfficialVideo('Jo Tum Mere Ho', 'Anuv Jain')?.videoId).toBe('ilNt2bikxDI');
    expect(findVerifiedOfficialVideo('Sajni', 'Arijit Singh, Ram Sampath')?.videoId).toBe('AFTIVN8rRbI');
    expect(findVerifiedOfficialVideo('Birds of a Feather', 'Billie Eilish')?.videoId).toBe('V9PVRfjEBTI');
    expect(findVerifiedOfficialVideo('Closer', 'The Chainsmokers, Halsey')?.videoId).toBe('0zGcUoRlhmw');
    expect(findVerifiedOfficialVideo('Night Changes', 'One Direction')?.videoId).toBe('syFZfO_wfMQ');
    expect(findVerifiedOfficialVideo('Please Please Please', 'Sabrina Carpenter')?.videoId).toBe('cF1Na4AIecM');
  });

  it('does not collide on generic artist words/surnames or explicit alternate variants', () => {
    expect(findVerifiedOfficialVideo('Stay', 'The Random Band')).toBeNull();
    expect(findVerifiedOfficialVideo('Tum Hi Ho', 'Mika Singh')).toBeNull();
    expect(findVerifiedOfficialVideo('Lover', 'Taylor Swift')).toBeNull();
    expect(findVerifiedOfficialVideo('Kesariya (Slowed + Reverb)', 'Arijit Singh')).toBeNull();
    expect(findVerifiedOfficialVideo('Blinding Lights (Live)', 'The Weeknd')).toBeNull();
  });
});

describe('scoreOfficialVideoCandidate ranking', () => {
  it('picks official artist clean-title upload over hijacked verified-artist & fan re-uploads', () => {
    const official = scoreOfficialVideoCandidate(
      {
        videoId: 'cF1Na4AIecM',
        rawTitle: 'Sabrina Carpenter - Please Please Please',
        channel: 'Sabrina Carpenter',
        isVerifiedArtist: true,
        isVerified: true,
        viewCount: 326_694_130,
        durationSeconds: 263,
      },
      { title: 'Please Please Please', artist: 'Sabrina Carpenter', durationSeconds: 186 }
    );
    const hijacked = scoreOfficialVideoCandidate(
      {
        videoId: 'sxSkFwyEtpA',
        rawTitle: 'Sabrina Carpenter - Please Please Please (Official Video)',
        channel: 'MD Asaduzzaman',
        isVerifiedArtist: true,
        isVerified: true,
        viewCount: 306_165,
        durationSeconds: 214,
      },
      { title: 'Please Please Please', artist: 'Sabrina Carpenter', durationSeconds: 186 }
    );
    const fanClean = scoreOfficialVideoCandidate(
      {
        videoId: 'PYb5VIaK3wA',
        rawTitle: 'Sabrina Carpenter - Please Please Please (Clean Music Video)',
        channel: 'vixie dust',
        viewCount: 120_000,
        durationSeconds: 190,
      },
      { title: 'Please Please Please', artist: 'Sabrina Carpenter', durationSeconds: 186 }
    );
    expect(official.isOfficial).toBe(true);
    expect(official.score).toBeGreaterThan(700);
    expect(hijacked.score).toBe(-1);
    expect(fanClean.score).toBe(-1);
  });

  it('rejects lyrical, audio-only, third-party lyric channels, topic channels, and third-class fan edits', () => {
    expect(isDisallowedVideoTitle('LYRICAL: Tera Ban Jaunga | Kabir Singh', 'Tera Ban Jaunga')).toBe(true);
    expect(isDisallowedVideoTitle('Woh Lamhe - Lyrical Video', 'Woh Lamhe')).toBe(true);
    expect(isDisallowedVideoTitle('Raabta Full Song With Lyrics', 'Raabta')).toBe(true);
    expect(isDisallowedVideoTitle('Melanie Martinez - Play Date (Official Audio)', 'Play Date')).toBe(true);
    expect(isDisallowedVideoTitle('Song Name (Slowed + Reverb)', 'Song Name')).toBe(true);
    expect(isDisallowedVideoTitle('Song Name WhatsApp Status #shorts', 'Song Name')).toBe(true);
    expect(isDisallowedVideoTitle('Song Name 8D Audio', 'Song Name')).toBe(true);
    expect(isDisallowedVideoTitle('Song Name (Live at Wembley)', 'Song Name')).toBe(true);
    // Allowed when explicitly requested in target title
    expect(isDisallowedVideoTitle('Song Name (Live at Wembley)', 'Song Name (Live)')).toBe(false);

    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'CKI8iQTgZKU',
          rawTitle: 'Arctic Monkeys - 505',
          channel: 'Pizza Music',
          isVerified: true,
          viewCount: 30_561_129,
          durationSeconds: 252,
        },
        { title: '505', artist: 'Arctic Monkeys', durationSeconds: 253 }
      ).score
    ).toBe(-1);

    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'I3IcQsfC7jA',
          rawTitle: 'One Direction - Night Changes (Lyrics)',
          channel: '7clouds',
          isVerified: true,
          viewCount: 11_558_348,
          durationSeconds: 227,
        },
        { title: 'Night Changes', artist: 'One Direction' }
      ).score
    ).toBe(-1);

    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'abcdefghijk',
          rawTitle: '505',
          channel: 'Arctic Monkeys - Topic',
          viewCount: 50_000_000,
          durationSeconds: 253,
        },
        { title: '505', artist: 'Arctic Monkeys' }
      ).score
    ).toBe(-1);
  });

  it('normalizes stylized Unicode titles and handles doubled-letter Hindi spelling differences', () => {
    const kala = scoreOfficialVideoCandidate(
      {
        videoId: 'k4yXQkG2s1E',
        rawTitle: '𝐊𝐚𝐥𝐚 𝐂𝐡𝐚𝐬𝐡𝐦𝐚 | Baar Baar Dekho | Badshah, Neha Kakkar',
        channel: 'Zee Music Company',
        isVerified: true,
        viewCount: 1_100_000_000,
        durationSeconds: 185,
      },
      { title: 'Kala Chashma', artist: 'Badshah, Neha Kakkar', album: 'Baar Baar Dekho' }
    );
    expect(kala.isOfficial).toBe(true);
    expect(kala.score).toBeGreaterThan(700);

    const suroor = scoreOfficialVideoCandidate(
      {
        videoId: 'LoXSy9Y7L4c',
        rawTitle: 'Tera Surroor (Song): Himesh Reshammiya | Aap Kaa Surroor',
        channel: 'Pop Chartbusters',
        isVerified: true,
        viewCount: 1_622_332,
        durationSeconds: 252,
      },
      { title: 'Teraa Suroor', artist: 'Himesh Reshammiya' }
    );
    expect(suroor.isOfficial).toBe(true);
    expect(suroor.score).toBeGreaterThan(500);
  });

  it('handles festival uploads, lyrical typos, movie-name pipe suffixes, and merged remastered art tracks', () => {
    expect(isDisallowedVideoTitle('Tum Se Hi Lyrcial | Jab We Met | Mohit Chauhan', 'Tum Se Hi')).toBe(true);
    expect(isDisallowedVideoTitle('Arctic Monkeys - 505 (Reading Festival 2022)', '505')).toBe(true);
    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'qU9mHegkTc4',
          rawTitle: 'Arctic Monkeys - 505',
          channel: 'BBC Music',
          isVerified: true,
          viewCount: 8_500_000,
          durationSeconds: 260,
        },
        { title: '505', artist: 'Arctic Monkeys' }
      ).score
    ).toBe(-1);

    // Different song whose movie/album after the pipe matches the requested song title
    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'xyz12345678',
          rawTitle: 'BEKHUDI Full Video Song | TERAA SURROOR | Himesh Reshammiya',
          channel: 'T-Series',
          isVerified: true,
          viewCount: 45_000_000,
          durationSeconds: 270,
        },
        { title: 'Teraa Suroor', artist: 'Himesh Reshammiya' }
      ).score
    ).toBe(-1);

    // Different song sharing one word before the pipe and the album title after the pipe or after "Full Video Song"
    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'DULrvDVqyXI',
          rawTitle: 'Naam Hai Tera Tera Feat. Deepika Padukone Full Video Song Aap Kaa Surroor | Himesh Reshammiya',
          channel: 'Pop Chartbusters',
          isVerified: true,
          viewCount: 80_000_000,
          durationSeconds: 290,
        },
        { title: 'Teraa Suroor', artist: 'Himesh Reshammiya' }
      ).score
    ).toBe(-1);
    expect(
      scoreOfficialVideoCandidate(
        {
          videoId: 'abc12345678',
          rawTitle: 'Tera Chehra | Teraa Suroor | Himesh Reshammiya',
          channel: 'T-Series',
          isVerified: true,
          viewCount: 20_000_000,
          durationSeconds: 250,
        },
        { title: 'Teraa Suroor', artist: 'Himesh Reshammiya' }
      ).score
    ).toBe(-1);

    // Repeated artist prefix official MV beats remastered audio/topic upload
    const officialMv = scoreOfficialVideoCandidate(
      {
        videoId: 'A_MjCqQoLLA',
        rawTitle: 'The Beatles - The Beatles - Hey Jude (Official Music Video)',
        channel: 'The Beatles',
        isVerifiedArtist: true,
        isVerified: true,
        viewCount: 400_000_000,
        durationSeconds: 490,
      },
      { title: 'Hey Jude', artist: 'The Beatles' }
    );
    const remastered = scoreOfficialVideoCandidate(
      {
        videoId: 'mQER0A0ej0M',
        rawTitle: 'Hey Jude (Remastered 2015)',
        channel: 'The Beatles',
        isVerifiedArtist: true,
        isVerified: true,
        viewCount: 180_000_000,
        durationSeconds: 426,
      },
      { title: 'Hey Jude', artist: 'The Beatles' }
    );
    const mergedTopic = scoreOfficialVideoCandidate(
      {
        videoId: 'mQER0A0ej0M',
        rawTitle: 'Hey Jude (Remastered 2015)',
        channel: 'The Beatles',
        isVerifiedArtist: true,
        isVerified: true,
        isTopic: true,
        viewCount: 180_000_000,
        durationSeconds: 426,
      },
      { title: 'Hey Jude', artist: 'The Beatles' }
    );
    expect(officialMv.score).toBeGreaterThan(remastered.score);
    expect(officialMv.score).toBeGreaterThan(600);
    expect(mergedTopic.score).toBe(-1);
  });
});
