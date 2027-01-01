import { describe, it, expect } from 'vitest';
import {
  extractPaletteFromPixels,
  extractPaletteFromSvgDataUrl,
  getFallbackPaletteForSeed,
  hexToRgb,
  rgbToHsl,
  hueDistance,
  buildNeonPaletteFromHex,
} from '../utils/artworkPalette';
import { generateDistinctiveArtworkUrl } from '../utils/artworkHelper';

function makeSolidBuffer(width: number, height: number, regions: Array<{ r: number; g: number; b: number; a?: number }>) {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const c = regions[i % regions.length];
    buf[i * 4] = c.r;
    buf[i * 4 + 1] = c.g;
    buf[i * 4 + 2] = c.b;
    buf[i * 4 + 3] = c.a ?? 255;
  }
  return buf;
}

describe('Dynamic Song-Banner Neon Palette Engine', () => {
  it('extracts vibrant warm neon palette from red/orange song banner pixels', () => {
    const pixels = makeSolidBuffer(16, 16, [
      { r: 225, g: 52, b: 28 },
      { r: 225, g: 52, b: 28 },
      { r: 245, g: 158, b: 11 },
      { r: 18, g: 14, b: 14 }, // dark border background ignored in favor of banner hues
    ]);

    const palette = extractPaletteFromPixels(pixels, 'warm-hit');
    expect(palette.isDefaultFallback).toBe(false);

    const pRgb = hexToRgb(palette.primary)!;
    const pHsl = rgbToHsl(pRgb);
    // Primary hue sits in warm red/orange spectrum (330..360 or 0..45)
    expect(pHsl.h <= 45 || pHsl.h >= 330).toBe(true);
    expect(pHsl.l).toBeGreaterThanOrEqual(0.48);
    expect(pHsl.s).toBeGreaterThanOrEqual(0.7);
    expect(palette.gradientCss).toContain(palette.primary);
    expect(palette.borderGradientCss).toContain('conic-gradient');
  });

  it('extracts distinct cool and dual-tone colors when banner contains contrasting hues', () => {
    const pixels = makeSolidBuffer(16, 16, [
      { r: 16, g: 185, b: 129 }, // emerald dominant
      { r: 16, g: 185, b: 129 },
      { r: 16, g: 185, b: 129 },
      { r: 59, g: 130, b: 246 }, // cobalt contrast
    ]);

    const palette = extractPaletteFromPixels(pixels, 'cool-dual');
    const pHsl = rgbToHsl(hexToRgb(palette.primary)!);
    const sHsl = rgbToHsl(hexToRgb(palette.secondary)!);

    expect(hueDistance(pHsl.h, sHsl.h)).toBeGreaterThanOrEqual(25);
    expect(palette.glowStrong).toMatch(/^rgba\(\d+, \d+, \d+, 0\.56\)$/);
    expect(palette.glowSoft).toMatch(/^rgba\(\d+, \d+, \d+, 0\.24\)$/);
  });

  it('handles monochrome / B&W banners without returning muddy black or gray borders', () => {
    const pixels = makeSolidBuffer(12, 12, [
      { r: 12, g: 12, b: 12 },
      { r: 235, g: 235, b: 235 },
      { r: 90, g: 90, b: 90 },
    ]);

    const palette = extractPaletteFromPixels(pixels, 'bw-classic');
    const pHsl = rgbToHsl(hexToRgb(palette.primary)!);
    expect(pHsl.l).toBeGreaterThanOrEqual(0.55);
    expect(pHsl.s).toBeGreaterThanOrEqual(0.45);
    expect(palette.primary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(palette.secondary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(palette.tertiary).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('extracts embedded stop colors cleanly from legacy SVG data URLs while returning empty from generateDistinctiveArtworkUrl', () => {
    expect(generateDistinctiveArtworkUrl('Kesariya', 'Arijit Singh')).toBe('');
    const svgUrl =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"><stop offset="0%" stop-color="#f97316"/><stop offset="100%" stop-color="#ec4899"/></linearGradient></defs></svg>'
      );
    const palette = extractPaletteFromSvgDataUrl(svgUrl, 'kesariya');

    expect(palette).not.toBeNull();
    expect(palette!.isDefaultFallback).toBe(false);
    expect(palette!.primary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(palette!.secondary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(palette!.tertiary).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('produces deterministic per-song fallback palettes and complete CSS strings', () => {
    const p1 = getFallbackPaletteForSeed('song-a');
    const p2 = getFallbackPaletteForSeed('song-a');
    const built = buildNeonPaletteFromHex('#ec4899', '#22d3ee');

    expect(p1).toEqual(p2);
    expect(built.primary).toBe('#ec4899');
    expect(built.secondary).toBe('#22d3ee');
    expect(built.tertiary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(built.gradientCss).toContain('#ec4899');
    expect(built.gradientCss).toContain('#22d3ee');
  });

  it('keeps single-hue warm sunset banners in warm crimson/amber tones without drifting into lime green', () => {
    const pixels = makeSolidBuffer(16, 16, [{ r: 223, g: 136, b: 58 }]);
    const palette = extractPaletteFromPixels(pixels, 'warm-sunset');
    const secHsl = rgbToHsl(hexToRgb(palette.secondary)!);
    const tertHsl = rgbToHsl(hexToRgb(palette.tertiary)!);

    // Secondary sweeps into coral/rose/crimson (0..10 or 320..360), not lime green (65..150)
    expect(secHsl.h >= 65 && secHsl.h <= 150).toBe(false);
    // Tertiary stays warm amber/gold (< 65), not lime green
    expect(tertHsl.h < 65 || tertHsl.h >= 320).toBe(true);
  });
});
