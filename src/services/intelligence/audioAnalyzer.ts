import { Track } from '../../types/music';

export interface AudioAnalysisReport {
  mode: 'measured_pcm' | 'metadata_heuristic';
  modeLabel: string;
  bpm?: number;
  tempoCategory: 'Slow' | 'Mid-Tempo' | 'Upbeat' | 'Fast / High Energy';
  musicalKey?: string;
  genreGuess: string;
  mood: string;
  vocalCharacter: 'Vocal-Forward' | 'Balanced Mix' | 'Instrumental-Leaning' | 'Estimated from Metadata';
  energyPercent: number;
  dynamicRangeDb?: number;
  peakDbfs?: number;
  introSeconds?: number;
  outroStartSeconds?: number;
  sampleRateHz?: number;
  channels?: number;
  durationSeconds: number;
  analyzedAt: number;
  notes: string[];
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Krumhansl-Schmuckler tonal profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function classifyTempo(bpm?: number): AudioAnalysisReport['tempoCategory'] {
  if (!bpm || bpm < 88) return 'Slow';
  if (bpm < 114) return 'Mid-Tempo';
  if (bpm < 134) return 'Upbeat';
  return 'Fast / High Energy';
}

function estimateBpmFromOnsets(envelope: Float32Array, hopSeconds: number): number | undefined {
  if (envelope.length < 32) return undefined;
  const minLag = Math.max(1, Math.floor((60 / 180) / hopSeconds));
  const maxLag = Math.min(envelope.length - 2, Math.ceil((60 / 62) / hopSeconds));
  if (maxLag <= minLag) return undefined;

  let mean = 0;
  for (let i = 0; i < envelope.length; i++) mean += envelope[i];
  mean /= envelope.length;

  let bestLag = minLag;
  let bestCorr = -Infinity;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const count = envelope.length - lag;
    for (let i = 0; i < count; i++) {
      sum += (envelope[i] - mean) * (envelope[i + lag] - mean);
    }
    const norm = sum / Math.max(1, count);
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }

  if (bestCorr <= 0) return undefined;
  let bpm = Math.round(60 / (bestLag * hopSeconds));
  while (bpm < 68) bpm *= 2;
  while (bpm > 176) bpm = Math.round(bpm / 2);
  return Math.max(60, Math.min(185, bpm));
}

function estimateKeyFromSamples(mono: Float32Array, sampleRate: number): string | undefined {
  if (mono.length < sampleRate * 2 || sampleRate <= 0) return undefined;
  // Goertzel-style pitch energy fold across octaves 2..5 (MIDI 36..83) on a steady mid section
  const start = Math.floor(mono.length * 0.25);
  const len = Math.min(sampleRate * 8, mono.length - start);
  if (len < 4096) return undefined;

  const stride = 2; // downsample slightly for fast pure-JS analysis
  const effRate = sampleRate / stride;
  const chroma = new Array<number>(12).fill(0);

  for (let midi = 48; midi <= 71; midi++) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const omega = (2 * Math.PI * freq) / effRate;
    const coeff = 2 * Math.cos(omega);
    let q0 = 0;
    let q1 = 0;
    let q2 = 0;
    const windowSamples = Math.min(Math.floor(len / stride), 16384);
    for (let i = 0; i < windowSamples; i++) {
      const sample = mono[start + i * stride];
      q0 = coeff * q1 - q2 + sample;
      q2 = q1;
      q1 = q0;
    }
    const power = q1 * q1 + q2 * q2 - q1 * q2 * coeff;
    chroma[midi % 12] += Math.max(0, power);
  }

  const total = chroma.reduce((a, b) => a + b, 0);
  if (total <= 0) return undefined;

  let bestScore = -Infinity;
  let bestKey = 'C Major';

  for (let tonic = 0; tonic < 12; tonic++) {
    let majScore = 0;
    let minScore = 0;
    for (let k = 0; k < 12; k++) {
      const c = chroma[(tonic + k) % 12];
      majScore += c * MAJOR_PROFILE[k];
      minScore += c * MINOR_PROFILE[k];
    }
    if (majScore > bestScore) {
      bestScore = majScore;
      bestKey = `${NOTE_NAMES[tonic]} Major`;
    }
    if (minScore > bestScore) {
      bestScore = minScore;
      bestKey = `${NOTE_NAMES[tonic]} Minor`;
    }
  }

  return bestKey;
}

