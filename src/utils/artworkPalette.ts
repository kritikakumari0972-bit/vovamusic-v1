/**
 * Dynamic Song-Banner Color Extraction & Neon Palette Engine.
 * Extracts dominant chromatic colors from any song's artwork cover (bitmap pixels or SVG stops)
 * and synthesizes vibrant neon border gradients + flowing progress bar palettes.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export interface ArtworkNeonPalette {
  primary: string;
  secondary: string;
  tertiary: string;
  rgbPrimary: string;
  rgbSecondary: string;
  glowStrong: string;
  glowSoft: string;
  borderWash: string;
  gradientCss: string;
  borderGradientCss: string;
  isDefaultFallback?: boolean;
}

export const DEFAULT_NEON_PALETTE: ArtworkNeonPalette = buildNeonPaletteFromHex(
  '#22d3ee',
  '#38bdf8',
  '#a855f7',
  true
);

const FALLBACK_NEON_PAIRS: Array<[string, string, string]> = [
  ['#22d3ee', '#38bdf8', '#a855f7'],
  ['#f43f5e', '#fb7185', '#fb923c'],
  ['#a855f7', '#ec4899', '#38bdf8'],
  ['#f59e0b', '#fbbf24', '#fb7185'],
  ['#10b981', '#2dd4bf', '#38bdf8'],
  ['#6366f1', '#8b5cf6', '#22d3ee'],
  ['#ec4899', '#f43f5e', '#c084fc'],
  ['#06b6d4', '#3b82f6', '#818cf8'],
];

const paletteMemoryCache = new Map<string, ArtworkNeonPalette>();

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function hashPaletteSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

export function hexToRgb(hex: string): RgbColor | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = clamp(r / 255, 0, 1);
  const gn = clamp(g / 255, 0, 1);
  const bn = clamp(b / 255, 0, 1);

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h *= 60;

  return { h: (h + 360) % 360, s, l };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;

  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

export function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Normalizes an extracted cover color into a luminous, eye-pleasing neon accent
 * suitable for dark-surface player borders and flowing seek bars.
 */
export function normalizeToNeonRgb(rgb: RgbColor, targetLightness = 0.61): RgbColor {
  const hsl = rgbToHsl(rgb);
  if (hsl.s < 0.08) {
    // Near-achromatic pixel: preserve crisp ice/silver highlight tint
    return hslToRgb({
      h: hsl.h || 205,
      s: 0.24,
      l: clamp(hsl.l < 0.45 ? 0.72 : hsl.l, 0.62, 0.82),
    });
  }

  return hslToRgb({
    h: hsl.h,
    s: clamp(Math.max(hsl.s, 0.72), 0.72, 0.96),
    l: clamp(hsl.l, Math.max(0.5, targetLightness - 0.06), Math.min(0.72, targetLightness + 0.08)),
  });
}

export function buildNeonPaletteFromHex(
  primaryHex: string,
  secondaryHex: string,
  tertiaryHex?: string,
  isDefaultFallback = false
): ArtworkNeonPalette {
  const pRgb = hexToRgb(primaryHex) || { r: 34, g: 211, b: 238 };
  const sRgb = hexToRgb(secondaryHex) || { r: 56, g: 189, b: 248 };

  let tRgb = tertiaryHex ? hexToRgb(tertiaryHex) : null;
  if (!tRgb) {
    const pHsl = rgbToHsl(pRgb);
    const sHsl = rgbToHsl(sRgb);
    const midHue = (pHsl.h + ((sHsl.h - pHsl.h + 540) % 360 - 180) * 0.5 + 32 + 360) % 360;
    tRgb = hslToRgb({
      h: midHue,
      s: clamp(Math.max(pHsl.s, sHsl.s, 0.82), 0.75, 0.98),
      l: 0.68,
    });
  }

  const pHex = rgbToHex(pRgb);
  const sHex = rgbToHex(sRgb);
  const tHex = rgbToHex(tRgb);
  const rgbPrimary = `${pRgb.r}, ${pRgb.g}, ${pRgb.b}`;
  const rgbSecondary = `${sRgb.r}, ${sRgb.g}, ${sRgb.b}`;

  return {
    primary: pHex,
    secondary: sHex,
    tertiary: tHex,
    rgbPrimary,
    rgbSecondary,
    glowStrong: `rgba(${rgbPrimary}, 0.56)`,
    glowSoft: `rgba(${rgbSecondary}, 0.24)`,
    borderWash: `rgba(${rgbPrimary}, 0.45)`,
    gradientCss: `linear-gradient(90deg, ${pHex} 0%, ${sHex} 45%, ${tHex} 78%, ${pHex} 100%)`,
    borderGradientCss: `conic-gradient(from var(--nm-neon-angle, 0deg), ${pHex}, ${sHex}, ${tHex}, ${pHex})`,
    isDefaultFallback,
  };
}

