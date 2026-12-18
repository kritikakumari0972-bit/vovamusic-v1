import { LyricLine, LyricWord } from '../types/music';
import { ArtworkNeonPalette } from './artworkPalette';

export type LyricsViewMode = 'flow' | 'focus';
export type LyricsFontStyle = 'sans' | 'serif';
export type LyricsTextSize = 'sm' | 'md' | 'lg';
export type QuoteCardTheme = 'vibrant' | 'noir' | 'paper';
export type QuoteCardAspect = 'portrait' | 'square';

export interface LyricsPreferences {
  viewMode: LyricsViewMode;
  fontStyle: LyricsFontStyle;
  textSize: LyricsTextSize;
  depthBlur: boolean;
}

export const DEFAULT_LYRICS_PREFS: LyricsPreferences = {
  viewMode: 'flow',
  fontStyle: 'sans',
  textSize: 'md',
  depthBlur: true,
};

export interface LyricWordSpan {
  text: string;
  startMs: number;
  endMs: number;
}

export interface ActiveLyricState {
  /** Index of the currently active vocal (or marker) line, or -1 before the first line */
  activeIndex: number;
  /** True when the track is currently inside an intro, instrumental marker, or long interlude */
  isInstrumentalBreak: boolean;
  /** Normalized 0..1 progress through the active instrumental break / countdown */
  breakProgress: number;
  /** Slot key identifying where the interlude dots sit (-1 = intro, else index of line preceding the gap) */
  breakSlotIndex: number;
  /** Estimated start/end bounds (in track ms, post-offset) of the active line's vocal delivery */
  lineStartMs: number;
  lineEndMs: number;
  /** Normalized 0..1 progress through the active line's vocal delivery */
  lineProgress: number;
}

export const MIN_INTRO_BREAK_MS = 2600;
export const MIN_INTERLUDE_GAP_MS = 4200;
export const MIN_LYRICS_OFFSET_MS = -5000;
export const MAX_LYRICS_OFFSET_MS = 5000;

const PREFS_STORAGE_KEY = 'novamusic:lyrics-prefs:v1';
const OFFSETS_STORAGE_KEY = 'novamusic:lyrics-offsets:v1';
const MAX_STORED_OFFSETS = 80;

const INSTRUMENTAL_TEXT_RE =
  /^(?:[♪♫♬♩•·.\-–—~*\s]+|[\[(]\s*(?:instrumental|music|interlude|intro|outro|solo|break|ad[\s-]?lib)\s*[\])])$/i;

const INLINE_WORD_TAG_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const LINE_TIME_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function parseTimestampFractionMs(rawFrac: string | undefined): number {
  if (!rawFrac) return 0;
  if (rawFrac.length === 1) return parseInt(rawFrac, 10) * 100;
  if (rawFrac.length === 2) return parseInt(rawFrac, 10) * 10;
  return parseInt(rawFrac.slice(0, 3), 10);
}

/** Returns true for empty spacers, musical-note markers, or explicit [Instrumental] labels. */
export function isInstrumentalLine(text: string | undefined | null): boolean {
  const trimmed = String(text || '').trim();
  if (!trimmed) return true;
  return INSTRUMENTAL_TEXT_RE.test(trimmed);
}

/**
 * Parses enhanced LRC inline word timestamps (e.g. `<00:12.34>Hello <00:12.90>world`)
 * when present. Returns undefined for standard line-synced LRC.
 */
