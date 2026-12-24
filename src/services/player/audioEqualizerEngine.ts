export type EqPresetId =
  | 'flat'
  | 'hifi'
  | 'bass_boost'
  | 'treble_boost'
  | 'vocal'
  | 'classical'
  | 'rock'
  | 'pop'
  | 'jazz'
  | 'electronic'
  | 'acoustic'
  | 'late_night'
  | 'custom';

export type EqBandCount = 5 | 8 | 10;

export type DeviceAudioProfileId =
  | 'none'
  | 'studio_monitors'
  | 'over_ear'
  | 'iem'
  | 'car_audio'
  | 'phone_speaker';

export interface EqBandMeta {
  index: number;
  freq: number;
  label: string;
  shortLabel: string;
  role: string;
  type: BiquadFilterType;
  q: number;
}

export const EQ_BANDS_5_META: EqBandMeta[] = [
  { index: 0, freq: 60, label: '60 Hz', shortLabel: '60', role: 'Sub Bass', type: 'lowshelf', q: 0.707 },
  { index: 1, freq: 230, label: '230 Hz', shortLabel: '230', role: 'Warmth', type: 'peaking', q: 1.1 },
  { index: 2, freq: 910, label: '910 Hz', shortLabel: '910', role: 'Mids', type: 'peaking', q: 1.1 },
  { index: 3, freq: 3600, label: '3.6 kHz', shortLabel: '3.6k', role: 'Presence', type: 'peaking', q: 1.1 },
  { index: 4, freq: 14000, label: '14 kHz', shortLabel: '14k', role: 'Air', type: 'highshelf', q: 0.707 },
];

export const EQ_BANDS_META: EqBandMeta[] = [
  { index: 0, freq: 65, label: '65 Hz', shortLabel: '65', role: 'Sub Bass', type: 'lowshelf', q: 0.707 },
  { index: 1, freq: 170, label: '170 Hz', shortLabel: '170', role: 'Kick Punch', type: 'peaking', q: 1.25 },
  { index: 2, freq: 310, label: '310 Hz', shortLabel: '310', role: 'Warmth', type: 'peaking', q: 1.35 },
  { index: 3, freq: 600, label: '600 Hz', shortLabel: '600', role: 'Low Mid', type: 'peaking', q: 1.35 },
  { index: 4, freq: 1000, label: '1 kHz', shortLabel: '1k', role: 'Vocals', type: 'peaking', q: 1.35 },
  { index: 5, freq: 3000, label: '3 kHz', shortLabel: '3k', role: 'Presence', type: 'peaking', q: 1.3 },
  { index: 6, freq: 6000, label: '6 kHz', shortLabel: '6k', role: 'Detail', type: 'peaking', q: 1.25 },
  { index: 7, freq: 11500, label: '11.5 kHz', shortLabel: '12k', role: 'Air', type: 'highshelf', q: 0.707 },
];

export const EQ_BANDS_10_META: EqBandMeta[] = [
  { index: 0, freq: 31, label: '31 Hz', shortLabel: '31', role: 'Sub', type: 'lowshelf', q: 0.707 },
  { index: 1, freq: 62, label: '62 Hz', shortLabel: '62', role: 'Bass', type: 'peaking', q: 1.4 },
  { index: 2, freq: 125, label: '125 Hz', shortLabel: '125', role: 'Punch', type: 'peaking', q: 1.4 },
  { index: 3, freq: 250, label: '250 Hz', shortLabel: '250', role: 'Body', type: 'peaking', q: 1.4 },
  { index: 4, freq: 500, label: '500 Hz', shortLabel: '500', role: 'Low Mid', type: 'peaking', q: 1.4 },
  { index: 5, freq: 1000, label: '1 kHz', shortLabel: '1k', role: 'Vocals', type: 'peaking', q: 1.4 },
  { index: 6, freq: 2000, label: '2 kHz', shortLabel: '2k', role: 'Upper Mid', type: 'peaking', q: 1.4 },
  { index: 7, freq: 4000, label: '4 kHz', shortLabel: '4k', role: 'Presence', type: 'peaking', q: 1.4 },
  { index: 8, freq: 8000, label: '8 kHz', shortLabel: '8k', role: 'Brilliance', type: 'peaking', q: 1.4 },
  { index: 9, freq: 16000, label: '16 kHz', shortLabel: '16k', role: 'Air', type: 'highshelf', q: 0.707 },
];

export function getEqBandsMetaForCount(bandCount: EqBandCount): EqBandMeta[] {
  if (bandCount === 5) return EQ_BANDS_5_META;
  if (bandCount === 10) return EQ_BANDS_10_META;
  return EQ_BANDS_META;
}

export const EQ_PRESETS: Record<
  Exclude<EqPresetId, 'custom'>,
  { label: string; description: string; bands: number[] }
> = {
  flat: {
    label: 'Flat',
    description: 'Pure uncolored direct audio output',
    bands: [0, 0, 0, 0, 0, 0, 0, 0],
  },
  hifi: {
    label: 'Hi-Fi',
    description: 'Balanced low-end depth with crisp high-frequency clarity',
    bands: [2, 1, -0.5, 0, 0.5, 1.5, 2, 2.5],
  },
  bass_boost: {
    label: 'Bass Boost',
    description: 'Deep tight sub-bass punch with transparent limiter protection',
    bands: [5.5, 3.5, 0.5, -0.5, 0, 1, 1.5, 1.5],
  },
  treble_boost: {
    label: 'Treble Boost',
    description: 'Sparkling articulation, cymbals, and upper-harmonic air',
    bands: [0, 0, 0, 0, 0.5, 2.5, 4.5, 5.5],
  },
  vocal: {
    label: 'Vocal',
    description: 'Forward crystal-clear vocals without boxy midrange',
    bands: [-1.5, -1, 0, 1.5, 3.5, 3, 1.5, 1],
  },
  classical: {
    label: 'Classical',
    description: 'Wide orchestral staging, natural strings, and concert air',
    bands: [2, 1, 0, 0, 0, 1, 2.5, 3],
  },
  rock: {
    label: 'Rock',
    description: 'Tight drum impact and energetic guitar articulation',
    bands: [3.5, 2.5, 0, -0.5, 1.5, 2.5, 2, 2.5],
  },
  pop: {
    label: 'Pop',
    description: 'Clean studio gloss with snappy kick and present hooks',
    bands: [1.5, 2, 0.5, 0, 1, 2, 1.5, 1],
  },
  jazz: {
    label: 'Jazz',
    description: 'Warm upright bass and expressive brass shimmer',
    bands: [2.5, 1.5, 1, 0.5, 1, 1.5, 2, 1.5],
  },
  electronic: {
    label: 'Electronic',
    description: 'Punchy club low-end with wide shimmering highs',
    bands: [4, 2.5, -0.5, -1, 0.5, 2, 3, 3.5],
  },
  acoustic: {
    label: 'Acoustic',
    description: 'Natural wooden guitar resonance and intimate clarity',
    bands: [1, 1.5, 1, 0.5, 1.5, 2, 1.5, 1],
  },
  late_night: {
    label: 'Late Night',
    description: 'Smooth warm balance for effortless low-volume listening',
    bands: [2.5, 1.5, 0.5, 0.5, 1, -0.5, -1.5, -2],
  },
};

