import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

interface LoadingScreenProps {
  onComplete?: () => void;
  minDurationMs?: number;
}

const WAVE_BARS = [
  { x: 17.5, y: 27, height: 10, opacity: 0.86, delay: '-0.68s', duration: '0.96s', fill: 'accent' },
  { x: 23.5, y: 20, height: 24, opacity: 1, delay: '-0.44s', duration: '1.08s', fill: 'accent' },
  { x: 30.25, y: 14.5, height: 35, opacity: 1, delay: '-0.18s', duration: '0.92s', fill: 'white' },
  { x: 37, y: 21, height: 22, opacity: 1, delay: '-0.56s', duration: '1.12s', fill: 'accent' },
  { x: 43, y: 26.5, height: 11, opacity: 0.86, delay: '-0.32s', duration: '1.0s', fill: 'accent' },
] as const;

const PULSE_RINGS = [
  { delay: '0s', border: 'rgba(56, 189, 248, 0.34)' },
  { delay: '0.78s', border: 'rgba(139, 92, 246, 0.30)' },
  { delay: '1.56s', border: 'rgba(232, 121, 249, 0.24)' },
] as const;

const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  onComplete,
  minDurationMs = 950,
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `nm-splash-bg-${uid}`;
  const accentId = `nm-splash-accent-${uid}`;
  const coreId = `nm-splash-core-${uid}`;
  const orbitId = `nm-splash-orbit-${uid}`;

  // Lock skip decision ONCE on mount so writing sessionStorage inside useEffect
  // can never flip skipSplash on a subsequent re-render and cancel the dismiss timers.
  const [skipSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      if (new URLSearchParams(window.location.search).get('autostart') === '1') return true;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
      if (window.sessionStorage?.getItem('novamusic_boot_seen') === '1') return true;
    } catch {
      return false;
    }
    return false;
  });

  const [exiting, setExiting] = useState(skipSplash);
  const [visible, setVisible] = useState(!skipSplash);
  const barRef = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const dismiss = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (barRef.current) {
      barRef.current.style.transform = 'scaleX(1)';
    }
    setExiting(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setVisible(false);
      onCompleteRef.current?.();
    }, 280);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (skipSplash) {
      onCompleteRef.current?.();
      return;
    }
    try {
      window.sessionStorage?.setItem('novamusic_boot_seen', '1');
    } catch {}

    const durationMs = Math.max(450, minDurationMs);
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      if (doneRef.current) return;
      const elapsed = now - startTime;
      const raw = Math.min(1, Math.max(0, elapsed / durationMs));
      const eased = raw < 0.85 ? easeOutExpo(raw / 0.85) * 0.94 : 0.94 + ((raw - 0.85) / 0.15) * 0.06;

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${eased.toFixed(4)})`;
      }

      if (raw >= 1) {
        dismiss();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName || document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        dismiss();
      }
    };

    rafId = requestAnimationFrame(tick);
    window.addEventListener('keydown', onKeyDown);
    // Hard fallback so throttled/backgrounded WebViews can never hang on splash
    const safetyTimer = setTimeout(dismiss, durationMs + 180);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(safetyTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dismiss, minDurationMs, skipSplash]);

  if (!visible) return null;

  return (
    <div
      onClick={dismiss}
      role="status"
      aria-label="Loading NovaMusic"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden select-none cursor-pointer transition-[opacity,transform] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        exiting ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #171033 0%, #09071A 52%, #04030B 100%)',
        transform: 'translateZ(0)',
        willChange: 'opacity, transform',
      }}
    >
      {/* Pure radial-gradient atmosphere washes — zero blur filters for zero flicker across TVs/boards/PCs */}
      <div
        aria-hidden="true"
        className="nm-splash-aura pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.20) 0%, rgba(129, 140, 248, 0.14) 24%, rgba(232, 121, 249, 0.06) 44%, transparent 66%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 46% at 50% 100%, rgba(139, 92, 246, 0.16) 0%, transparent 70%)',
        }}
      />

      {/* Fine acoustic hairline grid vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255, 255, 255, 0.9) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          maskImage:
            'radial-gradient(circle at 50% 46%, black 0%, rgba(0,0,0,0.45) 38%, transparent 70%)',
          WebkitMaskImage:
            'radial-gradient(circle at 50% 46%, black 0%, rgba(0,0,0,0.45) 38%, transparent 70%)',
        }}
      />

      {/* Center Stage Lockup */}
      <div
        className={`relative z-10 flex flex-col items-center transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          exiting ? 'scale-[1.06] -translate-y-1.5' : 'scale-100 translate-y-0'
        }`}
      >
        {/* Emblem + Orbital Resonance System */}
        <div className="relative flex h-[220px] w-[220px] sm:h-[264px] sm:w-[264px] items-center justify-center">
          {/* Expanding concentric acoustic pulse rings */}
          {PULSE_RINGS.map((ring, idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className="nm-splash-ring pointer-events-none absolute h-[132px] w-[132px] sm:h-[154px] sm:w-[154px] rounded-full border"
              style={{
                borderColor: ring.border,
                animationDelay: ring.delay,
              }}
            />
          ))}

          {/* Precision counter-rotating orbital arcs (no SVG filters) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 264 264"
            className="pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
          >
            <defs>
              <linearGradient id={orbitId} x1="0" y1="0" x2="264" y2="264" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="50%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#E879F9" />
              </linearGradient>
            </defs>

            {/* Static precision hairline track */}
            <circle
              cx="132"
              cy="132"
              r="98"
              stroke="white"
              strokeOpacity="0.065"
              strokeWidth="1"
            />

            {/* Primary segmented sweep arc */}
            <g className="nm-splash-orbit" style={{ transformOrigin: '132px 132px' }}>
              <circle
                cx="132"
                cy="132"
                r="98"
                stroke={`url(#${orbitId})`}
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeDasharray="118 112 46 340"
                strokeOpacity="0.88"
              />
              <circle cx="132" cy="34" r="3" fill="#67E8F9" />
            </g>

            {/* Outer counter-rotating fine dashed ring */}
            <g className="nm-splash-orbit-rev" style={{ transformOrigin: '132px 132px' }}>
              <circle
                cx="132"
                cy="132"
                r="116"
                stroke={`url(#${orbitId})`}
                strokeWidth="1"
                strokeLinecap="round"
                strokeDasharray="24 58 6 92 140 408"
                strokeOpacity="0.46"
              />
              <circle cx="248" cy="132" r="2.2" fill="#E879F9" opacity="0.9" />
              <circle cx="16" cy="132" r="1.8" fill="#818CF8" opacity="0.7" />
            </g>
          </svg>

          {/* Hero NovaMusic Squircle Mark */}
          <div
            className="nm-splash-emblem relative h-[96px] w-[96px] sm:h-[112px] sm:w-[112px] overflow-hidden rounded-[26px] sm:rounded-[30px]"
            style={{
              boxShadow:
                '0 22px 60px -12px rgba(99, 102, 241, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.14)',
            }}
          >
            <svg
              viewBox="0 0 64 64"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-full w-full"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#1E1747" />
                  <stop offset="55%" stopColor="#0E0B26" />
                  <stop offset="100%" stopColor="#070614" />
                </linearGradient>
                <linearGradient id={accentId} x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#22D3EE" />
                  <stop offset="52%" stopColor="#818CF8" />
                  <stop offset="100%" stopColor="#E879F9" />
                </linearGradient>
                <radialGradient id={coreId} cx="50%" cy="46%" r="55%">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.34" />
                  <stop offset="60%" stopColor="#8B5CF6" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#070614" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Nocturnal squircle base */}
              <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
              <circle cx="32" cy="32" r="26" fill={`url(#${coreId})`} />

              {/* Inner resonance orbit */}
              <circle
                cx="32"
                cy="32"
                r="21.5"
                stroke={`url(#${accentId})`}
                strokeWidth="1.65"
                strokeLinecap="round"
                strokeDasharray="48 14 24 14"
                strokeOpacity="0.78"
              />

              {/* Live harmonic equalizer bars */}
              {WAVE_BARS.map((bar, idx) => (
                <rect
                  key={idx}
                  x={bar.x}
                  y={bar.y}
                  width="3.5"
                  height={bar.height}
                  rx="1.75"
                  fill={bar.fill === 'white' ? '#FFFFFF' : `url(#${accentId})`}
                  opacity={bar.opacity}
                  className="nm-splash-bar"
                  style={{
                    animationDelay: bar.delay,
                    animationDuration: bar.duration,
                  }}
                />
              ))}

              {/* Signature 4-point cyan nova crest */}
              <path
                d="M45 14L46.1 17.4L49.5 18.5L46.1 19.6L45 23L43.9 19.6L40.5 18.5L43.9 17.4L45 14Z"
                fill="#67E8F9"
                className="nm-splash-star"
              />
            </svg>

            {/* Diagonal specular sheen sweep inside clipped squircle */}
            <div
              aria-hidden="true"
              className="nm-splash-sheen pointer-events-none absolute inset-y-0 left-0 w-10"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.32) 50%, transparent 100%)',
              }}
            />
          </div>
        </div>

        {/* Masked Editorial Wordmark */}
        <div className="mt-4 overflow-hidden">
          <h1
            className="nm-splash-word text-[34px] sm:text-[42px] font-extrabold leading-none tracking-[-0.038em] text-white"
            style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
          >
            Nova
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  'linear-gradient(100deg, #67E8F9 0%, #818CF8 52%, #E879F9 100%)',
              }}
            >
              Music
            </span>
          </h1>
        </div>

        {/* Precision Hairline Progress Bar */}
        <div className="nm-splash-track-in mt-7 h-[2px] w-40 sm:w-48 overflow-hidden rounded-full bg-white/[0.10]">
          <div
            ref={barRef}
            className="h-full w-full origin-left rounded-full"
            style={{
              transform: 'scaleX(0)',
              background:
                'linear-gradient(90deg, #22D3EE 0%, #818CF8 50%, #E879F9 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
