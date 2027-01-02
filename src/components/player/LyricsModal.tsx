import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  X,
  ChevronDown,
  AlertCircle,
  Download,
  ScrollText,
  Check,
  Copy,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCw,
  LocateFixed,
  Heart,
  Type,
  Quote,
  Music,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { LyricsService } from '../../services/api/lyricsService';
import { dbService } from '../../services/storage/indexedDbService';
import { audioEqualizerEngine } from '../../services/player/audioEqualizerEngine';
import { useTrackBannerPalette } from '../../hooks/useTrackBannerPalette';
import { useResilientArtwork } from '../../hooks/useResilientArtwork';
import { usePlayerCustomization } from '../../hooks/usePlayerCustomization';
import { getLyricAnimationById } from '../../services/player/lyricAnimations';
import { ArtworkNeonPalette } from '../../utils/artworkPalette';
import { LyricsData } from '../../types/music';
import { saveBlobToDevice } from '../../utils/nativeSaveFile';
import { WavyProgressBar } from './WavyProgressBar';
import { LyricQuoteCardModal } from './LyricQuoteCardModal';
import { AmbientBlurredBackdrop } from './AmbientBlurredBackdrop';
import {
  ActiveLyricState,
  LyricsFontStyle,
  LyricsPreferences,
  LyricsTextSize,
  LyricsViewMode,
  clampLyricsOffsetMs,
  computeLineWordSpans,
  findActiveLyricState,
  findImplicitBreakSlots,
  findNextVocalIndex,
  formatClockSeconds,
  formatLrcTimestamp,
  formatOffsetLabel,
  isInstrumentalLine,
  loadLyricsOffset,
  loadLyricsPrefs,
  saveLyricsOffset,
  saveLyricsPrefs,
  splitPlainLyricsIntoStanzas,
} from '../../utils/lyricsEngine';

const CADENCE_WIDTHS = ['w-48', 'w-72', 'w-56', 'w-80', 'w-52', 'w-64'];
const MAX_QUOTE_LINES = 4;

const INITIAL_ACTIVE_STATE: ActiveLyricState = {
  activeIndex: -1,
  isInstrumentalBreak: false,
  breakProgress: 0,
  breakSlotIndex: -999,
  lineStartMs: 0,
  lineEndMs: 0,
  lineProgress: 0,
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const LyricsFetchingVisualizer: React.FC<{ palette: ArtworkNeonPalette }> = ({ palette }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const startTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const renderFrame = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const pal = paletteRef.current;
      if (w > 0 && h > 0) {
        ctx.clearRect(0, 0, w, h);
        const t = prefersReduced ? 0 : (now - startTime) * 0.001;
        const midY = h * 0.5;
        const ribbons = [
          { freq: 0.021, amp: 13, speed: 1.4, phase: 0, width: 2.2, colorA: pal.primary, colorB: pal.secondary, alpha: 0.8 },
          { freq: 0.029, amp: 9, speed: -1.05, phase: 1.9, width: 1.5, colorA: pal.secondary, colorB: '#ffffff', alpha: 0.45 },
          { freq: 0.015, amp: 7, speed: 0.8, phase: 3.4, width: 1.1, colorA: '#ffffff', colorB: pal.primary, alpha: 0.3 },
        ];

        for (const r of ribbons) {
          const grad = ctx.createLinearGradient(0, 0, w, 0);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.24, r.colorA);
          grad.addColorStop(0.76, r.colorB);
          grad.addColorStop(1, 'rgba(255,255,255,0)');

          ctx.save();
          ctx.globalAlpha = r.alpha;
          ctx.beginPath();
          for (let x = 0; x <= w; x += 3) {
            const env = Math.sin((x / w) * Math.PI);
            const y =
              midY +
              Math.sin(x * r.freq + t * r.speed + r.phase) *
                r.amp *
                env *
                (0.78 + 0.22 * Math.cos(t * 0.9 + r.phase));
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = grad;
          ctx.lineWidth = r.width;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.restore();
        }
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  return (
    <div className="flex flex-col items-start justify-center min-h-[320px] h-full max-w-xl mx-auto lg:mx-0 px-2 py-8 space-y-7 select-none">
      <div className="w-60 sm:w-72 h-12 relative">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
      <div className="w-full flex flex-col items-start space-y-4" aria-hidden="true">
        {CADENCE_WIDTHS.map((widthClass, idx) => (
          <div
            key={idx}
            style={{ animationDelay: `${idx * 150}ms` }}
            className={`${widthClass} max-w-full h-5 rounded-full bg-white/[0.08] overflow-hidden relative lyrics-cadence-bar`}
          >
            <div
              style={{ animationDelay: `${idx * 130}ms` }}
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent lyrics-shimmer-glint"
            />
          </div>
        ))}
      </div>
      <p className="text-xs font-medium text-white/55">Loading lyrics…</p>
    </div>
  );
};

interface InstrumentalDotsProps {
  active: boolean;
  centered?: boolean;
  large?: boolean;
  dotRefs?: React.MutableRefObject<(HTMLSpanElement | null)[]>;
  containerRef?: React.Ref<HTMLDivElement>;
}

const InstrumentalDots: React.FC<InstrumentalDotsProps> = ({
  active,
  centered = false,
  large = false,
  dotRefs,
  containerRef,
}) => {
  const dotSize = large ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-2.5 h-2.5 sm:w-3 sm:h-3';
  const gap = large ? 'gap-3.5' : 'gap-2.5';
  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`flex items-center ${gap} ${centered ? 'justify-center' : 'justify-start'} transition-[height,opacity,margin] duration-300 ease-out overflow-hidden ${
        large
          ? 'h-12 opacity-100'
          : active
          ? 'h-8 opacity-100 my-0'
          : 'h-0 opacity-0 -my-[10px] sm:-my-[12px] lg:-my-[14px]'
      }`}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          ref={
            active && dotRefs
              ? (el) => {
                  dotRefs.current[i] = el;
                }
              : undefined
          }
          className={`${dotSize} rounded-full bg-white lyrics-interlude-dot`}
          style={{
            opacity: active ? 0.35 : 0.45,
            transform: 'scale(0.84)',
          }}
        />
      ))}
    </div>
  );
};

function getFlowLineSizeClass(size: LyricsTextSize, fontStyle: LyricsFontStyle): string {
  const isSerif = fontStyle === 'serif';
  if (size === 'sm') {
    return isSerif
      ? 'text-[1.25rem] sm:text-[1.5rem] lg:text-[1.75rem] leading-[1.34]'
      : 'text-[1.2rem] sm:text-[1.4rem] lg:text-[1.65rem] leading-[1.3]';
  }
  if (size === 'lg') {
    return isSerif
      ? 'text-[1.9rem] sm:text-[2.45rem] lg:text-[3rem] leading-[1.22]'
      : 'text-[1.8rem] sm:text-[2.3rem] lg:text-[2.85rem] leading-[1.18]';
  }
  return isSerif
    ? 'text-[1.55rem] sm:text-[1.95rem] lg:text-[2.4rem] leading-[1.26]'
    : 'text-[1.48rem] sm:text-[1.85rem] lg:text-[2.25rem] leading-[1.22]';
}

function getFocusLineSizeClass(size: LyricsTextSize): string {
  if (size === 'sm') return 'text-[1.75rem] sm:text-[2.4rem] lg:text-[3.1rem] leading-[1.22]';
  if (size === 'lg') return 'text-[2.35rem] sm:text-[3.5rem] lg:text-[4.65rem] leading-[1.12]';
  return 'text-[2rem] sm:text-[2.95rem] lg:text-[3.9rem] leading-[1.16]';
}

function getPlainLineSizeClass(size: LyricsTextSize): string {
  if (size === 'sm') return 'text-base sm:text-lg leading-relaxed';
  if (size === 'lg') return 'text-xl sm:text-2xl lg:text-[1.65rem] leading-[1.55]';
  return 'text-lg sm:text-xl lg:text-[1.35rem] leading-[1.6]';
}

interface LyricsClockBridgeProps {
  trackId: string;
  trackDurationSeconds?: number;
  isPlaying: boolean;
  playbackSpeed: number;
  clockAnchorRef: React.MutableRefObject<{ trackId: string; baseTimeMs: number; basePerfMs: number }>;
  effectiveDurationMsRef: React.MutableRefObject<number>;
  latestTimeRef: React.MutableRefObject<number>;
  paintOnceRef: React.MutableRefObject<(() => void) | null>;
}

const LyricsClockBridge: React.FC<LyricsClockBridgeProps> = React.memo(
  ({
    trackId,
    trackDurationSeconds,
    isPlaying,
    playbackSpeed,
    clockAnchorRef,
    effectiveDurationMsRef,
    latestTimeRef,
    paintOnceRef,
  }) => {
    const { currentTime, duration } = usePlayerTime();

    latestTimeRef.current = currentTime;
    const effectiveDuration =
      duration > 0 && Number.isFinite(duration)
        ? duration
        : trackDurationSeconds && trackDurationSeconds > 0
        ? trackDurationSeconds
        : 180;
    effectiveDurationMsRef.current = effectiveDuration * 1000;

    useEffect(() => {
      clockAnchorRef.current = {
        trackId,
        baseTimeMs: Math.max(0, currentTime * 1000),
        basePerfMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      };
      if (!isPlaying) {
        paintOnceRef.current?.();
      }
    }, [currentTime, isPlaying, playbackSpeed, trackId, clockAnchorRef, paintOnceRef]);

    return null;
  }
);