/**
 * Pure PCM buffer analyzer (testable offline in Node & browser WebAudio).
 */
export function analyzePcmBuffer(
  channelsData: Float32Array[],
  sampleRate: number,
  fallbackGenre = 'Unknown'
): AudioAnalysisReport {
  const chCount = channelsData.length;
  const length = channelsData[0]?.length || 0;
  const durationSeconds = sampleRate > 0 ? length / sampleRate : 0;

  // Mix to mono for DSP feature extraction
  const mono = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (let c = 0; c < chCount; c++) {
      sum += channelsData[c][i] || 0;
    }
    mono[i] = sum / Math.max(1, chCount);
  }

  let peak = 0;
  let sumSq = 0;
  let zeroCrossings = 0;
  for (let i = 0; i < mono.length; i++) {
    const s = mono[i];
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    sumSq += s * s;
    if (i > 0 && ((mono[i - 1] >= 0 && s < 0) || (mono[i - 1] < 0 && s >= 0))) {
      zeroCrossings++;
    }
  }

  const rms = Math.sqrt(sumSq / Math.max(1, mono.length));
  const peakDbfs = peak > 0 ? Number((20 * Math.log10(peak)).toFixed(1)) : -90;
  const dynamicRangeDb = rms > 0 && peak > 0 ? Number((20 * Math.log10(peak / rms)).toFixed(1)) : 0;
  const energyPercent = Math.round(Math.min(100, Math.max(5, rms * 340)));

  // Windowed RMS & onset envelope (~20ms hop)
  const hopSamples = Math.max(128, Math.floor(sampleRate * 0.02));
  const hopSeconds = hopSamples / Math.max(1, sampleRate);
  const windowCount = Math.floor(mono.length / hopSamples);
  const rmsWindows = new Float32Array(windowCount);
  const onsetEnv = new Float32Array(windowCount);

  for (let w = 0; w < windowCount; w++) {
    let wSq = 0;
    const base = w * hopSamples;
    for (let k = 0; k < hopSamples; k++) {
      const v = mono[base + k];
      wSq += v * v;
    }
    const wRms = Math.sqrt(wSq / hopSamples);
    rmsWindows[w] = wRms;
    onsetEnv[w] = w > 0 ? Math.max(0, wRms - rmsWindows[w - 1]) : 0;
  }

  const bpm = estimateBpmFromOnsets(onsetEnv, hopSeconds);
  const tempoCategory = classifyTempo(bpm);
  const musicalKey = estimateKeyFromSamples(mono, sampleRate);

  // Intro & outro structure estimation relative to core song RMS
  let introSeconds: number | undefined;
  let outroStartSeconds: number | undefined;
  if (windowCount > 20 && rms > 0) {
    const threshold = rms * 0.55;
    let introW = 0;
    while (introW < Math.floor(windowCount * 0.25) && rmsWindows[introW] < threshold) {
      introW++;
    }
    introSeconds = Number((introW * hopSeconds).toFixed(1));

    let outroW = windowCount - 1;
    while (outroW > Math.floor(windowCount * 0.65) && rmsWindows[outroW] < threshold) {
      outroW--;
    }
    outroStartSeconds = Number((outroW * hopSeconds).toFixed(1));
  }

  // Zero-crossing rate indicates brightness / vocal & percussive articulation
  const zcrPerSec = durationSeconds > 0 ? zeroCrossings / durationSeconds : 0;
  const vocalCharacter: AudioAnalysisReport['vocalCharacter'] =
    zcrPerSec > 1800 && energyPercent > 35
      ? 'Vocal-Forward'
      : zcrPerSec < 850
      ? 'Instrumental-Leaning'
      : 'Balanced Mix';

  let mood = 'Balanced / Melodic';
  if (energyPercent >= 72 && (bpm || 100) >= 115) {
    mood = 'High Energy / Driving';
  } else if (energyPercent <= 32) {
    mood = 'Calm / Ambient';
  } else if (musicalKey?.includes('Minor') && (bpm || 100) < 105) {
    mood = 'Moody / Emotional';
  } else if (musicalKey?.includes('Major') && energyPercent > 45) {
    mood = 'Uplifting / Bright';
  }

  const genreGuess =
    fallbackGenre && fallbackGenre !== 'Unknown'
      ? fallbackGenre
      : (bpm || 100) >= 124 && energyPercent > 65
      ? 'Electronic / Dance'
      : energyPercent < 35
      ? 'Acoustic / Ambient'
      : 'Pop / Contemporary';

  return {
    mode: 'measured_pcm',
    modeLabel: 'Measured WebAudio DSP (PCM Decode)',
    bpm,
    tempoCategory,
    musicalKey,
    genreGuess,
    mood,
    vocalCharacter,
    energyPercent,
    dynamicRangeDb,
    peakDbfs,
    introSeconds,
    outroStartSeconds,
    sampleRateHz: sampleRate,
    channels: chCount,
    durationSeconds: Number(durationSeconds.toFixed(1)),
    analyzedAt: Date.now(),
    notes: [
      `Decoded ${chCount}ch PCM at ${sampleRate} Hz`,
      bpm ? `Onset-flux autocorrelation estimated ${bpm} BPM` : 'Steady rhythm without sharp transient peaks',
      musicalKey ? `12-bin chromagram pitch profile matched ${musicalKey}` : 'Key uncertain from sample energy',
    ],
  };
}

