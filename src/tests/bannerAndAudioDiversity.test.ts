import { describe, it, expect, vi, afterEach } from 'vitest';
import { MatchingEngine } from '../services/api/matchingEngine';
import { isPlaylistOrCompilationAlbum, isCompilationArtworkUrl } from '../utils/artworkHelper';
import { Track } from '../types/music';
import { resolveDirectAudioUrlStandalone } from '../utils/apkStandaloneApi';

function makeTrack(overrides: Partial<Track>): Track {
  return {
    id: overrides.id || 't-1',
    title: overrides.title || 'Untitled',
    artist: overrides.artist || 'Unknown Artist',
    durationSeconds: overrides.durationSeconds ?? 240,
    artworkUrl: overrides.artworkUrl || 'https://c.saavncdn.com/111/Album-2022-500x500.jpg',
    highResArtworkUrl: overrides.highResArtworkUrl || overrides.artworkUrl || 'https://c.saavncdn.com/111/Album-2022-500x500.jpg',
    primarySource: overrides.primarySource || 'saavn',
    availableSources: overrides.availableSources || [],
    playbackType: 'full',
    ...overrides,
  };
}

describe('Banner diversity, knockoff rejection, and composer-vs-singer merging', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects newly discovered knockoff labels, seasonal/decade compilations, and fake remakes', () => {
    const compAlbums = [
      'Winter Diaries',
      'Summer Diaries',
      'Ninetys Love Ballads Collection',
      'One Love One Life',
      'The Ultimate - Hindi Love',
      'Pianoflood Covers',
      'Emeraldwave Sessions',
      'Pyaar Ka Jaadu',
      'Happy Vibes',
      'Battle of Bands International, Episode. 16',
      'Thodi Dhoop Thoda Sukoon',
      'Winter Coffee House',
      'Sukoon & Chai',
    ];
    for (const alb of compAlbums) {
      expect(isPlaylistOrCompilationAlbum(alb, 'Artist', 'Song')).toBe(true);
    }

    expect(
      isCompilationArtworkUrl('https://c.saavncdn.com/999/Winter-Diaries-Hindi-2024-500x500.jpg')
    ).toBe(true);
    expect(
      isCompilationArtworkUrl('https://c.saavncdn.com/999/Ninetys-Love-Ballads-2023-500x500.jpg')
    ).toBe(true);

    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Tum Hi Ho [Piano Special]', 'Dhruv Gandhi', 'Piano Special')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Espresso (On Vacation Version)', 'Glowave', 'Espresso')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Blinding Lights (Hardstyle)', 'HARDAF', 'Blinding Lights')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Set Fire to the Rain (Ambient Version)', 'Zzang', 'Single')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Espresso (Chipmunks Version)', 'Chipmunks', 'Hits')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Pehla Nasha (Low Fidelity)', 'Some Producer', 'Low Fidelity - Single')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Pehla Nasha (DnB Flip)', 'Some Producer', 'DnB Flip')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg("we can't be friends [a cappella]", 'Ariana Grande', 'Single')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('Adele | Set Fire To The Rain ( Reggae Version By Reggaesta )', 'Yara Y. Ahmed', '')
    ).toBe(true);
    expect(
      MatchingEngine.isFakeCompilationOrBootleg('true blue - billie eilish (unrealesed version)', 'lqilah', '')
    ).toBe(true);
  });

  it('merges composer-vs-singer split entries for iconic OST tracks on matching album or artwork', () => {
    const pehlaA = makeTrack({
      id: 'saavn-pn-1',
      title: 'Pehla Nasha',
      artist: 'Udit Narayan, Sadhana Sargam',
      album: 'Jo Jeeta Wohi Sikandar',
      durationSeconds: 291,
      artworkUrl: 'https://c.saavncdn.com/242/Jo-Jeeta-Wohi-Sikandar-Hindi-1992-500x500.jpg',
    });
    const pehlaB = makeTrack({
      id: 'itunes-pn-2',
      title: 'Pehla Nasha (From "Jo Jeeta Wohi Sikandar")',
      artist: 'Jatin-Lalit, Majrooh Sultanpuri',
      album: 'Jo Jeeta Wohi Sikandar (Original Motion Picture Soundtrack)',
      durationSeconds: 292,
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music1/v4/xx/1000x1000bb.jpg',
    });
    expect(MatchingEngine.isSameRecording(pehlaA, pehlaB)).toBe(true);

    const apnaA = makeTrack({
      id: 'saavn-ab-1',
      title: 'Apna Bana Le',
      artist: 'Arijit Singh',
      album: 'Bhediya',
      durationSeconds: 261,
      artworkUrl: 'https://c.saavncdn.com/815/Bhediya-Hindi-2022-500x500.jpg',
    });
    const apnaB = makeTrack({
      id: 'dz-ab-2',
      title: 'Apna Bana Le',
      artist: 'Sachin-Jigar',
      album: 'Bhediya (Original Motion Picture Soundtrack)',
      durationSeconds: 261,
      artworkUrl: 'https://c.saavncdn.com/815/Bhediya-Hindi-2022-500x500.jpg',
    });
    expect(MatchingEngine.isSameRecording(apnaA, apnaB)).toBe(true);

    const apnaSubsetA = makeTrack({
      id: 'saavn-ab-3',
      title: 'Apna Bana Le',
      artist: 'Amitabh Bhattacharya, Sachin-Jigar, Arijit Singh',
      album: 'Pyaar Ka Jaadu',
      releaseDate: '2026-01-01',
      durationSeconds: 261,
    });
    const apnaSubsetB = makeTrack({
      id: 'itunes-ab-4',
      title: 'Apna Bana Le',
      artist: 'Sachin-Jigar, Arijit Singh',
      album: 'Happy Vibes',
      releaseDate: '2023-01-01',
      durationSeconds: 261,
    });
    expect(MatchingEngine.isSameRecording(apnaSubsetA, apnaSubsetB)).toBe(true);

    // Distinct tracks with completely different titles must never merge
    const distinctB = makeTrack({
      id: 'saavn-cm-2',
      title: 'Channa Mereya',
      artist: 'Arijit Singh',
      album: 'Ae Dil Hai Mushkil',
      durationSeconds: 289,
    });
    expect(MatchingEngine.isSameRecording(apnaA, distinctB)).toBe(false);
  });

  it('rejects cover/mismatched fallback audio in standalone APK resolver instead of playing wrong song', async () => {
    const fetchMock = vi.fn(async (input: any) => {
      const url = String(input);
      if (url.includes('jiosaavn.com')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'fake-1',
                title: 'Blinding Lights (Hardstyle Cover)',
                subtitle: 'HARDAF',
                play_count: '120',
                more_info: {
                  duration: '185',
                  album: 'Hardstyle Covers',
                  singers: 'HARDAF',
                  encrypted_media_url: 'https://aac.saavncdn.com/fake/fake_320.mp4',
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('audius.co')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'aud-wrong',
                title: 'The Dream (Unrelated Song)',
                duration: 210,
                user: { name: 'Random Uploader', handle: 'random123' },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('api.deezer.com')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'dz-wrong',
                title: 'Blinding Lights (Piano Cover)',
                duration: 200,
                preview: 'https://cdnt-preview.dzcdn.net/wrong.mp3',
                artist: { name: 'Pianoflood' },
                album: { title: 'Piano Covers', cover_xl: 'https://e-cdns-images.dzcdn.net/images/cover/abc/1000x1000.jpg' },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock as any);

    const resolved = await resolveDirectAudioUrlStandalone({
      title: 'Blinding Lights',
      artist: 'The Weeknd',
    });

    expect(resolved).toBe('');
  });
});
