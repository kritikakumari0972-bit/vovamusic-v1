import React, { useEffect, useRef, useState } from 'react';
import {
  COLOR_PLATE_EVENT,
  ColorPlate,
  getColorPlateById,
  getStoredColorPlateId,
} from '../../services/theme/colorPlates';
import { loadPlayerCustomization } from '../../services/player/playerCustomization';

type ParticleKind = 'bokeh' | 'petal' | 'spark';
type ParticleSlot = 0 | 1 | 2 | 3;

interface RomanticParticle {
  kind: ParticleKind;
  slot: ParticleSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  depth: number;
  phase: number;
  rotation: number;
  rotSpeed: number;
  twinkleSpeed: number;
}

function pickSlot(kind: ParticleKind): ParticleSlot {
  const r = Math.random();
  if (kind === 'petal') {
    if (r < 0.48) return 0;
    if (r < 0.85) return 1;
    return 2;
  }
  if (kind === 'bokeh') {
    if (r < 0.38) return 0;
    if (r < 0.72) return 2;
    if (r < 0.9) return 1;
    return 3;
  }
  if (r < 0.35) return 0;
  if (r < 0.7) return 2;
  return 3;
}

function createParticle(width: number, height: number, scatterY: boolean): RomanticParticle {
  const roll = Math.random();
  const kind: ParticleKind = roll < 0.24 ? 'bokeh' : roll < 0.56 ? 'petal' : 'spark';
  const depth = 0.25 + Math.random() * 0.75;
  const slot = pickSlot(kind);

  if (kind === 'bokeh') {
    return {
      kind,
      slot,
      x: Math.random() * width,
      y: scatterY ? Math.random() * height : height + 40 + Math.random() * 120,
      vx: (Math.random() - 0.5) * 0.22 * depth,
      vy: (-0.18 - Math.random() * 0.32) * (0.5 + depth * 0.5),
      size: 16 + Math.random() * 32 * depth,
      alpha: 0.05 + Math.random() * 0.08,
      depth,
      phase: Math.random() * Math.PI * 2,
      rotation: 0,
      rotSpeed: 0,
      twinkleSpeed: 0.0008 + Math.random() * 0.0012,
    };
  }

  if (kind === 'petal') {
    return {
      kind,
      slot,
      x: Math.random() * (width + 120) - 60,
      y: scatterY ? Math.random() * height : -20 - Math.random() * 90,
      vx: (-0.15 + Math.random() * 0.42) * depth,
      vy: (0.28 + Math.random() * 0.55) * (0.45 + depth * 0.65),
      size: 3.2 + Math.random() * 4.2 * depth,
      alpha: (0.18 + Math.random() * 0.26) * (0.55 + depth * 0.45),
      depth,
      phase: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.022,
      twinkleSpeed: 0.001 + Math.random() * 0.0015,
    };
  }

  return {
    kind,
    slot,
    x: Math.random() * width,
    y: scatterY ? Math.random() * height : height + 16 + Math.random() * 60,
    vx: (Math.random() - 0.5) * 0.14 * depth,
    vy: (-0.12 - Math.random() * 0.25) * depth,
    size: 1.2 + Math.random() * 2.0 * depth,
    alpha: 0.24 + Math.random() * 0.44,
    depth,
    phase: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI,
    rotSpeed: (Math.random() - 0.5) * 0.01,
    twinkleSpeed: 0.0015 + Math.random() * 0.0025,
  };
}

