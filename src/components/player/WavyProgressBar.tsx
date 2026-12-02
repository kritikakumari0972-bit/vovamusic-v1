import React, { useEffect, useRef, useState } from 'react';

interface WavyProgressBarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackSpeed?: number;
  onSeek: (time: number) => void;
  formatTime: (seconds: number) => string;
}

const WAVE_FREQ = 0.082; // ~76px wavelength for gentle curves
const WAVE_SPEED = 1.6;  // Slow, calm, butter-smooth drift speed (rad/sec)
const MAX_AMP = 5.0;     // Peak vertical wave displacement in px

export const WavyProgressBar: React.FC<WavyProgressBarProps> = ({
  currentTime,
  duration,
  isPlaying,
  playbackSpeed = 1,
  onSeek,
  formatTime,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);

  // Refs synced synchronously so the canvas draw loop runs at native 60/120fps without React re-renders
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  const durationRef = useRef<number>(Math.max(1, duration));
  const targetTimeRef = useRef<number>(currentTime);
  const displayTimeRef = useRef<number>(currentTime);
  const hoverPercentRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 560,
    height: 32,
    dpr: 1,
  });
  const animStateRef = useRef<{ phase: number; amp: number }>({
    phase: 0,
    amp: isPlaying ? MAX_AMP : 0,
  });

  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed;
  durationRef.current = Math.max(1, duration);

  // Snap or smoothly re-target when external currentTime jumps (seek, track change, or audio tick)
  useEffect(() => {
    const prev = targetTimeRef.current;
    targetTimeRef.current = currentTime;
    if (Math.abs(currentTime - displayTimeRef.current) > 1.25 || Math.abs(currentTime - prev) > 1.5) {
      displayTimeRef.current = currentTime;
    }
  }, [currentTime]);

  useEffect(() => {
    hoverPercentRef.current = hoverTime !== null ? hoverPercent : null;
  }, [hoverTime, hoverPercent]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const updateCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(120, Math.round(rect.width));
      const height = 32;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { width, height, dpr };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    updateCanvasSize();
    const resizeObserver = new ResizeObserver(updateCanvasSize);
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTs = 0;

    const drawFrame = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height, dpr } = sizeRef.current;
      const midY = height / 2;
      const { phase, amp } = animStateRef.current;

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

      // 1. Unplayed wave track
      if (playheadX < width) {
        traceWaveSegment(playheadX, width);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // 2. Hover preview segment ahead of playhead
      if (hoverX !== null && hoverX > playheadX) {
        traceWaveSegment(playheadX, hoverX);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // 3. Played wave track (cyan -> sky -> violet gradient + subtle glow)
      if (playheadX > 0.5) {
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, '#22d3ee');
        grad.addColorStop(0.55, '#38bdf8');
        grad.addColorStop(1, '#a855f7');

        traceWaveSegment(0, playheadX);
        ctx.globalAlpha = 0.24;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6.5;
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3.25;
        ctx.stroke();
      }

      // 4. Playhead thumb riding smoothly directly on the wave line
      const thumbX = Math.min(width - 4, Math.max(4, playheadX));
      const thumbY =
        amp < 0.06 ? midY : midY + Math.sin(thumbX * WAVE_FREQ - phase) * amp;

      ctx.beginPath();
      ctx.arc(thumbX, thumbY, hoverPct !== null || isDraggingRef.current ? 7.5 : 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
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

      // Advance wave smoothly when playing; settle gently to flat line when paused
      const targetAmp = reducedMotion ? 0 : playing ? MAX_AMP : 0;
      state.amp += (targetAmp - state.amp) * Math.min(1, dt * 6.5);
      if (playing || state.amp > 0.06) {
        state.phase = (state.phase + dt * WAVE_SPEED) % (Math.PI * 200);
      }

      // Butter-smooth continuous time progression between 250ms HTMLAudio ticks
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

      drawFrame();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      resizeObserver.disconnect();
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
