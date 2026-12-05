export type EqPresetId =
  | 'flat'
  | 'hifi'
  | 'bass_boost'
  | 'vocal'
  | 'electronic'
  | 'late_night'
  | 'rock'
  | 'custom';

export interface EqBandMeta {
  index: number;
  freq: number;
  label: string;
  shortLabel: string;
  role: string;
  type: BiquadFilterType;
  q: number;
}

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
  vocal: {
    label: 'Vocal Clear',
    description: 'Forward crystal-clear vocals without boxy midrange',
    bands: [-1.5, -1, 0, 1.5, 3.5, 3, 1.5, 1],
  },
  electronic: {
    label: 'Electronic',
    description: 'Punchy club low-end with wide shimmering highs',
    bands: [4, 2.5, -0.5, -1, 0.5, 2, 3, 3.5],
  },
  late_night: {
    label: 'Late Night',
    description: 'Smooth warm balance for effortless low-volume listening',
    bands: [2.5, 1.5, 0.5, 0.5, 1, -0.5, -1.5, -2],
  },
  rock: {
    label: 'Rock',
    description: 'Tight drum impact and energetic guitar articulation',
    bands: [3.5, 2.5, 0, -0.5, 1.5, 2.5, 2, 2.5],
  },
};

export interface BeatAnalysisSnapshot {
  bass: number;
  mid: number;
  treble: number;
  overall: number;
  beatPulse: number;
  hasLiveSignal: boolean;
}

interface PersistedEqState {
  enabled: boolean;
  preset: EqPresetId;
  bands: number[];
  preampBoost: number;
}

const EQ_STORAGE_KEY = 'novamusic_eq_state_v4';
const DEFAULT_BANDS = [...EQ_PRESETS.flat.bands];
const CANONICAL_BAR_COUNT = 64;

function clampBandDb(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(-12, Math.min(12, Math.round(val * 2) / 2));
}

function clampBoost(val: number): number {
  if (!Number.isFinite(val)) return 1.0;
  return Math.max(1.0, Math.min(1.5, Math.round(val * 100) / 100));
}

function loadPersistedEqState(): PersistedEqState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { enabled: true, preset: 'flat', bands: [...DEFAULT_BANDS], preampBoost: 1.0 };
    }
    const raw = window.localStorage.getItem(EQ_STORAGE_KEY);
    if (!raw) {
      return { enabled: true, preset: 'flat', bands: [...DEFAULT_BANDS], preampBoost: 1.0 };
    }
    const parsed = JSON.parse(raw);
    const rawPreset = parsed?.preset === 'studio' ? 'hifi' : parsed?.preset;
    const validPreset: EqPresetId =
      rawPreset && (rawPreset === 'custom' || rawPreset in EQ_PRESETS)
        ? rawPreset
        : 'flat';
    const bands =
      Array.isArray(parsed?.bands) && parsed.bands.length === EQ_BANDS_META.length
        ? parsed.bands.map((v: unknown) => clampBandDb(Number(v)))
        : validPreset !== 'custom'
        ? [...EQ_PRESETS[validPreset].bands]
        : [...DEFAULT_BANDS];
    return {
      enabled: parsed?.enabled !== false,
      preset: validPreset,
      bands,
      preampBoost: clampBoost(Number(parsed?.preampBoost ?? 1.0)),
    };
  } catch {
    return { enabled: true, preset: 'flat', bands: [...DEFAULT_BANDS], preampBoost: 1.0 };
  }
}

