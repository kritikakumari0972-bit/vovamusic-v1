import React, { useState, useEffect } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ChevronUp,
  AlertCircle,
  X,
  ListMusic,
  SlidersHorizontal,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { audioEqualizerEngine } from '../../services/player/audioEqualizerEngine';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { LiveBeatVisualizer } from '../common/LiveBeatVisualizer';
import { useTrackBannerPalette } from '../../hooks/useTrackBannerPalette';
import { SONG_ENDING_TRANSITION_MS } from '../../services/player/trackTransition';
import { computeFlowOffsets } from '../../services/player/flowingBarMath';

export const MiniPlayer: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    volume,
    isMuted,
    playbackSpeed,
    showFullPlayer,
    togglePlayPause,
    seekTo,
    setVolumeLevel,
    toggleMute,
    nextTrack,
    previousTrack,
    setShowFullPlayer,
    showLyricsModal,
    setShowLyricsModal,
    setShowQueueDrawer,
    setShowEqualizerModal,
    eqEnabled,
    eqPreset,
    inPlayerVideoMode,
    queue,
    queueIndex,
    playbackError,
    dismissPlaybackError,
    isOfflinePlayback,
    resumedSessionNotice,
    dismissResumedSessionNotice,
    trackTransitionPhase,
    trackTransitionSeq,
  } = usePlayer();
  const { currentTime, duration } = usePlayerTime();

  const [imgError, setImgError] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const bannerPalette = useTrackBannerPalette(currentTrack, imgError);
  const prevTrackSnapshotRef = React.useRef<{ id: string; title: string; artwork: string } | null>(null);
  const [outgoingMiniCover, setOutgoingMiniCover] = useState<{ key: string; artwork: string; title: string } | null>(null);

  useEffect(() => {
    setImgError(false);
    setScrubTime(null);
  }, [currentTrack?.id, currentTrack?.artworkUrl, currentTrack?.highResArtworkUrl]);

  useEffect(() => {
    if (!currentTrack) {
      prevTrackSnapshotRef.current = null;
      return;
    }
    const nextArt = getTrackArtwork(currentTrack);
    const prev = prevTrackSnapshotRef.current;
    if (prev && prev.id !== currentTrack.id) {
      setOutgoingMiniCover({
        key: `${prev.id}-${trackTransitionSeq}`,
        artwork: prev.artwork,
        title: prev.title,
      });
      const timer = setTimeout(() => {
        setOutgoingMiniCover(null);
      }, SONG_ENDING_TRANSITION_MS);
      prevTrackSnapshotRef.current = {
        id: currentTrack.id,
        title: currentTrack.title,
        artwork: nextArt,
      };
      return () => clearTimeout(timer);
    }
    prevTrackSnapshotRef.current = {
      id: currentTrack.id,
      title: currentTrack.title,
      artwork: nextArt,
    };
  }, [currentTrack?.id, trackTransitionSeq]);

  if (!currentTrack) return null;

  const formatTime = (seconds: number) => {
    if (!isFinite(seconds) || isNaN(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const effectiveDuration =
    duration > 0 && isFinite(duration)
      ? duration
      : currentTrack.durationSeconds && currentTrack.durationSeconds > 0
      ? currentTrack.durationSeconds
      : 180;

  const displayedTime = scrubTime !== null ? scrubTime : currentTime;
  const progressRatio = Math.min(1, Math.max(0, displayedTime / effectiveDuration));
  const effectiveVolume = isMuted ? 0 : volume;
  const progressFlow = computeFlowOffsets(progressRatio);

  const artworkSrc = imgError
    ? generateDistinctiveArtworkUrl(currentTrack.title, currentTrack.artist)
    : getTrackArtwork(currentTrack);

  const upcomingCount = Math.max(
    0,
    queue.length - (queueIndex >= 0 ? queueIndex + 1 : 0)
  );

  const bannerStyle = {
    '--nm-song-primary': bannerPalette.primary,
    '--nm-song-secondary': bannerPalette.secondary,
    '--nm-song-tertiary': bannerPalette.tertiary,
    '--nm-song-glow': bannerPalette.glowStrong,
    '--nm-song-glow-soft': bannerPalette.glowSoft,
  } as React.CSSProperties;

  return (
    <div
      role="region"
      aria-label="Mini audio player"
      aria-hidden={showFullPlayer}
      data-banner-primary={bannerPalette.primary}
      data-banner-secondary={bannerPalette.secondary}
      data-transition-phase={trackTransitionPhase}
      style={bannerStyle}
      className={`fixed bottom-[calc(68px+env(safe-area-inset-bottom))] md:bottom-3.5 left-2.5 right-2.5 md:left-4 md:right-4 max-w-5xl mx-auto z-40 rounded-2xl border border-white/10 shadow-[0_14px_38px_rgba(0,0,0,0.56)] bg-[var(--nm-surface-mini-player)] backdrop-blur-xl select-none mini-player-enter transition-[opacity,transform,background-color,box-shadow] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        showFullPlayer
          ? 'opacity-0 translate-y-6 scale-[0.96] pointer-events-none'
          : 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
      }`}
    >
      {/* GPU-Cached Blurred Artwork Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden"
      >
        <img
          key={`mini-bg-${currentTrack.id}-${artworkSrc}`}
          src={artworkSrc}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover blur-2xl scale-125 opacity-32 saturate-150 transform-gpu"
        />
        <div className="absolute inset-0 bg-[var(--nm-surface-mini-scrim)]" />
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            isPlaying ? 'opacity-100' : 'opacity-55'
          }`}
          style={{
            background: `radial-gradient(ellipse at 18% 50%, ${bannerPalette.glowStrong}, transparent 58%), radial-gradient(ellipse at 82% 50%, ${bannerPalette.glowSoft}, transparent 58%)`,
          }}
        />
        <div
          className={`absolute inset-x-0 top-0 h-px transition-opacity duration-500 ${
            isPlaying ? 'opacity-40' : 'opacity-20'
          }`}
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${bannerPalette.primary} 35%, ${bannerPalette.secondary} 65%, transparent 100%)`,
          }}
        />
      </div>

      {/* Restored Previous Session Resume Banner */}
      {resumedSessionNotice && !playbackError && (
        <div className="relative z-10 rounded-t-2xl bg-cyan-950/75 border-b border-cyan-400/20 px-4 py-1 text-center text-[11px] text-cyan-100 flex items-center justify-center gap-2">
          <span className="truncate">{resumedSessionNotice}</span>
          <button
            type="button"
            onClick={togglePlayPause}
            className="nm-btn-accent px-2.5 py-0.5 rounded-md bg-gradient-to-b from-cyan-300 to-cyan-400 text-black font-bold text-[10px] hover:brightness-105 transition shrink-0 cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={dismissResumedSessionNotice}
            className="p-0.5 hover:text-white transition shrink-0 cursor-pointer"
            aria-label="Dismiss resumed session notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Dismissible Playback Error Alert */}
      {playbackError && (
        <div className="relative z-10 rounded-t-2xl bg-rose-950/85 border-b border-rose-500/20 px-4 py-1 text-center text-[11px] text-rose-200 flex items-center justify-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate">{playbackError}</span>
          <button
            type="button"
            onClick={dismissPlaybackError}
            className="p-0.5 hover:text-white transition shrink-0 cursor-pointer"
            aria-label="Dismiss playback notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Balanced 3-Zone Responsive Dock */}
      <div className="relative z-10 px-3 sm:px-4 pt-2 pb-1.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-4">
        {/* Left: Artwork + Track Identity (Tap to expand) */}
        <button
          type="button"
          onClick={() => setShowFullPlayer(true)}
          className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-left group rounded-xl p-1 -m-1 hover:bg-white/[0.05] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
          title="Open Full Player"
        >
          <div
            className={`nm-keep-dark relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden bg-neutral-900 border border-white/12 shrink-0 shadow-md transition-all duration-300 ${
              trackTransitionPhase === 'ending' ? 'nm-track-near-end' : ''
            }`}
          >
            {outgoingMiniCover && (
              <img
                key={outgoingMiniCover.key}
                src={outgoingMiniCover.artwork}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 z-20 w-full h-full object-cover nm-song-exit-mini"
              />
            )}
            <img
              key={`mini-art-${currentTrack.id}-${artworkSrc}`}
              src={artworkSrc}
              alt={currentTrack.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />

            {isPlaying && !isBuffering && (
              <div className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 border border-white/10 z-10">
                <LiveBeatVisualizer
                  isPlaying={isPlaying}
                  isVideoFallback={inPlayerVideoMode}
                  bars={3}
                  variant="compact"
                  palette={bannerPalette}
                  className="h-2.5"
                />
              </div>
            )}

            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center z-10">
              <ChevronUp className="w-4 h-4 text-white" />
            </div>
          </div>

          <div
            key={`mini-meta-${currentTrack.id}-${trackTransitionSeq}`}
            className={`min-w-0 flex-1 ${trackTransitionPhase === 'starting' ? 'nm-song-enter-mini' : ''}`}
          >
            <h4 className="font-bold text-xs sm:text-sm text-white truncate group-hover:text-cyan-300 transition-colors duration-200">
              {currentTrack.title}
            </h4>
            <p className="text-[11px] text-neutral-400 truncate mt-0.5">
              {currentTrack.artist}
              {isOfflinePlayback ? ' · Offline' : ''}
              {playbackSpeed !== 1 ? ` · ${playbackSpeed}x` : ''}
            </p>
          </div>
        </button>

        {/* Center: Clean Essential Transport Controls */}
        <div className="flex items-center justify-center justify-self-end sm:justify-self-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={previousTrack}
            className="nm-btn-transport w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full border border-white/10 text-neutral-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
            title="Previous track"
            aria-label="Previous track"
          >
            <SkipBack className="w-4 h-4 sm:w-[18px] sm:h-[18px] fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            style={{
              boxShadow: isPlaying
                ? `inset 0 1.5px 0 rgba(255,255,255,0.95), inset 0 -2px 0 rgba(15,23,42,0.2), 0 8px 20px rgba(0,0,0,0.45), 0 0 22px ${bannerPalette.glowStrong}`
                : undefined,
            }}
            className="nm-btn-cta w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] hover:opacity-95 flex items-center justify-center hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 cursor-pointer shrink-0"
            title={isBuffering ? 'Buffering...' : isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isBuffering ? (
              <SonicBufferingIndicator size="sm" variant="light" label="Loading song stream" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current translate-x-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            className="nm-btn-transport w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-full border border-white/10 text-neutral-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
            title="Next track"
            aria-label="Next track"
          >
            <SkipForward className="w-4 h-4 sm:w-[18px] sm:h-[18px] fill-current" />
          </button>

          <div className="flex sm:hidden items-center gap-1 ml-0.5">
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="nm-btn-glass relative w-8 h-8 flex items-center justify-center rounded-xl text-neutral-200 hover:text-white border border-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
              title="Play Queue"
              aria-label="Open Play Queue"
            >
              <ListMusic className="w-3.5 h-3.5" />
              {upcomingCount > 0 && (
                <span className="nm-keep-white absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-cyan-500 text-white text-[9px] font-bold font-mono flex items-center justify-center leading-none">
                  {upcomingCount > 99 ? '99' : upcomingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowFullPlayer(true)}
              className="nm-btn-glass w-8 h-8 flex items-center justify-center rounded-xl text-neutral-200 hover:text-white border border-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
              title="Expand Full Player"
              aria-label="Expand Full Player"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Timestamp, Default NovaMusic Volume Control & Smooth Expand Action */}
        <div className="hidden sm:flex items-center justify-end gap-2 text-neutral-400">
          <div className="hidden md:flex items-center gap-1 text-[11px] font-mono tabular-nums text-neutral-400 mr-1">
            <span className="text-neutral-200">{formatTime(displayedTime)}</span>
            <span className="text-neutral-600">/</span>
            <span>{formatTime(effectiveDuration)}</span>
          </div>

          <div className="hidden lg:flex items-center gap-2 pr-1">
            <button
              type="button"
              onClick={toggleMute}
              className="nm-btn-transport w-8 h-8 flex items-center justify-center rounded-lg border border-white/8 hover:text-white cursor-pointer"
              title="Mute (M)"
              aria-label={effectiveVolume === 0 ? 'Unmute' : 'Mute'}
            >
              {effectiveVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-cyan-300" />
              )}
            </button>
            <div className="relative w-24 h-8 flex items-center group cursor-pointer">
              <div
                data-testid="mini-volume-track"
                className="relative w-full h-1.5 bg-white/15 rounded-full overflow-hidden"
              >
                <div
                  data-testid="mini-volume-fill"
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-[width] duration-75"
                  style={{ width: `${effectiveVolume * 100}%` }}
                />
              </div>
              <span
                data-testid="mini-volume-thumb"
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-sm opacity-95 group-hover:scale-115 transition-transform"
                style={{ left: `${effectiveVolume * 100}%` }}
              />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={effectiveVolume}
                onChange={(e) => setVolumeLevel(parseFloat(e.target.value))}
                className="nm-volume-range absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                aria-label="Volume"
                aria-valuetext={`${Math.round(effectiveVolume * 100)}%`}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowLyricsModal(!showLyricsModal)}
            className={`nm-btn-glass w-9 h-9 flex items-center justify-center rounded-xl border hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer ${
              showLyricsModal
                ? 'text-cyan-300 border-cyan-400/40 bg-cyan-400/10'
                : 'text-neutral-200 hover:text-white border-white/12'
            }`}
            title="Lyrics (L)"
            aria-label="Open Lyrics"
            aria-pressed={showLyricsModal}
          >
            <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path d="M4 7h9M4 12h6.5M4 17h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M16.5 15.5V7.75l4-1.25v7.25" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="14.75" cy="16" r="2" fill="currentColor" />
              <circle cx="18.75" cy="14.25" r="1.75" fill="currentColor" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => {
              audioEqualizerEngine.resumeIfNeeded();
              setShowEqualizerModal(true);
            }}
            className={`nm-btn-glass w-9 h-9 flex items-center justify-center rounded-xl border hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer ${
              eqEnabled && eqPreset !== 'flat'
                ? 'text-cyan-300 border-cyan-400/40 bg-cyan-400/10'
                : 'text-neutral-200 hover:text-white border-white/12'
            }`}
            title="Equalizer"
            aria-label="Open Equalizer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(true)}
            className="nm-btn-glass relative h-9 px-2.5 flex items-center justify-center gap-1.5 rounded-xl text-neutral-200 hover:text-white border border-white/12 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
            title="Open Play Queue"
            aria-label="Open Play Queue"
          >
            <ListMusic className="w-4 h-4" />
            {upcomingCount > 0 && (
              <span className="text-[10px] font-mono font-bold tabular-nums text-cyan-300">
                {upcomingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowFullPlayer(true)}
            className="nm-btn-glass w-9 h-9 flex items-center justify-center rounded-xl text-neutral-200 hover:text-white border border-white/12 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
            title="Expand Full Player"
            aria-label="Expand Full Player"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Narrow GPU-Accelerated Flowing Song-Banner Neon Seek Progress Bar (Under Player) */}
      <div className="relative z-20 w-full px-3 sm:px-4 pb-1.5 pt-0.5">
        <div
          className="relative group w-full h-2.5 cursor-pointer flex items-center"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverPercent(pct * 100);
            setHoverTime(pct * effectiveDuration);
          }}
          onMouseLeave={() => setHoverTime(null)}
        >
          {hoverTime !== null && (
            <div
              className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-lg bg-[var(--nm-surface-elevated)] border border-[var(--nm-border-strong)] text-[10px] font-mono tabular-nums text-white pointer-events-none z-30 shadow-xl"
              style={{ left: `clamp(26px, ${hoverPercent}%, calc(100% - 26px))` }}
            >
              {formatTime(hoverTime)}
            </div>
          )}

          {/* Scoped Neon Glow Bloom Behind Played Progress Only */}
          <div
            data-testid="mini-player-progress-glow"
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[5px] group-hover:h-[7px] rounded-full overflow-hidden blur-[4px] transition-[opacity,height] duration-250 ${
              isPlaying ? 'opacity-90' : 'opacity-45'
            }`}
          >
            <div
              className="w-full h-full rounded-full overflow-hidden transition-transform duration-150 ease-linear"
              style={{ transform: progressFlow.maskTransform }}
            >
              <div
                className={`w-full h-full rounded-full nm-banner-flowing-bar ${
                  isPlaying ? 'nm-banner-flowing-bar-active' : ''
                }`}
                style={{ transform: progressFlow.barTransform }}
              />
            </div>
          </div>

          <div
            data-testid="mini-player-progress-track"
            className="relative w-full h-[3px] group-hover:h-1 bg-white/15 rounded-full overflow-hidden transition-[height] duration-200"
          >
            <div
              className="absolute inset-0 rounded-full overflow-hidden transition-transform duration-150 ease-linear"
              style={{ transform: progressFlow.maskTransform }}
            >
              <div
                data-testid="mini-player-flowing-bar"
                className={`w-full h-full rounded-full nm-banner-flowing-bar ${
                  isPlaying ? 'nm-banner-flowing-bar-active' : ''
                } transition-transform duration-150 ease-linear`}
                style={{ transform: progressFlow.barTransform }}
              />
            </div>
          </div>

          <span
            data-testid="mini-player-progress-head"
            aria-hidden="true"
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white transition-all duration-150 ${
              progressRatio > 0.004
                ? 'w-1.5 h-1.5 opacity-95 group-hover:w-2.5 group-hover:h-2.5 group-hover:scale-105'
                : 'w-2 h-2 opacity-0 group-hover:opacity-100'
            }`}
            style={{
              left: `${progressRatio * 100}%`,
              boxShadow: `0 0 8px ${bannerPalette.primary}, 0 0 3px rgba(255,255,255,0.95)`,
            }}
          />

          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.25}
            value={Math.min(displayedTime, effectiveDuration)}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setScrubTime(val);
              seekTo(val);
            }}
            onMouseUp={() => setScrubTime(null)}
            onTouchEnd={() => setScrubTime(null)}
            onBlur={() => setScrubTime(null)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
            aria-label="Seek track time"
            aria-valuetext={`${formatTime(displayedTime)} of ${formatTime(effectiveDuration)}`}
          />
        </div>
      </div>
    </div>
  );
};