export function parseEnhancedLrcWords(
  rawLineBody: string,
  lineStartMs: number,
  offsetMs = 0
): LyricWord[] | undefined {
  const body = rawLineBody.replace(LINE_TIME_TAG_RE, '').trim();
  if (!body || !body.includes('<')) return undefined;

  INLINE_WORD_TAG_RE.lastIndex = 0;
  const matches: Array<{ index: number; endIndex: number; timeMs: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = INLINE_WORD_TAG_RE.exec(body)) !== null) {
    const mins = parseInt(m[1], 10);
    const secs = parseInt(m[2], 10);
    const frac = parseTimestampFractionMs(m[3]);
    const timeMs = Math.max(0, mins * 60000 + secs * 1000 + frac + offsetMs);
    matches.push({ index: m.index, endIndex: m.index + m[0].length, timeMs });
  }
  if (matches.length === 0) return undefined;

  const words: LyricWord[] = [];
  const leading = body.slice(0, matches[0].index).trim();
  if (leading) {
    for (const token of leading.split(/\s+/).filter(Boolean)) {
      words.push({ timeMs: lineStartMs, text: token });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const segStart = matches[i].endIndex;
    const segEnd = i + 1 < matches.length ? matches[i + 1].index : body.length;
    const chunk = body.slice(segStart, segEnd).replace(/\s+/g, ' ').trim();
    if (!chunk) {
      // Closing timestamp tag at end of previous word
      if (words.length > 0 && words[words.length - 1].endMs === undefined) {
        words[words.length - 1].endMs = Math.max(words[words.length - 1].timeMs + 60, matches[i].timeMs);
      }
      continue;
    }
    const tokens = chunk.split(/\s+/).filter(Boolean);
    const nextTime = i + 1 < matches.length ? matches[i + 1].timeMs : undefined;
    if (tokens.length === 1) {
      words.push({
        timeMs: matches[i].timeMs,
        endMs: nextTime && nextTime > matches[i].timeMs ? nextTime : undefined,
        text: tokens[0],
      });
    } else {
      const spanDur = nextTime && nextTime > matches[i].timeMs ? nextTime - matches[i].timeMs : tokens.length * 260;
      const step = spanDur / tokens.length;
      for (let t = 0; t < tokens.length; t++) {
        words.push({
          timeMs: Math.round(matches[i].timeMs + t * step),
          endMs: Math.round(matches[i].timeMs + (t + 1) * step),
          text: tokens[t],
        });
      }
    }
  }

  if (words.length === 0) return undefined;
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i].endMs === undefined) {
      words[i].endMs = Math.max(words[i].timeMs + 60, words[i + 1].timeMs);
    }
  }
  return words;
}

/**
 * Estimates natural sung delivery duration so a short phrase right before a long
 * guitar solo finishes smoothly instead of stretching over 20+ seconds.
 */
export function estimateSpokenDurationMs(text: string, availableGapMs: number): number {
  const safeGap = Math.max(400, availableGapMs);
  if (isInstrumentalLine(text)) return safeGap;
  const trimmed = text.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const charCount = Array.from(trimmed).length;
  const natural = Math.max(2200, Math.min(8200, wordCount * 420 + charCount * 32));
  if (safeGap <= natural + MIN_INTERLUDE_GAP_MS) {
    return safeGap;
  }
  return natural;
}

/** Returns the index of the next non-instrumental vocal line strictly after `fromIndex`. */
export function findNextVocalIndex(lines: LyricLine[], fromIndex: number): number {
  for (let i = Math.max(0, fromIndex + 1); i < lines.length; i++) {
    if (!isInstrumentalLine(lines[i].text)) return i;
  }
  return -1;
}

/**
 * Computes the active line index, vocal progress, and instrumental-break countdown
 * in one consistent pass using an optional user sync offset (positive = lyrics appear earlier).
 */
