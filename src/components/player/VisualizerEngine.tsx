import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  audioEqualizerEngine,
  BeatAnalysisSnapshot,
} from '../../services/player/audioEqualizerEngine';
import {
  VisualizerConfig,
  VisualizerModeId,
  loadVisualizerConfig,
} from '../../services/player/visualizerConfig';
import { ArtworkNeonPalette, DEFAULT_NEON_PALETTE } from '../../utils/artworkPalette';

const ThreeVisualizerStage = React.lazy(() =>
  import('./ThreeVisualizerStage').then((m) => ({ default: m.ThreeVisualizerStage }))
);

interface VisualizerEngineProps {
  isPlaying: boolean;
  isVideoMode?: boolean;
  palette?: ArtworkNeonPalette;
  modeOverride?: VisualizerModeId;
  configOverride?: Partial<VisualizerConfig>;
  heightClass?: string;
  className?: string;
  onBeatFrame?: (snapshot: BeatAnalysisSnapshot) => void;
  showStatusBadge?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
}

export const VisualizerEngine: React.FC<VisualizerEngineProps> = ({
  isPlaying,
  isVideoMode = false,
  palette = DEFAULT_NEON_PALETTE,
  modeOverride,
  configOverride,
  heightClass = 'h-36',
  className = '',
  onBeatFrame,
  showStatusBadge = true,
}) => {
  const [config, setConfig] = useState<VisualizerConfig>(() => loadVisualizerConfig());
  const [liveSignalActive, setLiveSignalActive] = useState(false);

  useEffect(() => {
    const sync = (e?: Event) => {
      const custom = e as CustomEvent<VisualizerConfig> | undefined;
      setConfig(custom?.detail || loadVisualizerConfig());
    };
    window.addEventListener('novamusic:visualizer-changed', sync);
    return () => window.removeEventListener('novamusic:visualizer-changed', sync);
  }, []);

  const effectiveConfig: VisualizerConfig = {
    ...config,
    ...configOverride,
    mode: modeOverride || configOverride?.mode || config.mode,
  };

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const pulseRingsRef = useRef<Array<{ radius: number; alpha: number }>>([]);
  const peaksRef = useRef<Float32Array>(new Float32Array(64));
  const spectrumRef = useRef<Float32Array>(new Float32Array(64));
  const waveformRef = useRef<Float32Array>(new Float32Array(256));

  const isPlayingRef = useRef(isPlaying && !isVideoMode);
  const paletteRef = useRef(palette);
  const cfgRef = useRef(effectiveConfig);
  const onBeatRef = useRef(onBeatFrame);
  isPlayingRef.current = isPlaying && !isVideoMode;
  paletteRef.current = palette;
  cfgRef.current = effectiveConfig;
  onBeatRef.current = onBeatFrame;

  const isThreeMode = effectiveConfig.mode === 'three_3d';

  useEffect(() => {
    if (!effectiveConfig.enabled || isVideoMode) return;
    return audioEqualizerEngine.registerVisualizerConsumer();
  }, [effectiveConfig.enabled, isVideoMode]);

  useEffect(() => {
    if (isThreeMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = Boolean(motionQuery?.matches);

    let rafId = 0;
    let waitTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let lastDrawTs = 0;
    let animPhase = 0;
    let prevHasLiveSignal: boolean | null = null;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (!reducedMotion && isPlayingRef.current && !cancelled) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };
    motionQuery?.addEventListener?.('change', handleMotionChange);

    const resolveColors = (cfg: VisualizerConfig, pal: ArtworkNeonPalette) => {
      if (cfg.colorSource === 'custom') {
        return {
          c1: cfg.customPrimaryColor || '#22d3ee',
          c2: cfg.customSecondaryColor || '#8b5cf6',
          c3: '#f472b6',
        };
      }
      if (cfg.colorSource === 'theme') {
        return { c1: '#22d3ee', c2: '#38bdf8', c3: '#8b5cf6' };
      }
      return {
        c1: pal.primary,
        c2: pal.secondary,
        c3: pal.tertiary,
      };
    };

    const ensureSize = () => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, cfgRef.current.performanceMode === 'battery_saver' ? 1 : 2);
      const w = Math.max(220, Math.round((parent?.clientWidth || 320) * dpr));
      const h = Math.max(96, Math.round((parent?.clientHeight || 140) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return { w, h, dpr };
    };

    const drawFrame = (ts: number) => {
      if (cancelled) return;
      const cfg = cfgRef.current;

      if (!cfg.enabled) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      if (cfg.pauseWhenInactive && typeof document !== 'undefined' && document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      const fpsCap =
        reducedMotion || cfg.performanceMode === 'battery_saver'
          ? 24
          : cfg.performanceMode === 'balanced'
          ? 45
          : 60;
      const minDeltaMs = 1000 / fpsCap;
      if (ts - lastDrawTs < minDeltaMs) {
        if (isPlayingRef.current) {
          rafId = window.requestAnimationFrame(drawFrame);
        }
        return;
      }
      const dt = lastDrawTs ? Math.min(0.05, (ts - lastDrawTs) / 1000) : 0.016;
      lastDrawTs = ts;

      const { w, h, dpr } = ensureSize();
      ctx.clearRect(0, 0, w, h);

      const snapshot = audioEqualizerEngine.sampleSpectrum(
        spectrumRef.current,
        64,
        isPlayingRef.current,
        false,
        [cfg.freqMinHz, cfg.freqMaxHz]
      );
      onBeatRef.current?.(snapshot);

      if (prevHasLiveSignal !== snapshot.hasLiveSignal) {
        prevHasLiveSignal = snapshot.hasLiveSignal;
        setLiveSignalActive(snapshot.hasLiveSignal);
      }

      const hasWave = snapshot.hasLiveSignal && audioEqualizerEngine.getTimeDomainSamples(waveformRef.current);
      const { c1, c2, c3 } = resolveColors(cfg, paletteRef.current);
      const sens = cfg.sensitivity;
      const speed = cfg.speed;

      if (snapshot.hasLiveSignal) {
        animPhase += dt * speed;
      }

      // Draw calm baseline indicator when paused or live signal unavailable (NEVER fake beats!)
      if (!snapshot.hasLiveSignal || reducedMotion) {
        ctx.save();
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, `${c1}44`);
        grad.addColorStop(0.5, `${c2}66`);
        grad.addColorStop(1, `${c3}44`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.moveTo(w * 0.06, h * 0.5);
        ctx.lineTo(w * 0.94, h * 0.5);
        ctx.stroke();
        ctx.restore();

        if (isPlayingRef.current && !reducedMotion && !cancelled) {
          if (waitTimer) clearTimeout(waitTimer);
          waitTimer = setTimeout(() => {
            if (!cancelled) rafId = window.requestAnimationFrame(drawFrame);
          }, 220);
        }
        return;
      }

      const vals = spectrumRef.current;
      const peaks = peaksRef.current;
      const ampAt = (idx: number) => Math.min(1, Math.max(0.02, (vals[idx] || 0) * sens));

      const grad = ctx.createLinearGradient(0, h, w, 0);
      grad.addColorStop(0, c1);
      grad.addColorStop(0.5, c2);
      grad.addColorStop(1, c3);

      const mode = cfg.mode;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);

      if (mode === 'frequency_bars' || mode === 'fullscreen' || mode === 'custom') {
        const drawBars = mode !== 'custom' || cfg.customIncludeBars;
        if (drawBars) {
          const count = 48;
          const gap = Math.max(2 * dpr, (w * 0.08) / count);
          const barW = Math.max(2 * dpr, (w - gap * (count + 1)) / count);
          ctx.fillStyle = grad;
          for (let i = 0; i < count; i++) {
            const v = ampAt(Math.floor((i / count) * 64));
            peaks[i] = Math.max(v, (peaks[i] || 0) - dt * 0.55);
            const barH = Math.max(3 * dpr, v * (h * 0.86));
            const x = gap + i * (barW + gap);
            const y = h - barH;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, barH, 3 * dpr);
            ctx.fill();

            // Peak hold cap
            const peakY = Math.max(2 * dpr, h - peaks[i] * (h * 0.86) - 3 * dpr);
            ctx.fillStyle = c3;
            ctx.fillRect(x, peakY, barW, 2 * dpr);
            ctx.fillStyle = grad;
          }
        }
      }

      if (mode === 'spectrum') {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < 64; i++) {
          const x = (i / 63) * w;
          const y = h - ampAt(i) * (h * 0.84) - 4 * dpr;
          if (i === 0) ctx.lineTo(x, y);
          else {
            const prevX = ((i - 1) / 63) * w;
            const prevY = h - ampAt(i - 1) * (h * 0.84) - 4 * dpr;
            ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
          }
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(0, 0, 0, h);
        fillGrad.addColorStop(0, `${c1}aa`);
        fillGrad.addColorStop(1, `${c2}12`);
        ctx.fillStyle = fillGrad;
        ctx.fill();
        ctx.strokeStyle = c1;
        ctx.lineWidth = 2.5 * dpr;
        ctx.stroke();
      } else if (mode === 'mirror_spectrum') {
        const count = 44;
        const barW = Math.max(2 * dpr, (w * 0.88) / count - 2 * dpr);
        const step = (w * 0.92) / count;
        const startX = w * 0.04;
        ctx.fillStyle = grad;
        for (let i = 0; i < count; i++) {
          const v = ampAt(Math.floor((i / count) * 64));
          const halfH = Math.max(2 * dpr, v * (h * 0.44));
          const x = startX + i * step;
          ctx.beginPath();
          ctx.roundRect(x, cy - halfH, barW, halfH * 2, 3 * dpr);
          ctx.fill();
        }
      } else if (mode === 'retro_eq') {
        const cols = 20;
        const rows = 12;
        const colW = (w * 0.9) / cols;
        const rowH = (h * 0.84) / rows;
        const startX = w * 0.05;
        const bottomY = h * 0.92;
        for (let c = 0; c < cols; c++) {
          const v = ampAt(Math.floor((c / cols) * 64));
          const litRows = Math.round(v * rows);
          for (let r = 0; r < rows; r++) {
            const active = r < litRows;
            ctx.fillStyle = !active
              ? 'rgba(255,255,255,0.06)'
              : r > rows * 0.78
              ? '#fb7185'
              : r > rows * 0.48
              ? c3
              : c1;
            ctx.fillRect(
              startX + c * colW + 2 * dpr,
              bottomY - (r + 1) * rowH + 2 * dpr,
              Math.max(4 * dpr, colW - 4 * dpr),
              Math.max(3 * dpr, rowH - 3 * dpr)
            );
          }
        }
      } else if (mode === 'circular_spectrum' || mode === 'radial' || mode === 'artwork_reactive') {
        const spokes = mode === 'radial' ? 72 : 56;
        const baseR = minDim * (mode === 'artwork_reactive' ? 0.34 : 0.24);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(animPhase * 0.28);
        for (let i = 0; i < spokes; i++) {
          const angle = (i / spokes) * Math.PI * 2;
          const v = ampAt(Math.floor((i / spokes) * 64));
          const len = v * minDim * (mode === 'radial' ? 0.26 : 0.22);
          ctx.strokeStyle = i % 3 === 0 ? c3 : i % 2 === 0 ? c2 : c1;
          ctx.lineWidth = (mode === 'radial' ? 2 : 3) * dpr;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * baseR, Math.sin(angle) * baseR);
          ctx.lineTo(Math.cos(angle) * (baseR + len), Math.sin(angle) * (baseR + len));
          ctx.stroke();
        }
        ctx.restore();
      } else if (mode === 'circular_waveform' || (mode === 'custom' && cfg.customIncludeWave)) {
        const pts = 96;
        const baseR = minDim * 0.28;
        ctx.beginPath();
        for (let i = 0; i <= pts; i++) {
          const idx = i % pts;
          const angle = (idx / pts) * Math.PI * 2 + animPhase * 0.4;
          const pcm = hasWave ? waveformRef.current[Math.floor((idx / pts) * waveformRef.current.length)] : 0;
          const amp = hasWave ? pcm * minDim * 0.16 * sens : (ampAt(idx % 64) - 0.3) * minDim * 0.12;
          const r = baseR + amp;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = mode === 'custom' ? c3 : c1;
        ctx.lineWidth = 2.5 * dpr;
        ctx.stroke();
      } else if (mode === 'wave' || mode === 'minimal' || mode === 'neon') {
        if (mode === 'neon') {
          ctx.strokeStyle = `${c2}28`;
          ctx.lineWidth = 1 * dpr;
          for (let g = 1; g < 6; g++) {
            const gy = (h / 6) * g;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
            ctx.stroke();
          }
        }
        const ribbons = mode === 'minimal' ? 1 : 3;
        for (let l = 0; l < ribbons; l++) {
          ctx.beginPath();
          const len = hasWave ? waveformRef.current.length : 64;
          for (let i = 0; i < len; i += 2) {
            const x = (i / (len - 1)) * w;
            const raw = hasWave ? waveformRef.current[i] * sens : (ampAt(i % 64) - 0.35) * 1.1;
            const y = cy + raw * h * (0.38 - l * 0.07) * (l % 2 === 0 ? 1 : -0.8);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = l === 0 ? c1 : l === 1 ? c2 : c3;
          ctx.lineWidth = (mode === 'minimal' ? 2 : 2.6 - l * 0.5) * dpr;
          ctx.stroke();
        }
      } else if (mode === 'fluid') {
        const layers = 3;
        for (let l = 0; l < layers; l++) {
          ctx.beginPath();
          const rBase = minDim * (0.22 + l * 0.07);
          const steps = 48;
          for (let i = 0; i <= steps; i++) {
            const ang = (i / steps) * Math.PI * 2;
            const v = ampAt((i * 2 + l * 10) % 64);
            const r = rBase + v * minDim * 0.16;
            const x = cx + Math.cos(ang + animPhase * (l % 2 === 0 ? 0.3 : -0.25)) * r;
            const y = cy + Math.sin(ang + animPhase * (l % 2 === 0 ? 0.3 : -0.25)) * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.fillStyle = l === 0 ? `${c1}44` : l === 1 ? `${c2}38` : `${c3}28`;
          ctx.fill();
          ctx.strokeStyle = l === 0 ? c1 : c2;
          ctx.lineWidth = 1.8 * dpr;
          ctx.stroke();
        }
      } else if (mode === 'tunnel') {
        const rings = 9;
        for (let r = 0; r < rings; r++) {
          const prog = ((r / rings) + (animPhase * 0.35)) % 1;
          const size = prog * minDim * 0.48 * (1 + snapshot.bass * 0.25 * sens);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(prog * 1.4 + animPhase * 0.2);
          ctx.strokeStyle = r % 2 === 0 ? c1 : c3;
          ctx.globalAlpha = Math.max(0.15, 1 - prog);
          ctx.lineWidth = 2.2 * dpr;
          ctx.beginPath();
          const sides = 6;
          for (let s = 0; s <= sides; s++) {
            const a = (s / sides) * Math.PI * 2;
            const px = Math.cos(a) * size;
            const py = Math.sin(a) * size;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
      } else if (mode === 'pulse') {
        if (snapshot.beatPulse > 0.38 && pulseRingsRef.current.length < 14) {
          pulseRingsRef.current.push({ radius: minDim * 0.08, alpha: 0.92 });
        }
        const nextRings: Array<{ radius: number; alpha: number }> = [];
        for (const ring of pulseRingsRef.current) {
          ring.radius += dt * minDim * 0.48 * speed;
          ring.alpha -= dt * 0.9;
          if (ring.alpha > 0.04) {
            ctx.beginPath();
            ctx.arc(cx, cy, ring.radius, 0, Math.PI * 2);
            ctx.strokeStyle = c1;
            ctx.globalAlpha = ring.alpha;
            ctx.lineWidth = 2.5 * dpr;
            ctx.stroke();
            ctx.globalAlpha = 1;
            nextRings.push(ring);
          }
        }
        pulseRingsRef.current = nextRings;
      } else if (mode === 'reactive_bg') {
        const bGlow = ctx.createRadialGradient(w * 0.25, h * 0.5, 4, w * 0.25, h * 0.5, w * 0.45);
        bGlow.addColorStop(0, `${c1}${Math.round(Math.min(0.85, 0.2 + snapshot.bass * 0.65 * sens) * 255).toString(16).padStart(2, '0')}`);
        bGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = bGlow;
        ctx.fillRect(0, 0, w, h);

        const tGlow = ctx.createRadialGradient(w * 0.78, h * 0.5, 4, w * 0.78, h * 0.5, w * 0.45);
        tGlow.addColorStop(0, `${c3}${Math.round(Math.min(0.85, 0.2 + snapshot.treble * 0.65 * sens) * 255).toString(16).padStart(2, '0')}`);
        tGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = tGlow;
        ctx.fillRect(0, 0, w, h);
      } else if (mode === 'edge_lighting') {
        const edgeGlow = Math.min(1, 0.25 + snapshot.overall * sens * 0.95);
        const pad = 4 * dpr;
        ctx.strokeStyle = grad;
        ctx.lineWidth = (4 + snapshot.beatPulse * 5) * dpr;
        ctx.globalAlpha = edgeGlow;
        ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
        ctx.globalAlpha = 1;
      }

      // Particle emitters (for particle, fullscreen, and custom hybrid when enabled)
      if (mode === 'particle' || mode === 'fullscreen' || (mode === 'custom' && cfg.customIncludeParticles)) {
        const spawnTarget = Math.min(28, Math.round(6 * cfg.particleDensity * (0.4 + snapshot.beatPulse * sens)));
        while (particlesRef.current.length < Math.round(65 * cfg.particleDensity) && spawnTarget > 0) {
          const angle = Math.random() * Math.PI * 2;
          const vel = (35 + Math.random() * 95) * speed * dpr;
          particlesRef.current.push({
            x: cx + (Math.random() - 0.5) * w * 0.35,
            y: cy + (Math.random() - 0.5) * h * 0.35,
            vx: Math.cos(angle) * vel,
            vy: Math.sin(angle) * vel,
            size: (2 + Math.random() * 3.2) * dpr,
            life: 1.0,
          });
          if (particlesRef.current.length % 4 === 0) break;
        }
        const surviving: Particle[] = [];
        for (const p of particlesRef.current) {
          p.x += p.vx * dt * (1 + snapshot.bass * sens);
          p.y += p.vy * dt * (1 + snapshot.bass * sens);
          p.life -= dt * 0.65;
          if (p.life > 0.05 && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fillStyle = p.size > 3.5 * dpr ? c3 : c1;
            ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
            ctx.fill();
            ctx.globalAlpha = 1;
            surviving.push(p);
          }
        }
        particlesRef.current = surviving;
      }

      if (isPlayingRef.current) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (waitTimer) clearTimeout(waitTimer);
      motionQuery?.removeEventListener?.('change', handleMotionChange);
    };
  }, [isThreeMode, isPlaying, isVideoMode, effectiveConfig.enabled, effectiveConfig.mode, effectiveConfig.performanceMode]);

  return (
    <div
      data-testid="visualizer-engine"
      data-mode={effectiveConfig.mode}
      data-live-signal={liveSignalActive ? 'true' : 'false'}
      className={`relative w-full ${heightClass} rounded-2xl overflow-hidden bg-black/30 border border-white/10 ${className}`}
    >
      {isThreeMode ? (
        <Suspense fallback={<div className="w-full h-full bg-black/20" />}>
          <ThreeVisualizerStage
            isPlaying={isPlaying && !isVideoMode}
            palette={palette}
            config={effectiveConfig}
            className="w-full h-full"
          />
        </Suspense>
      ) : (
        <canvas ref={canvasRef} className="w-full h-full block" />
      )}

      {showStatusBadge && isPlaying && !liveSignalActive && (
        <div className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 border border-white/10 text-[10px] text-slate-300">
          {isVideoMode ? 'Live FFT unavailable for video embed' : 'Awaiting live audio FFT'}
        </div>
      )}
    </div>
  );
};
