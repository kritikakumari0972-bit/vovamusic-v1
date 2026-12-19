import { PlayerLayoutId } from './playbackMemory';
import {
  DEFAULT_LYRIC_ANIMATION_ID,
  LyricAnimationId,
  resolveLyricAnimationId,
} from './lyricAnimations';

export type ArtworkDisplayStyle = 'square' | 'rounded' | 'circle' | 'vinyl' | 'card3d';
export type SeekBarStyle = 'wave' | 'waveform' | 'neon_bar' | 'minimal';
export type ButtonShapeStyle = 'rounded' | 'pill' | 'sharp';
export type PerformanceProfileId =
  | 'battery_saver'
  | 'balanced'
  | 'high_performance'
  | 'visual_experience'
  | 'custom';

export interface GestureConfig {
  swipeHorizontalTrack: boolean;
  swipeUpQueue: boolean;
  swipeDownMinimize: boolean;
  doubleTapArtworkLike: boolean;
  longPressArtworkDetails: boolean;
  horizontalSeekSwipe: boolean;
  verticalRightVolume: boolean;
  verticalLeftBrightness: boolean;
  doubleTapPlayPause: boolean;
  seekStepSeconds: number; // 5 | 10 | 15 | 30
}

export interface PlayerCustomizationSettings {
  playerLayout: PlayerLayoutId;
  artworkStyle: ArtworkDisplayStyle;
  parallax3dEnabled: boolean;
  animatedArtworkGlow: boolean;
  dynamicBannerNeon: boolean;
  seekBarStyle: SeekBarStyle;
  buttonShape: ButtonShapeStyle;
  amoledPureBlack: boolean;
  blurIntensity: 'off' | 'subtle' | 'rich';
  cornerRadiusScale: 'compact' | 'normal' | 'plush';
  transparencyLevel: number; // 65 to 100
  showLyricsInPlayer: boolean;
  showTechBadgeInPlayer: boolean;
  performanceProfile: PerformanceProfileId;
  particleRainEnabled: boolean;
  reduceAnimations: boolean;
  visualizerMaxFps: 30 | 60;
  lyricAnimation: LyricAnimationId;
  gestures: GestureConfig;
}

export const PLAYER_LAYOUTS: Array<{
  id: PlayerLayoutId;
  name: string;
  description: string;
}> = [
  { id: 'classic', name: 'Classic Studio', description: 'Balanced artwork stage with transport and neon aura' },
  { id: 'minimal', name: 'Minimal Zen', description: 'Clean distraction-free artwork and essential controls' },
  { id: 'premium', name: 'Premium 3D', description: 'Elevated 3D tilt parallax art with live visualizer deck' },
  { id: 'fullscreen', name: 'Fullscreen Immersion', description: 'Edge-to-edge album ambience with large visualizer backdrop' },
  { id: 'glass', name: 'Glassmorphism', description: 'Translucent frosted glass control cards over blurred cover' },
  { id: 'amoled', name: 'AMOLED Pure Black', description: 'True #000000 OLED canvas with high-contrast violet & sky highlights' },
  { id: 'artwork_focused', name: 'Artwork-Focused', description: 'XL hero album cover showcase with compact transport strip' },
  { id: 'vinyl', name: 'Vinyl Turntable', description: 'Spinning analog platter deck with tonearm & sleeve card' },
  { id: 'visualizer_focused', name: 'Visualizer Stage', description: 'Primary real-time audio spectrum centerpiece' },
  { id: 'compact', name: 'Compact Split', description: 'Side-by-side desktop deck optimized for smaller viewports' },
  { id: 'custom', name: 'Custom Studio', description: 'Mix and match all artwork, seek bar, visualizer & chrome rules' },
];

export const PERFORMANCE_PROFILES: Record<
  Exclude<PerformanceProfileId, 'custom'>,
  {
    label: string;
    description: string;
    particleRainEnabled: boolean;
    blurIntensity: 'off' | 'subtle' | 'rich';
    parallax3dEnabled: boolean;
    visualizerMaxFps: 30 | 60;
    reduceAnimations: boolean;
  }
> = {
  battery_saver: {
    label: 'Battery Saver',
    description: 'Turns off ambient rain, heavy blurs, and caps visualizer frame rate at 30fps',
    particleRainEnabled: false,
    blurIntensity: 'off',
    parallax3dEnabled: false,
    visualizerMaxFps: 30,
    reduceAnimations: true,
  },
  balanced: {
    label: 'Balanced',
    description: 'Smooth playback & subtle GPU blurs while preserving battery life',
    particleRainEnabled: false,
    blurIntensity: 'subtle',
    parallax3dEnabled: true,
    visualizerMaxFps: 60,
    reduceAnimations: false,
  },
  high_performance: {
    label: 'High Performance',
    description: 'Fast transitions with zero decorative background overhead',
    particleRainEnabled: false,
    blurIntensity: 'subtle',
    parallax3dEnabled: false,
    visualizerMaxFps: 60,
    reduceAnimations: false,
  },
  visual_experience: {
    label: 'Visual Experience',
    description: 'Full ambient particles, rich frosted glass blur, 3D tilt parallax & 60fps FX',
    particleRainEnabled: true,
    blurIntensity: 'rich',
    parallax3dEnabled: true,
    visualizerMaxFps: 60,
    reduceAnimations: false,
  },
};