export function findActiveLyricState(
  lines: LyricLine[],
  timeMs: number,
  offsetMs = 0,
  totalDurationMs = 180000
): ActiveLyricState {
  if (!lines || lines.length === 0) {
    return {
      activeIndex: -1,
      isInstrumentalBreak: false,
      breakProgress: 0,
      breakSlotIndex: -1,
      lineStartMs: 0,
      lineEndMs: 0,
      lineProgress: 0,
    };
  }

  // Tiny 70ms perceptual lead so the eye lands right on the vocal attack
  const effectiveMs = timeMs + offsetMs + 70;
  const safeTotalMs = Math.max(totalDurationMs || 0, lines[lines.length - 1].timeMs + 4500, 10000);

  const firstVocalIdx = findNextVocalIndex(lines, -1);
  if (firstVocalIdx === -1) {
    return {
      activeIndex: -1,
      isInstrumentalBreak: true,
      breakProgress: clamp01(effectiveMs / safeTotalMs),
      breakSlotIndex: -1,
      lineStartMs: 0,
      lineEndMs: safeTotalMs,
      lineProgress: 0,
    };
  }

  const firstVocalMs = lines[firstVocalIdx].timeMs;
  if (effectiveMs < firstVocalMs) {
    const showIntro = firstVocalMs >= MIN_INTRO_BREAK_MS;
    return {
      activeIndex: -1,
      isInstrumentalBreak: showIntro,
      breakProgress: showIntro ? clamp01(Math.max(0, effectiveMs) / firstVocalMs) : 0,
      breakSlotIndex: -1,
      lineStartMs: 0,
      lineEndMs: firstVocalMs,
      lineProgress: 0,
    };
  }

  // Binary search for the latest line whose timestamp <= effectiveMs
  let lo = 0;
  let hi = lines.length - 1;
  let idx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= effectiveMs) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const currentLine = lines[idx];
  const nextVocalIdx = findNextVocalIndex(lines, idx);
  const nextVocalMs = nextVocalIdx >= 0 ? lines[nextVocalIdx].timeMs : safeTotalMs;

  if (isInstrumentalLine(currentLine.text)) {
    // Walk back to the start of consecutive instrumental markers
    let breakStartIdx = idx;
    while (breakStartIdx > 0 && isInstrumentalLine(lines[breakStartIdx - 1].text)) {
      breakStartIdx--;
    }
    const breakStartMs = lines[breakStartIdx].timeMs;
    const span = Math.max(400, nextVocalMs - breakStartMs);
    return {
      activeIndex: idx,
      isInstrumentalBreak: nextVocalIdx >= 0 || span >= MIN_INTRO_BREAK_MS,
      breakProgress: clamp01((effectiveMs - breakStartMs) / span),
      breakSlotIndex: breakStartIdx,
      lineStartMs: breakStartMs,
      lineEndMs: nextVocalMs,
      lineProgress: clamp01((effectiveMs - breakStartMs) / span),
    };
  }

  const nextLine = idx + 1 < lines.length ? lines[idx + 1] : null;
  const rawNextMs = nextLine ? nextLine.timeMs : safeTotalMs;
  const rawGapMs = Math.max(400, rawNextMs - currentLine.timeMs);
  const spokenDur = estimateSpokenDurationMs(currentLine.text, rawGapMs);
  const vocalEndMs = currentLine.timeMs + spokenDur;

  if (nextLine && !isInstrumentalLine(nextLine.text) && rawGapMs - spokenDur >= MIN_INTERLUDE_GAP_MS) {
    if (effectiveMs >= vocalEndMs) {
      const breakSpan = Math.max(400, rawNextMs - vocalEndMs);
      return {
        activeIndex: idx,
        isInstrumentalBreak: true,
        breakProgress: clamp01((effectiveMs - vocalEndMs) / breakSpan),
        breakSlotIndex: idx,
        lineStartMs: currentLine.timeMs,
        lineEndMs: vocalEndMs,
        lineProgress: 1,
      };
    }
  }

  return {
    activeIndex: idx,
    isInstrumentalBreak: false,
    breakProgress: 0,
    breakSlotIndex: -999,
    lineStartMs: currentLine.timeMs,
    lineEndMs: vocalEndMs,
    lineProgress: clamp01((effectiveMs - currentLine.timeMs) / Math.max(250, vocalEndMs - currentLine.timeMs)),
  };
}

/**
 * Returns the set of line indices that naturally precede a silent interlude (without
 * an explicit `♪` marker line), plus `-1` when there is a real intro countdown.
 */
export function findImplicitBreakSlots(lines: LyricLine[]): Set<number> {
  const slots = new Set<number>();
  if (!lines || lines.length === 0) return slots;
  const firstVocalIdx = findNextVocalIndex(lines, -1);
  if (firstVocalIdx >= 0 && lines[firstVocalIdx].timeMs >= MIN_INTRO_BREAK_MS) {
    slots.add(-1);
  }
  for (let i = 0; i < lines.length - 1; i++) {
    if (isInstrumentalLine(lines[i].text)) continue;
    if (isInstrumentalLine(lines[i + 1].text)) continue;
    const gap = lines[i + 1].timeMs - lines[i].timeMs;
    const spoken = estimateSpokenDurationMs(lines[i].text, gap);
    if (gap - spoken >= MIN_INTERLUDE_GAP_MS) {
      slots.add(i);
    }
  }
  return slots;
}

/**
 * Splits a synced line into word-level timing spans for smooth 60fps word illumination.
 * Only splits on whitespace so Devanagari, Punjabi, Tamil, and Arabic ligatures stay intact.
 */
