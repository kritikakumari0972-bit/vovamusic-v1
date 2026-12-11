import { GestureConfig } from './playerCustomization';

export type RecognizedGestureAction =
  | 'next_track'
  | 'previous_track'
  | 'open_queue'
  | 'minimize_player'
  | 'seek_delta'
  | 'volume_delta'
  | 'brightness_delta'
  | 'none';

export interface SwipeVectorInput {
  deltaX: number;
  deltaY: number;
  elapsedMs: number;
  startXRatio: number; // 0..1 inside container width
  targetIsSeekBar?: boolean;
}

export interface GestureOutcome {
  action: RecognizedGestureAction;
  value?: number;
}

export function classifyGestureSwipe(
  input: SwipeVectorInput,
  config: GestureConfig
): GestureOutcome {
  const { deltaX, deltaY, elapsedMs, startXRatio, targetIsSeekBar } = input;
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);

  if (elapsedMs > 1200) {
    return { action: 'none' };
  }

  // Horizontal gesture
  if (absX > 56 && absX > absY * 1.45) {
    if (targetIsSeekBar && config.horizontalSeekSwipe) {
      const seekSec = Math.round((deltaX / 24) * Math.max(5, config.seekStepSeconds));
      return { action: 'seek_delta', value: seekSec };
    }
    if (config.swipeHorizontalTrack) {
      return { action: deltaX < 0 ? 'next_track' : 'previous_track' };
    }
    return { action: 'none' };
  }

  // Vertical gesture
  if (absY > 64 && absY > absX * 1.45) {
    // Quick swipe-up from lower half -> Queue; quick swipe-down -> Minimize
    if (absY > 92 && elapsedMs < 480) {
      if (deltaY < 0 && config.swipeUpQueue) return { action: 'open_queue' };
      if (deltaY > 0 && config.swipeDownMinimize) return { action: 'minimize_player' };
    }

    // Left / right edge vertical drag -> Brightness or Volume
    const deltaNorm = -deltaY / 260;
    if (startXRatio <= 0.35 && config.verticalLeftBrightness) {
      return { action: 'brightness_delta', value: deltaNorm };
    }
    if (startXRatio >= 0.65 && config.verticalRightVolume) {
      return { action: 'volume_delta', value: deltaNorm };
    }

    if (deltaY < 0 && config.swipeUpQueue) return { action: 'open_queue' };
    if (deltaY > 0 && config.swipeDownMinimize) return { action: 'minimize_player' };
  }

  return { action: 'none' };
}
