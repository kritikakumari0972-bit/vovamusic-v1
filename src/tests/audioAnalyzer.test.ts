import { describe, it, expect } from 'vitest';
import {
  analyzePcmBuffer,
  buildMetadataHeuristicAnalysis,
} from '../services/intelligence/audioAnalyzer';

describe('audioAnalyzer', () => {
  it('analyzes synthetic sine + rhythmic transient PCM buffer and marks result as measured_pcm', () => {
    const sampleRate = 22050;
    const durationSec = 4;
    const length = sampleRate * durationSec;
    const ch = new Float32Array(length);

    // 440 Hz (A4) tone with amplitude pulses every 0.5s (~120 BPM)
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const beatPhase = t % 0.5;
      const env = beatPhase < 0.08 ? 0.85 : 0.2;
      ch[i] = env * Math.sin(2 * Math.PI * 440 * t);
    }

    const report = analyzePcmBuffer([ch], sampleRate, 'Electronic');
    expect(report.mode).toBe('measured_pcm');
    expect(report.sampleRateHz).toBe(sampleRate);
    expect(report.channels).toBe(1);
    expect(report.bpm).toBeDefined();
    expect(report.bpm!).toBeGreaterThanOrEqual(110);
    expect(report.bpm!).toBeLessThanOrEqual(130);
    expect(report.musicalKey).toContain('A ');
    expect(report.peakDbfs).toBeGreaterThan(-3);
  });

  it('clearly distinguishes metadata heuristics from measured PCM analysis', () => {
    const heuristic = buildMetadataHeuristicAnalysis({
      id: 'x1',
      title: 'Sad Ballad (Unplugged)',
      artist: 'Artist',
      genre: 'Acoustic',
      durationSeconds: 210,
      artworkUrl: '/a.png',
      primarySource: 'saavn',
      playbackType: 'full',
      availableSources: [],
    });

    expect(heuristic.mode).toBe('metadata_heuristic');
    expect(heuristic.modeLabel).toContain('Metadata Heuristic');
  });
});
