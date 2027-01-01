import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { notifyNativePlaybackState } from '../utils/nativeSaveFile';
import { buildTrackArtworkCandidates } from '../hooks/useResilientArtwork';
import { handleApkStandaloneApi } from '../utils/apkStandaloneApi';
import { Track } from '../types/music';

describe('APK Standalone Search/Banners, Native Media Notifications & PWA Manifest Compliance', () => {
  const originalWindow = (globalThis as any).window;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    delete (globalThis as any).window;
  });

  afterEach(() => {
    if (originalWindow === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = originalWindow;
    globalThis.fetch = originalFetch;
  });

  it('1. Dispatches full track metadata, artwork, duration, and position to Android MusicPlaybackService', () => {
    const calls: any[] = [];
    (globalThis as any).window = {
      NovaAndroidBridge: {
        updateNativeMediaState: (...args: any[]) => calls.push(args),
      },
    };

    notifyNativePlaybackState(true, 'Tum Hi Ho', 'Arijit Singh', {
      album: 'Aashiqui 2',
      artworkUrl: 'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg',
      durationSeconds: 262.4,
      currentTimeSeconds: 45.2,
      playbackRate: 1.0,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([
      true,
      'Tum Hi Ho',
      'Arijit Singh',
      'Aashiqui 2',
      'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg',
      262400,
      45200,
      1.0,
    ]);
  });

  it('2. Filters compilation covers out of buildTrackArtworkCandidates', () => {
    const track: Track = {
      id: 't-1',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Best Of Bollywood Hits',
      durationSeconds: 262,
      artworkUrl: 'https://c.saavncdn.com/111/best-of-arijit-500x500.jpg',
      highResArtworkUrl: 'https://c.saavncdn.com/111/top-hits-500x500.jpg',
      primarySource: 'saavn',
      availableSources: [],
      playbackType: 'full',
      youtubeVideoId: 'Umqb9KENgmk',
    };
    const candidates = buildTrackArtworkCandidates(track);
    expect(candidates.some((u) => /best-of|top-hits/i.test(u))).toBe(false);
    expect(candidates).toContain('https://i.ytimg.com/vi/Umqb9KENgmk/hqdefault.jpg');
  });

  it('3. Supports /api/artwork/resolve in APK standalone engine and rejects compilation/sequel candidates', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('jiosaavn.com') && url.includes('search.getResults')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'seq2',
                title: '80 LAKH 2',
                subtitle: 'D Naveen',
                image: 'https://c.saavncdn.com/222/80-lakh-2-150x150.jpg',
                more_info: {
                  album: '80 LAKH 2',
                  duration: '195',
                  artistMap: { primary_artists: [{ name: 'D Naveen' }] },
                },
              },
              {
                id: 'comp1',
                title: '80 Lakh',
                subtitle: 'D Naveen',
                image: 'https://c.saavncdn.com/333/haryanvi-top-hits-500x500.jpg',
                more_info: {
                  album: 'Best Of Haryanvi Hits 2025',
                  duration: '205',
                  artistMap: { primary_artists: [{ name: 'D Naveen' }] },
                },
              },
              {
                id: 'orig1',
                title: '80 Lakh',
                subtitle: 'D Naveen',
                image: 'https://c.saavncdn.com/444/80-lakh-studio-150x150.jpg',
                more_info: {
                  album: '80 Lakh',
                  duration: '210',
                  artistMap: { primary_artists: [{ name: 'D Naveen' }] },
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ results: [], data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const res = await handleApkStandaloneApi('/api/artwork/resolve?title=80%20Lakh&artist=D%20Naveen');
    expect(res.ok).toBe(true);
    const data = await res.json();
    expect(data.artworkUrl).toBe('https://c.saavncdn.com/444/80-lakh-studio-500x500.jpg');
  });

  it('4. Ensures Android APK captureInput is false so spacebar typing works natively', () => {
    const cap = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.json'), 'utf8'));
    expect(cap.android?.captureInput).toBe(false);

    const manifestXml = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    expect(manifestXml).toContain('android.permission.POST_NOTIFICATIONS');
    expect(manifestXml).toContain('android:name=".MusicPlaybackService"');
    expect(manifestXml).toContain('android:foregroundServiceType="mediaPlayback"');
  });

  it('5. Validates Web App Manifest complies with PWA checklist (any + separate maskable PNG icons)', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8')
    );
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.icons.some((i: any) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((i: any) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((i: any) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
    expect(manifest.icons.every((i: any) => i.purpose !== 'any maskable')).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/pwa-maskable-512x512.png'))).toBe(true);
  });
});