export function getFallbackPaletteForSeed(seed: string): ArtworkNeonPalette {
  const idx = hashPaletteSeed(seed || 'nova-music') % FALLBACK_NEON_PAIRS.length;
  const [p, s, t] = FALLBACK_NEON_PAIRS[idx];
  return buildNeonPaletteFromHex(p, s, t, true);
}

/**
 * Extracts neon gradient palette directly from inline SVG artwork strings
 * (such as generated fallback covers) without needing canvas rasterization.
 */
export function extractPaletteFromSvgDataUrl(dataUrl: string, seed = ''): ArtworkNeonPalette | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/svg+xml')) return null;
  let decoded = dataUrl;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx !== -1) {
      decoded = decodeURIComponent(dataUrl.slice(commaIdx + 1));
    }
  } catch {
    decoded = dataUrl;
  }

  const matches = Array.from(decoded.matchAll(/stop-color=["']?(#[0-9a-f]{3,6})["']?/gi))
    .map((m) => m[1])
    .filter((hex) => {
      const rgb = hexToRgb(hex);
      if (!rgb) return false;
      const hsl = rgbToHsl(rgb);
      return hsl.l > 0.1 && hsl.l < 0.92;
    });

  if (matches.length === 0) {
    return getFallbackPaletteForSeed(seed || dataUrl);
  }

  const vibrantStops = matches.map((hex) => normalizeToNeonRgb(hexToRgb(hex)!));
  const first = vibrantStops[vibrantStops.length - 1] || vibrantStops[0];
  const primaryRgb = vibrantStops.length >= 2 ? vibrantStops[1] : first;
  let secondaryRgb = vibrantStops.length >= 3 ? vibrantStops[2] : vibrantStops[0];

  const pHsl = rgbToHsl(primaryRgb);
  const sHsl = rgbToHsl(secondaryRgb);
  if (hueDistance(pHsl.h, sHsl.h) < 24) {
    secondaryRgb = hslToRgb({
      h: (pHsl.h + 44) % 360,
      s: clamp(pHsl.s, 0.78, 0.96),
      l: 0.64,
    });
  }

  const tertiaryRgb = hslToRgb({
    h: (rgbToHsl(secondaryRgb).h + 28) % 360,
    s: 0.9,
    l: 0.68,
  });

  return buildNeonPaletteFromHex(rgbToHex(primaryRgb), rgbToHex(secondaryRgb), rgbToHex(tertiaryRgb), false);
}

interface ColorBucket {
  weight: number;
  rSum: number;
  gSum: number;
  bSum: number;
  avgHue: number;
  satWeight: number;
}

/**
 * Pure pixel quantizer: analyzes raw RGBA bitmap bytes from a song banner
 * and selects the dominant + contrasting neon hues for borders & flowing bars.
 */
export function extractPaletteFromPixels(
  pixels: Uint8ClampedArray | number[],
  seedKey = 'track'
): ArtworkNeonPalette {
  const hueBuckets = new Map<number, ColorBucket>();
  let totalChromaticWeight = 0;
  let totalVisiblePixels = 0;
  let lumaSum = 0;

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3];
    if (alpha < 128) continue;

    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const hsl = rgbToHsl({ r, g, b });
    totalVisiblePixels += 1;
    lumaSum += hsl.l;

    // Skip deep blacks and blown-out paper whites unless the whole cover is dark/white
    if (hsl.l < 0.08 || hsl.l > 0.94) continue;
    if (hsl.s < 0.14) continue;

    // Prioritize rich, mid-luminance saturated regions representative of cover art
    const midLumaWeight = 1 - Math.abs(hsl.l - 0.52) * 0.9;
    const chromaWeight = (0.35 + hsl.s * 1.9) * clamp(midLumaWeight, 0.28, 1.15);

    const bin = Math.floor(((hsl.h + 7.5) % 360) / 15);
    const existing = hueBuckets.get(bin);
    if (existing) {
      existing.weight += chromaWeight;
      existing.rSum += r * chromaWeight;
      existing.gSum += g * chromaWeight;
      existing.bSum += b * chromaWeight;
      existing.satWeight += hsl.s * chromaWeight;
    } else {
      hueBuckets.set(bin, {
        weight: chromaWeight,
        rSum: r * chromaWeight,
        gSum: g * chromaWeight,
        bSum: b * chromaWeight,
        avgHue: bin * 15,
        satWeight: hsl.s * chromaWeight,
      });
    }
    totalChromaticWeight += chromaWeight;
  }

  // Handle monochrome / B&W covers cleanly with cool ice-platinum + subtle seeded neon tint
  if (hueBuckets.size === 0 || totalChromaticWeight < Math.max(2, totalVisiblePixels * 0.04)) {
    const avgLuma = totalVisiblePixels > 0 ? lumaSum / totalVisiblePixels : 0.45;
    const coolHue = 195 + (hashPaletteSeed(seedKey) % 55); // sleek cyan..indigo tint
    const primary = rgbToHex(
      hslToRgb({
        h: coolHue,
        s: avgLuma > 0.55 ? 0.55 : 0.72,
        l: 0.72,
      })
    );
    const secondary = rgbToHex(
      hslToRgb({
        h: (coolHue + 34) % 360,
        s: 0.78,
        l: 0.64,
      })
    );
    const tertiary = rgbToHex(
      hslToRgb({
        h: (coolHue + 62) % 360,
        s: 0.82,
        l: 0.76,
      })
    );
    return buildNeonPaletteFromHex(primary, secondary, tertiary, false);
  }

  const sorted = Array.from(hueBuckets.values()).sort((a, b) => b.weight - a.weight);
  const topBucket = sorted[0];
  const rawPrimary: RgbColor = {
    r: topBucket.rSum / topBucket.weight,
    g: topBucket.gSum / topBucket.weight,
    b: topBucket.bSum / topBucket.weight,
  };
  const primaryNeon = normalizeToNeonRgb(rawPrimary, 0.61);
  const primaryHsl = rgbToHsl(primaryNeon);

  // Choose strongest distinct secondary hue (>= 30deg away), or synthesize analogous glow partner
  let secondaryBucket: ColorBucket | null = null;
  for (let i = 1; i < sorted.length; i++) {
    const candidate = sorted[i];
    if (candidate.weight < topBucket.weight * 0.14) break;
    const candRgb: RgbColor = {
      r: candidate.rSum / candidate.weight,
      g: candidate.gSum / candidate.weight,
      b: candidate.bSum / candidate.weight,
    };
    const candHsl = rgbToHsl(candRgb);
    if (hueDistance(primaryHsl.h, candHsl.h) >= 28) {
      secondaryBucket = candidate;
      break;
    }
  }

  let secondaryNeon: RgbColor;
  if (secondaryBucket) {
    secondaryNeon = normalizeToNeonRgb(
      {
        r: secondaryBucket.rSum / secondaryBucket.weight,
        g: secondaryBucket.gSum / secondaryBucket.weight,
        b: secondaryBucket.bSum / secondaryBucket.weight,
      },
      0.64
    );
  } else {
    // Pick harmonious offset direction that avoids drifting warm amber/orange into muddy chartreuse green
    const secOffset =
      primaryHsl.h >= 12 && primaryHsl.h <= 62
        ? -34 // amber/orange -> coral/rose/crimson
        : primaryHsl.h > 62 && primaryHsl.h < 155
        ? 36 // green -> emerald/teal
        : 38; // cool/pink/red -> violet/cyan/coral
    secondaryNeon = hslToRgb({
      h: (primaryHsl.h + secOffset + 360) % 360,
      s: clamp(primaryHsl.s, 0.8, 0.96),
      l: 0.64,
    });
  }

  const secondaryHsl = rgbToHsl(secondaryNeon);

  // Choose third crest hue if distinct from both primary & secondary, otherwise harmonious bright crest
  let tertiaryBucket: ColorBucket | null = null;
  for (let i = 1; i < sorted.length; i++) {
    const candidate = sorted[i];
    if (candidate === secondaryBucket || candidate.weight < topBucket.weight * 0.1) continue;
    const candHsl = rgbToHsl({
      r: candidate.rSum / candidate.weight,
      g: candidate.gSum / candidate.weight,
      b: candidate.bSum / candidate.weight,
    });
    if (
      hueDistance(primaryHsl.h, candHsl.h) >= 26 &&
      hueDistance(secondaryHsl.h, candHsl.h) >= 26
    ) {
      tertiaryBucket = candidate;
      break;
    }
  }

  const fallbackTertHue =
    primaryHsl.h >= 12 && primaryHsl.h <= 62
      ? (primaryHsl.h + 18) % 360
      : (secondaryHsl.h + 30) % 360;
  const tertiaryNeon = tertiaryBucket
    ? normalizeToNeonRgb(
        {
          r: tertiaryBucket.rSum / tertiaryBucket.weight,
          g: tertiaryBucket.gSum / tertiaryBucket.weight,
          b: tertiaryBucket.bSum / tertiaryBucket.weight,
        },
        0.69
      )
    : hslToRgb({
        h: fallbackTertHue,
        s: 0.92,
        l: 0.69,
      });

  return buildNeonPaletteFromHex(
    rgbToHex(primaryNeon),
    rgbToHex(secondaryNeon),
    rgbToHex(tertiaryNeon),
    false
  );
}

