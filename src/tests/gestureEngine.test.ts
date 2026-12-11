import { describe, it, expect } from 'vitest';
import { classifyGestureSwipe } from '../services/player/gestureEngine';
import { DEFAULT_CUSTOMIZATION } from '../services/player/playerCustomization';

describe('gestureEngine', () => {
  const cfg = DEFAULT_CUSTOMIZATION.gestures;

  it('recognizes horizontal swipes for next and previous track', () => {
    expect(
      classifyGestureSwipe({ deltaX: -120, deltaY: 8, elapsedMs: 250, startXRatio: 0.5 }, cfg)
    ).toEqual({ action: 'next_track' });

    expect(
      classifyGestureSwipe({ deltaX: 120, deltaY: -4, elapsedMs: 250, startXRatio: 0.5 }, cfg)
    ).toEqual({ action: 'previous_track' });
  });

  it('computes seek delta when swiping horizontally on seek bar', () => {
    const outcome = classifyGestureSwipe(
      { deltaX: 72, deltaY: 0, elapsedMs: 220, startXRatio: 0.5, targetIsSeekBar: true },
      cfg
    );
    expect(outcome.action).toBe('seek_delta');
    expect(outcome.value).toBeGreaterThan(0);
  });

  it('routes quick vertical swipes to queue and minimize', () => {
    expect(
      classifyGestureSwipe({ deltaX: 5, deltaY: -120, elapsedMs: 260, startXRatio: 0.5 }, cfg)
    ).toEqual({ action: 'open_queue' });

    expect(
      classifyGestureSwipe({ deltaX: 5, deltaY: 120, elapsedMs: 260, startXRatio: 0.5 }, cfg)
    ).toEqual({ action: 'minimize_player' });
  });

  it('routes left/right slower vertical drags to brightness and volume', () => {
    const leftDrag = classifyGestureSwipe(
      { deltaX: 4, deltaY: -80, elapsedMs: 520, startXRatio: 0.2 },
      cfg
    );
    expect(leftDrag.action).toBe('brightness_delta');
    expect(leftDrag.value).toBeGreaterThan(0);

    const rightDrag = classifyGestureSwipe(
      { deltaX: 4, deltaY: 80, elapsedMs: 520, startXRatio: 0.85 },
      cfg
    );
    expect(rightDrag.action).toBe('volume_delta');
    expect(rightDrag.value).toBeLessThan(0);
  });

  it('ignores slow gestures exceeding timeout', () => {
    expect(
      classifyGestureSwipe({ deltaX: -150, deltaY: 0, elapsedMs: 1500, startXRatio: 0.5 }, cfg)
    ).toEqual({ action: 'none' });
  });
});
