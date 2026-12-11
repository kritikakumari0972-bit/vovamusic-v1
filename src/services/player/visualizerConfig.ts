export type VisualizerModeId =
  | 'spectrum'
  | 'frequency_bars'
  | 'circular_spectrum'
  | 'circular_waveform'
  | 'particle'
  | 'neon'
  | 'wave'
  | 'fluid'
  | 'three_3d'
  | 'retro_eq'
  | 'mirror_spectrum'
  | 'tunnel'
  | 'radial'
  | 'pulse'
  | 'minimal'
  | 'reactive_bg'
  | 'artwork_reactive'
  | 'fullscreen'
  | 'edge_lighting'
  | 'custom';

export interface VisualizerModeDescriptor {
  id: VisualizerModeId;
  name: string;
  category: 'Classic' | 'Circular' | 'Atmospheric' | 'Spatial' | 'Reactive';
  description: string;
  gpuHeavy?: boolean;
}

export const VISUALIZER_MODES: VisualizerModeDescriptor[] = [
  { id: 'spectrum', name: 'Spectrum', category: 'Classic', description: 'Precision harmonic FFT curve with gradient fill' },
  { id: 'frequency_bars', name: 'Frequency Bars', category: 'Classic', description: 'Crisp studio spectrum columns with falling peak caps' },
  { id: 'circular_spectrum', name: 'Circular Spectrum', category: 'Circular', description: '360° radiating bars synchronized to bass and air' },
  { id: 'circular_waveform', name: 'Circular Waveform', category: 'Circular', description: 'Real-time time-domain oscilloscope ring' },
  { id: 'particle', name: 'Particle Field', category: 'Atmospheric', description: 'Beat-propelled luminous particles reacting to sub-bass' },
  { id: 'neon', name: 'Neon Synth', category: 'Atmospheric', description: 'Laser grid horizon and electric twin-stroke trace' },
  { id: 'wave', name: 'Oscilloscope Wave', category: 'Classic', description: 'Layered smooth harmonic ribbons and live PCM wave' },
  { id: 'fluid', name: 'Fluid Ink', category: 'Atmospheric', description: 'Organic morphing harmonic blobs driven by bass & mids' },
  { id: 'three_3d', name: '3D Spatial Cube', category: 'Spatial', description: 'Hardware WebGL Three.js 3D harmonic ring & equalizer monolith', gpuHeavy: true },
  { id: 'retro_eq', name: 'Retro LED Equalizer', category: 'Classic', description: 'Segmented vintage hi-fi VU LED bricks' },
  { id: 'mirror_spectrum', name: 'Mirror Spectrum', category: 'Classic', description: 'Symmetrical top-and-bottom reflected harmonic studio bars' },
  { id: 'tunnel', name: 'Warp Tunnel', category: 'Spatial', description: 'Perspective concentric polygon tunnel pulsing on transients', gpuHeavy: true },
  { id: 'radial', name: 'Radial Starburst', category: 'Circular', description: 'High-density angular frequency spokes around core hub' },
  { id: 'pulse', name: 'Beat Pulse Rings', category: 'Circular', description: 'Expanding kick-triggered shockwave rings' },
  { id: 'minimal', name: 'Minimal Hairline', category: 'Classic', description: 'Ultra-clean single-line telemetry wave for AMOLED focus' },
  { id: 'reactive_bg', name: 'Audio-Reactive Wash', category: 'Reactive', description: 'Ambient tri-zone frequency aura tuned for battery efficiency' },
  { id: 'artwork_reactive', name: 'Artwork Reactive Halo', category: 'Reactive', description: 'Frequency-synced outer corona designed to frame album art' },
  { id: 'fullscreen', name: 'Fullscreen Cinema', category: 'Spatial', description: 'Widescreen combined spectrum + particle + waveform stage', gpuHeavy: true },
  { id: 'edge_lighting', name: 'Edge Lighting Frame', category: 'Reactive', description: 'Perimeter neon edge strips pulsing per frequency band' },
  { id: 'custom', name: 'Custom Hybrid', category: 'Spatial', description: 'Configurable dual-layer spectrum + circular wave + particles' },
];

export type VisualizerColorSource = 'album' | 'theme' | 'custom';
export type VisualizerPerformanceTier = 'high' | 'balanced' | 'battery_saver';

export interface VisualizerConfig {
  mode: VisualizerModeId;
  enabled: boolean;
  sensitivity: number; // 0.4 to 2.2
  speed: number; // 0.5 to 2.0
  particleDensity: number; // 0.3 to 1.8
  freqMinHz: number; // 20 to 400
  freqMaxHz: number; // 2000 to 18000
  colorSource: VisualizerColorSource;
  customPrimaryColor: string;
  customSecondaryColor: string;
  performanceMode: VisualizerPerformanceTier;
  pauseWhenInactive: boolean;
  customIncludeWave: boolean;
  customIncludeBars: boolean;
  customIncludeParticles: boolean;
}

const VISUALIZER_STORAGE_KEY = 'novamusic_visualizer_config_v1';

export const DEFAULT_VISUALIZER_CONFIG: VisualizerConfig = {
  mode: 'frequency_bars',
  enabled: true,
  sensitivity: 1.0,
  speed: 1.0,
  particleDensity: 1.0,
  freqMinHz: 45,
  freqMaxHz: 15000,
  colorSource: 'album',
  customPrimaryColor: '#22d3ee',
  customSecondaryColor: '#8b5cf6',
  performanceMode: 'balanced',
  pauseWhenInactive: true,
  customIncludeWave: true,
  customIncludeBars: true,
  customIncludeParticles: true,
};

export function loadVisualizerConfig(): VisualizerConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_VISUALIZER_CONFIG };
    const raw = window.localStorage.getItem(VISUALIZER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VISUALIZER_CONFIG };
    const parsed = JSON.parse(raw);
    const validMode = VISUALIZER_MODES.some((m) => m.id === parsed?.mode)
      ? (parsed.mode as VisualizerModeId)
      : DEFAULT_VISUALIZER_CONFIG.mode;
    return {
      ...DEFAULT_VISUALIZER_CONFIG,
      ...parsed,
      mode: validMode,
      sensitivity: Math.max(0.4, Math.min(2.2, Number(parsed?.sensitivity ?? 1.0))),
      speed: Math.max(0.5, Math.min(2.0, Number(parsed?.speed ?? 1.0))),
      particleDensity: Math.max(0.3, Math.min(1.8, Number(parsed?.particleDensity ?? 1.0))),
      freqMinHz: Math.max(20, Math.min(400, Number(parsed?.freqMinHz ?? 45))),
      freqMaxHz: Math.max(2000, Math.min(18000, Number(parsed?.freqMaxHz ?? 15000))),
    };
  } catch {
    return { ...DEFAULT_VISUALIZER_CONFIG };
  }
}

export function saveVisualizerConfig(config: VisualizerConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(VISUALIZER_STORAGE_KEY, JSON.stringify(config));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('novamusic:visualizer-changed', { detail: config }));
    }
  } catch {}
}
