export type LyricAnimationCategory =
  | 'smooth'
  | 'kinetic'
  | 'cinema'
  | '3d'
  | 'glow'
  | 'glitch'
  | 'wave'
  | 'dramatic';

export interface LyricAnimationPreset {
  id: string;
  name: string;
  category: LyricAnimationCategory;
  cue: string;
  activeClass: string;
  wordMode: boolean;
  staggerMs?: number;
  durationMs: number;
}

export const LYRIC_ANIMATION_CATEGORIES: Array<{
  id: LyricAnimationCategory;
  label: string;
}> = [
  { id: 'smooth', label: 'Smooth' },
  { id: 'kinetic', label: 'Kinetic' },
  { id: 'cinema', label: 'Cinema' },
  { id: '3d', label: '3D' },
  { id: 'glow', label: 'Glow' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'wave', label: 'Wave' },
  { id: 'dramatic', label: 'Dramatic' },
];

export const LYRIC_ANIMATIONS = [
  // Smooth (7)
  { id: 'silk-rise', name: 'Silk Rise', category: 'smooth', cue: 'Soft upward glide', activeClass: 'lyric-anim-silk-rise', wordMode: false, durationMs: 560 },
  { id: 'apple-float', name: 'Apple Float', category: 'smooth', cue: 'Buoyant de-blur lift', activeClass: 'lyric-anim-apple-float', wordMode: false, durationMs: 620 },
  { id: 'velvet-fade', name: 'Velvet Fade', category: 'smooth', cue: 'Sequential word dissolve', activeClass: 'lyric-anim-velvet-fade', wordMode: true, staggerMs: 42, durationMs: 480 },
  { id: 'cloud-lift', name: 'Cloud Lift', category: 'smooth', cue: 'Airy misty ascent', activeClass: 'lyric-anim-cloud-lift', wordMode: false, durationMs: 680 },
  { id: 'gentle-glide', name: 'Gentle Glide', category: 'smooth', cue: 'Silky left drift', activeClass: 'lyric-anim-gentle-glide', wordMode: false, durationMs: 540 },
  { id: 'breath-drift', name: 'Breath Drift', category: 'smooth', cue: 'Subtle inhale expand', activeClass: 'lyric-anim-breath-drift', wordMode: false, durationMs: 700 },
  { id: 'feather-settle', name: 'Feather Settle', category: 'smooth', cue: 'Light floating drop', activeClass: 'lyric-anim-feather-settle', wordMode: true, staggerMs: 38, durationMs: 560 },

  // Kinetic (7)
  { id: 'elastic-pop', name: 'Elastic Pop', category: 'kinetic', cue: 'Bouncy word scale', activeClass: 'lyric-anim-elastic-pop', wordMode: true, staggerMs: 40, durationMs: 560 },
  { id: 'snap-bounce', name: 'Snap Bounce', category: 'kinetic', cue: 'Crisp spring hop', activeClass: 'lyric-anim-snap-bounce', wordMode: true, staggerMs: 36, durationMs: 520 },
  { id: 'rubber-stretch', name: 'Rubber Stretch', category: 'kinetic', cue: 'Squash and rebound', activeClass: 'lyric-anim-rubber-stretch', wordMode: false, durationMs: 620 },
  { id: 'whip-in', name: 'Whip In', category: 'kinetic', cue: 'Fast skewed whip', activeClass: 'lyric-anim-whip-in', wordMode: false, durationMs: 480 },
  { id: 'slingshot', name: 'Slingshot', category: 'kinetic', cue: 'Pull back and launch', activeClass: 'lyric-anim-slingshot', wordMode: false, durationMs: 580 },
  { id: 'spring-drop', name: 'Spring Drop', category: 'kinetic', cue: 'Damped overhead drop', activeClass: 'lyric-anim-spring-drop', wordMode: true, staggerMs: 38, durationMs: 560 },
  { id: 'pendulum-swing', name: 'Pendulum Swing', category: 'kinetic', cue: 'Pivoting arc settle', activeClass: 'lyric-anim-pendulum-swing', wordMode: false, durationMs: 680 },

  // Cinema (7)
  { id: 'curtain-reveal', name: 'Curtain Reveal', category: 'cinema', cue: 'Vertical mask lift', activeClass: 'lyric-anim-curtain-reveal', wordMode: false, durationMs: 600 },
  { id: 'iris-unblur', name: 'Iris Unblur', category: 'cinema', cue: 'Rack-focus zoom pull', activeClass: 'lyric-anim-iris-unblur', wordMode: false, durationMs: 640 },
  { id: 'film-roll', name: 'Film Roll', category: 'cinema', cue: 'Masked credit roll', activeClass: 'lyric-anim-film-roll', wordMode: false, durationMs: 660 },
  { id: 'typewriter-wipe', name: 'Typewriter Wipe', category: 'cinema', cue: 'Left-to-right sweep', activeClass: 'lyric-anim-typewriter-wipe', wordMode: false, durationMs: 620 },
  { id: 'anamorphic-zoom', name: 'Anamorphic Zoom', category: 'cinema', cue: 'Widescreen lens ease', activeClass: 'lyric-anim-anamorphic-zoom', wordMode: false, durationMs: 640 },
  { id: 'split-aperture', name: 'Split Aperture', category: 'cinema', cue: 'Center iris open', activeClass: 'lyric-anim-split-aperture', wordMode: false, durationMs: 580 },
  { id: 'letterpress-stamp', name: 'Letterpress Stamp', category: 'cinema', cue: 'Ink-press lock in', activeClass: 'lyric-anim-letterpress-stamp', wordMode: false, durationMs: 460 },

  // 3D (7)
  { id: 'flip-up-3d', name: 'Flip Up 3D', category: '3d', cue: 'Staggered X-axis hinge', activeClass: 'lyric-anim-flip-up-3d', wordMode: true, staggerMs: 46, durationMs: 580 },
  { id: 'flip-down-3d', name: 'Flip Down 3D', category: '3d', cue: 'Overhead panel flip', activeClass: 'lyric-anim-flip-down-3d', wordMode: false, durationMs: 620 },
  { id: 'doorway-swing', name: 'Doorway Swing', category: '3d', cue: 'Left-edge gate swing', activeClass: 'lyric-anim-doorway-swing', wordMode: false, durationMs: 660 },
  { id: 'card-turn', name: 'Card Turn', category: '3d', cue: 'Center Y-axis turn', activeClass: 'lyric-anim-card-turn', wordMode: false, durationMs: 600 },
  { id: 'horizon-pitch', name: 'Horizon Pitch', category: '3d', cue: 'Floor tilt to upright', activeClass: 'lyric-anim-horizon-pitch', wordMode: false, durationMs: 640 },
  { id: 'tilt-cascade', name: 'Tilt Cascade', category: '3d', cue: 'Diagonal 3D word roll', activeClass: 'lyric-anim-tilt-cascade', wordMode: true, staggerMs: 44, durationMs: 580 },
  { id: 'prism-revolve', name: 'Prism Revolve', category: '3d', cue: 'Dual-axis facet snap', activeClass: 'lyric-anim-prism-revolve', wordMode: false, durationMs: 620 },

  // Glow (7)
  { id: 'spotlight-bloom', name: 'Spotlight Bloom', category: 'glow', cue: 'Luminous flash settle', activeClass: 'lyric-anim-spotlight-bloom', wordMode: false, durationMs: 660 },
  { id: 'halo-pulse', name: 'Halo Pulse', category: 'glow', cue: 'Expanding accent halo', activeClass: 'lyric-anim-halo-pulse', wordMode: false, durationMs: 720 },
  { id: 'warm-aura', name: 'Warm Aura', category: 'glow', cue: 'Golden amber radiance', activeClass: 'lyric-anim-warm-aura', wordMode: false, durationMs: 700 },
  { id: 'prism-shift', name: 'Prism Shift', category: 'glow', cue: 'Chromatic hue shimmer', activeClass: 'lyric-anim-prism-shift', wordMode: false, durationMs: 760 },
  { id: 'aurora-glow', name: 'Aurora Glow', category: 'glow', cue: 'Cyan-violet mist glow', activeClass: 'lyric-anim-aurora-glow', wordMode: false, durationMs: 740 },
  { id: 'ember-ignite', name: 'Ember Ignite', category: 'glow', cue: 'Sparking amber words', activeClass: 'lyric-anim-ember-ignite', wordMode: true, staggerMs: 42, durationMs: 600 },
  { id: 'concert-strobe', name: 'Concert Strobe', category: 'glow', cue: 'Stage flash brightness', activeClass: 'lyric-anim-concert-strobe', wordMode: false, durationMs: 520 },

  // Glitch (7)
  { id: 'glitch-slice', name: 'Glitch Slice', category: 'glitch', cue: 'Sliced clip snap', activeClass: 'lyric-anim-glitch-slice', wordMode: false, durationMs: 500 },
  { id: 'rgb-split', name: 'RGB Split', category: 'glitch', cue: 'Cyan-magenta convergence', activeClass: 'lyric-anim-rgb-split', wordMode: false, durationMs: 540 },
  { id: 'signal-lock', name: 'Signal Lock', category: 'glitch', cue: 'Micro-jitter sync lock', activeClass: 'lyric-anim-signal-lock', wordMode: false, durationMs: 480 },
  { id: 'holo-flicker', name: 'Holo Flicker', category: 'glitch', cue: 'Hologram power flicker', activeClass: 'lyric-anim-holo-flicker', wordMode: false, durationMs: 580 },
  { id: 'scanline-sweep', name: 'Scanline Sweep', category: 'glitch', cue: 'Stepped CRT reveal', activeClass: 'lyric-anim-scanline-sweep', wordMode: false, durationMs: 540 },
  { id: 'vhs-tracking', name: 'VHS Tracking', category: 'glitch', cue: 'Skewed tape wobble', activeClass: 'lyric-anim-vhs-tracking', wordMode: false, durationMs: 560 },
  { id: 'cyber-jitter', name: 'Cyber Jitter', category: 'glitch', cue: 'Rapid digital word snap', activeClass: 'lyric-anim-cyber-jitter', wordMode: true, staggerMs: 32, durationMs: 460 },

  // Wave (7)
  { id: 'ocean-wave', name: 'Ocean Wave', category: 'wave', cue: 'Rolling sinusoidal swell', activeClass: 'lyric-anim-ocean-wave', wordMode: true, staggerMs: 48, durationMs: 620 },
  { id: 'ripple-cascade', name: 'Ripple Cascade', category: 'wave', cue: 'Staggered crest ripple', activeClass: 'lyric-anim-ripple-cascade', wordMode: true, staggerMs: 42, durationMs: 580 },
  { id: 'sine-bounce', name: 'Sine Bounce', category: 'wave', cue: 'Musical wave bounce', activeClass: 'lyric-anim-sine-bounce', wordMode: true, staggerMs: 46, durationMs: 640 },
  { id: 'jelly-sway', name: 'Jelly Sway', category: 'wave', cue: 'Elastic liquid skew', activeClass: 'lyric-anim-jelly-sway', wordMode: false, durationMs: 660 },
  { id: 'tidal-drift', name: 'Tidal Drift', category: 'wave', cue: 'Curved lateral surge', activeClass: 'lyric-anim-tidal-drift', wordMode: false, durationMs: 620 },
  { id: 'liquid-rise', name: 'Liquid Rise', category: 'wave', cue: 'Fluid baseline stretch', activeClass: 'lyric-anim-liquid-rise', wordMode: true, staggerMs: 44, durationMs: 600 },
  { id: 'domino-lift', name: 'Domino Lift', category: 'wave', cue: 'Cascading tilt ripple', activeClass: 'lyric-anim-domino-lift', wordMode: true, staggerMs: 38, durationMs: 560 },

  // Dramatic (7)
  { id: 'gravity-drop', name: 'Gravity Drop', category: 'dramatic', cue: 'Heavy weighted slam', activeClass: 'lyric-anim-gravity-drop', wordMode: false, durationMs: 560 },
  { id: 'shockwave-hit', name: 'Shockwave Hit', category: 'dramatic', cue: 'Impactful punch-in', activeClass: 'lyric-anim-shockwave-hit', wordMode: false, durationMs: 500 },
  { id: 'blur-snap', name: 'Blur Snap', category: 'dramatic', cue: 'High-blur motion lock', activeClass: 'lyric-anim-blur-snap', wordMode: false, durationMs: 460 },
  { id: 'kinetic-skew', name: 'Kinetic Skew', category: 'dramatic', cue: 'Sharp slant straighten', activeClass: 'lyric-anim-kinetic-skew', wordMode: false, durationMs: 500 },
  { id: 'ghost-echo', name: 'Ghost Echo', category: 'dramatic', cue: 'Converging twin echo', activeClass: 'lyric-anim-ghost-echo', wordMode: false, durationMs: 640 },
  { id: 'flash-cut', name: 'Flash Cut', category: 'dramatic', cue: 'Editorial bright cut', activeClass: 'lyric-anim-flash-cut', wordMode: false, durationMs: 380 },
  { id: 'vortex-zoom', name: 'Vortex Zoom', category: 'dramatic', cue: 'Spiral zoom lock-in', activeClass: 'lyric-anim-vortex-zoom', wordMode: false, durationMs: 580 },
] as const satisfies readonly LyricAnimationPreset[];

export type LyricAnimationId = (typeof LYRIC_ANIMATIONS)[number]['id'];

export const DEFAULT_LYRIC_ANIMATION_ID: LyricAnimationId = 'silk-rise';

const LYRIC_ANIMATION_MAP = new Map<string, (typeof LYRIC_ANIMATIONS)[number]>(
  LYRIC_ANIMATIONS.map((preset) => [preset.id, preset])
);

export function resolveLyricAnimationId(raw: unknown): LyricAnimationId {
  if (typeof raw === 'string' && LYRIC_ANIMATION_MAP.has(raw)) {
    return raw as LyricAnimationId;
  }
  return DEFAULT_LYRIC_ANIMATION_ID;
}

export function getLyricAnimationById(raw: unknown): (typeof LYRIC_ANIMATIONS)[number] {
  const id = resolveLyricAnimationId(raw);
  return LYRIC_ANIMATION_MAP.get(id) ?? LYRIC_ANIMATIONS[0];
}