export function computeLineWordSpans(
  text: string,
  lineStartMs: number,
  lineEndMs: number,
  explicitWords?: LyricWord[]
): LyricWordSpan[] {
  const trimmed = String(text || '').trim();
  if (!trimmed || isInstrumentalLine(trimmed)) return [];

  const safeEnd = Math.max(lineStartMs + 280, lineEndMs);

  if (explicitWords && explicitWords.length > 0) {
    return explicitWords
      .filter((w) => w.text.trim().length > 0)
      .map((w, i, arr) => {
        const startMs = Math.max(lineStartMs, Math.min(safeEnd - 60, w.timeMs));
        const fallbackEnd = i + 1 < arr.length ? arr[i + 1].timeMs : safeEnd;
        const endMs = Math.max(startMs + 60, Math.min(safeEnd, w.endMs ?? fallbackEnd));
        return { text: w.text, startMs, endMs };
      });
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const rawDur = safeEnd - lineStartMs;
  const tailPad = rawDur > 2600 ? Math.min(480, rawDur * 0.12) : Math.min(120, rawDur * 0.06);
  const usableDur = Math.max(240, rawDur - tailPad);

  if (tokens.length === 1) {
    return [{ text: tokens[0], startMs: lineStartMs, endMs: lineStartMs + usableDur }];
  }

  const weights = tokens.map((tok) => {
    const coreLen = Array.from(tok.replace(/[^\p{L}\p{N}]/gu, '')).length;
    let w = Math.max(1.5, coreLen * 0.85 + 1.0);
    if (/[,;:]$/.test(tok)) w += 1.6;
    else if (/[.!?…]$/.test(tok)) w += 2.2;
    return w;
  });
  const totalWeight = weights.reduce((acc, v) => acc + v, 0);

  let cursor = lineStartMs;
  return tokens.map((tok, i) => {
    const share = (weights[i] / totalWeight) * usableDur;
    const startMs = cursor;
    const endMs = i === tokens.length - 1 ? lineStartMs + usableDur : cursor + Math.max(70, share);
    cursor = endMs;
    return { text: tok, startMs, endMs };
  });
}

export function formatLrcTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const cs = Math.floor((safe % 1000) / 10);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

export function formatClockSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function clampLyricsOffsetMs(offsetMs: number): number {
  if (!Number.isFinite(offsetMs)) return 0;
  const rounded = Math.round(offsetMs / 50) * 50;
  return Math.max(MIN_LYRICS_OFFSET_MS, Math.min(MAX_LYRICS_OFFSET_MS, rounded));
}

export function formatOffsetLabel(offsetMs: number): string {
  const sec = offsetMs / 1000;
  if (Math.abs(sec) < 0.025) return '0.0s';
  return `${sec > 0 ? '+' : ''}${sec.toFixed(1)}s`;
}

export function loadLyricsPrefs(): LyricsPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_LYRICS_PREFS;
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_LYRICS_PREFS;
    const parsed = JSON.parse(raw) as Partial<LyricsPreferences>;
    return {
      viewMode: parsed.viewMode === 'focus' ? 'focus' : 'flow',
      fontStyle: parsed.fontStyle === 'serif' ? 'serif' : 'sans',
      textSize: parsed.textSize === 'sm' || parsed.textSize === 'lg' ? parsed.textSize : 'md',
      depthBlur: typeof parsed.depthBlur === 'boolean' ? parsed.depthBlur : true,
    };
  } catch {
    return DEFAULT_LYRICS_PREFS;
  }
}

export function saveLyricsPrefs(prefs: LyricsPreferences): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

export function loadLyricsOffset(trackId: string): number {
  if (!trackId) return 0;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(OFFSETS_STORAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, { v: number; t: number }>;
    const entry = map[trackId];
    return entry && typeof entry.v === 'number' ? clampLyricsOffsetMs(entry.v) : 0;
  } catch {
    return 0;
  }
}