export const DEFAULT_CUSTOMIZATION: PlayerCustomizationSettings = {
  playerLayout: 'premium',
  artworkStyle: 'card3d',
  parallax3dEnabled: true,
  animatedArtworkGlow: true,
  dynamicBannerNeon: true,
  seekBarStyle: 'wave',
  buttonShape: 'rounded',
  amoledPureBlack: false,
  blurIntensity: 'subtle',
  cornerRadiusScale: 'normal',
  transparencyLevel: 88,
  showLyricsInPlayer: false,
  showTechBadgeInPlayer: true,
  performanceProfile: 'balanced',
  particleRainEnabled: false,
  reduceAnimations: false,
  visualizerMaxFps: 60,
  lyricAnimation: DEFAULT_LYRIC_ANIMATION_ID,
  gestures: {
    swipeHorizontalTrack: true,
    swipeUpQueue: true,
    swipeDownMinimize: true,
    doubleTapArtworkLike: true,
    longPressArtworkDetails: true,
    horizontalSeekSwipe: true,
    verticalRightVolume: true,
    verticalLeftBrightness: true,
    doubleTapPlayPause: true,
    seekStepSeconds: 10,
  },
};

const CUSTOMIZATION_STORAGE_KEY = 'novamusic_player_customization_v1';

export function loadPlayerCustomization(): PlayerCustomizationSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_CUSTOMIZATION, gestures: { ...DEFAULT_CUSTOMIZATION.gestures } };
    }
    const raw = window.localStorage.getItem(CUSTOMIZATION_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_CUSTOMIZATION, gestures: { ...DEFAULT_CUSTOMIZATION.gestures } };
    }
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CUSTOMIZATION,
      ...parsed,
      lyricAnimation: resolveLyricAnimationId(parsed?.lyricAnimation),
      gestures: {
        ...DEFAULT_CUSTOMIZATION.gestures,
        ...(parsed?.gestures || {}),
        seekStepSeconds: [5, 10, 15, 30].includes(Number(parsed?.gestures?.seekStepSeconds))
          ? Number(parsed.gestures.seekStepSeconds)
          : 10,
      },
    };
  } catch {
    return { ...DEFAULT_CUSTOMIZATION, gestures: { ...DEFAULT_CUSTOMIZATION.gestures } };
  }
}

export function applyCustomizationToDom(settings: PlayerCustomizationSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (settings.amoledPureBlack || settings.playerLayout === 'amoled') {
    root.setAttribute('data-nm-amoled', 'true');
  } else {
    root.removeAttribute('data-nm-amoled');
  }
  if (settings.reduceAnimations) {
    root.setAttribute('data-nm-reduced-fx', 'true');
  } else {
    root.removeAttribute('data-nm-reduced-fx');
  }
  const blurPx = settings.blurIntensity === 'off' ? '0px' : settings.blurIntensity === 'rich' ? '24px' : '12px';
  const radiusCard =
    settings.cornerRadiusScale === 'compact'
      ? '0.85rem'
      : settings.cornerRadiusScale === 'plush'
      ? '1.75rem'
      : '1.25rem';
  root.style.setProperty('--nm-custom-blur', blurPx);
  root.style.setProperty('--nm-custom-radius', radiusCard);
  root.style.setProperty('--nm-custom-opacity', `${Math.max(0.65, Math.min(1, settings.transparencyLevel / 100))}`);
}

export function savePlayerCustomization(settings: PlayerCustomizationSettings): void {
  try {
    applyCustomizationToDom(settings);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CUSTOMIZATION_STORAGE_KEY, JSON.stringify(settings));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('novamusic:customization-changed', { detail: settings }));
    }
  } catch {}
}

export function computePerformanceProfileSettings(
  current: PlayerCustomizationSettings,
  profileId: Exclude<PerformanceProfileId, 'custom'>
): PlayerCustomizationSettings {
  const preset = PERFORMANCE_PROFILES[profileId];
  return {
    ...current,
    performanceProfile: profileId,
    particleRainEnabled: preset.particleRainEnabled,
    blurIntensity: preset.blurIntensity,
    parallax3dEnabled: preset.parallax3dEnabled,
    visualizerMaxFps: preset.visualizerMaxFps,
    reduceAnimations: preset.reduceAnimations,
  };
}

export function applyPerformanceProfile(
  current: PlayerCustomizationSettings,
  profileId: Exclude<PerformanceProfileId, 'custom'>
): PlayerCustomizationSettings {
  const next = computePerformanceProfileSettings(current, profileId);
  savePlayerCustomization(next);
  return next;
}
