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
  SlidersHorizontal,
  ListMusic,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { LiveBeatVisualizer } from '../common/LiveBeatVisualizer';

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
    setShowEqualizerModal,
    setShowQueueDrawer,
    queue,
    queueIndex,
    eqEnabled,
    eqPreset,
    playbackError,
    dismissPlaybackError,
    isOfflinePlayback,
  } = usePlayer();
  const { currentTime, duration } = usePlayerTime();

  const [imgError, setImgError] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  useEffect(() => {
    setImgError(false);
    setScrubTime(null);
  }, [currentTrack?.id, currentTrack?.artworkUrl, currentTrack?.highResArtworkUrl]);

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

  const artworkSrc = imgError
    ? generateDistinctiveArtworkUrl(currentTrack.title, currentTrack.artist)
    : getTrackArtwork(currentTrack);

  const upcomingCount = Math.max(
    0,
    queue.length - (queueIndex >= 0 ? queueIndex + 1 : 0)
  );

  return (
    <div
      role="region"
      aria-label="Mini audio player"
      aria-hidden={showFullPlayer}
      className={`fixed bottom-[68px] md:bottom-3.5 left-2.5 right-2.5 md:left-4 md:right-4 max-w-5xl mx-auto z-40 rounded-2xl border border-[var(--nm-border-strong)] bg-[var(--nm-surface-mini-player)] shadow-[0_18px_48px_rgba(0,0,0,0.45)] select-none mini-player-enter transition-[opacity,transform,background-color] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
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
          src={artworkSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover blur-2xl scale-125 opacity-28 saturate-150 transform-gpu"
        />
        <div className="absolute inset-0 bg-[var(--nm-surface-mini-scrim)]" />
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${
            isPlaying ? 'opacity-100' : 'opacity-50'
          }`}
          style={{
            background:
              'radial-gradient(ellipse at 18% 50%, var(--nm-accent-glow), transparent 58%), radial-gradient(ellipse at 82% 50%, var(--nm-secondary-glow), transparent 58%)',
          }}
        />
        <div
          className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/35 to-transparent transition-opacity duration-500 ${
            isPlaying ? 'opacity-100' : 'opacity-40'
          }`}
        />
      </div>

      {/* GPU-Accelerated Edge Seek Progress Bar */}
      <div
        className="relative z-20 group w-full h-2 -mt-0.5 pt-0.5 px-3 cursor-pointer flex items-center"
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
            className="absolute -top-8 -translate-x-1/2 px-2 py-0.5 rounded-lg bg-[var(--nm-surface-elevated)] border border-[var(--nm-border-strong)] text-[10px] font-mono tabular-nums text-white pointer-events-none z-30 shadow-xl"
            style={{ left: `clamp(26px, ${hoverPercent}%, calc(100% - 26px))` }}
          >
            {formatTime(hoverTime)}
          </div>
        )}

        <div className="relative w-full h-1 group-hover:h-1.5 bg-white/10 rounded-full overflow-hidden transition-[height] duration-150">
          <div
            className="w-full h-full origin-left bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400 rounded-full will-change-transform transition-transform duration-150 ease-linear"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>

        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-[0_0_12px_rgba(34,211,238,0.9)] opacity-0 group-hover:opacity-100 scale-75 group-hover:scale-100 transition-all duration-150"
          style={{ left: `calc(12px + (100% - 24px) * ${progressRatio})` }}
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

      {/* Dismissible Playback Error Alert */}
      {playbackError && (
        <div className="relative z-10 bg-rose-950/85 border-b border-rose-500/20 px-4 py-1 text-center text-[11px] text-rose-200 flex items-center justify-center gap-2">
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
      <div className="relative z-10 px-3 sm:px-4 pt-1 pb-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-4">
        {/* Left: Artwork + Track Identity (Tap to expand) */}
        <button
          type="button"
          key={`mini-meta-${currentTrack.id}`}
          onClick={() => setShowFullPlayer(true)}
          className="flex items-center gap-3 min-w-0 text-left group rounded-xl p-1 -m-1 hover:bg-white/[0.05] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 sonic-enter cursor-pointer"
          title="Open Full Player"
        >
          <div
            className={`nm-keep-dark relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden bg-neutral-900 shrink-0 shadow-lg border transition-all duration-300 ${
              isPlaying
                ? 'border-cyan-400/45 shadow-[0_0_20px_var(--nm-secondary-glow)]'
                : 'border-white/12'
            }`}
          >
            <img
              src={artworkSrc}
              alt={currentTrack.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />

            {isPlaying && !isBuffering && (
              <div className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 border border-white/10">
                <LiveBeatVisualizer
                  isPlaying={isPlaying}
                  bars={3}
                  variant="compact"
                  className="h-2.5"
                />
              </div>
            )}

            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
              <ChevronUp className="w-4 h-4 text-white" />
            </div>
          </div>

          <div className="min-w-0 flex-1">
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
        <div className="flex flex-col items-center justify-center gap-0.5 justify-self-end sm:justify-self-center">
          <div className="flex items-center gap-1 sm:gap-2.5">
            <button
              type="button"
              onClick={previousTrack}
              className="p-2 rounded-full text-neutral-300 hover:text-white hover:bg-white/8 active:scale-90 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
              title="Previous track"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4 sm:w-[18px] sm:h-[18px] fill-current" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] hover:opacity-90 flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 cursor-pointer ${
                isPlaying
                  ? 'shadow-[0_0_24px_var(--nm-secondary-glow)]'
                  : 'shadow-lg'
              }`}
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
              className="p-2 rounded-full text-neutral-300 hover:text-white hover:bg-white/8 active:scale-90 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
              title="Next track"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4 sm:w-[18px] sm:h-[18px] fill-current" />
            </button>

            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="sm:hidden relative p-2 rounded-full text-neutral-300 hover:text-white hover:bg-white/8 active:scale-90 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
              title="Play Queue"
              aria-label="Open Play Queue"
            >
              <ListMusic className="w-4 h-4" />
              {upcomingCount > 0 && (
                <span className="nm-keep-white absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-cyan-500 text-white text-[9px] font-bold font-mono flex items-center justify-center">
                  {upcomingCount > 99 ? '99' : upcomingCount}
                </span>
              )}
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-neutral-400">
            <span className="text-neutral-200">{formatTime(displayedTime)}</span>
            <span className="text-neutral-600">/</span>
            <span>{formatTime(effectiveDuration)}</span>
          </div>
        </div>

        {/* Right: GPU Volume Control & Smooth Expand Action */}
        <div className="hidden sm:flex items-center justify-end gap-2.5 text-neutral-400">
          <div className="hidden lg:flex items-center gap-2 pr-1">
            <button
              type="button"
              onClick={toggleMute}
              className="p-1.5 rounded-lg hover:bg-white/8 hover:text-white transition cursor-pointer"
              title="Mute (M)"
              aria-label={effectiveVolume === 0 ? 'Unmute' : 'Mute'}
            >
              {effectiveVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-cyan-300" />
              )}
            </button>
            <div className="relative w-24 h-5 flex items-center group cursor-pointer">
              <div className="w-full h-1.5 bg-white/14 rounded-full overflow-hidden">
                <div
                  className="w-full h-full origin-left bg-gradient-to-r from-cyan-400 to-violet-400 rounded-full will-change-transform transition-transform duration-75"
                  style={{ transform: `scaleX(${effectiveVolume})` }}
                />
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow opacity-90 group-hover:scale-115 transition-transform"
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
                aria-valuetext={`${Math.round(effectiveVolume * 100)}%`}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowQueueDrawer(true)}
            className="relative flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-neutral-200 hover:text-white border border-white/10 transition-all duration-200 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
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
            onClick={() => setShowEqualizerModal(true)}
            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer ${
              eqEnabled && eqPreset !== 'flat'
                ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/35'
                : 'bg-white/[0.06] hover:bg-white/[0.14] text-neutral-200 hover:text-white border-white/10'
            }`}
            title="Audio Equalizer"
            aria-label="Open Audio Equalizer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowFullPlayer(true)}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-neutral-200 hover:text-white border border-white/10 transition-all duration-200 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 cursor-pointer"
            title="Expand Full Player"
            aria-label="Expand Full Player"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
