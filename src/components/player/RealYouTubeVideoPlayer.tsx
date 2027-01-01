import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ExternalLink, Play, Pause, Loader2, AlertCircle } from 'lucide-react';
import { ExternalVideoController } from '../../services/player/playerContext';
import { openExternalLink } from '../../utils/nativeSaveFile';
import { isValidYouTubeVideoId } from '../../utils/officialVideoMatcher';

interface RealYouTubeVideoPlayerProps {
  trackId: string;
  videoId: string;
  title: string;
  artist: string;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  playbackSpeed: number;
  initialTimeSeconds: number;
  onRegisterController: (controller: ExternalVideoController | null) => void;
  onSuspendAudio: (suspended: boolean, resumeSeekTime?: number, forTrackId?: string) => void;
  onSyncTime: (currentTime: number, duration?: number) => void;
  onStatePlayingChange: (playing: boolean) => void;
  onStateBufferingChange: (buffering: boolean) => void;
  onVideoEnded: () => void;
  onTogglePlayPause: () => void;
  onSwitchToArtwork?: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          host?: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onApiChange?: (event: { target: YTPlayerInstance }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED: -1;
        ENDED: 0;
        PLAYING: 1;
        PAUSED: 2;
        BUFFERING: 3;
        CUED: 5;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  setPlaybackRate: (rate: number) => void;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  setPlaybackQualityRange?: (minQuality: string, maxQuality: string) => void;
  getPlaybackQuality?: () => string;
  getAvailableQualityLevels?: () => string[];
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  unloadModule?: (moduleName: string) => void;
  setOption?: (moduleName: string, option: string, value: unknown) => void;
  destroy: () => void;
}

const HD_QUALITY_PRIORITY = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720'];

function formatYtQualityLabel(q?: string): string {
  switch (q) {
    case 'highres':
    case 'hd2160':
      return '4K UHD';
    case 'hd1440':
      return '1440p QHD';
    case 'hd1080':
      return '1080p HD';
    case 'hd720':
      return '720p HD';
    default:
      return '1080p HD';
  }
}

function enforceHighDefQuality(
  yt: YTPlayerInstance | null | undefined,
  mode: 'hd1080' | 'auto'
): string {
  if (!yt) return mode === 'hd1080' ? '1080p HD' : 'Auto';
  try {
    const levels = yt.getAvailableQualityLevels?.() || [];
    if (mode === 'hd1080') {
      const target =
        HD_QUALITY_PRIORITY.find((lvl) => levels.includes(lvl)) || 'hd1080';
      const minQ = levels.includes('hd1080') ? 'hd1080' : target;
      yt.setPlaybackQualityRange?.(minQ, target);
      yt.setPlaybackQuality?.(target);
      const current = yt.getPlaybackQuality?.();
      return current && HD_QUALITY_PRIORITY.includes(current)
        ? formatYtQualityLabel(current)
        : formatYtQualityLabel(target);
    } else {
      yt.setPlaybackQualityRange?.('small', 'highres');
      const current = yt.getPlaybackQuality?.();
      return current ? formatYtQualityLabel(current) : 'Auto';
    }
  } catch {
    return mode === 'hd1080' ? '1080p HD' : 'Auto';
  }
}

function disableYouTubeCaptions(yt: YTPlayerInstance | null | undefined) {
  if (!yt) return;
  try {
    yt.setOption?.('captions', 'track', {});
  } catch {}
  try {
    yt.setOption?.('cc', 'track', {});
  } catch {}
  try {
    yt.unloadModule?.('captions');
  } catch {}
  try {
    yt.unloadModule?.('cc');
  } catch {}
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeAPI(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let fallbackCheck = 0;
    let timeoutId = 0;

    const cleanup = () => {
      if (fallbackCheck) window.clearInterval(fallbackCheck);
      if (timeoutId) window.clearTimeout(timeoutId);
    };

    const resolveOnce = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const rejectOnce = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      ytApiPromise = null;
      const failedScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (failedScript && !window.YT?.Player) {
        failedScript.remove();
      }
      reject(err);
    };

    const existingReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof existingReady === 'function') {
        try {
          existingReady();
        } catch {}
      }
      resolveOnce();
    };

    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        script.remove();
        rejectOnce(new Error('Could not load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }

    fallbackCheck = window.setInterval(() => {
      if (window.YT?.Player) {
        resolveOnce();
      }
    }, 120);

    timeoutId = window.setTimeout(() => {
      if (!window.YT?.Player) {
        rejectOnce(new Error('YouTube Player API timed out'));
      }
    }, 12000);
  });

  return ytApiPromise;
}

