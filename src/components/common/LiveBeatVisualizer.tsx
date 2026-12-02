import React, { useEffect, useRef } from 'react';
import {
  audioEqualizerEngine,
  BeatAnalysisSnapshot,
} from '../../services/player/audioEqualizerEngine';

interface LiveBeatVisualizerProps {
  isPlaying: boolean;
  isVideoFallback?: boolean;
  bars?: number;
  variant?: 'compact' | 'bars';
  className?: string;
  onBeatFrame?: (snapshot: BeatAnalysisSnapshot) => void;
}

export const LiveBeatVisualizer: React.FC<LiveBeatVisualizerProps> = ({
  isPlaying,
  isVideoFallback = false,
  bars = 28,
  variant = 'bars',
  className = '',
  onBeatFrame,
}) => {
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const valuesRef = useRef<Float32Array>(new Float32Array(bars));
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isVideoFallbackRef = useRef<boolean>(isVideoFallback);
  const onBeatFrameRef = useRef(onBeatFrame);

  isPlayingRef.current = isPlaying;
  isVideoFallbackRef.current = isVideoFallback;
  onBeatFrameRef.current = onBeatFrame;

  if (valuesRef.current.length !== bars) {
    valuesRef.current = new Float32Array(bars);
  }

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let cancelled = false;

    const applyBars = (idleOnly = false) => {
      const vals = valuesRef.current;
      for (let i = 0; i < bars; i++) {
        const el = barRefs.current[i];
        if (!el) continue;
        const level = idleOnly ? 0.14 : Math.max(0.12, Math.min(1, vals[i] || 0));
        el.style.transform = `scaleY(${level.toFixed(3)})`;
        el.style.opacity = (0.45 + level * 0.55).toFixed(2);
      }
    };

    if (reducedMotion) {
      applyBars(!isPlaying);
      return;
    }

    const tick = () => {
      if (cancelled) return;
      const snapshot = audioEqualizerEngine.sampleSpectrum(
        valuesRef.current,
        bars,
        isPlayingRef.current,
        isVideoFallbackRef.current
      );
      applyBars(false);
      onBeatFrameRef.current?.(snapshot);

      // Keep settling gently briefly after pause until bars return to baseline, then stop rAF loop
      let anyAboveIdle = false;
      if (!isPlayingRef.current) {
        for (let i = 0; i < bars; i++) {
          if (valuesRef.current[i] > 0.02) {
            anyAboveIdle = true;
            break;
          }
        }
      }

      if (isPlayingRef.current || anyAboveIdle) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (isPlaying) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      // Smoothly settle back down to idle height cleanly
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, bars]);

  if (variant === 'compact') {
    return (
      <div
        aria-hidden="true"
        className={`flex items-end gap-[2px] ${className}`}
      >
        {Array.from({ length: bars }).map((_, idx) => (
          <span
            key={idx}
            ref={(el) => {
              barRefs.current[idx] = el;
            }}
            className={`w-[2.5px] h-full rounded-full origin-bottom ${
              idx % 3 === 2
                ? 'bg-violet-400'
                : idx % 2 === 1
                ? 'bg-sky-300'
                : 'bg-cyan-400'
            }`}
            style={{
              transform: isPlaying ? 'scaleY(0.35)' : 'scaleY(0.18)',
              willChange: 'transform, opacity',
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`w-full flex items-end justify-between gap-[3px] ${className}`}
    >
      {Array.from({ length: bars }).map((_, idx) => {
        const ratio = idx / Math.max(1, bars - 1);
        const colorClass =
          ratio < 0.28
            ? 'from-violet-500 via-fuchsia-400 to-pink-400'
            : ratio < 0.65
            ? 'from-indigo-500 via-sky-400 to-cyan-300'
            : 'from-cyan-500 via-teal-300 to-emerald-300';

        return (
          <div key={idx} className="flex-1 h-full flex items-end justify-center">
            <span
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              className={`block w-full max-w-[4px] h-full rounded-full origin-bottom bg-gradient-to-t ${colorClass}`}
              style={{
                transform: 'scaleY(0.14)',
                opacity: isPlaying ? 0.8 : 0.35,
                willChange: 'transform, opacity',
              }}
            />
          </div>
        );
      })}
    </div>
  );
};
