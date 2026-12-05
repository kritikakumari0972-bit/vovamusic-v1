import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  AlertCircle,
  Download,
  ScrollText,
  Check,
  Copy,
  Play,
  Pause,
  RotateCw,
  LocateFixed,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { LyricsService } from '../../services/api/lyricsService';
import { LyricsData } from '../../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';

const CADENCE_WIDTHS = ['w-44', 'w-64', 'w-52', 'w-72', 'w-48', 'w-56'];

const LyricsFetchingVisualizer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let startTime = performance.now();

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

    const ribbons = [
      { freq: 0.022, amp: 13, speed: 1.45, phase: 0, width: 2.2, colorA: 'rgba(34, 211, 238, 0.72)', colorB: 'rgba(167, 139, 250, 0.72)' },
      { freq: 0.031, amp: 9, speed: -1.1, phase: 1.9, width: 1.5, colorA: 'rgba(167, 139, 250, 0.48)', colorB: 'rgba(244, 114, 182, 0.42)' },
      { freq: 0.016, amp: 7, speed: 0.85, phase: 3.4, width: 1.1, colorA: 'rgba(255, 255, 255, 0.22)', colorB: 'rgba(34, 211, 238, 0.35)' },
    ];

    const renderFrame = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w > 0 && h > 0) {
        ctx.clearRect(0, 0, w, h);
        const t = prefersReduced ? 0 : (now - startTime) * 0.001;
        const midY = h * 0.5;

        for (const r of ribbons) {
          const grad = ctx.createLinearGradient(0, 0, w, 0);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.22, r.colorA);
          grad.addColorStop(0.78, r.colorB);
          grad.addColorStop(1, 'rgba(255,255,255,0)');

          ctx.beginPath();
          const step = 3;
          for (let x = 0; x <= w; x += step) {
            const normX = x / w;
            // Smooth Hann-like envelope fades amplitude neatly at left & right edges
            const env = Math.sin(normX * Math.PI);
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
    <div className="flex flex-col items-center justify-center h-full px-4 py-8 space-y-7 select-none">
      {/* Continuous 60fps Harmonic Wave Ribbons */}
      <div className="w-64 sm:w-80 h-14 relative">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Staggered Breathing Lyric Verse Cadence */}
      <div className="w-full max-w-sm flex flex-col items-center space-y-3.5" aria-hidden="true">
        {CADENCE_WIDTHS.map((widthClass, idx) => (
          <div
            key={idx}
            style={{ animationDelay: `${idx * 160}ms` }}
            className={`${widthClass} max-w-full h-3 rounded-full bg-white/[0.07] overflow-hidden relative lyrics-cadence-bar`}
          >
            <div
              style={{ animationDelay: `${idx * 140}ms` }}
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent lyrics-shimmer-glint"
            />
          </div>
        ))}
      </div>

      <p className="text-xs font-medium tracking-wide text-neutral-400">
        Loading lyrics...
      </p>
    </div>
  );
};