export function getCachedArtworkPalette(key: string): ArtworkNeonPalette | undefined {
  return paletteMemoryCache.get(key);
}

export function setCachedArtworkPalette(key: string, palette: ArtworkNeonPalette): void {
  if (!key) return;
  if (paletteMemoryCache.size >= 160) {
    const oldestKey = paletteMemoryCache.keys().next().value;
    if (oldestKey) paletteMemoryCache.delete(oldestKey);
  }
  paletteMemoryCache.set(key, palette);
}

/**
 * Loads an image URL (same-origin or CORS-enabled, with proxy fallback) onto a 24x24 canvas
 * and resolves its extracted banner neon palette.
 */
export async function resolveArtworkNeonPalette(
  artworkUrl: string,
  seedKey: string,
  buildProxyUrl?: (rawUrl: string) => string
): Promise<ArtworkNeonPalette> {
  const cacheKey = artworkUrl || `seed:${seedKey}`;
  const cached = getCachedArtworkPalette(cacheKey);
  if (cached) return cached;

  if (!artworkUrl) {
    const fb = getFallbackPaletteForSeed(seedKey);
    setCachedArtworkPalette(cacheKey, fb);
    return fb;
  }

  if (artworkUrl.startsWith('data:image/svg+xml')) {
    const svgPalette = extractPaletteFromSvgDataUrl(artworkUrl, seedKey) || getFallbackPaletteForSeed(seedKey);
    setCachedArtworkPalette(cacheKey, svgPalette);
    return svgPalette;
  }

  const sampleImage = (src: string, useCors: boolean): Promise<ArtworkNeonPalette | null> =>
    new Promise((resolve) => {
      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      if (useCors) {
        img.crossOrigin = 'anonymous';
      }
      let settled = false;
      const done = (val: ArtworkNeonPalette | null) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      const timer = setTimeout(() => done(null), 5000);

      img.onload = () => {
        clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          const size = 24;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            done(null);
            return;
          }
          ctx.drawImage(img, 0, 0, size, size);
          const imageData = ctx.getImageData(0, 0, size, size);
          done(extractPaletteFromPixels(imageData.data, seedKey));
        } catch {
          done(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        done(null);
      };
      img.src = src;
    });

  // 1. Direct CORS-enabled sample (works on mzstatic, saavncdn, dzcdn, ytimg, data URIs)
  const directPalette = await sampleImage(artworkUrl, true);
  if (directPalette) {
    setCachedArtworkPalette(cacheKey, directPalette);
    return directPalette;
  }

  // 2. Same-origin image proxy fallback if direct CDN omitted CORS headers
  if (buildProxyUrl && /^https?:\/\//i.test(artworkUrl)) {
    const proxied = await sampleImage(buildProxyUrl(artworkUrl), false);
    if (proxied) {
      setCachedArtworkPalette(cacheKey, proxied);
      return proxied;
    }
  }

  const fallback = getFallbackPaletteForSeed(seedKey);
  setCachedArtworkPalette(cacheKey, fallback);
  return fallback;
}