export function saveLyricsOffset(trackId: string, offsetMs: number): void {
  if (!trackId) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(OFFSETS_STORAGE_KEY);
    const map: Record<string, { v: number; t: number }> = raw ? JSON.parse(raw) : {};
    const clamped = clampLyricsOffsetMs(offsetMs);
    if (clamped === 0) {
      delete map[trackId];
    } else {
      map[trackId] = { v: clamped, t: Date.now() };
    }
    const keys = Object.keys(map);
    if (keys.length > MAX_STORED_OFFSETS) {
      keys
        .sort((a, b) => (map[a]?.t || 0) - (map[b]?.t || 0))
        .slice(0, keys.length - MAX_STORED_OFFSETS)
        .forEach((k) => delete map[k]);
    }
    window.localStorage.setItem(OFFSETS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

/** Splits plain (unsynced) lyrics into readable stanza arrays while preserving line breaks. */
export function splitPlainLyricsIntoStanzas(plainLyrics: string): string[][] {
  if (!plainLyrics) return [];
  return plainLyrics
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    )
    .filter((lines) => lines.length > 0);
}

export interface RenderQuoteCardOptions {
  lines: string[];
  title: string;
  artist: string;
  artworkImage: HTMLImageElement | null;
  palette: ArtworkNeonPalette;
  theme: QuoteCardTheme;
  aspect: QuoteCardAspect;
  fontStyle: LyricsFontStyle;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  paragraphs: string[],
  maxWidth: number
): Array<{ text: string; isParaStart: boolean }> {
  const out: Array<{ text: string; isParaStart: boolean }> = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    let firstInPara = true;
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        out.push({ text: current, isParaStart: firstInPara });
        firstInPara = false;
        current = word;
      }
    }
    if (current) {
      out.push({ text: current, isParaStart: firstInPara });
    }
  }
  return out;
}

/**
 * Renders a high-resolution shareable lyric quote poster onto the given HTML5 canvas.
 */
