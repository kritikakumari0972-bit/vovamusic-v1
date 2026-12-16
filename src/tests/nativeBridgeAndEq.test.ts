import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { audioEqualizerEngine, isCorsCapableAudioUrl } from '../services/player/audioEqualizerEngine';
import {
  saveBlobToDevice,
  openExternalLink,
  shareTextNativeOrClipboard,
  startNativeVoiceRecognition,
  hasNativeVoiceSearch,
  notifyNativePlaybackState,
} from '../utils/nativeSaveFile';

describe('Audio Equalizer Pass-Through & Native Android APK Bridge', () => {
  const originalWindow = (globalThis as any).window;

  beforeEach(() => {
    audioEqualizerEngine.reset();
    delete (globalThis as any).window;
  });

  afterEach(() => {
    audioEqualizerEngine.reset();
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  });

  it('1. Keeps pure native pass-through (WebAudio detached) in default Flat mode without active visualizers', () => {
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(false);
    expect(audioEqualizerEngine.hasVisualizerConsumers()).toBe(false);
    expect(audioEqualizerEngine.shouldAttachWebAudio()).toBe(false);

    // Turning on DSP attaches WebAudio; resetting detaches it cleanly
    audioEqualizerEngine.setEnabled(true);
    audioEqualizerEngine.setBassBoostDb(4);
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(true);
    expect(audioEqualizerEngine.shouldAttachWebAudio()).toBe(true);

    audioEqualizerEngine.reset();
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(false);
    expect(audioEqualizerEngine.shouldAttachWebAudio()).toBe(false);
  });

  it('2. Tracks visualizer consumers so WebAudio only mounts when a live visualizer canvas is active', () => {
    expect(audioEqualizerEngine.hasVisualizerConsumers()).toBe(false);
    const release = audioEqualizerEngine.registerVisualizerConsumer();
    expect(audioEqualizerEngine.hasVisualizerConsumers()).toBe(true);
    release();
    expect(audioEqualizerEngine.hasVisualizerConsumers()).toBe(false);
  });

  it('3. Saves blobs through chunked NovaAndroidBridge MediaStore IPC when running inside APK', async () => {
    const chunksReceived: string[] = [];
    let finishedToken = '';

    (globalThis as any).window = {
      NovaAndroidBridge: {
        beginFileSave: (name: string, mime: string) => {
          expect(name).toBe('Arijit Singh - Kesariya.mp3');
          expect(mime).toBe('audio/mpeg');
          return 'tok-123';
        },
        appendFileChunk: (token: string, b64: string) => {
          expect(token).toBe('tok-123');
          chunksReceived.push(b64);
          return true;
        },
        finishFileSave: (token: string) => {
          finishedToken = token;
          return JSON.stringify({ ok: true, location: 'Downloads/NovaMusic/Arijit Singh - Kesariya.mp3' });
        },
      },
    };

    const blob = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6])], { type: 'audio/mpeg' });
    const res = await saveBlobToDevice(blob, 'Arijit Singh - Kesariya.mp3', 'audio/mpeg');

    expect(res.saved).toBe(true);
    expect(res.via).toBe('android');
    expect(res.location).toBe('Downloads/NovaMusic/Arijit Singh - Kesariya.mp3');
    expect(finishedToken).toBe('tok-123');
    expect(chunksReceived.length).toBeGreaterThan(0);
  });

  it('4. Delegates voice search, external URLs, native share, and playback wake lock to NovaAndroidBridge', async () => {
    const listeners = new Map<string, Set<(ev: Event) => void>>();
    const externalOpened: string[] = [];
    const playbackCalls: Array<[boolean, string, string]> = [];

    (globalThis as any).window = {
      setTimeout,
      clearTimeout,
      addEventListener: (type: string, fn: (ev: Event) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: Event) => void) => {
        listeners.get(type)?.delete(fn);
      },
      NovaAndroidBridge: {
        openExternalUrl: (u: string) => {
          externalOpened.push(u);
          return true;
        },
        shareText: (title: string, text: string) => Boolean(title && text),
        startVoiceSearch: () => {
          setTimeout(() => {
            listeners.get('novamusic:native-voice-result')?.forEach((fn) =>
              fn({ detail: { transcript: 'tum hi ho' } } as unknown as Event)
            );
          }, 0);
          return true;
        },
        setPlaybackActive: (playing: boolean, title = '', artist = '') => {
          playbackCalls.push([playing, title, artist]);
        },
      },
    };

    expect(hasNativeVoiceSearch()).toBe(true);
    expect(openExternalLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    expect(openExternalLink('javascript:alert(1)')).toBe(false);
    expect(externalOpened).toEqual(['https://www.youtube.com/watch?v=dQw4w9WgXcQ']);

    expect(await shareTextNativeOrClipboard('Song', 'Listen now')).toBe('native');
    expect(await startNativeVoiceRecognition('en-IN')).toBe('tum hi ho');

    notifyNativePlaybackState(true, 'Kesariya', 'Arijit Singh');
    expect(playbackCalls).toEqual([[true, 'Kesariya', 'Arijit Singh']]);
  });

  it('5. Publishes signed Release & Debug APKs via GitHub Releases without hitting Actions artifact quota', () => {
    const workflowPath = path.resolve(process.cwd(), '.github/workflows/build-apk.yml');
    const yml = fs.readFileSync(workflowPath, 'utf8');

    expect(yml).toContain('contents: write');
    expect(yml).toContain('softprops/action-gh-release@v2');
    expect(yml).toContain('build-apks/NovaMusic-release.apk');
    expect(yml).toContain('build-apks/NovaMusic-debug.apk');
    expect(yml).toContain('build-apks/SHA256SUMS.txt');
    expect(yml).toContain("github.event.inputs.upload_workflow_artifact == 'true'");
  });

  it('6. Routes nativeHttpJson and nativeHttpBinary asynchronously via NovaAndroidBridge.httpRequestAsync', async () => {
    const { nativeHttpJson, nativeHttpBinary, hasNativeHttpProxy } = await import('../utils/nativeHttp');
    const listeners = new Map<string, Set<(ev: Event) => void>>();

    (globalThis as any).window = {
      setTimeout,
      clearTimeout,
      addEventListener: (type: string, fn: (ev: Event) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: Event) => void) => {
        listeners.get(type)?.delete(fn);
      },
      NovaAndroidBridge: {
        isBridgeReady: () => true,
        httpRequestAsync: (
          requestId: string,
          _url: string,
          _method: string,
          _headersJson: string,
          _body: string,
          mode: 'utf8' | 'base64'
        ) => {
          setTimeout(() => {
            const payload =
              mode === 'base64'
                ? {
                    requestId,
                    ok: true,
                    status: 200,
                    contentType: 'audio/mp4',
                    encoding: 'base64',
                    data: Buffer.from([1, 2, 3, 4]).toString('base64'),
                  }
                : {
                    requestId,
                    ok: true,
                    status: 200,
                    contentType: 'application/json',
                    encoding: 'utf8',
                    data: JSON.stringify({ results: [{ id: 's1', title: 'Kesariya' }] }),
                  };
            listeners
              .get('novamusic:native-http-response')
              ?.forEach((fn) => fn({ detail: payload } as unknown as Event));
          }, 0);
        },
      },
    };

    expect(hasNativeHttpProxy()).toBe(true);
    const jsonRes = await nativeHttpJson<{ results: Array<{ id: string; title: string }> }>(
      'https://www.jiosaavn.com/api.php'
    );
    expect(jsonRes?.results?.[0]?.title).toBe('Kesariya');

    const binRes = await nativeHttpBinary('https://aac.saavncdn.com/sample_320.mp4');
    expect(binRes.ok).toBe(true);
    expect(binRes.contentType).toBe('audio/mp4');
    expect(Array.from(binRes.data)).toEqual([1, 2, 3, 4]);
  });

  it('7. Identifies CORS-capable audio URLs and rejects empty or unknown third-party origins', () => {
    expect(isCorsCapableAudioUrl('/api/stream/audio?x=1')).toBe(true);
    expect(isCorsCapableAudioUrl('blob:http://localhost/1')).toBe(true);
    expect(isCorsCapableAudioUrl('https://aac.saavncdn.com/a.mp4')).toBe(true);
    expect(isCorsCapableAudioUrl('https://cdnt-preview.dzcdn.net/a.mp3')).toBe(true);
    expect(isCorsCapableAudioUrl('https://audio-ssl.itunes.apple.com/a.m4a')).toBe(true);
    expect(isCorsCapableAudioUrl('')).toBe(false);
    expect(isCorsCapableAudioUrl('https://example.com/a.mp3')).toBe(false);
  });

  it('8. Requests CORS upgrade at most once and never calls createMediaElementSource on a non-CORS audio element', () => {
    let createSourceCalls = 0;
    let upgradeCalls = 0;

    (globalThis as any).window = {
      AudioContext: class FakeAudioContext {
        state = 'running';
        destination = {};
        createMediaElementSource() {
          createSourceCalls += 1;
          return { connect() {}, disconnect() {} };
        }
        createAnalyser() {
          return { connect() {}, disconnect() {}, frequencyBinCount: 512 };
        }
        resume() {
          return Promise.resolve();
        }
        close() {
          return Promise.resolve();
        }
      },
    };

    const fakeAudio = {
      src: '/api/stream/audio?title=Test',
      currentSrc: '/api/stream/audio?title=Test',
      crossOrigin: null,
    } as unknown as HTMLAudioElement;

    let release: (() => void) | null = null;
    try {
      audioEqualizerEngine.setCorsUpgradeHandler(() => {
        upgradeCalls += 1;
      });
      audioEqualizerEngine.attachAudioElement(fakeAudio, true);
      release = audioEqualizerEngine.registerVisualizerConsumer();
      // Re-triggering with the same non-CORS element must not loop upgrades
      audioEqualizerEngine.setAttachedCorsReadable(true);

      expect(upgradeCalls).toBe(1);
      expect(createSourceCalls).toBe(0);
      expect(audioEqualizerEngine.isGraphAttached()).toBe(false);
    } finally {
      release?.();
      audioEqualizerEngine.setCorsUpgradeHandler(null);
      audioEqualizerEngine.teardownForNativeFallback();
    }
  });

  it('9. Auto-enables EQ when choosing a non-flat preset or tone boost while disabled, and disables cleanly', () => {
    audioEqualizerEngine.setEnabled(false);
    expect(audioEqualizerEngine.getState().enabled).toBe(false);

    audioEqualizerEngine.applyPreset('bass_boost');
    expect(audioEqualizerEngine.getState().enabled).toBe(true);
    expect(audioEqualizerEngine.getState().preset).toBe('bass_boost');
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(true);

    audioEqualizerEngine.setEnabled(false);
    expect(audioEqualizerEngine.getState().enabled).toBe(false);
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(false);

    audioEqualizerEngine.setBassBoostDb(3);
    expect(audioEqualizerEngine.getState().enabled).toBe(true);
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(true);

    audioEqualizerEngine.setEnabled(false);
    expect(audioEqualizerEngine.needsActiveDsp()).toBe(false);
  });
});