interface LyricsProgressSectionProps {
  trackDurationSeconds?: number;
  isPlaying: boolean;
  playbackSpeed: number;
  palette: ArtworkNeonPalette;
  onSeek: (seconds: number) => void;
}

const LyricsProgressSection: React.FC<LyricsProgressSectionProps> = React.memo(
  ({ trackDurationSeconds, isPlaying, playbackSpeed, palette, onSeek }) => {
    const { currentTime, duration } = usePlayerTime();
    const effectiveDuration =
      duration > 0 && Number.isFinite(duration)
        ? duration
        : trackDurationSeconds && trackDurationSeconds > 0
        ? trackDurationSeconds
        : 180;
    return (
      <WavyProgressBar
        currentTime={currentTime}
        duration={effectiveDuration}
        isPlaying={isPlaying}
        playbackSpeed={playbackSpeed}
        palette={palette}
        onSeek={onSeek}
        formatTime={formatClockSeconds}
      />
    );
  }
);

export const LyricsModal: React.FC<{ isClosing?: boolean }> = ({
  isClosing = false,
}) => {
  const {
    currentTrack,
    isPlaying,
    playbackSpeed,
    inPlayerVideoMode,
    togglePlayPause,
    nextTrack,
    previousTrack,
    showLyricsModal,
    setShowLyricsModal,
    getPreciseTimeSeconds,
    seekTo,
  } = usePlayer();
  const { customization } = usePlayerCustomization();

  const [lyricsData, setLyricsData] = useState<LyricsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeState, setActiveState] = useState<ActiveLyricState>(INITIAL_ACTIVE_STATE);
  const [prefs, setPrefs] = useState<LyricsPreferences>(() => loadLyricsPrefs());
  const [offsetMs, setOffsetMs] = useState(0);
  const [offsetToast, setOffsetToast] = useState<string | null>(null);
  const [showStyleMenu, setShowStyleMenu] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [showQuoteCard, setShowQuoteCard] = useState(false);
  const [plainAutoScroll, setPlainAutoScroll] = useState(false);
  const [isFav, setIsFav] = useState(false);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [savedFormat, setSavedFormat] = useState<'lrc' | 'txt' | null>(null);
  const [userScrolledAway, setUserScrolledAway] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const {
    src: activeArtwork,
    hasError: imgError,
    handleError: handleArtworkError,
  } = useResilientArtwork(currentTrack);
  const bannerPalette = useTrackBannerPalette(currentTrack, imgError);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeAnchorRef = useRef<HTMLElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const focusAuraRef = useRef<HTMLDivElement | null>(null);
  const artRef = useRef<HTMLDivElement | null>(null);
  const styleMenuRef = useRef<HTMLDivElement | null>(null);
  const styleBtnRef = useRef<HTMLButtonElement | null>(null);
  const wordSpanRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const activeDotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const specBarRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const spectrumBufRef = useRef<Float32Array>(new Float32Array(16));
  const resumeAutoScrollTimeoutRef = useRef<number | null>(null);
  const offsetToastTimerRef = useRef<number | null>(null);
  const loadedTrackIdRef = useRef<string | null>(null);
  const shouldSnapScrollRef = useRef<boolean>(true);
  const prevViewModeRef = useRef<LyricsViewMode>(prefs.viewMode);

  const clockAnchorRef = useRef({ trackId: '', baseTimeMs: 0, basePerfMs: 0 });
  const isPlayingRef = useRef(isPlaying);
  const playbackSpeedRef = useRef(playbackSpeed || 1);
  const inPlayerVideoModeRef = useRef(inPlayerVideoMode);
  const lyricsDataRef = useRef(lyricsData);
  const offsetMsRef = useRef(offsetMs);
  const activeStateRef = useRef(activeState);
  const selectModeRef = useRef(selectMode);
  const reducedMotionRef = useRef(prefersReducedMotion);
  const plainAutoScrollRef = useRef(plainAutoScroll);
  const userScrolledAwayRef = useRef(userScrolledAway);

  const latestTimeRef = useRef<number>(0);
  const paintOnceRef = useRef<(() => void) | null>(null);
  const getPreciseTimeRef = useRef(getPreciseTimeSeconds);
  getPreciseTimeRef.current = getPreciseTimeSeconds;

  const trackMetaRef = useRef({
    id: currentTrack?.id ?? '',
    title: currentTrack?.title ?? '',
    artist: currentTrack?.artist ?? '',
    durationSeconds: currentTrack?.durationSeconds,
  });
  trackMetaRef.current = {
    id: currentTrack?.id ?? '',
    title: currentTrack?.title ?? '',
    artist: currentTrack?.artist ?? '',
    durationSeconds: currentTrack?.durationSeconds,
  };

  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed > 0 ? playbackSpeed : 1;
  inPlayerVideoModeRef.current = inPlayerVideoMode;
  lyricsDataRef.current = lyricsData;
  offsetMsRef.current = offsetMs;
  activeStateRef.current = activeState;
  selectModeRef.current = selectMode;
  reducedMotionRef.current = prefersReducedMotion;
  plainAutoScrollRef.current = plainAutoScroll;
  userScrolledAwayRef.current = userScrolledAway;

  const fallbackDuration =
    currentTrack && currentTrack.durationSeconds > 0 ? currentTrack.durationSeconds : 180;
  const effectiveDurationMsRef = useRef(fallbackDuration * 1000);
  if (effectiveDurationMsRef.current <= 0) {
    effectiveDurationMsRef.current = fallbackDuration * 1000;
  }

  // Observe prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Register beat-analyzer consumer while lyrics stage is visible and playing
  useEffect(() => {
    if (!showLyricsModal || !isPlaying || inPlayerVideoMode || prefersReducedMotion) return;
    const release = audioEqualizerEngine.registerVisualizerConsumer();
    return release;
  }, [showLyricsModal, isPlaying, inPlayerVideoMode, prefersReducedMotion]);

  // Sync favorite state with dbService
  useEffect(() => {
    if (!showLyricsModal || !currentTrack) return;
    let cancelled = false;
    dbService
      .isFavorite(currentTrack.id)
      .then((fav) => {
        if (!cancelled) setIsFav(fav);
      })
      .catch(() => {});
    const onFavChange = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.trackId === currentTrack.id && typeof detail?.isFavorite === 'boolean') {
        setIsFav(detail.isFavorite);
      }
    };
    window.addEventListener('novamusic:favorites-changed', onFavChange);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', onFavChange);
    };
  }, [showLyricsModal, currentTrack?.id]);

  const updatePrefs = useCallback((patch: Partial<LyricsPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveLyricsPrefs(next);
      return next;
    });
  }, []);

  const flashOffsetToast = useCallback((ms: number) => {
    const label = ms === 0 ? 'Sync reset · On beat' : `Sync ${formatOffsetLabel(ms)} · ${ms > 0 ? 'earlier' : 'later'}`;
    setOffsetToast(label);
    if (offsetToastTimerRef.current) window.clearTimeout(offsetToastTimerRef.current);
    offsetToastTimerRef.current = window.setTimeout(() => setOffsetToast(null), 1300);
  }, []);

  const adjustOffset = useCallback(
    (deltaMs: number, showToast = false) => {
      const trackId = trackMetaRef.current.id;
      setOffsetMs((prev) => {
        const next = clampLyricsOffsetMs(prev + deltaMs);
        if (trackId) saveLyricsOffset(trackId, next);
        if (showToast) flashOffsetToast(next);
        return next;
      });
    },
    [flashOffsetToast]
  );

  const resetOffset = useCallback(() => {
    const trackId = trackMetaRef.current.id;
    setOffsetMs(0);
    if (trackId) saveLyricsOffset(trackId, 0);
    flashOffsetToast(0);
  }, [flashOffsetToast]);

  const loadLyrics = useCallback((forceRefresh = false, signal?: AbortSignal) => {
    const meta = trackMetaRef.current;
    if (!meta.id) return;

    if (!forceRefresh) {
      const memCached = LyricsService.getMemoryCached(meta.id);
      if (memCached) {
        loadedTrackIdRef.current = meta.id;
        setLyricsData(memCached);
        setLoading(false);
        shouldSnapScrollRef.current = true;
        setUserScrolledAway(false);
        return;
      }
    }

    const alreadyHaveTrack = loadedTrackIdRef.current === meta.id;
    if (forceRefresh || !alreadyHaveTrack) {
      setLoading(true);
      setLyricsData(null);
      setActiveState(INITIAL_ACTIVE_STATE);
      shouldSnapScrollRef.current = true;
    }
    setUserScrolledAway(false);

    const resolvedDurSec =
      meta.durationSeconds && meta.durationSeconds > 20
        ? meta.durationSeconds
        : Math.round(effectiveDurationMsRef.current / 1000) || undefined;

    LyricsService.getLyrics(meta.id, meta.title, meta.artist, resolvedDurSec, {
      forceRefresh,
      signal,
    })
      .then((data) => {
        if (signal?.aborted) return;
        loadedTrackIdRef.current = meta.id;
        setLyricsData(data);
        setLoading(false);
        shouldSnapScrollRef.current = true;
      })
      .catch(() => {
        if (signal?.aborted) return;
        setLyricsData(null);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    setSelectMode(false);
    setSelectedIndices([]);
    setShowQuoteCard(false);
    setShowStyleMenu(false);
    setPlainAutoScroll(false);
    if (!showLyricsModal || !currentTrack) return;
    setOffsetMs(loadLyricsOffset(currentTrack.id));
    shouldSnapScrollRef.current = true;
    const controller = new AbortController();
    loadLyrics(false, controller.signal);
    return () => controller.abort();
  }, [showLyricsModal, currentTrack?.id, loadLyrics]);

  // Precompute implicit interlude slots & plain stanzas
  const implicitBreakSlots = useMemo(
    () => (lyricsData?.synced ? findImplicitBreakSlots(lyricsData.lines) : new Set<number>()),
    [lyricsData]
  );

  const plainStanzas = useMemo(
    () => (!lyricsData?.synced && lyricsData?.plainLyrics ? splitPlainLyricsIntoStanzas(lyricsData.plainLyrics) : []),
    [lyricsData]
  );

  const flatPlainLines = useMemo(() => plainStanzas.flat(), [plainStanzas]);

  const activeWordSpans = useMemo(() => {
    if (!lyricsData?.synced || activeState.activeIndex < 0) return [];
    const line = lyricsData.lines[activeState.activeIndex];
    if (!line || isInstrumentalLine(line.text)) return [];
    return computeLineWordSpans(line.text, activeState.lineStartMs, activeState.lineEndMs, line.words);
  }, [lyricsData, activeState.activeIndex, activeState.lineStartMs, activeState.lineEndMs]);

  const activeWordSpansRef = useRef(activeWordSpans);
  activeWordSpansRef.current = activeWordSpans;

  // Immediately paint newly mounted word spans on line/mode/seek switches (without tearing down the rAF loop)
  useEffect(() => {
    paintOnceRef.current?.();
  }, [activeState.activeIndex, activeWordSpans, prefs.viewMode, selectMode]);

  // Single 60fps loop driving zero-drift active line tracking, word-by-word luminance, interlude dots, and live audio spectrum aura
  useEffect(() => {
    if (!showLyricsModal || !currentTrack) return;

    let rafId = 0;
    let cancelled = false;
    let lastAuraPerf = 0;
    let smoothMs = Math.max(0, (getPreciseTimeRef.current() || 0) * 1000);
    let lastPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let prevRawMs = smoothMs;

    const getLockedNowMs = (): number => {
      const liveAudioMs = Math.max(0, (getPreciseTimeRef.current() || 0) * 1000);
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dt = Math.max(0, Math.min(80, nowPerf - lastPerf));
      lastPerf = nowPerf;

      if (!isPlayingRef.current) {
        smoothMs = liveAudioMs;
        prevRawMs = liveAudioMs;
        return liveAudioMs;
      }

      // Snap immediately on manual seek or track rewind/jump (> 450ms delta)
      if (Math.abs(liveAudioMs - smoothMs) > 450) {
        smoothMs = liveAudioMs;
        prevRawMs = liveAudioMs;
        return liveAudioMs;
      }

      // If <audio>.currentTime ticked forward normally, lock softly toward hardware position
      if (Math.abs(liveAudioMs - prevRawMs) > 1) {
        smoothMs = smoothMs * 0.35 + liveAudioMs * 0.65;
        prevRawMs = liveAudioMs;
      } else {
        // Between hardware timeupdate ticks, advance smoothly without capping at a stale freeze
        smoothMs = Math.min(liveAudioMs + 220, smoothMs + dt * playbackSpeedRef.current);
      }
      return smoothMs;
    };

    const resetVisualReactiveState = () => {
      if (auraRef.current) {
        auraRef.current.style.opacity = '0.62';
        auraRef.current.style.transform = '';
      }
      if (focusAuraRef.current) {
        focusAuraRef.current.style.opacity = '0.45';
        focusAuraRef.current.style.transform = '';
      }
      if (artRef.current) {
        artRef.current.style.transform = '';
      }
      if (stageRef.current) {
        stageRef.current.style.setProperty('--ly-beat', '0');
        stageRef.current.style.setProperty('--ly-bass', '0');
      }
      for (let i = 0; i < specBarRefs.current.length; i++) {
        const bar = specBarRefs.current[i];
        if (!bar) continue;
        bar.style.transform = 'scaleY(0.16)';
        bar.style.opacity = '0.28';
      }
    };

    const paintFrame = () => {
      if (cancelled) return;
      const nowMs = getLockedNowMs();
      latestTimeRef.current = nowMs / 1000;
      const data = lyricsDataRef.current;
      const reduced = reducedMotionRef.current;
      const curOffset = offsetMsRef.current;
      const totalMs = effectiveDurationMsRef.current;

      if (data?.synced && data.lines.length > 0) {
        const next = findActiveLyricState(data.lines, nowMs, curOffset, totalMs);
        const prev = activeStateRef.current;
        if (
          next.activeIndex !== prev.activeIndex ||
          next.isInstrumentalBreak !== prev.isInstrumentalBreak ||
          next.breakSlotIndex !== prev.breakSlotIndex ||
          Math.abs(next.lineStartMs - prev.lineStartMs) > 20
        ) {
          activeStateRef.current = next;
          setActiveState(next);
        }

        // Paint word-by-word luminous fill directly onto DOM (zero React re-renders, compositor transform only)
        if (!selectModeRef.current && next.activeIndex >= 0 && !next.isInstrumentalBreak) {
          const effectiveMs = nowMs + curOffset + 70;
          const spans = activeWordSpansRef.current;
          for (let i = 0; i < spans.length; i++) {
            const el = wordSpanRefs.current[i];
            if (!el) continue;
            const span = spans[i];
            const wp = clamp01((effectiveMs - span.startMs) / Math.max(70, span.endMs - span.startMs));
            const pct = wp <= 0 ? -18 : wp >= 1 ? 105 : wp * 118 - 14;
            el.style.setProperty('--ly-p', `${pct.toFixed(1)}%`);
            if (reduced) {
              el.style.transform = 'none';
            } else {
              const arc = wp > 0 && wp < 1 ? Math.sin(wp * Math.PI) : 0;
              const lift = arc > 0 ? arc * -2.6 : wp >= 1 ? -0.5 : 0;
              const wordScale = arc > 0 ? 1 + arc * 0.045 : 1;
              el.style.transform = `translate3d(0, ${lift.toFixed(2)}px, 0) scale(${wordScale.toFixed(3)})`;
            }
          }
        }

        // Paint 3-dot instrumental countdown progress
        if (next.isInstrumentalBreak) {
          const bp = next.breakProgress;
          const finishEase = bp > 0.92 ? 1 - ((bp - 0.92) / 0.08) * 0.25 : 1;
          for (let i = 0; i < 3; i++) {
            const dot = activeDotRefs.current[i];
            if (!dot) continue;
            const local = clamp01(bp * 3 - i);
            const isCurrentDot = local > 0 && local < 1;
            const opacity = reduced ? 0.45 + local * 0.55 : 0.26 + local * 0.74;
            const scale = reduced
              ? 0.92 + local * 0.14
              : (0.8 + local * 0.34 + (isCurrentDot ? Math.sin(local * Math.PI) * 0.14 : 0)) * finishEase;
            dot.style.opacity = opacity.toFixed(3);
            dot.style.transform = `scale(${scale.toFixed(3)})`;
          }
        }
      } else if (data && !data.synced && plainAutoScrollRef.current && isPlayingRef.current && !userScrolledAwayRef.current && !selectModeRef.current) {
        const scroller = scrollRef.current;
        if (scroller && totalMs > 0) {
          const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          const target = clamp01(nowMs / totalMs) * maxScroll;
          scroller.scrollTop += (target - scroller.scrollTop) * 0.08;
        }
      }

      // Genuine beat-reactive ambient halo, Focus glow crown, and 16-band audio spectrum bars (live signal only)
      if (reduced || !isPlayingRef.current || inPlayerVideoModeRef.current) {
        resetVisualReactiveState();
      } else {
        const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (nowPerf - lastAuraPerf >= 32) {
          lastAuraPerf = nowPerf;
          const buf = spectrumBufRef.current;
          const snap = audioEqualizerEngine.sampleSpectrum(buf, 16, true, false);
          if (snap.hasLiveSignal) {
            if (stageRef.current) {
              stageRef.current.style.setProperty('--ly-beat', snap.beatPulse.toFixed(3));
              stageRef.current.style.setProperty('--ly-bass', snap.bass.toFixed(3));
            }
            if (auraRef.current) {
              const opacity = 0.62 + snap.bass * 0.26 + snap.beatPulse * 0.14;
              const scale = 1 + snap.beatPulse * 0.048;
              auraRef.current.style.opacity = opacity.toFixed(3);
              auraRef.current.style.transform = `scale(${scale.toFixed(3)})`;
            }
            if (focusAuraRef.current) {
              const fOp = 0.42 + snap.overall * 0.32 + snap.beatPulse * 0.22;
              const fScale = 0.96 + snap.bass * 0.12 + snap.beatPulse * 0.08;
              focusAuraRef.current.style.opacity = Math.min(0.95, fOp).toFixed(3);
              focusAuraRef.current.style.transform = `scale(${fScale.toFixed(3)})`;
            }
            if (artRef.current) {
              const scale = 1 + snap.beatPulse * 0.018;
              artRef.current.style.transform = `scale(${scale.toFixed(4)})`;
            }
            for (let i = 0; i < 16; i++) {
              const bar = specBarRefs.current[i];
              if (!bar) continue;
              const raw = buf[i] || 0;
              const sy = Math.max(0.16, Math.min(1.0, 0.16 + raw * 0.88));
              const op = Math.max(0.28, Math.min(1.0, 0.34 + raw * 0.66));
              bar.style.transform = `scaleY(${sy.toFixed(3)})`;
              bar.style.opacity = op.toFixed(3);
            }
          } else {
            resetVisualReactiveState();
          }
        }
      }

      if (isPlayingRef.current) {
        rafId = requestAnimationFrame(paintFrame);
      }
    };

    paintOnceRef.current = paintFrame;
    paintFrame();

    return () => {
      cancelled = true;
      paintOnceRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    showLyricsModal,
    currentTrack?.id,
    isPlaying,
    lyricsData,
    offsetMs,
    selectMode,
    prefs.viewMode,
    prefersReducedMotion,
    plainAutoScroll,
  ]);

  const scrollActiveLineIntoView = useCallback((instant = false) => {
    const container = scrollRef.current;
    const anchor = activeAnchorRef.current;
    if (!container || !anchor) return;

    const containerRect = container.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const offsetInside = anchorRect.top - containerRect.top + container.scrollTop;
    const targetTop = offsetInside - container.clientHeight * 0.36 + anchorRect.height * 0.45;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: instant || reducedMotionRef.current ? 'auto' : 'smooth',
    });
  }, []);

  const effectiveViewMode: LyricsViewMode =
    lyricsData?.synced && !selectMode ? prefs.viewMode : 'flow';

  // Auto-center active line when advancing or when reopening / switching back to Flow
  useEffect(() => {
    if (!showLyricsModal || effectiveViewMode !== 'flow' || !lyricsData?.synced) return;
    if (userScrolledAway || selectMode) return;
    const instant = shouldSnapScrollRef.current;
    shouldSnapScrollRef.current = false;
    const raf = requestAnimationFrame(() => scrollActiveLineIntoView(instant));
    return () => cancelAnimationFrame(raf);
  }, [
    showLyricsModal,
    effectiveViewMode,
    lyricsData?.synced,
    activeState.activeIndex,
    activeState.breakSlotIndex,
    userScrolledAway,
    selectMode,
    scrollActiveLineIntoView,
  ]);

  // Snap scroll position immediately when returning from Focus to Flow
  useEffect(() => {
    if (prevViewModeRef.current === 'focus' && effectiveViewMode === 'flow') {
      shouldSnapScrollRef.current = true;
    }
    prevViewModeRef.current = effectiveViewMode;
  }, [effectiveViewMode]);

  // Close style popover when clicking outside
  useEffect(() => {
    if (!showStyleMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (styleMenuRef.current?.contains(target) || styleBtnRef.current?.contains(target)) return;
      setShowStyleMenu(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [showStyleMenu]);

  // Keyboard shortcuts (capture phase so Escape only closes the top lyrics layer, not FullPlayerModal)
  useEffect(() => {
    if (!showLyricsModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (showQuoteCard) setShowQuoteCard(false);
        else if (selectMode) {
          setSelectMode(false);
          setSelectedIndices([]);
          setUserScrolledAway(false);
        } else if (showStyleMenu) setShowStyleMenu(false);
        else setShowLyricsModal(false);
        return;
      }

      if (showQuoteCard || selectMode || showStyleMenu) return;
      const data = lyricsDataRef.current;

      if (data?.synced && data.lines.length > 0 && !e.shiftKey) {
        if (e.key === 'ArrowDown') {
          const nextIdx = findNextVocalIndex(data.lines, activeStateRef.current.activeIndex);
          if (nextIdx >= 0) {
            e.preventDefault();
            e.stopImmediatePropagation();
            seekTo(Math.max(0, (data.lines[nextIdx].timeMs - offsetMsRef.current) / 1000));
            setUserScrolledAway(false);
          }
        } else if (e.key === 'ArrowUp') {
          let prevIdx = -1;
          for (let i = activeStateRef.current.activeIndex - 1; i >= 0; i--) {
            if (!isInstrumentalLine(data.lines[i].text)) {
              prevIdx = i;
              break;
            }
          }
          if (prevIdx >= 0) {
            e.preventDefault();
            e.stopImmediatePropagation();
            seekTo(Math.max(0, (data.lines[prevIdx].timeMs - offsetMsRef.current) / 1000));
            setUserScrolledAway(false);
          }
        } else if (e.key === '[') {
          e.preventDefault();
          adjustOffset(-100, true);
        } else if (e.key === ']') {
          e.preventDefault();
          adjustOffset(100, true);
        } else if (e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          updatePrefs({ viewMode: prefs.viewMode === 'flow' ? 'focus' : 'flow' });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    showLyricsModal,
    showQuoteCard,
    selectMode,
    showStyleMenu,
    setShowLyricsModal,
    seekTo,
    adjustOffset,
    updatePrefs,
    prefs.viewMode,
  ]);

  useEffect(() => {
    return () => {
      if (resumeAutoScrollTimeoutRef.current) window.clearTimeout(resumeAutoScrollTimeoutRef.current);
      if (offsetToastTimerRef.current) window.clearTimeout(offsetToastTimerRef.current);
    };
  }, []);

  const handleManualScroll = () => {
    if (!lyricsData?.synced && !plainAutoScroll) return;
    if (selectMode) return;
    setUserScrolledAway(true);
    if (resumeAutoScrollTimeoutRef.current) window.clearTimeout(resumeAutoScrollTimeoutRef.current);
    if (lyricsData?.synced) {
      resumeAutoScrollTimeoutRef.current = window.setTimeout(() => {
        setUserScrolledAway(false);
      }, 6500);
    }
  };

  const handleResyncScroll = () => {
    if (resumeAutoScrollTimeoutRef.current) window.clearTimeout(resumeAutoScrollTimeoutRef.current);
    setUserScrolledAway(false);
    scrollActiveLineIntoView(false);
  };

  const handleSeek = (seconds: number) => {
    seekTo(seconds);
    setUserScrolledAway(false);
  };

  const handleToggleFav = async () => {
    if (!currentTrack) return;
    const next = await dbService.toggleFavorite(currentTrack);
    setIsFav(next);
  };

  const getPlainExportText = () => {
    if (!lyricsData) return '';
    if (lyricsData.plainLyrics) return lyricsData.plainLyrics;
    return lyricsData.lines
      .filter((l) => !isInstrumentalLine(l.text))
      .map((l) => l.text)
      .join('\n');
  };

  const handleCopyLyrics = async () => {
    const text = getPlainExportText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLyrics(true);
      window.setTimeout(() => setCopiedLyrics(false), 2000);
    } catch {}
  };

  const handleDownloadLyrics = (format: 'lrc' | 'txt') => {
    if (!lyricsData || !currentTrack) return;
    const cleanTitle = (currentTrack.title || 'lyrics').replace(/[/\\?%*:|"<>]/g, '_');
    const cleanArtist = (currentTrack.artist || '').replace(/[/\\?%*:|"<>]/g, '_');
    const filename = cleanArtist ? `${cleanArtist} - ${cleanTitle}.${format}` : `${cleanTitle}.${format}`;

    let content = '';
    if (format === 'lrc' && lyricsData.synced && lyricsData.lines.length > 0) {
      content = lyricsData.lines
        .map((l) => `${formatLrcTimestamp(Math.max(0, l.timeMs - offsetMs))} ${l.text}`)
        .join('\n');
    } else {
      content = getPlainExportText();
    }

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    void saveBlobToDevice(blob, filename, 'text/plain');
    setSavedFormat(format);
    window.setTimeout(() => setSavedFormat(null), 2200);
  };

  const enterSelectMode = () => {
    if (!lyricsData) return;
    setShowStyleMenu(false);
    setSelectMode(true);
    setUserScrolledAway(true);
    if (lyricsData.synced) {
      const idx = activeState.activeIndex;
      if (idx >= 0 && lyricsData.lines[idx] && !isInstrumentalLine(lyricsData.lines[idx].text)) {
        setSelectedIndices([idx]);
      } else {
        setSelectedIndices([]);
      }
    } else {
      setSelectedIndices([]);
    }
  };

  const toggleSelectIndex = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) return prev.filter((i) => i !== idx);
      if (prev.length >= MAX_QUOTE_LINES) return prev;
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const selectedQuoteLines = useMemo(() => {
    if (!lyricsData) return [];
    const sorted = [...selectedIndices].sort((a, b) => a - b);
    if (lyricsData.synced) {
      return sorted
        .map((i) => lyricsData.lines[i]?.text || '')
        .filter((t) => t && !isInstrumentalLine(t));
    }
    return sorted.map((i) => flatPlainLines[i] || '').filter(Boolean);
  }, [lyricsData, selectedIndices, flatPlainLines]);

  // Resolve surrounding vocal lines for Focus cinema mode
  const focusLines = useMemo(() => {
    if (!lyricsData?.synced || lyricsData.lines.length === 0) {
      return { prevIdx: -1, curIdx: -1, nextIdx: -1 };
    }
    const { activeIndex, isInstrumentalBreak } = activeState;
    if (activeIndex < 0) {
      return { prevIdx: -1, curIdx: -1, nextIdx: findNextVocalIndex(lyricsData.lines, -1) };
    }
    const curIsVocal = !isInstrumentalLine(lyricsData.lines[activeIndex].text);
    const curIdx = curIsVocal && !isInstrumentalBreak ? activeIndex : -1;
    let prevIdx = -1;
    for (let i = activeIndex - (curIdx >= 0 ? 1 : 0); i >= 0; i--) {
      if (!isInstrumentalLine(lyricsData.lines[i].text)) {
        prevIdx = i;
        break;
      }
    }
    const nextIdx = findNextVocalIndex(lyricsData.lines, activeIndex);
    return { prevIdx, curIdx, nextIdx };
  }, [lyricsData, activeState]);

  const effectiveReducedMotion = prefersReducedMotion || customization.reduceAnimations;
  const activeLyricAnim = useMemo(
    () => getLyricAnimationById(customization.lyricAnimation),
    [customization.lyricAnimation]
  );

  if ((!showLyricsModal && !isClosing) || !currentTrack) return null;

  const fontClass =
    prefs.fontStyle === 'serif'
      ? 'font-editorial-serif font-semibold tracking-[-0.01em]'
      : 'font-extrabold tracking-[-0.015em]';

  const stageCssVars = {
    '--nm-ly-primary': bannerPalette.primary,
    '--nm-ly-secondary': bannerPalette.secondary,
    '--nm-ly-tint': bannerPalette.primary,
    '--nm-ly-rgb': bannerPalette.rgbPrimary,
    '--nm-ly-rgb-sec': bannerPalette.rgbSecondary,
    '--nm-song-primary': bannerPalette.primary,
    '--nm-song-secondary': bannerPalette.secondary,
    '--nm-song-tertiary': bannerPalette.tertiary,
  } as React.CSSProperties;

  const isFocusMode = effectiveViewMode === 'focus';
  const offsetHint =
    offsetMs === 0 ? 'On beat' : `${Math.abs(offsetMs / 1000).toFixed(1)}s ${offsetMs > 0 ? 'earlier' : 'later'}`;

  const renderWordSweepLine = (text: string, useSweep: boolean, animScopeKey = 'w') => {
    if (!useSweep || customization.reduceAnimations || activeWordSpans.length === 0 || (!isPlaying && latestTimeRef.current <= 0.15)) {
      return text;
    }
    // Trim extra refs from any longer previous line BEFORE React assigns current line ref callbacks
    if (wordSpanRefs.current.length > activeWordSpans.length) {
      wordSpanRefs.current.length = activeWordSpans.length;
    }
    const seedEffectiveMs = (latestTimeRef.current || 0) * 1000 + offsetMs + 70;
    const computeInitialSweepPct = (startMs: number, endMs: number): string => {
      const wp = clamp01((seedEffectiveMs - startMs) / Math.max(70, endMs - startMs));
      const pct = wp <= 0 ? -18 : wp >= 1 ? 105 : wp * 118 - 14;
      return `${pct.toFixed(1)}%`;
    };

    if (activeLyricAnim.wordMode) {
      const staggerMs = 'staggerMs' in activeLyricAnim ? activeLyricAnim.staggerMs : 42;
      return activeWordSpans.map((span, wIdx) => (
        <React.Fragment key={`${animScopeKey}-${wIdx}-${span.text}`}>
          <span
            className={!effectiveReducedMotion ? `lyric-word-wrap ${activeLyricAnim.activeClass}` : 'inline-block'}
            style={{ '--ly-wi': wIdx, '--ly-stagger': `${staggerMs}ms` } as React.CSSProperties}
          >
            <span
              ref={(el) => {
                wordSpanRefs.current[wIdx] = el;
              }}
              className="lyrics-word-sweep"
              style={{ '--ly-p': computeInitialSweepPct(span.startMs, span.endMs) } as React.CSSProperties}
            >
              {span.text}
            </span>
          </span>
          {wIdx < activeWordSpans.length - 1 ? ' ' : ''}
        </React.Fragment>
      ));
    }
    return activeWordSpans.map((span, wIdx) => (
      <React.Fragment key={`${animScopeKey}-${wIdx}-${span.text}`}>
        <span
          ref={(el) => {
            wordSpanRefs.current[wIdx] = el;
          }}
          className="lyrics-word-sweep"
          style={{ '--ly-p': computeInitialSweepPct(span.startMs, span.endMs) } as React.CSSProperties}
        >
          {span.text}
        </span>
        {wIdx < activeWordSpans.length - 1 ? ' ' : ''}
      </React.Fragment>
    ));
  };

  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Lyrics for ${currentTrack.title}`}
      style={stageCssVars}
      className={`fixed inset-0 z-[60] nm-keep-dark select-none overflow-hidden bg-[#09090b] text-white flex flex-col ${
        isClosing ? 'nm-lyrics-exit' : 'nm-lyrics-enter'
      }`}
    >
      <LyricsClockBridge
        trackId={currentTrack.id}
        trackDurationSeconds={currentTrack.durationSeconds}
        isPlaying={isPlaying}
        playbackSpeed={playbackSpeed}
        clockAnchorRef={clockAnchorRef}
        effectiveDurationMsRef={effectiveDurationMsRef}
        latestTimeRef={latestTimeRef}
        paintOnceRef={paintOnceRef}
      />
      {/* Deeply Diffused Liquid-Bokeh Backdrop (Never exposes raw artwork photos, zero desktop/smart-board flicker) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <AmbientBlurredBackdrop
          artworkUrl={activeArtwork}
          palette={bannerPalette}
          blurIntensity={customization.blurIntensity}
          isPlaying={isPlaying}
          reduceAnimations={prefersReducedMotion || customization.reduceAnimations}
          variant="lyrics"
        />
        <div
          ref={auraRef}
          className="absolute inset-0 opacity-85 transition-[opacity] duration-500"
          style={{
            background: `radial-gradient(ellipse 68% 58% at 22% 28%, ${bannerPalette.glowStrong}, transparent 64%), radial-gradient(ellipse 62% 54% at 80% 74%, ${bannerPalette.glowSoft}, transparent 62%)`,
          }}
        />
      </div>

      {/* Quiet Responsive 3-Zone Top Bar (wraps Flow|Focus cleanly onto row 2 on narrow phones) */}
      <header className="relative z-30 shrink-0 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 sm:py-4 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-2.5 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:gap-3">
        {/* Left Zone */}
        <div className="order-1 flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial sm:justify-self-start">
          <button
            type="button"
            onClick={() => setShowLyricsModal(false)}
            aria-label="Back to player"
            title="Back to player (Esc)"
            className="nm-btn-glass w-11 h-11 lg:w-10 lg:h-10 rounded-xl border border-white/12 flex items-center justify-center text-white/80 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <ChevronDown className="w-5 h-5" />
          </button>

          {/* Compact track identity on mobile (and on desktop during Focus cinema mode) */}
          <div className={`flex items-center gap-2.5 min-w-0 flex-1 ${isFocusMode ? '' : 'lg:hidden'}`}>
            {activeArtwork ? (
              <img
                key={`ly-mini-${currentTrack.id}-${activeArtwork}`}
                src={activeArtwork}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                onError={handleArtworkError}
                className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/15 bg-neutral-900"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-neutral-900 shrink-0 border border-white/15 flex items-center justify-center">
                <Music className="w-4 h-4 text-white/35" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate leading-tight">{currentTrack.title}</p>
              <p className="text-xs text-white/65 truncate leading-tight mt-0.5">{currentTrack.artist}</p>
            </div>
          </div>
        </div>

        {/* Center Zone: Flow | Focus switcher (or selection counter in quote mode) */}
        <div className="order-3 sm:order-2 w-full sm:w-auto flex items-center justify-center sm:justify-self-center">
          {selectMode ? (
            <p className="text-xs font-medium text-white/80 whitespace-nowrap tabular-nums">
              <span className="sm:hidden">Tap lines to include</span>
              <span className="hidden sm:inline">Select up to {MAX_QUOTE_LINES} lines</span>
              <span aria-hidden="true" className="mx-1.5 text-white/40">·</span>
              {selectedIndices.length} of {MAX_QUOTE_LINES}
            </p>
          ) : lyricsData?.synced ? (
            <div
              role="tablist"
              aria-label="Lyrics view mode"
              className="inline-flex items-center p-1 rounded-xl bg-[#161722]/90 border border-white/12"
            >
              {([
                ['flow', 'Flow'],
                ['focus', 'Focus'],
              ] as const).map(([mode, label]) => {
                const active = prefs.viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => updatePrefs({ viewMode: mode })}
                    className={`h-8 px-4 sm:px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer ${
                      active ? 'bg-white text-black shadow-sm' : 'bg-transparent text-white/75 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Right Zone */}
        <div className="order-2 sm:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0 sm:justify-self-end relative">
          {selectMode ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setSelectMode(false);
                  setSelectedIndices([]);
                  setUserScrolledAway(false);
                }}
                className="nm-btn-glass h-10 px-3.5 rounded-xl border border-white/12 text-xs font-medium text-white/80 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedQuoteLines.length === 0}
                onClick={() => setShowQuoteCard(true)}
                className="nm-btn-cta h-10 px-4 rounded-xl text-black text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Create card
              </button>
            </>
          ) : (
            <>
              {lyricsData && (
                <button
                  type="button"
                  onClick={enterSelectMode}
                  aria-label="Create lyric card"
                  title="Create lyric card"
                  className="nm-btn-glass w-11 h-11 lg:w-10 lg:h-10 rounded-xl border border-white/12 flex items-center justify-center text-white/80 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
                >
                  <Quote className="w-4 h-4" />
                </button>
              )}

              <button
                ref={styleBtnRef}
                type="button"
                onClick={() => setShowStyleMenu((v) => !v)}
                aria-label="Text style and sync options"
                aria-expanded={showStyleMenu}
                aria-haspopup="menu"
                title="Text style & sync"
                className={`nm-btn-glass w-11 h-11 lg:w-10 lg:h-10 rounded-xl border flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer ${
                  showStyleMenu || offsetMs !== 0
                    ? 'bg-white/18 border-white/35 text-white'
                    : 'border-white/12 text-white/80 hover:text-white'
                }`}
              >
                <Type className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowLyricsModal(false)}
                aria-label="Close lyrics"
                title="Close (Esc)"
                className="hidden lg:flex nm-btn-glass w-10 h-10 rounded-xl border border-white/12 items-center justify-center text-white/80 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Frosted Style, Sync & Export Popover */}
          {showStyleMenu && !selectMode && (
            <div
              ref={styleMenuRef}
              role="menu"
              aria-label="Lyrics display and sync settings"
              className="absolute top-full right-0 mt-2.5 w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-[#0e0f17] border border-white/[0.14] shadow-2xl p-4 flex flex-col gap-4 z-50 nm-modal-enter"
            >
              {/* Text Size */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-white/65">Text size</p>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
                  {([
                    ['sm', 'Small'],
                    ['md', 'Medium'],
                    ['lg', 'Large'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updatePrefs({ textSize: id })}
                      className={`h-8 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        prefs.textSize === id ? 'bg-white text-black shadow-sm' : 'bg-transparent text-white/70 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Typeface */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-white/65">Typeface</p>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
                  {([
                    ['sans', 'Sans'],
                    ['serif', 'Editorial'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updatePrefs({ fontStyle: id })}
                      className={`h-8 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        prefs.fontStyle === id ? 'bg-white text-black shadow-sm' : 'bg-transparent text-white/70 hover:text-white'
                      } ${id === 'serif' ? 'font-editorial-serif' : ''}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Depth Blur (Flow synced) */}
              {lyricsData?.synced && prefs.viewMode === 'flow' && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-white/80">Depth blur</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.depthBlur}
                    aria-label="Toggle depth blur"
                    onClick={() => updatePrefs({ depthBlur: !prefs.depthBlur })}
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                      prefs.depthBlur ? 'bg-white' : 'bg-white/20'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full transition-transform ${
                        prefs.depthBlur ? 'bg-black translate-x-4' : 'bg-white translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              {/* Plain Lyrics Auto-Scroll */}
              {lyricsData && !lyricsData.synced && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-white/80">Gentle auto-scroll</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={plainAutoScroll}
                    aria-label="Toggle gentle auto-scroll"
                    onClick={() => {
                      setPlainAutoScroll((v) => !v);
                      setUserScrolledAway(false);
                    }}
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                      plainAutoScroll ? 'bg-white' : 'bg-white/20'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full transition-transform ${
                        plainAutoScroll ? 'bg-black translate-x-4' : 'bg-white translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              {/* Sync Timing Offset */}
              {lyricsData?.synced && (
                <div className="space-y-2 pt-3 border-t border-white/10">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-white/65">Sync timing</span>
                    <span className="text-xs text-white/80 tabular-nums">{offsetHint}</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    <button
                      type="button"
                      onClick={() => adjustOffset(-500)}
                      aria-label="Delay lyrics by 0.5 seconds"
                      className="h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono tabular-nums text-white/85 transition cursor-pointer"
                    >
                      -0.5
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustOffset(-100)}
                      aria-label="Delay lyrics by 0.1 seconds"
                      className="h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono tabular-nums text-white/85 transition cursor-pointer"
                    >
                      -0.1
                    </button>
                    <button
                      type="button"
                      onClick={resetOffset}
                      title="Reset sync timing"
                      className="h-8 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] text-[11px] font-mono tabular-nums font-semibold text-white transition cursor-pointer"
                    >
                      {formatOffsetLabel(offsetMs)}
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustOffset(100)}
                      aria-label="Advance lyrics by 0.1 seconds"
                      className="h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono tabular-nums text-white/85 transition cursor-pointer"
                    >
                      +0.1
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustOffset(500)}
                      aria-label="Advance lyrics by 0.5 seconds"
                      className="h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[11px] font-mono tabular-nums text-white/85 transition cursor-pointer"
                    >
                      +0.5
                    </button>
                  </div>
                </div>
              )}

              {/* Export & Refresh Actions */}
              <div className="grid grid-cols-2 gap-1.5 pt-3 border-t border-white/10">
                {lyricsData && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyLyrics}
                      className="h-9 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] text-xs font-medium text-white/90 inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer"
                    >
                      {copiedLyrics ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLyrics ? 'Copied' : 'Copy all'}</span>
                    </button>
                    {lyricsData.synced && (
                      <button
                        type="button"
                        onClick={() => handleDownloadLyrics('lrc')}
                        className="h-9 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] text-xs font-medium text-white/90 inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer"
                      >
                        {savedFormat === 'lrc' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Download className="w-3.5 h-3.5" />}
                        <span>Save .LRC</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadLyrics('txt')}
                      className="h-9 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] text-xs font-medium text-white/90 inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer"
                    >
                      {savedFormat === 'txt' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <ScrollText className="w-3.5 h-3.5" />}
                      <span>Save .TXT</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowStyleMenu(false);
                    loadLyrics(true);
                  }}
                  className="h-9 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.13] text-xs font-medium text-white/90 inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Quiet Sync Offset Toast (keyboard [ / ] or reset) */}
      {offsetToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#0c0d14]/95 border border-white/15 text-xs font-medium text-white tabular-nums shadow-xl"
        >
          {offsetToast}
        </div>
      )}

      {/* Main Stage */}
      {isFocusMode && lyricsData?.synced ? (
        /* FOCUS CINEMA MODE: Full-width centered single-moment typography with beat-reactive spotlight halo */
        <div className="relative z-10 flex-1 min-h-0 w-full max-w-5xl mx-auto px-6 sm:px-12 flex flex-col items-center justify-center text-center gap-6 sm:gap-9">
          {focusLines.prevIdx >= 0 ? (
            <button
              type="button"
              onClick={() => {
                handleSeek(Math.max(0, (lyricsData.lines[focusLines.prevIdx].timeMs - offsetMs) / 1000));
              }}
              dir="auto"
              className={`max-w-3xl text-lg sm:text-2xl lg:text-[1.65rem] text-white/35 hover:text-white/75 transition-colors cursor-pointer text-balance ${
                prefs.fontStyle === 'serif' ? 'font-editorial-serif font-medium' : 'font-semibold'
              }`}
            >
              {lyricsData.lines[focusLines.prevIdx].text}
            </button>
          ) : (
            <div className="h-7 sm:h-9" aria-hidden="true" />
          )}

          <div className={`${activeLyricAnim.category === '3d' ? 'lyric-stage-3d ' : ''}relative w-full min-h-[128px] sm:min-h-[180px] flex items-center justify-center`}>
            {/* Beat-reactive spotlight halo behind Focus line (pure GPU transform/opacity) */}
            <div
              ref={focusAuraRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-[10%] inset-y-[-28%] rounded-full opacity-45 transition-opacity duration-200"
              style={{
                background: `radial-gradient(ellipse 68% 60% at 50% 50%, rgba(${bannerPalette.rgbPrimary}, 0.28), rgba(${bannerPalette.rgbSecondary}, 0.12) 48%, transparent 74%)`,
              }}
            />
            {activeState.isInstrumentalBreak || focusLines.curIdx < 0 ? (
              <InstrumentalDots
                active
                centered
                large
                dotRefs={activeDotRefs}
              />
            ) : (
              <p
                key={`focus-${focusLines.curIdx}-${currentTrack.id}-${activeLyricAnim.id}`}
                dir="auto"
                className={`relative z-10 ${
                  !effectiveReducedMotion && !activeLyricAnim.wordMode
                    ? `lyric-anim-base ${activeLyricAnim.activeClass}`
                    : ''
                } max-w-4xl text-white text-balance ${fontClass} ${getFocusLineSizeClass(prefs.textSize)}`}
              >
                {renderWordSweepLine(
                  lyricsData.lines[focusLines.curIdx].text,
                  true,
                  `f-${focusLines.curIdx}-${activeLyricAnim.id}`
                )}
              </p>
            )}
          </div>

          {/* 16-band real-time audio spectrum ribbon in Focus Cinema mode */}
          {!effectiveReducedMotion && (
            <div className="flex items-end justify-center gap-1 sm:gap-1.5 h-6 px-4" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, bIdx) => (
                <span
                  key={bIdx}
                  ref={(el) => {
                    specBarRefs.current[bIdx] = el;
                  }}
                  className="w-1 sm:w-1.5 h-full rounded-full origin-bottom"
                  style={{
                    transform: 'scaleY(0.16)',
                    opacity: 0.28,
                    background:
                      bIdx % 2 === 0
                        ? `linear-gradient(to top, ${bannerPalette.primary}, #ffffff)`
                        : `linear-gradient(to top, ${bannerPalette.secondary}, ${bannerPalette.primary})`,
                  }}
                />
              ))}
            </div>
          )}

          {focusLines.nextIdx >= 0 ? (
            <button
              type="button"
              onClick={() => {
                handleSeek(Math.max(0, (lyricsData.lines[focusLines.nextIdx].timeMs - offsetMs) / 1000));
              }}
              dir="auto"
              className={`max-w-3xl text-lg sm:text-2xl lg:text-[1.65rem] text-white/48 hover:text-white/85 transition-colors cursor-pointer text-balance ${
                prefs.fontStyle === 'serif' ? 'font-editorial-serif font-medium' : 'font-semibold'
              }`}
            >
              {lyricsData.lines[focusLines.nextIdx].text}
            </button>
          ) : (
            <div className="h-7 sm:h-9" aria-hidden="true" />
          )}
        </div>
      ) : (
        /* FLOW EDITORIAL MODE: 2-column desktop stage (pinned artwork + scrolling lyrics), full-bleed mobile */
        <div className="relative z-10 flex-1 min-h-0 w-full max-w-[1380px] mx-auto grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-6 lg:gap-14 xl:gap-20 px-5 sm:px-8 lg:px-12">
          {/* Desktop Pinned Artwork & Transport Column */}
          <aside className="hidden lg:flex flex-col justify-center gap-6 py-4 min-w-0 min-h-0 overflow-hidden">
            <div
              ref={artRef}
              onClick={togglePlayPause}
              role="button"
              tabIndex={0}
              aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
              onKeyDown={(e) => {
                if (e.key === 'Enter') togglePlayPause();
              }}
              className={`relative w-full aspect-square rounded-[28px] overflow-hidden nm-banner-neon-border ${
                isPlaying && !effectiveReducedMotion ? 'nm-banner-neon-border-active' : 'nm-banner-neon-border-paused'
              } bg-neutral-950 cursor-pointer group`}
              style={{
                boxShadow: `0 28px 64px -18px ${bannerPalette.glowStrong}, 0 12px 28px -12px rgba(0,0,0,0.65)`,
              }}
            >
              {activeArtwork ? (
                <img
                  key={`ly-art-${currentTrack.id}-${activeArtwork}`}
                  src={activeArtwork}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  onError={handleArtworkError}
                  className="w-full h-full object-cover nm-song-enter-art"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black">
                  <Music className="w-14 h-14 text-white/25" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-black/0 group-hover:bg-black/28 transition-colors flex items-center justify-center"
              >
                <span className="w-14 h-14 rounded-full bg-black/78 text-white flex items-center justify-center opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 transition-[opacity,transform] duration-200">
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-white" />
                  ) : (
                    <Play className="w-6 h-6 fill-white translate-x-0.5" />
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <h2 className="text-2xl font-bold tracking-tight text-white leading-snug line-clamp-2 text-balance">
                  {currentTrack.title}
                </h2>
                <p className="text-sm text-white/70 truncate mt-1">{currentTrack.artist}</p>
                {currentTrack.album && currentTrack.album !== currentTrack.title && (
                  <p className="text-xs text-white/45 truncate mt-0.5">{currentTrack.album}</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleToggleFav}
                aria-label={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                className="w-10 h-10 rounded-xl nm-btn-ghost flex items-center justify-center shrink-0 mt-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
              >
                <Heart
                  className={`w-5 h-5 transition-colors ${
                    isFav ? 'fill-rose-500 text-rose-500' : 'text-white/65 hover:text-white'
                  }`}
                />
              </button>
            </div>

            {/* Live 16-band audio spectrum rail under pinned artwork in Flow desktop mode */}
            {!effectiveReducedMotion && !isFocusMode && (
              <div className="flex items-end gap-1.5 h-5 px-1" aria-hidden="true">
                {Array.from({ length: 16 }).map((_, bIdx) => (
                  <span
                    key={bIdx}
                    ref={(el) => {
                      specBarRefs.current[bIdx] = el;
                    }}
                    className="flex-1 h-full rounded-full origin-bottom"
                    style={{
                      transform: 'scaleY(0.16)',
                      opacity: 0.28,
                      background:
                        bIdx % 2 === 0
                          ? `linear-gradient(to top, ${bannerPalette.primary}, #ffffff)`
                          : `linear-gradient(to top, ${bannerPalette.secondary}, ${bannerPalette.primary})`,
                    }}
                  />
                ))}
              </div>
            )}

            <div className="w-full space-y-4">
              <LyricsProgressSection
                trackDurationSeconds={currentTrack.durationSeconds}
                isPlaying={isPlaying}
                playbackSpeed={playbackSpeed}
                palette={bannerPalette}
                onSeek={handleSeek}
              />

              <div className="flex items-center justify-center gap-6">
                <button
                  type="button"
                  onClick={previousTrack}
                  aria-label="Previous track"
                  title="Previous track"
                  className="w-11 h-11 rounded-full nm-btn-ghost flex items-center justify-center text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  title={isPlaying ? 'Pause' : 'Play'}
                  className="nm-btn-cta w-14 h-14 rounded-full text-black flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-black" />
                  ) : (
                    <Play className="w-6 h-6 fill-black translate-x-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="Next track"
                  title="Next track"
                  className="w-11 h-11 rounded-full nm-btn-ghost flex items-center justify-center text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>
            </div>
          </aside>

          {/* Dominant Scrollable Lyrics Column */}
          <section className="relative h-full min-h-0 min-w-0 overflow-hidden">
            <div
              ref={scrollRef}
              onWheel={handleManualScroll}
              onTouchMove={handleManualScroll}
              className="relative h-full w-full overflow-y-auto overscroll-contain lyrics-scroll-mask px-1 sm:px-2 lg:pr-6"
            >
              {loading ? (
                <LyricsFetchingVisualizer palette={bannerPalette} />
              ) : !lyricsData ? (
                <div className="flex flex-col items-start lg:items-start justify-center h-full max-w-md mx-auto lg:mx-0 space-y-5 lyrics-reveal">
                  <AlertCircle className="w-9 h-9 text-white/45" />
                  <div className="space-y-2">
                    <h3 className="text-2xl font-bold text-white tracking-tight">Lyrics unavailable</h3>
                    <p className="text-sm text-white/65 leading-relaxed">
                      No lyrics were found for “{currentTrack.title}”.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadLyrics(true)}
                    className="nm-btn-glass inline-flex items-center gap-2 px-4 h-11 rounded-xl border border-white/14 text-sm font-medium text-white cursor-pointer whitespace-nowrap"
                  >
                    <RotateCw className="w-4 h-4" />
                    <span>Try again</span>
                  </button>
                </div>
              ) : lyricsData.synced ? (
                <div
                  key={`flow-${currentTrack.id}`}
                  className="max-w-3xl mx-auto lg:mx-0 flex flex-col gap-5 sm:gap-6 lg:gap-7 py-[26vh] sm:py-[32vh] lyrics-reveal"
                >
                  {/* Intro breathing countdown */}
                  {implicitBreakSlots.has(-1) && (
                    <InstrumentalDots
                      active={activeState.isInstrumentalBreak && activeState.breakSlotIndex === -1}
                      dotRefs={activeDotRefs}
                      containerRef={
                        activeState.isInstrumentalBreak && activeState.breakSlotIndex === -1
                          ? (el) => {
                              activeAnchorRef.current = el;
                            }
                          : undefined
                      }
                    />
                  )}

                  {lyricsData.lines.map((line, idx) => {
                    const instrumental = isInstrumentalLine(line.text);
                    if (instrumental) {
                      // Avoid duplicate consecutive instrumental markers
                      if (idx > 0 && isInstrumentalLine(lyricsData.lines[idx - 1].text)) return null;
                      const isBreakActive =
                        activeState.isInstrumentalBreak && activeState.breakSlotIndex === idx;
                      return (
                        <InstrumentalDots
                          key={`inst-${idx}-${line.timeMs}`}
                          active={isBreakActive}
                          dotRefs={activeDotRefs}
                          containerRef={
                            isBreakActive
                              ? (el) => {
                                  activeAnchorRef.current = el;
                                }
                              : undefined
                          }
                        />
                      );
                    }

                    const isActive = idx === activeState.activeIndex;
                    const isBreakAfterThis =
                      activeState.isInstrumentalBreak && activeState.breakSlotIndex === idx;
                    const isActivelySinging = isActive && !isBreakAfterThis;
                    const isPast =
                      (activeState.activeIndex >= 0 && idx < activeState.activeIndex) ||
                      (isActive && isBreakAfterThis);
                    const dist =
                      activeState.activeIndex < 0 ? idx : Math.abs(idx - activeState.activeIndex);
                    const isNextUp =
                      !isActivelySinging && !isPast && activeState.activeIndex >= 0 && dist === 1;

                    const isSelected = selectMode && selectedIndices.includes(idx);
                    const selectionFull = selectMode && !isSelected && selectedIndices.length >= MAX_QUOTE_LINES;

                    // Expressive depth hierarchy without per-line software blur/drop-shadow flickering
                    let opacity = 1;
                    let scale = 1;

                    if (selectMode) {
                      opacity = isSelected ? 1 : selectionFull ? 0.34 : 0.62;
                      scale = 1;
                    } else if (isActivelySinging) {
                      opacity = 1;
                      scale = 1.02;
                    } else if (dist === 1) {
                      opacity = isPast ? 0.44 : 0.66;
                      scale = isNextUp ? 0.985 : 0.97;
                    } else if (dist === 2) {
                      opacity = isPast ? 0.32 : 0.48;
                      scale = 0.96;
                    } else if (dist === 3) {
                      opacity = isPast ? 0.23 : 0.35;
                      scale = 1;
                    } else {
                      opacity = isPast ? 0.18 : 0.28;
                      scale = 1;
                    }

                    // Keep the first couple of lines easy to read during an intro before singing begins
                    if (!selectMode && activeState.activeIndex < 0 && idx <= 2) {
                      opacity = idx === 0 ? 0.82 : idx === 1 ? 0.6 : 0.42;
                    }

                    return (
                      <React.Fragment key={`line-${idx}-${line.timeMs}`}>
                        <button
                          type="button"
                          ref={
                            isActivelySinging
                              ? (el) => {
                                  activeAnchorRef.current = el;
                                }
                              : undefined
                          }
                          disabled={selectionFull}
                          aria-pressed={selectMode ? isSelected : undefined}
                          aria-current={!selectMode && isActivelySinging ? 'true' : undefined}
                          onClick={(e) => {
                            if (selectMode) {
                              toggleSelectIndex(idx);
                            } else {
                              handleSeek(Math.max(0, (line.timeMs - offsetMs) / 1000));
                              e.currentTarget.blur();
                            }
                          }}
                          style={{
                            opacity,
                            transform: !selectMode && scale !== 1 ? `scale(${scale})` : undefined,
                          }}
                          className={`group/line lyrics-line-row w-full text-left origin-left flex items-start justify-between gap-4 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 ${
                            selectMode
                              ? `px-4 py-3 ${
                                  isSelected
                                    ? 'bg-white/[0.14] text-white'
                                    : selectionFull
                                    ? 'cursor-not-allowed text-white'
                                    : 'hover:bg-white/[0.06] cursor-pointer text-white'
                                }`
                              : isActivelySinging
                              ? 'lyrics-line-stage-active px-3.5 py-2 -mx-3.5 cursor-pointer text-white'
                              : 'py-0.5 cursor-pointer text-white'
                          } ${fontClass} ${getFlowLineSizeClass(prefs.textSize, prefs.fontStyle)}`}
                        >
                          {isActivelySinging && !selectMode && (
                            <span
                              aria-hidden="true"
                              className="w-[3px] self-stretch my-1.5 rounded-full shrink-0 lyrics-active-rail"
                              style={{
                                background: `linear-gradient(180deg, #ffffff 0%, ${bannerPalette.primary} 55%, ${bannerPalette.secondary} 100%)`,
                                boxShadow: `0 0 14px rgba(${bannerPalette.rgbPrimary}, 0.7)`,
                              }}
                            />
                          )}
                          <span
                            dir="auto"
                            className={`${
                              isActivelySinging && !selectMode && activeLyricAnim.category === '3d'
                                ? 'lyric-stage-3d '
                                : ''
                            }min-w-0 flex-1 break-words py-0.5`}
                          >
                            {isActivelySinging && !selectMode ? (
                              <span
                                key={`la-${idx}-${currentTrack.id}-${activeLyricAnim.id}`}
                                className={`inline-block w-full ${
                                  !effectiveReducedMotion && !activeLyricAnim.wordMode
                                    ? `lyric-anim-base ${activeLyricAnim.activeClass}`
                                    : ''
                                }`}
                              >
                                {renderWordSweepLine(line.text, true, `fl-${idx}-${activeLyricAnim.id}`)}
                              </span>
                            ) : (
                              line.text
                            )}
                          </span>

                          {selectMode ? (
                            <span
                              aria-hidden="true"
                              className={`mt-2 w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected ? 'border-transparent text-black' : 'border-white/30'
                              }`}
                              style={isSelected ? { backgroundColor: bannerPalette.primary } : undefined}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                          ) : (
                            <span
                              aria-hidden="true"
                              className="hidden sm:inline-block mt-2 text-xs font-mono font-medium tabular-nums text-white/60 opacity-0 group-hover/line:opacity-100 group-focus-visible/line:opacity-100 transition-opacity shrink-0"
                            >
                              {formatClockSeconds(Math.max(0, (line.timeMs - offsetMs) / 1000))}
                            </span>
                          )}
                        </button>

                        {/* Implicit interlude breathing dots when there is a long musical gap */}
                        {implicitBreakSlots.has(idx) && (
                          <InstrumentalDots
                            active={isBreakAfterThis}
                            dotRefs={activeDotRefs}
                            containerRef={
                              isBreakAfterThis
                                ? (el) => {
                                    activeAnchorRef.current = el;
                                  }
                                : undefined
                            }
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              ) : (
                /* Clean Unsynced Plain Lyrics (stanzas + optional quote card selection) */
                <div
                  key={`plain-${currentTrack.id}`}
                  className="max-w-2xl mx-auto lg:mx-0 flex flex-col gap-7 py-16 sm:py-24 lyrics-reveal"
                >
                  <p className="text-xs font-medium text-white/50">Unsynced lyrics</p>
                  {plainStanzas.map((stanza, sIdx) => {
                    const baseIndex = plainStanzas
                      .slice(0, sIdx)
                      .reduce((sum, st) => sum + st.length, 0);
                    return (
                      <div key={`stanza-${sIdx}`} className="flex flex-col gap-1.5">
                        {stanza.map((lineText, lIdx) => {
                          const flatIdx = baseIndex + lIdx;
                          if (!selectMode) {
                            return (
                              <p
                                key={flatIdx}
                                dir="auto"
                                className={`text-white/90 select-text ${
                                  prefs.fontStyle === 'serif' ? 'font-editorial-serif font-medium' : 'font-semibold'
                                } ${getPlainLineSizeClass(prefs.textSize)}`}
                              >
                                {lineText}
                              </p>
                            );
                          }
                          const isSelected = selectedIndices.includes(flatIdx);
                          const selectionFull = !isSelected && selectedIndices.length >= MAX_QUOTE_LINES;
                          return (
                            <button
                              key={flatIdx}
                              type="button"
                              disabled={selectionFull}
                              aria-pressed={isSelected}
                              onClick={() => toggleSelectIndex(flatIdx)}
                              className={`w-full text-left flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl transition-colors ${
                                isSelected
                                  ? 'bg-white/[0.14] text-white'
                                  : selectionFull
                                  ? 'text-white/30 cursor-not-allowed'
                                  : 'text-white/70 hover:text-white hover:bg-white/[0.06] cursor-pointer'
                              } ${
                                prefs.fontStyle === 'serif' ? 'font-editorial-serif font-medium' : 'font-semibold'
                              } ${getPlainLineSizeClass(prefs.textSize)}`}
                            >
                              <span dir="auto" className="min-w-0 flex-1">{lineText}</span>
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                                  isSelected ? 'border-transparent text-black' : 'border-white/30'
                                }`}
                                style={isSelected ? { backgroundColor: bannerPalette.primary } : undefined}
                              >
                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Floating Follow Sync button (appears only when manually scrolled away during synced playback) */}
            {lyricsData?.synced && userScrolledAway && !selectMode && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 sm:bottom-6 z-20 flex justify-center lg:justify-start">
                <button
                  type="button"
                  onClick={handleResyncScroll}
                  className="pointer-events-auto nm-btn-glass inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-white/18 bg-[#0c0d14]/92 text-xs font-semibold text-white shadow-xl whitespace-nowrap cursor-pointer nm-modal-enter"
                >
                  <LocateFixed className="w-3.5 h-3.5" style={{ color: bannerPalette.primary }} />
                  <span>Follow sync</span>
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Bottom Transport Dock: always shown on mobile, and shown on desktop in Focus cinema mode */}
      <footer
        className={`relative z-20 shrink-0 w-full ${
          isFocusMode ? '' : 'lg:hidden'
        } px-4 sm:px-8 pt-1 pb-[calc(0.85rem+env(safe-area-inset-bottom))]`}
      >
        <div className="max-w-xl mx-auto flex flex-col gap-2">
          <LyricsProgressSection
            trackDurationSeconds={currentTrack.durationSeconds}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            palette={bannerPalette}
            onSeek={handleSeek}
          />
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleToggleFav}
              aria-label={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              className="w-11 h-11 rounded-full nm-btn-ghost flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Heart
                className={`w-5 h-5 transition-colors ${
                  isFav ? 'fill-rose-500 text-rose-500' : 'text-white/70 hover:text-white'
                }`}
              />
            </button>

            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={previousTrack}
                aria-label="Previous track"
                className="w-11 h-11 rounded-full nm-btn-ghost flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="nm-btn-cta w-12 h-12 rounded-full text-black flex items-center justify-center cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-black" />
                ) : (
                  <Play className="w-5 h-5 fill-black translate-x-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={nextTrack}
                aria-label="Next track"
                className="w-11 h-11 rounded-full nm-btn-ghost flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            </div>

            <div className="w-11 h-11 shrink-0" aria-hidden="true" />
          </div>
        </div>
      </footer>

      {/* Lyric Quote Card Creator */}
      {showQuoteCard && selectedQuoteLines.length > 0 && (
        <LyricQuoteCardModal
          lines={selectedQuoteLines}
          title={currentTrack.title}
          artist={currentTrack.artist}
          artworkUrl={activeArtwork}
          palette={bannerPalette}
          initialFontStyle={prefs.fontStyle}
          onClose={() => {
            setShowQuoteCard(false);
            setSelectMode(false);
            setSelectedIndices([]);
            setUserScrolledAway(false);
          }}
        />
      )}
    </div>
  );
};
