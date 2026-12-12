import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Play,
  Pause,
  ChevronRight,
  Flame,
  Heart,
  Music,
  Globe,
  Radio,
  Headphones,
  Zap,
  Smile,
  Compass,
  TrendingUp,
  Disc3,
  Plus,
  Users,
  Clock,
  ListMusic,
  DownloadCloud,
  Maximize2,
} from 'lucide-react';
import { Playlist, Track } from '../../types/music';
import { usePlayer, usePlayerTime } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { loadPlaybackSession, SavedPlaybackSession } from '../../services/player/playbackMemory';
import {
  buildRecentSessionCards,
  formatRelativeSessionTime,
  formatSessionDuration,
  HistorySessionEntry,
  resolveActiveSessionDisplay,
} from '../../services/player/sessionMetrics';
import { ActiveNavTab } from '../layout/Sidebar';
import {
  getTrackArtwork,
  generateDistinctiveArtworkUrl,
  getArtistAvatarUrl,
  normalizeArtworkUrl,
} from '../../utils/artworkHelper';
import { useTrackBannerPalette } from '../../hooks/useTrackBannerPalette';
import { MatchingEngine } from '../../services/api/matchingEngine';
import { SearchOrchestrator } from '../../services/api/searchOrchestrator';
import { SonicFetchingAnimation, SonicBufferingIndicator } from '../common/SonicFetchingAnimation';

import animeCoupleVioletImg from '../../assets/images/anime_couple_violet_1795010896657.jpg';
import animeBalconyGirlImg from '../../assets/images/anime_violet_hero_1795010613240.jpg';
import animeMoonBoyImg from '../../assets/images/hero_anime_spotlight_1794733792852.jpg';

type HomeFilterTab = 'all' | 'national' | 'international' | 'moods';

interface TopThoughtBanner {
  id: string;
  headlineTop: string;
  headlineAccent: string;
  thought: string;
  image: string;
  objectPosClass: string;
}

const TOP_THOUGHT_BANNERS: readonly TopThoughtBanner[] = [
  {
    id: 'shared-frequency',
    headlineTop: 'Feel the music',
    headlineAccent: 'like never before',
    thought:
      'Feel the music like never before — every note stays with you long after the song fades.',
    image: animeCoupleVioletImg,
    objectPosClass: 'object-[68%_22%] sm:object-[68%_center]',
  },
  {
    id: 'balcony-skyline',
    headlineTop: 'City lights fade when',
    headlineAccent: 'the right melody starts',
    thought:
      'Leave the noise behind and carry your favorite chorus into the night.',
    image: animeBalconyGirlImg,
    objectPosClass: 'object-[66%_22%] sm:object-[66%_center]',
  },
  {
    id: 'moonlit-pulse',
    headlineTop: 'Under quiet moonlight,',
    headlineAccent: 'every beat feels closer',
    thought:
      'Great music finds the part of you that needed peace all along.',
    image: animeMoonBoyImg,
    objectPosClass: 'object-[70%_20%] sm:object-[70%_center]',
  },
];

interface HomeViewProps {
  onNavigate: (tab: ActiveNavTab) => void;
  onOpenArtist: (artistName: string) => void;
  onOpenAlbum: (albumTitle: string) => void;
  onOpenPlaylist?: (playlist: Playlist) => void;
}

interface HomeFeaturedArtist {
  id: string;
  name: string;
  imageUrl: string;
  genre?: string;
  region?: 'national' | 'international' | 'moods';
  fanCount?: number;
  popularTrack?: string;
  verified?: boolean;
}

function formatCompactFans(count?: number): string {
  if (!count || count <= 0) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M fans`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}K fans`;
  return `${count} fans`;
}

