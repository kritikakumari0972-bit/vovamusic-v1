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
  SlidersHorizontal,
} from 'lucide-react';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { Track } from '../../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { LiveBeatVisualizer } from '../common/LiveBeatVisualizer';
import { EQ_PRESETS } from '../../services/player/audioEqualizerEngine';

const FALLBACK_CHARTS: Track[] = [
  {
    id: 'chart-1',
    title: 'Aaj Ki Raat',
    artist: 'Madhubanti Bagchi',
    album: 'Stree 2',
    durationSeconds: 228,
    artworkUrl: generateDistinctiveArtworkUrl('Aaj Ki Raat', 'Madhubanti Bagchi'),
    primarySource: 'saavn',
    playbackType: 'full',
    hasOfficialVideo: true,
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: 'aaj-ki-raat',
        streamUrl: '/api/stream/audio?title=Aaj%20Ki%20Raat&artist=Madhubanti%20Bagchi',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
  },
  {
    id: 'chart-2',
    title: 'Beautiful Things',
    artist: 'Benson Boone',
    album: 'Fireworks & Rollerblades',
    durationSeconds: 180,
    artworkUrl: generateDistinctiveArtworkUrl('Beautiful Things', 'Benson Boone'),
    primarySource: 'saavn',
    playbackType: 'full',
    hasOfficialVideo: true,
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: 'beautiful-things',
        streamUrl: '/api/stream/audio?title=Beautiful%20Things&artist=Benson%20Boone',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
  },
  {
    id: 'chart-3',
    title: 'Lover',
    artist: 'Diljit Dosanjh',
    album: 'MoonChild Era',
    durationSeconds: 215,
    artworkUrl: generateDistinctiveArtworkUrl('Lover', 'Diljit Dosanjh'),
    primarySource: 'saavn',
    playbackType: 'full',
    hasOfficialVideo: true,
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: 'diljit-lover',
        streamUrl: '/api/stream/audio?title=Lover&artist=Diljit%20Dosanjh',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
  },
  {
    id: 'chart-4',
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    album: 'Aashiqui 2',
    durationSeconds: 262,
    artworkUrl: generateDistinctiveArtworkUrl('Tum Hi Ho', 'Arijit Singh'),
    primarySource: 'saavn',
    playbackType: 'full',
    hasOfficialVideo: true,
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: 'arijit-tum-hi-ho',
        streamUrl: '/api/stream/audio?title=Tum%20Hi%20Ho&artist=Arijit%20Singh',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
  },
  {
    id: 'chart-5',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
    durationSeconds: 200,
    artworkUrl: generateDistinctiveArtworkUrl('Blinding Lights', 'The Weeknd'),
    primarySource: 'saavn',
    playbackType: 'full',
    hasOfficialVideo: true,
    availableSources: [
      {
        provider: 'saavn',
        providerTrackId: 'blinding-lights-weeknd',
        streamUrl: '/api/stream/audio?title=Blinding%20Lights&artist=The%20Weeknd',
        isFullTrack: true,
        isDownloadable: true,
      },
    ],
  },
];

