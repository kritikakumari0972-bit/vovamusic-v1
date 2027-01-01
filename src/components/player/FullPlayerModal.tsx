import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Shuffle,
  Repeat,
  Heart,
  Film,
  Download,
  ListPlus,
  ListMusic,
  Volume2,
  VolumeX,
  Check,
  Image as ImageIcon,
  Loader2,
  Moon,
  Maximize2,
  Minimize2,
  Share2,
  Trash2,
  ExternalLink,
  Upload,
  ChevronUp,
  ChevronDown,
  ListStart,
  Plus,
  RefreshCw,
  Disc3,
  Sun,
  SlidersHorizontal,
  Music,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { audioEqualizerEngine } from '../../services/player/audioEqualizerEngine';
import { dbService } from '../../services/storage/indexedDbService';
import { getTrackArtwork } from '../../utils/artworkHelper';
import { TrackArtworkImage } from '../common/TrackArtworkImage';
import { AddToPlaylistModal } from '../track/AddToPlaylistModal';
import { SleepTimerModal } from './SleepTimerModal';
import { WavyProgressBar } from './WavyProgressBar';
import { RealYouTubeVideoPlayer } from './RealYouTubeVideoPlayer';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { LiveBeatVisualizer } from '../common/LiveBeatVisualizer';
import { VisualizerEngine } from './VisualizerEngine';
import { usePlayerCustomization } from '../../hooks/usePlayerCustomization';
import { VISUALIZER_MODES } from '../../services/player/visualizerConfig';
import { classifyGestureSwipe } from '../../services/player/gestureEngine';
import { resolveApiUrl } from '../../utils/apiBase';
import { useTrackBannerPalette } from '../../hooks/useTrackBannerPalette';
import { SONG_ENDING_TRANSITION_MS } from '../../services/player/trackTransition';
import { computeFlowOffsets } from '../../services/player/flowingBarMath';
import { shareTextNativeOrClipboard } from '../../utils/nativeSaveFile';
import { isSafeMediaOrLinkUrl, isValidYouTubeVideoId } from '../../utils/officialVideoMatcher';
import { SmoothVolumeSlider } from './SmoothVolumeSlider';
import { useResilientArtwork } from '../../hooks/useResilientArtwork';
import { AmbientBlurredBackdrop } from './AmbientBlurredBackdrop';

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5];

function formatPlayerClock(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const FullPlayerTimeBridge: React.FC<{ currentTimeRef: React.MutableRefObject<number> }> = React.memo(
  ({ currentTimeRef }) => {
    const { currentTime } = usePlayerTime();
    currentTimeRef.current = currentTime;
    return null;
  }
);

interface FullPlayerProgressSectionProps {
  trackDurationSeconds?: number;
  isPlaying: boolean;
  playbackSpeed: number;
  palette: ReturnType<typeof useTrackBannerPalette>;
  styleMode: ReturnType<typeof usePlayerCustomization>['customization']['seekBarStyle'];
  onSeek: (seconds: number) => void;
}

const FullPlayerProgressSection: React.FC<FullPlayerProgressSectionProps> = React.memo(
  ({ trackDurationSeconds, isPlaying, playbackSpeed, palette, styleMode, onSeek }) => {
    const { currentTime, duration } = usePlayerTime();
    const effectiveDuration =
      duration > 0 && isFinite(duration)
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
        styleMode={styleMode}
        onSeek={onSeek}
        formatTime={formatPlayerClock}
      />
    );
  }
);

