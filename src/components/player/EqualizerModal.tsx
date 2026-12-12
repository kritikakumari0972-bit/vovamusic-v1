import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  SlidersHorizontal,
  RotateCcw,
  Volume2,
  AudioWaveform,
  AlertTriangle,
  Headphones,
  Save,
  Trash2,
  Cpu,
  Check,
} from 'lucide-react';
import { usePlayer } from '../../services/player/playerContext';
import {
  audioEqualizerEngine,
  getEqBandsMetaForCount,
  EQ_PRESETS,
  EqPresetId,
  EqBandCount,
  DEVICE_AUDIO_PROFILES,
  DeviceAudioProfileId,
  AudioOutputDiagnostics,
} from '../../services/player/audioEqualizerEngine';
import { detectBrowserAudioCompatibility } from '../../services/audio/audioFormatInspector';

const PRESET_LIST: { id: Exclude<EqPresetId, 'custom'>; label: string }[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'hifi', label: 'Hi-Fi' },
  { id: 'bass_boost', label: 'Bass Boost' },
  { id: 'treble_boost', label: 'Treble Boost' },
  { id: 'vocal', label: 'Vocal' },
  { id: 'classical', label: 'Classical' },
  { id: 'rock', label: 'Rock' },
  { id: 'pop', label: 'Pop' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'late_night', label: 'Late Night' },
];

const SPECTRUM_BAR_COUNT = 44;

