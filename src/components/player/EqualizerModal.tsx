import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  SlidersHorizontal,
  RotateCcw,
  Volume2,
  AudioWaveform,
} from 'lucide-react';
import { usePlayer } from '../../services/player/playerContext';
import {
  audioEqualizerEngine,
  EQ_BANDS_META,
  EQ_PRESETS,
  EqPresetId,
} from '../../services/player/audioEqualizerEngine';

const PRESET_LIST: { id: Exclude<EqPresetId, 'custom'>; label: string }[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'hifi', label: 'Hi-Fi' },
  { id: 'bass_boost', label: 'Bass Boost' },
  { id: 'vocal', label: 'Vocal' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'late_night', label: 'Late Night' },
  { id: 'rock', label: 'Rock' },
];

const SPECTRUM_BAR_COUNT = 44;

export const EqualizerModal: React.FC = () => {
  const {
    showEqualizerModal,
    setShowEqualizerModal,
    eqEnabled,
    setEqEnabled,
    eqBands,
    eqPreset,
    setEqBandGain,
    applyEqPreset,
    resetEq,
    volumeBoost,
    setVolumeBoostLevel,
    isPlaying,
    inPlayerVideoMode,
    currentTrack,
  } = usePlayer();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const bassMeterRef = useRef<HTMLDivElement | null>(null);
  const midMeterRef = useRef<HTMLDivElement | null>(null);
  const trebleMeterRef = useRef<HTMLDivElement | null>(null);

  const spectrumValsRef = useRef<Float32Array>(new Float32Array(SPECTRUM_BAR_COUNT));
  const peakCapsRef = useRef<Float32Array>(new Float32Array(SPECTRUM_BAR_COUNT));
  const canvasNodeDragRef = useRef<number | null>(null);

  const eqBandsRef = useRef<number[]>(eqBands);
  const eqEnabledRef = useRef<boolean>(eqEnabled);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isVideoRef = useRef<boolean>(inPlayerVideoMode);

  eqBandsRef.current = eqBands;
  eqEnabledRef.current = eqEnabled;
  isPlayingRef.current = isPlaying;
  isVideoRef.current = inPlayerVideoMode;

  const [draggingBand, setDraggingBand] = useState<number | null>(null);

  useEffect(() => {
    if (!showEqualizerModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShowEqualizerModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showEqualizerModal, setShowEqualizerModal]);

  useEffect(() => {
    if (!showEqualizerModal) return;
    const canvas = canvasRef.current;
    const container = canvasBoxRef.current;
    if (!canvas || !container) return;

    const size = { width: 640, height: 184, dpr: 1 };
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(260, Math.round(rect.width));
      const height = 184;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size.width = width;
      size.height = height;
      size.dpr = dpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = 0;
    let cancelled = false;

    const draw = (ts: number) => {
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height, dpr } = size;
      const padX = 24;
      const padTop = 22;
      const padBottom = 24;
      const plotW = Math.max(100, width - padX * 2);
      const plotH = Math.max(60, height - padTop - padBottom);
      const midY = padTop + plotH / 2;

      const snapshot = reducedMotion
        ? { bass: 0, mid: 0, treble: 0, overall: 0, beatPulse: 0, hasLiveSignal: false }
        : audioEqualizerEngine.sampleSpectrum(
            spectrumValsRef.current,
            SPECTRUM_BAR_COUNT,
            isPlayingRef.current,
            isVideoRef.current
          );

      // Update live tri-band beat energy meters cleanly without React re-renders
      if (bassMeterRef.current) {
        const b = isPlayingRef.current
          ? Math.max(0.05, Math.min(1, snapshot.bass * 0.75 + snapshot.beatPulse * 0.45))
          : 0.04;
        bassMeterRef.current.style.transform = `scaleX(${b.toFixed(3)})`;
      }
      if (midMeterRef.current) {
        const m = isPlayingRef.current ? Math.max(0.05, Math.min(1, snapshot.mid * 0.95)) : 0.04;
        midMeterRef.current.style.transform = `scaleX(${m.toFixed(3)})`;
      }
      if (trebleMeterRef.current) {
        const t = isPlayingRef.current ? Math.max(0.05, Math.min(1, snapshot.treble * 0.98)) : 0.04;
        trebleMeterRef.current.style.transform = `scaleX(${t.toFixed(3)})`;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle sub-bass beat wash aligned with low frequencies when kick hits
      if (snapshot.beatPulse > 0.04 && isPlayingRef.current) {
        const kickGlow = ctx.createRadialGradient(
          padX + plotW * 0.14,
          height - padBottom,
          6,
          padX + plotW * 0.14,
          height - padBottom,
          plotW * 0.36
        );
        kickGlow.addColorStop(0, `rgba(34, 211, 238, ${(snapshot.beatPulse * 0.22).toFixed(3)})`);
        kickGlow.addColorStop(0.55, `rgba(139, 92, 246, ${(snapshot.beatPulse * 0.1).toFixed(3)})`);
        kickGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = kickGlow;
        ctx.fillRect(0, 0, width, height);
      }

      // Horizontal dB gridlines (+12, +6, 0, -6, -12)
      const dbLines = [12, 6, 0, -6, -12];
      dbLines.forEach((db) => {
        const y = midY - (db / 12) * (plotH / 2);
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(width - padX, y);
        if (db === 0) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.setLineDash([5, 4]);
        } else {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.setLineDash([]);
        }
        ctx.lineWidth = 1;
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Vertical frequency band gridlines + labels
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      EQ_BANDS_META.forEach((band, idx) => {
        const x = padX + (idx / (EQ_BANDS_META.length - 1)) * plotW;
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = 'rgba(163, 163, 163, 0.72)';
        ctx.fillText(band.shortLabel, x, height - 6);
      });

      // Live beat-synchronized spectrum bars + floating peak caps
      const gap = 3;
      const barW = Math.max(3, (plotW - gap * (SPECTRUM_BAR_COUNT - 1)) / SPECTRUM_BAR_COUNT);
      const barGrad = ctx.createLinearGradient(0, padTop + plotH, 0, padTop);
      barGrad.addColorStop(0, 'rgba(139, 92, 246, 0.25)');
      barGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.48)');
      barGrad.addColorStop(1, 'rgba(34, 211, 238, 0.85)');

      const caps = peakCapsRef.current;
      for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
        const val = reducedMotion ? 0.08 : Math.max(0.03, spectrumValsRef.current[i] || 0);
        if (val >= caps[i]) {
          caps[i] = val;
        } else {
          caps[i] = Math.max(val, caps[i] - dt * 0.45);
        }

        const x = padX + i * (barW + gap);
        const h = Math.max(3, val * (plotH - 4));
        const y = padTop + plotH - h;

        ctx.fillStyle = barGrad;
        ctx.globalAlpha = i < 12 ? 0.56 + snapshot.beatPulse * 0.34 : 0.48;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 2);
        ctx.fill();

        // Crisp peak hold dot
        if (isPlayingRef.current && caps[i] > 0.08) {
          const capY = padTop + plotH - caps[i] * (plotH - 4) - 2;
          ctx.globalAlpha = 0.78;
          ctx.fillStyle = i < 12 ? '#22d3ee' : '#c084fc';
          ctx.fillRect(x, capY, barW, 2);
        }
      }
      ctx.globalAlpha = 1;

      // EQ Frequency Response Spline Curve
      const bands = eqBandsRef.current;
      const enabled = eqEnabledRef.current;
      const pts = bands.map((gainDb, idx) => {
        const x = padX + (idx / (bands.length - 1)) * plotW;
        const effectiveDb = enabled ? gainDb : 0;
        const y = midY - (effectiveDb / 12) * (plotH / 2);
        return { x, y };
      });

      const traceCurve = () => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const cx = (p0.x + p1.x) / 2;
          ctx.bezierCurveTo(cx, p0.y, cx, p1.y, p1.x, p1.y);
        }
      };

      // Tinted fill between curve and 0 dB centerline
      traceCurve();
      ctx.lineTo(pts[pts.length - 1].x, midY);
      ctx.lineTo(pts[0].x, midY);
      ctx.closePath();
      ctx.fillStyle = enabled ? 'rgba(34, 211, 238, 0.14)' : 'rgba(255, 255, 255, 0.04)';
      ctx.fill();

      // Primary glowing spline stroke
      const strokeGrad = ctx.createLinearGradient(padX, 0, width - padX, 0);
      strokeGrad.addColorStop(0, enabled ? '#c084fc' : '#737373');
      strokeGrad.addColorStop(0.5, enabled ? '#38bdf8' : '#737373');
      strokeGrad.addColorStop(1, enabled ? '#22d3ee' : '#737373');

      traceCurve();
      ctx.strokeStyle = strokeGrad;
      ctx.lineWidth = 2.75;
      ctx.stroke();

      // Interactive control handles on the curve
      pts.forEach((pt, idx) => {
        const isActiveNode = canvasNodeDragRef.current === idx || draggingBand === idx;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isActiveNode ? 7.5 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isActiveNode
          ? 'rgba(34, 211, 238, 0.35)'
          : 'rgba(255, 255, 255, 0.12)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isActiveNode ? 5 : 4, 0, Math.PI * 2);
        ctx.fillStyle = enabled ? '#ffffff' : '#9ca3af';
        ctx.fill();
        ctx.strokeStyle = enabled ? '#22d3ee' : '#525252';
        ctx.lineWidth = 1.75;
        ctx.stroke();
      });

      ctx.restore();
    };

    const tick = (ts: number) => {
      if (cancelled) return;
      draw(ts);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [showEqualizerModal, draggingBand]);

  if (!showEqualizerModal) return null;

  const updateBandFromPointer = (
    bandIndex: number,
    clientY: number,
    trackEl: HTMLDivElement
  ) => {
    const rect = trackEl.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const rawDb = ratio * 24 - 12;
    const snapped = Math.round(rawDb * 2) / 2;
    setEqBandGain(bandIndex, snapped);
  };

  const updateCanvasNodeFromPointer = (clientX: number, clientY: number, canvasEl: HTMLCanvasElement) => {
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padX = 24;
    const padTop = 22;
    const padBottom = 24;
    const plotW = Math.max(100, rect.width - padX * 2);
    const plotH = Math.max(60, rect.height - padTop - padBottom);

    let targetBand = canvasNodeDragRef.current;
    if (targetBand === null) {
      const relX = Math.max(0, Math.min(plotW, clientX - rect.left - padX));
      targetBand = Math.round((relX / plotW) * (EQ_BANDS_META.length - 1));
      canvasNodeDragRef.current = targetBand;
      setDraggingBand(targetBand);
    }

    const relY = Math.max(0, Math.min(plotH, clientY - rect.top - padTop));
    const ratio = 1 - relY / plotH;
    const snapped = Math.round((ratio * 24 - 12) * 2) / 2;
    setEqBandGain(targetBand, snapped);
  };

  const presetDescription =
    eqPreset === 'custom'
      ? 'Custom contour'
      : EQ_PRESETS[eqPreset].description;

  const preampDb = (20 * Math.log10(Math.max(1, volumeBoost))).toFixed(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 sm:p-5 select-none"
      onClick={() => setShowEqualizerModal(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Audio Equalizer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] shadow-2xl p-5 sm:p-6 space-y-5"
      >
        {/* Top Console Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-white/8">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Equalizer
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                {eqEnabled ? presetDescription : 'Bypassed'}
                <span aria-hidden="true"> · </span>
                <span>{currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : 'No track active'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={eqEnabled}
              aria-label={eqEnabled ? 'Disable Equalizer' : 'Enable Equalizer'}
              onClick={() => setEqEnabled(!eqEnabled)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer min-h-[40px] ${
                eqEnabled
                  ? 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/40'
                  : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
              }`}
            >
              <span
                className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                  eqEnabled ? 'bg-cyan-400' : 'bg-neutral-600'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full bg-white transition-transform ${
                    eqEnabled ? 'translate-x-3' : 'translate-x-0'
                  }`}
                />
              </span>
              <span>{eqEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={resetEq}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer min-h-[40px]"
              title="Reset all bands to 0 dB"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Flat</span>
            </button>

            <button
              type="button"
              onClick={() => setShowEqualizerModal(false)}
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] text-neutral-400 hover:text-white transition cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Close Equalizer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preset Segmented Strip */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_LIST.map((preset) => {
              const active = eqPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (!eqEnabled) setEqEnabled(true);
                    applyEqPreset(preset.id);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap min-h-[36px] border ${
                    active
                      ? 'bg-gradient-to-r from-cyan-500 to-violet-500 text-white border-transparent shadow-md'
                      : 'bg-white/[0.04] hover:bg-white/[0.09] text-neutral-300 hover:text-white border-white/10'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {eqPreset === 'custom' && (
            <span className="text-[11px] font-mono text-cyan-300 px-1">
              Custom Curve
            </span>
          )}
        </div>

        {/* Interactive Real-Time Beat Spectrum & Spline Curve Display */}
        <div
          ref={canvasBoxRef}
          className="nm-keep-dark relative rounded-2xl bg-[#05070f] border border-white/10 overflow-hidden"
        >
          <div className="px-4 pt-2.5 flex items-center justify-between text-[11px] text-neutral-400">
            <div className="flex items-center gap-1.5">
              <AudioWaveform className="w-3.5 h-3.5 text-cyan-300" />
              <span className="font-medium text-neutral-300">
                Real-Time Beat Spectrum
              </span>
              <span className="hidden sm:inline text-neutral-500">
                {eqEnabled && (eqPreset !== 'flat' || volumeBoost > 1.01)
                  ? '· Clarity & Limiter Active'
                  : '· Pure Direct Audio'}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[10px] font-mono tabular-nums text-neutral-400">
              <div className="flex items-center gap-1">
                <span>Bass</span>
                <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    ref={bassMeterRef}
                    className="w-full h-full origin-left rounded-full bg-cyan-400"
                    style={{ transform: 'scaleX(0.05)', willChange: 'transform' }}
                  />
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-1">
                <span>Mid</span>
                <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    ref={midMeterRef}
                    className="w-full h-full origin-left rounded-full bg-sky-400"
                    style={{ transform: 'scaleX(0.05)', willChange: 'transform' }}
                  />
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-1">
                <span>Air</span>
                <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    ref={trebleMeterRef}
                    className="w-full h-full origin-left rounded-full bg-violet-400"
                    style={{ transform: 'scaleX(0.05)', willChange: 'transform' }}
                  />
                </div>
              </div>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              canvasNodeDragRef.current = null;
              updateCanvasNodeFromPointer(e.clientX, e.clientY, e.currentTarget);
            }}
            onPointerMove={(e) => {
              if (canvasNodeDragRef.current === null) return;
              updateCanvasNodeFromPointer(e.clientX, e.clientY, e.currentTarget);
            }}
            onPointerUp={() => {
              canvasNodeDragRef.current = null;
              setDraggingBand(null);
            }}
            onPointerCancel={() => {
              canvasNodeDragRef.current = null;
              setDraggingBand(null);
            }}
            className="w-full h-[184px] block cursor-crosshair touch-none"
            aria-label="Interactive live beat spectrum and equalizer response curve"
          />
        </div>

        {/* 8-Channel Precision Faders */}
        <div
          className={`rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-3.5 sm:p-5 transition-opacity ${
            eqEnabled ? 'opacity-100' : 'opacity-50'
          }`}
        >
          <div className="grid grid-cols-8 gap-1.5 sm:gap-3 items-stretch">
            {EQ_BANDS_META.map((band) => {
              const gainDb = eqBands[band.index] ?? 0;
              const pctFromBottom = ((gainDb + 12) / 24) * 100;
              const isBoost = gainDb > 0;
              const isCut = gainDb < 0;
              const isDragging = draggingBand === band.index;

              return (
                <div
                  key={band.freq}
                  className="flex flex-col items-center gap-2 py-2 rounded-xl bg-white/[0.02] border border-white/[0.05]"
                >
                  {/* dB Value */}
                  <span
                    className={`text-[10px] sm:text-[11px] font-mono tabular-nums font-bold ${
                      isBoost
                        ? 'text-cyan-300'
                        : isCut
                        ? 'text-violet-300'
                        : 'text-neutral-400'
                    }`}
                  >
                    {gainDb > 0 ? `+${gainDb.toFixed(1)}` : gainDb.toFixed(1)}
                  </span>

                  {/* Fader Slot & Scale Ticks */}
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={`${band.label} ${band.role} equalizer band`}
                    aria-valuemin={-12}
                    aria-valuemax={12}
                    aria-valuenow={gainDb}
                    aria-valuetext={`${gainDb > 0 ? '+' : ''}${gainDb} decibels`}
                    onDoubleClick={() => setEqBandGain(band.index, 0)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        setEqBandGain(band.index, gainDb + 0.5);
                      } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                        e.preventDefault();
                        setEqBandGain(band.index, gainDb - 0.5);
                      } else if (e.key === '0' || e.key === 'Home') {
                        e.preventDefault();
                        setEqBandGain(band.index, 0);
                      }
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingBand(band.index);
                      updateBandFromPointer(band.index, e.clientY, e.currentTarget);
                    }}
                    onPointerMove={(e) => {
                      if (draggingBand !== band.index) return;
                      updateBandFromPointer(band.index, e.clientY, e.currentTarget);
                    }}
                    onPointerUp={() => setDraggingBand(null)}
                    onPointerCancel={() => setDraggingBand(null)}
                    className="relative w-full h-36 sm:h-40 flex items-center justify-center cursor-ns-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 rounded-lg"
                    title={`${band.label} (${band.role}) · Double-click to reset`}
                  >
                    {/* Subtle Flanking Tick Marks */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-2 left-1/2 -translate-x-1/2 w-6 flex flex-col justify-between opacity-30"
                    >
                      <span className="block w-full h-px bg-white/40" />
                      <span className="block w-3/4 mx-auto h-px bg-white/25" />
                      <span className="block w-full h-px bg-cyan-300/70" />
                      <span className="block w-3/4 mx-auto h-px bg-white/25" />
                      <span className="block w-full h-px bg-white/40" />
                    </div>

                    {/* Recessed Track */}
                    <div className="relative w-1.5 h-full rounded-full bg-black/40 border border-[var(--nm-border)] overflow-hidden">
                      {gainDb !== 0 && (
                        <div
                          className={`absolute inset-x-0 rounded-full ${
                            isBoost
                              ? 'bg-gradient-to-t from-sky-400 to-cyan-300'
                              : 'bg-gradient-to-b from-violet-400 to-fuchsia-500'
                          }`}
                          style={
                            isBoost
                              ? {
                                  bottom: '50%',
                                  height: `${(gainDb / 12) * 50}%`,
                                }
                              : {
                                  top: '50%',
                                  height: `${(Math.abs(gainDb) / 12) * 50}%`,
                                }
                          }
                        />
                      )}
                    </div>

                    {/* Hardware-Style Console Fader Cap */}
                    <div
                      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-7 sm:w-8 h-4 rounded-md bg-gradient-to-b from-neutral-100 to-neutral-300 border shadow-md flex items-center justify-center transition-transform ${
                        isDragging
                          ? 'scale-110 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.65)]'
                          : 'border-white/70'
                      }`}
                      style={{ bottom: `${pctFromBottom}%` }}
                    >
                      <span
                        className={`w-4 h-[2px] rounded-full ${
                          isBoost
                            ? 'bg-cyan-600'
                            : isCut
                            ? 'bg-violet-600'
                            : 'bg-neutral-500'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Frequency & Role */}
                  <div className="text-center leading-tight px-0.5">
                    <div className="text-[11px] font-bold font-mono tabular-nums text-white">
                      {band.shortLabel}
                    </div>
                    <div className="text-[9px] text-neutral-500 hidden sm:block truncate max-w-[54px]">
                      {band.role}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Output Preamp & Limiter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-white/[0.03] border border-white/8 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <Volume2 className="w-4 h-4 text-cyan-300 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-white">Output Boost &amp; True-Peak Limiter</div>
              <div className="text-[11px] text-neutral-400">
                Smooth dynamic headroom prevents harsh distortion while maximizing clarity
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative w-36 h-6 flex items-center cursor-pointer">
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-violet-400 rounded-full"
                  style={{ width: `${((volumeBoost - 1) / 0.5) * 100}%` }}
                />
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow border border-cyan-200"
                style={{ left: `${((volumeBoost - 1) / 0.5) * 100}%` }}
              />
              <input
                type="range"
                min={1}
                max={1.5}
                step={0.05}
                value={volumeBoost}
                onChange={(e) => setVolumeBoostLevel(parseFloat(e.target.value))}
                aria-label="Preamp Boost"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
            </div>

            <span className="text-xs font-mono tabular-nums text-cyan-300 font-semibold w-16 text-right">
              +{preampDb} dB
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
