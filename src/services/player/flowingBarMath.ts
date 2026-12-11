import { ArtworkNeonPalette } from '../../utils/artworkPalette';

export interface GradientStop {
  offset: number;
  color: string;
}

/**
 * Computes a clamped right-edge inset clip-path percentage string for
 * zero-squish, non-blinking flowing progress/volume bars.
 */
export function computeFlowClipPath(ratio: number): string {
  const safeRatio = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const insetRight = ((1 - safeRatio) * 100).toFixed(2);
  return `inset(0 ${insetRight}% 0 0 round 9999px)`;
}

/**
 * Computes paired GPU translate3d offsets so a full-width flowing gradient bar
 * crops cleanly to `ratio` inside an `overflow: hidden` mask without squishing
 * or CSS clip-path rasterization stalls.
 */
export function computeFlowOffsets(ratio: number): {
  maskTransform: string;
  barTransform: string;
} {
  const safeRatio = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const offsetPct = ((1 - safeRatio) * 100).toFixed(2);
  return {
    maskTransform: `translate3d(-${offsetPct}%, 0, 0)`,
    barTransform: `translate3d(${offsetPct}%, 0, 0)`,
  };
}

/**
 * Returns true only when backing store dimensions actually changed, preventing
 * synchronous canvas clearing during React re-renders.
 */
export function needsCanvasResize(
  currentWidth: number,
  currentHeight: number,
  targetWidth: number,
  targetHeight: number
): boolean {
  return currentWidth !== targetWidth || currentHeight !== targetHeight;
}

/**
 * Builds mathematically periodic gradient stops across [0..1] (representing 2x
 * bar width) so wrapping phase at 0.5 produces zero seam flicker.
 */
export function buildSeamlessGradientStops(palette: Pick<ArtworkNeonPalette, 'primary' | 'secondary' | 'tertiary'>): GradientStop[] {
  return [
    { offset: 0, color: palette.primary },
    { offset: 1 / 6, color: palette.secondary },
    { offset: 2 / 6, color: palette.tertiary },
    { offset: 0.5, color: palette.primary },
    { offset: 4 / 6, color: palette.secondary },
    { offset: 5 / 6, color: palette.tertiary },
    { offset: 1, color: palette.primary },
  ];
}