export const EqualizerModal: React.FC = () => {
  const {
    showEqualizerModal,
    setShowEqualizerModal,
    eqEnabled,
    setEqEnabled,
    eqBandCount,
    setEqBandCount,
    eqBands,
    eqPreset,
    setEqBandGain,
    eqBassBoostDb,
    setEqBassBoostDb,
    eqTrebleBoostDb,
    setEqTrebleBoostDb,
    eqBalance,
    setEqBalance,
    eqMonoMode,
    setEqMonoMode,
    eqNormalization,
    setEqNormalization,
    eqReplayGainDb,
    setEqReplayGainDb,
    eqVirtualSurround,
    setEqVirtualSurround,
    eqDeviceProfile,
    setEqDeviceProfile,
    eqCustomProfiles,
    saveEqCustomProfile,
    loadEqCustomProfile,
    deleteEqCustomProfile,
    getAudioOutputDiagnostics,
    applyEqPreset,
    resetEq,
    volumeBoost,
    setVolumeBoostLevel,
    isPlaying,
    inPlayerVideoMode,
    currentTrack,
  } = usePlayer();

  const bandsMeta = getEqBandsMetaForCount(eqBandCount);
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
  const eqBandCountRef = useRef<EqBandCount>(eqBandCount);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isVideoRef = useRef<boolean>(inPlayerVideoMode);

  eqBandsRef.current = eqBands;
  eqEnabledRef.current = eqEnabled;
  eqBandCountRef.current = eqBandCount;
  isPlayingRef.current = isPlaying;
  isVideoRef.current = inPlayerVideoMode;

  const [draggingBand, setDraggingBand] = useState<number | null>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<AudioOutputDiagnostics | null>(null);
  const [codecMatrix] = useState(() => detectBrowserAudioCompatibility());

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
    setDiagnostics(getAudioOutputDiagnostics());
    const id = window.setInterval(() => {
      setDiagnostics(getAudioOutputDiagnostics());
    }, 650);
    return () => window.clearInterval(id);
  }, [showEqualizerModal, getAudioOutputDiagnostics]);

  useEffect(() => {
    if (!showEqualizerModal) return;
    const canvas = canvasRef.current;
    const container = canvasBoxRef.current;
    if (!canvas || !container) return;

    const size = { width: 640, height: 176, dpr: 1 };
    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(260, Math.round(rect.width));
      const height = 176;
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

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = Boolean(motionQuery?.matches);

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
      const padTop = 20;
      const padBottom = 24;
      const plotW = Math.max(100, width - padX * 2);
      const plotH = Math.max(60, height - padTop - padBottom);
      const midY = padTop + plotH / 2;

      const snapshot = reducedMotion
        ? { bass: 0, mid: 0, treble: 0, overall: 0, beatPulse: 0, hasLiveSignal: false }
        : audioEqualizerEngine.sampleSpectrum(
            spectrumValsRef.current,
            SPECTRUM_BAR_COUNT,
            isPlayingRef.current && !isVideoRef.current,
            false
          );

      if (bassMeterRef.current) {
        const b = snapshot.hasLiveSignal
          ? Math.max(0.05, Math.min(1, snapshot.bass * 0.75 + snapshot.beatPulse * 0.45))
          : 0.04;
        bassMeterRef.current.style.transform = `scaleX(${b.toFixed(3)})`;
      }
      if (midMeterRef.current) {
        const m = snapshot.hasLiveSignal ? Math.max(0.05, Math.min(1, snapshot.mid * 0.95)) : 0.04;
        midMeterRef.current.style.transform = `scaleX(${m.toFixed(3)})`;
      }
      if (trebleMeterRef.current) {
        const t = snapshot.hasLiveSignal ? Math.max(0.05, Math.min(1, snapshot.treble * 0.98)) : 0.04;
        trebleMeterRef.current.style.transform = `scaleX(${t.toFixed(3)})`;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (snapshot.hasLiveSignal && snapshot.beatPulse > 0.04) {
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

      const activeMeta = getEqBandsMetaForCount(eqBandCountRef.current);
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      activeMeta.forEach((band, idx) => {
        const x = padX + (idx / Math.max(1, activeMeta.length - 1)) * plotW;
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = 'rgba(163, 163, 163, 0.72)';
        ctx.fillText(band.shortLabel, x, height - 6);
      });

      const gap = 3;
      const barW = Math.max(3, (plotW - gap * (SPECTRUM_BAR_COUNT - 1)) / SPECTRUM_BAR_COUNT);
      const barGrad = ctx.createLinearGradient(0, padTop + plotH, 0, padTop);
      barGrad.addColorStop(0, 'rgba(139, 92, 246, 0.25)');
      barGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.48)');
      barGrad.addColorStop(1, 'rgba(34, 211, 238, 0.85)');

      const caps = peakCapsRef.current;
      for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
        const val = !snapshot.hasLiveSignal || reducedMotion
          ? 0.03
          : Math.max(0.03, spectrumValsRef.current[i] || 0);
        if (val >= caps[i]) caps[i] = val;
        else caps[i] = Math.max(val, caps[i] - dt * 0.45);

        const x = padX + i * (barW + gap);
        const h = Math.max(3, val * (plotH - 4));
        const y = padTop + plotH - h;

        ctx.fillStyle = barGrad;
        ctx.globalAlpha = snapshot.hasLiveSignal ? (i < 12 ? 0.56 + snapshot.beatPulse * 0.34 : 0.48) : 0.2;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 2);
        ctx.fill();

        if (snapshot.hasLiveSignal && caps[i] > 0.08) {
          const capY = padTop + plotH - caps[i] * (plotH - 4) - 2;
          ctx.globalAlpha = 0.78;
          ctx.fillStyle = i < 12 ? '#22d3ee' : '#c084fc';
          ctx.fillRect(x, capY, barW, 2);
        }
      }
      ctx.globalAlpha = 1;

      const bands = eqBandsRef.current;
      const enabled = eqEnabledRef.current;
      const pts = bands.map((gainDb, idx) => {
        const x = padX + (idx / Math.max(1, bands.length - 1)) * plotW;
        const effectiveDb = enabled ? gainDb : 0;
        const y = midY - (effectiveDb / 12) * (plotH / 2);
        return { x, y };
      });

      if (pts.length >= 2) {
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

        traceCurve();
        ctx.lineTo(pts[pts.length - 1].x, midY);
        ctx.lineTo(pts[0].x, midY);
        ctx.closePath();
        ctx.fillStyle = enabled ? 'rgba(34, 211, 238, 0.14)' : 'rgba(255, 255, 255, 0.04)';
        ctx.fill();

        const strokeGrad = ctx.createLinearGradient(padX, 0, width - padX, 0);
        strokeGrad.addColorStop(0, enabled ? '#c084fc' : '#737373');
        strokeGrad.addColorStop(0.5, enabled ? '#38bdf8' : '#737373');
        strokeGrad.addColorStop(1, enabled ? '#22d3ee' : '#737373');

        traceCurve();
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 2.75;
        ctx.stroke();

        pts.forEach((pt, idx) => {
          const isActiveNode = canvasNodeDragRef.current === idx || draggingBand === idx;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isActiveNode ? 7.5 : 5, 0, Math.PI * 2);
          ctx.fillStyle = isActiveNode ? 'rgba(34, 211, 238, 0.35)' : 'rgba(255, 255, 255, 0.12)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isActiveNode ? 5 : 4, 0, Math.PI * 2);
          ctx.fillStyle = enabled ? '#ffffff' : '#9ca3af';
          ctx.fill();
          ctx.strokeStyle = enabled ? '#22d3ee' : '#525252';
          ctx.lineWidth = 1.75;
          ctx.stroke();
        });
      }

      ctx.restore();
    };

    const tick = (ts: number) => {
      if (cancelled) return;
      draw(ts);
      if (!reducedMotion && isPlayingRef.current && !isVideoRef.current) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (!cancelled) {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(tick);
      }
    };
    motionQuery?.addEventListener?.('change', handleMotionChange);

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      ro.disconnect();
      motionQuery?.removeEventListener?.('change', handleMotionChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [showEqualizerModal, draggingBand, isPlaying, eqBands, eqEnabled]);

  if (!showEqualizerModal) return null;

  const updateBandFromPointer = (bandIndex: number, clientY: number, trackEl: HTMLDivElement) => {
    const rect = trackEl.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const snapped = Math.round((ratio * 24 - 12) * 2) / 2;
    setEqBandGain(bandIndex, snapped);
  };

  const updateCanvasNodeFromPointer = (clientX: number, clientY: number, canvasEl: HTMLCanvasElement) => {
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padX = 24;
    const padTop = 20;
    const padBottom = 24;
    const plotW = Math.max(100, rect.width - padX * 2);
    const plotH = Math.max(60, rect.height - padTop - padBottom);

    let targetBand = canvasNodeDragRef.current;
    if (targetBand === null) {
      const relX = Math.max(0, Math.min(plotW, clientX - rect.left - padX));
      targetBand = Math.round((relX / plotW) * (bandsMeta.length - 1));
      canvasNodeDragRef.current = targetBand;
      setDraggingBand(targetBand);
    }

    const relY = Math.max(0, Math.min(plotH, clientY - rect.top - padTop));
    const ratio = 1 - relY / plotH;
    const snapped = Math.round((ratio * 24 - 12) * 2) / 2;
    setEqBandGain(targetBand, snapped);
  };

  const presetDescription =
    eqPreset === 'custom' ? 'Custom contour' : EQ_PRESETS[eqPreset].description;
  const preampDb = (20 * Math.log10(Math.max(1, volumeBoost))).toFixed(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 sm:p-5 select-none"
      onClick={() => setShowEqualizerModal(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Audio Equalizer and Enhancement Console"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] shadow-2xl p-5 sm:p-6 space-y-5"
      >
        {/* Top Console Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                  NovaMusic Audio Engine
                </h2>
                {diagnostics?.clippingDetected && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-300">
                    <AlertTriangle className="w-3 h-3" />
                    Clipping
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400 truncate">
                {eqEnabled ? `${eqBandCount}-Band · ${presetDescription}` : 'Bypassed'}
                {currentTrack ? ` · ${currentTrack.title}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* 5 / 8 / 10 Band Mode Selector */}
            <div className="flex items-center p-0.5 rounded-xl bg-white/5 border border-white/10">
              {([5, 8, 10] as EqBandCount[]).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setEqBandCount(cnt)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    eqBandCount === cnt
                      ? 'bg-cyan-400 text-black'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  {cnt}B
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowDiagnostics((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer min-h-[38px] ${
                showDiagnostics
                  ? 'bg-violet-500/20 text-violet-200 border-violet-400/40'
                  : 'bg-white/[0.04] hover:bg-white/[0.09] text-neutral-300 border-white/10'
              }`}
              title="Audio Output Information & Codec Matrix"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Output Info</span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={eqEnabled}
              aria-label={eqEnabled ? 'Disable Equalizer' : 'Enable Equalizer'}
              onClick={() => setEqEnabled(!eqEnabled)}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer min-h-[38px] ${
                eqEnabled
                  ? 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/40'
                  : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
              }`}
            >
              <span>{eqEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={resetEq}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] border border-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer min-h-[38px]"
              title="Reset all bands and enhancements"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => setShowEqualizerModal(false)}
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.10] text-neutral-400 hover:text-white transition cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
              aria-label="Close Equalizer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Output Information & Format Compatibility Matrix */}
        {showDiagnostics && diagnostics && (
          <div className="rounded-2xl bg-[#070914] border border-violet-400/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-violet-200 flex items-center gap-1.5">
                <Cpu className="w-4 h-4" />
                Live WebAudio Output Diagnostics
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Peak: {diagnostics.peakDbfs > -90 ? `${diagnostics.peakDbfs} dBFS` : 'Silent'} · Clips: {diagnostics.clippingCount}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl bg-white/[0.03] p-2.5 border border-white/10">
                <div className="text-[10px] text-slate-400">Sample Rate</div>
                <div className="font-mono font-bold text-white">{diagnostics.sampleRateHz} Hz</div>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-2.5 border border-white/10">
                <div className="text-[10px] text-slate-400">Pipeline Latency</div>
                <div className="font-mono font-bold text-white">{diagnostics.baseLatencyMs} ms</div>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-2.5 border border-white/10">
                <div className="text-[10px] text-slate-400">Output Mode</div>
                <div className="font-semibold text-cyan-300 capitalize">
                  {diagnostics.channelMode}{diagnostics.virtualSurround ? ' + Surround' : ''}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-2.5 border border-white/10">
                <div className="text-[10px] text-slate-400">Live FFT Signal</div>
                <div className={`font-semibold ${diagnostics.hasLiveSignal ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {diagnostics.hasLiveSignal ? 'Active Signal' : 'Idle / Bypass'}
                </div>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Browser Container / Codec Compatibility
              </div>
              <div className="flex flex-wrap gap-1.5">
                {codecMatrix.map((c) => (
                  <span
                    key={c.format}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                      c.browserSupport !== 'unsupported'
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-400/25'
                        : 'bg-white/[0.03] text-slate-500 border-white/10'
                    }`}
                    title={c.mimeTypes.join(', ')}
                  >
                    {c.format.toUpperCase()}: {c.browserSupport === 'unsupported' ? 'No' : c.browserSupport}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* All 12 Built-In Presets */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold uppercase tracking-wider">Equalizer Presets (12)</span>
            {eqPreset === 'custom' && <span className="font-mono text-cyan-300">Custom Curve</span>}
          </div>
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap border ${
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
        </div>

        {/* Interactive Real-Time Beat Spectrum & Spline Curve Display */}
        <div
          ref={canvasBoxRef}
          className="nm-keep-dark relative rounded-2xl bg-[#05070f] border border-white/10 overflow-hidden"
        >
          <div className="px-4 pt-2.5 flex items-center justify-between text-[11px] text-neutral-400">
            <div className="flex items-center gap-1.5">
              <AudioWaveform className="w-3.5 h-3.5 text-cyan-300" />
              <span className="font-medium text-neutral-300">Real-Time Spectrum</span>
            </div>

            <div className="flex items-center gap-3 text-[10px] font-mono tabular-nums text-neutral-400">
              <div className="flex items-center gap-1">
                <span>Bass</span>
                <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div ref={bassMeterRef} className="w-full h-full origin-left rounded-full bg-cyan-400" style={{ transform: 'scaleX(0.05)' }} />
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-1">
                <span>Mid</span>
                <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div ref={midMeterRef} className="w-full h-full origin-left rounded-full bg-sky-400" style={{ transform: 'scaleX(0.05)' }} />
                </div>
              </div>
              <div className="hidden sm:flex items-center gap-1">
                <span>Air</span>
                <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div ref={trebleMeterRef} className="w-full h-full origin-left rounded-full bg-violet-400" style={{ transform: 'scaleX(0.05)' }} />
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
            className="w-full h-[176px] block cursor-crosshair touch-none"
            aria-label="Interactive live beat spectrum and equalizer response curve"
          />
        </div>

        {/* 5 / 8 / 10-Channel Precision Faders */}
        <div
          className={`rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-3.5 sm:p-4 transition-opacity ${
            eqEnabled ? 'opacity-100' : 'opacity-50'
          }`}
        >
          <div
            className={`grid gap-1.5 sm:gap-2.5 items-stretch ${
              eqBandCount === 5
                ? 'grid-cols-5'
                : eqBandCount === 10
                ? 'grid-cols-5 sm:grid-cols-10'
                : 'grid-cols-4 sm:grid-cols-8'
            }`}
          >
            {bandsMeta.map((band) => {
              const gainDb = eqBands[band.index] ?? 0;
              const pctFromBottom = ((gainDb + 12) / 24) * 100;
              const isBoost = gainDb > 0;
              const isCut = gainDb < 0;
              const isDragging = draggingBand === band.index;

              return (
                <div
                  key={`${eqBandCount}-${band.freq}`}
                  className="flex flex-col items-center gap-2 py-2 rounded-xl bg-white/[0.02] border border-white/[0.05]"
                >
                  <span
                    className={`text-[10px] font-mono tabular-nums font-bold ${
                      isBoost ? 'text-cyan-300' : isCut ? 'text-violet-300' : 'text-neutral-400'
                    }`}
                  >
                    {gainDb > 0 ? `+${gainDb.toFixed(1)}` : gainDb.toFixed(1)}
                  </span>

                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={`${band.label} equalizer band`}
                    aria-valuemin={-12}
                    aria-valuemax={12}
                    aria-valuenow={gainDb}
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
                    className="relative w-full h-32 sm:h-36 flex items-center justify-center cursor-ns-resize touch-none rounded-lg"
                    title={`${band.label} (${band.role}) · Double-click to reset`}
                  >
                    <div className="relative w-1.5 h-full rounded-full bg-black/40 border border-[var(--nm-border)] overflow-hidden">
                      {gainDb !== 0 && (
                        <div
                          className={`absolute inset-x-0 rounded-full ${
                            isBoost ? 'bg-gradient-to-t from-sky-400 to-cyan-300' : 'bg-gradient-to-b from-violet-400 to-fuchsia-500'
                          }`}
                          style={
                            isBoost
                              ? { bottom: '50%', height: `${(gainDb / 12) * 50}%` }
                              : { top: '50%', height: `${(Math.abs(gainDb) / 12) * 50}%` }
                          }
                        />
                      )}
                    </div>
                    <div
                      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-6 sm:w-7 h-3.5 rounded-md bg-gradient-to-b from-neutral-100 to-neutral-300 border shadow-md flex items-center justify-center ${
                        isDragging ? 'scale-110 border-cyan-400' : 'border-white/70'
                      }`}
                      style={{ bottom: `${pctFromBottom}%` }}
                    >
                      <span className="w-3.5 h-[2px] rounded-full bg-neutral-600" />
                    </div>
                  </div>

                  <div className="text-center leading-tight px-0.5">
                    <div className="text-[10px] font-bold font-mono tabular-nums text-white">{band.shortLabel}</div>
                    <div className="text-[9px] text-neutral-500 hidden sm:block truncate max-w-[54px]">{band.role}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* DSP Enhancement Rack: Bass/Treble Shelves, L/R Balance, ReplayGain, Mono, Normalization, Surround, Device Profiles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Tone &amp; Spatial Shaping
            </h3>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Bass Shelf (95Hz)</span>
                <span className="font-mono text-cyan-300">{eqBassBoostDb > 0 ? `+${eqBassBoostDb}` : eqBassBoostDb} dB</span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={eqBassBoostDb}
                onChange={(e) => setEqBassBoostDb(parseFloat(e.target.value))}
                aria-label="Bass Enhancement dB"
                className="w-full accent-cyan-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Treble Shelf (8.5kHz)</span>
                <span className="font-mono text-cyan-300">{eqTrebleBoostDb > 0 ? `+${eqTrebleBoostDb}` : eqTrebleBoostDb} dB</span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={eqTrebleBoostDb}
                onChange={(e) => setEqTrebleBoostDb(parseFloat(e.target.value))}
                aria-label="Treble Control dB"
                className="w-full accent-cyan-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Stereo Balance</span>
                <span className="font-mono text-slate-200">
                  {eqBalance === 0 ? 'Center' : eqBalance < 0 ? `L ${Math.round(Math.abs(eqBalance) * 100)}%` : `R ${Math.round(eqBalance * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={eqBalance}
                onChange={(e) => setEqBalance(parseFloat(e.target.value))}
                aria-label="Stereo Balance"
                className="w-full accent-violet-400"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEqMonoMode(!eqMonoMode)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  eqMonoMode ? 'bg-amber-500/20 text-amber-200 border-amber-400/40' : 'bg-white/5 text-slate-300 border-white/10'
                }`}
              >
                {eqMonoMode ? 'Mono Downmix ON' : 'Stereo Output'}
              </button>
              <button
                type="button"
                onClick={() => setEqVirtualSurround(!eqVirtualSurround)}
                disabled={eqMonoMode}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-50 ${
                  eqVirtualSurround && !eqMonoMode ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40' : 'bg-white/5 text-slate-300 border-white/10'
                }`}
              >
                Virtual Surround {eqVirtualSurround && !eqMonoMode ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setEqNormalization(!eqNormalization)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  eqNormalization ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' : 'bg-white/5 text-slate-300 border-white/10'
                }`}
              >
                Normalize {eqNormalization ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Headphones className="w-3.5 h-3.5 text-cyan-300" />
              Headphone Profile &amp; ReplayGain
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {(Object.keys(DEVICE_AUDIO_PROFILES) as DeviceAudioProfileId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEqDeviceProfile(id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border text-left transition cursor-pointer ${
                    eqDeviceProfile === id
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                      : 'bg-white/[0.03] text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {DEVICE_AUDIO_PROFILES[id].label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">ReplayGain Trim</span>
                <span className="font-mono text-cyan-300">{eqReplayGainDb > 0 ? `+${eqReplayGainDb}` : eqReplayGainDb} dB</span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={eqReplayGainDb}
                onChange={(e) => setEqReplayGainDb(parseFloat(e.target.value))}
                aria-label="ReplayGain dB"
                className="w-full accent-cyan-400"
              />
            </div>

            {/* Preamp Boost */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                <span>Preamp (+{preampDb} dB)</span>
              </div>
              <input
                type="range"
                min={1}
                max={1.5}
                step={0.05}
                value={volumeBoost}
                onChange={(e) => setVolumeBoostLevel(parseFloat(e.target.value))}
                aria-label="Preamp Boost"
                className="w-36 accent-violet-400"
              />
            </div>
          </div>
        </div>

        {/* Save / Manage User Custom EQ Profiles */}
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Saved User Equalizer Profiles
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newProfileName.trim()) return;
                saveEqCustomProfile(newProfileName);
                setNewProfileName('');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                placeholder="Profile name (e.g. Sony WH-1000XM)"
                className="rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
            </form>
          </div>

          {eqCustomProfiles.length === 0 ? (
            <p className="text-xs text-slate-500">
              Save your custom frequency curve, bass/treble shelf, and preamp into named profiles for quick switching.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {eqCustomProfiles.map((prof) => (
                <div
                  key={prof.id}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/[0.06] border border-white/10 pl-3 pr-1.5 py-1 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => loadEqCustomProfile(prof.id)}
                    className="font-semibold text-white hover:text-cyan-300 transition flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3 text-cyan-400" />
                    <span>{prof.name}</span>
                    <span className="text-[10px] font-mono text-slate-400">({prof.bandCount}B)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEqCustomProfile(prof.id)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-400 transition cursor-pointer"
                    aria-label={`Delete profile ${prof.name}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