export const FullPlayerModal: React.FC<{ isClosing?: boolean; isOccluded?: boolean }> = ({
  isClosing = false,
  isOccluded = false,
}) => {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    isVideoResolving,
    volume,
    isMuted,
    repeatMode,
    isShuffled,
    queue,
    queueIndex,
    activeVideoId,
    showFullPlayer,
    inPlayerVideoMode,
    setInPlayerVideoMode,
    suspendAudioForVideo,
    registerVideoController,
    handleExternalVideoEnded,
    setIsPlaying,
    setIsBuffering,
    setCurrentTime,
    setDuration,
    togglePlayPause,
    seekTo,
    seekBy,
    setVolumeLevel,
    setVolumeImmediate,
    toggleMute,
    nextTrack,
    previousTrack,
    playTrack,
    playQueueIndex,
    removeFromQueue,
    addToQueue,
    playNext,
    moveQueueItem,
    clearQueue,
    refreshUserInterestUpcoming,
    toggleShuffle,
    cycleRepeatMode,
    setShowFullPlayer,
    setShowLyricsModal,
    setShowEqualizerModal,
    eqEnabled,
    eqPreset,
    downloadTrack,
    downloadVideo,
    downloadProgressMap,
    sleepTimerRemaining,
    playbackSpeed,
    setPlaybackSpeed,
    userInterestCluster,
    userInterestUpcoming,
    isOfflinePlayback,
    trackTransitionPhase,
    trackTransitionSeq,
  } = usePlayer();
  const { customization, visualizerConfig, updateVisualizerConfig } =
    usePlayerCustomization();

  const [isFav, setIsFav] = useState(false);
  const [showAddToPlaylist, setShowAddToPlaylist] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [showUpNextPanel, setShowUpNextPanel] = useState(false);
  const [artworkOverrideUrl, setArtworkOverrideUrl] = useState<string | null>(null);
  const [outgoingTrackVisual, setOutgoingTrackVisual] = useState<{
    key: string;
    artwork: string;
    title: string;
    primary: string;
    secondary: string;
  } | null>(null);
  const prevTrackVisualRef = useRef<{
    id: string;
    artwork: string;
    title: string;
    primary: string;
    secondary: string;
  } | null>(null);
  const [brightnessPct, setBrightnessPct] = useState<number>(100);
  const [gestureHud, setGestureHud] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [isCinemaMode, setIsCinemaMode] = useState(false);
  const [dismissedVideoNoticeFor, setDismissedVideoNoticeFor] = useState<string | null>(null);
  const [showCookiesInput, setShowCookiesInput] = useState(false);
  const [cookiesText, setCookiesText] = useState('');
  const [cookiesSaving, setCookiesSaving] = useState(false);
  const [cookiesError, setCookiesError] = useState<string | null>(null);
  const {
    src: resilientArtworkSrc,
    hasError: artworkFailed,
    handleError: handleArtworkError,
  } = useResilientArtwork(currentTrack, artworkOverrideUrl);
  const bannerPalette = useTrackBannerPalette(currentTrack, artworkFailed);

  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const currentTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  const gestureStartRef = useRef<{ x: number; y: number; ts: number; width: number } | null>(null);
  const lastArtworkTapRef = useRef<number>(0);
  const gestureHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const artworkFrameRef = useRef<HTMLDivElement | null>(null);
  const tiltRafRef = useRef<number>(0);

  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed;

  useEffect(() => {
    return () => {
      if (tiltRafRef.current) cancelAnimationFrame(tiltRafRef.current);
    };
  }, []);

  const flashGestureHud = (label: string) => {
    setGestureHud(label);
    if (gestureHudTimerRef.current) clearTimeout(gestureHudTimerRef.current);
    gestureHudTimerRef.current = setTimeout(() => setGestureHud(null), 1300);
  };

  useEffect(() => {
    setArtworkOverrideUrl(null);
    setShowCookiesInput(false);
    setCookiesError(null);
    let cancelled = false;
    const syncFavorite = () => {
      if (currentTrack) {
        dbService.isFavorite(currentTrack.id).then((fav) => {
          if (!cancelled) setIsFav(fav);
        });
      } else {
        setIsFav(false);
      }
    };

    syncFavorite();

    const handleFavChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!currentTrack) return;
      if (detail?.cleared) {
        if (!cancelled) setIsFav(false);
        return;
      }
      if (!detail?.trackId || detail.trackId === currentTrack.id) {
        syncFavorite();
      }
    };

    window.addEventListener('novamusic:favorites-changed', handleFavChanged);
    const handleArtworkOverride = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.trackId === currentTrack?.id && detail?.artworkUrl) {
        setArtworkOverrideUrl(detail.artworkUrl);
      }
    };
    window.addEventListener('novamusic:artwork-updated', handleArtworkOverride);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', handleFavChanged);
      window.removeEventListener('novamusic:artwork-updated', handleArtworkOverride);
    };
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artist]);

  useEffect(() => {
    if (!currentTrack) {
      prevTrackVisualRef.current = null;
      return;
    }
    const nextSnapshot = {
      id: currentTrack.id,
      artwork: getTrackArtwork(currentTrack),
      title: currentTrack.title,
      primary: bannerPalette.primary,
      secondary: bannerPalette.secondary,
    };
    const prev = prevTrackVisualRef.current;
    if (prev && prev.id !== currentTrack.id) {
      setOutgoingTrackVisual({
        key: `${prev.id}-${trackTransitionSeq}`,
        artwork: prev.artwork,
        title: prev.title,
        primary: prev.primary,
        secondary: prev.secondary,
      });
      const timer = setTimeout(() => {
        setOutgoingTrackVisual(null);
      }, SONG_ENDING_TRANSITION_MS);
      prevTrackVisualRef.current = nextSnapshot;
      return () => clearTimeout(timer);
    }
    prevTrackVisualRef.current = nextSnapshot;
  }, [currentTrack?.id, trackTransitionSeq]);

  const handleToggleFav = async () => {
    if (!currentTrack) return;
    const next = await dbService.toggleFavorite(currentTrack);
    setIsFav(next);
  };

  const handleShareTrack = async () => {
    if (!currentTrack) return;
    const text = `${currentTrack.title} by ${currentTrack.artist}`;
    const result = await shareTextNativeOrClipboard(currentTrack.title, `${text} — ${window.location.origin}`);
    if (result !== 'none') {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.findIndex((s) => Math.abs(s - playbackSpeed) < 0.05);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackSpeed(next);
  };

  // Ensure minimizing full player cleanly hands playback back to master <audio> if Video Mode was active
  useEffect(() => {
    if (!showFullPlayer && inPlayerVideoMode) {
      setInPlayerVideoMode(false);
    }
  }, [showFullPlayer, inPlayerVideoMode, setInPlayerVideoMode]);

  const handleSeek = (seconds: number) => {
    seekTo(seconds);
  };

  const handleSeekBy = (delta: number) => {
    seekBy(delta);
  };

  const handleTogglePlayPause = () => {
    togglePlayPause();
  };

  const rawYoutubeId = activeVideoId || currentTrack?.youtubeVideoId || '';
  const resolvedYoutubeId = isValidYouTubeVideoId(rawYoutubeId) ? rawYoutubeId.trim() : null;
  const hasNativeVideo = Boolean(
    currentTrack?.videoUrl &&
      isSafeMediaOrLinkUrl(currentTrack.videoUrl) &&
      (currentTrack.videoUrl.startsWith('blob:') ||
        (/\.mp4(\?|$)/i.test(currentTrack.videoUrl) && !currentTrack.videoUrl.includes('/api/stream/video')))
  );

  // When playing a local blob MP4 or direct MP4 video in Video Mode, suspend <audio> and let <video> own sound + timeline
  useEffect(() => {
    if (!showFullPlayer || !inPlayerVideoMode || !hasNativeVideo || !currentTrack) return;
    const vid = nativeVideoRef.current;
    if (!vid) return;

    const mountedTrackId = currentTrack.id;
    suspendAudioForVideo(true, undefined, mountedTrackId);
    let lastVidTime = currentTimeRef.current || 0;

    registerVideoController({
      play: () => {
        vid.play().catch(() => {});
      },
      pause: () => {
        vid.pause();
      },
      seekTo: (sec: number) => {
        try {
          vid.currentTime = Math.max(0, sec);
          lastVidTime = Math.max(0, sec);
        } catch {}
      },
      getCurrentTime: () => vid.currentTime || lastVidTime,
      getDuration: () => (isFinite(vid.duration) ? vid.duration : 0),
      setVolume: (vol: number, muted: boolean) => {
        vid.muted = muted;
        vid.volume = muted ? 0 : Math.max(0, Math.min(1, vol));
      },
      setPlaybackRate: (spd: number) => {
        vid.playbackRate = spd;
      },
    });

    const disableNativeTextTracks = () => {
      try {
        for (let i = 0; i < vid.textTracks.length; i++) {
          vid.textTracks[i].mode = 'disabled';
        }
      } catch {}
    };
    disableNativeTextTracks();
    try {
      vid.textTracks.addEventListener?.('addtrack', disableNativeTextTracks);
    } catch {}

    vid.muted = isMuted;
    vid.volume = isMuted ? 0 : volume;
    vid.playbackRate = playbackSpeed;

    return () => {
      try {
        vid.textTracks.removeEventListener?.('addtrack', disableNativeTextTracks);
      } catch {}
      try {
        if (isFinite(vid.currentTime)) lastVidTime = vid.currentTime;
      } catch {}
      registerVideoController(null);
      suspendAudioForVideo(false, lastVidTime, mountedTrackId);
    };
  }, [showFullPlayer, inPlayerVideoMode, hasNativeVideo, currentTrack?.id, suspendAudioForVideo, registerVideoController]);

  useEffect(() => {
    if (!showFullPlayer || !inPlayerVideoMode || !hasNativeVideo || !nativeVideoRef.current) return;
    nativeVideoRef.current.muted = isMuted;
    nativeVideoRef.current.volume = isMuted ? 0 : volume;
    nativeVideoRef.current.playbackRate = playbackSpeed;
  }, [volume, isMuted, playbackSpeed, showFullPlayer, inPlayerVideoMode, hasNativeVideo]);

  const handleSaveCookiesAndRetry = async () => {
    if (!currentTrack) return;
    const trimmed = cookiesText.trim();
    if (!trimmed) {
      setCookiesError('Please paste Netscape cookies.txt content or upload a cookies.txt file.');
      return;
    }
    setCookiesSaving(true);
    setCookiesError(null);
    try {
      const res = await fetch('/api/youtube/cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookiesTxt: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setCookiesError(data?.error || 'Invalid cookies.txt format.');
        return;
      }
      setShowCookiesInput(false);
      setDismissedVideoNoticeFor(null);
      downloadVideo(currentTrack, resolvedYoutubeId || undefined);
    } catch {
      setCookiesError('Failed to upload YouTube cookies.');
    } finally {
      setCookiesSaving(false);
    }
  };

  if ((!showFullPlayer && !isClosing) || !currentTrack) return null;

  const effectiveVolume = isMuted ? 0 : volume;
  const downloadState = downloadProgressMap[currentTrack.id];
  const videoDownloadState = downloadProgressMap[`video-${currentTrack.id}`];
  const activeArtwork = resilientArtworkSrc;

  const layout = customization.playerLayout;
  const isAmoled = layout === 'amoled' || customization.amoledPureBlack;
  const isGlass = layout === 'glass';
  const isMinimal = layout === 'minimal';
  const isCompact = layout === 'compact';
  const isVisualizerLayout = layout === 'visualizer_focused';
  const isFullscreenLayout = layout === 'fullscreen';
  const effectiveArtworkStyle =
    layout === 'vinyl' ? 'vinyl' : customization.artworkStyle;
  const seekStep = customization.gestures.seekStepSeconds || 10;

  const queueStartIndex = queueIndex >= 0 ? queueIndex + 1 : 0;
  const upcomingInQueue = queue.slice(queueStartIndex);
  const fullPlayerStyle = {
    '--nm-song-primary': bannerPalette.primary,
    '--nm-song-secondary': bannerPalette.secondary,
    '--nm-song-tertiary': bannerPalette.tertiary,
    '--nm-song-glow': bannerPalette.glowStrong,
    '--nm-song-glow-soft': bannerPalette.glowSoft,
  } as React.CSSProperties;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || isOccluded) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"], [role="slider"], [role="switch"], [role="tab"]')) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    gestureStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ts: performance.now(),
      width: rect.width || 360,
    };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = gestureStartRef.current;
    gestureStartRef.current = null;
    if (!start) return;
    const deltaX = e.clientX - start.x;
    const deltaY = e.clientY - start.y;
    const elapsedMs = performance.now() - start.ts;
    const startXRatio = start.x / Math.max(1, start.width);
    const outcome = classifyGestureSwipe(
      { deltaX, deltaY, elapsedMs, startXRatio },
      customization.gestures
    );

    if (outcome.action === 'next_track') {
      flashGestureHud('Next Track');
      nextTrack();
    } else if (outcome.action === 'previous_track') {
      flashGestureHud('Previous Track');
      previousTrack();
    } else if (outcome.action === 'open_queue') {
      flashGestureHud('Queue Opened');
      setShowUpNextPanel(true);
    } else if (outcome.action === 'minimize_player') {
      if (inPlayerVideoMode) setInPlayerVideoMode(false);
      setShowFullPlayer(false);
    } else if (outcome.action === 'volume_delta' && typeof outcome.value === 'number') {
      const nextV = Math.max(0, Math.min(1, volume + outcome.value));
      setVolumeLevel(nextV);
      flashGestureHud(`Volume ${Math.round(nextV * 100)}%`);
    } else if (outcome.action === 'brightness_delta' && typeof outcome.value === 'number') {
      const nextB = Math.max(45, Math.min(130, Math.round(brightnessPct + outcome.value * 70)));
      setBrightnessPct(nextB);
      flashGestureHud(`Brightness ${nextB}%`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full music player"
      data-banner-primary={bannerPalette.primary}
      data-banner-secondary={bannerPalette.secondary}
      data-player-layout={layout}
      data-transition-phase={trackTransitionPhase}
      style={fullPlayerStyle}
      onPointerDown={handleStagePointerDown}
      onPointerUp={handleStagePointerUp}
      className={`nm-keep-dark fixed inset-0 z-50 ${
        isAmoled ? 'bg-black' : 'bg-[#05060d]'
      } ${isOccluded ? 'nm-app-occluded pointer-events-none' : ''} select-none overflow-hidden ${isClosing ? 'nm-player-exit' : 'nm-player-enter'}`}
    >
      <FullPlayerTimeBridge currentTimeRef={currentTimeRef} />
      {/* Deeply Diffused Liquid-Bokeh Backdrop (Never exposes raw cover image pixels, zero desktop flicker) */}
      {!isAmoled && (
        <AmbientBlurredBackdrop
          artworkUrl={activeArtwork}
          palette={bannerPalette}
          blurIntensity={customization.blurIntensity}
          isPlaying={isPlaying}
          paused={isOccluded}
          reduceAnimations={customization.reduceAnimations}
          variant="player"
        />
      )}

      {brightnessPct < 100 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[72] bg-black"
          style={{ opacity: Math.min(0.6, Math.max(0, (100 - brightnessPct) / 100)) }}
        />
      )}

      {isFullscreenLayout && !inPlayerVideoMode && !isOccluded && (
        <div className="pointer-events-none fixed inset-0 z-[2] opacity-55">
          <VisualizerEngine
            isPlaying={isPlaying}
            isVideoMode={inPlayerVideoMode}
            palette={bannerPalette}
            modeOverride={visualizerConfig.mode}
            heightClass="h-full"
            className="border-none rounded-none bg-transparent"
            showStatusBadge={false}
          />
        </div>
      )}

      {/* Gesture HUD Feedback Toast */}
      {gestureHud && (
        <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-[75] px-3.5 py-1.5 rounded-xl bg-black/85 border border-cyan-400/35 text-xs font-semibold text-white shadow-2xl flex items-center gap-1.5">
          {gestureHud.startsWith('Brightness') && <Sun className="w-3.5 h-3.5 text-amber-300" />}
          <span>{gestureHud}</span>
        </div>
      )}

      {/* Interactive Scrollable Foreground Content */}
      <div className="nm-scroll-region relative z-10 flex flex-col justify-between w-full h-full pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] sm:p-6 md:p-8 overflow-y-auto overscroll-contain">
      {/* Balanced Top Header */}
      <div className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[1fr_auto_1fr] items-center gap-2 w-full max-w-6xl mx-auto">
        <div className="flex items-center justify-self-start">
          <button
            type="button"
            onClick={() => {
              if (inPlayerVideoMode) setInPlayerVideoMode(false);
              setShowFullPlayer(false);
            }}
            className="nm-btn-glass w-9 h-9 flex items-center justify-center rounded-xl border border-white/12 text-neutral-300 hover:text-white cursor-pointer"
            title="Minimize player (Esc)"
            aria-label="Minimize player"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Center Media Switcher: Artwork | Video + Lyrics */}
        <div className="flex items-center justify-center justify-self-center gap-1.5 sm:gap-2">
          <div className="h-9 flex items-center p-1 rounded-xl bg-white/5 border border-white/10">
            <button
              type="button"
              onClick={() => setInPlayerVideoMode(false)}
              className={`h-7 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                !inPlayerVideoMode
                  ? 'nm-btn-cta text-black shadow-sm'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Artwork</span>
            </button>
            <button
              type="button"
              onClick={() => setInPlayerVideoMode(true)}
              className={`h-7 flex items-center gap-1.5 px-2.5 sm:px-3 rounded-lg text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                inPlayerVideoMode ? 'nm-btn-accent bg-cyan-400 text-black shadow-sm' : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowLyricsModal(true)}
            className="nm-btn-glass h-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-neutral-200 hover:text-white border border-white/12 text-xs font-semibold whitespace-nowrap cursor-pointer"
            title="Lyrics"
            aria-label="Lyrics"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="w-4 h-4 text-cyan-300 shrink-0"
              aria-hidden="true"
            >
              <path
                d="M4 7h9M4 12h6.5M4 17h8"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M16.5 15.5V7.75l4-1.25v7.25"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="14.75" cy="16" r="2" fill="currentColor" />
              <circle cx="18.75" cy="14.25" r="1.75" fill="currentColor" />
            </svg>
            <span className="hidden sm:inline">Lyrics</span>
          </button>
        </div>

        {/* Right Header Actions: Up Next & Add to Playlist */}
        <div className="flex items-center justify-end justify-self-end gap-1.5 sm:gap-2 relative">
          <button
            type="button"
            onClick={() => setShowUpNextPanel((p) => !p)}
            className={`h-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-semibold transition border whitespace-nowrap cursor-pointer ${
              showUpNextPanel
                ? 'nm-btn-cta text-black border-white'
                : 'nm-btn-glass text-neutral-200 border-white/12'
            }`}
            title="Toggle Up Next Queue"
            aria-label="Toggle Up Next Queue"
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Up Next</span>
            <span className="text-[11px] font-mono tabular-nums opacity-75">
              {upcomingInQueue.length + userInterestUpcoming.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddToPlaylist(true)}
            className="nm-btn-glass w-9 h-9 flex items-center justify-center rounded-xl border border-white/12 text-neutral-300 hover:text-white cursor-pointer"
            title="Add to playlist"
            aria-label="Add to playlist"
          >
            <ListPlus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content Area: Stage + Optional Up Next Side Panel */}
      <div
        className={`w-full max-w-6xl mx-auto my-auto py-4 grid gap-8 items-center ${
          showUpNextPanel ? 'grid-cols-1 lg:grid-cols-[1fr_340px]' : 'grid-cols-1'
        }`}
      >
        {/* Left/Center Player Stage */}
        <div
          className={`flex flex-col items-center justify-center w-full ${
            isCinemaMode ? 'max-w-5xl' : 'max-w-2xl'
          } mx-auto transition-[max-width] duration-300`}
        >
          {inPlayerVideoMode ? (
            <div
              style={{
                '--nm-neon-border-width': '2px',
                boxShadow: isPlaying
                  ? `0 24px 60px rgba(0, 0, 0, 0.72), 0 0 34px ${bannerPalette.glowStrong}`
                  : `0 20px 50px rgba(0, 0, 0, 0.6), 0 0 14px ${bannerPalette.glowSoft}`,
              } as React.CSSProperties}
              className={`nm-banner-neon-border ${
                isPlaying ? 'nm-banner-neon-border-active' : 'nm-banner-neon-border-paused'
              } w-full aspect-[16/9] ${
                isCinemaMode ? 'max-h-[62vh]' : 'max-h-[46vh] sm:max-h-[52vh]'
              } rounded-2xl overflow-hidden bg-black relative flex items-center justify-center transition-[max-height] duration-300`}
            >
              <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
                {videoDownloadState?.status === 'completed' && isSafeMediaOrLinkUrl(videoDownloadState.blobUrl || videoDownloadState.downloadUrl) ? (
                  <a
                    href={(videoDownloadState.blobUrl || videoDownloadState.downloadUrl)!}
                    download={videoDownloadState.filename || `${currentTrack.title} (Official Video).mp4`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/35 text-xs font-semibold transition cursor-pointer"
                    title="Save Official Music Video MP4 to device"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="hidden sm:inline">Save .mp4</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDismissedVideoNoticeFor(null);
                      downloadVideo(currentTrack, resolvedYoutubeId || undefined);
                    }}
                    disabled={videoDownloadState?.status === 'downloading'}
                    className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-black/75 hover:bg-black/95 text-white border border-white/15 text-xs font-semibold transition disabled:opacity-70 cursor-pointer"
                    title="Download Official Music Video MP4"
                  >
                    {videoDownloadState?.status === 'downloading' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                        <span className="font-mono tabular-nums">{videoDownloadState.progressPercent}%</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 text-cyan-300" />
                        <span className="hidden sm:inline">Save MP4</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsCinemaMode(!isCinemaMode);
                  }}
                  className="p-2 rounded-xl bg-black/75 hover:bg-black/95 text-white border border-white/15 transition cursor-pointer"
                  title={isCinemaMode ? 'Exit Cinema Mode' : 'Cinema Mode'}
                >
                  {isCinemaMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>

              {hasNativeVideo ? (
                <div className="w-full h-full relative overflow-hidden rounded-2xl bg-black flex items-center justify-center">
                  <video
                    ref={nativeVideoRef}
                    key={currentTrack.videoUrl}
                    src={resolveApiUrl(currentTrack.videoUrl || '')}
                    autoPlay={isPlaying}
                    muted={isMuted}
                    controls={false}
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    playsInline
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
                      try {
                        for (let i = 0; i < vid.textTracks.length; i++) {
                          vid.textTracks[i].mode = 'disabled';
                        }
                      } catch {}
                      vid.playbackRate = playbackSpeedRef.current;
                      vid.muted = isMuted;
                      vid.volume = isMuted ? 0 : volume;
                      if (isFinite(vid.duration) && vid.duration > 0) {
                        setDuration(vid.duration);
                      }
                      if (currentTimeRef.current > 0.5) {
                        try {
                          vid.currentTime = currentTimeRef.current;
                        } catch {}
                      }
                      if (isPlayingRef.current) {
                        vid.play().catch(() => {});
                      } else {
                        vid.pause();
                      }
                    }}
                    onTimeUpdate={(e) => {
                      setCurrentTime(e.currentTarget.currentTime);
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onWaiting={() => setIsBuffering(true)}
                    onPlaying={() => {
                      setIsBuffering(false);
                      setIsPlaying(true);
                    }}
                    onEnded={() => handleExternalVideoEnded()}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                  <div
                    onClick={handleTogglePlayPause}
                    className="absolute inset-0 z-20 cursor-pointer flex items-center justify-center group/overlay"
                    title={isPlaying ? 'Click to Pause' : 'Click to Play'}
                  >
                    <div
                      className={`p-4 rounded-full bg-black/65 text-white transition-[opacity,transform] duration-200 ${
                        isPlaying
                          ? 'opacity-0 group-hover/overlay:opacity-90 scale-90 group-hover/overlay:scale-100'
                          : 'opacity-95 scale-100'
                      }`}
                    >
                      {isPlaying ? (
                        <Pause className="w-8 h-8 fill-white" />
                      ) : (
                        <Play className="w-8 h-8 fill-white translate-x-0.5" />
                      )}
                    </div>
                  </div>
                </div>
              ) : resolvedYoutubeId ? (
                <RealYouTubeVideoPlayer
                  key={`${currentTrack.id}-${resolvedYoutubeId}`}
                  trackId={currentTrack.id}
                  videoId={resolvedYoutubeId}
                  title={currentTrack.title}
                  artist={currentTrack.artist}
                  isPlaying={isPlaying}
                  volume={volume}
                  isMuted={isMuted}
                  playbackSpeed={playbackSpeed}
                  initialTimeSeconds={currentTimeRef.current}
                  onRegisterController={registerVideoController}
                  onSuspendAudio={suspendAudioForVideo}
                  onSyncTime={(t, d) => {
                    setCurrentTime(t);
                    if (typeof d === 'number' && d > 0) setDuration(d);
                  }}
                  onStatePlayingChange={setIsPlaying}
                  onStateBufferingChange={setIsBuffering}
                  onVideoEnded={handleExternalVideoEnded}
                  onTogglePlayPause={handleTogglePlayPause}
                  onSwitchToArtwork={() => setInPlayerVideoMode(false)}
                />
              ) : isVideoResolving ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#080a14] text-center px-6">
                  <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
                  <p className="text-sm font-semibold text-white">Finding video...</p>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#080a14] text-center px-6">
                  <Film className="w-9 h-9 text-neutral-500" />
                  <div className="space-y-1 max-w-sm">
                    <p className="text-sm font-bold text-white">Video unavailable</p>
                    <p className="text-xs text-neutral-400">
                      No video found for "{currentTrack.title}".
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInPlayerVideoMode(false)}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Return to Artwork
                  </button>
                </div>
              )}
            </div>
          ) : isVisualizerLayout ? (
            /* Dedicated 20-Mode Visualizer Stage Inside Player */
            <div className="w-full max-w-2xl space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  {activeArtwork ? (
                    <img
                      key={`fp-vis-${currentTrack.id}-${activeArtwork}`}
                      src={activeArtwork}
                      alt={currentTrack.title}
                      referrerPolicy="no-referrer"
                      onError={handleArtworkError}
                      className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-neutral-900 border border-white/15 shrink-0 flex items-center justify-center">
                      <Music className="w-4 h-4 text-white/35" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{currentTrack.title}</div>
                    <div className="text-[11px] text-slate-400 truncate">{currentTrack.artist}</div>
                  </div>
                </div>
                <select
                  aria-label="Visualizer Mode"
                  value={visualizerConfig.mode}
                  onChange={(e) =>
                    updateVisualizerConfig({
                      mode: e.target.value as typeof visualizerConfig.mode,
                    })
                  }
                  className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400"
                >
                  {VISUALIZER_MODES.map((m) => (
                    <option key={m.id} value={m.id} className="bg-[#0b0d19] text-white">
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              {!isOccluded && (
                <VisualizerEngine
                  isPlaying={isPlaying}
                  isVideoMode={inPlayerVideoMode}
                  palette={bannerPalette}
                  heightClass={isMinimal ? 'h-56' : 'h-64 sm:h-72'}
                  className="shadow-2xl"
                />
              )}
            </div>
          ) : (
            /* Adaptive Artwork Stage: 3D Parallax, Vinyl Turntable, Circle, Rounded, Square + Song Ending/Starting Transitions */
            <div
              className={`relative flex items-center justify-center ${
                isCompact ? 'scale-90' : ''
              } ${trackTransitionPhase === 'ending' ? 'nm-track-near-end' : ''}`}
              onMouseMove={(e) => {
                if (!customization.parallax3dEnabled || effectiveArtworkStyle === 'vinyl') return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
                const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
                const rx = (-ny * 9).toFixed(2);
                const ry = (nx * 9).toFixed(2);
                if (tiltRafRef.current) cancelAnimationFrame(tiltRafRef.current);
                tiltRafRef.current = requestAnimationFrame(() => {
                  tiltRafRef.current = 0;
                  if (artworkFrameRef.current) {
                    artworkFrameRef.current.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)`;
                  }
                });
              }}
              onMouseLeave={() => {
                if (tiltRafRef.current) {
                  cancelAnimationFrame(tiltRafRef.current);
                  tiltRafRef.current = 0;
                }
                if (artworkFrameRef.current) {
                  artworkFrameRef.current.style.transform = '';
                }
              }}
              onClick={() => {
                const now = performance.now();
                if (now - lastArtworkTapRef.current < 320) {
                  lastArtworkTapRef.current = 0;
                  if (customization.gestures.doubleTapArtworkLike) {
                    handleToggleFav();
                    flashGestureHud(isFav ? 'Removed Favorite' : 'Liked Track');
                  } else if (customization.gestures.doubleTapPlayPause) {
                    handleTogglePlayPause();
                  }
                } else {
                  lastArtworkTapRef.current = now;
                }
              }}
            >
              {!isMinimal && customization.animatedArtworkGlow && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -inset-10 rounded-full transition-opacity duration-300 ${
                    isPlaying ? 'opacity-80' : 'opacity-40'
                  }`}
                  style={{
                    background: `radial-gradient(circle, ${bannerPalette.glowStrong} 0%, ${bannerPalette.glowSoft} 45%, transparent 72%)`,
                  }}
                />
              )}
              {trackTransitionPhase === 'starting' && (
                <div
                  key={`halo-${currentTrack.id}-${trackTransitionSeq}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-12 rounded-full nm-song-enter-halo z-0"
                  style={{
                    background: `radial-gradient(circle, ${bannerPalette.primary} 0%, ${bannerPalette.glowStrong} 42%, transparent 74%)`,
                  }}
                />
              )}
              {outgoingTrackVisual && outgoingTrackVisual.artwork && (
                <div
                  key={outgoingTrackVisual.key}
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 z-10 ${
                    effectiveArtworkStyle === 'square'
                      ? 'rounded-lg'
                      : effectiveArtworkStyle === 'circle' || effectiveArtworkStyle === 'vinyl'
                      ? 'rounded-full'
                      : 'rounded-3xl'
                  } overflow-hidden bg-neutral-900 nm-song-exit-art`}
                  style={{
                    boxShadow: `0 18px 46px rgba(0,0,0,0.6), 0 0 28px ${outgoingTrackVisual.primary}55`,
                  }}
                >
                  <img
                    key={`fp-out-${outgoingTrackVisual.artwork}`}
                    src={outgoingTrackVisual.artwork}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div
                key={`art-${currentTrack.id}-${trackTransitionSeq}`}
                ref={artworkFrameRef}
                data-testid="full-player-artwork-frame"
                style={{
                  '--nm-neon-border-width': customization.dynamicBannerNeon ? '2.5px' : '1px',
                  boxShadow: isPlaying
                    ? `0 24px 60px rgba(0, 0, 0, 0.72), 0 0 42px ${bannerPalette.glowStrong}, 0 0 18px ${bannerPalette.glowSoft}`
                    : `0 18px 46px rgba(0, 0, 0, 0.58), 0 0 16px ${bannerPalette.glowSoft}`,
                } as React.CSSProperties}
                className={`${
                  customization.dynamicBannerNeon ? 'nm-banner-neon-border' : 'border border-white/15'
                } ${
                  isPlaying && customization.dynamicBannerNeon
                    ? 'nm-banner-neon-border-active'
                    : 'nm-banner-neon-border-paused'
                } relative z-20 ${
                  layout === 'artwork_focused'
                    ? 'w-72 h-72 sm:w-96 sm:h-96'
                    : isCompact
                    ? 'w-52 h-52 sm:w-64 sm:h-64'
                    : 'w-64 h-64 sm:w-80 sm:h-80'
                } ${
                  effectiveArtworkStyle === 'square'
                    ? 'rounded-lg'
                    : effectiveArtworkStyle === 'circle' || effectiveArtworkStyle === 'vinyl'
                    ? 'rounded-full'
                    : 'rounded-3xl'
                } ${
                  trackTransitionPhase === 'starting' ? 'nm-song-enter-art' : ''
                } overflow-hidden bg-neutral-900 transition-transform duration-150 ease-out`}
              >
                {activeArtwork ? (
                  <img
                    key={`fp-main-${currentTrack.id}-${activeArtwork}`}
                    src={activeArtwork}
                    alt={currentTrack.title}
                    referrerPolicy="no-referrer"
                    onError={handleArtworkError}
                    className={`w-full h-full object-cover ${
                      effectiveArtworkStyle === 'vinyl' && isPlaying ? 'animate-[spin_14s_linear_infinite]' : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black">
                    <Music className="w-16 h-16 text-white/25" />
                  </div>
                )}
                {effectiveArtworkStyle === 'vinyl' && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-12 h-12 rounded-full bg-black/80 border-2 border-white/30 flex items-center justify-center">
                      <Disc3 className="w-5 h-5 text-white/75" />
                    </div>
                  </div>
                )}
                {isPlaying && !isOccluded && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-3.5 right-3.5 h-7 flex items-center bg-black/80 px-2.5 rounded-lg border border-white/10 z-30"
                  >
                    <LiveBeatVisualizer
                      isPlaying={isPlaying}
                      isVideoFallback={inPlayerVideoMode}
                      bars={4}
                      variant="compact"
                      palette={bannerPalette}
                      className="h-3.5"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Track Metadata & Quick Favorite/Share */}
          <div className="mt-6 w-full max-w-xl flex items-center justify-between gap-4 px-1">
            <div
              key={`meta-${currentTrack.id}-${trackTransitionSeq}`}
              className={`min-w-0 flex-1 ${trackTransitionPhase === 'starting' ? 'nm-song-enter-meta' : ''}`}
            >
              <h2 className="text-xl sm:text-2xl font-bold text-white truncate tracking-tight font-['Plus_Jakarta_Sans']">
                {currentTrack.title}
              </h2>
              <p className="text-sm text-neutral-300 truncate font-medium mt-0.5">
                {currentTrack.artist}
              </p>
              {(currentTrack.album || isOfflinePlayback || isBuffering) && (
                <div className="flex items-center gap-2 text-xs text-neutral-400 mt-1">
                  {isOfflinePlayback && <span>Offline Cache</span>}
                  {isOfflinePlayback && currentTrack.album && <span aria-hidden="true">·</span>}
                  {currentTrack.album && <span className="truncate">{currentTrack.album}</span>}
                  {isBuffering && (
                    <>
                      {(isOfflinePlayback || currentTrack.album) && <span aria-hidden="true">·</span>}
                      <span className="inline-flex items-center gap-1.5 text-cyan-300">
                        <SonicBufferingIndicator size="xs" variant="dark" label="Buffering song stream" />
                        Buffering
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleShareTrack}
                className="nm-btn-glass w-10 h-10 flex items-center justify-center rounded-xl border border-white/12 text-neutral-300 hover:text-white cursor-pointer"
                title="Copy song info"
                aria-label="Copy song info"
              >
                {copiedShare ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleToggleFav}
                className={`nm-btn-glass w-10 h-10 flex items-center justify-center rounded-xl border transition cursor-pointer ${
                  isFav ? 'text-rose-500 border-rose-500/35 bg-rose-500/15' : 'border-white/12 text-neutral-300 hover:text-white'
                }`}
                title="Save to favorites"
                aria-label="Save to favorites"
              >
                <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
              </button>
            </div>
          </div>

          {/* Butter-Smooth Progress / Seek Bar */}
          <FullPlayerProgressSection
            trackDurationSeconds={currentTrack.durationSeconds}
            isPlaying={isPlaying && !isOccluded}
            playbackSpeed={playbackSpeed}
            palette={bannerPalette}
            styleMode={customization.seekBarStyle}
            onSeek={handleSeek}
          />

          {/* Main Transport Bar with Configurable Seek Step */}
          <div
            data-testid="full-player-transport"
            className={`w-full max-w-xl grid grid-cols-5 sm:grid-cols-7 items-center justify-items-center mt-4 ${
              isGlass ? 'rounded-2xl bg-[#101222]/88 border border-white/15 px-3 py-2.5 shadow-lg' : 'px-1 py-1'
            }`}
          >
            <button
              type="button"
              onClick={toggleShuffle}
              style={isShuffled ? { color: bannerPalette.primary, backgroundColor: bannerPalette.glowSoft } : undefined}
              className={`nm-btn-transport w-10 h-10 flex items-center justify-center rounded-xl border border-white/10 cursor-pointer ${
                isShuffled ? '' : 'text-neutral-400 hover:text-white'
              }`}
              title="Shuffle"
              aria-label="Shuffle"
            >
              <Shuffle className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={previousTrack}
              className="nm-btn-transport w-11 h-11 flex items-center justify-center rounded-xl border border-white/10 text-neutral-200 hover:text-white cursor-pointer"
              title="Previous track (Shift + Left)"
              aria-label="Previous track"
            >
              <SkipBack className="w-6 h-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={() => handleSeekBy(-seekStep)}
              className="nm-btn-transport h-10 px-2.5 rounded-xl border border-white/10 text-neutral-300 hover:text-white hidden sm:flex items-center justify-center gap-1 text-[11px] font-mono tabular-nums cursor-pointer"
              title={`Rewind ${seekStep} seconds`}
              aria-label={`Rewind ${seekStep} seconds`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>{seekStep}</span>
            </button>

            <button
              type="button"
              onClick={handleTogglePlayPause}
              style={{
                boxShadow: isPlaying
                  ? `inset 0 1.5px 0 rgba(255,255,255,0.96), inset 0 -2px 0 rgba(15,23,42,0.22), 0 10px 28px rgba(0, 0, 0, 0.5), 0 0 28px ${bannerPalette.glowStrong}`
                  : 'inset 0 1.5px 0 rgba(255,255,255,0.96), inset 0 -2px 0 rgba(15,23,42,0.2), 0 10px 24px rgba(0, 0, 0, 0.45)',
              }}
              className="nm-btn-cta w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 cursor-pointer"
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isBuffering ? (
                <SonicBufferingIndicator size="md" variant="light" label="Loading song stream" />
              ) : isPlaying ? (
                <Pause className="w-7 h-7 fill-black" />
              ) : (
                <Play className="w-7 h-7 fill-black translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSeekBy(seekStep)}
              className="nm-btn-transport h-10 px-2.5 rounded-xl border border-white/10 text-neutral-300 hover:text-white hidden sm:flex items-center justify-center gap-1 text-[11px] font-mono tabular-nums cursor-pointer"
              title={`Forward ${seekStep} seconds`}
              aria-label={`Forward ${seekStep} seconds`}
            >
              <span>{seekStep}</span>
              <RotateCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={nextTrack}
              className="nm-btn-transport w-11 h-11 flex items-center justify-center rounded-xl border border-white/10 text-neutral-200 hover:text-white cursor-pointer"
              title="Next track (Shift + Right)"
              aria-label="Next track"
            >
              <SkipForward className="w-6 h-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeatMode}
              className={`nm-btn-transport w-10 h-10 flex items-center justify-center rounded-xl border border-white/10 relative cursor-pointer ${
                repeatMode !== 'off' ? 'text-cyan-400 bg-cyan-400/10 border-cyan-400/30' : 'text-neutral-400 hover:text-white'
              }`}
              title={`Repeat: ${repeatMode}`}
              aria-label={`Repeat: ${repeatMode}`}
            >
              <Repeat className="w-4 h-4 sm:w-5 sm:h-5" />
              {repeatMode === 'one' && (
                <span className="absolute top-1 right-1 text-[9px] font-bold bg-cyan-400 text-black rounded-full w-3.5 h-3.5 flex items-center justify-center leading-none">
                  1
                </span>
              )}
            </button>
          </div>

          {/* Live Video / Audio Download Status & Direct File Save Bar */}
          {(videoDownloadState?.status === 'downloading' ||
            (videoDownloadState?.status === 'completed' && dismissedVideoNoticeFor !== `ok-${currentTrack.id}`) ||
            (videoDownloadState?.status === 'error' && dismissedVideoNoticeFor !== `err-${currentTrack.id}`) ||
            (downloadState?.status === 'error' && dismissedVideoNoticeFor !== `auderr-${currentTrack.id}`)) && (
            <div className="w-full max-w-xl mt-4 px-1">
              {videoDownloadState?.status === 'downloading' && (
                <div className="rounded-xl bg-cyan-950/40 border border-cyan-400/25 px-3.5 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-semibold text-cyan-200">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                      <span>{videoDownloadState.phaseLabel || 'Downloading video...'}</span>
                    </span>
                    <span className="font-mono tabular-nums text-cyan-300 font-semibold">
                      {videoDownloadState.progressPercent}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-violet-400 rounded-full transition-[width] duration-300"
                      style={{ width: `${videoDownloadState.progressPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {videoDownloadState?.status === 'completed' && dismissedVideoNoticeFor !== `ok-${currentTrack.id}` && (
                <div className="rounded-xl bg-emerald-950/45 border border-emerald-400/30 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-emerald-100 font-medium truncate">
                      Video saved to Downloads
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isSafeMediaOrLinkUrl(videoDownloadState.blobUrl || videoDownloadState.downloadUrl) && (
                      <a
                        href={(videoDownloadState.blobUrl || videoDownloadState.downloadUrl)!}
                        download={videoDownloadState.filename || `${currentTrack.title} (Official Video).mp4`}
                        className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-black font-bold text-[11px] transition whitespace-nowrap"
                      >
                        Save File (.mp4)
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setDismissedVideoNoticeFor(`ok-${currentTrack.id}`)}
                      className="p-1 rounded-lg text-emerald-200/70 hover:text-white transition"
                      aria-label="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {videoDownloadState?.status === 'error' && dismissedVideoNoticeFor !== `err-${currentTrack.id}` && (
                <div className="rounded-xl bg-rose-950/55 border border-rose-500/35 px-3.5 py-2.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-rose-100 leading-relaxed">
                      {videoDownloadState.errorMessage || 'Could not download official music video MP4.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDismissedVideoNoticeFor(`err-${currentTrack.id}`)}
                      className="p-1 rounded-lg text-rose-200/70 hover:text-white transition shrink-0"
                      aria-label="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDismissedVideoNoticeFor(null);
                        downloadVideo(currentTrack, resolvedYoutubeId || undefined);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-[11px] transition cursor-pointer"
                    >
                      Retry
                    </button>

                    {videoDownloadState.needsCookies && (
                      <button
                        type="button"
                        onClick={() => setShowCookiesInput((p) => !p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold text-[11px] transition cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{showCookiesInput ? 'Hide cookies.txt' : 'Import YouTube cookies.txt'}</span>
                      </button>
                    )}

                    {isSafeMediaOrLinkUrl(videoDownloadState.youtubeUrl) && (
                      <a
                        href={videoDownloadState.youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600/80 hover:bg-red-500 text-white font-semibold text-[11px] transition"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open on YouTube</span>
                      </a>
                    )}
                  </div>

                  {showCookiesInput && videoDownloadState.needsCookies && (
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-300">
                        <span>Upload or paste Netscape youtube.com cookies.txt to unlock direct YouTube MP4 downloads:</span>
                        <label className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-semibold cursor-pointer shrink-0">
                          Choose File
                          <input
                            type="file"
                            accept=".txt"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              file.text().then((txt) => setCookiesText(txt)).catch(() => {});
                            }}
                          />
                        </label>
                      </div>
                      <textarea
                        value={cookiesText}
                        onChange={(e) => setCookiesText(e.target.value)}
                        rows={3}
                        placeholder="# Netscape HTTP Cookie File&#10;.youtube.com	TRUE	/	TRUE	..."
                        className="w-full rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-[11px] font-mono text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-400"
                      />
                      {cookiesError && <p className="text-[11px] text-rose-300">{cookiesError}</p>}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleSaveCookiesAndRetry}
                          disabled={cookiesSaving}
                          className="px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-black font-bold text-[11px] transition cursor-pointer"
                        >
                          {cookiesSaving ? 'Saving...' : 'Save Cookies & Retry Download'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {downloadState?.status === 'error' &&
                videoDownloadState?.status !== 'error' &&
                dismissedVideoNoticeFor !== `auderr-${currentTrack.id}` && (
                  <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="text-rose-200 truncate">
                      {downloadState.errorMessage || 'Could not download MP3.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDismissedVideoNoticeFor(`auderr-${currentTrack.id}`)}
                      className="p-1 rounded-lg text-rose-200/70 hover:text-white transition"
                      aria-label="Dismiss"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
            </div>
          )}

          {/* Bottom Utility Strip: Speed, Sleep Timer, Download, Volume */}
          <div
            data-testid="full-player-utility-strip"
            className="w-full max-w-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 mt-5 border-t border-white/10 text-neutral-300 px-1"
          >
            <div className="grid grid-cols-4 sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={cycleSpeed}
                className={`h-9 px-2.5 sm:px-3 rounded-xl flex items-center justify-center text-xs font-mono tabular-nums font-semibold transition border cursor-pointer ${
                  playbackSpeed !== 1
                    ? 'bg-cyan-400/15 text-cyan-300 border-cyan-400/40'
                    : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/10'
                }`}
                title="Playback speed"
              >
                {playbackSpeed}x
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEqualizerEngine.resumeIfNeeded();
                  setShowEqualizerModal(true);
                }}
                className={`h-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-semibold transition border cursor-pointer ${
                  eqEnabled && eqPreset !== 'flat'
                    ? 'bg-cyan-400/15 text-cyan-300 border-cyan-400/40'
                    : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/10'
                }`}
                title="Equalizer"
                aria-label="Open Equalizer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>EQ</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSleepTimer(true)}
                className={`h-9 flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition border cursor-pointer ${
                  sleepTimerRemaining !== null && sleepTimerRemaining > 0
                    ? 'bg-violet-500/20 text-violet-200 border-violet-500/40'
                    : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                }`}
                title="Sleep Timer"
              >
                <Moon className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono tabular-nums">
                  {sleepTimerRemaining !== null && sleepTimerRemaining > 0
                    ? `${Math.floor(sleepTimerRemaining / 60)}:${(sleepTimerRemaining % 60)
                        .toString()
                        .padStart(2, '0')}`
                    : 'Timer'}
                </span>
              </button>

              {/* Download Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowDownloadMenu((prev) => !prev)}
                  disabled={downloadState?.status === 'downloading' || videoDownloadState?.status === 'downloading'}
                  className={`h-9 w-full sm:w-auto flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition border cursor-pointer ${
                    downloadState?.status === 'completed' || videoDownloadState?.status === 'completed'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/10'
                  }`}
                  title="Download Audio / Video"
                >
                  {downloadState?.status === 'downloading' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-300" />
                      <span className="font-mono tabular-nums">MP3 {downloadState.progressPercent}%</span>
                    </>
                  ) : videoDownloadState?.status === 'downloading' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                      <span className="font-mono tabular-nums">MP4 {videoDownloadState.progressPercent}%</span>
                    </>
                  ) : downloadState?.status === 'completed' || videoDownloadState?.status === 'completed' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </>
                  )}
                </button>

                {showDownloadMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setShowDownloadMenu(false)}
                    />
                    <div className="absolute bottom-full right-0 sm:left-0 sm:right-auto mb-2 w-64 bg-[#111322] border border-white/15 rounded-2xl p-1.5 shadow-2xl z-50 flex flex-col gap-1">
                      {videoDownloadState?.status === 'completed' && (videoDownloadState.blobUrl || videoDownloadState.downloadUrl) ? (
                        <a
                          href={videoDownloadState.blobUrl || videoDownloadState.downloadUrl}
                          download={videoDownloadState.filename || `${currentTrack.title} (Official Video).mp4`}
                          onClick={() => setShowDownloadMenu(false)}
                          className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-left text-xs font-semibold text-white transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-400" />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span>Save Video (MP4)</span>
                                <span className="text-[10px] text-emerald-400 font-semibold">Ready</span>
                              </div>
                              <div className="text-[10px] text-neutral-400">Save to device</div>
                            </div>
                          </div>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDismissedVideoNoticeFor(null);
                            downloadVideo(currentTrack, resolvedYoutubeId || undefined);
                            setShowDownloadMenu(false);
                          }}
                          className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-semibold text-white transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <Film className="w-4 h-4 text-cyan-400" />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span>Video (MP4)</span>
                              </div>
                              <div className="text-[10px] text-neutral-400">Save for offline</div>
                            </div>
                          </div>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setDismissedVideoNoticeFor(null);
                          downloadTrack(currentTrack);
                          setShowDownloadMenu(false);
                        }}
                        className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <Download className="w-4 h-4 text-violet-400" />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span>Audio (MP3)</span>
                              {downloadState?.status === 'completed' && (
                                <span className="text-[10px] text-emerald-400 font-semibold">Saved</span>
                              )}
                            </div>
                            <div className="text-[10px] text-neutral-400">Save for offline</div>
                          </div>
                        </div>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Default NovaMusic Clean Volume Slider (No song colors or glow) */}
            <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={toggleMute}
                className="nm-btn-transport w-9 h-9 flex items-center justify-center rounded-xl border border-white/10 text-neutral-300 hover:text-white shrink-0 cursor-pointer"
                title="Mute (M)"
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-cyan-300" />
                )}
              </button>

              <SmoothVolumeSlider
                volume={volume}
                isMuted={isMuted}
                trackTestId="full-volume-track"
                fillTestId="full-volume-fill"
                thumbTestId="full-volume-thumb"
                wrapperClassName="relative flex-1 sm:flex-none sm:w-28 h-9 flex items-center group cursor-pointer"
                thumbSizeClass="w-3.5 h-3.5 border border-white/80"
                showPercentLabel
                onImmediateVolumeChange={setVolumeImmediate}
                onCommitVolumeChange={setVolumeLevel}
              />
            </div>
          </div>
        </div>

        {/* Toggleable Up Next Queue Panel inside Full Player */}
        {showUpNextPanel && (
          <div className="rounded-2xl bg-[#0d0f20] border border-white/10 p-4 flex flex-col max-h-[68vh]">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3 gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">Up Next</h3>
                {userInterestCluster && (
                  <p className="text-[11px] text-neutral-400 truncate">
                    {userInterestCluster}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {upcomingInQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="px-2 py-1 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-rose-400 text-[11px] font-semibold transition"
                    title="Clear upcoming queue"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowUpNextPanel(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition"
                  aria-label="Close Up Next panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto space-y-1.5 pr-1 flex-1">
              {upcomingInQueue.length === 0 && userInterestUpcoming.length === 0 && (
                <p className="text-xs text-neutral-500 py-8 text-center">
                  No upcoming tracks queued yet.
                </p>
              )}

              {upcomingInQueue.map((t, i) => {
                const actualIdx = queueStartIndex + i;
                return (
                  <div
                    key={`q-${t.id}-${actualIdx}`}
                    onClick={() => playQueueIndex(actualIdx)}
                    className="group flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-white/5 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-neutral-900">
                        <TrackArtworkImage
                          track={t}
                          alt={t.title}
                          className="w-full h-full object-cover"
                          iconClassName="w-4 h-4 text-white/35"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                        <p className="text-[11px] text-neutral-400 truncate">{t.artist}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveQueueItem(actualIdx, actualIdx - 1);
                        }}
                        className="p-1 text-neutral-400 hover:text-white disabled:opacity-25 disabled:pointer-events-none transition"
                        title="Move up"
                        aria-label={`Move ${t.title} up`}
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={i === upcomingInQueue.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveQueueItem(actualIdx, actualIdx + 1);
                        }}
                        className="p-1 text-neutral-400 hover:text-white disabled:opacity-25 disabled:pointer-events-none transition"
                        title="Move down"
                        aria-label={`Move ${t.title} down`}
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFromQueue(actualIdx);
                        }}
                        className="p-1.5 text-neutral-400 hover:text-rose-400 transition shrink-0"
                        title="Remove from queue"
                        aria-label={`Remove ${t.title} from queue`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {userInterestUpcoming.length > 0 && (
                <>
                  <div className="flex items-center justify-between pt-2 pb-1 px-1">
                    <p className="text-[11px] font-semibold text-violet-300">
                      Recommended
                    </p>
                    <button
                      type="button"
                      onClick={refreshUserInterestUpcoming}
                      className="nm-btn-glass inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 hover:bg-violet-500/20 text-neutral-300 hover:text-violet-200 text-[10px] font-semibold transition cursor-pointer"
                      title="Refresh upcoming picks"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Refresh</span>
                    </button>
                  </div>
                  {userInterestUpcoming.slice(0, 8).map((t, i) => (
                    <div
                      key={`rec-${t.id}-${i}`}
                      onClick={() => playTrack(t, undefined, 'autoplay')}
                      className="group flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-white/5 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 bg-neutral-900">
                          <TrackArtworkImage
                            track={t}
                            alt={t.title}
                            className="w-full h-full object-cover"
                            iconClassName="w-4 h-4 text-white/35"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                          <p className="text-[11px] text-neutral-400 truncate">{t.artist}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playNext(t);
                          }}
                          className="p-1.5 text-neutral-400 hover:text-cyan-300 transition"
                          title="Play Next"
                          aria-label={`Play ${t.title} next`}
                        >
                          <ListStart className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            addToQueue(t);
                          }}
                          className="p-1.5 text-neutral-400 hover:text-cyan-300 transition"
                          title="Add to queue"
                          aria-label={`Add ${t.title} to queue`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      </div>

      {showAddToPlaylist && (
        <AddToPlaylistModal track={currentTrack} onClose={() => setShowAddToPlaylist(false)} />
      )}

      {showSleepTimer && <SleepTimerModal onClose={() => setShowSleepTimer(false)} />}
    </div>
  );
};
