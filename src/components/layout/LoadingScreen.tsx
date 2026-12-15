import React, { useEffect, useMemo, useRef, useState } from 'react';

interface LoadingScreenProps {
  onComplete?: () => void;
  minDurationMs?: number;
}

const RAY_COUNT = 64;
const BASE_RADIUS = 96;
const RING_CIRCUMFERENCE = 1288;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOutBack = (x: number) =>
  1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

const RAY_BASE_LENGTHS = Array.from({ length: RAY_COUNT }, (_, i) => {
  const a = (2 * Math.PI * i) / RAY_COUNT;
  return (
    16 +
    54 *
      (0.5 + 0.5 * Math.sin(3 * a + 0.6)) *
      (0.55 + 0.45 * Math.pow(Math.sin(5 * a + 1.2), 2))
  );
});

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  onComplete,
  minDurationMs = 1150,
}) => {
  const skipSplash = (() => {
    if (typeof window === 'undefined') return true;
    try {
      if (new URLSearchParams(window.location.search).get('autostart') === '1') return true;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
      if (window.sessionStorage?.getItem('novamusic_boot_seen') === '1') return true;
    } catch {
      return false;
    }
    return false;
  })();
  const [fadingOut, setFadingOut] = useState(skipSplash);
  const [visible, setVisible] = useState(!skipSplash);

  const stageRef = useRef<SVGSVGElement | null>(null);
  const coreRef = useRef<SVGCircleElement | null>(null);
  const sparkRef = useRef<SVGGElement | null>(null);
  const progRef = useRef<SVGCircleElement | null>(null);
  const rayRefs = useRef<(SVGLineElement | null)[]>([]);

  const stars = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => {
        const s1 = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
        const s2 = Math.sin(i * 93.9898 + 67.345) * 24634.6345;
        const s3 = Math.sin(i * 45.164 + 12.989) * 19283.4712;
        const frac = (v: number) => v - Math.floor(v);
        const size = 1 + frac(s3) * 2;
        return {
          left: `${(frac(s1) * 100).toFixed(2)}%`,
          top: `${(frac(s2) * 100).toFixed(2)}%`,
          size: `${size.toFixed(2)}px`,
          delay: `${(-frac(s1 + s2) * 3).toFixed(2)}s`,
        };
      }),
    []
  );

  useEffect(() => {
    if (skipSplash) {
      onComplete?.();
      return;
    }
    try {
      window.sessionStorage?.setItem('novamusic_boot_seen', '1');
    } catch {}
    const durationSec = Math.max(0.7, minDurationMs / 1000);
    const t0 = performance.now();
    let rafId = 0;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    let done = false;

    const triggerFinish = () => {
      if (done) return;
      done = true;
      setFadingOut(true);
      hideTimer = setTimeout(() => {
        setVisible(false);
        if (onComplete) onComplete();
      }, 320);
    };

    const frame = (now: number) => {
      if (done) return;
      const t = (now - t0) / 1000;
      const progress = clamp(t / durationSec);

      if (stageRef.current) {
        const fadeIn = clamp(t / 0.28);
        stageRef.current.style.opacity = fadeIn.toFixed(3);
      }

      const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 10.05), 3);
      const live = clamp((t - durationSec * 0.28) / (durationSec * 0.25));

      for (let i = 0; i < RAY_COUNT; i++) {
        const rayEl = rayRefs.current[i];
        if (!rayEl) continue;
        const a = (2 * Math.PI * i) / RAY_COUNT;
        const staggerDelay = durationSec * 0.08 + (i / RAY_COUNT) * (durationSec * 0.24);
        const p = easeOutBack(clamp((t - staggerDelay) / (durationSec * 0.22)));
        const w = 1 + 0.55 * Math.sin(t * 3.2 + i * 0.45) * live + 0.6 * beat * live;
        const r1 = BASE_RADIUS + RAY_BASE_LENGTHS[i] * p * w;
        const hue = 190 + 130 * (0.5 - 0.5 * Math.cos(a - Math.PI / 4 + t * 0.6));

        rayEl.setAttribute('x1', (256 + BASE_RADIUS * Math.cos(a)).toFixed(1));
        rayEl.setAttribute('y1', (256 + BASE_RADIUS * Math.sin(a)).toFixed(1));
        rayEl.setAttribute('x2', (256 + r1 * Math.cos(a)).toFixed(1));
        rayEl.setAttribute('y2', (256 + r1 * Math.sin(a)).toFixed(1));
        rayEl.setAttribute('stroke', `hsl(${hue.toFixed(0)},95%,64%)`);
      }

      if (coreRef.current) {
        const intro = clamp(t / (durationSec * 0.35));
        coreRef.current.setAttribute(
          'r',
          (10 + 110 * intro * intro + 10 * beat * live).toFixed(1)
        );
      }

      if (sparkRef.current) {
        const s =
          easeOutBack(clamp((t - 0.08) / (durationSec * 0.25))) *
          (1 + 0.06 * beat * live);
        sparkRef.current.setAttribute(
          'transform',
          `translate(256 256) scale(${s.toFixed(3)}) translate(-256 -256)`
        );
      }

      if (progRef.current) {
        progRef.current.setAttribute(
          'stroke-dashoffset',
          (RING_CIRCUMFERENCE * (1 - progress)).toFixed(1)
        );
      }

      if (t >= durationSec) {
        triggerFinish();
        return;
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    const safetyTimer = setTimeout(triggerFinish, Math.max(750, minDurationMs) + 220);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(safetyTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [minDurationMs, onComplete, skipSplash]);

  if (!visible) return null;

  return (
    <div
      onClick={() => {
        setFadingOut(true);
        setTimeout(() => {
          setVisible(false);
          if (onComplete) onComplete();
        }, 300);
      }}
      className={`fixed inset-0 z-[100] grid place-items-center transition-opacity duration-500 select-none overflow-hidden ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{ background: 'var(--nm-loader-bg)' }}
      role="status"
      aria-label="Loading NovaMusic"
    >
      {/* Twinkling background stars */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
        {stars.map((star, idx) => (
          <div
            key={idx}
            className="nova-loader-dot absolute rounded-full bg-white"
            style={{
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              animationDelay: star.delay,
            }}
          />
        ))}
      </div>

      <svg
        ref={stageRef}
        viewBox="0 0 512 512"
        aria-label="Novamusic loading"
        className="relative z-10 w-[min(72vmin,540px)] h-auto overflow-visible"
      >
        <defs>
          <radialGradient id="nova-core-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="0.35" stopColor="#F0ABFC" stopOpacity="0.45" />
            <stop offset="1" stopColor="#7C3AED" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="nova-ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22D3EE" />
            <stop offset="1" stopColor="#E879F9" />
          </linearGradient>
          <filter
            id="nova-glow"
            filterUnits="userSpaceOnUse"
            x="-60"
            y="-60"
            width="632"
            height="632"
          >
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle
          cx="256"
          cy="256"
          r="205"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.08"
          strokeWidth="3"
        />
        <circle
          ref={progRef}
          cx="256"
          cy="256"
          r="205"
          fill="none"
          stroke="url(#nova-ring-grad)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="1288"
          strokeDashoffset="1288"
          transform="rotate(-90 256 256)"
          filter="url(#nova-glow)"
        />
        <circle ref={coreRef} cx="256" cy="256" r="10" fill="url(#nova-core-grad)" />
        <g strokeWidth="7" strokeLinecap="round" filter="url(#nova-glow)">
          {Array.from({ length: RAY_COUNT }, (_, i) => (
            <line
              key={i}
              ref={(el) => {
                rayRefs.current[i] = el;
              }}
              x1="256"
              y1="256"
              x2="256"
              y2="256"
            />
          ))}
        </g>
        <g className="nova-loader-orbit">
          <ellipse
            cx="256"
            cy="256"
            rx="178"
            ry="52"
            transform="rotate(-28 256 256)"
            fill="none"
            stroke="url(#nova-ring-grad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="210 40 80 40"
            filter="url(#nova-glow)"
          />
        </g>
        <g className="nova-loader-spin-rev">
          <g ref={sparkRef} fill="#fff" filter="url(#nova-glow)">
            <path d="M256 168 Q262 250 344 256 Q262 262 256 344 Q250 262 168 256 Q250 250 256 168Z" />
            <path
              d="M256 214 Q258 254 298 256 Q258 258 256 298 Q254 258 214 256 Q254 254 256 214Z"
              transform="rotate(45 256 256)"
              opacity="0.7"
            />
            <circle cx="256" cy="256" r="9" />
          </g>
        </g>
      </svg>
    </div>
  );
};
