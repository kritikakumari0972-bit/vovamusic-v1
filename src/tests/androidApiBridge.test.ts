import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_APK_API_BASE,
  CUSTOM_API_BASE_STORAGE_KEY,
  normalizeBaseUrl,
  isNativeMobileRuntime,
  getApiBaseUrl,
  setCustomApiBaseUrl,
  resolveApiUrl,
  installNativeApiBridge,
} from '../utils/apiBase';

describe('Android APK Capacitor API Bridge & URL Routing', () => {
  const originalWindow = (globalThis as any).window;

  beforeEach(() => {
    delete (globalThis as any).window;
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  });

  it('1. Normalizes base URLs safely and rejects unsafe schemes', () => {
    expect(normalizeBaseUrl('https://music.example.com///')).toBe('https://music.example.com');
    expect(normalizeBaseUrl('http://192.168.1.50:3000/')).toBe('http://192.168.1.50:3000');
    expect(normalizeBaseUrl('javascript:alert(1)')).toBe('');
    expect(normalizeBaseUrl('   ')).toBe('');
  });

  it('2. Detects Capacitor native & WebView runtimes while preserving desktop dev/web port 3000', () => {
    expect(
      isNativeMobileRuntime({
        location: { protocol: 'http:', hostname: 'localhost', port: '3000' },
      })
    ).toBe(false);

    expect(
      isNativeMobileRuntime({
        location: { protocol: 'https:', hostname: 'ais-dev-demo.run.app', port: '' },
      })
    ).toBe(false);

    expect(
      isNativeMobileRuntime({
        location: { protocol: 'https:', hostname: 'localhost', port: '' },
      })
    ).toBe(true);

    expect(
      isNativeMobileRuntime({
        location: { protocol: 'capacitor:', hostname: 'localhost', port: '' },
      })
    ).toBe(true);

    expect(
      isNativeMobileRuntime({
        location: { protocol: 'https:', hostname: 'localhost', port: '' },
        Capacitor: { isNativePlatform: () => true },
      })
    ).toBe(true);
  });

  it('3. Routes /api/* requests to cloud backend inside Capacitor Android WebView', () => {
    const store = new Map<string, string>();
    (globalThis as any).window = {
      location: { protocol: 'https:', hostname: 'localhost', port: '' },
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };

    expect(getApiBaseUrl()).toBe(DEFAULT_APK_API_BASE);
    expect(resolveApiUrl('/api/home/feed')).toBe(`${DEFAULT_APK_API_BASE}/api/home/feed`);
    expect(resolveApiUrl('/api/stream/audio?title=Starboy')).toBe(
      `${DEFAULT_APK_API_BASE}/api/stream/audio?title=Starboy`
    );
    expect(resolveApiUrl('https://localhost/api/ai/music-detect')).toBe(
      `${DEFAULT_APK_API_BASE}/api/ai/music-detect`
    );
    expect(resolveApiUrl('blob:https://localhost/abc-123')).toBe('blob:https://localhost/abc-123');
    expect(resolveApiUrl('https://itunes.apple.com/search?term=test')).toBe(
      'https://itunes.apple.com/search?term=test'
    );

    // Custom server override in Settings works live
    setCustomApiBaseUrl('http://192.168.1.25:3000/');
    expect(store.get(CUSTOM_API_BASE_STORAGE_KEY)).toBe('http://192.168.1.25:3000');
    expect(resolveApiUrl('/api/search/comprehensive?q=test')).toBe(
      'http://192.168.1.25:3000/api/search/comprehensive?q=test'
    );
  });

  it('4. Keeps relative /api/* paths on web port 3000', () => {
    (globalThis as any).window = {
      location: { protocol: 'http:', hostname: 'localhost', port: '3000' },
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
    };

    expect(getApiBaseUrl()).toBe('');
    expect(resolveApiUrl('/api/home/feed')).toBe('/api/home/feed');
    expect(resolveApiUrl('/api/stream/video?videoId=123')).toBe('/api/stream/video?videoId=123');
  });

  it('5. Safely handles getter-only window.fetch without throwing TypeError', async () => {
    const calledUrls: string[] = [];
    const mockFetch = async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return {} as Response;
    };

    const webWin: any = {
      location: { protocol: 'https:', hostname: 'ais-dev-demo.run.app', port: '' },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    };
    Object.defineProperty(webWin, 'fetch', {
      get: () => mockFetch,
      configurable: false,
    });
    (globalThis as any).window = webWin;
    expect(() => installNativeApiBridge()).not.toThrow();
    expect(webWin.fetch).toBe(mockFetch);

    // Native Capacitor runtime with configurable getter-only window.fetch replaces via defineProperty cleanly
    const nativeWin: any = {
      location: { protocol: 'https:', hostname: 'localhost', port: '' },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    };
    Object.defineProperty(nativeWin, 'fetch', {
      get: () => mockFetch,
      configurable: true,
    });
    (globalThis as any).window = nativeWin;
    expect(() => installNativeApiBridge()).not.toThrow();
    await nativeWin.fetch('/api/home/feed');
    expect(calledUrls[0]).toBe(`${DEFAULT_APK_API_BASE}/api/home/feed`);
  });
});
