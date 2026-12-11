import { describe, it, expect } from 'vitest';
import {
  computeFlowClipPath,
  computeFlowOffsets,
  needsCanvasResize,
  buildSeamlessGradientStops,
} from '../services/player/flowingBarMath';

describe('flowingBarMath', () => {
  it('computes clamped inset clip-path values across edge and mid ratios', () => {
    expect(computeFlowClipPath(0)).toBe('inset(0 100.00% 0 0 round 9999px)');
    expect(computeFlowClipPath(1)).toBe('inset(0 0.00% 0 0 round 9999px)');
    expect(computeFlowClipPath(0.25)).toBe('inset(0 75.00% 0 0 round 9999px)');
    expect(computeFlowClipPath(-0.4)).toBe('inset(0 100.00% 0 0 round 9999px)');
    expect(computeFlowClipPath(1.8)).toBe('inset(0 0.00% 0 0 round 9999px)');
    expect(computeFlowClipPath(Number.NaN)).toBe('inset(0 100.00% 0 0 round 9999px)');
  });

  it('computes paired GPU mask and counter-translate offsets cleanly', () => {
    expect(computeFlowOffsets(-0.2)).toEqual({
      maskTransform: 'translate3d(-100.00%, 0, 0)',
      barTransform: 'translate3d(100.00%, 0, 0)',
    });
    expect(computeFlowOffsets(0.35)).toEqual({
      maskTransform: 'translate3d(-65.00%, 0, 0)',
      barTransform: 'translate3d(65.00%, 0, 0)',
    });
    expect(computeFlowOffsets(1.2)).toEqual({
      maskTransform: 'translate3d(-0.00%, 0, 0)',
      barTransform: 'translate3d(0.00%, 0, 0)',
    });
  });

  it('guards canvas backing size changes so unchanged renders never clear canvas', () => {
    expect(needsCanvasResize(1120, 64, 1120, 64)).toBe(false);
    expect(needsCanvasResize(1120, 64, 1122, 64)).toBe(true);
    expect(needsCanvasResize(1120, 64, 1120, 32)).toBe(true);
  });

  it('produces periodic gradient stops where endpoints and midpoint match identically', () => {
    const stops = buildSeamlessGradientStops({
      primary: '#22d3ee',
      secondary: '#38bdf8',
      tertiary: '#a855f7',
    });
    expect(stops).toHaveLength(7);
    expect(stops[0].color).toBe('#22d3ee');
    expect(stops[3].offset).toBe(0.5);
    expect(stops[3].color).toBe(stops[0].color);
    expect(stops[6].offset).toBe(1);
    expect(stops[6].color).toBe(stops[0].color);
    expect(stops[1].color).toBe(stops[4].color);
    expect(stops[2].color).toBe(stops[5].color);
  });
});