export const LyricsModal: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    togglePlayPause,
    showLyricsModal,
    setShowLyricsModal,
    seekTo,
  } = usePlayer();
  const { currentTime, duration } = usePlayerTime();

  const [lyricsData, setLyricsData] = useState<LyricsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeLineIndex, setActiveLineIndex] = useState(-1);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [userScrolledAway, setUserScrolledAway] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const resumeAutoScrollTimeoutRef = useRef<number | null>(null);
  const loadedTrackIdRef = useRef<string | null>(null);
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

  const loadLyrics = useCallback((forceRefresh = false, signal?: AbortSignal) => {
    const meta = trackMetaRef.current;
    if (!meta.id) return;

    // Avoid flashing loading skeleton when re-opening lyrics for the same track
    const alreadyHaveTrack = loadedTrackIdRef.current === meta.id;
    if (forceRefresh || !alreadyHaveTrack) {
      setLoading(true);
      setLyricsData(null);
      setActiveLineIndex(-1);
    }
    setUserScrolledAway(false);

    LyricsService.getLyrics(meta.id, meta.title, meta.artist, meta.durationSeconds, {
      forceRefresh,
      signal,
    })
      .then((data) => {
        if (signal?.aborted) return;
        loadedTrackIdRef.current = meta.id;
        setLyricsData(data);
        setLoading(false);
      })
      .catch(() => {
        if (signal?.aborted) return;
        setLyricsData(null);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    setImgError(false);
    if (!showLyricsModal || !currentTrack) return;
    const controller = new AbortController();
    loadLyrics(false, controller.signal);
    return () => controller.abort();
  }, [showLyricsModal, currentTrack?.id, loadLyrics]);

  // Close cleanly with Escape
  useEffect(() => {
    if (!showLyricsModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLyricsModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLyricsModal, setShowLyricsModal]);

  useEffect(() => {
    return () => {
      if (resumeAutoScrollTimeoutRef.current) {
        window.clearTimeout(resumeAutoScrollTimeoutRef.current);
      }
    };
  }, []);

  const getPlainExportText = () => {
    if (!lyricsData) return '';
    if (lyricsData.plainLyrics) return lyricsData.plainLyrics;
    return lyricsData.lines.map((l) => l.text).join('\n');
  };

  const handleCopyLyrics = async () => {
    const text = getPlainExportText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLyrics(true);
      setTimeout(() => setCopiedLyrics(false), 2000);
    } catch {}
  };

  const handleDownloadLyrics = (format: 'lrc' | 'txt') => {
    if (!lyricsData || !currentTrack) return;

    let content = '';
    const cleanTitle = (currentTrack.title || 'lyrics').replace(/[/\\?%*:|"<>]/g, '_');
    const cleanArtist = (currentTrack.artist || '').replace(/[/\\?%*:|"<>]/g, '_');
    const filename = cleanArtist ? `${cleanArtist} - ${cleanTitle}.${format}` : `${cleanTitle}.${format}`;

    if (format === 'lrc' && lyricsData.synced && lyricsData.lines.length > 0) {
      content = lyricsData.lines
        .map((l) => {
          const ms = l.timeMs;
          const mins = Math.floor(ms / 60000);
          const secs = Math.floor((ms % 60000) / 1000);
          const cs = Math.floor((ms % 1000) / 10);
          return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}] ${l.text}`;
        })
        .join('\n');
    } else {
      content = getPlainExportText();
    }

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 2200);
  };

  const scrollActiveLineToCenter = useCallback((instant = false) => {
    const container = containerRef.current;
    const lineEl = activeLineRef.current;
    if (!container || !lineEl) return;

    const containerRect = container.getBoundingClientRect();
    const lineRect = lineEl.getBoundingClientRect();
    const offsetInsideScroll = lineRect.top - containerRect.top + container.scrollTop;
    const targetTop =
      offsetInsideScroll - container.clientHeight * 0.42 + lineRect.height * 0.5;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: instant ? 'auto' : 'smooth',
    });
  }, []);

  // Synchronize active line with playback position
  useEffect(() => {
    if (!lyricsData || !lyricsData.synced || lyricsData.lines.length === 0) return;

    const curMs = currentTime * 1000 + 80;
    let lo = 0;
    let hi = lyricsData.lines.length - 1;
    let currentIdx = -1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lyricsData.lines[mid].timeMs <= curMs) {
        currentIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (currentIdx !== activeLineIndex) {
      setActiveLineIndex(currentIdx);
    }
  }, [currentTime, lyricsData, activeLineIndex]);

  // Smoothly auto-center active line via rAF after React renders, without CSS reflow fighting scroll
  useEffect(() => {
    if (activeLineIndex < 0 || userScrolledAway) return;
    const raf = requestAnimationFrame(() => scrollActiveLineToCenter(false));
    return () => cancelAnimationFrame(raf);
  }, [activeLineIndex, userScrolledAway, scrollActiveLineToCenter]);

  const handleManualScroll = () => {
    if (!lyricsData?.synced) return;
    setUserScrolledAway(true);
    if (resumeAutoScrollTimeoutRef.current) {
      window.clearTimeout(resumeAutoScrollTimeoutRef.current);
    }
    resumeAutoScrollTimeoutRef.current = window.setTimeout(() => {
      setUserScrolledAway(false);
    }, 6500);
  };

  const handleResyncScroll = () => {
    if (resumeAutoScrollTimeoutRef.current) {
      window.clearTimeout(resumeAutoScrollTimeoutRef.current);
    }
    setUserScrolledAway(false);
    scrollActiveLineToCenter(false);
  };

  const formatTime = (seconds: number) => {
    if (!isFinite(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!showLyricsModal || !currentTrack) return null;

  const activeArtwork = imgError
    ? generateDistinctiveArtworkUrl(currentTrack.title, currentTrack.artist)
    : getTrackArtwork(currentTrack);

  const effectiveDuration =
    duration > 0 && isFinite(duration)
      ? duration
      : currentTrack.durationSeconds > 0
      ? currentTrack.durationSeconds
      : 180;
  const progressPct = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  return (
    <div
      onClick={() => setShowLyricsModal(false)}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/84 p-3 sm:p-5 select-none full-player-reveal"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl h-[84vh] rounded-3xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Lightweight Ambient Color Backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div
            className="absolute inset-0 opacity-35"
            style={{
              background:
                'radial-gradient(ellipse at 24% 18%, var(--nm-accent-glow), transparent 58%), radial-gradient(ellipse at 78% 82%, var(--nm-secondary-glow), transparent 56%)',
            }}
          />
        </div>

        {/* Clean Session Header */}
        <div className="relative z-10 px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 bg-black/25 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={activeArtwork}
              alt={currentTrack.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/10 bg-neutral-900"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">{currentTrack.title}</h3>
              <p className="text-xs text-neutral-400 truncate">{currentTrack.artist}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {lyricsData && (
              <>
                <button
                  type="button"
                  onClick={handleCopyLyrics}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-neutral-200 hover:text-white text-xs font-medium transition whitespace-nowrap cursor-pointer"
                  title="Copy lyrics"
                >
                  {copiedLyrics ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{copiedLyrics ? 'Copied' : 'Copy'}</span>
                </button>

                <div className="flex items-center gap-1 bg-white/[0.05] rounded-xl p-1 border border-white/10">
                  {lyricsData.synced && (
                    <button
                      type="button"
                      onClick={() => handleDownloadLyrics('lrc')}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 text-neutral-200 hover:text-white text-xs font-semibold transition cursor-pointer"
                      title="Download timed .LRC file"
                    >
                      {downloadSuccess ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>.LRC</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadLyrics('txt')}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white text-xs font-semibold transition cursor-pointer"
                    title="Download plain .TXT lyrics"
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    <span>.TXT</span>
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowLyricsModal(false)}
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-300 hover:text-white transition cursor-pointer"
              title="Close (Esc)"
              aria-label="Close lyrics"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Lyrics Canvas */}
        <div
          ref={containerRef}
          onWheel={handleManualScroll}
          onTouchMove={handleManualScroll}
          className="relative z-10 flex-1 overflow-y-auto overscroll-contain px-6 sm:px-10 py-10"
        >
          {loading ? (
            <LyricsFetchingVisualizer />
          ) : !lyricsData ? (
            <div className="flex flex-col items-center justify-center h-full text-center text-neutral-400 space-y-4 max-w-sm mx-auto lyrics-reveal">
              <AlertCircle className="w-9 h-9 text-neutral-500" />
              <div className="space-y-1.5">
                <h4 className="font-bold text-white text-base">Lyrics Unavailable</h4>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  No lyrics were found for "{currentTrack.title}".
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadLyrics(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-medium text-white transition cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            </div>
          ) : lyricsData.synced ? (
            <div className="max-w-xl mx-auto flex flex-col items-center text-center space-y-3.5 py-14 lyrics-reveal">
              {lyricsData.lines.map((line, idx) => {
                const isActive = idx === activeLineIndex;
                const isPast = activeLineIndex >= 0 && idx < activeLineIndex;
                return (
                  <button
                    key={`${idx}-${line.timeMs}`}
                    type="button"
                    ref={isActive ? activeLineRef : null}
                    onClick={() => {
                      seekTo(line.timeMs / 1000);
                      setUserScrolledAway(false);
                    }}
                    title="Jump to this line"
                    className={`w-full text-center cursor-pointer transition-[transform,color,opacity,background-color] duration-200 ease-out transform-gpu origin-center rounded-2xl px-4 py-2 text-lg sm:text-xl font-bold leading-relaxed select-text ${
                      isActive
                        ? 'text-white opacity-100 scale-[1.04] bg-white/[0.07]'
                        : isPast
                        ? 'text-white/40 hover:text-white/80 opacity-80 scale-100'
                        : 'text-white/60 hover:text-white/95 opacity-90 scale-100'
                    }`}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="max-w-lg mx-auto text-center whitespace-pre-line text-base sm:text-lg text-neutral-200 leading-loose font-medium py-4 select-text lyrics-reveal">
              {lyricsData.plainLyrics}
            </div>
          )}
        </div>

        {/* Clean Session Transport Bar (No Watermark) */}
        <div className="relative z-10 px-4 sm:px-6 py-3 bg-black/35 border-t border-white/10 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={togglePlayPause}
            className="w-9 h-9 rounded-full bg-white text-black hover:bg-neutral-200 flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
            title={isPlaying ? 'Pause' : 'Play'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-black" />
            ) : (
              <Play className="w-4 h-4 fill-black translate-x-0.5" />
            )}
          </button>

          <div className="flex-1 flex items-center gap-2.5 min-w-0">
            <span className="text-[11px] font-mono tabular-nums text-neutral-400 w-9 text-right shrink-0">
              {formatTime(currentTime)}
            </span>
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                seekTo(pct * effectiveDuration);
                setUserScrolledAway(false);
              }}
              role="slider"
              aria-label="Track progress"
              aria-valuemin={0}
              aria-valuemax={Math.round(effectiveDuration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') seekTo(Math.min(effectiveDuration, currentTime + 5));
                if (e.key === 'ArrowLeft') seekTo(Math.max(0, currentTime - 5));
              }}
              className="relative flex-1 h-4 flex items-center cursor-pointer group"
            >
              <div className="w-full h-1.5 rounded-full bg-white/15 group-hover:h-2 transition-all overflow-hidden">
                <div
                  className="h-full bg-white/85 rounded-full transition-[width] duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-neutral-400 w-9 shrink-0">
              {formatTime(effectiveDuration)}
            </span>
          </div>

          {lyricsData?.synced && userScrolledAway && (
            <button
              type="button"
              onClick={handleResyncScroll}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5 text-cyan-300" />
              <span>Follow sync</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