export const DEVICE_AUDIO_PROFILES: Record<
  DeviceAudioProfileId,
  { label: string; description: string; trimOffset8: number[] }
> = {
  none: {
    label: 'Default Output',
    description: 'No headphone or speaker correction curve applied',
    trimOffset8: [0, 0, 0, 0, 0, 0, 0, 0],
  },
  over_ear: {
    label: 'Over-Ear Headphones',
    description: 'Sub-bass extension and airy upper-treble headroom',
    trimOffset8: [1.5, 0.5, -0.5, 0, 0.5, 1, 1.5, 1.5],
  },
  iem: {
    label: 'In-Ear Monitors (IEM)',
    description: 'Tames 3kHz ear-canal resonance for long sessions',
    trimOffset8: [1, 0.5, 0, 0, 0, -1.5, -1, 1],
  },
  studio_monitors: {
    label: 'Studio Reference',
    description: 'Tight neutral transient response with mild room compensation',
    trimOffset8: [0, -0.5, -0.5, 0, 0, 0.5, 0.5, 0.5],
  },
  car_audio: {
    label: 'Car Cabin',
    description: 'Cuts road-noise mud and lifts vocal intelligibility',
    trimOffset8: [2.5, 1, -1.5, -1, 1.5, 2, 1.5, 1],
  },
  phone_speaker: {
    label: 'Mobile Speaker',
    description: 'Protects tiny drivers while boosting clear vocal presence',
    trimOffset8: [-3, -1, 1, 1.5, 2.5, 2, 1, 0],
  },
};

export interface CustomEqProfile {
  id: string;
  name: string;
  bandCount: EqBandCount;
  bands: number[];
  bassBoostDb: number;
  trebleBoostDb: number;
  preampBoost: number;
  createdAt: number;
}

export interface BeatAnalysisSnapshot {
  bass: number;
  mid: number;
  treble: number;
  overall: number;
  beatPulse: number;
  hasLiveSignal: boolean;
  peakDbfs: number;
  isClipping: boolean;
}

export interface AudioOutputDiagnostics {
  sampleRateHz: number;
  baseLatencyMs: number;
  outputLatencyMs: number;
  contextState: AudioContextState | 'uninitialized';
  dspActive: boolean;
  analyserConnected: boolean;
  hasLiveSignal: boolean;
  channelMode: 'stereo' | 'mono';
  virtualSurround: boolean;
  normalizationEnabled: boolean;
  clippingDetected: boolean;
  clippingCount: number;
  peakDbfs: number;
  bandCount: EqBandCount;
  deviceProfile: DeviceAudioProfileId;
}

export interface PersistedEqState {
  enabled: boolean;
  preset: EqPresetId;
  bandCount: EqBandCount;
  bands: number[];
  preampBoost: number;
  bassBoostDb: number;
  trebleBoostDb: number;
  balance: number; // -1 (L) to +1 (R)
  monoMode: boolean;
  normalizationEnabled: boolean;
  replayGainDb: number; // -12 to +12 dB
  virtualSurround: boolean;
  deviceProfile: DeviceAudioProfileId;
  customProfiles: CustomEqProfile[];
}

const EQ_STORAGE_KEY = 'novamusic_eq_state_v5';
const LEGACY_EQ_STORAGE_KEY = 'novamusic_eq_state_v4';
const CANONICAL_BAR_COUNT = 64;

const CORS_ENABLED_AUDIO_HOSTS = [
  'saavncdn.com',
  'dzcdn.net',
  'itunes.apple.com',
  'audius.co',
  'sndcdn.com',
];

export function isCorsCapableAudioUrl(rawUrl: string | null | undefined): boolean {
  const url = String(rawUrl || '').trim();
  if (!url) return false;
  if (/^blob:|^data:/i.test(url)) return true;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.includes('/api/stream/audio')) return true;
  try {
    const parsed = new URL(url);
    if (
      typeof window !== 'undefined' &&
      window.location?.origin &&
      window.location.origin !== 'null' &&
      parsed.origin === window.location.origin
    ) {
      return true;
    }
    const host = parsed.hostname.toLowerCase();
    return CORS_ENABLED_AUDIO_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function clampBandDb(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(-12, Math.min(12, Math.round(val * 2) / 2));
}

function clampBoost(val: number): number {
  if (!Number.isFinite(val)) return 1.0;
  return Math.max(0.5, Math.min(1.5, Math.round(val * 100) / 100));
}

function clampBalance(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(-1, Math.min(1, Math.round(val * 20) / 20));
}

export function resampleBands(sourceBands: number[], targetCount: EqBandCount): number[] {
  if (sourceBands.length === targetCount) {
    return sourceBands.map(clampBandDb);
  }
  const out: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const pos = targetCount > 1 ? (i / (targetCount - 1)) * (sourceBands.length - 1) : 0;
    const lo = Math.floor(pos);
    const hi = Math.min(sourceBands.length - 1, Math.ceil(pos));
    const frac = pos - lo;
    const interpolated = sourceBands[lo] * (1 - frac) + sourceBands[hi] * frac;
    out.push(clampBandDb(interpolated));
  }
  return out;
}

function buildDefaultState(): PersistedEqState {
  return {
    enabled: true,
    preset: 'flat',
    bandCount: 8,
    bands: [...EQ_PRESETS.flat.bands],
    preampBoost: 1.0,
    bassBoostDb: 0,
    trebleBoostDb: 0,
    balance: 0,
    monoMode: false,
    normalizationEnabled: false,
    replayGainDb: 0,
    virtualSurround: false,
    deviceProfile: 'none',
    customProfiles: [],
  };
}