const RightSidebarTimeline: React.FC<{
  fallbackDuration: number;
  seekTo: (s: number) => void;
  formatTime: (s: number) => string;
}> = ({ fallbackDuration, seekTo, formatTime }) => {
  const { currentTime, duration } = usePlayerTime();
  const effectiveDuration =
    duration > 0 && isFinite(duration) ? duration : fallbackDuration || 200;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  return (
    <div className="space-y-1 mb-3">
      <div className="relative group/bar w-full h-1.5 bg-white/10 rounded-full cursor-pointer flex items-center">
        <div
          className="h-full bg-gradient-to-r from-cyan-400 to-violet-500 rounded-full relative"
          style={{ width: `${progressPercent}%` }}
        >
          <span className="absolute right-0 -top-1 w-3 h-3 rounded-full bg-white opacity-0 group-hover/bar:opacity-100 transition-opacity" />
        </div>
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
    setShowEqualizerModal,
    eqEnabled,
    eqPreset,
    inPlayerVideoMode,
  } = usePlayer();

  const [isFav, setIsFav] = useState(false);
  const [activeTab, setActiveTab] = useState<'songs' | 'albums' | 'artists'>('songs');
  const [topChartsTracks, setTopChartsTracks] = useState<Track[]>(FALLBACK_CHARTS);
  const [nowPlayingImgError, setNowPlayingImgError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetch('/api/home/feed')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (isMounted && Array.isArray(data?.topCharts) && data.topCharts.length > 0) {
          setTopChartsTracks(data.topCharts);
        }
      })
      .catch(() => {});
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

  const activeEqLabel = !eqEnabled
    ? 'Off'
    : eqPreset === 'custom'
    ? 'Custom'
    : EQ_PRESETS[eqPreset].label;

  const uniqueAlbums = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of topChartsTracks) {
      const albumKey = (t.album || t.title).toLowerCase().trim();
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
    : generateDistinctiveArtworkUrl('NovaMusic', 'Select any track');

  const visibleChartList =
    activeTab === 'albums'
      ? uniqueAlbums
      : activeTab === 'artists'
      ? uniqueArtists
      : topChartsTracks.slice(0, 10);

  return (
    <aside className="hidden xl:flex flex-col w-[340px] shrink-0 h-full bg-[#080516]/94 border-l border-white/8 p-4 xl:pb-24 space-y-4 select-none overflow-y-auto">
      {/* 1. Now Playing Card */}
      <div className="relative rounded-2xl bg-[#100a26]/80 border border-white/10 p-4 shadow-xl overflow-hidden group">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPlaying ? 'bg-cyan-400' : 'bg-neutral-500'
              }`}
            />
            <span className="text-[11px] font-bold tracking-wider text-neutral-300 uppercase">
              {currentTrack ? (isPlaying ? 'Now Playing' : 'Paused') : 'Ready to Play'}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowQueueDrawer(true)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition"
              title="View Play Queue"
              aria-label="View Play Queue"
            >
              <ListMusic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowFullPlayer(true)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white transition"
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
          className="relative aspect-[16/10] w-full rounded-xl overflow-hidden mb-3.5 cursor-pointer bg-neutral-900 border border-white/10 group-hover:border-white/20 transition-all"
        >
          <img
            src={nowPlayingCover}
            alt={currentTrack?.title || 'Now Playing'}
            referrerPolicy="no-referrer"
            onError={() => setNowPlayingImgError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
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
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1 min-w-0 pr-2">
            <h3 className="font-bold text-sm text-white truncate font-['Plus_Jakarta_Sans']">
              {currentTrack?.title || 'Select any track'}
            </h3>
            <p className="text-xs text-neutral-400 truncate mt-0.5 font-medium">
              {currentTrack?.artist || 'Tap Play to start listening'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={handleToggleFav}
              className={`p-1.5 rounded-lg transition ${
                isFav ? 'text-rose-500' : 'text-neutral-400 hover:text-white'
              }`}
              title="Favorite"
            >
              <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
            </button>
            <button
              onClick={() => setShowFullPlayer(true)}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white transition"
              title="More options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Progress Timeline (Isolated time updates) */}
        <RightSidebarTimeline
          fallbackDuration={currentTrack?.durationSeconds || 200}
          seekTo={seekTo}
          formatTime={formatTime}
        />

        {/* Player Controls */}
        <div className="flex items-center justify-between px-2 mb-3">
          <button
            onClick={toggleShuffle}
            className={`p-1.5 rounded-lg transition ${
              isShuffled ? 'text-cyan-400' : 'text-neutral-400 hover:text-white'
            }`}
            title="Shuffle"
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            onClick={previousTrack}
            className="p-1.5 rounded-lg text-neutral-300 hover:text-white transition"
            title="Previous"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={togglePlayPause}
            className="p-3 rounded-full bg-white text-black hover:bg-neutral-100 active:scale-95 transition shadow-lg"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-black" />
            ) : (
              <Play className="w-5 h-5 fill-black translate-x-0.5" />
            )}
          </button>

          <button
            onClick={nextTrack}
            className="p-1.5 rounded-lg text-neutral-300 hover:text-white transition"
            title="Next"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={cycleRepeatMode}
            className={`p-1.5 rounded-lg transition ${
              repeatMode !== 'off' ? 'text-violet-400' : 'text-neutral-400 hover:text-white'
            }`}
            title="Repeat"
          >
            <Repeat className="w-4 h-4" />
          </button>
        </div>

        {/* Live Beat-Synced Equalizer Spectrum */}
        <div className="pt-2.5 border-t border-white/8 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-neutral-400 font-medium">
              Beat Spectrum · {activeEqLabel}
            </span>
            <button
              type="button"
              onClick={() => setShowEqualizerModal(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-cyan-300 border border-white/10 hover:border-cyan-400/35 text-[11px] font-semibold transition cursor-pointer"
              title="Open Audio Equalizer"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Equalizer</span>
            </button>
          </div>
          <div
            onClick={() => setShowEqualizerModal(true)}
            className="cursor-pointer rounded-xl bg-black/25 px-2 py-1.5 border border-white/5 hover:border-cyan-400/25 transition"
            title="Click to tune Equalizer"
          >
            <LiveBeatVisualizer
              isPlaying={isPlaying}
              isVideoFallback={inPlayerVideoMode}
              bars={28}
              variant="bars"
              className="h-9"
            />
          </div>
        </div>
      </div>

      {/* 2. Top Charts Card */}
      <div className="flex-1 rounded-2xl bg-[#0d0f22] border border-white/10 p-4 shadow-xl flex flex-col min-h-0">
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
        <div className="flex items-center p-1 rounded-xl bg-white/5 border border-white/10 mb-3">
          {(['songs', 'albums', 'artists'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold capitalize transition whitespace-nowrap ${
                activeTab === tab
                  ? 'bg-white/15 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Ranked List */}
        <div className="space-y-1.5 overflow-y-auto flex-1 pr-1">
          {visibleChartList.map((track, idx) => {
            const isCurrent =
              currentTrack?.id === track.id ||
              currentTrack?.title.toLowerCase() === track.title.toLowerCase();
            const artworkSrc = getTrackArtwork(track);
            const primaryLabel =
              activeTab === 'albums'
                ? track.album || track.title
                : activeTab === 'artists'
                ? track.artist.split(',')[0].trim()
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
                      className={`w-10 h-10 object-cover border border-white/10 ${
                        activeTab === 'artists' ? 'rounded-full' : 'rounded-lg'
                      }`}
                      onError={(e) => {
                        const fallback = generateDistinctiveArtworkUrl(track.title, track.artist);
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
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${
                    isCurrent && isPlaying
                      ? 'bg-white text-black'
                      : 'bg-white/10 text-neutral-200 group-hover:bg-white group-hover:text-black'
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
          })}
        </div>
      </div>
    </aside>
  );
};
