import { Capacitor } from '@capacitor/core';
import { handleApkStandaloneApi } from './apkStandaloneApi';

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
    if ((host === 'localhost' || host === '127.0.0.1') && !port) {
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
  if ((host === 'localhost' || host === '127.0.0.1') && !port) {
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
  resetRemoteBackendStatus();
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

let fetchBridgeInstalled = false;
const unreachableBaseUrls = new Set<string>();
const reachableBaseUrls = new Set<string>();

export function resetRemoteBackendStatus(): void {
  unreachableBaseUrls.clear();
  reachableBaseUrls.clear();
}

export function isRemoteBackendReachable(): boolean {
  const base = getApiBaseUrl();
  if (!base) return !isNativeMobileRuntime();
  return !unreachableBaseUrls.has(base);
}

export function markRemoteBackendUnreachable(base?: string): void {
  const target = base || getApiBaseUrl();
  if (target) {
    unreachableBaseUrls.add(target);
    reachableBaseUrls.delete(target);
  }
}

export function extractApiPathAndQuery(rawUrl: string): string | null {
  if (!rawUrl) return null;
  if (/^\/api(?:\/|\?|$)/i.test(rawUrl)) {
    return rawUrl;
  }
  const match = rawUrl.match(/^https?:\/\/[^/]+(\/api(?:\/|\?|$).*)$/i);
  return match ? match[1] : null;
}

export function unwrapStreamUrlParam(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) && !trimmed.includes('/api/stream/audio')) {
    return trimmed;
  }
  const qIdx = trimmed.indexOf('?');
  if (qIdx !== -1 && trimmed.includes('/api/stream/audio')) {
    try {
      const params = new URLSearchParams(trimmed.slice(qIdx + 1));
      const inner = params.get('streamUrl') || '';
      if (
        inner &&
        /^https?:\/\//i.test(inner) &&
        !/^https?:\/\/(?:localhost|127\.0\.0\.1)/i.test(inner) &&
        !inner.includes('/api/')
      ) {
        return inner;
      }
    } catch {}
  }
  return '';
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

function combineAbortSignals(primary?: AbortSignal | null, timeoutMs = 3500): AbortSignal | undefined {
  if (typeof AbortController === 'undefined') return primary || undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const cleanup = () => clearTimeout(timer);
  controller.signal.addEventListener('abort', cleanup, { once: true });
  if (primary) {
    if (primary.aborted) {
      cleanup();
      controller.abort();
    } else {
      primary.addEventListener(
        'abort',
        () => {
          cleanup();
          controller.abort();
        },
        { once: true }
      );
    }
  }
  return controller.signal;
}

export function installNativeApiBridge(): void {
  if (typeof window === 'undefined') {
    return;
  }

  // Only intercept fetch when a remote API base is active (Capacitor APK or custom server)
  if (!getApiBaseUrl()) {
    return;
  }

  const currentFetch = window.fetch;
  if (typeof currentFetch !== 'function' || (currentFetch as any).__novaWrapped) {
    return;
  }

  const originalFetch = currentFetch.bind(window);
  const wrappedFetch: typeof window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    let rawUrl = '';
    try {
      if (typeof input === 'string') rawUrl = input;
      else if (input instanceof URL) rawUrl = input.toString();
      else if (typeof Request !== 'undefined' && input instanceof Request) rawUrl = input.url;
    } catch {}

    const apiPath = extractApiPathAndQuery(rawUrl);
    const nativeMode = isNativeMobileRuntime();
    const base = getApiBaseUrl();

    if (nativeMode && apiPath) {
      if (base && unreachableBaseUrls.has(base)) {
        return handleApkStandaloneApi(apiPath, init);
      }

      const resolved = resolveApiUrl(rawUrl);
      const timeoutSignal = combineAbortSignals(init?.signal, 3500);
      const nextInit: RequestInit = timeoutSignal ? { ...init, signal: timeoutSignal } : init || {};

      try {
        const res =
          typeof Request !== 'undefined' && input instanceof Request && resolved !== input.url
            ? await originalFetch(new Request(resolved, input), nextInit)
            : await originalFetch(resolved || input, nextInit);

        // Preserve minimal unit-test mocks returning `{}` without Response properties
        if (res && typeof (res as any).ok === 'undefined') {
          return res;
        }

        const ct = String(res?.headers?.get?.('content-type') || '').toLowerCase();
        const isHtmlAuthOrError = ct.includes('text/html');
        if (res && res.ok && !isHtmlAuthOrError) {
          if (base) reachableBaseUrls.add(base);
          return res;
        }

        // Dead cloud preview (404 / 302 HTML cookie check / 5xx) -> switch to standalone APK engine
        if (res && (res.status === 404 || res.status >= 500 || isHtmlAuthOrError)) {
          markRemoteBackendUnreachable(base);
          return handleApkStandaloneApi(apiPath, init);
        }

        return res;
      } catch (err: any) {
        if (init?.signal?.aborted) {
          throw err;
        }
        markRemoteBackendUnreachable(base);
        return handleApkStandaloneApi(apiPath, init);
      }
    }

    try {
      if (typeof input === 'string') {
        return originalFetch(resolveApiUrl(input), init);
      }
      if (input instanceof URL) {
        return originalFetch(resolveApiUrl(input.toString()), init);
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
  (wrappedFetch as any).__novaWrapped = true;

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc || desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        configurable: true,
        writable: true,
      });
      return;
    }
    if (desc.writable) {
      window.fetch = wrappedFetch;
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
    }
  } catch {
    // Never fail app startup if global fetch cannot be redefined
  }
}
