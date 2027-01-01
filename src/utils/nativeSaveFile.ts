export interface NovaAndroidBridgeApi {
  isBridgeReady?: () => boolean;
  httpRequestAsync?: (
    requestId: string,
    url: string,
    method: string,
    headersJson: string,
    body: string,
    responseMode: 'utf8' | 'base64'
  ) => void;
  beginFileSave?: (filename: string, mimeType: string) => string;
  appendFileChunk?: (token: string, base64Chunk: string) => boolean;
  finishFileSave?: (token: string) => string;
  cancelFileSave?: (token: string) => void;
  openExternalUrl?: (url: string) => boolean;
  shareText?: (title: string, text: string) => boolean;
  startVoiceSearch?: (lang?: string) => boolean;
  setPlaybackActive?: (playing: boolean, title?: string, artist?: string) => void;
  updateNativeMediaState?: (
    playing: boolean,
    title: string,
    artist: string,
    album: string,
    artworkUrl: string,
    durationMs: number,
    positionMs: number,
    playbackRate: number
  ) => void;
}

declare global {
  interface Window {
    NovaAndroidBridge?: NovaAndroidBridgeApi;
  }
}

function sanitizeSafeFilename(raw: string): string {
  const cleaned = String(raw || 'download')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'download';
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + step));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function hasNativeAndroidBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.NovaAndroidBridge);
}

/**
 * Saves a Blob directly to the device Downloads directory inside Capacitor Android APK
 * (via chunked @JavascriptInterface MediaStore streaming) or via standard `<a download>` on Web.
 */
export async function saveBlobToDevice(
  blob: Blob,
  filename: string,
  mimeType?: string
): Promise<{ saved: boolean; location?: string; via: 'android' | 'browser' }> {
  const safeName = sanitizeSafeFilename(filename);
  const resolvedMime = mimeType || blob.type || 'application/octet-stream';
  const bridge = typeof window !== 'undefined' ? window.NovaAndroidBridge : undefined;

  if (
    bridge &&
    typeof bridge.beginFileSave === 'function' &&
    typeof bridge.appendFileChunk === 'function' &&
    typeof bridge.finishFileSave === 'function'
  ) {
    let token = '';
    try {
      token = bridge.beginFileSave(safeName, resolvedMime);
      if (token) {
        const buffer = await blob.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        // 96KB raw chunks (divisible by 3) so base64 encoding stays compact and fast across WebView IPC
        const chunkBytes = 98304;
        for (let offset = 0; offset < bytes.length; offset += chunkBytes) {
          const chunk = bytes.subarray(offset, Math.min(bytes.length, offset + chunkBytes));
          const ok = bridge.appendFileChunk(token, uint8ArrayToBase64(chunk));
          if (!ok) {
            throw new Error('Failed writing native file chunk');
          }
        }
        const finishRaw = bridge.finishFileSave(token);
        try {
          const parsed = JSON.parse(finishRaw || '{}');
          if (parsed?.ok) {
            return { saved: true, location: parsed.location || `Downloads/${safeName}`, via: 'android' };
          }
        } catch {
          return { saved: true, location: `Downloads/${safeName}`, via: 'android' };
        }
      }
    } catch (err) {
      if (token && typeof bridge.cancelFileSave === 'function') {
        try {
          bridge.cancelFileSave(token);
        } catch {}
      }
      console.warn('Native Android file save fallback to browser link:', err);
    }
  }

  // Standard Web / PWA download flow
  const blobUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = safeName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {}
    }, 10000);
  }
  return { saved: true, via: 'browser' };
}

export function openExternalLink(url: string): boolean {
  const cleanUrl = String(url || '').trim();
  if (!/^https?:\/\//i.test(cleanUrl)) return false;

  const bridge = typeof window !== 'undefined' ? window.NovaAndroidBridge : undefined;
  if (bridge && typeof bridge.openExternalUrl === 'function') {
    try {
      if (bridge.openExternalUrl(cleanUrl)) {
        return true;
      }
    } catch {}
  }

  try {
    const a = document.createElement('a');
    a.href = cleanUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

export async function shareTextNativeOrClipboard(
  title: string,
  text: string
): Promise<'native' | 'clipboard' | 'none'> {
  const bridge = typeof window !== 'undefined' ? window.NovaAndroidBridge : undefined;
  if (bridge && typeof bridge.shareText === 'function') {
    try {
      if (bridge.shareText(title, text)) {
        return 'native';
      }
    } catch {}
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title, text });
      return 'native';
    }
  } catch {}

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'clipboard';
    }
  } catch {}

  return 'none';
}

export function hasNativeVoiceSearch(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.NovaAndroidBridge?.startVoiceSearch === 'function'
  );
}

export function startNativeVoiceRecognition(lang = 'en-IN'): Promise<string> {
  return new Promise((resolve, reject) => {
    const bridge = typeof window !== 'undefined' ? window.NovaAndroidBridge : undefined;
    if (!bridge || typeof bridge.startVoiceSearch !== 'function') {
      reject(new Error('Native voice search unavailable'));
      return;
    }

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('novamusic:native-voice-result', onResult);
      window.removeEventListener('novamusic:native-voice-error', onError);
      window.clearTimeout(timeoutId);
    };

    const onResult = (ev: Event) => {
      if (settled) return;
      settled = true;
      cleanup();
      const transcript = String((ev as CustomEvent)?.detail?.transcript || '').trim();
      if (transcript) resolve(transcript);
      else reject(new Error('No speech recognized'));
    };

    const onError = (ev: Event) => {
      if (settled) return;
      settled = true;
      cleanup();
      const msg = String((ev as CustomEvent)?.detail?.message || 'Voice search cancelled');
      reject(new Error(msg));
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Voice search timed out'));
    }, 30000);

    window.addEventListener('novamusic:native-voice-result', onResult);
    window.addEventListener('novamusic:native-voice-error', onError);

    const started = bridge.startVoiceSearch(lang);
    if (!started) {
      settled = true;
      cleanup();
      reject(new Error('Speech recognizer app is not installed on this device'));
    }
  });
}

export interface NativePlaybackMetadata {
  album?: string;
  artworkUrl?: string;
  durationSeconds?: number;
  currentTimeSeconds?: number;
  playbackRate?: number;
}

export function notifyNativePlaybackState(
  isPlaying: boolean,
  title = '',
  artist = '',
  meta?: NativePlaybackMetadata
): void {
  try {
    const bridge = window.NovaAndroidBridge;
    if (!bridge) return;
    if (typeof bridge.updateNativeMediaState === 'function') {
      const durationMs =
        typeof meta?.durationSeconds === 'number' && isFinite(meta.durationSeconds) && meta.durationSeconds > 0
          ? Math.round(meta.durationSeconds * 1000)
          : 0;
      const positionMs =
        typeof meta?.currentTimeSeconds === 'number' && isFinite(meta.currentTimeSeconds) && meta.currentTimeSeconds >= 0
          ? Math.round(meta.currentTimeSeconds * 1000)
          : 0;
      const rate =
        typeof meta?.playbackRate === 'number' && isFinite(meta.playbackRate) && meta.playbackRate > 0
          ? meta.playbackRate
          : 1;
      bridge.updateNativeMediaState(
        isPlaying,
        title || '',
        artist || '',
        meta?.album || 'NovaMusic',
        meta?.artworkUrl || '',
        durationMs,
        positionMs,
        rate
      );
      return;
    }
    bridge.setPlaybackActive?.(isPlaying, title, artist);
  } catch {}
}