function loadPersistedEqState(): PersistedEqState {
  const def = buildDefaultState();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return def;
    }
    const raw =
      window.localStorage.getItem(EQ_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_EQ_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const rawPreset = parsed?.preset === 'studio' ? 'hifi' : parsed?.preset;
    const validPreset: EqPresetId =
      rawPreset && (rawPreset === 'custom' || rawPreset in EQ_PRESETS) ? rawPreset : 'flat';
    const bandCount: EqBandCount =
      parsed?.bandCount === 5 || parsed?.bandCount === 10 ? parsed.bandCount : 8;

    let bands: number[];
    if (Array.isArray(parsed?.bands) && parsed.bands.length === bandCount) {
      bands = parsed.bands.map((v: unknown) => clampBandDb(Number(v)));
    } else if (validPreset !== 'custom') {
      bands = resampleBands(EQ_PRESETS[validPreset].bands, bandCount);
    } else {
      bands = new Array(bandCount).fill(0);
    }

    const customProfiles: CustomEqProfile[] = Array.isArray(parsed?.customProfiles)
      ? parsed.customProfiles.filter(
          (p: unknown): p is CustomEqProfile =>
            Boolean(p && typeof p === 'object' && typeof (p as CustomEqProfile).name === 'string' && Array.isArray((p as CustomEqProfile).bands))
        )
      : [];

    return {
      enabled: parsed?.enabled !== false,
      preset: validPreset,
      bandCount,
      bands,
      preampBoost: clampBoost(Number(parsed?.preampBoost ?? 1.0)),
      bassBoostDb: clampBandDb(Number(parsed?.bassBoostDb ?? 0)),
      trebleBoostDb: clampBandDb(Number(parsed?.trebleBoostDb ?? 0)),
      balance: clampBalance(Number(parsed?.balance ?? 0)),
      monoMode: Boolean(parsed?.monoMode),
      normalizationEnabled: Boolean(parsed?.normalizationEnabled),
      replayGainDb: clampBandDb(Number(parsed?.replayGainDb ?? 0)),
      virtualSurround: Boolean(parsed?.virtualSurround),
      deviceProfile:
        parsed?.deviceProfile && parsed.deviceProfile in DEVICE_AUDIO_PROFILES
          ? parsed.deviceProfile
          : 'none',
      customProfiles,
    };
  } catch {
    return def;
  }
}

class AudioEqualizerEngine {
  private state: PersistedEqState = loadPersistedEqState();
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private attachedAudio: HTMLAudioElement | null = null;
  private attachedCorsReadable = false;