function formatDuration(secs?: number): string {
  if (!secs || isNaN(secs) || secs <= 0) return '3:30';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatStorageSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb < 1 && mb > 0 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

interface HomeActiveSessionCardProps {
  savedSession: SavedPlaybackSession | null;
  fallbackQueue: Track[];
  onOpenArtist: (artistName: string) => void;
}

const HomeActiveSessionCard: React.FC<HomeActiveSessionCardProps> = React.memo(({
  savedSession,
  fallbackQueue,
  onOpenArtist,
}) => {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    togglePlayPause,
    playTrack,
    setShowFullPlayer,
  } = usePlayer();
  const { currentTime, duration } = usePlayerTime();
  const [imgError, setImgError] = useState(false);

  const activeSession = useMemo(
    () =>
      resolveActiveSessionDisplay({
        currentTrack,
        liveTimeSeconds: currentTime,
        liveDurationSeconds: duration,
        savedSession,
      }),
    [currentTrack, currentTime, duration, savedSession]
  );

  useEffect(() => {
    setImgError(false);
  }, [activeSession?.track.id, activeSession?.track.artworkUrl]);

  const palette = useTrackBannerPalette(activeSession?.track ?? null, imgError);

  if (!activeSession) {
    return null;
  }

  const { track, positionSeconds, durationSeconds, progressPercent, isLive, savedAt } = activeSession;
  const artworkSrc = imgError
    ? generateDistinctiveArtworkUrl(track.title, track.artist)
    : getTrackArtwork(track);
  const isTrackCurrentlyLoaded = Boolean(
    currentTrack && (currentTrack.id === track.id || MatchingEngine.isSameRecording(currentTrack, track))
  );
  const showPauseIcon = isTrackCurrentlyLoaded && isPlaying;
  const showBuffering = isTrackCurrentlyLoaded && isBuffering;

  const handlePrimarySessionAction = () => {
    if (isTrackCurrentlyLoaded) {
      togglePlayPause();
    } else {
      playTrack(track, fallbackQueue.length > 0 ? fallbackQueue : [track]);
    }
  };

  return (
    <div
      data-testid="home-active-session-card"
      className="nm-card-tactile relative overflow-hidden rounded-2xl border border-[var(--nm-border-strong)] bg-[var(--nm-surface-card)] p-4 sm:p-5 flex flex-col justify-between gap-4"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background: `radial-gradient(ellipse at 12% 15%, ${palette.glowSoft}, transparent 58%), radial-gradient(ellipse at 92% 95%, ${palette.glowSoft}, transparent 60%)`,
        }}
      />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="text-xs font-bold tracking-tight text-cyan-300">
          {isLive ? (isPlaying ? 'Now Playing' : 'Paused Session') : 'Resume Session'}
        </span>
        <span className="text-[11px] font-mono tabular-nums text-neutral-400">
          {savedAt ? formatRelativeSessionTime(savedAt) : formatSessionDuration(durationSeconds)}
        </span>
      </div>

      <div className="relative z-10 flex items-center gap-3.5 min-w-0">
        <button
          type="button"
          onClick={() => (isTrackCurrentlyLoaded ? setShowFullPlayer(true) : handlePrimarySessionAction())}
          className="nm-keep-dark relative w-16 h-16 sm:w-18 sm:h-18 rounded-xl overflow-hidden bg-neutral-900 border border-white/15 shrink-0 shadow-lg cursor-pointer group"
          title="Open in Full Player"
        >
          <img
            src={artworkSrc}
            alt={track.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          {showPlayingBadge(showPauseIcon, showBuffering)}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <h3
            className="text-base sm:text-lg font-extrabold text-white truncate font-['Plus_Jakarta_Sans']"
            title={track.title}
          >
            {track.title}
          </h3>
          <button
            type="button"
            onClick={() => onOpenArtist(track.artist.split(',')[0].trim())}
            className="text-xs text-neutral-300 hover:text-white truncate block text-left transition cursor-pointer"
          >
            {track.artist}
          </button>

          {/* Session Timestamp Progress */}
          <div className="pt-1.5 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${progressPercent}%`,
                  background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary})`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-neutral-400">
              <span>{formatSessionDuration(positionSeconds)}</span>
              <span>{formatSessionDuration(durationSeconds)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handlePrimarySessionAction}
          className="nm-btn-cta inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer"
        >
          {showBuffering ? (
            <SonicBufferingIndicator size="xs" variant="light" label={`Loading ${track.title}`} />
          ) : showPauseIcon ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current" />
          )}
          <span>{showPauseIcon ? 'Pause' : isLive ? 'Resume' : 'Resume Track'}</span>
        </button>

        {isTrackCurrentlyLoaded && (
          <button
            type="button"
            onClick={() => setShowFullPlayer(true)}
            className="nm-btn-glass inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/12 text-xs font-semibold text-neutral-200 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Expand</span>
          </button>
        )}
      </div>
    </div>
  );
});

function showPlayingBadge(isPlaying: boolean, isBuffering: boolean) {
  if (!isPlaying && !isBuffering) return null;
  return (
    <div className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 border border-white/10">
      {isBuffering ? (
        <SonicBufferingIndicator size="xs" variant="dark" label="Buffering" />
      ) : (
        <div className="h-2.5 flex items-end gap-0.5">
          <span className="w-0.5 h-full bg-cyan-400 rounded-full eq-bar-1" />
          <span className="w-0.5 h-full bg-cyan-400 rounded-full eq-bar-2" />
          <span className="w-0.5 h-full bg-violet-400 rounded-full eq-bar-3" />
        </div>
      )}
    </div>
  );
}

interface HomeTrackCardProps {
  track: Track;
  queue: Track[];
  accentBorderClass?: string;
  onOpenArtist: (artistName: string) => void;
}

const HomeTrackCard: React.FC<HomeTrackCardProps> = React.memo(({
  track,
  queue,
  accentBorderClass = 'hover:border-white/25',
  onOpenArtist,
}) => {
  const { playTrack, currentTrack, isPlaying, isBuffering, togglePlayPause } = usePlayer();
  const [imgError, setImgError] = useState(false);
  const [isFav, setIsFav] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [track.id, track.artworkUrl, track.highResArtworkUrl]);

  useEffect(() => {
    let cancelled = false;
    const syncFav = () => {
      dbService.isFavorite(track.id).then((fav) => {
        if (!cancelled) setIsFav(fav);
      });
    };
    syncFav();

    const handleFavChanged = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.cleared) {
        if (!cancelled) setIsFav(false);
        return;
      }
      if (!detail?.trackId || detail.trackId === track.id) {
        if (typeof detail?.isFavorite === 'boolean') {
          if (!cancelled) setIsFav(detail.isFavorite);
        } else {
          syncFav();
        }
      }
    };

    window.addEventListener('novamusic:favorites-changed', handleFavChanged);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', handleFavChanged);
    };
  }, [track.id]);

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = await dbService.toggleFavorite(track);
    setIsFav(next);
  };

  const isCurrent = Boolean(
    currentTrack &&
      (currentTrack.id === track.id || MatchingEngine.isSameRecording(currentTrack, track))
  );
  const isThisPlaying = isCurrent && isPlaying;
  const isThisBuffering = isCurrent && isBuffering;

  const artworkSrc = imgError
    ? generateDistinctiveArtworkUrl(track.title, track.artist)
    : getTrackArtwork(track);

  return (
    <div
      onClick={() => (isCurrent ? togglePlayPause() : playTrack(track, queue))}
      className={`nm-card-tactile group relative rounded-xl sm:rounded-2xl border p-2 sm:p-2.5 transition-all duration-200 cursor-pointer hover:-translate-y-0.5 ${
        isCurrent
          ? 'border-cyan-400/60 bg-[var(--nm-surface-card-active)]'
          : `bg-[var(--nm-surface-card)] border-[var(--nm-border)] hover:bg-[var(--nm-surface-card-hover)] ${accentBorderClass}`
      }`}
    >
      <div className="nm-keep-dark relative aspect-square w-full rounded-lg sm:rounded-xl overflow-hidden mb-2 sm:mb-2.5 bg-neutral-900">
        <img
          src={artworkSrc}
          alt={track.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent opacity-80 group-hover:opacity-95 transition-opacity" />

        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={isFav ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
          title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          className={`nm-btn-transport absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border border-white/15 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer ${
            isFav
              ? 'bg-black/80 text-rose-500 opacity-100'
              : 'bg-black/65 text-white/85 hover:text-rose-400 opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isFav ? 'fill-rose-500' : ''}`} />
        </button>

        {(isThisPlaying || isThisBuffering) && (
          <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 h-5 sm:h-6 flex items-center bg-black/80 px-1.5 sm:px-2 rounded-md border border-white/10">
            {isThisBuffering ? (
              <SonicBufferingIndicator size="xs" variant="dark" label={`Loading ${track.title}`} />
            ) : (
              <div className="h-3 sm:h-3.5 flex items-end gap-0.5">
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-1" />
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-2" />
                <span className="w-1 h-full bg-cyan-400 rounded-full eq-bar-3" />
                <span className="w-1 h-full bg-violet-400 rounded-full eq-bar-4" />
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isCurrent) {
              togglePlayPause();
            } else {
              playTrack(track, queue);
            }
          }}
          aria-label={
            isThisBuffering
              ? `Loading ${track.title}`
              : isThisPlaying
              ? `Pause ${track.title}`
              : `Play ${track.title}`
          }
          className={`absolute bottom-1.5 right-1.5 sm:bottom-2 sm:right-2 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 cursor-pointer ${
            isThisBuffering || isThisPlaying
              ? 'nm-btn-accent bg-cyan-400 text-black opacity-100 scale-100'
              : 'nm-btn-cta bg-white text-black opacity-95 group-hover:opacity-100 group-hover:scale-105'
          }`}
        >
          {isThisBuffering ? (
            <SonicBufferingIndicator size="xs" variant="light" label={`Loading ${track.title}`} />
          ) : isThisPlaying ? (
            <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-black" />
          ) : (
            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-black translate-x-0.5" />
          )}
        </button>
      </div>

      <h4
        className={`font-semibold text-xs sm:text-[13px] truncate font-['Plus_Jakarta_Sans'] leading-snug ${
          isCurrent ? 'text-cyan-300' : 'text-white'
        }`}
        title={track.title}
      >
        {track.title}
      </h4>

      <div className="flex items-center justify-between gap-1.5 sm:gap-2 mt-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenArtist(track.artist.split(',')[0].trim());
          }}
          className="text-[11px] text-neutral-400 hover:text-white truncate text-left transition cursor-pointer"
          title={track.artist}
        >
          {track.artist}
        </button>
        <span className="text-[10px] font-mono tabular-nums text-neutral-500 shrink-0">
          {formatDuration(track.durationSeconds)}
        </span>
      </div>
    </div>
  );
});

