import React, { useEffect, useRef } from 'react';

type ParticleKind = 'bokeh' | 'petal' | 'spark';
type ParticleHue = 'rose' | 'violet' | 'fuchsia' | 'cyan';

interface RomanticParticle {
  kind: ParticleKind;
  hue: ParticleHue;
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

const RGB_MAP: Record<ParticleHue, string> = {
  rose: '244, 114, 182',
  fuchsia: '232, 121, 249',
  violet: '167, 139, 250',
  cyan: '103, 232, 249',
};

function pickHue(kind: ParticleKind): ParticleHue {
  const r = Math.random();
  if (kind === 'petal') {
    if (r < 0.48) return 'rose';
    if (r < 0.85) return 'fuchsia';
    return 'violet';
  }
  if (kind === 'bokeh') {
    if (r < 0.38) return 'rose';
    if (r < 0.72) return 'violet';
    if (r < 0.9) return 'fuchsia';
    return 'cyan';
  }
  if (r < 0.35) return 'rose';
  if (r < 0.7) return 'violet';
  return 'cyan';
}

function createParticle(width: number, height: number, scatterY: boolean): RomanticParticle {
  const roll = Math.random();
  const kind: ParticleKind = roll < 0.24 ? 'bokeh' : roll < 0.56 ? 'petal' : 'spark';
  const depth = 0.25 + Math.random() * 0.75;
  const hue = pickHue(kind);

  if (kind === 'bokeh') {
    return {
      kind,
      hue,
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
      hue,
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
    hue,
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

function buildGlowStamps(): Record<ParticleHue, HTMLCanvasElement> {
  const stamps = {} as Record<ParticleHue, HTMLCanvasElement>;
  (Object.keys(RGB_MAP) as ParticleHue[]).forEach((hue) => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    if (gctx) {
      const rgb = RGB_MAP[hue];
      const grad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, `rgba(${rgb}, 1)`);
      grad.addColorStop(0.42, `rgba(${rgb}, 0.42)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 64, 64);
    }
    stamps[hue] = c;
  });
  return stamps;
}

export const ParticleRainBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const stamps = buildGlowStamps();
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    let particles: RomanticParticle[] = [];
    let rafId = 0;
    let lastDrawTime = 0;
    let lastPhysicsTime = performance.now();

    const syncDimensions = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(42, Math.max(20, Math.floor((width * height) / 42000)));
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
        const alpha = p.alpha * pulse * edgeFade;
        const stamp = stamps[p.hue];

        if (p.kind === 'bokeh') {
          ctx.globalAlpha = Math.min(1, alpha * 1.1);
          ctx.drawImage(stamp, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        } else if (p.kind === 'petal') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.globalAlpha = Math.min(1, alpha * 0.48);
          ctx.drawImage(stamp, -p.size * 2, -p.size * 2, p.size * 4, p.size * 4);

          ctx.globalAlpha = Math.min(1, alpha);
          ctx.fillStyle = `rgb(${RGB_MAP[p.hue]})`;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.bezierCurveTo(
            p.size * 0.95,
            -p.size * 0.35,
            p.size * 0.75,
            p.size * 0.75,
            0,
            p.size
          );
          ctx.bezierCurveTo(
            -p.size * 0.75,
            p.size * 0.75,
            -p.size * 0.95,
            -p.size * 0.35,
            0,
            -p.size
          );
          ctx.fill();
          ctx.restore();
        } else {
          const glowR = p.size * 3.4;
          ctx.globalAlpha = Math.min(1, alpha * 0.85);
          ctx.drawImage(stamp, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);

          ctx.globalAlpha = Math.min(1, alpha);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (reducedMotion || document.visibilityState === 'hidden') {
        rafId = 0;
        return;
      }
      // Smooth 30fps ambient drift avoids fighting UI scroll & WebGL compositing
      if (now - lastDrawTime >= 32) {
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

    syncDimensions();
    startLoop();

    window.addEventListener('resize', syncDimensions);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncDimensions);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-gradient-to-br from-[#070412] via-[#0c061d] to-[#060917]"
    >
      {/* Static Gradient Aurora (Zero expensive full-screen CSS Gaussian blur passes) */}
      <div
        className="absolute inset-0 opacity-90"
        style={{
          background:
            'radial-gradient(circle at 12% 14%, rgba(236,72,153,0.14) 0%, transparent 44%), radial-gradient(circle at 86% 28%, rgba(139,92,246,0.15) 0%, transparent 48%), radial-gradient(circle at 52% 88%, rgba(99,102,241,0.12) 0%, transparent 46%)',
        }}
      />
      <canvas ref={canvasRef} className="relative h-full w-full" />
    </div>
  );
};