function buildGlowStamps(rgbList: [string, string, string, string]): HTMLCanvasElement[] {
  return rgbList.map((rgb) => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    if (gctx) {
      const grad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, `rgba(${rgb}, 1)`);
      grad.addColorStop(0.42, `rgba(${rgb}, 0.42)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 64, 64);
    }
    return c;
  });
}

function buildPetalStamps(rgbList: [string, string, string, string]): HTMLCanvasElement[] {
  const half = 16;
  const r = 13;
  return rgbList.map((rgb) => {
    const c = document.createElement('canvas');
    c.width = half * 2;
    c.height = half * 2;
    const pctx = c.getContext('2d');
    if (pctx) {
      pctx.translate(half, half);
      pctx.fillStyle = `rgb(${rgb})`;
      pctx.beginPath();
      pctx.moveTo(0, -r);
      pctx.bezierCurveTo(r * 0.95, -r * 0.35, r * 0.75, r * 0.75, 0, r);
      pctx.bezierCurveTo(-r * 0.75, r * 0.75, -r * 0.95, -r * 0.35, 0, -r);
      pctx.fill();
    }
    return c;
  });
}

export const ParticleRainBackground: React.FC<{ paused?: boolean }> = ({ paused = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activePlate, setActivePlate] = useState<ColorPlate>(() =>
    getColorPlateById(getStoredColorPlateId())
  );
  const [rainEnabled, setRainEnabled] = useState<boolean>(() => {
    const c = loadPlayerCustomization();
    return Boolean(c.particleRainEnabled && !c.reduceAnimations);
  });
  const plateRef = useRef<ColorPlate>(activePlate);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const syncCustom = (e?: Event) => {
      const detail = (e as CustomEvent<ReturnType<typeof loadPlayerCustomization>>)?.detail;
      const c = detail || loadPlayerCustomization();
      const nextEnabled = Boolean(c.particleRainEnabled && !c.reduceAnimations);
      setRainEnabled((prev) => (prev === nextEnabled ? prev : nextEnabled));
    };
    window.addEventListener('novamusic:customization-changed', syncCustom);
    return () => window.removeEventListener('novamusic:customization-changed', syncCustom);
  }, []);

  useEffect(() => {
    if (!rainEnabled || paused) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let stamps = buildGlowStamps(plateRef.current.particles.rgb);
    let petalStamps = buildPetalStamps(plateRef.current.particles.rgb);
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;

    const isLowPowerDevice =
      (typeof navigator !== 'undefined' &&
        typeof navigator.hardwareConcurrency === 'number' &&
        navigator.hardwareConcurrency > 0 &&
        navigator.hardwareConcurrency <= 4) ||
      window.innerWidth < 768;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, isLowPowerDevice ? 1 : 1.25);
    let particles: RomanticParticle[] = [];
    let rafId = 0;
    let lastDrawTime = 0;
    let lastPhysicsTime = performance.now();

    const syncDimensions = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const isLargeTvDisplay = width >= 1600;
      dpr = Math.min(window.devicePixelRatio || 1, isLowPowerDevice || width < 768 || isLargeTvDisplay ? 1 : 1.15);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const maxCount = isLowPowerDevice || width < 768 ? 20 : isLargeTvDisplay ? 24 : 32;
      const minCount = isLowPowerDevice || width < 768 ? 12 : 18;
      const targetCount = Math.min(maxCount, Math.max(minCount, Math.floor((width * height) / 48000)));
      if (particles.length === 0) {
        particles = Array.from({ length: targetCount }, () =>
          createParticle(width, height, true)
        );
      } else if (particles.length < targetCount) {
        while (particles.length < targetCount) {
          particles.push(createParticle(width, height, true));
        }
      } else if (particles.length > targetCount) {
        particles.length = targetCount;
      }
    };

    const drawFrame = (now: number, animate: boolean) => {
      const dtMs = Math.min(64, Math.max(8, now - lastPhysicsTime));
      lastPhysicsTime = now;
      const step = dtMs / 16.6667;
      const palette = plateRef.current.particles;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (animate) {
          const sway = Math.sin(now * 0.00065 + p.phase) * 0.22 * p.depth;
          p.x += (p.vx + sway) * step;
          p.y += p.vy * step;
          p.rotation += p.rotSpeed * step;

          if (p.kind === 'petal') {
            if (p.y > height + 30 || p.x < -80 || p.x > width + 80) {
              particles[i] = createParticle(width, height, false);
              continue;
            }
          } else {
            if (p.y < -80 || p.x < -90 || p.x > width + 90) {
              particles[i] = createParticle(width, height, false);
              continue;
            }
          }
        }

        const pulse = 0.68 + 0.32 * Math.sin(now * p.twinkleSpeed + p.phase);
        const edgeFade =
          p.y < 50
            ? Math.max(0.15, p.y / 50)
            : p.y > height - 80
            ? Math.max(0.15, (height - p.y) / 80)
            : 1;
        const alpha = p.alpha * pulse * edgeFade * palette.opacityMultiplier;
        const stamp = stamps[p.slot];

        if (p.kind === 'bokeh') {
          ctx.globalAlpha = Math.min(1, alpha * 1.1);
          ctx.drawImage(stamp, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        } else if (p.kind === 'petal') {
          const cos = Math.cos(p.rotation) * dpr;
          const sin = Math.sin(p.rotation) * dpr;
          ctx.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr);
          ctx.globalAlpha = Math.min(1, alpha * 0.48);
          ctx.drawImage(stamp, -p.size * 2, -p.size * 2, p.size * 4, p.size * 4);

          const petalDrawRadius = (p.size * 16) / 13;
          ctx.globalAlpha = Math.min(1, alpha);
          ctx.drawImage(
            petalStamps[p.slot],
            -petalDrawRadius,
            -petalDrawRadius,
            petalDrawRadius * 2,
            petalDrawRadius * 2
          );
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else {
          const glowR = p.size * 3.4;
          ctx.globalAlpha = Math.min(1, alpha * 0.85);
          ctx.drawImage(stamp, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);

          ctx.globalAlpha = Math.min(1, alpha);
          ctx.fillStyle = palette.sparkFill;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const frameIntervalMs = isLowPowerDevice ? 42 : 32;
    const tick = (now: number) => {
      if (reducedMotion || pausedRef.current || document.visibilityState === 'hidden') {
        rafId = 0;
        return;
      }
      if (now - lastDrawTime >= frameIntervalMs) {
        lastDrawTime = now;
        drawFrame(now, true);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastPhysicsTime = performance.now();
      lastDrawTime = 0;
      if (reducedMotion) {
        drawFrame(lastPhysicsTime, false);
      } else if (document.visibilityState !== 'hidden') {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startLoop();
    };

    const handlePlateChange = (ev: Event) => {
      const nextPlate =
        ((ev as CustomEvent)?.detail?.plate as ColorPlate | undefined) ||
        getColorPlateById(getStoredColorPlateId());
      plateRef.current = nextPlate;
      setActivePlate(nextPlate);
      stamps = buildGlowStamps(nextPlate.particles.rgb);
      petalStamps = buildPetalStamps(nextPlate.particles.rgb);
      drawFrame(performance.now(), false);
    };

    syncDimensions();
    startLoop();

    window.addEventListener('resize', syncDimensions, { passive: true });
    window.addEventListener(COLOR_PLATE_EVENT, handlePlateChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncDimensions);
      window.removeEventListener(COLOR_PLATE_EVENT, handlePlateChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [rainEnabled, paused]);

  useEffect(() => {
    const handlePlateOnly = (ev: Event) => {
      const nextPlate =
        ((ev as CustomEvent)?.detail?.plate as ColorPlate | undefined) ||
        getColorPlateById(getStoredColorPlateId());
      plateRef.current = nextPlate;
      setActivePlate(nextPlate);
    };
    window.addEventListener(COLOR_PLATE_EVENT, handlePlateOnly);
    return () => window.removeEventListener(COLOR_PLATE_EVENT, handlePlateOnly);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-[background] duration-300"
      style={{
        contain: 'strict',
        transform: 'translate3d(0, 0, 0)',
        background: `linear-gradient(135deg, ${activePlate.surfaces.bgCanvasFrom} 0%, ${activePlate.surfaces.bgCanvasVia} 50%, ${activePlate.surfaces.bgCanvasTo} 100%)`,
      }}
    >
      {/* Dynamic Plate Aurora Backdrop */}
      <div
        className="absolute inset-0 opacity-90 transition-opacity duration-300"
        style={{
          background: activePlate.particles.aurora,
        }}
      />
      {rainEnabled && (
        <canvas
          ref={canvasRef}
          className="relative h-full w-full"
          style={{ transform: 'translate3d(0, 0, 0)' }}
        />
      )}
    </div>
  );
};
