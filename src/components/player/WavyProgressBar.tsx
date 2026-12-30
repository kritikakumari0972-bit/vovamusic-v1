import React, { useEffect, useRef, useState } from 'react';
import { ArtworkNeonPalette, DEFAULT_NEON_PALETTE } from '../../utils/artworkPalette';
import { SeekBarStyle } from '../../services/player/playerCustomization';
import { buildSeamlessGradientStops, needsCanvasResize } from '../../services/player/flowingBarMath';

interface WavyProgressBarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackSpeed?: number;
  palette?: ArtworkNeonPalette;
  styleMode?: SeekBarStyle;
  onSeek: (time: number) => void;
  formatTime: (seconds: number) => string;
}

const WAVE_FREQ = 0.082;
const WAVE_SPEED = 1.6;
const MAX_AMP = 5.0;

export const WavyProgressBar: React.FC<WavyProgressBarProps> = ({
  currentTime,
  duration,
  isPlaying,
  playbackSpeed = 1,
  palette = DEFAULT_NEON_PALETTE,
  styleMode = 'wave',
  onSeek,
  formatTime,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);

  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  const durationRef = useRef<number>(Math.max(1, duration));
  const targetTimeRef = useRef<number>(currentTime);
  const displayTimeRef = useRef<number>(currentTime);
  const paletteRef = useRef<ArtworkNeonPalette>(palette);
  const styleModeRef = useRef<SeekBarStyle>(styleMode);
  const hoverPercentRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const kickLoopRef = useRef<() => void>(() => {});
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 560,
    height: 32,
    dpr: 1,
  });
  const animStateRef = useRef<{ phase: number; amp: number; colorFlow: number }>({
    phase: 0,
    amp: isPlaying ? MAX_AMP : 0,
    colorFlow: 0,
  });

  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed;
  durationRef.current = Math.max(1, duration);
  paletteRef.current = palette || DEFAULT_NEON_PALETTE;
  styleModeRef.current = styleMode;

  useEffect(() => {
    const prev = targetTimeRef.current;
    targetTimeRef.current = currentTime;
    if (Math.abs(currentTime - displayTimeRef.current) > 1.25 || Math.abs(currentTime - prev) > 1.5) {
      displayTimeRef.current = currentTime;
    }
    kickLoopRef.current();
  }, [currentTime]);

  useEffect(() => {
    kickLoopRef.current();
  }, [isPlaying, duration, styleMode, palette.primary, palette.secondary, palette.tertiary]);

  useEffect(() => {
    hoverPercentRef.current = hoverTime !== null ? hoverPercent : null;
    kickLoopRef.current();
  }, [hoverTime, hoverPercent]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = Boolean(motionQuery?.matches);

    const updateCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(120, Math.round(rect.width));
      const height = 32;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      sizeRef.current = { width, height, dpr };
      if (needsCanvasResize(canvas.width, canvas.height, targetW, targetH)) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    updateCanvasSize();
    let rafId = 0;
    let lastTs = 0;

    const drawFrame = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height, dpr } = sizeRef.current;
      const midY = height / 2;
      const { phase, amp, colorFlow } = animStateRef.current;
      const activePalette = paletteRef.current;
      const mode = styleModeRef.current;

      const dur = durationRef.current;
      const pct = Math.min(1, Math.max(0, displayTimeRef.current / dur));
      const playheadX = pct * width;
      const hoverPct = hoverPercentRef.current;
      const hoverX = hoverPct !== null ? Math.min(width, Math.max(0, (hoverPct / 100) * width)) : null;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const shiftPx = reducedMotion ? 0 : (colorFlow % 1) * width;
      const grad = ctx.createLinearGradient(-width + shiftPx, 0, width + shiftPx, 0);
      for (const stop of buildSeamlessGradientStops(activePalette)) {
        grad.addColorStop(stop.offset, stop.color);
      }

      if (mode === 'waveform') {
        const bars = 68;
        const step = width / bars;
        const barW = Math.max(2, step * 0.56);
        for (let i = 0; i < bars; i++) {
          const x = i * step + (step - barW) / 2;
          // Static deterministic envelope shaped like an audio waveform (never pretends live FFT when paused)
          const hNorm = 0.24 + 0.52 * Math.abs(Math.sin(i * 0.42) * Math.cos(i * 0.17));
          const barH = Math.max(4, hNorm * (height - 8));
          const isPast = x <= playheadX;
          const isHoverPreview = hoverX !== null && x > playheadX && x <= hoverX;
          ctx.fillStyle = isPast
            ? grad
            : isHoverPreview
            ? 'rgba(255,255,255,0.45)'
            : 'rgba(255,255,255,0.18)';
          ctx.beginPath();
          ctx.roundRect(x, midY - barH / 2, barW, barH, 2);
          ctx.fill();
        }
        // Subtle playhead indicator line
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.min(width - 2, Math.max(1, playheadX - 1)), 3, 2, height - 6);
        ctx.restore();
        return;
      }

      if (mode === 'neon_bar' || mode === 'minimal') {
        const trackH = mode === 'minimal' ? 2.5 : 5;
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.roundRect(0, midY - trackH / 2, width, trackH, trackH / 2);
        ctx.fill();

        if (hoverX !== null && hoverX > playheadX) {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.beginPath();
          ctx.roundRect(playheadX, midY - trackH / 2, hoverX - playheadX, trackH, trackH / 2);
          ctx.fill();
        }

        if (playheadX > 0.5) {
          if (mode === 'neon_bar') {
            ctx.globalAlpha = 0.35;
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(0, midY - trackH, playheadX, trackH * 2, trackH);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(0, midY - trackH / 2, playheadX, trackH, trackH / 2);
          ctx.fill();
        }

        const thumbX = Math.min(width - 4, Math.max(4, playheadX));
        if (mode === 'neon_bar') {
          ctx.beginPath();
          ctx.arc(thumbX, midY, hoverPct !== null || isDraggingRef.current ? 8.5 : 7, 0, Math.PI * 2);
          ctx.fillStyle = activePalette.glowStrong;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(thumbX, midY, hoverPct !== null || isDraggingRef.current ? 5.5 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.restore();
        return;
      }

      // Default: signature flowing sine-wave seek bar
      const traceWaveSegment = (xStart: number, xEnd: number) => {
        if (xEnd <= xStart) return;
        ctx.beginPath();
        if (amp < 0.06) {
          ctx.moveTo(xStart, midY);
          ctx.lineTo(xEnd, midY);
          return;
        }
        const y0 = midY + Math.sin(xStart * WAVE_FREQ - phase) * amp;
        ctx.moveTo(xStart, y0);
        const step = 3;
        for (let x = xStart + step; x < xEnd; x += step) {
          ctx.lineTo(x, midY + Math.sin(x * WAVE_FREQ - phase) * amp);
        }
        ctx.lineTo(xEnd, midY + Math.sin(xEnd * WAVE_FREQ - phase) * amp);
      };

      if (playheadX < width) {
        traceWaveSegment(playheadX, width);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (hoverX !== null && hoverX > playheadX) {
        traceWaveSegment(playheadX, hoverX);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (playheadX > 0.5) {
        traceWaveSegment(0, playheadX);
        ctx.globalAlpha = 0.34;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 7.5;
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3.25;
        ctx.stroke();
      }

      const thumbX = Math.min(width - 4, Math.max(4, playheadX));
      const thumbY =
        amp < 0.06 ? midY : midY + Math.sin(thumbX * WAVE_FREQ - phase) * amp;

      ctx.beginPath();
      ctx.arc(thumbX, thumbY, hoverPct !== null || isDraggingRef.current ? 9 : 7.5, 0, Math.PI * 2);
      ctx.fillStyle = activePalette.glowStrong;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(thumbX, thumbY, hoverPct !== null || isDraggingRef.current ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.restore();
    };

    const tick = (ts: number) => {
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const state = animStateRef.current;
      const playing = isPlayingRef.current;

      const targetAmp = reducedMotion ? 0 : playing ? MAX_AMP : 0;
      state.amp += (targetAmp - state.amp) * Math.min(1, dt * 6.5);
      if (playing || state.amp > 0.06) {
        state.phase = (state.phase + dt * WAVE_SPEED) % (Math.PI * 200);
        if (!reducedMotion) {
          state.colorFlow = (state.colorFlow + dt * 0.28) % 1;
        }
      }

      if (playing && !isDraggingRef.current) {
        displayTimeRef.current = Math.min(
          durationRef.current,
          displayTimeRef.current + dt * playbackSpeedRef.current
        );
        const drift = targetTimeRef.current - displayTimeRef.current;
        if (Math.abs(drift) > 0.02) {
          displayTimeRef.current += drift * Math.min(1, dt * 8);
        }
      } else {
        displayTimeRef.current +=
          (targetTimeRef.current - displayTimeRef.current) * Math.min(1, dt * 16);
      }

      const isHidden = container.offsetParent === null && window.getComputedStyle(container).position !== 'fixed';
      if (!isHidden) {
        drawFrame();
      }
      const settled =
        isHidden ||
        reducedMotion ||
        (!playing &&
          state.amp < 0.04 &&
          Math.abs(targetTimeRef.current - displayTimeRef.current) < 0.02);
      if (!settled) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const kickLoop = () => {
      if (!rafId) {
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };
    kickLoopRef.current = kickLoop;

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      updateCanvasSize();
      drawFrame();
      if (rect && rect.width > 0 && isPlayingRef.current) {
        kickLoop();
      }
    });
    resizeObserver.observe(container);

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      kickLoop();
    };
    motionQuery?.addEventListener?.('change', handleMotionChange);

    rafId = window.requestAnimationFrame(tick);
    return () => {
      kickLoopRef.current = () => {};
      resizeObserver.disconnect();
      motionQuery?.removeEventListener?.('change', handleMotionChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const safeDuration = Math.max(1, duration);
  const clampedTime = Math.min(Math.max(0, currentTime), safeDuration);

  return (
    <div className="w-full max-w-xl mt-4 px-1">
      <div
        ref={containerRef}
        className="relative group w-full h-9 flex items-center cursor-pointer mb-1"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          setHoverPercent(pct * 100);
          setHoverTime(pct * safeDuration);
        }}
        onMouseLeave={() => {
          setHoverTime(null);
          isDraggingRef.current = false;
        }}
        onPointerDown={() => {
          isDraggingRef.current = true;
        }}
        onPointerUp={() => {
          isDraggingRef.current = false;
        }}
        onPointerCancel={() => {
          isDraggingRef.current = false;
        }}
      >
        {hoverTime !== null && (
          <div
            className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-black/90 border border-white/15 text-[11px] font-mono tabular-nums text-white pointer-events-none z-30"
            style={{ left: `${hoverPercent}%` }}
          >
            {formatTime(hoverTime)}
          </div>
        )}

        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="w-full h-8 block pointer-events-none"
        />

        <input
          type="range"
          min={0}
          max={safeDuration}
          step={0.25}
          value={clampedTime}
          onChange={(e) => {
            const next = parseFloat(e.target.value);
            displayTimeRef.current = next;
            targetTimeRef.current = next;
            onSeek(next);
          }}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
          aria-label="Seek track time"
        />
      </div>

      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-neutral-400">
        <span className="text-neutral-200">{formatTime(clampedTime)}</span>
        <span>-{formatTime(Math.max(0, safeDuration - clampedTime))}</span>
      </div>
    </div>
  );
};