export function renderLyricQuoteCardCanvas(
  canvas: HTMLCanvasElement,
  opts: RenderQuoteCardOptions
): void {
  const width = 1080;
  const height = opts.aspect === 'portrait' ? 1350 : 1080;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isPaper = opts.theme === 'paper';
  const isNoir = opts.theme === 'noir';
  const textColor = isPaper ? '#14131a' : '#ffffff';
  const mutedColor = isPaper ? 'rgba(20, 19, 26, 0.62)' : 'rgba(255, 255, 255, 0.68)';
  const hairlineColor = isPaper ? 'rgba(20, 19, 26, 0.14)' : 'rgba(255, 255, 255, 0.16)';

  // 1. Background surface
  if (isPaper) {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#f4efe6');
    bg.addColorStop(1, '#e8e0d2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const wash = ctx.createRadialGradient(width * 0.85, height * 0.12, 40, width * 0.85, height * 0.12, 680);
    wash.addColorStop(0, `rgba(${opts.palette.rgbPrimary}, 0.16)`);
    wash.addColorStop(1, 'rgba(244, 239, 230, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
  } else if (isNoir) {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0c0d14');
    bg.addColorStop(0.55, '#07080d');
    bg.addColorStop(1, '#11101a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const rim = ctx.createRadialGradient(width * 0.2, height * 0.18, 20, width * 0.2, height * 0.18, 720);
    rim.addColorStop(0, `rgba(${opts.palette.rgbPrimary}, 0.22)`);
    rim.addColorStop(1, 'rgba(7, 8, 13, 0)');
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, width, height);
  } else {
    // Vibrant artwork-tinted living backdrop
    ctx.fillStyle = '#090912';
    ctx.fillRect(0, 0, width, height);

    const baseGrad = ctx.createLinearGradient(0, 0, width, height);
    baseGrad.addColorStop(0, `rgba(${opts.palette.rgbPrimary}, 0.88)`);
    baseGrad.addColorStop(0.5, `rgba(${opts.palette.rgbSecondary}, 0.56)`);
    baseGrad.addColorStop(1, '#090a14');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    const glowA = ctx.createRadialGradient(width * 0.16, height * 0.14, 30, width * 0.16, height * 0.14, 780);
    glowA.addColorStop(0, `rgba(${opts.palette.rgbPrimary}, 0.65)`);
    glowA.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glowA;
    ctx.fillRect(0, 0, width, height);

    const glowB = ctx.createRadialGradient(width * 0.88, height * 0.78, 30, width * 0.88, height * 0.78, 740);
    glowB.addColorStop(0, `rgba(${opts.palette.rgbSecondary}, 0.52)`);
    glowB.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glowB;
    ctx.fillRect(0, 0, width, height);

    // Measured readability scrim
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(6, 7, 14, 0.34)');
    scrim.addColorStop(0.5, 'rgba(6, 7, 14, 0.44)');
    scrim.addColorStop(1, 'rgba(6, 7, 14, 0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle architectural inner border
  const pad = 92;
  ctx.strokeStyle = hairlineColor;
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, 36, 36, width - 72, height - 72, 44);
  ctx.stroke();

  // 2. Top-left minimal opening quote glyph
  const displayFamily =
    opts.fontStyle === 'serif'
      ? '"Fraunces", Georgia, serif'
      : '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  ctx.fillStyle = isPaper ? `rgba(${opts.palette.rgbPrimary}, 0.55)` : 'rgba(255, 255, 255, 0.36)';
  ctx.font = `700 108px "Fraunces", Georgia, serif`;
  ctx.textBaseline = 'top';
  ctx.fillText('“', pad - 8, opts.aspect === 'portrait' ? 118 : 96);

  // 3. Lyric lines (auto-sized to fit the middle zone cleanly without clipping)
  const topY = opts.aspect === 'portrait' ? 255 : 210;
  const footerHeight = 200;
  const maxTextHeight = height - topY - footerHeight - 72;
  const maxTextWidth = width - pad * 2;
  const selectedLines = opts.lines.slice(0, 4).filter((l) => l.trim().length > 0);
  const safeLines = selectedLines.length > 0 ? selectedLines : ['…'];

  let fontSize = opts.aspect === 'portrait' ? 76 : 66;
  let wrapped: Array<{ text: string; isParaStart: boolean }> = [];
  let lineHeight = fontSize * 1.24;
  let paraGap = fontSize * 0.34;
  let totalTextHeight = 0;

  const fontWeight = opts.fontStyle === 'serif' ? '600' : '800';
  while (fontSize >= 36) {
    ctx.font = `${fontWeight} ${fontSize}px ${displayFamily}`;
    wrapped = wrapCanvasLines(ctx, safeLines, maxTextWidth);
    lineHeight = fontSize * 1.24;
    paraGap = fontSize * 0.32;
    totalTextHeight = wrapped.reduce(
      (sum, row, idx) => sum + lineHeight + (idx > 0 && row.isParaStart ? paraGap : 0),
      0
    );
    if (totalTextHeight <= maxTextHeight) break;
    fontSize -= 4;
  }

  let cursorY = topY + Math.max(0, (maxTextHeight - totalTextHeight) * 0.44);
  ctx.fillStyle = textColor;
  ctx.textBaseline = 'top';
  for (let i = 0; i < wrapped.length; i++) {
    if (i > 0 && wrapped[i].isParaStart) {
      cursorY += paraGap;
    }
    ctx.fillText(wrapped[i].text, pad, cursorY);
    cursorY += lineHeight;
  }

  // 4. Footer hairline + artwork + track metadata
  const footerTop = height - footerHeight;
  ctx.strokeStyle = hairlineColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, footerTop);
  ctx.lineTo(width - pad, footerTop);
  ctx.stroke();

  const artSize = 104;
  const artX = pad;
  const artY = footerTop + Math.round((footerHeight - artSize - 32) * 0.5);

  ctx.save();
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 22);
  ctx.clip();
  if (opts.artworkImage && opts.artworkImage.naturalWidth > 0) {
    const iw = opts.artworkImage.naturalWidth;
    const ih = opts.artworkImage.naturalHeight;
    const scale = Math.max(artSize / iw, artSize / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(opts.artworkImage, artX + (artSize - dw) / 2, artY + (artSize - dh) / 2, dw, dh);
  } else {
    const fallbackGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    fallbackGrad.addColorStop(0, opts.palette.primary);
    fallbackGrad.addColorStop(1, opts.palette.secondary);
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(artX, artY, artSize, artSize);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((opts.title || '♪').trim().charAt(0).toUpperCase() || '♪', artX + artSize / 2, artY + artSize / 2 + 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.strokeStyle = hairlineColor;
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 22);
  ctx.stroke();

  const metaX = artX + artSize + 30;
  const metaMaxW = width - metaX - pad;
  const truncate = (str: string, maxW: number): string => {
    if (ctx.measureText(str).width <= maxW) return str;
    let s = str;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
      s = s.slice(0, -1);
    }
    return `${s.trimEnd()}…`;
  };

  ctx.fillStyle = textColor;
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(truncate(opts.title || 'Untitled', metaMaxW), metaX, artY + 14);

  ctx.fillStyle = mutedColor;
  ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncate(opts.artist || '', metaMaxW), metaX, artY + 58);
}
