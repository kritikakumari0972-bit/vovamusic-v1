import React, { useState, useEffect, useMemo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Heart,
  MoreHorizontal,
  BarChart2,
  Maximize2,
  ListMusic,
  Disc3,
  UserCheck,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { Track } from '../../types/music';
import {
  getTrackArtwork,
  generateDistinctiveArtworkUrl,
  getArtistAvatarUrl,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import { MatchingEngine } from '../../services/api/matchingEngine';
import { useTrackBannerPalette } from '../../hooks/useTrackBannerPalette';
import { ArtworkNeonPalette } from '../../utils/artworkPalette';
import { computeFlowOffsets } from '../../services/player/flowingBarMath';

const RightSidebarTimeline: React.FC<{
  fallbackDuration: number;
  seekTo: (s: number) => void;
  formatTime: (s: number) => string;
  isPlaying: boolean;
  hasTrack: boolean;
  palette: ArtworkNeonPalette;
}> = ({ fallbackDuration, seekTo, formatTime, isPlaying, hasTrack, palette }) => {
  const { currentTime, duration } = usePlayerTime();
  const effectiveDuration =
    duration > 0 && isFinite(duration) ? duration : fallbackDuration || 200;
  const progressRatio = Math.min(1, Math.max(0, currentTime / effectiveDuration));
  const progressPercent = progressRatio * 100;
  const progressFlow = computeFlowOffsets(progressRatio);

  return (
    <div className="space-y-1 mb-3">
      <div
        className="relative group/bar w-full h-1.5 bg-white/10 rounded-full cursor-pointer flex items-center transition-[box-shadow,background] duration-300"
        style={{
          background: hasTrack
            ? `linear-gradient(90deg, ${palette.glowSoft} 0%, rgba(255,255,255,0.1) 100%)`
            : undefined,
          boxShadow: hasTrack && isPlaying ? `0 0 12px ${palette.glowSoft}` : undefined,
        }}
      >
        <div className="relative w-full h-full rounded-full overflow-hidden">
          <div
            className="absolute inset-0 rounded-full overflow-hidden transition-transform duration-150 ease-linear"
            style={{ transform: progressFlow.maskTransform }}
          >
            <div
              data-testid="sidebar-flowing-bar"
              className={`w-full h-full rounded-full ${
                hasTrack
                  ? `nm-banner-flowing-bar ${isPlaying ? 'nm-banner-flowing-bar-active' : ''}`
                  : 'bg-gradient-to-r from-cyan-400 to-violet-500'
              } transition-transform duration-150 ease-linear`}
              style={{ transform: progressFlow.barTransform }}
            />
          </div>
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white opacity-0 group-hover/bar:opacity-100 transition-opacity"
          style={{
            left: `${progressPercent}%`,
            boxShadow: hasTrack ? `0 0 10px ${palette.primary}` : undefined,
          }}
        />
        <input
          type="range"
          min={0}
          max={effectiveDuration}
          step={0.5}
          value={Math.min(currentTime, effectiveDuration)}
          onChange={(e) => seekTo(parseFloat(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label="Seek audio position"
        />
      </div>
      <div className="flex justify-between text-[11px] font-mono tabular-nums text-neutral-400">
        <span>{formatTime(currentTime)}</span>
        <span>{formatTime(effectiveDuration)}</span>
      </div>
    </div>
  );
};

export const RightSidebar: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    togglePlayPause,
    seekTo,
    previousTrack,
    nextTrack,
    toggleShuffle,
    isShuffled,
    cycleRepeatMode,
    repeatMode,
    playTrack,
    setShowFullPlayer,
    setShowQueueDrawer,
  } = usePlayer();

  const [isFav, setIsFav] = useState(false);
  const [activeTab, setActiveTab] = useState<'songs' | 'albums' | 'artists'>('songs');
  const [topChartsTracks, setTopChartsTracks] = useState<Track[]>([]);
  const [artistPortraitMap, setArtistPortraitMap] = useState<Record<string, string>>({});
  const [chartsLoading, setChartsLoading] = useState(true);
  const [nowPlayingImgError, setNowPlayingImgError] = useState(false);
  const bannerPalette = useTrackBannerPalette(currentTrack, nowPlayingImgError);

  useEffect(() => {
    let isMounted = true;
    fetch('/api/home/feed')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!isMounted || !data) return;
        if (Array.isArray(data.topCharts) && data.topCharts.length > 0) {
          setTopChartsTracks(data.topCharts);
        }
        if (Array.isArray(data.featuredArtists)) {
          const map: Record<string, string> = {};
          for (const art of data.featuredArtists) {
            const normImg = normalizeArtworkUrl(art?.imageUrl);
            if (art?.name && normImg) {
              map[MatchingEngine.normalize(art.name)] = normImg;
            }
          }
          setArtistPortraitMap(map);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setChartsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    setNowPlayingImgError(false);
    let cancelled = false;
    const syncFav = () => {
      if (currentTrack) {
        dbService.isFavorite(currentTrack.id).then((fav) => {
          if (!cancelled) setIsFav(fav);
        });
      } else {
        setIsFav(false);
      }
    };

    syncFav();
    const handleFavChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!currentTrack) return;
      if (detail?.cleared) {
        if (!cancelled) setIsFav(false);
        return;
      }
      if (!detail?.trackId || detail.trackId === currentTrack.id) {
        syncFav();
      }
    };

    window.addEventListener('novamusic:favorites-changed', handleFavChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', handleFavChanged);
    };
  }, [currentTrack?.id, currentTrack?.artworkUrl, currentTrack?.highResArtworkUrl]);

  const handleToggleFav = async () => {
    if (!currentTrack) return;
    const next = await dbService.toggleFavorite(currentTrack);
    setIsFav(next);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const uniqueAlbums = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of topChartsTracks) {
      if (
        !t.album ||
        isPlaylistOrCompilationAlbum(t.album, t.artist, t.title) ||
        isCompilationArtworkUrl(t.highResArtworkUrl || t.artworkUrl)
      ) {
        continue;
      }
      const albumKey = t.album.toLowerCase().trim();
      if (!map.has(albumKey)) map.set(albumKey, t);
    }
    return Array.from(map.values()).slice(0, 10);
  }, [topChartsTracks]);

  const uniqueArtists = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of topChartsTracks) {
      const primaryArtist = (t.artist || '').split(',')[0].trim().toLowerCase();
      if (primaryArtist && !map.has(primaryArtist)) {
        map.set(primaryArtist, t);
      }
    }
    return Array.from(map.values()).slice(0, 10);
  }, [topChartsTracks]);

  const nowPlayingCover = currentTrack
    ? nowPlayingImgError
      ? generateDistinctiveArtworkUrl(currentTrack.title, currentTrack.artist)
      : getTrackArtwork(currentTrack)
    : '';

  const visibleChartList =
    activeTab === 'albums'
      ? uniqueAlbums
      : activeTab === 'artists'
      ? uniqueArtists
      : topChartsTracks.slice(0, 10);

  const nowPlayingCardStyle = currentTrack
    ? ({
        '--nm-song-primary': bannerPalette.primary,
        '--nm-song-secondary': bannerPalette.secondary,
        '--nm-song-tertiary': bannerPalette.tertiary,
        '--nm-song-glow': bannerPalette.glowStrong,
        '--nm-song-glow-soft': bannerPalette.glowSoft,
      } as React.CSSProperties)
    : undefined;

  return (
    <aside className="nm-scroll-region hidden xl:flex flex-col w-[340px] shrink-0 h-full bg-[var(--nm-surface-right-sidebar)] border-l border-[var(--nm-border)] p-4 xl:pb-24 space-y-4 select-none overflow-y-auto transition-colors duration-200">
      {/* 1. Now Playing Card */}
      <div
        data-testid="sidebar-now-playing-card"
        data-banner-primary={currentTrack ? bannerPalette.primary : undefined}
        style={nowPlayingCardStyle}
        className="relative rounded-2xl bg-[var(--nm-surface-right-card)] border border-[var(--nm-border)] p-4 shadow-xl overflow-hidden group transition-[box-shadow,border-color] duration-500"
      >
        {currentTrack && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-50 transition-opacity duration-500"
            style={{
              background: `radial-gradient(ellipse at 20% 0%, ${bannerPalette.glowSoft}, transparent 60%), radial-gradient(ellipse at 85% 100%, ${bannerPalette.glowSoft}, transparent 58%)`,
            }}
          />
        )}
        <div className="relative z-10 flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span
              className="w-1.5 h-1.5 rounded-full transition-colors duration-300"
              style={{
                backgroundColor: currentTrack
                  ? bannerPalette.primary
                  : isPlaying
                  ? '#22d3ee'
                  : '#737373',
                boxShadow: currentTrack && isPlaying ? `0 0 8px ${bannerPalette.primary}` : undefined,
              }}
            />
            <span className="text-[11px] font-bold tracking-wider text-neutral-300 uppercase">
              {currentTrack ? (isPlaying ? 'Now Playing' : 'Paused') : 'Ready to Play'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="nm-btn-glass w-8 h-8 flex items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:text-white cursor-pointer"
              title="View Play Queue"
              aria-label="View Play Queue"
            >
              <ListMusic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowFullPlayer(true)}
              className="nm-btn-glass w-8 h-8 flex items-center justify-center rounded-lg border border-white/10 text-neutral-300 hover:text-white cursor-pointer"
              title="Expand Full Player"
              aria-label="Expand Full Player"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Album Artwork */}
        <div
          onClick={() => setShowFullPlayer(true)}
          className="nm-keep-dark relative z-10 aspect-[16/10] w-full rounded-xl overflow-hidden mb-3.5 cursor-pointer bg-gradient-to-br from-violet-950 via-neutral-900 to-black border border-white/10 group-hover:border-white/20 shadow-lg transition-all duration-300 flex items-center justify-center"
        >
          {nowPlayingCover ? (
            <img
              src={nowPlayingCover}
              alt={currentTrack?.title || 'Now Playing'}
              referrerPolicy="no-referrer"
              decoding="async"
              onError={() => setNowPlayingImgError(true)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-violet-300/70">
              <Disc3 className="w-10 h-10" />
              <span className="text-[11px] font-medium tracking-wide text-neutral-400">
                Choose a song to play
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />

          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/35">
            <div className="p-3 rounded-full bg-white text-black shadow-lg">
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-black" />
              ) : (
                <Play className="w-4 h-4 fill-black translate-x-0.5" />
              )}
            </div>
          </div>
        </div>

        {/* Title, Artist and Actions */}
        <div className="flex items-center justify-between mb-3 gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-sm text-white truncate font-['Plus_Jakarta_Sans']">
              {currentTrack?.title || 'Select any track'}
            </h3>
            <p className="text-xs text-neutral-400 truncate mt-0.5 font-medium">
              {currentTrack?.artist || 'Tap Play to start listening'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleFav}
              className={`nm-btn-transport w-8 h-8 flex items-center justify-center rounded-lg border border-white/10 cursor-pointer ${
                isFav ? 'text-rose-500 border-rose-500/30 bg-rose-500/10' : 'text-neutral-400 hover:text-white'
              }`}
              title="Favorite"
              aria-label="Favorite"
            >
              <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowFullPlayer(true)}
              className="nm-btn-transport w-8 h-8 flex items-center justify-center rounded-lg border border-white/10 text-neutral-400 hover:text-white cursor-pointer"
              title="More options"
              aria-label="More options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Progress Timeline (Isolated time updates) */}
        <div className="relative z-10">
          <RightSidebarTimeline
            fallbackDuration={currentTrack?.durationSeconds || 200}
            seekTo={seekTo}
            formatTime={formatTime}
            isPlaying={isPlaying}
            hasTrack={Boolean(currentTrack)}
            palette={bannerPalette}
          />
        </div>

        {/* Player Controls */}
        <div className="relative z-10 grid grid-cols-5 items-center justify-items-center pt-1">
          <button
            type="button"
            onClick={toggleShuffle}
            className={`nm-btn-transport w-9 h-9 flex items-center justify-center rounded-xl border border-white/10 cursor-pointer ${
              isShuffled ? 'text-cyan-400 bg-cyan-400/10 border-cyan-400/30' : 'text-neutral-400 hover:text-white'
            }`}
            title="Shuffle"
            aria-label="Shuffle"
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={previousTrack}
            className="nm-btn-transport w-9 h-9 flex items-center justify-center rounded-xl border border-white/10 text-neutral-300 hover:text-white cursor-pointer"
            title="Previous"
            aria-label="Previous"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            className="nm-btn-cta w-11 h-11 flex items-center justify-center rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] hover:opacity-95 hover:scale-105 cursor-pointer"
            title={isPlaying ? 'Pause' : 'Play'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current translate-x-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            className="nm-btn-transport w-9 h-9 flex items-center justify-center rounded-xl border border-white/10 text-neutral-300 hover:text-white cursor-pointer"
            title="Next"
            aria-label="Next"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={cycleRepeatMode}
            className={`nm-btn-transport w-9 h-9 flex items-center justify-center rounded-xl border border-white/10 cursor-pointer ${
              repeatMode !== 'off' ? 'text-violet-400 bg-violet-400/10 border-violet-400/30' : 'text-neutral-400 hover:text-white'
            }`}
            title="Repeat"
            aria-label="Repeat"
          >
            <Repeat className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. Top Charts Card */}
      <div className="flex-1 rounded-2xl bg-[var(--nm-surface-right-card-2)] border border-[var(--nm-border)] p-4 shadow-xl flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-cyan-400" />
            <h3 className="font-bold text-sm text-white tracking-tight font-['Plus_Jakarta_Sans']">
              Top Charts
            </h3>
          </div>
          <span className="text-[11px] font-medium text-neutral-400 tabular-nums">
            {visibleChartList.length} ranked
          </span>
        </div>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10 mb-3">
          {(['songs', 'albums', 'artists'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold capitalize transition whitespace-nowrap cursor-pointer ${
                activeTab === tab
                  ? 'nm-btn-glass bg-white/15 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Ranked List */}
        <div className="nm-scroll-region space-y-1.5 overflow-y-auto flex-1 pr-1">
          {chartsLoading && visibleChartList.length === 0 ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-12 rounded-xl bg-white/[0.04] animate-pulse"
                />
              ))}
            </div>
          ) : visibleChartList.length === 0 ? (
            <div className="text-center py-10 text-xs text-neutral-500">
              Live charts unavailable right now
            </div>
          ) : (
            visibleChartList.map((track, idx) => {
              const isCurrent = Boolean(
                currentTrack &&
                  (currentTrack.id === track.id ||
                    MatchingEngine.isSameRecording(currentTrack, track))
              );
              const primaryArtistName = track.artist.split(',')[0].trim();
              const verifiedArtistImg = artistPortraitMap[MatchingEngine.normalize(primaryArtistName)];
              const artworkSrc =
                activeTab === 'artists'
                  ? getArtistAvatarUrl(primaryArtistName, verifiedArtistImg)
                  : getTrackArtwork(track);
              const primaryLabel =
                activeTab === 'albums'
                  ? track.album || track.title
                  : activeTab === 'artists'
                  ? primaryArtistName
                  : track.title;
              const secondaryLabel =
                activeTab === 'albums'
                  ? track.artist
                  : activeTab === 'artists'
                  ? `Top hit: ${track.title}`
                  : track.artist;

              return (
                <div
                  key={`${activeTab}-${track.id}-${idx}`}
                  onClick={() => playTrack(track, topChartsTracks)}
                  className={`flex items-center justify-between p-2 rounded-xl transition cursor-pointer group ${
                    isCurrent
                      ? 'bg-violet-600/20 border border-violet-500/35 text-white'
                      : 'hover:bg-white/5 text-neutral-300 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`text-xs font-bold tabular-nums w-4 text-center shrink-0 ${
                        idx === 0
                          ? 'text-amber-400'
                          : idx === 1
                          ? 'text-cyan-400'
                          : idx === 2
                          ? 'text-fuchsia-400'
                          : 'text-neutral-500'
                      }`}
                    >
                      {idx + 1}
                    </span>

                    <div className="relative w-10 h-10 shrink-0">
                      <img
                        src={artworkSrc}
                        alt={primaryLabel}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className={`w-10 h-10 object-cover border border-white/10 ${
                          activeTab === 'artists' ? 'rounded-full' : 'rounded-lg'
                        }`}
                        onError={(e) => {
                          const fallback =
                            activeTab === 'artists'
                              ? getArtistAvatarUrl(primaryArtistName)
                              : generateDistinctiveArtworkUrl(track.title, track.artist);
                          if ((e.target as HTMLImageElement).src !== fallback) {
                            (e.target as HTMLImageElement).src = fallback;
                          }
                        }}
                      />
                      {activeTab === 'albums' && (
                        <Disc3 className="w-3 h-3 text-white/80 absolute bottom-0.5 right-0.5 drop-shadow" />
                      )}
                      {activeTab === 'artists' && (
                        <UserCheck className="w-3 h-3 text-cyan-300 absolute bottom-0 right-0 drop-shadow" />
                      )}
                    </div>

                  <div className="min-w-0">
                    <p
                      className={`text-xs font-semibold truncate ${
                        isCurrent ? 'text-cyan-300' : 'text-white'
                      }`}
                    >
                      {primaryLabel}
                    </p>
                    <p className="text-[11px] text-neutral-400 truncate">{secondaryLabel}</p>
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isCurrent && isPlaying) {
                      togglePlayPause();
                    } else {
                      playTrack(track, topChartsTracks);
                    }
                  }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                    isCurrent && isPlaying
                      ? 'nm-btn-cta bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)]'
                      : 'nm-btn-glass text-neutral-200 border border-white/10 group-hover:bg-[var(--nm-cta-bg)] group-hover:text-[var(--nm-cta-text)]'
                  }`}
                  title={`Play ${track.title}`}
                >
                  {isCurrent && isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current translate-x-0.5" />
                  )}
                </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
};