  private inputTrimNode: GainNode | null = null;
  private subsonicFilter: BiquadFilterNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private bassToneFilter: BiquadFilterNode | null = null;
  private trebleToneFilter: BiquadFilterNode | null = null;
  private pannerNode: StereoPannerNode | null = null;
  private monoMixNode: GainNode | null = null;
  private surroundDelayNode: DelayNode | null = null;
  private surroundWetGain: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private makeupGainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private isFilterChainConnected = false;
  private visualizerConsumerCount = 0;
  private freqBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512));
  private timeDomainBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(1024 * 4));
  private nativeRestoreHandler: ((preservePlayback?: boolean) => void) | null = null;
  private corsUpgradeHandler: (() => void) | null = null;
  private corsUpgradeAttempted = new WeakSet<HTMLAudioElement>();
  private userGestureUnlocked = false;
  private lastResumeAttemptTs = 0;

  private bassEma = 0.08;
  private beatPulse = 0;
  private lastSampleTs = 0;
  private lastFrameComputeTs = 0;
  private clippingCount = 0;
  private lastClippingTs = 0;
  private peakDbfs = -96;

  private lastSnapshot: BeatAnalysisSnapshot = {
    bass: 0,
    mid: 0,
    treble: 0,
    overall: 0,
    beatPulse: 0,
    hasLiveSignal: false,
    peakDbfs: -96,
    isClipping: false,
  };
  private smoothedBars: Float32Array = new Float32Array(CANONICAL_BAR_COUNT);

  getState(): PersistedEqState {
    return {
      ...this.state,
      bands: [...this.state.bands],
      customProfiles: [...this.state.customProfiles],
    };
  }

  getActiveBandsMeta(): EqBandMeta[] {
    return getEqBandsMetaForCount(this.state.bandCount);
  }

  private persist() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {}
  }

  needsActiveDsp(): boolean {
    if (!this.state.enabled) return false;
    if (Math.abs(this.state.preampBoost - 1.0) > 0.01) return true;
    if (Math.abs(this.state.bassBoostDb) > 0.05) return true;
    if (Math.abs(this.state.trebleBoostDb) > 0.05) return true;
    if (Math.abs(this.state.balance) > 0.02) return true;
    if (this.state.monoMode) return true;
    if (this.state.normalizationEnabled) return true;
    if (Math.abs(this.state.replayGainDb) > 0.05) return true;
    if (this.state.virtualSurround) return true;
    if (this.state.deviceProfile !== 'none') return true;
    return this.state.bands.some((db) => Math.abs(db) > 0.05);
  }

  isUsingActiveDsp(): boolean {
    return Boolean(this.sourceNode && this.needsActiveDsp());
  }

  hasVisualizerConsumers(): boolean {
    return this.visualizerConsumerCount > 0;
  }

  isGraphAttached(): boolean {
    return Boolean(this.sourceNode);
  }

  private getOrCreateContext(createIfMissing = true): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state !== 'closed') {
      return this.ctx;
    }
    this.ctx = null;
    if (!createIfMissing) return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx({ latencyHint: 'playback' });
    } catch {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
        return null;
      }
    }
    if (this.ctx.state === 'running') {
      this.userGestureUnlocked = true;
    }
    try {
      this.ctx.onstatechange = () => {
        if (this.ctx?.state === 'running') {
          this.userGestureUnlocked = true;
        }
      };
    } catch {}
    return this.ctx;
  }

  /**
   * Must be invoked synchronously inside pointerdown/keydown/click handlers so
   * Chrome/Safari/SmartBoard WebViews unlock the shared AudioContext once and keep it running.
   */
  unlockFromUserGesture(): boolean {
    this.userGestureUnlocked = true;
    const ctx = this.getOrCreateContext(true);
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            this.userGestureUnlocked = true;
          }
        })
        .catch(() => {});
    }
    return true;
  }

  private canAttachMediaElementSafely(): boolean {
    if (!this.ctx || this.ctx.state === 'closed') return false;
    if (this.ctx.state === 'running' || this.userGestureUnlocked) return true;
    // Allow unit test shims (which run without window.document)
    if (typeof window !== 'undefined' && !window.document) return true;
    return false;
  }

  teardownForNativeFallback() {
    if (this.sourceNode || this.analyser) {
      this.teardownGraphOnly(false);
    }
  }

  shouldAttachWebAudio(): boolean {
    return this.needsActiveDsp() || (this.visualizerConsumerCount > 0 && this.attachedCorsReadable);
  }

  private needsCorsAttributeBeforeAttach(audio: HTMLAudioElement): boolean {
    const rawSrc = (audio.currentSrc || audio.src || '').trim();
    if (!rawSrc || /^blob:|^data:/i.test(rawSrc)) return false;
    return audio.crossOrigin !== 'anonymous';
  }

  private attachOrUpgradeGraph(forAnalysisOnly = false): boolean {
    if (this.sourceNode) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    if (!this.attachedAudio || !this.shouldAttachWebAudio()) return false;
    const rawSrc = (this.attachedAudio.currentSrc || this.attachedAudio.src || '').trim();
    if (!rawSrc) return false;
    if (this.needsCorsAttributeBeforeAttach(this.attachedAudio)) {
      if (
        this.attachedCorsReadable &&
        this.corsUpgradeHandler &&
        !this.corsUpgradeAttempted.has(this.attachedAudio)
      ) {
        this.corsUpgradeAttempted.add(this.attachedAudio);
        this.corsUpgradeHandler();
      }
      return false;
    }
    return this.ensureGraph(forAnalysisOnly || this.visualizerConsumerCount > 0);
  }

  registerVisualizerConsumer(): () => void {
    this.visualizerConsumerCount += 1;
    if (this.attachedCorsReadable && this.attachedAudio) {
      this.attachOrUpgradeGraph(true);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.visualizerConsumerCount = Math.max(0, this.visualizerConsumerCount - 1);
    };
  }

  setNativeRestoreHandler(handler: ((preservePlayback?: boolean) => void) | null) {
    this.nativeRestoreHandler = handler;
  }

  setCorsUpgradeHandler(handler: (() => void) | null) {
    this.corsUpgradeHandler = handler;
  }

  setAttachedCorsReadable(readable: boolean) {
    this.attachedCorsReadable = readable;
    if (readable && this.attachedAudio && !this.sourceNode && this.shouldAttachWebAudio()) {
      this.attachOrUpgradeGraph(this.visualizerConsumerCount > 0);
    }
  }

  attachAudioElement(audio: HTMLAudioElement, corsReadable = false) {
    this.attachedCorsReadable = corsReadable;
    if (this.attachedAudio === audio) return;
    this.attachedAudio = audio;
    if (this.sourceNode) {
      // Keep the warm AudioContext alive across track / element swaps to avoid non-gesture suspend glitches
      this.teardownGraphOnly(false);
    }
  }

  restoreNativeIfFlatOnTrackChange() {
    if (this.sourceNode && !this.needsActiveDsp() && this.visualizerConsumerCount === 0) {
      this.teardownGraphOnly(false);
      if (this.nativeRestoreHandler) {
        this.nativeRestoreHandler(false);
      }
    }
  }

  detachCurrentGraphForCrossfade(): () => void {
    const oldSrc = this.sourceNode;
    const oldNodes: Array<AudioNode | null> = [
      this.inputTrimNode,
      this.subsonicFilter,
      ...this.filters,
      this.bassToneFilter,
      this.trebleToneFilter,
      this.pannerNode,
      this.monoMixNode,
      this.surroundDelayNode,
      this.surroundWetGain,
      this.limiterNode,
      this.makeupGainNode,
      this.analyser,
    ];

    // Keep this.ctx open & unlocked for the incoming deck's MediaElementAudioSourceNode
    this.sourceNode = null;
    this.inputTrimNode = null;
    this.subsonicFilter = null;
    this.filters = [];
    this.bassToneFilter = null;
    this.trebleToneFilter = null;
    this.pannerNode = null;
    this.monoMixNode = null;
    this.surroundDelayNode = null;
    this.surroundWetGain = null;
    this.limiterNode = null;
    this.makeupGainNode = null;
    this.analyser = null;
    this.attachedAudio = null;
    this.isFilterChainConnected = false;

    return () => {
      try {
        oldSrc?.disconnect();
        for (const n of oldNodes) n?.disconnect();
      } catch {}
    };
  }

  private teardownGraphOnly(closeContext = false) {
    try {
      this.sourceNode?.disconnect();
      this.inputTrimNode?.disconnect();
      this.subsonicFilter?.disconnect();
      for (const f of this.filters) f.disconnect();
      this.bassToneFilter?.disconnect();
      this.trebleToneFilter?.disconnect();
      this.pannerNode?.disconnect();
      this.monoMixNode?.disconnect();
      this.surroundDelayNode?.disconnect();
      this.surroundWetGain?.disconnect();
      this.limiterNode?.disconnect();
      this.makeupGainNode?.disconnect();
      this.analyser?.disconnect();
    } catch {}
    if (closeContext && this.ctx) {
      try {
        void this.ctx.close();
      } catch {}
      this.ctx = null;
      this.userGestureUnlocked = false;
    }
    this.sourceNode = null;
    this.inputTrimNode = null;
    this.subsonicFilter = null;
    this.filters = [];
    this.bassToneFilter = null;
    this.trebleToneFilter = null;
    this.pannerNode = null;
    this.monoMixNode = null;
    this.surroundDelayNode = null;
    this.surroundWetGain = null;
    this.limiterNode = null;
    this.makeupGainNode = null;
    this.analyser = null;
    this.isFilterChainConnected = false;
  }

  private rebuildEqFilterNodes() {
    if (!this.ctx) return;
    const wasConnected = this.isFilterChainConnected;
    if (wasConnected) {
      try {
        this.subsonicFilter?.disconnect();
        for (const f of this.filters) f.disconnect();
      } catch {}
      this.isFilterChainConnected = false;
    }
    const meta = getEqBandsMetaForCount(this.state.bandCount);
    this.filters = meta.map((m) => {
      const f = this.ctx!.createBiquadFilter();
      f.type = m.type;
      f.frequency.value = m.freq;
      f.Q.value = m.q;
      f.gain.value = 0;
      return f;
    });
    this.updateGraphRouting();
  }

  private updateGraphRouting() {
    if (
      !this.sourceNode ||
      !this.analyser ||
      !this.inputTrimNode ||
      !this.subsonicFilter ||
      !this.bassToneFilter ||
      !this.trebleToneFilter ||
      !this.pannerNode ||
      !this.monoMixNode ||
      !this.limiterNode ||
      !this.makeupGainNode ||
      this.filters.length === 0
    ) {
      return;
    }

    const shouldUseFilters = this.needsActiveDsp();
    if (shouldUseFilters === this.isFilterChainConnected) return;

    try {
      this.sourceNode.disconnect();
      this.inputTrimNode.disconnect();
      this.subsonicFilter.disconnect();
      for (const f of this.filters) f.disconnect();
      this.bassToneFilter.disconnect();
      this.trebleToneFilter.disconnect();
      this.pannerNode.disconnect();
      this.monoMixNode.disconnect();
      this.surroundDelayNode?.disconnect();
      this.surroundWetGain?.disconnect();
      this.limiterNode.disconnect();
      this.makeupGainNode.disconnect();

      if (shouldUseFilters) {
        this.sourceNode.connect(this.inputTrimNode);
        this.inputTrimNode.connect(this.subsonicFilter);
        let prevNode: AudioNode = this.subsonicFilter;
        for (const filter of this.filters) {
          prevNode.connect(filter);
          prevNode = filter;
        }
        prevNode.connect(this.bassToneFilter);
        this.bassToneFilter.connect(this.trebleToneFilter);
        this.trebleToneFilter.connect(this.pannerNode);
        this.pannerNode.connect(this.monoMixNode);
        this.monoMixNode.connect(this.limiterNode);

        if (this.surroundDelayNode && this.surroundWetGain) {
          this.pannerNode.connect(this.surroundDelayNode);
          this.surroundDelayNode.connect(this.surroundWetGain);
          this.surroundWetGain.connect(this.limiterNode);
        }

        this.limiterNode.connect(this.makeupGainNode);
        this.makeupGainNode.connect(this.analyser);
      } else {
        // Pure transparent pass-through for AnalyserNode FFT without modifying waveform
        this.sourceNode.connect(this.analyser);
      }

      this.isFilterChainConnected = shouldUseFilters;
    } catch (err) {
      console.warn('Audio routing switch failed:', err);
    }
  }

  ensureGraph(forAnalysisOnly = false): boolean {
    if (typeof window === 'undefined') return false;

    const allowAnalysisAttach =
      forAnalysisOnly && this.attachedCorsReadable && this.visualizerConsumerCount > 0;
    if (!this.sourceNode && !this.needsActiveDsp() && !allowAnalysisAttach) {
      return false;
    }

    // Never attach MediaElementAudioSourceNode without a loaded source or without CORS on HTTP(S)/relative URLs
    // (even same-origin /api/stream/audio can 302-redirect to a CDN and become tainted/silent without crossOrigin="anonymous")
    if (!this.sourceNode && this.attachedAudio) {
      const elSrc = (this.attachedAudio.currentSrc || this.attachedAudio.src || '').trim();
      if (!elSrc) return false;
      if (this.needsCorsAttributeBeforeAttach(this.attachedAudio)) {
        return false;
      }
      if (!this.attachedCorsReadable && !/^blob:|^data:/i.test(elSrc)) {
        return false;
      }
    }

    if (!this.getOrCreateContext(true)) {
      return false;
    }

    if (this.attachedAudio && !this.sourceNode && this.ctx) {
      // Never route playing <audio> into a suspended, un-gestured AudioContext
      if (!this.canAttachMediaElementSafely()) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return false;
      }
      try {
        const src = this.ctx.createMediaElementSource(this.attachedAudio);
        const inputTrim = this.ctx.createGain();
        inputTrim.gain.value = 1.0;

        const subsonic = this.ctx.createBiquadFilter();
        subsonic.type = 'highpass';
        subsonic.frequency.value = 28;
        subsonic.Q.value = 0.707;

        const meta = getEqBandsMetaForCount(this.state.bandCount);
        const filters = meta.map((m) => {
          const filter = this.ctx!.createBiquadFilter();
          filter.type = m.type;
          filter.frequency.value = m.freq;
          filter.Q.value = m.q;
          filter.gain.value = 0;
          return filter;
        });

        const bassTone = this.ctx.createBiquadFilter();
        bassTone.type = 'lowshelf';
        bassTone.frequency.value = 95;
        bassTone.gain.value = 0;

        const trebleTone = this.ctx.createBiquadFilter();
        trebleTone.type = 'highshelf';
        trebleTone.frequency.value = 8500;
        trebleTone.gain.value = 0;

        const panner = this.ctx.createStereoPanner();
        panner.pan.value = 0;

        const monoMix = this.ctx.createGain();
        monoMix.gain.value = 1.0;

        const surroundDelay = this.ctx.createDelay(0.1);
        surroundDelay.delayTime.value = 0.014;
        const surroundWet = this.ctx.createGain();
        surroundWet.gain.value = 0;

        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = 0;
        limiter.knee.value = 0;
        limiter.ratio.value = 1.0;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;

        const makeupGain = this.ctx.createGain();
        makeupGain.gain.value = 1.0;

        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.72;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -12;

        this.sourceNode = src;
        this.inputTrimNode = inputTrim;
        this.subsonicFilter = subsonic;
        this.filters = filters;
        this.bassToneFilter = bassTone;
        this.trebleToneFilter = trebleTone;
        this.pannerNode = panner;
        this.monoMixNode = monoMix;
        this.surroundDelayNode = surroundDelay;
        this.surroundWetGain = surroundWet;
        this.limiterNode = limiter;
        this.makeupGainNode = makeupGain;
        this.analyser = analyser;
        this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        this.timeDomainBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));

        analyser.connect(this.ctx.destination);

        this.isFilterChainConnected = !this.needsActiveDsp();
        this.updateGraphRouting();
        this.applyParamsToNodes();
      } catch (err) {
        console.warn('WebAudio EQ graph initialization skipped:', err);
        return false;
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    return Boolean(this.ctx && this.analyser);
  }

  resumeIfNeeded() {
    if (this.shouldAttachWebAudio()) {
      this.attachOrUpgradeGraph(this.visualizerConsumerCount > 0);
    } else if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private applyParamsToNodes() {
    if (!this.ctx) return;
    this.updateGraphRouting();

    const now = this.ctx.currentTime;
    const ramp = 0.025;

    const deviceCurve = DEVICE_AUDIO_PROFILES[this.state.deviceProfile]?.trimOffset8 || [0, 0, 0, 0, 0, 0, 0, 0];
    const deviceResampled = resampleBands(deviceCurve, this.state.bandCount);

    const effectiveBands = this.state.bands.map((val, idx) =>
      clampBandDb(val + (deviceResampled[idx] || 0))
    );

    if (this.inputTrimNode && this.makeupGainNode) {
      if (!this.state.enabled || !this.needsActiveDsp()) {
        this.inputTrimNode.gain.setTargetAtTime(1.0, now, ramp);
        this.makeupGainNode.gain.setTargetAtTime(1.0, now, ramp);
      } else {
        const positiveGains = effectiveBands.filter((g) => g > 0);
        const maxPositiveDb = positiveGains.length ? Math.max(...positiveGains) : 0;
        const trimDb = maxPositiveDb > 2.5 ? -(maxPositiveDb - 2.5) * 0.38 : 0;
        const trimLinear = Math.max(0.5, Math.min(1.0, Math.pow(10, trimDb / 20)));
        const replayLinear = Math.pow(10, this.state.replayGainDb / 20);
        const makeupLinear = Math.max(0.4, Math.min(1.8, this.state.preampBoost * replayLinear));

        this.inputTrimNode.gain.setTargetAtTime(trimLinear, now, ramp);
        this.makeupGainNode.gain.setTargetAtTime(makeupLinear, now, ramp);
      }
    }

    this.filters.forEach((filter, idx) => {
      const gainDb = this.state.enabled ? effectiveBands[idx] ?? 0 : 0;
      filter.gain.setTargetAtTime(gainDb, now, ramp);
    });

    if (this.bassToneFilter) {
      this.bassToneFilter.gain.setTargetAtTime(
        this.state.enabled ? this.state.bassBoostDb : 0,
        now,
        ramp
      );
    }

    if (this.trebleToneFilter) {
      this.trebleToneFilter.gain.setTargetAtTime(
        this.state.enabled ? this.state.trebleBoostDb : 0,
        now,
        ramp
      );
    }

    if (this.pannerNode) {
      this.pannerNode.pan.setTargetAtTime(
        this.state.enabled ? this.state.balance : 0,
        now,
        ramp
      );
    }

    if (this.monoMixNode) {
      try {
        if (this.state.enabled && this.state.monoMode) {
          this.monoMixNode.channelCount = 1;
          this.monoMixNode.channelCountMode = 'explicit';
        } else {
          this.monoMixNode.channelCount = 2;
          this.monoMixNode.channelCountMode = 'max';
        }
      } catch {}
    }

    if (this.surroundWetGain) {
      this.surroundWetGain.gain.setTargetAtTime(
        this.state.enabled && this.state.virtualSurround && !this.state.monoMode ? 0.22 : 0,
        now,
        ramp
      );
    }

    if (this.limiterNode) {
      if (this.state.enabled && this.state.normalizationEnabled) {
        this.limiterNode.threshold.setTargetAtTime(-14.0, now, ramp);
        this.limiterNode.ratio.setTargetAtTime(6.0, now, ramp);
        this.limiterNode.knee.setTargetAtTime(12.0, now, ramp);
      } else {
        this.limiterNode.threshold.setTargetAtTime(0, now, ramp);
        this.limiterNode.ratio.setTargetAtTime(1.0, now, ramp);
        this.limiterNode.knee.setTargetAtTime(0, now, ramp);
      }
    }
  }

  private syncGraphAfterParamMutation() {
    this.persist();
    this.unlockFromUserGesture();
    if (this.sourceNode) {
      this.applyParamsToNodes();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    if (this.needsActiveDsp()) {
      if (this.attachOrUpgradeGraph(this.visualizerConsumerCount > 0)) {
        this.applyParamsToNodes();
      }
    }
  }

  setEnabled(enabled: boolean) {
    this.state.enabled = enabled;
    this.syncGraphAfterParamMutation();
  }

  setBandCount(bandCount: EqBandCount) {
    if (this.state.bandCount === bandCount) return;
    const resampled =
      this.state.preset !== 'custom'
        ? resampleBands(EQ_PRESETS[this.state.preset].bands, bandCount)
        : resampleBands(this.state.bands, bandCount);
    this.state.bandCount = bandCount;
    this.state.bands = resampled;
    this.persist();
    if (this.ctx && this.sourceNode) {
      this.rebuildEqFilterNodes();
      this.applyParamsToNodes();
    } else if (this.needsActiveDsp()) {
      if (this.attachOrUpgradeGraph(this.visualizerConsumerCount > 0)) {
        this.applyParamsToNodes();
      }
    }
  }

  setBandGain(bandIndex: number, gainDb: number) {
    if (bandIndex < 0 || bandIndex >= this.state.bandCount) return;
    const nextBands = [...this.state.bands];
    nextBands[bandIndex] = clampBandDb(gainDb);
    this.state.bands = nextBands;
    const allZero = nextBands.every((g) => Math.abs(g) < 0.05);
    this.state.preset = allZero && this.state.preampBoost <= 1.01 ? 'flat' : 'custom';
    this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  applyPreset(presetId: EqPresetId) {
    if (presetId === 'custom') {
      this.state.preset = 'custom';
      this.state.enabled = true;
    } else {
      const def = EQ_PRESETS[presetId];
      if (!def) return;
      this.state.preset = presetId;
      this.state.bands = resampleBands(def.bands, this.state.bandCount);
      if (presetId !== 'flat') {
        this.state.enabled = true;
      }
    }
    this.syncGraphAfterParamMutation();
  }

  setPreampBoost(boost: number) {
    const next = clampBoost(boost);
    this.state.preampBoost = next;
    if (Math.abs(next - 1.0) > 0.01) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setBassBoostDb(db: number) {
    const next = clampBandDb(db);
    this.state.bassBoostDb = next;
    if (Math.abs(next) > 0.05) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setTrebleBoostDb(db: number) {
    const next = clampBandDb(db);
    this.state.trebleBoostDb = next;
    if (Math.abs(next) > 0.05) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setBalance(balance: number) {
    const next = clampBalance(balance);
    this.state.balance = next;
    if (Math.abs(next) > 0.02) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setMonoMode(mono: boolean) {
    this.state.monoMode = mono;
    if (mono) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setNormalizationEnabled(enabled: boolean) {
    this.state.normalizationEnabled = enabled;
    if (enabled) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setReplayGainDb(db: number) {
    const next = clampBandDb(db);
    this.state.replayGainDb = next;
    if (Math.abs(next) > 0.05) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setVirtualSurround(enabled: boolean) {
    this.state.virtualSurround = enabled;
    if (enabled) this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  setDeviceProfile(profileId: DeviceAudioProfileId) {
    this.state.deviceProfile = profileId;
    if (profileId !== 'none') this.state.enabled = true;
    this.syncGraphAfterParamMutation();
  }

  saveCustomProfile(name: string): CustomEqProfile | null {
    const cleanName = name.trim().slice(0, 32);
    if (!cleanName) return null;
    const profile: CustomEqProfile = {
      id: `eq-prof-${Date.now()}`,
      name: cleanName,
      bandCount: this.state.bandCount,
      bands: [...this.state.bands],
      bassBoostDb: this.state.bassBoostDb,
      trebleBoostDb: this.state.trebleBoostDb,
      preampBoost: this.state.preampBoost,
      createdAt: Date.now(),
    };
    this.state.customProfiles = [
      profile,
      ...this.state.customProfiles.filter((p) => p.name.toLowerCase() !== cleanName.toLowerCase()),
    ].slice(0, 20);
    this.persist();
    return profile;
  }

  loadCustomProfile(profileId: string): boolean {
    const found = this.state.customProfiles.find((p) => p.id === profileId);
    if (!found) return false;
    this.state.bandCount = found.bandCount;
    this.state.bands = [...found.bands];
    this.state.bassBoostDb = found.bassBoostDb;
    this.state.trebleBoostDb = found.trebleBoostDb;
    this.state.preampBoost = found.preampBoost;
    this.state.preset = 'custom';
    this.state.enabled = true;
    this.persist();
    if (this.ctx && this.sourceNode) {
      this.rebuildEqFilterNodes();
      this.applyParamsToNodes();
    } else if (this.attachOrUpgradeGraph(this.visualizerConsumerCount > 0)) {
      this.applyParamsToNodes();
    }
    return true;
  }

  deleteCustomProfile(profileId: string) {
    this.state.customProfiles = this.state.customProfiles.filter((p) => p.id !== profileId);
    this.persist();
  }

  reset() {
    this.state.enabled = true;
    this.state.preset = 'flat';
    this.state.bands = new Array(this.state.bandCount).fill(0);
    this.state.preampBoost = 1.0;
    this.state.bassBoostDb = 0;
    this.state.trebleBoostDb = 0;
    this.state.balance = 0;
    this.state.monoMode = false;
    this.state.normalizationEnabled = false;
    this.state.replayGainDb = 0;
    this.state.virtualSurround = false;
    this.state.deviceProfile = 'none';
    this.clippingCount = 0;
    this.syncGraphAfterParamMutation();
  }

  /**
   * Copies real time-domain PCM waveform samples if live AnalyserNode is running.
   * Returns false when live waveform data is unavailable (never invents fake audio data).
   */
  getTimeDomainSamples(out: Float32Array): boolean {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running' || !this.lastSnapshot.hasLiveSignal) {
      out.fill(0);
      return false;
    }
    if (this.timeDomainBuf.length !== this.analyser.fftSize) {
      this.timeDomainBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    }
    this.analyser.getFloatTimeDomainData(this.timeDomainBuf);
    const len = Math.min(out.length, this.timeDomainBuf.length);
    for (let i = 0; i < len; i++) {
      out[i] = this.timeDomainBuf[i];
    }
    return true;
  }

  /**
   * Computes canonical 64-band FFT/beat snapshot from REAL AnalyserNode audio data.
   * Strict rule: when actual playback audio data is unavailable (paused or non-CORS external embed),
   * hasLiveSignal is false and bars settle cleanly to zero (never fake animated sine waves).
   */
  sampleSpectrum(
    barsOut: Float32Array,
    barCount: number,
    isPlaying: boolean,
    _allowVideoIframeFallback = false,
    freqRange: [number, number] = [50, 15000]
  ): BeatAnalysisSnapshot {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const shouldRecompute = !this.lastFrameComputeTs || now - this.lastFrameComputeTs >= 8;

    if (shouldRecompute) {
      this.lastFrameComputeTs = now;
      const dt = this.lastSampleTs ? Math.min(0.05, (now - this.lastSampleTs) / 1000) : 0.016;
      this.lastSampleTs = now;

      if (!isPlaying) {
        this.beatPulse *= Math.pow(0.05, dt);
        for (let i = 0; i < CANONICAL_BAR_COUNT; i++) {
          const next = (this.smoothedBars[i] ?? 0) * Math.pow(0.04, dt);
          this.smoothedBars[i] = next < 0.004 ? 0 : next;
        }
        this.peakDbfs = -96;
        this.lastSnapshot = {
          bass: 0,
          mid: 0,
          treble: 0,
          overall: 0,
          beatPulse: this.beatPulse < 0.004 ? 0 : this.beatPulse,
          hasLiveSignal: false,
          peakDbfs: -96,
          isClipping: false,
        };
      } else {
        if (
          this.ctx &&
          this.ctx.state === 'suspended' &&
          now - this.lastResumeAttemptTs > 1000
        ) {
          this.lastResumeAttemptTs = now;
          this.ctx.resume().catch(() => {});
        }

        let liveEnergySum = 0;
        let peakLinear = 0;
        if (this.analyser && this.ctx && this.ctx.state === 'running') {
          if (this.freqBins.length !== this.analyser.frequencyBinCount) {
            this.freqBins = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
          }
          this.analyser.getByteFrequencyData(this.freqBins);
          const checkBins = Math.min(96, this.freqBins.length);
          for (let k = 0; k < checkBins; k++) {
            liveEnergySum += this.freqBins[k];
          }
          if (this.timeDomainBuf.length !== this.analyser.fftSize) {
            this.timeDomainBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
          }
          this.analyser.getFloatTimeDomainData(this.timeDomainBuf);
          for (let s = 0; s < this.timeDomainBuf.length; s += 2) {
            const absVal = Math.abs(this.timeDomainBuf[s]);
            if (absVal > peakLinear) peakLinear = absVal;
          }
        }

        const hasLiveSignal = liveEnergySum > 6 || peakLinear > 0.008;

        if (hasLiveSignal && this.analyser && this.ctx) {
          this.peakDbfs = peakLinear > 1e-5 ? Math.max(-96, 20 * Math.log10(peakLinear)) : -96;
          if (peakLinear >= 0.985) {
            this.clippingCount += 1;
            this.lastClippingTs = now;
          }
          const isClipping = now - this.lastClippingTs < 1200;

          const nyquist = this.ctx.sampleRate / 2;
          const binCount = this.freqBins.length;
          const minFreq = Math.max(20, Math.min(8000, freqRange[0]));
          const maxFreq = Math.max(minFreq + 200, Math.min(nyquist * 0.92, freqRange[1]));
          const logMin = Math.log10(minFreq);
          const logMax = Math.log10(maxFreq);

          let bassSum = 0;
          let bassN = 0;
          let midSum = 0;
          let midN = 0;
          let trebleSum = 0;
          let trebleN = 0;

          for (let i = 0; i < CANONICAL_BAR_COUNT; i++) {
            const t0 = i / CANONICAL_BAR_COUNT;
            const t1 = (i + 1) / CANONICAL_BAR_COUNT;
            const f0 = Math.pow(10, logMin + (logMax - logMin) * t0);
            const f1 = Math.pow(10, logMin + (logMax - logMin) * t1);

            const b0 = Math.max(1, Math.floor((f0 / nyquist) * binCount));
            const b1 = Math.min(binCount - 1, Math.max(b0, Math.ceil((f1 / nyquist) * binCount)));

            let peak = 0;
            let avg = 0;
            for (let b = b0; b <= b1; b++) {
              const v = this.freqBins[b] / 255;
              avg += v;
              if (v > peak) peak = v;
            }
            avg /= b1 - b0 + 1;

            const tilt = 0.92 + t0 * 0.34;
            const rawLevel = Math.min(1, Math.pow(avg * 0.58 + peak * 0.42, 1.08) * tilt);

            const prev = this.smoothedBars[i] ?? 0;
            const attack = rawLevel > prev ? Math.min(1, dt * 26) : Math.min(1, dt * 11);
            const smoothed = prev + (rawLevel - prev) * attack;
            this.smoothedBars[i] = smoothed;

            if (t0 < 0.28) {
              bassSum += smoothed;
              bassN++;
            } else if (t0 < 0.68) {
              midSum += smoothed;
              midN++;
            } else {
              trebleSum += smoothed;
              trebleN++;
            }
          }

          const bass = bassN > 0 ? bassSum / bassN : 0;
          const mid = midN > 0 ? midSum / midN : 0;
          const treble = trebleN > 0 ? trebleSum / trebleN : 0;
          const overall = bass * 0.45 + mid * 0.35 + treble * 0.2;

          this.bassEma += (bass - this.bassEma) * Math.min(1, dt * 4.5);
          const kickDelta = bass - this.bassEma * 1.04;
          if (kickDelta > 0.025 && bass > 0.16) {
            this.beatPulse = Math.min(1, Math.max(this.beatPulse, kickDelta * 4.5 + bass * 0.35));
          } else {
            this.beatPulse *= Math.pow(0.08, dt);
          }

          this.lastSnapshot = {
            bass,
            mid,
            treble,
            overall,
            beatPulse: this.beatPulse,
            hasLiveSignal: true,
            peakDbfs: Math.round(this.peakDbfs * 10) / 10,
            isClipping,
          };
        } else {
          // Real live audio data unavailable (muted/external video iframe/non-CORS): settle honestly to 0
          this.beatPulse *= Math.pow(0.04, dt);
          for (let i = 0; i < CANONICAL_BAR_COUNT; i++) {
            const next = (this.smoothedBars[i] ?? 0) * Math.pow(0.04, dt);
            this.smoothedBars[i] = next < 0.004 ? 0 : next;
          }
          this.lastSnapshot = {
            bass: 0,
            mid: 0,
            treble: 0,
            overall: 0,
            beatPulse: 0,
            hasLiveSignal: false,
            peakDbfs: -96,
            isClipping: false,
          };
        }
      }
    }

    for (let i = 0; i < barCount; i++) {
      const start = Math.floor((i / barCount) * CANONICAL_BAR_COUNT);
      const end = Math.max(start + 1, Math.floor(((i + 1) / barCount) * CANONICAL_BAR_COUNT));
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += this.smoothedBars[j] ?? 0;
      }
      barsOut[i] = sum / (end - start);
    }

    return this.lastSnapshot;
  }

  getLastSnapshot(): BeatAnalysisSnapshot {
    return this.lastSnapshot;
  }

  getOutputDiagnostics(): AudioOutputDiagnostics {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ctx = this.ctx;
    return {
      sampleRateHz: ctx?.sampleRate || 44100,
      baseLatencyMs: ctx && 'baseLatency' in ctx ? Math.round((ctx.baseLatency || 0) * 1000) : 0,
      outputLatencyMs:
        ctx && 'outputLatency' in ctx
          ? Math.round(((ctx as AudioContext & { outputLatency?: number }).outputLatency || 0) * 1000)
          : 0,
      contextState: ctx?.state || 'uninitialized',
      dspActive: this.isUsingActiveDsp(),
      analyserConnected: Boolean(this.analyser),
      hasLiveSignal: this.lastSnapshot.hasLiveSignal,
      channelMode: this.state.enabled && this.state.monoMode ? 'mono' : 'stereo',
      virtualSurround: Boolean(this.state.enabled && this.state.virtualSurround && !this.state.monoMode),
      normalizationEnabled: Boolean(this.state.enabled && this.state.normalizationEnabled),
      clippingDetected: now - this.lastClippingTs < 1500,
      clippingCount: this.clippingCount,
      peakDbfs: this.lastSnapshot.peakDbfs,
      bandCount: this.state.bandCount,
      deviceProfile: this.state.deviceProfile,
    };
  }
}

export const audioEqualizerEngine = new AudioEqualizerEngine();