class AudioEqualizerEngine {
  private state: PersistedEqState = loadPersistedEqState();
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private attachedAudio: HTMLAudioElement | null = null;
  private inputTrimNode: GainNode | null = null;
  private subsonicFilter: BiquadFilterNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private limiterNode: DynamicsCompressorNode | null = null;
  private makeupGainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private isFilterChainConnected = false;
  private freqBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256));
  private nativeRestoreHandler: ((preservePlayback?: boolean) => void) | null = null;

  private bassEma = 0.08;
  private beatPulse = 0;
  private lastSampleTs = 0;
  private lastFrameComputeTs = 0;
  private lastSnapshot: BeatAnalysisSnapshot = {
    bass: 0,
    mid: 0,
    treble: 0,
    overall: 0,
    beatPulse: 0,
    hasLiveSignal: false,
  };
  private smoothedBars: Float32Array = new Float32Array(CANONICAL_BAR_COUNT);
  private fallbackPhase = 0;

  getState(): PersistedEqState {
    return {
      enabled: this.state.enabled,
      preset: this.state.preset,
      bands: [...this.state.bands],
      preampBoost: this.state.preampBoost,
    };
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
    return this.state.bands.some((db) => Math.abs(db) > 0.05);
  }

  isUsingActiveDsp(): boolean {
    return Boolean(this.sourceNode && this.needsActiveDsp());
  }

  setNativeRestoreHandler(handler: ((preservePlayback?: boolean) => void) | null) {
    this.nativeRestoreHandler = handler;
  }

  attachAudioElement(audio: HTMLAudioElement) {
    if (this.attachedAudio === audio) return;
    this.attachedAudio = audio;
    if (this.sourceNode) {
      this.teardownGraphOnly();
    }
  }

  /**
   * Restores pristine un-captured native `<audio>` safely at clean track boundaries
   * when the user is on Flat / OFF — zero mid-song reloads or playback glitches.
   */
  restoreNativeIfFlatOnTrackChange() {
    if (this.sourceNode && !this.needsActiveDsp()) {
      this.teardownGraphOnly();
      if (this.nativeRestoreHandler) {
        this.nativeRestoreHandler(false);
      }
    }
  }

  /**
   * Detaches the active WebAudio DSP graph so an outgoing `<audio>` element can finish fading out
   * cleanly while a fresh deck is mounted for the incoming track.
   */
  detachCurrentGraphForCrossfade(): () => void {
    const oldCtx = this.ctx;
    const oldSrc = this.sourceNode;
    const oldInputTrim = this.inputTrimNode;
    const oldSubsonic = this.subsonicFilter;
    const oldFilters = [...this.filters];
    const oldLimiter = this.limiterNode;
    const oldMakeup = this.makeupGainNode;
    const oldAnalyser = this.analyser;

    this.ctx = null;
    this.sourceNode = null;
    this.inputTrimNode = null;
    this.subsonicFilter = null;
    this.filters = [];
    this.limiterNode = null;
    this.makeupGainNode = null;
    this.analyser = null;
    this.attachedAudio = null;
    this.isFilterChainConnected = false;

    return () => {
      try {
        oldSrc?.disconnect();
        oldInputTrim?.disconnect();
        oldSubsonic?.disconnect();
        for (const f of oldFilters) f.disconnect();
        oldLimiter?.disconnect();
        oldMakeup?.disconnect();
        oldAnalyser?.disconnect();
      } catch {}
      if (oldCtx) {
        try {
          void oldCtx.close();
        } catch {}
      }
    };
  }

  private teardownGraphOnly() {
    try {
      this.sourceNode?.disconnect();
      this.inputTrimNode?.disconnect();
      this.subsonicFilter?.disconnect();
      for (const f of this.filters) f.disconnect();
      this.limiterNode?.disconnect();
      this.makeupGainNode?.disconnect();
      this.analyser?.disconnect();
    } catch {}
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {}
    }
    this.ctx = null;
    this.sourceNode = null;
    this.inputTrimNode = null;
    this.subsonicFilter = null;
    this.filters = [];
    this.limiterNode = null;
    this.makeupGainNode = null;
    this.analyser = null;
    this.isFilterChainConnected = false;
  }

  private updateGraphRouting() {
    if (
      !this.sourceNode ||
      !this.analyser ||
      !this.inputTrimNode ||
      !this.subsonicFilter ||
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
        prevNode.connect(this.limiterNode);
        this.limiterNode.connect(this.makeupGainNode);
        this.makeupGainNode.connect(this.analyser);
      } else {
        // Pure seamless bypass inside Web Audio with zero playback interruption
        this.sourceNode.connect(this.analyser);
      }

      this.isFilterChainConnected = shouldUseFilters;
    } catch (err) {
      console.warn('Audio routing switch failed:', err);
    }
  }

  ensureGraph(): boolean {
    if (typeof window === 'undefined') return false;

    // Never hijack <audio> with WebAudio while Flat/OFF on boot — pure native hardware audio
    if (!this.sourceNode && !this.needsActiveDsp()) {
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return false;
      }
    }

    if (this.attachedAudio && !this.sourceNode && this.ctx) {
      try {
        const src = this.ctx.createMediaElementSource(this.attachedAudio);
        const inputTrim = this.ctx.createGain();
        inputTrim.gain.value = 1.0;

        // Clean 28Hz subsonic tightening filter clears mud/DC offset without touching audible bass
        const subsonic = this.ctx.createBiquadFilter();
        subsonic.type = 'highpass';
        subsonic.frequency.value = 28;
        subsonic.Q.value = 0.707;

        const filters = EQ_BANDS_META.map((meta) => {
          const filter = this.ctx!.createBiquadFilter();
          filter.type = meta.type;
          filter.frequency.value = meta.freq;
          filter.Q.value = meta.q;
          filter.gain.value = 0;
          return filter;
        });

        // Transparent true-peak safety limiter catches overshoots smoothly without squashing dynamics
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -1.2;
        limiter.knee.value = 6.0;
        limiter.ratio.value = 4.0;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.12;

        const makeupGain = this.ctx.createGain();
        makeupGain.gain.value = 1.0;

        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.78;
        analyser.minDecibels = -88;
        analyser.maxDecibels = -10;

        this.sourceNode = src;
        this.inputTrimNode = inputTrim;
        this.subsonicFilter = subsonic;
        this.filters = filters;
        this.limiterNode = limiter;
        this.makeupGainNode = makeupGain;
        this.analyser = analyser;
        this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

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
    if (this.needsActiveDsp()) {
      this.ensureGraph();
    } else if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private applyParamsToNodes() {
    if (!this.ctx) return;
    this.updateGraphRouting();

    const now = this.ctx.currentTime;
    const ramp = 0.025; // Smooth 25ms zipper-free transition

    if (this.inputTrimNode && this.makeupGainNode) {
      if (!this.state.enabled || !this.needsActiveDsp()) {
        this.inputTrimNode.gain.setTargetAtTime(1.0, now, ramp);
        this.makeupGainNode.gain.setTargetAtTime(1.0, now, ramp);
      } else {
        // Gentle input trim preserves full punchy loudness while protecting the limiter stage
        const positiveGains = this.state.bands.filter((g) => g > 0);
        const maxPositiveDb = positiveGains.length ? Math.max(...positiveGains) : 0;
        const trimDb = maxPositiveDb > 2.5 ? -(maxPositiveDb - 2.5) * 0.38 : 0;
        const trimLinear = Math.max(0.56, Math.min(1.0, Math.pow(10, trimDb / 20)));

        // Preamp output boost (up to 1.5x) rides into the transparent -1.2dB limiter cleanly
        const makeupLinear = Math.max(1.0, Math.min(1.5, this.state.preampBoost));

        this.inputTrimNode.gain.setTargetAtTime(trimLinear, now, ramp);
        this.makeupGainNode.gain.setTargetAtTime(makeupLinear, now, ramp);
      }
    }

    this.filters.forEach((filter, idx) => {
      const gainDb = this.state.enabled ? this.state.bands[idx] ?? 0 : 0;
      filter.gain.setTargetAtTime(gainDb, now, ramp);
    });
  }

  setEnabled(enabled: boolean) {
    this.state.enabled = enabled;
    this.persist();
    if (this.sourceNode) {
      // Seamless zero-glitch in-graph bypass when already attached
      this.applyParamsToNodes();
      return;
    }
    if (enabled && this.needsActiveDsp()) {
      this.ensureGraph();
      this.applyParamsToNodes();
    }
  }

  setBandGain(bandIndex: number, gainDb: number) {
    if (bandIndex < 0 || bandIndex >= EQ_BANDS_META.length) return;
    const nextBands = [...this.state.bands];
    nextBands[bandIndex] = clampBandDb(gainDb);
    this.state.bands = nextBands;
    const allZero = nextBands.every((g) => Math.abs(g) < 0.05);
    this.state.preset = allZero && this.state.preampBoost <= 1.01 ? 'flat' : 'custom';
    this.state.enabled = true;
    this.persist();
    if (this.sourceNode) {
      this.applyParamsToNodes();
      return;
    }
    if (this.needsActiveDsp()) {
      this.ensureGraph();
      this.applyParamsToNodes();
    }
  }

  applyPreset(presetId: EqPresetId) {
    if (presetId === 'custom') {
      this.state.preset = 'custom';
    } else {
      const def = EQ_PRESETS[presetId];
      if (!def) return;
      this.state.preset = presetId;
      this.state.bands = [...def.bands];
    }
    this.persist();
    if (this.sourceNode) {
      this.applyParamsToNodes();
      return;
    }
    if (this.needsActiveDsp()) {
      this.ensureGraph();
      this.applyParamsToNodes();
    }
  }

  setPreampBoost(boost: number) {
    this.state.preampBoost = clampBoost(boost);
    this.persist();
    if (this.sourceNode) {
      this.applyParamsToNodes();
      return;
    }
    if (this.needsActiveDsp()) {
      this.ensureGraph();
      this.applyParamsToNodes();
    }
  }

  reset() {
    this.state.enabled = true;
    this.state.preset = 'flat';
    this.state.bands = [...EQ_PRESETS.flat.bands];
    this.state.preampBoost = 1.0;
    this.persist();
    if (this.sourceNode) {
      this.applyParamsToNodes();
    }
  }

  /**
   * Computes canonical 64-band FFT/beat snapshot once per animation frame (so multiple mounted
   * visualizers share identical smooth frames with zero rAF fighting/jitter) and resamples cleanly into `barsOut`.
   */
  sampleSpectrum(
    barsOut: Float32Array,
    barCount: number,
    isPlaying: boolean,
    allowVideoIframeFallback = false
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
          this.smoothedBars[i] = next < 0.005 ? 0 : next;
        }
        this.lastSnapshot = {
          bass: 0,
          mid: 0,
          treble: 0,
          overall: 0,
          beatPulse: this.beatPulse < 0.005 ? 0 : this.beatPulse,
          hasLiveSignal: false,
        };
      } else {
        let liveEnergySum = 0;
        if (this.analyser && this.ctx && this.ctx.state === 'running') {
          this.analyser.getByteFrequencyData(this.freqBins);
          const checkBins = Math.min(40, this.freqBins.length);
          for (let k = 0; k < checkBins; k++) {
            liveEnergySum += this.freqBins[k];
          }
        }

        const hasLiveSignal = liveEnergySum > 20;

        if (hasLiveSignal && this.analyser && this.ctx) {
          const nyquist = this.ctx.sampleRate / 2;
          const binCount = this.freqBins.length;
          const minFreq = 50;
          const maxFreq = Math.min(15000, nyquist * 0.88);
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
          const kickDelta = bass - this.bassEma * 1.06;
          if (kickDelta > 0.035 && bass > 0.24) {
            this.beatPulse = Math.min(1, Math.max(this.beatPulse, kickDelta * 4.2 + bass * 0.35));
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
          };
        } else {
          const audio = this.attachedAudio;
          const nativeActivelyPlaying = Boolean(
            audio && !audio.paused && !audio.seeking && audio.readyState >= 2
          );

          if (nativeActivelyPlaying || allowVideoIframeFallback) {
            const clock =
              nativeActivelyPlaying && audio
                ? audio.currentTime * 6.8
                : (this.fallbackPhase = (this.fallbackPhase + dt * 6.8) % (Math.PI * 400));

            const kick = Math.pow(Math.max(0, Math.sin(clock)), 6);
            const snare = Math.pow(Math.max(0, Math.sin(clock * 0.5 + 1.45)), 8);
            const groove = 0.5 + 0.5 * Math.sin(clock * 0.35);

            for (let i = 0; i < CANONICAL_BAR_COUNT; i++) {
              const u = i / Math.max(1, CANONICAL_BAR_COUNT - 1);
              const eqMod = this.state.enabled
                ? 1 + (this.state.bands[Math.min(7, Math.floor(u * 8))] ?? 0) * 0.03
                : 1;
              const bandRipple = 0.5 + 0.5 * Math.sin(clock * 1.4 + i * 0.6);
              const env =
                (1 - u) * (0.24 + kick * 0.58 + groove * 0.1) +
                Math.sin(u * Math.PI) * (0.2 + snare * 0.44 + bandRipple * 0.14) +
                u * (0.14 + 0.3 * bandRipple);
              const target = Math.max(0.08, Math.min(0.94, env * eqMod));
              const prev = this.smoothedBars[i] ?? 0;
              const next = prev + (target - prev) * Math.min(1, dt * 18);
              this.smoothedBars[i] = next;
            }

            const bass = Math.min(1, 0.3 + kick * 0.55);
            const mid = Math.min(1, 0.28 + snare * 0.4);
            const treble = Math.min(1, 0.24 + groove * 0.25);
            this.beatPulse = kick * 0.72;
            this.lastSnapshot = {
              bass,
              mid,
              treble,
              overall: bass * 0.45 + mid * 0.35 + treble * 0.2,
              beatPulse: this.beatPulse,
              hasLiveSignal: false,
            };
          } else {
            this.beatPulse *= Math.pow(0.05, dt);
            for (let i = 0; i < CANONICAL_BAR_COUNT; i++) {
              const prev = this.smoothedBars[i] ?? 0.08;
              this.smoothedBars[i] = prev + (0.08 - prev) * Math.min(1, dt * 10);
            }
            this.lastSnapshot = {
              bass: 0.08,
              mid: 0.08,
              treble: 0.08,
              overall: 0.08,
              beatPulse: 0,
              hasLiveSignal: false,
            };
          }
        }
      }
    }

    // Resample canonical 64 bars cleanly to any requested barCount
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
}

export const audioEqualizerEngine = new AudioEqualizerEngine();