/**
 * Decodes an actual Blob/File using browser AudioContext and runs DSP analysis.
 */
export async function analyzeAudioBlobWithWebAudio(
  blob: Blob,
  fallbackGenre?: string
): Promise<AudioAnalysisReport> {
  if (typeof window === 'undefined') {
    throw new Error('WebAudio decoding requires a browser runtime');
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('WebAudio AudioContext is unavailable on this device');
  }

  const ctx = new Ctor();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelsData: Float32Array[] = [];
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      channelsData.push(audioBuffer.getChannelData(c));
    }
    return analyzePcmBuffer(channelsData, audioBuffer.sampleRate, fallbackGenre);
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Honest metadata-only estimate when raw PCM buffer is unavailable (e.g. remote CDN stream).
 * Never labels itself as measured DSP.
 */
export function buildMetadataHeuristicAnalysis(track: Track): AudioAnalysisReport {
  const genre = (track.genre || 'Contemporary').trim();
  const gl = genre.toLowerCase();
  const titleL = `${track.title} ${track.album || ''}`.toLowerCase();

  let bpm = track.bpm;
  let mood = track.mood || 'Melodic / Balanced';
  let energy = 56;

  if (/\b(?:edm|dance|club|techno|house|party|bhangra|phonk)\b/.test(`${gl} ${titleL}`)) {
    bpm = bpm || 124;
    mood = 'Energetic / Club';
    energy = 84;
  } else if (/\b(?:lofi|ambient|acoustic|unplugged|piano|bhajan|devotional|sleep|chill)\b/.test(`${gl} ${titleL}`)) {
    bpm = bpm || 78;
    mood = 'Calm / Relaxing';
    energy = 28;
  } else if (/\b(?:rock|metal|punk)\b/.test(`${gl} ${titleL}`)) {
    bpm = bpm || 132;
    mood = 'Intense / Driving';
    energy = 80;
  } else if (/\b(?:sad|heartbreak|soul|blues)\b/.test(`${gl} ${titleL}`)) {
    bpm = bpm || 84;
    mood = 'Emotional / Reflective';
    energy = 38;
  } else if (/\b(?:hip|rap|trap)\b/.test(`${gl} ${titleL}`)) {
    bpm = bpm || 96;
    mood = 'Rhythmic / Urban';
    energy = 68;
  } else {
    bpm = bpm || 108;
  }

  return {
    mode: 'metadata_heuristic',
    modeLabel: 'Metadata Heuristic (Stream Not Decoded)',
    bpm,
    tempoCategory: classifyTempo(bpm),
    musicalKey: track.musicalKey || undefined,
    genreGuess: genre,
    mood,
    vocalCharacter: /\b(?:instrumental|karaoke|beats|orchestral)\b/.test(titleL)
      ? 'Instrumental-Leaning'
      : 'Estimated from Metadata',
    energyPercent: energy,
    durationSeconds: track.durationSeconds || 0,
    analyzedAt: Date.now(),
    notes: [
      'Derived from genre, release tags & track duration (not raw waveform PCM)',
      'Import a local audio file or decode downloaded audio to measure exact BPM & key',
    ],
  };
}
