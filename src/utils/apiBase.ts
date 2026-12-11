import { Capacitor } from '@capacitor/core';

export const DEFAULT_APK_API_BASE =
  'https://ais-pre-3ysxnkdkoqpdcrujv6tol5-942925024992.asia-southeast1.run.app';

export const CUSTOM_API_BASE_STORAGE_KEY = 'novamusic_api_base_url';

export function normalizeBaseUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return trimmed.replace(/\/+$/, '');
}

export function isNativeMobileRuntime(winOverride?: {
  location?: { protocol?: string; hostname?: string; port?: string };
  Capacitor?: { isNativePlatform?: () => boolean };
}): boolean {
  if (winOverride) {
    if (winOverride.Capacitor?.isNativePlatform?.()) return true;
    const proto = winOverride.location?.protocol || '';
    const host = winOverride.location?.hostname || '';
    const port = winOverride.location?.port || '';
    if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') return true;
    if ((host === 'localhost' || host === '127.0.0.1') && port !== '3000' && port !== '5173' && port !== '4173') {
      return true;
    }
    return false;
  }

  try {
    if (typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform()) {
      return true;
    }
  } catch {}

  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol || '';
  const host = window.location?.hostname || '';
  const port = window.location?.port || '';
  if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') return true;
  if ((host === 'localhost' || host === '127.0.0.1') && port !== '3000' && port !== '5173' && port !== '4173') {
    return true;
  }
  return false;
}

export function getCustomApiBaseUrl(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return normalizeBaseUrl(window.localStorage.getItem(CUSTOM_API_BASE_STORAGE_KEY));
    }
  } catch {}
  return '';
}

export function setCustomApiBaseUrl(url: string): string {
  const normalized = normalizeBaseUrl(url);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (normalized) {
        window.localStorage.setItem(CUSTOM_API_BASE_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(CUSTOM_API_BASE_STORAGE_KEY);
      }
    }
  } catch {}
  return normalized;
}

export function getApiBaseUrl(): string {
  const custom = getCustomApiBaseUrl();
  if (custom) return custom;

  const envUrl =
    typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL
      ? normalizeBaseUrl(String((import.meta as any).env.VITE_API_BASE_URL))
      : '';

  if (isNativeMobileRuntime()) {
    return envUrl || DEFAULT_APK_API_BASE;
  }

  return envUrl || '';
}

export function resolveApiUrl(url: string): string {
  if (!url) return url;
  const base = getApiBaseUrl();
  if (!base) return url;

  if (/^\/api(?:\/|\?|$)/i.test(url)) {
    return `${base}${url}`;
  }

  const localMatch = url.match(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/api(?:\/|\?|$).*)$/i);
  if (localMatch && isNativeMobileRuntime()) {
    return `${base}${localMatch[1]}`;
  }

  return url;
}

let fetchBridgeInstalled = false;

export function installNativeApiBridge(): void {
  if (typeof window === 'undefined' || fetchBridgeInstalled) {
    return;
  }

  // Only intercept fetch when a remote API base is active (Capacitor APK or custom server)
  if (!getApiBaseUrl()) {
    return;
  }

  const currentFetch = window.fetch;
  if (typeof currentFetch !== 'function') {
    return;
  }

  const originalFetch = currentFetch.bind(window);
  const wrappedFetch: typeof window.fetch = (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    try {
      if (typeof input === 'string') {
        const resolved = resolveApiUrl(input);
        return originalFetch(resolved, init);
      }
      if (input instanceof URL) {
        const resolved = resolveApiUrl(input.toString());
        return originalFetch(resolved, init);
      }
      if (typeof Request !== 'undefined' && input instanceof Request) {
        const resolved = resolveApiUrl(input.url);
        if (resolved !== input.url) {
          return originalFetch(new Request(resolved, input), init);
        }
      }
    } catch {}
    return originalFetch(input, init);
  };

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc || desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        configurable: true,
        writable: true,
      });
      fetchBridgeInstalled = true;
      return;
    }
    if (desc.writable) {
      window.fetch = wrappedFetch;
      fetchBridgeInstalled = true;
      return;
    }
  } catch {
    // Ignore when window.fetch is non-configurable getter-only
  }

  try {
    const globalDesc = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
    if (!globalDesc || globalDesc.configurable) {
      Object.defineProperty(globalThis, 'fetch', {
        value: wrappedFetch,
        configurable: true,
        writable: true,
      });
      fetchBridgeInstalled = true;
    }
  } catch {
    // Never fail app startup if global fetch cannot be redefined
  }
}
