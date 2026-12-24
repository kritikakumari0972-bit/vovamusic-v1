import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { audioEqualizerEngine } from '../services/player/audioEqualizerEngine';
import {
  buildTrackArtworkCandidates,
  appendArtworkRetryParam,
} from '../hooks/useResilientArtwork';
import {
  classifyTrackVibe,
  inferTrackLanguage,
  areTracksTasteCompatible,
  isDevotionalTrack,
} from '../utils/vibeClassifier';
import { Track } from '../types/music';

function makeTrack(partial: Partial<Track> & { title: string; artist: string }): Track {
  return {
    id: partial.id || `${partial.title.toLowerCase().replace(/\s+/g, '-')}`,
    durationSeconds: 210,
    artworkUrl: 'https://c.saavncdn.com/000/test_500x500.jpg',
    primarySource: 'saavn',
    playbackType: 'full',
    availableSources: [],
    ...partial,
  };
}

describe('NovaMusic Stability, 1080p HD, Artwork Resilience & Vibe/Interest Radio v2', () => {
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

  it('1. Equalizer keeps warm AudioContext unlocked across unlockFromUserGesture, attachAudioElement swaps, and crossfade detach', () => {
    let closeCalls = 0;
    let resumeCalls = 0;
    let createSourceCalls = 0;

    (globalThis as any).window = {
      AudioContext: class FakeAudioContext {
        state: AudioContextState = 'suspended';
        destination = {};
        createMediaElementSource() {
          createSourceCalls += 1;
          return { connect() {}, disconnect() {} };
        }
        createBiquadFilter() {
          return {
            type: 'peaking',
            frequency: { value: 0 },
            Q: { value: 1 },
            gain: { value: 0, setTargetAtTime() {} },
            connect() {},
            disconnect() {},
          };
        }
        createGain() {
          return {
            gain: { value: 1, setTargetAtTime() {} },
            connect() {},
            disconnect() {},
          };
        }
        createStereoPanner() {
          return {
            pan: { value: 0, setTargetAtTime() {} },
            connect() {},
            disconnect() {},
          };
        }
        createDelay() {
          return {
            delayTime: { value: 0 },
            connect() {},
            disconnect() {},
          };
        }
        createDynamicsCompressor() {
          return {
            threshold: { value: 0, setTargetAtTime() {} },
            knee: { value: 0, setTargetAtTime() {} },
            ratio: { value: 1, setTargetAtTime() {} },
            attack: { value: 0 },
            release: { value: 0 },
            connect() {},
            disconnect() {},
          };
        }
        createAnalyser() {
          return {
            fftSize: 1024,
            frequencyBinCount: 512,
            smoothingTimeConstant: 0.72,
            minDecibels: -90,
            maxDecibels: -12,
            getByteFrequencyData() {},
            getFloatTimeDomainData() {},
            connect() {},
            disconnect() {},
          };
        }
        resume() {
          resumeCalls += 1;
          this.state = 'running';
          return Promise.resolve();
        }
        close() {
          closeCalls += 1;
          this.state = 'closed';
          return Promise.resolve();
        }
      },
    };

    expect(audioEqualizerEngine.unlockFromUserGesture()).toBe(true);
    expect(resumeCalls).toBeGreaterThanOrEqual(1);

    audioEqualizerEngine.setEnabled(true);
    audioEqualizerEngine.applyPreset('bass_boost');

    const audioA = {
      src: '/api/stream/audio?title=SongA',
      currentSrc: '/api/stream/audio?title=SongA',
      crossOrigin: 'anonymous',
    } as unknown as HTMLAudioElement;
    const audioB = {
      src: '/api/stream/audio?title=SongB',
      currentSrc: '/api/stream/audio?title=SongB',
      crossOrigin: 'anonymous',
    } as unknown as HTMLAudioElement;

    audioEqualizerEngine.attachAudioElement(audioA, true);
    expect(audioEqualizerEngine.ensureGraph(false)).toBe(true);
    expect(audioEqualizerEngine.isGraphAttached()).toBe(true);
    expect(createSourceCalls).toBe(1);

    // Crossfade detach & re-attach must keep AudioContext alive (zero close() calls)
    const releaseOld = audioEqualizerEngine.detachCurrentGraphForCrossfade();
    expect(closeCalls).toBe(0);

    audioEqualizerEngine.attachAudioElement(audioB, true);
    expect(audioEqualizerEngine.ensureGraph(false)).toBe(true);
    expect(closeCalls).toBe(0);
    expect(createSourceCalls).toBe(2);
    releaseOld();

    // Closing visualizer/spectrum polling does not tear down or trigger CORS upgrade
    let upgradeCalls = 0;
    audioEqualizerEngine.setCorsUpgradeHandler(() => {
      upgradeCalls += 1;
    });
    const barsOut = new Float32Array(32);
    const spectrum = audioEqualizerEngine.sampleSpectrum(barsOut, 32, true);
    expect(barsOut.length).toBe(32);
    expect(typeof spectrum.overall).toBe('number');
    expect(upgradeCalls).toBe(0);
    audioEqualizerEngine.setCorsUpgradeHandler(null);
  });

  it('2. Builds ordered artwork cascade with override, highRes, and YouTube fallback + clean retry query param', () => {
    const track = makeTrack({
      id: 'yt-test-1',
      title: 'Test Song',
      artist: 'Test Artist',
      customArtworkUrl: 'https://cdn.example.com/custom_500x500.jpg',
      highResArtworkUrl: 'https://c.saavncdn.com/111/high_500x500.jpg',
      artworkUrl: 'https://c.saavncdn.com/111/low_150x150.jpg',
      youtubeVideoId: 'dQw4w9WgXcQ',
    });

    const candidates = buildTrackArtworkCandidates(
      track,
      'https://cdn.example.com/override_500x500.jpg'
    );
    expect(candidates[0]).toBe('https://cdn.example.com/override_500x500.jpg');
    expect(candidates).toContain('https://cdn.example.com/custom_500x500.jpg');
    expect(candidates[candidates.length - 1]).toBe(
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
    );

    expect(appendArtworkRetryParam('https://c.saavncdn.com/a.jpg')).toBe(
      'https://c.saavncdn.com/a.jpg?nm_retry=1'
    );
    expect(appendArtworkRetryParam('https://c.saavncdn.com/a.jpg?size=500')).toBe(
      'https://c.saavncdn.com/a.jpg?size=500&nm_retry=1'
    );
    expect(appendArtworkRetryParam('data:image/svg+xml;utf8,<svg/>')).toBe(
      'data:image/svg+xml;utf8,<svg/>'
    );
  });

  it('3. Classifies all bhajans/kirtans strictly as Devotional and blocks secular Bollywood/Party contamination', () => {
    const devotionalSamples = [
      makeTrack({ title: 'Khatu Wale Shyam', artist: 'Kanhaiya Mittal' }),
      makeTrack({ title: 'Banke Bihari Lal Ki Jai', artist: 'Jaya Kishori' }),
      makeTrack({ title: 'Ram Siya Ram', artist: 'Sachet-Parampara' }),
      makeTrack({ title: 'Mere Mahadev', artist: 'Hansraj Raghuwanshi' }),
      makeTrack({ title: 'Radhe Radhe', artist: 'Chitra Vichitra' }),
    ];

    const bollywoodParty = makeTrack({
      title: 'Kala Chashma',
      artist: 'Badshah, Neha Kakkar',
      genre: 'Party',
      language: 'Hindi',
    });
    const bollywoodRomantic = makeTrack({
      title: 'Kesariya',
      artist: 'Arijit Singh',
      genre: 'Bollywood',
      language: 'Hindi',
    });

    for (const bhajan of devotionalSamples) {
      expect(isDevotionalTrack(bhajan.title, bhajan.artist)).toBe(true);
      expect(classifyTrackVibe(bhajan)).toBe('Devotional');
      expect(areTracksTasteCompatible(bhajan, bollywoodParty)).toBe(false);
      expect(areTracksTasteCompatible(bhajan, bollywoodRomantic)).toBe(false);
      expect(areTracksTasteCompatible(bhajan, devotionalSamples[0])).toBe(true);
    }
  });

  it('4. Infers English language accurately even without backend metadata and isolates from Hindi tracks', () => {
    const englishSamples = [
      makeTrack({ title: 'Dandelions', artist: 'Ruth B.', primarySource: 'deezer' }),
      makeTrack({ title: 'Golden Hour', artist: 'JVKE', primarySource: 'deezer' }),
      makeTrack({ title: 'Sweater Weather', artist: 'The Neighbourhood', primarySource: 'deezer' }),
    ];
    const hindiTrack = makeTrack({
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      language: 'Hindi',
      genre: 'Romantic',
    });

    for (const en of englishSamples) {
      expect(inferTrackLanguage(en)).toBe('english');
      expect(areTracksTasteCompatible(en, hindiTrack)).toBe(false);
    }
    expect(areTracksTasteCompatible(englishSamples[0], englishSamples[1])).toBe(true);
  });

  it('5. Enforces Full HD 1080p YouTube defaults, resilient artwork, and smooth volume sliders in source', () => {
    const root = process.cwd();
    const ytSrc = fs.readFileSync(
      path.resolve(root, 'src/components/player/RealYouTubeVideoPlayer.tsx'),
      'utf8'
    );
    const fullPlayerSrc = fs.readFileSync(
      path.resolve(root, 'src/components/player/FullPlayerModal.tsx'),
      'utf8'
    );
    const miniPlayerSrc = fs.readFileSync(
      path.resolve(root, 'src/components/player/MiniPlayer.tsx'),
      'utf8'
    );

    expect(ytSrc).toContain("vq: 'hd1080'");
    expect(ytSrc).toContain('enforceHighDefQuality');
    expect(fullPlayerSrc).toContain('SmoothVolumeSlider');
    expect(fullPlayerSrc).toContain('useResilientArtwork');
    expect(miniPlayerSrc).toContain('SmoothVolumeSlider');
    expect(miniPlayerSrc).toContain('useResilientArtwork');
  });
});
