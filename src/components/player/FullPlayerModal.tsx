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
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  ListStart,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { AddToPlaylistModal } from '../track/AddToPlaylistModal';
import { SleepTimerModal } from './SleepTimerModal';
import { WavyProgressBar } from './WavyProgressBar';
import { RealYouTubeVideoPlayer } from './RealYouTubeVideoPlayer';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { LiveBeatVisualizer } from '../common/LiveBeatVisualizer';
import { resolveApiUrl } from '../../utils/apiBase';

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5];

export const FullPlayerModal: React.FC = () => {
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
  } = usePlayer();
  const { currentTime, duration } = usePlayerTime();

  const [isFav, setIsFav] = useState(false);
  const [showAddToPlaylist, setShowAddToPlaylist] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [showUpNextPanel, setShowUpNextPanel] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [isCinemaMode, setIsCinemaMode] = useState(false);
  const [dismissedVideoNoticeFor, setDismissedVideoNoticeFor] = useState<string | null>(null);
  const [showCookiesInput, setShowCookiesInput] = useState(false);
  const [cookiesText, setCookiesText] = useState('');
  const [cookiesSaving, setCookiesSaving] = useState(false);
  const [cookiesError, setCookiesError] = useState<string | null>(null);

  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const currentTimeRef = useRef<number>(currentTime);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const playbackSpeedRef = useRef<number>(playbackSpeed);

  currentTimeRef.current = currentTime;
  isPlayingRef.current = isPlaying;
  playbackSpeedRef.current = playbackSpeed;

  useEffect(() => {
    setImgError(false);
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
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', handleFavChanged);
    };
  }, [currentTrack?.id, currentTrack?.title, currentTrack?.artist]);

  const handleToggleFav = async () => {
    if (!currentTrack) return;
    const next = await dbService.toggleFavorite(currentTrack);
    setIsFav(next);
  };

  const handleShareTrack = async () => {
    if (!currentTrack) return;
    const text = `${currentTrack.title} by ${currentTrack.artist}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${text} — ${window.location.origin}`);
      }
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {}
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

  const resolvedYoutubeId = activeVideoId || currentTrack?.youtubeVideoId || null;
  const hasNativeVideo = Boolean(
    currentTrack?.videoUrl &&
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

    vid.muted = isMuted;
    vid.volume = isMuted ? 0 : volume;
    vid.playbackRate = playbackSpeed;

    return () => {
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

  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!showFullPlayer || !currentTrack) return null;

  const effectiveDuration =
    duration > 0 && isFinite(duration)
      ? duration
      : currentTrack.durationSeconds && currentTrack.durationSeconds > 0
      ? currentTrack.durationSeconds
      : 180;

  const effectiveVolume = isMuted ? 0 : volume;
  const downloadState = downloadProgressMap[currentTrack.id];
  const videoDownloadState = downloadProgressMap[`video-${currentTrack.id}`];
  const activeArtwork = imgError
    ? generateDistinctiveArtworkUrl(currentTrack.title, currentTrack.artist)
    : getTrackArtwork(currentTrack);

  const queueStartIndex = queueIndex >= 0 ? queueIndex + 1 : 0;
  const upcomingInQueue = queue.slice(queueStartIndex);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full music player"
      className="nm-keep-dark fixed inset-0 z-50 bg-[#05060d] select-none overflow-hidden full-player-reveal"
    >
      {/* Rich GPU-Cached Blurred Album Artwork Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <img
          key={`bg-a-${currentTrack.id}`}
          src={activeArtwork}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover blur-3xl scale-125 opacity-48 saturate-150 transform-gpu"
        />
        <div
          className="absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(ellipse at 24% 26%, var(--nm-secondary-glow), transparent 58%), radial-gradient(ellipse at 76% 74%, var(--nm-accent-glow), transparent 58%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#05060d]/65 via-[#05060d]/50 to-[#05060d]/90" />
      </div>

      {/* Interactive Scrollable Foreground Content */}
      <div className="relative z-10 flex flex-col justify-between w-full h-full p-4 sm:p-6 md:p-8 overflow-y-auto">
      {/* Balanced Top Header */}
      <div className="flex items-center justify-between gap-3 w-full max-w-6xl mx-auto">
        <div className="flex items-center sm:flex-1">
          <button
            type="button"
            onClick={() => {
              if (inPlayerVideoMode) setInPlayerVideoMode(false);
              setShowFullPlayer(false);
            }}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition"
            title="Minimize player (Esc)"
            aria-label="Minimize player"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Center Media Switcher */}
        <div className="flex items-center justify-center gap-2">
          <div className="flex items-center p-1 rounded-xl bg-white/5 border border-white/10">
            <button
              type="button"
              onClick={() => setInPlayerVideoMode(false)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                !inPlayerVideoMode ? 'bg-white text-black shadow-sm' : 'text-neutral-300 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Artwork</span>
            </button>
            <button
              type="button"
              onClick={() => setInPlayerVideoMode(true)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                inPlayerVideoMode ? 'bg-cyan-400 text-black shadow-sm' : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowLyricsModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-200 hover:text-white border border-white/10 text-xs font-semibold transition whitespace-nowrap"
            title="Open Synchronized Lyrics"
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

          <button
            type="button"
            onClick={() => setShowEqualizerModal(true)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
              eqEnabled && eqPreset !== 'flat'
                ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/35'
                : 'bg-white/5 hover:bg-white/10 text-neutral-200 hover:text-white border-white/10'
            }`}
            title="Open Audio Equalizer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="hidden sm:inline">EQ</span>
          </button>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2 sm:flex-1">
          <button
            type="button"
            onClick={() => setShowUpNextPanel((p) => !p)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border whitespace-nowrap ${
              showUpNextPanel
                ? 'bg-white text-black border-white'
                : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/10'
            }`}
            title="Toggle Up Next Queue"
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
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition"
            title="Add to playlist"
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
          } mx-auto transition-all duration-300`}
        >
          {inPlayerVideoMode ? (
            <div
              className={`w-full aspect-[16/9] ${
                isCinemaMode ? 'max-h-[62vh]' : 'max-h-[46vh] sm:max-h-[52vh]'
              } rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-black relative flex items-center justify-center`}
            >
              <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
                {videoDownloadState?.status === 'completed' && (videoDownloadState.blobUrl || videoDownloadState.downloadUrl) ? (
                  <a
                    href={videoDownloadState.blobUrl || videoDownloadState.downloadUrl}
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
                    playsInline
                    onLoadedMetadata={(e) => {
                      const vid = e.currentTarget;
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
                      className={`p-4 rounded-full bg-black/65 text-white transition-all ${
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
                  <p className="text-sm font-semibold text-white">Finding official YouTube video...</p>
                  <p className="text-xs text-neutral-400">
                    Matching "{currentTrack.title}" by {currentTrack.artist}
                  </p>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#080a14] text-center px-6">
                  <Film className="w-9 h-9 text-neutral-500" />
                  <div className="space-y-1 max-w-sm">
                    <p className="text-sm font-bold text-white">Official Music Video Unavailable</p>
                    <p className="text-xs text-neutral-400">
                      No verified official video match was found for "{currentTrack.title}" by {currentTrack.artist}.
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
          ) : (
            /* Album Artwork Stage with GPU-Cached Ambient Halo */
            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -inset-6 rounded-full bg-cover bg-center blur-2xl scale-105 transform-gpu transition-opacity duration-300 ${
                  isPlaying ? 'opacity-50' : 'opacity-30'
                }`}
                style={{ backgroundImage: `url(${activeArtwork})` }}
              />
              <div className="relative w-64 h-64 sm:w-80 sm:h-80 rounded-3xl overflow-hidden shadow-2xl border border-white/15 bg-neutral-900">
                <img
                  src={activeArtwork}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
                {isPlaying && (
                  <button
                    type="button"
                    onClick={() => setShowEqualizerModal(true)}
                    className="absolute top-3.5 right-3.5 h-7 flex items-center bg-black/80 hover:bg-black/95 px-2.5 rounded-lg border border-white/10 cursor-pointer transition"
                    title="Open Beat Equalizer"
                    aria-label="Open Beat Equalizer"
                  >
                    <LiveBeatVisualizer
                      isPlaying={isPlaying}
                      bars={4}
                      variant="compact"
                      className="h-3.5"
                    />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Track Metadata & Quick Favorite/Share */}
          <div className="mt-6 w-full max-w-xl flex items-start justify-between gap-4 px-1">
            <div className="min-w-0 flex-1">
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

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleShareTrack}
                className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white transition"
                title="Copy song info"
              >
                {copiedShare ? <Check className="w-5 h-5 text-emerald-400" /> : <Share2 className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={handleToggleFav}
                className={`p-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition ${
                  isFav ? 'text-rose-500' : 'text-neutral-300 hover:text-white'
                }`}
                title="Save to favorites"
              >
                <Heart className={`w-5 h-5 ${isFav ? 'fill-rose-500' : ''}`} />
              </button>
            </div>
          </div>

          {/* Butter-Smooth Single-Line Moving Wave Progress / Seek Bar */}
          <WavyProgressBar
            currentTime={currentTime}
            duration={effectiveDuration}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            onSeek={handleSeek}
            formatTime={formatTime}
          />

          {/* Main Transport Bar with -10s / +10s Quick Skip */}
          <div className="w-full max-w-xl flex items-center justify-between px-1 mt-4">
            <button
              type="button"
              onClick={toggleShuffle}
              className={`p-2 rounded-xl transition ${
                isShuffled ? 'text-cyan-400 bg-cyan-400/10' : 'text-neutral-400 hover:text-white'
              }`}
              title="Shuffle"
            >
              <Shuffle className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <div className="flex items-center gap-2 sm:gap-4">
              <button
                type="button"
                onClick={previousTrack}
                className="p-2.5 rounded-xl text-neutral-200 hover:text-white hover:bg-white/5 transition"
                title="Previous track (Shift + Left)"
              >
                <SkipBack className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => handleSeekBy(-10)}
                className="p-2 rounded-xl text-neutral-300 hover:text-white hover:bg-white/5 transition hidden sm:flex items-center gap-0.5 text-[11px] font-mono tabular-nums"
                title="Rewind 10 seconds"
              >
                <RotateCcw className="w-4 h-4" />
                <span>10</span>
              </button>

              <button
                type="button"
                onClick={handleTogglePlayPause}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white hover:bg-neutral-200 text-black flex items-center justify-center shadow-xl transition-transform hover:scale-105 active:scale-95"
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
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
                onClick={() => handleSeekBy(10)}
                className="p-2 rounded-xl text-neutral-300 hover:text-white hover:bg-white/5 transition hidden sm:flex items-center gap-0.5 text-[11px] font-mono tabular-nums"
                title="Forward 10 seconds"
              >
                <span>10</span>
                <RotateCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={nextTrack}
                className="p-2.5 rounded-xl text-neutral-200 hover:text-white hover:bg-white/5 transition"
                title="Next track (Shift + Right)"
              >
                <SkipForward className="w-6 h-6 fill-current" />
              </button>
            </div>

            <button
              type="button"
              onClick={cycleRepeatMode}
              className={`p-2 rounded-xl transition relative ${
                repeatMode !== 'off' ? 'text-cyan-400 bg-cyan-400/10' : 'text-neutral-400 hover:text-white'
              }`}
              title={`Repeat: ${repeatMode}`}
            >
              <Repeat className="w-4 h-4 sm:w-5 sm:h-5" />
              {repeatMode === 'one' && (
                <span className="absolute -top-0.5 -right-0.5 text-[9px] font-bold bg-cyan-400 text-black rounded-full w-3.5 h-3.5 flex items-center justify-center">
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
                      <span>{videoDownloadState.phaseLabel || 'Fetching Official Video...'}</span>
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
                      Official Music Video MP4 saved to Offline Downloads
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(videoDownloadState.blobUrl || videoDownloadState.downloadUrl) && (
                      <a
                        href={videoDownloadState.blobUrl || videoDownloadState.downloadUrl}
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

                    {videoDownloadState.youtubeUrl && (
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
          <div className="w-full max-w-xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pt-4 mt-5 border-t border-white/10 text-neutral-300 px-1">
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={cycleSpeed}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums font-semibold transition border ${
                  playbackSpeed !== 1
                    ? 'bg-cyan-400/15 text-cyan-300 border-cyan-400/40'
                    : 'bg-white/5 hover:bg-white/10 text-neutral-200 border-white/10'
                }`}
                title="Cycle playback speed"
              >
                {playbackSpeed}x
              </button>

              <button
                type="button"
                onClick={() => setShowSleepTimer(true)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border ${
                  sleepTimerRemaining !== null && sleepTimerRemaining > 0
                    ? 'bg-violet-500/20 text-violet-200 border-violet-500/40'
                    : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
                }`}
                title="Sleep Timer"
              >
                <Moon className="w-3.5 h-3.5" />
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
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border ${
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
                    <div className="absolute bottom-full left-0 mb-2 w-64 bg-[#111322] border border-white/15 rounded-2xl p-1.5 shadow-2xl z-50 flex flex-col gap-1">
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
                                <span>Save Official MP4</span>
                                <span className="text-[10px] text-emerald-400 font-semibold">Ready</span>
                              </div>
                              <div className="text-[10px] text-neutral-400">Click to save .mp4 to device</div>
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
                                <span>Official Video MP4</span>
                              </div>
                              <div className="text-[10px] text-neutral-400">Real Official Video · Offline + Device</div>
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
                              <span>MP3 Audio</span>
                              {downloadState?.status === 'completed' && (
                                <span className="text-[10px] text-emerald-400 font-semibold">Saved</span>
                              )}
                            </div>
                            <div className="text-[10px] text-neutral-400">Synced MP3 · Offline + Device</div>
                          </div>
                        </div>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Clean Visible Custom Volume Slider */}
            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={toggleMute}
                className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-white transition"
                title="Mute (M)"
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-cyan-300" />
                )}
              </button>

              <div className="relative w-24 sm:w-28 h-6 flex items-center group cursor-pointer">
                <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-violet-400 rounded-full"
                    style={{ width: `${effectiveVolume * 100}%` }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_8px_rgba(34,211,238,0.75)] border border-cyan-100 group-hover:scale-115 transition-transform"
                  style={{ left: `${effectiveVolume * 100}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={effectiveVolume}
                  onChange={(e) => setVolumeLevel(parseFloat(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  aria-label="Volume"
                />
              </div>

              <span className="text-[11px] font-mono tabular-nums text-neutral-300 w-9 text-right">
                {Math.round(effectiveVolume * 100)}%
              </span>
            </div>
          </div>
        </div>

        {/* Toggleable Up Next Queue Panel inside Full Player */}
        {showUpNextPanel && (
          <div className="rounded-2xl bg-[#0d0f20] border border-white/10 p-4 flex flex-col max-h-[68vh]">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3 gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">Up Next</h3>
                <p className="text-[11px] text-neutral-400 truncate">
                  {userInterestCluster || 'Active playback queue'}
                </p>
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
                      <img
                        src={getTrackArtwork(t)}
                        alt={t.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = generateDistinctiveArtworkUrl(t.title, t.artist);
                          if ((e.target as HTMLImageElement).src !== fb) {
                            (e.target as HTMLImageElement).src = fb;
                          }
                        }}
                        className="w-9 h-9 rounded-lg object-cover shrink-0 bg-neutral-900"
                      />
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
                      AI Smart Radio
                    </p>
                    <button
                      type="button"
                      onClick={refreshUserInterestUpcoming}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 hover:bg-violet-500/20 text-neutral-300 hover:text-violet-200 text-[10px] font-semibold transition cursor-pointer"
                      title="Refresh AI recommendations"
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
                        <img
                          src={getTrackArtwork(t)}
                          alt={t.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const fb = generateDistinctiveArtworkUrl(t.title, t.artist);
                            if ((e.target as HTMLImageElement).src !== fb) {
                              (e.target as HTMLImageElement).src = fb;
                            }
                          }}
                          className="w-9 h-9 rounded-lg object-cover shrink-0 bg-neutral-900"
                        />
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
