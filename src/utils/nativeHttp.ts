export interface NativeHttpOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface NativeHttpResponse<T = string> {
  ok: boolean;
  status: number;
  contentType: string;
  data: T;
  error?: string;
}

const DEFAULT_HTTP_TIMEOUT_MS = 15000;

export function hasNativeHttpProxy(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.NovaAndroidBridge;
  if (!bridge || typeof bridge.httpRequestAsync !== 'function') return false;
  if (typeof bridge.isBridgeReady === 'function') {
    try {
      return Boolean(bridge.isBridgeReady());
    } catch {
      return false;
    }
  }
  return true;
}

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0);
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Fallback for Node test environments without atob
  const buf = Buffer.from(base64, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function dispatchNativeHttp(
  url: string,
  responseMode: 'utf8' | 'base64',
  opts: NativeHttpOptions = {}
): Promise<NativeHttpResponse<string>> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const bridge = typeof window !== 'undefined' ? window.NovaAndroidBridge : undefined;
  const sendHttp = bridge?.httpRequestAsync;

  if (!bridge || typeof sendHttp !== 'function') {
    return Promise.resolve({
      ok: false,
      status: 0,
      contentType: 'text/plain',
      data: '',
      error: 'Native HTTP bridge unavailable',
    });
  }

  return new Promise((resolve) => {
    if (opts.signal?.aborted) {
      resolve({
        ok: false,
        status: 0,
        contentType: 'text/plain',
        data: '',
        error: 'Aborted',
      });
      return;
    }

    const requestId = `nh-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    let settled = false;

    const cleanup = () => {
      window.removeEventListener('novamusic:native-http-response', onResponse);
      opts.signal?.removeEventListener('abort', onAbort);
      window.clearTimeout(timerId);
    };

    const finish = (res: NativeHttpResponse<string>) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(res);
    };

    const onResponse = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail || detail.requestId !== requestId) return;
      finish({
        ok: Boolean(detail.ok),
        status: Number(detail.status || 0),
        contentType: String(detail.contentType || 'application/octet-stream'),
        data: typeof detail.data === 'string' ? detail.data : '',
        error: typeof detail.error === 'string' ? detail.error : undefined,
      });
    };

    const onAbort = () => {
      finish({
        ok: false,
        status: 0,
        contentType: 'text/plain',
        data: '',
        error: 'Aborted',
      });
    };

    const timerId = window.setTimeout(() => {
      finish({
        ok: false,
        status: 408,
        contentType: 'text/plain',
        data: '',
        error: 'Request timed out',
      });
    }, timeoutMs);

    window.addEventListener('novamusic:native-http-response', onResponse);
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    try {
      sendHttp.call(
        bridge,
        requestId,
        url,
        opts.method || 'GET',
        JSON.stringify(opts.headers || {}),
        opts.body || '',
        responseMode
      );
    } catch (err: any) {
      finish({
        ok: false,
        status: 0,
        contentType: 'text/plain',
        data: '',
        error: err?.message || 'Native bridge invocation failed',
      });
    }
  });
}

export async function nativeHttpText(
  url: string,
  opts: NativeHttpOptions = {}
): Promise<NativeHttpResponse<string>> {
  if (hasNativeHttpProxy()) {
    return dispatchNativeHttp(url, 'utf8', opts);
  }

  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.headers,
      body: opts.body,
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get('content-type') || 'text/plain',
      data: text,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      contentType: 'text/plain',
      data: '',
      error: err?.message || 'Fetch error',
    };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export async function nativeHttpJson<T = any>(
  url: string,
  opts: NativeHttpOptions = {}
): Promise<T | null> {
  const res = await nativeHttpText(url, opts);
  if (!res.ok || !res.data) return null;
  try {
    return JSON.parse(res.data) as T;
  } catch {
    return null;
  }
}

export async function nativeHttpBinary(
  url: string,
  opts: NativeHttpOptions = {}
): Promise<NativeHttpResponse<Uint8Array>> {
  if (hasNativeHttpProxy()) {
    const res = await dispatchNativeHttp(url, 'base64', opts);
    if (!res.ok || !res.data) {
      return {
        ok: false,
        status: res.status,
        contentType: res.contentType,
        data: new Uint8Array(0),
        error: res.error,
      };
    }
    return {
      ok: true,
      status: res.status,
      contentType: res.contentType,
      data: decodeBase64ToUint8Array(res.data),
    };
  }

  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.headers,
      body: opts.body,
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        contentType: res.headers.get('content-type') || 'application/octet-stream',
        data: new Uint8Array(0),
      };
    }
    const ab = await res.arrayBuffer();
    return {
      ok: true,
      status: res.status,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
      data: new Uint8Array(ab),
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      contentType: 'application/octet-stream',
      data: new Uint8Array(0),
      error: err?.message || 'Fetch error',
    };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}
