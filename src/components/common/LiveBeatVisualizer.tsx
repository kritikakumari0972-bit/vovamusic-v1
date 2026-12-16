import React, { useEffect, useRef } from 'react';
import {
  audioEqualizerEngine,
  BeatAnalysisSnapshot,
} from '../../services/player/audioEqualizerEngine';
import { ArtworkNeonPalette } from '../../utils/artworkPalette';

interface LiveBeatVisualizerProps {
  isPlaying: boolean;
  isVideoFallback?: boolean;
  bars?: number;
  variant?: 'compact' | 'bars';
  className?: string;
  palette?: ArtworkNeonPalette;
  onBeatFrame?: (snapshot: BeatAnalysisSnapshot) => void;
}

export const LiveBeatVisualizer: React.FC<LiveBeatVisualizerProps> = ({
  isPlaying,
  isVideoFallback = false,
  bars = 28,
  variant = 'bars',
  className = '',
  palette,
  onBeatFrame,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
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
    if (!isPlaying || isVideoFallback) return;
    const release = audioEqualizerEngine.registerVisualizerConsumer();
    audioEqualizerEngine.resumeIfNeeded();
    return release;
  }, [isPlaying, isVideoFallback]);

  useEffect(() => {
    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let rafId = 0;
    let cancelled = false;
    let prevLive: boolean | null = null;
    const isCompact = variant === 'compact';

    const applyBars = (idleOnly = false, beatPulse = 0) => {
      const vals = valuesRef.current;
      for (let i = 0; i < bars; i++) {
        const el = barRefs.current[i];
        if (!el) continue;
        let level: number;
        if (idleOnly) {
          level = isCompact ? 0.16 : 0.1;
        } else {
          const raw = vals[i] || 0;
          const boost = isCompact ? 1 + (i / Math.max(1, bars)) * 0.55 : 1;
          const kick = isCompact && i === 0 ? beatPulse * 0.25 : 0;
          level = Math.max(isCompact ? 0.16 : 0.1, Math.min(1, raw * boost + kick));
        }
        el.style.transform = `scaleY(${level.toFixed(3)})`;
        el.style.opacity = (0.38 + level * 0.62).toFixed(2);
      }
    };

    const tick = () => {
      if (cancelled || mediaQuery?.matches) return;
      const snapshot = audioEqualizerEngine.sampleSpectrum(
        valuesRef.current,
        bars,
        isPlayingRef.current && !isVideoFallbackRef.current,
        false
      );
      if (prevLive !== snapshot.hasLiveSignal) {
        prevLive = snapshot.hasLiveSignal;
        containerRef.current?.setAttribute('data-live-signal', snapshot.hasLiveSignal ? 'true' : 'false');
      }
      applyBars(!snapshot.hasLiveSignal, snapshot.beatPulse);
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

    const handleMotionChange = () => {
      if (mediaQuery?.matches) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        applyBars(!isPlayingRef.current);
      } else if (!cancelled && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (mediaQuery?.matches) {
      applyBars(!isPlaying);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    mediaQuery?.addEventListener?.('change', handleMotionChange);

    return () => {
      cancelled = true;
      mediaQuery?.removeEventListener?.('change', handleMotionChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, isVideoFallback, bars, variant]);

  if (variant === 'compact') {
    return (
      <div
        ref={containerRef}
        data-live-signal="false"
        aria-hidden="true"
        className={`flex items-end gap-[2px] ${className}`}
      >
        {Array.from({ length: bars }).map((_, idx) => {
          const fallbackClass =
            idx % 3 === 2
              ? 'bg-violet-400'
              : idx % 2 === 1
              ? 'bg-sky-300'
              : 'bg-cyan-400';
          const dynamicBg = palette
            ? idx % 3 === 2
              ? palette.tertiary
              : idx % 2 === 1
              ? palette.secondary
              : palette.primary
            : undefined;

          return (
            <span
              key={idx}
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              className={`w-[2.5px] h-full rounded-full origin-bottom ${
                dynamicBg ? '' : fallbackClass
              }`}
              style={{
                backgroundColor: dynamicBg,
                transform: isPlaying ? 'scaleY(0.35)' : 'scaleY(0.18)',
                willChange: 'transform, opacity',
                transition: 'background-color 0.4s ease',
              }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-live-signal="false"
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

        const dynamicGradient = palette
          ? ratio < 0.34
            ? `linear-gradient(to top, ${palette.primary}, ${palette.secondary})`
            : ratio < 0.68
            ? `linear-gradient(to top, ${palette.secondary}, ${palette.tertiary})`
            : `linear-gradient(to top, ${palette.tertiary}, ${palette.primary})`
          : undefined;

        return (
          <div key={idx} className="flex-1 h-full flex items-end justify-center">
            <span
              ref={(el) => {
                barRefs.current[idx] = el;
              }}
              className={`block w-full max-w-[4px] h-full rounded-full origin-bottom ${
                dynamicGradient ? '' : `bg-gradient-to-t ${colorClass}`
              }`}
              style={{
                backgroundImage: dynamicGradient,
                transform: 'scaleY(0.14)',
                opacity: isPlaying ? 0.85 : 0.35,
                willChange: 'transform, opacity',
              }}
            />
          </div>
        );
      })}
    </div>
  );
};