interface CategorySectionProps {
  sectionId?: string;
  categoryKey: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  tracks: Track[];
  accentBorderClass?: string;
  onOpenArtist: (artistName: string) => void;
  onLoadMore: (categoryKey: string) => Promise<void>;
  isLoadingMore: boolean;
}

const CategorySection: React.FC<CategorySectionProps> = ({
  sectionId,
  categoryKey,
  title,
  subtitle,
  icon,
  tracks,
  accentBorderClass,
  onOpenArtist,
  onLoadMore,
  isLoadingMore,
}) => {
  const { playTrack } = usePlayer();
  if (!tracks || tracks.length === 0) return null;

  return (
    <section id={sectionId} className="space-y-2.5 sm:space-y-3.5 scroll-mt-6">
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <div className="shrink-0">{icon}</div>
          <div className="min-w-0">
            <h3 className="text-[13px] sm:text-base font-bold text-white tracking-tight font-['Plus_Jakarta_Sans'] truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="hidden sm:block text-[11px] text-neutral-400 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => playTrack(tracks[0], tracks)}
            className="nm-btn-glass inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/10 text-[11px] font-semibold text-neutral-200 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Play All</span>
          </button>

          <button
            type="button"
            onClick={() => onLoadMore(categoryKey)}
            disabled={isLoadingMore}
            className="nm-btn-glass inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-white/10 text-[11px] font-semibold text-neutral-200 whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            {isLoadingMore ? (
              <SonicBufferingIndicator size="xs" variant="dark" label="Loading more songs" />
            ) : (
              <Plus className="w-3 h-3" />
            )}
            <span className="hidden sm:inline">More Songs</span>
            <span className="sm:hidden">More</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        {tracks.map((track, idx) => (
          <HomeTrackCard
            key={`${track.id}-${idx}`}
            track={track}
            queue={tracks}
            accentBorderClass={accentBorderClass}
            onOpenArtist={onOpenArtist}
          />
        ))}
      </div>
    </section>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onOpenArtist,
  onOpenPlaylist,
}) => {
  const { currentTrack, isPlaying, playTrack, togglePlayPause } = usePlayer();

  const [activeFilter, setActiveFilter] = useState<HomeFilterTab>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [loadingCategoryMap, setLoadingCategoryMap] = useState<Record<string, boolean>>({});
  const [categoryPageMap, setCategoryPageMap] = useState<Record<string, number>>({});

  const [trendingTracks, setTrendingTracks] = useState<Track[]>([]);
  const [featuredArtists, setFeaturedArtists] = useState<HomeFeaturedArtist[]>([]);
  const [hydratedPortraits, setHydratedPortraits] = useState<
    Record<string, { imageUrl: string; fanCount?: number }>
  >({});
  const attemptedPortraitsRef = useRef<Set<string>>(new Set());
  const [showAllHomeArtists, setShowAllHomeArtists] = useState(false);
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);

  // Real Listening Sessions & Library Vault state
  const [savedSession, setSavedSession] = useState<SavedPlaybackSession | null>(() =>
    loadPlaybackSession()
  );
  const [historyItems, setHistoryItems] = useState<HistorySessionEntry[]>([]);
  const [favoritesCount, setFavoritesCount] = useState(0);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [downloadsSummary, setDownloadsSummary] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });

  // National categories
  const [nationalBolly, setNationalBolly] = useState<Track[]>([]);
  const [nationalPunjabi, setNationalPunjabi] = useState<Track[]>([]);
  const [nationalHaryanvi, setNationalHaryanvi] = useState<Track[]>([]);
  const [nationalDevotional, setNationalDevotional] = useState<Track[]>([]);
  const [nationalRegional, setNationalRegional] = useState<Track[]>([]);

  // International & Mood categories
  const [internationalGlobal, setInternationalGlobal] = useState<Track[]>([]);
  const [internationalPop, setInternationalPop] = useState<Track[]>([]);
  const [internationalPhonk, setInternationalPhonk] = useState<Track[]>([]);
  const [internationalRomantic, setInternationalRomantic] = useState<Track[]>([]);
  const [internationalRelax, setInternationalRelax] = useState<Track[]>([]);
  const [internationalSad, setInternationalSad] = useState<Track[]>([]);
  const [internationalMotivational, setInternationalMotivational] = useState<Track[]>([]);
  const [internationalRock, setInternationalRock] = useState<Track[]>([]);
  const [internationalElectronic, setInternationalElectronic] = useState<Track[]>([]);

  const slideCount = TOP_THOUGHT_BANNERS.length;

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveBannerIdx((prev) => (prev + 1) % slideCount);
    }, 7500);
    return () => clearInterval(timer);
  }, [slideCount]);

  const syncSessionsAndVault = useCallback(async () => {
    try {
      setSavedSession(loadPlaybackSession());
      const [hist, favs, pls, dls] = await Promise.all([
        dbService.getHistory(24),
        dbService.getFavorites(),
        dbService.getPlaylists(),
        dbService.getDownloads(),
      ]);
      setHistoryItems(hist);
      setFavoritesCount(favs.length);
      setPlaylists([...pls].sort((a, b) => b.updatedAt - a.updatedAt));
      setDownloadsSummary({
        count: dls.length,
        totalBytes: dls.reduce((acc, item) => acc + (item.fileSizeBytes || 0), 0),
      });
    } catch {
      // keep existing local state
    }
  }, []);

  useEffect(() => {
    syncSessionsAndVault();
    const handleSync = () => {
      syncSessionsAndVault();
    };
    window.addEventListener('novamusic:history-changed', handleSync);
    window.addEventListener('novamusic:favorites-changed', handleSync);
    window.addEventListener('novamusic:playlists-changed', handleSync);
    window.addEventListener('novamusic:downloads-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:history-changed', handleSync);
      window.removeEventListener('novamusic:favorites-changed', handleSync);
      window.removeEventListener('novamusic:playlists-changed', handleSync);
      window.removeEventListener('novamusic:downloads-changed', handleSync);
    };
  }, [syncSessionsAndVault]);

  const applyFeedPayload = useCallback((data: any) => {
    if (!data) return;
    if (Array.isArray(data.trending)) setTrendingTracks(data.trending);
    if (Array.isArray(data.featuredArtists)) setFeaturedArtists(data.featuredArtists);
    if (data.national) {
      if (Array.isArray(data.national.bollywood)) setNationalBolly(data.national.bollywood);
      if (Array.isArray(data.national.punjabi)) setNationalPunjabi(data.national.punjabi);
      if (Array.isArray(data.national.haryanvi)) setNationalHaryanvi(data.national.haryanvi);
      if (Array.isArray(data.national.devotional)) setNationalDevotional(data.national.devotional);
      if (Array.isArray(data.national.regional)) setNationalRegional(data.national.regional);
    }
    if (data.international) {
      if (Array.isArray(data.international.global)) setInternationalGlobal(data.international.global);
      if (Array.isArray(data.international.pop)) setInternationalPop(data.international.pop);
      if (Array.isArray(data.international.phonk)) setInternationalPhonk(data.international.phonk);
      if (Array.isArray(data.international.romantic)) setInternationalRomantic(data.international.romantic);
      if (Array.isArray(data.international.relax)) setInternationalRelax(data.international.relax);
      if (Array.isArray(data.international.sad)) setInternationalSad(data.international.sad);
      if (Array.isArray(data.international.motivational)) {
        setInternationalMotivational(data.international.motivational);
      }
      if (Array.isArray(data.international.rock)) setInternationalRock(data.international.rock);
      if (Array.isArray(data.international.electronic)) {
        setInternationalElectronic(data.international.electronic);
      }
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetch('/api/home/feed')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isMounted || !data) return;
        applyFeedPayload(data);
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [applyFeedPayload]);

  const mergeUniqueAppend = (existing: Track[], incoming: Track[]): Track[] => {
    const seenIds = new Set(existing.map((t) => t.id));
    const seenKeys = new Set(
      existing.map(
        (t) =>
          `${MatchingEngine.extractCoreTitle(t.title)}:::${MatchingEngine.extractPrimaryArtist(t.artist)}`
      )
    );
    const additions: Track[] = [];
    for (const item of incoming) {
      const tk = `${MatchingEngine.extractCoreTitle(item.title)}:::${MatchingEngine.extractPrimaryArtist(item.artist)}`;
      if (seenIds.has(item.id) || (tk !== ':::' && seenKeys.has(tk))) continue;
      seenIds.add(item.id);
      seenKeys.add(tk);
      additions.push(item);
    }
    return [...existing, ...additions];
  };

  const handleLoadMoreCategory = async (categoryKey: string) => {
    if (loadingCategoryMap[categoryKey]) return;
    const nextPage = (categoryPageMap[categoryKey] || 0) + 1;
    setLoadingCategoryMap((prev) => ({ ...prev, [categoryKey]: true }));
    try {
      const res = await fetch(
        `/api/home/category-more?category=${encodeURIComponent(categoryKey)}&page=${nextPage}`
      );
      if (res.ok) {
        const data = await res.json();
        const incoming: Track[] = Array.isArray(data?.tracks) ? data.tracks : [];
        if (incoming.length > 0) {
          const setters: Record<string, React.Dispatch<React.SetStateAction<Track[]>>> = {
            trending: setTrendingTracks,
            bollywood: setNationalBolly,
            punjabi: setNationalPunjabi,
            haryanvi: setNationalHaryanvi,
            devotional: setNationalDevotional,
            regional: setNationalRegional,
            global: setInternationalGlobal,
            pop: setInternationalPop,
            phonk: setInternationalPhonk,
            romantic: setInternationalRomantic,
            relax: setInternationalRelax,
            sad: setInternationalSad,
            motivational: setInternationalMotivational,
            rock: setInternationalRock,
            electronic: setInternationalElectronic,
          };
          const setter = setters[categoryKey];
          if (setter) {
            setter((prev) => mergeUniqueAppend(prev, incoming));
          }
          setCategoryPageMap((prev) => ({ ...prev, [categoryKey]: nextPage }));
        }
      }
    } catch {
      // ignore fetch error
    } finally {
      setLoadingCategoryMap((prev) => ({ ...prev, [categoryKey]: false }));
    }
  };

  const activeBanner = TOP_THOUGHT_BANNERS[activeBannerIdx % TOP_THOUGHT_BANNERS.length];

  const showNational = activeFilter === 'all' || activeFilter === 'national';
  const showInternational = activeFilter === 'all' || activeFilter === 'international';
  const showMoods = activeFilter === 'all' || activeFilter === 'moods';

  const activeFilterQueue = useMemo(() => {
    if (activeFilter === 'national') {
      return [
        ...nationalBolly,
        ...nationalPunjabi,
        ...nationalHaryanvi,
        ...nationalRegional,
        ...nationalDevotional,
      ];
    }
    if (activeFilter === 'international') {
      return [
        ...internationalGlobal,
        ...internationalPop,
        ...internationalRock,
        ...internationalElectronic,
      ];
    }
    if (activeFilter === 'moods') {
      return [
        ...internationalPhonk,
        ...internationalRomantic,
        ...internationalRelax,
        ...internationalSad,
        ...internationalMotivational,
      ];
    }
    return [
      ...trendingTracks,
      ...nationalBolly.slice(0, 6),
      ...internationalGlobal.slice(0, 6),
      ...internationalPhonk.slice(0, 4),
    ];
  }, [
    activeFilter,
    trendingTracks,
    nationalBolly,
    nationalPunjabi,
    nationalHaryanvi,
    nationalRegional,
    nationalDevotional,
    internationalGlobal,
    internationalPop,
    internationalRock,
    internationalElectronic,
    internationalPhonk,
    internationalRomantic,
    internationalRelax,
    internationalSad,
    internationalMotivational,
  ]);

  const recentSessionCards = useMemo(
    () =>
      buildRecentSessionCards(
        historyItems,
        currentTrack?.id || savedSession?.track?.id || null,
        4
      ),
    [historyItems, currentTrack?.id, savedSession?.track?.id]
  );

  const recentSessionQueue = useMemo(
    () => recentSessionCards.map((entry) => entry.track),
    [recentSessionCards]
  );

  const hasSessionActivity = Boolean(
    currentTrack?.id || savedSession?.track?.id || recentSessionCards.length > 0
  );

  const homeArtists = useMemo(() => {
    const LABEL_IGNORE =
      /^(?:various artists?|t[\s-]?series|zee music|sony music|saregama|tips|yrf|speed records|soundtrack|unknown artist|official artist|shemaroo|btunes|set india|malik al|music video|jab we met|blackmail|adhm|sadak 2|rockstar|aashiqui 2|brahmastra|kabir singh)$/i;
    const LABEL_SUB_IGNORE =
      /\b(?:records|entertainment|productions?|films|creations?|music company|official video|music video)\b/i;
    const byKey = new Map<string, HomeFeaturedArtist>();

    for (const art of featuredArtists) {
      const k = art.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanName = art.name.trim();
      if (!k || LABEL_IGNORE.test(cleanName) || LABEL_SUB_IGNORE.test(cleanName)) continue;
      if (!byKey.has(k)) {
        const hydrated = hydratedPortraits[cleanName.toLowerCase()];
        byKey.set(k, {
          ...art,
          imageUrl: normalizeArtworkUrl(art.imageUrl) || normalizeArtworkUrl(hydrated?.imageUrl) || '',
          fanCount: art.fanCount || hydrated?.fanCount,
        });
      }
    }

    const extractFromTracks = (
      tracks: Track[],
      genreLabel: string,
      region: 'national' | 'international' | 'moods'
    ) => {
      for (const t of tracks) {
        const names = SearchOrchestrator.splitArtistCredits(t.artist).filter(
          (s) => s.length >= 2 && s.length <= 40 && !LABEL_IGNORE.test(s) && !LABEL_SUB_IGNORE.test(s)
        );
        for (const n of names) {
          const k = n.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!k || byKey.has(k)) continue;
          const hydrated = hydratedPortraits[n.toLowerCase()];
          byKey.set(k, {
            id: `track-artist-${k}`,
            name: n,
            imageUrl: normalizeArtworkUrl(hydrated?.imageUrl) || '',
            genre: genreLabel,
            region,
            fanCount: hydrated?.fanCount,
            popularTrack: t.title,
            verified: true,
          });
        }
      }
    };

    extractFromTracks(nationalBolly, 'Bollywood', 'national');
    extractFromTracks(nationalPunjabi, 'Punjabi', 'national');
    extractFromTracks(nationalHaryanvi, 'Haryanvi', 'national');
    extractFromTracks(nationalRegional, 'South Indian', 'national');
    extractFromTracks(internationalGlobal, 'Global Charts', 'international');
    extractFromTracks(internationalPop, 'Pop', 'international');
    extractFromTracks(internationalRock, 'Rock', 'international');
    extractFromTracks(internationalElectronic, 'Electronic', 'international');
    extractFromTracks(internationalPhonk, 'Drift Phonk', 'moods');
    extractFromTracks(internationalRomantic, 'Romantic', 'moods');
    extractFromTracks(internationalRelax, 'Chill & Lo-fi', 'moods');
    extractFromTracks(trendingTracks, 'Trending', 'national');

    const allList = Array.from(byKey.values());
    if (activeFilter === 'all') return allList;

    const matching = allList.filter((a) => a.region === activeFilter);
    const rest = allList.filter((a) => a.region !== activeFilter);
    return [...matching, ...rest];
  }, [
    featuredArtists,
    hydratedPortraits,
    activeFilter,
    trendingTracks,
    nationalBolly,
    nationalPunjabi,
    nationalHaryanvi,
    nationalRegional,
    internationalGlobal,
    internationalPop,
    internationalRock,
    internationalElectronic,
    internationalPhonk,
    internationalRomantic,
    internationalRelax,
  ]);

  const displayedHomeArtists = showAllHomeArtists ? homeArtists.slice(0, 18) : homeArtists.slice(0, 12);

  useEffect(() => {
    const missing = homeArtists
      .slice(0, 18)
      .filter((a) => !normalizeArtworkUrl(a.imageUrl) && !attemptedPortraitsRef.current.has(a.name.toLowerCase()))
      .map((a) => a.name);
    if (missing.length === 0) return;

    for (const n of missing) {
      attemptedPortraitsRef.current.add(n.toLowerCase());
    }

    let cancelled = false;
    fetch('/api/artist/portraits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ names: missing }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.portraits) return;
        const updates: Record<string, { imageUrl: string; fanCount?: number }> = {};
        for (const [rawName, val] of Object.entries<any>(data.portraits)) {
          const cleanImg = normalizeArtworkUrl(val?.imageUrl);
          if (cleanImg) {
            updates[rawName.toLowerCase()] = {
              imageUrl: cleanImg,
              fanCount: val?.fanCount,
            };
          }
        }
        if (Object.keys(updates).length > 0) {
          setHydratedPortraits((prev) => ({ ...prev, ...updates }));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [homeArtists]);

  const latestPlaylist = playlists[0] || null;

  return (
    <div className="space-y-5 sm:space-y-8 pb-32 md:pb-24 select-none">
      {/* 1. Restored 3 Anime Night Spotlight Banners with Musical Thoughts */}
      <section aria-label="Featured listening banners">
        <div
          className="nm-keep-dark relative rounded-2xl sm:rounded-3xl overflow-hidden flex flex-col sm:flex-row sm:items-center sm:min-h-[300px] lg:min-h-[330px] border border-white/15 shadow-2xl bg-[#060510]"
          style={{ backgroundColor: 'var(--nm-hero-bg)' }}
        >
          {/* Phone: unobstructed top 16:9-proportioned anime stage; Desktop: full-bleed background */}
          <div className="relative w-full h-[185px] shrink-0 overflow-hidden sm:absolute sm:inset-0 sm:h-full">
            {TOP_THOUGHT_BANNERS.map((banner, idx) => (
              <img
                key={banner.id}
                src={banner.image}
                alt={`${banner.headlineTop} ${banner.headlineAccent}`}
                referrerPolicy="no-referrer"
                decoding="async"
                className={`absolute inset-0 w-full h-full object-cover ${banner.objectPosClass} transition-opacity duration-1000 ease-in-out ${
                  idx === activeBannerIdx % TOP_THOUGHT_BANNERS.length
                    ? 'opacity-100 banner-ken-burns-drift'
                    : 'opacity-0 pointer-events-none'
                }`}
              />
            ))}

            {/* Soft feather transition into the lower mobile caption strip */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 sm:hidden"
              style={{
                background:
                  'linear-gradient(0deg, #060510 0%, rgba(6, 5, 16, 0.45) 55%, transparent 100%)',
              }}
            />
          </div>

          {/* Atmospheric Violet Aurora & Light Beam (desktop full-bleed backdrop) */}
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute -top-24 -left-24 w-96 h-96 rounded-full bg-violet-600/25 blur-3xl banner-aurora-violet"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute -bottom-24 left-1/3 w-80 h-80 rounded-full bg-cyan-500/15 blur-3xl banner-light-beam"
          />

          {/* Desktop Directional Contrast Scrim (hidden on phones so banner art remains completely visible) */}
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute inset-0"
            style={{
              background:
                'linear-gradient(92deg, rgba(6, 5, 16, 0.92) 0%, rgba(10, 7, 24, 0.72) 48%, rgba(6, 7, 15, 0.18) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:block absolute inset-x-0 bottom-0 h-32"
            style={{
              background:
                'linear-gradient(0deg, rgba(6, 5, 16, 0.9) 0%, rgba(6, 5, 16, 0.42) 55%, transparent 100%)',
            }}
          />

          <div className="relative z-10 w-full flex flex-col justify-between gap-2.5 sm:gap-6 px-4 pt-1 pb-3.5 sm:p-9 lg:p-11 bg-[#060510] sm:bg-transparent">
            <div className="max-w-xl space-y-1.5 sm:space-y-3.5">
              <div className="hidden sm:block relative overflow-hidden h-[2px] w-20 bg-white/15 rounded-full">
                <div className="banner-headline-glint h-full w-10 bg-gradient-to-r from-transparent via-cyan-300 to-transparent" />
              </div>

              <h1 className="text-xl sm:text-4xl lg:text-[44px] font-extrabold tracking-[-0.03em] text-white leading-[1.12] sm:leading-[1.08] font-['Plus_Jakarta_Sans'] [text-wrap:balance]">
                {activeBanner.headlineTop}{' '}
                <br className="hidden sm:block" />
                <span className="font-editorial-serif italic font-semibold tracking-[-0.015em] text-[#ddd6fe] drop-shadow-sm">
                  {activeBanner.headlineAccent}
                </span>
              </h1>

              <blockquote className="text-[11px] sm:text-sm text-[#e5e5e5] max-w-md leading-snug sm:leading-relaxed font-['Plus_Jakarta_Sans']">
                &ldquo;{activeBanner.thought}&rdquo;
              </blockquote>
            </div>

            {/* Minimal 3-Banner Selector Indicators */}
            <div className="flex items-center gap-2 pt-0.5 sm:pt-1" role="tablist" aria-label="Spotlight banners">
              {TOP_THOUGHT_BANNERS.map((banner, idx) => {
                const isActive = idx === activeBannerIdx % TOP_THOUGHT_BANNERS.length;
                return (
                  <button
                    key={banner.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Banner ${idx + 1}`}
                    onClick={() => setActiveBannerIdx(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      isActive
                        ? 'w-8 bg-[#67e8f9] shadow-[0_0_10px_rgba(103,232,249,0.75)]'
                        : 'w-3 bg-white/30 hover:bg-white/55'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Clean Category Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 pb-2.5 sm:pb-3">
        {(
          [
            { id: 'all', label: 'All Feed' },
            { id: 'national', label: 'Indian & Regional' },
            { id: 'international', label: 'Global & Pop' },
            { id: 'moods', label: 'Moods & Phonk' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveFilter(tab.id);
              window.dispatchEvent(
                new CustomEvent('novamusic:user-choice', { detail: { choice: tab.id } })
              );
            }}
            className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold transition whitespace-nowrap shrink-0 border cursor-pointer ${
              activeFilter === tab.id
                ? 'nm-btn-cta bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] border-white/20'
                : 'nm-btn-glass text-neutral-300 border-white/10 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3. Listening Sessions (when active/recent exist) & Saved Vault Cards */}
      <section id="cat-sessions" className="space-y-4 scroll-mt-6" aria-label="Sessions and library">
        {hasSessionActivity && (
          <>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="w-4 h-4 text-cyan-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight font-['Plus_Jakarta_Sans'] truncate">
                  Continue Listening
                </h2>
              </div>

              {historyItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('history')}
                  className="nm-btn-glass inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/10 text-[11px] font-semibold text-neutral-200 whitespace-nowrap cursor-pointer"
                >
                  <span>History</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {(currentTrack?.id || savedSession?.track?.id) && (
                <div className={recentSessionCards.length > 0 ? 'lg:col-span-5 flex flex-col' : 'lg:col-span-12 flex flex-col'}>
                  <HomeActiveSessionCard
                    savedSession={savedSession}
                    fallbackQueue={activeFilterQueue}
                    onOpenArtist={onOpenArtist}
                  />
                </div>
              )}

              {recentSessionCards.length > 0 && (
                <div
                  className={`${
                    currentTrack?.id || savedSession?.track?.id ? 'lg:col-span-7' : 'lg:col-span-12'
                  } nm-card-tactile rounded-2xl border border-[var(--nm-border)] bg-[var(--nm-surface-card)] p-4 sm:p-5 flex flex-col justify-between gap-3.5`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-tight text-neutral-200">
                      Recent Sessions
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-neutral-400">
                      {recentSessionCards.length} played
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {recentSessionCards.map((entry) => {
                      const t = entry.track;
                      const isCurrent = Boolean(
                        currentTrack &&
                          (currentTrack.id === t.id || MatchingEngine.isSameRecording(currentTrack, t))
                      );
                      const isItemPlaying = isCurrent && isPlaying;
                      const fb = generateDistinctiveArtworkUrl(t.title, t.artist);
                      return (
                        <div
                          key={entry.id}
                          onClick={() =>
                            isCurrent ? togglePlayPause() : playTrack(t, recentSessionQueue)
                          }
                          className={`group flex items-center justify-between gap-2.5 p-2 rounded-xl border transition cursor-pointer ${
                            isCurrent
                              ? 'border-cyan-400/50 bg-[var(--nm-surface-card-active)]'
                              : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/18'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={getTrackArtwork(t)}
                              alt={t.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                if (target.src !== fb) target.src = fb;
                              }}
                              className="w-11 h-11 rounded-lg object-cover bg-neutral-900 shrink-0 border border-white/10"
                            />
                            <div className="min-w-0">
                              <p
                                className={`text-xs font-semibold truncate ${
                                  isCurrent ? 'text-cyan-300' : 'text-white'
                                }`}
                              >
                                {t.title}
                              </p>
                              <p className="text-[11px] text-neutral-400 truncate">{t.artist}</p>
                              <p className="text-[10px] font-mono text-neutral-500 truncate">
                                {formatRelativeSessionTime(entry.timestamp)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isCurrent) {
                                togglePlayPause();
                              } else {
                                playTrack(t, recentSessionQueue);
                              }
                            }}
                            aria-label={isItemPlaying ? `Pause ${t.title}` : `Play ${t.title}`}
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                              isItemPlaying
                                ? 'nm-btn-accent bg-cyan-400 text-black'
                                : 'nm-btn-transport border border-white/12 text-neutral-200 hover:text-white'
                            }`}
                          >
                            {isItemPlaying ? (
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
              )}
            </div>
          </>
        )}

        {/* Saved Library Vault Strip (100% Real IndexedDB Counts) */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => onNavigate('favorites')}
            className="nm-card-tactile group p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-[var(--nm-border)] hover:border-rose-400/40 bg-[var(--nm-surface-card)] text-left flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 transition hover:-translate-y-0.5 cursor-pointer"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 w-full">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center shrink-0">
                <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400 fill-rose-400" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-bold text-white truncate">
                  <span className="sm:hidden">Liked</span>
                  <span className="hidden sm:inline">Liked Songs</span>
                </p>
                <p className="text-[10px] sm:text-[11px] font-mono tabular-nums text-neutral-400 truncate">
                  <span className="sm:hidden">{favoritesCount} saved</span>
                  <span className="hidden sm:inline">
                    {favoritesCount} {favoritesCount === 1 ? 'track saved' : 'tracks saved'}
                  </span>
                </p>
              </div>
            </div>
            <ChevronRight className="hidden sm:block w-4 h-4 text-neutral-500 group-hover:text-white transition shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (latestPlaylist && onOpenPlaylist) {
                onOpenPlaylist(latestPlaylist);
              } else {
                onNavigate('playlists');
              }
            }}
            className="nm-card-tactile group p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-[var(--nm-border)] hover:border-violet-400/40 bg-[var(--nm-surface-card)] text-left flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 transition hover:-translate-y-0.5 cursor-pointer"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 w-full">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center shrink-0">
                <ListMusic className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-300" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-bold text-white truncate">
                  {latestPlaylist ? latestPlaylist.title : 'Playlists'}
                </p>
                <p className="text-[10px] sm:text-[11px] font-mono tabular-nums text-neutral-400 truncate">
                  <span className="sm:hidden">{playlists.length} lists</span>
                  <span className="hidden sm:inline">
                    {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'}
                  </span>
                </p>
              </div>
            </div>
            <ChevronRight className="hidden sm:block w-4 h-4 text-neutral-500 group-hover:text-white transition shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('downloads')}
            className="nm-card-tactile group p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border border-[var(--nm-border)] hover:border-emerald-400/40 bg-[var(--nm-surface-card)] text-left flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 transition hover:-translate-y-0.5 cursor-pointer"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 w-full">
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
                <DownloadCloud className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-bold text-white truncate">
                  <span className="sm:hidden">Offline</span>
                  <span className="hidden sm:inline">Offline Media</span>
                </p>
                <p className="text-[10px] sm:text-[11px] font-mono tabular-nums text-neutral-400 truncate">
                  <span className="sm:hidden">
                    {downloadsSummary.count} · {formatStorageSize(downloadsSummary.totalBytes)}
                  </span>
                  <span className="hidden sm:inline">
                    {downloadsSummary.count} {downloadsSummary.count === 1 ? 'file' : 'files'} ·{' '}
                    {formatStorageSize(downloadsSummary.totalBytes)}
                  </span>
                </p>
              </div>
            </div>
            <ChevronRight className="hidden sm:block w-4 h-4 text-neutral-500 group-hover:text-white transition shrink-0" />
          </button>
        </div>
      </section>

      {/* Initial Loading Skeleton */}
      {isLoading && nationalBolly.length === 0 && internationalGlobal.length === 0 && (
        <SonicFetchingAnimation
          mode="grid"
          label="Loading daily charts..."
          sublabel="Fetching tracks across Indian, Global & Moods"
          rowCount={12}
        />
      )}

      {/* 4. Trending Right Now */}
      {activeFilter === 'all' && trendingTracks.length > 0 && (
        <CategorySection
          sectionId="cat-trending"
          categoryKey="trending"
          title="Trending Right Now"
          subtitle="Daily top-streamed masters across Indian and global charts"
          icon={<TrendingUp className="w-4 h-4 text-cyan-400" />}
          tracks={trendingTracks}
          accentBorderClass="hover:border-cyan-400/40"
          onOpenArtist={onOpenArtist}
          onLoadMore={handleLoadMoreCategory}
          isLoadingMore={Boolean(loadingCategoryMap['trending'])}
        />
      )}

      {/* 5. Popular Artists */}
      {displayedHomeArtists.length > 0 && (
        <section id="cat-artists" className="space-y-2.5 sm:space-y-3.5 scroll-mt-6">
          <div className="flex items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <Users className="w-4 h-4 text-violet-400 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[13px] sm:text-base font-bold text-white tracking-tight font-['Plus_Jakarta_Sans'] truncate">
                    Popular Artists
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
                    · {homeArtists.length} artists
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-neutral-400 truncate mt-0.5">
                  Tap any artist to explore their top tracks, albums &amp; essentials
                </p>
              </div>
            </div>

            {homeArtists.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllHomeArtists((prev) => !prev)}
                className="nm-btn-glass inline-flex items-center gap-1 px-2.5 py-1 sm:py-1.5 rounded-lg border border-white/10 text-[11px] font-semibold text-neutral-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>
                  {showAllHomeArtists ? 'Show Less' : `Show All (${Math.min(18, homeArtists.length)})`}
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 transition-transform ${showAllHomeArtists ? 'rotate-90' : ''}`}
                />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3">
            {displayedHomeArtists.map((artist, idx) => {
              const portrait = getArtistAvatarUrl(artist.name, artist.imageUrl);
              const compactFans = formatCompactFans(artist.fanCount);
              const subText = artist.genre || compactFans || 'Verified Artist';
              return (
                <button
                  key={`${artist.id}-${idx}`}
                  type="button"
                  onClick={() => onOpenArtist(artist.name)}
                  className="nm-card-tactile group p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-[var(--nm-surface-card)] hover:bg-[var(--nm-surface-card-hover)] border border-[var(--nm-border)] hover:border-violet-400/45 transition-all duration-200 cursor-pointer text-center flex flex-col items-center hover:-translate-y-0.5"
                >
                  <div className="relative w-16 h-16 sm:w-22 sm:h-22 rounded-full overflow-hidden bg-neutral-900 mb-2 sm:mb-2.5 border border-white/15 group-hover:border-cyan-400/60 shadow-lg transition-colors">
                    <img
                      src={portrait}
                      alt={artist.name}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={(e) => {
                        const fb = getArtistAvatarUrl(artist.name);
                        if ((e.target as HTMLImageElement).src !== fb) {
                          (e.target as HTMLImageElement).src = fb;
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <h4 className="font-bold text-[11px] sm:text-[13px] text-white truncate w-full group-hover:text-cyan-300 transition-colors">
                    {artist.name}
                  </h4>
                  <p className="text-[10px] sm:text-[11px] text-neutral-400 truncate w-full mt-0.5">{subText}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 1: INDIAN & REGIONAL MUSIC */}
      {showNational && (
        <div className="space-y-5 sm:space-y-8 pt-1">
          <div className="flex items-end justify-between border-b border-white/10 pb-2 sm:pb-2.5">
            <div>
              <h2 className="text-base sm:text-xl font-bold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Indian &amp; Regional Selections
              </h2>
              <p className="text-[11px] sm:text-xs text-neutral-400 mt-0.5">
                Bollywood · Punjabi · Haryanvi Mixed Hits · Devotional · South Indian
              </p>
            </div>
          </div>

          <CategorySection
            sectionId="cat-bollywood"
            categoryKey="bollywood"
            title="Bollywood & Hindi Hits"
            icon={<Flame className="w-4 h-4 text-orange-400" />}
            tracks={nationalBolly}
            accentBorderClass="hover:border-orange-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['bollywood'])}
          />

          <CategorySection
            sectionId="cat-punjabi"
            categoryKey="punjabi"
            title="Punjabi & Desi Anthems"
            icon={<Zap className="w-4 h-4 text-amber-400" />}
            tracks={nationalPunjabi}
            accentBorderClass="hover:border-amber-400/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['punjabi'])}
          />

          <CategorySection
            sectionId="cat-haryanvi"
            categoryKey="haryanvi"
            title="Haryanvi Ragni & Beat Hits"
            subtitle="Mixed popular Haryanvi artists rotated daily"
            icon={<Radio className="w-4 h-4 text-amber-500" />}
            tracks={nationalHaryanvi}
            accentBorderClass="hover:border-amber-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['haryanvi'])}
          />

          <CategorySection
            sectionId="cat-devotional"
            categoryKey="devotional"
            title="Devotional & Soulful"
            icon={<Music className="w-4 h-4 text-yellow-400" />}
            tracks={nationalDevotional}
            accentBorderClass="hover:border-yellow-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['devotional'])}
          />

          <CategorySection
            sectionId="cat-regional"
            categoryKey="regional"
            title="South Indian & Regional Hits"
            icon={<Disc3 className="w-4 h-4 text-emerald-400" />}
            tracks={nationalRegional}
            accentBorderClass="hover:border-emerald-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['regional'])}
          />
        </div>
      )}

      {/* SECTION 2: GLOBAL & POP CHARTS */}
      {showInternational && (
        <div className="space-y-5 sm:space-y-8 pt-1 sm:pt-2">
          <div className="flex items-end justify-between border-b border-white/10 pb-2 sm:pb-2.5">
            <div>
              <h2 className="text-base sm:text-xl font-bold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Global Charts &amp; Rock
              </h2>
              <p className="text-[11px] sm:text-xs text-neutral-400 mt-0.5">
                Worldwide Charts · Pop · Rock &amp; Alternative · Electronic &amp; EDM
              </p>
            </div>
          </div>

          <CategorySection
            sectionId="cat-global"
            categoryKey="global"
            title="Global Top Charts"
            icon={<Globe className="w-4 h-4 text-cyan-400" />}
            tracks={internationalGlobal}
            accentBorderClass="hover:border-cyan-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['global'])}
          />

          <CategorySection
            sectionId="cat-pop"
            categoryKey="pop"
            title="Pop & Billboard Hits"
            icon={<Heart className="w-4 h-4 text-fuchsia-400" />}
            tracks={internationalPop}
            accentBorderClass="hover:border-fuchsia-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['pop'])}
          />

          <CategorySection
            sectionId="cat-rock"
            categoryKey="rock"
            title="Rock & Band Anthems"
            icon={<Radio className="w-4 h-4 text-rose-400" />}
            tracks={internationalRock}
            accentBorderClass="hover:border-rose-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['rock'])}
          />

          <CategorySection
            sectionId="cat-electronic"
            categoryKey="electronic"
            title="Electronic & EDM Energy"
            icon={<Headphones className="w-4 h-4 text-sky-400" />}
            tracks={internationalElectronic}
            accentBorderClass="hover:border-sky-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['electronic'])}
          />
        </div>
      )}

      {/* SECTION 3: MOODS, CHILL & PHONK */}
      {showMoods && (
        <div className="space-y-5 sm:space-y-8 pt-1 sm:pt-2">
          <div className="flex items-end justify-between border-b border-white/10 pb-2 sm:pb-2.5">
            <div>
              <h2 className="text-base sm:text-xl font-bold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Moods, Phonk &amp; Night Drives
              </h2>
              <p className="text-[11px] sm:text-xs text-neutral-400 mt-0.5">
                Drift Phonk · Romantic · Relax &amp; Chill · Deep Emotions · Gym Power
              </p>
            </div>
          </div>

          <CategorySection
            sectionId="cat-phonk"
            categoryKey="phonk"
            title="Drift Phonk & Night Drive"
            icon={<Compass className="w-4 h-4 text-purple-400" />}
            tracks={internationalPhonk}
            accentBorderClass="hover:border-purple-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['phonk'])}
          />

          <CategorySection
            sectionId="cat-romantic"
            categoryKey="romantic"
            title="Romantic & Love Melodies"
            icon={<Heart className="w-4 h-4 text-pink-400" />}
            tracks={internationalRomantic}
            accentBorderClass="hover:border-pink-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['romantic'])}
          />

          <CategorySection
            sectionId="cat-relax"
            categoryKey="relax"
            title="Relax, Chill & Good Vibes"
            icon={<Smile className="w-4 h-4 text-teal-400" />}
            tracks={internationalRelax}
            accentBorderClass="hover:border-teal-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['relax'])}
          />

          <CategorySection
            sectionId="cat-sad"
            categoryKey="sad"
            title="Sad & Deep Emotions"
            icon={<Music className="w-4 h-4 text-blue-400" />}
            tracks={internationalSad}
            accentBorderClass="hover:border-blue-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['sad'])}
          />

          <CategorySection
            sectionId="cat-motivational"
            categoryKey="motivational"
            title="Motivational & Gym Power"
            icon={<Zap className="w-4 h-4 text-amber-400" />}
            tracks={internationalMotivational}
            accentBorderClass="hover:border-amber-500/40"
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['motivational'])}
          />
        </div>
      )}
    </div>
  );
};