export const RealYouTubeVideoPlayer: React.FC<RealYouTubeVideoPlayerProps> = ({
  trackId,
  videoId,
  title,
  artist,
  isPlaying,
  volume,
  isMuted,
  playbackSpeed,
  initialTimeSeconds,
  onRegisterController,
  onSuspendAudio,
  onSyncTime,
  onStatePlayingChange,
  onStateBufferingChange,
  onVideoEnded,
  onTogglePlayPause,
  onSwitchToArtwork,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const lastKnownTimeRef = useRef<number>(initialTimeSeconds || 0);
  const isPlayingRef = useRef(isPlaying);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const speedRef = useRef(playbackSpeed);

  isPlayingRef.current = isPlaying;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  speedRef.current = playbackSpeed;

  const [isReady, setIsReady] = useState(false);
  const [embedErrorCode, setEmbedErrorCode] = useState<number | null>(null);
  const [qualityMode, setQualityMode] = useState<'hd1080' | 'auto'>('hd1080');
  const [qualityBadge, setQualityBadge] = useState<string>('1080p HD');
  const qualityModeRef = useRef<'hd1080' | 'auto'>('hd1080');
  qualityModeRef.current = qualityMode;

  const callbacksRef = useRef({
    onRegisterController,
    onSuspendAudio,
    onSyncTime,
    onStatePlayingChange,
    onStateBufferingChange,
    onVideoEnded,
  });
  callbacksRef.current = {
    onRegisterController,
    onSuspendAudio,
    onSyncTime,
    onStatePlayingChange,
    onStateBufferingChange,
    onVideoEnded,
  };

  const applyVolume = useCallback((p: YTPlayerInstance, vol: number, muted: boolean) => {
    try {
      if (muted || vol <= 0) {
        p.mute();
        p.setVolume(0);
      } else {
        p.unMute();
        p.setVolume(Math.round(Math.max(0, Math.min(1, vol)) * 100));
      }
    } catch {}
  }, []);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | null = null;
    setIsReady(false);
    setEmbedErrorCode(null);

    const safeVideoId = isValidYouTubeVideoId(videoId) ? videoId.trim() : '';
    if (!safeVideoId) {
      setEmbedErrorCode(2);
      callbacksRef.current.onStateBufferingChange(false);
      callbacksRef.current.onRegisterController(null);
      return;
    }

    // Pause background MP3 stream immediately so only the official YouTube music video audio plays
    callbacksRef.current.onSuspendAudio(true, undefined, trackId);

    loadYouTubeIframeAPI()
      .then(() => {
        if (cancelled || !containerRef.current || !window.YT?.Player) return;

        containerRef.current.replaceChildren();
        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        containerRef.current.appendChild(mountNode);

        const player = new window.YT.Player(mountNode, {
          videoId: safeVideoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: isPlayingRef.current ? 1 : 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            rel: 0,
            iv_load_policy: 3,
            cc_load_policy: 0,
            hl: 'en',
            playsinline: 1,
            enablejsapi: 1,
            vq: 'hd1080',
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              const yt = ev.target;
              playerRef.current = yt;
              setIsReady(true);
              callbacksRef.current.onStateBufferingChange(false);

              disableYouTubeCaptions(yt);
              setQualityBadge(enforceHighDefQuality(yt, qualityModeRef.current));
              applyVolume(yt, volumeRef.current, isMutedRef.current);
              try {
                yt.setPlaybackRate(speedRef.current);
              } catch {}

              if (initialTimeSeconds > 1.5) {
                try {
                  yt.seekTo(initialTimeSeconds, true);
                  lastKnownTimeRef.current = initialTimeSeconds;
                } catch {}
              }

              const dur = yt.getDuration?.() || 0;
              if (dur > 0 && isFinite(dur)) {
                callbacksRef.current.onSyncTime(lastKnownTimeRef.current, dur);
              }

              const controller: ExternalVideoController = {
                play: () => {
                  try {
                    yt.playVideo();
                  } catch {}
                },
                pause: () => {
                  try {
                    yt.pauseVideo();
                  } catch {}
                },
                seekTo: (sec: number) => {
                  try {
                    yt.seekTo(Math.max(0, sec), true);
                    lastKnownTimeRef.current = Math.max(0, sec);
                  } catch {}
                },
                getCurrentTime: () => {
                  try {
                    return yt.getCurrentTime?.() || lastKnownTimeRef.current;
                  } catch {
                    return lastKnownTimeRef.current;
                  }
                },
                getDuration: () => {
                  try {
                    return yt.getDuration?.() || 0;
                  } catch {
                    return 0;
                  }
                },
                setVolume: (vol: number, muted: boolean) => {
                  applyVolume(yt, vol, muted);
                },
                setPlaybackRate: (spd: number) => {
                  try {
                    yt.setPlaybackRate(spd);
                  } catch {}
                },
              };
              callbacksRef.current.onRegisterController(controller);

              if (isPlayingRef.current) {
                try {
                  yt.playVideo();
                } catch {}
              } else {
                try {
                  yt.pauseVideo();
                } catch {}
              }

              pollTimer = window.setInterval(() => {
                if (cancelled) return;
                try {
                  const t = yt.getCurrentTime?.() || 0;
                  const d = yt.getDuration?.() || 0;
                  if (isFinite(t)) {
                    lastKnownTimeRef.current = t;
                    callbacksRef.current.onSyncTime(t, d > 0 && isFinite(d) ? d : undefined);
                  }
                } catch {}
              }, 250);
            },
            onApiChange: (ev) => {
              if (!cancelled) {
                disableYouTubeCaptions(ev.target);
                setQualityBadge(enforceHighDefQuality(ev.target, qualityModeRef.current));
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const state = ev.data;
              if (state === 1) {
                disableYouTubeCaptions(ev.target);
                setQualityBadge(enforceHighDefQuality(ev.target, qualityModeRef.current));
                callbacksRef.current.onStateBufferingChange(false);
                callbacksRef.current.onStatePlayingChange(true);
                const d = ev.target.getDuration?.() || 0;
                const t = ev.target.getCurrentTime?.() || 0;
                if (isFinite(t)) {
                  lastKnownTimeRef.current = t;
                  callbacksRef.current.onSyncTime(t, d > 0 && isFinite(d) ? d : undefined);
                }
              } else if (state === 2) {
                callbacksRef.current.onStateBufferingChange(false);
                callbacksRef.current.onStatePlayingChange(false);
              } else if (state === 3) {
                setQualityBadge(enforceHighDefQuality(ev.target, qualityModeRef.current));
                callbacksRef.current.onStateBufferingChange(true);
              } else if (state === 0) {
                callbacksRef.current.onStateBufferingChange(false);
                callbacksRef.current.onVideoEnded();
              }
            },
            onError: (ev) => {
              if (cancelled) return;
              const code = typeof ev?.data === 'number' ? ev.data : 150;
              if (pollTimer !== null) {
                window.clearInterval(pollTimer);
                pollTimer = null;
              }
              if (playerRef.current) {
                try {
                  playerRef.current.destroy();
                } catch {}
                playerRef.current = null;
              }
              containerRef.current?.replaceChildren();
              setIsReady(false);
              setEmbedErrorCode(code);
              callbacksRef.current.onStateBufferingChange(false);
              callbacksRef.current.onRegisterController(null);
              // Hand audio back immediately so music never dies if owner blocked embed
              callbacksRef.current.onSuspendAudio(false, lastKnownTimeRef.current, trackId);
            },
          },
        });
        playerRef.current = player;
        const iframe = containerRef.current?.querySelector('iframe');
        if (iframe) {
          iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        }
      })
      .catch(() => {
        if (!cancelled) {
          containerRef.current?.replaceChildren();
          setIsReady(false);
          setEmbedErrorCode(500);
          callbacksRef.current.onRegisterController(null);
          callbacksRef.current.onSuspendAudio(false, lastKnownTimeRef.current, trackId);
        }
      });

    return () => {
      cancelled = true;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      let exitTime = lastKnownTimeRef.current;
      if (playerRef.current) {
        try {
          const cur = playerRef.current.getCurrentTime?.();
          if (typeof cur === 'number' && isFinite(cur) && cur >= 0) {
            exitTime = cur;
          }
        } catch {}
        try {
          playerRef.current.destroy();
        } catch {}
        playerRef.current = null;
      }
      callbacksRef.current.onRegisterController(null);
      callbacksRef.current.onSuspendAudio(false, exitTime, trackId);
    };
  }, [trackId, videoId, applyVolume]);

  // Keep YouTube volume synced when user slides volume or toggles mute
  useEffect(() => {
    if (playerRef.current && isReady) {
      applyVolume(playerRef.current, volume, isMuted);
    }
  }, [volume, isMuted, isReady, applyVolume]);

  // Keep YouTube playback rate synced
  useEffect(() => {
    if (playerRef.current && isReady) {
      try {
        playerRef.current.setPlaybackRate(playbackSpeed);
      } catch {}
    }
  }, [playbackSpeed, isReady]);

  const safeWatchId = isValidYouTubeVideoId(videoId) ? videoId.trim() : '';
  const watchUrl = safeWatchId ? `https://www.youtube.com/watch?v=${safeWatchId}` : '';

  return (
    <div className="relative w-full h-full bg-black overflow-hidden">
      {/* Live Official YouTube Video Frame (kept mounted so React never reconciles the imperative iframe) */}
      <div
        ref={containerRef}
        className={
          embedErrorCode !== null
            ? 'hidden'
            : 'w-full h-full [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0'
        }
      />

      {/* Loading spinner before YouTube player finishes initializing */}
      {embedErrorCode === null && !isReady && (
        <div className="absolute inset-0 z-10 bg-[#070912]/90 flex items-center justify-center pointer-events-none">
          <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
        </div>
      )}

      {/* Top-left 1080p Full HD Lock / Auto Quality Toggle */}
      {embedErrorCode === null && isReady && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const nextMode = qualityMode === 'hd1080' ? 'auto' : 'hd1080';
            setQualityMode(nextMode);
            if (playerRef.current) {
              const label = enforceHighDefQuality(playerRef.current, nextMode);
              setQualityBadge(nextMode === 'auto' ? `Auto · ${label}` : label);
            }
          }}
          className="absolute top-3 left-3 z-30 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/80 hover:bg-black/95 border border-white/15 text-[11px] font-bold text-cyan-300 transition cursor-pointer"
          title={
            qualityMode === 'hd1080'
              ? 'Locked to Full HD (click for Auto)'
              : 'Adaptive quality (click to lock 1080p HD)'
          }
        >
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
          <span>{qualityBadge}</span>
        </button>
      )}

      {/* Clean full-surface play/pause overlay wired directly to master controls */}
      {embedErrorCode === null && (
        <div
          onClick={onTogglePlayPause}
          className="absolute inset-0 z-20 cursor-pointer flex items-center justify-center group/ytoverlay"
          title={isPlaying ? 'Click to Pause' : 'Click to Play'}
        >
          <div
            className={`p-4 rounded-full bg-black/65 text-white transition-[opacity,transform] duration-200 border border-white/15 ${
              isPlaying
                ? 'opacity-0 group-hover/ytoverlay:opacity-90 scale-90 group-hover/ytoverlay:scale-100'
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
      )}

      {/* Clean fallback overlay when an official video cannot be embedded */}
      {embedErrorCode !== null && (
        <div className="absolute inset-0 z-30 w-full h-full flex flex-col items-center justify-center bg-[#080a14] text-center px-6 py-4 gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md">
            <p className="text-sm font-bold text-white">
              Video unavailable here
            </p>
            <p className="text-xs text-neutral-400">
              Embedded playback is restricted for "{title}" by {artist}. Audio continues uninterrupted.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {watchUrl && (
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalLink(watchUrl);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Watch on YouTube</span>
              </a>
            )}
            {onSwitchToArtwork && (
              <button
                type="button"
                onClick={onSwitchToArtwork}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-neutral-200 text-xs font-semibold transition cursor-pointer"
              >
                Back to Artwork
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
