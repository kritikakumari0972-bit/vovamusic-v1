import { describe, it, expect } from 'vitest';
import {
  clampLyricsOffsetMs,
  computeLineWordSpans,
  estimateSpokenDurationMs,
  findActiveLyricState,
  findImplicitBreakSlots,
  formatLrcTimestamp,
  formatOffsetLabel,
  isInstrumentalLine,
  loadLyricsOffset,
  loadLyricsPrefs,
  parseEnhancedLrcWords,
  saveLyricsOffset,
  saveLyricsPrefs,
  splitPlainLyricsIntoStanzas,
} from '../utils/lyricsEngine';
import { LyricLine } from '../types/music';

describe('lyricsEngine timing & parsing', () => {
  const sampleLines: LyricLine[] = [
    { timeMs: 10000, text: 'First line right here' },
    { timeMs: 14000, text: 'Second line, with pause!' },
    { timeMs: 32000, text: 'Back after the solo' },
    { timeMs: 36000, text: '♪ ♪ ♪' },
    { timeMs: 44000, text: 'Final chorus fades' },
  ];

  it('detects instrumental lines and markers', () => {
    expect(isInstrumentalLine('♪ ♪ ♪')).toBe(true);
    expect(isInstrumentalLine('[Instrumental]')).toBe(true);
    expect(isInstrumentalLine('(Music)')).toBe(true);
    expect(isInstrumentalLine('   ')).toBe(true);
    expect(isInstrumentalLine('इश्क़ में दिल बना है')).toBe(false);
    expect(isInstrumentalLine('I been tryna call')).toBe(false);
  });

  it('tracks intro countdown, active line, implicit interlude, and explicit marker line', () => {
    const intro = findActiveLyricState(sampleLines, 4930, 0, 60000);
    expect(intro.activeIndex).toBe(-1);
    expect(intro.isInstrumentalBreak).toBe(true);
    expect(intro.breakSlotIndex).toBe(-1);
    expect(intro.breakProgress).toBeCloseTo(0.5, 1);

    const line0 = findActiveLyricState(sampleLines, 11000, 0, 60000);
    expect(line0.activeIndex).toBe(0);
    expect(line0.isInstrumentalBreak).toBe(false);
    expect(line0.lineProgress).toBeGreaterThan(0.15);
    expect(line0.lineProgress).toBeLessThan(0.45);

    // During long 18s gap between 14s and 32s, triggers implicit interlude break after spoken delivery ends
    const solo = findActiveLyricState(sampleLines, 26000, 0, 60000);
    expect(solo.activeIndex).toBe(1);
    expect(solo.isInstrumentalBreak).toBe(true);
    expect(solo.breakSlotIndex).toBe(1);
    expect(solo.breakProgress).toBeGreaterThan(0.3);
    expect(solo.breakProgress).toBeLessThan(0.8);

    // Explicit instrumental marker line
    const marker = findActiveLyricState(sampleLines, 40000, 0, 60000);
    expect(marker.activeIndex).toBe(3);
    expect(marker.isInstrumentalBreak).toBe(true);
    expect(marker.breakSlotIndex).toBe(3);
    expect(marker.breakProgress).toBeCloseTo(0.5, 1);
  });

  it('applies positive/negative sync offset cleanly', () => {
    const onTime = findActiveLyricState(sampleLines, 13600, 0, 60000);
    expect(onTime.activeIndex).toBe(0);

    // Positive offset advances lyrics earlier
    const earlier = findActiveLyricState(sampleLines, 13600, 500, 60000);
    expect(earlier.activeIndex).toBe(1);

    // Negative offset delays lyrics later
    const later = findActiveLyricState(sampleLines, 14200, -500, 60000);
    expect(later.activeIndex).toBe(0);
  });

  it('identifies implicit interlude slots without double-counting explicit markers', () => {
    const slots = findImplicitBreakSlots(sampleLines);
    expect(slots.has(-1)).toBe(true);
    expect(slots.has(0)).toBe(false);
    expect(slots.has(1)).toBe(true);
    expect(slots.has(2)).toBe(false); // followed by explicit ♪ ♪ ♪
    expect(slots.has(3)).toBe(false);
  });

  it('caps spoken duration before very long solos', () => {
    const dur = estimateSpokenDurationMs('Stay with me', 28000);
    expect(dur).toBeLessThan(6000);
    expect(dur).toBeGreaterThanOrEqual(2200);
  });

  it('splits words by whitespace only so Devanagari ligatures remain intact', () => {
    const spans = computeLineWordSpans('इश्क़ में दिल बना है', 11180, 13740);
    expect(spans.map((s) => s.text)).toEqual(['इश्क़', 'में', 'दिल', 'बना', 'है']);
    for (let i = 0; i < spans.length; i++) {
      expect(spans[i].endMs).toBeGreaterThan(spans[i].startMs);
      if (i > 0) expect(spans[i].startMs).toBeGreaterThanOrEqual(spans[i - 1].endMs);
    }
    expect(spans[spans.length - 1].endMs).toBeLessThanOrEqual(13740);
  });

  it('parses enhanced LRC inline word timestamps when present', () => {
    const words = parseEnhancedLrcWords('[00:12.00]<00:12.00>Hello <00:12.50>world <00:13.10>now<00:13.60>', 12000);
    expect(words).toEqual([
      { timeMs: 12000, endMs: 12500, text: 'Hello' },
      { timeMs: 12500, endMs: 13100, text: 'world' },
      { timeMs: 13100, endMs: 13600, text: 'now' },
    ]);
    expect(parseEnhancedLrcWords('[00:12.00]Plain synced line', 12000)).toBeUndefined();
  });

  it('formats timestamps, offsets, and plain-lyrics stanzas safely', () => {
    expect(formatLrcTimestamp(65230)).toBe('[01:05.23]');
    expect(formatLrcTimestamp(-50)).toBe('[00:00.00]');
    expect(clampLyricsOffsetMs(99999)).toBe(5000);
    expect(clampLyricsOffsetMs(-99999)).toBe(-5000);
    expect(formatOffsetLabel(0)).toBe('0.0s');
    expect(formatOffsetLabel(300)).toBe('+0.3s');
    expect(formatOffsetLabel(-400)).toBe('-0.4s');
    expect(splitPlainLyricsIntoStanzas('Line 1\nLine 2\n\nLine 3\r\nLine 4')).toEqual([
      ['Line 1', 'Line 2'],
      ['Line 3', 'Line 4'],
    ]);
  });

  it('persists preferences and per-track offsets in localStorage', () => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
      saveLyricsPrefs({ viewMode: 'focus', fontStyle: 'serif', textSize: 'lg', depthBlur: false });
      expect(loadLyricsPrefs()).toEqual({ viewMode: 'focus', fontStyle: 'serif', textSize: 'lg', depthBlur: false });

      saveLyricsOffset('track-1', 450);
      expect(loadLyricsOffset('track-1')).toBe(450);
      saveLyricsOffset('track-1', 0);
      expect(loadLyricsOffset('track-1')).toBe(0);
    }
  });
});
