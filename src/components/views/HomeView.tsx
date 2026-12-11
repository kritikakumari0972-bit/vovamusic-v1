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
  RefreshCw,
  Users,
} from 'lucide-react';
import { Track } from '../../types/music';
import { usePlayer } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { ActiveNavTab } from '../layout/Sidebar';
import { getTrackArtwork, generateDistinctiveArtworkUrl, getArtistAvatarUrl, normalizeArtworkUrl } from '../../utils/artworkHelper';
import { MatchingEngine } from '../../services/api/matchingEngine';
import { SearchOrchestrator } from '../../services/api/searchOrchestrator';
import { SonicFetchingAnimation, SonicBufferingIndicator } from '../common/SonicFetchingAnimation';

import bannerVioletMainImg from '../../assets/images/anime_couple_violet_1795010896657.jpg';
import bannerAnimeSkylineImg from '../../assets/images/anime_cute_cool_boy_1795336110533.jpg';
import bannerAnimeMoonImg from '../../assets/images/anime_violet_muse_1795335769438.jpg';

const ANIME_HERO_BANNERS = [
  {
    id: 'anime-violet-couple',
    titleLine1: 'Feel the Music',
    titleLine2: 'like never before',
    image: bannerVioletMainImg,
    objectPosClass: 'object-[76%_28%]',
  },
  {
    id: 'anime-neon-skyline',
    titleLine1: 'Lost in the Rhythm',
    titleLine2: 'under neon skies',
    image: bannerAnimeSkylineImg,
    objectPosClass: 'object-[76%_22%]',
  },
  {
    id: 'anime-moonlight-headphones',
    titleLine1: 'Midnight Melodies',
    titleLine2: 'under moonlight',
    image: bannerAnimeMoonImg,
    objectPosClass: 'object-[76%_22%]',
  },
] as const;

interface HomeViewProps {
  onNavigate: (tab: ActiveNavTab) => void;
  onOpenArtist: (artistName: string) => void;
  onOpenAlbum: (albumTitle: string) => void;
  onOpenPlaylist?: (playlist: any) => void;
}

type HomeFilterTab = 'all' | 'national' | 'international' | 'moods';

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

function formatDailyLabel(dateKey?: string): string {
  if (!dateKey) return 'Today';
  const parsed = new Date(`${dateKey}T12:00:00Z`);
  if (isNaN(parsed.getTime())) return 'Today';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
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
      className={`group relative rounded-2xl border p-2.5 transition-all duration-200 cursor-pointer hover:-translate-y-0.5 ${
        isCurrent
          ? 'border-cyan-400/60 bg-[var(--nm-surface-card-active)] shadow-lg'
          : `bg-[var(--nm-surface-card)] border-[var(--nm-border)] hover:bg-[var(--nm-surface-card-hover)] ${accentBorderClass}`
      }`}
    >
      {/* Square Cover Artwork */}
      <div className="nm-keep-dark relative aspect-square w-full rounded-xl overflow-hidden mb-2.5 bg-neutral-900">
        <img
          src={artworkSrc}
          alt={track.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-80 group-hover:opacity-90 transition-opacity" />

        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={isFav ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
          title={isFav ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          className={`absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
            isFav
              ? 'bg-black/75 text-rose-500 opacity-100 scale-100'
              : 'bg-black/65 text-white/85 hover:text-rose-400 hover:bg-black/80 opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
        </button>

        {(isThisPlaying || isThisBuffering) && (
          <div className="absolute top-2 left-2 h-6 flex items-center bg-black/80 px-2 rounded-md">
            {isThisBuffering ? (
              <SonicBufferingIndicator size="xs" variant="dark" label={`Loading ${track.title}`} />
            ) : (
              <div className="h-3.5 flex items-end gap-0.5">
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
          aria-label={isThisBuffering ? `Loading ${track.title}` : isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className={`absolute bottom-2 right-2 w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 cursor-pointer ${
            isThisBuffering || isThisPlaying
              ? 'nm-btn-accent bg-cyan-400 text-black opacity-100 scale-100'
              : 'nm-btn-cta bg-white text-black opacity-90 group-hover:opacity-100 group-hover:scale-105 active:scale-95'
          }`}
        >
          {isThisBuffering ? (
            <SonicBufferingIndicator size="xs" variant="light" label={`Loading ${track.title}`} />
          ) : isThisPlaying ? (
            <Pause className="w-4 h-4 fill-black" />
          ) : (
            <Play className="w-4 h-4 fill-black translate-x-0.5" />
          )}
        </button>
      </div>

      {/* Metadata */}
      <h4
        className={`font-semibold text-[13px] truncate font-['Plus_Jakarta_Sans'] leading-snug ${
          isCurrent ? 'text-cyan-300' : 'text-white'
        }`}
        title={track.title}
      >
        {track.title}
      </h4>

      <div className="flex items-center justify-between gap-2 mt-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenArtist(track.artist.split(',')[0].trim());
          }}
          className="text-[11px] text-neutral-400 hover:text-white truncate text-left transition"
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
  onSeeAll: () => void;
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
  onSeeAll,
  onOpenArtist,
  onLoadMore,
  isLoadingMore,
}) => {
  const { playTrack } = usePlayer();
  if (!tracks || tracks.length === 0) return null;

  return (
    <section id={sectionId} className="space-y-3.5 scroll-mt-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="shrink-0">{icon}</div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white tracking-tight font-['Plus_Jakarta_Sans'] truncate">
                {title}
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
                · {tracks.length}
              </span>
            </div>
            {subtitle && (
              <p className="text-[11px] text-neutral-400 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onLoadMore(categoryKey)}
            disabled={isLoadingMore}
            className="nm-btn-glass inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 text-[11px] font-semibold text-neutral-200 whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            {isLoadingMore ? (
              <SonicBufferingIndicator size="xs" variant="dark" label="Loading more songs" />
            ) : (
              <Plus className="w-3 h-3" />
            )}
            <span>More Songs</span>
          </button>

          <button
            type="button"
            onClick={() => playTrack(tracks[0], tracks)}
            className="nm-btn-glass hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-[11px] font-semibold text-neutral-200 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Play All</span>
          </button>

          <button
            type="button"
            onClick={onSeeAll}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-neutral-400 hover:text-white transition whitespace-nowrap"
          >
            <span>Explore</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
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
}) => {
  const [activeFilter, setActiveFilter] = useState<HomeFilterTab>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [dailyDate, setDailyDate] = useState<string>('');
  const [loadingCategoryMap, setLoadingCategoryMap] = useState<Record<string, boolean>>({});
  const [categoryPageMap, setCategoryPageMap] = useState<Record<string, number>>({});

  const [trendingTracks, setTrendingTracks] = useState<Track[]>([]);
  const [featuredArtists, setFeaturedArtists] = useState<HomeFeaturedArtist[]>([]);
  const [hydratedPortraits, setHydratedPortraits] = useState<Record<string, { imageUrl: string; fanCount?: number }>>({});
  const attemptedPortraitsRef = useRef<Set<string>>(new Set());
  const [showAllHomeArtists, setShowAllHomeArtists] = useState(false);
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveBannerIdx((prev) => (prev + 1) % ANIME_HERO_BANNERS.length);
    }, 7500);
    return () => clearInterval(timer);
  }, []);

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

  const applyFeedPayload = useCallback((data: any) => {
    if (!data) return;
    if (typeof data.dailyDate === 'string') setDailyDate(data.dailyDate);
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
      if (Array.isArray(data.international.motivational)) setInternationalMotivational(data.international.motivational);
      if (Array.isArray(data.international.rock)) setInternationalRock(data.international.rock);
      if (Array.isArray(data.international.electronic)) setInternationalElectronic(data.international.electronic);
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

  const handleRefreshDailyFeed = async () => {
    if (isRefreshingFeed) return;
    setIsRefreshingFeed(true);
    try {
      const res = await fetch('/api/home/feed?refresh=1');
      if (res.ok) {
        const data = await res.json();
        applyFeedPayload(data);
        setCategoryPageMap({});
        window.dispatchEvent(
          new CustomEvent('novamusic:user-choice', { detail: { choice: 'refresh-mix' } })
        );
      }
    } catch {
      // keep existing feed
    } finally {
      setIsRefreshingFeed(false);
    }
  };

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
    } catch {}
    finally {
      setLoadingCategoryMap((prev) => ({ ...prev, [categoryKey]: false }));
    }
  };

  const mainVioletBanner = ANIME_HERO_BANNERS[activeBannerIdx % ANIME_HERO_BANNERS.length];

  const showNational = activeFilter === 'all' || activeFilter === 'national';
  const showInternational = activeFilter === 'all' || activeFilter === 'international';
  const showMoods = activeFilter === 'all' || activeFilter === 'moods';

  const homeArtists = useMemo(() => {
    const LABEL_IGNORE =
      /^(?:various artists?|t[\s-]?series|zee music|sony music|saregama|tips|yrf|speed records|soundtrack|unknown artist|official artist|shemaroo|btunes|set india|malik al|music video|jab we met|blackmail|adhm|sadak 2|rockstar|aashiqui 2|brahmastra|kabir singh)$/i;
    const LABEL_SUB_IGNORE = /\b(?:records|entertainment|productions?|films|creations?|music company|official video|music video)\b/i;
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
        const names = SearchOrchestrator.splitArtistCredits(t.artist)
          .filter((s) => s.length >= 2 && s.length <= 40 && !LABEL_IGNORE.test(s) && !LABEL_SUB_IGNORE.test(s));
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

  // Batch-hydrate any visible Home artists missing verified portraits via 4-source waterfall endpoint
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

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="space-y-8 pb-28 md:pb-24 select-none">
      {/* 1. Smooth Anime Dark Violet Hero Banner */}
      <section aria-label="Featured spotlight banner">
        <div
          className="nm-keep-dark relative rounded-3xl overflow-hidden min-h-[290px] sm:min-h-[340px] lg:min-h-[375px] border border-violet-400/25 shadow-2xl flex items-center p-7 sm:p-10 lg:p-12"
          style={{ backgroundColor: 'var(--nm-hero-bg)' }}
        >
          {/* Smooth GPU-Only Crossfading Anime Backdrops (Rotates every 7.5s) */}
          {ANIME_HERO_BANNERS.map((banner, idx) => (
            <img
              key={banner.id}
              src={banner.image}
              alt={`${banner.titleLine1} ${banner.titleLine2}`}
              referrerPolicy="no-referrer"
              decoding="async"
              className={`absolute inset-0 w-full h-full object-cover ${banner.objectPosClass} transition-opacity duration-1000 ease-in-out ${
                idx === activeBannerIdx
                  ? 'opacity-100 banner-ken-burns-drift'
                  : 'opacity-0 pointer-events-none'
              }`}
            />
          ))}

          {/* Static Lightweight Ambient Plate Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 24% 30%, var(--nm-accent-glow), transparent 58%), radial-gradient(ellipse at 82% 24%, var(--nm-secondary-glow), transparent 55%)',
              opacity: 0.55,
            }}
          />

          {/* Clean Directional Contrast Scrim (No backdrop-filter recomputation lag) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, var(--nm-hero-scrim-start) 0%, var(--nm-hero-scrim-mid) 48%, transparent 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-36"
            style={{
              background:
                'linear-gradient(0deg, var(--nm-hero-scrim-start) 0%, var(--nm-hero-scrim-mid) 55%, transparent 100%)',
            }}
          />

          <div className="relative z-10 w-full min-h-[210px] sm:min-h-[245px] lg:min-h-[270px] flex flex-col justify-between gap-6">
            <div className="max-w-xl flex-1 flex flex-col justify-between gap-5">
              <div className="my-auto space-y-3.5 py-2">
                <h1 className="text-3xl sm:text-4xl lg:text-[48px] font-extrabold tracking-[-0.03em] text-white leading-[1.06] font-['Plus_Jakarta_Sans'] [text-wrap:balance]">
                  {mainVioletBanner.titleLine1}
                  <br />
                  <span className="font-editorial-serif italic font-semibold tracking-[-0.015em] text-violet-200 drop-shadow-sm">
                    {mainVioletBanner.titleLine2}
                  </span>
                </h1>

                <div
                  aria-hidden="true"
                  className="relative w-36 h-[1.5px] bg-violet-300/20 rounded-full overflow-hidden"
                >
                  <div className="absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-violet-200 to-transparent banner-headline-glint" />
                </div>
              </div>

              {/* Clean 3-banner anime slide indicators */}
              <div className="flex items-center gap-2" role="tablist" aria-label="Hero banner slides">
                {ANIME_HERO_BANNERS.map((banner, idx) => {
                  const isActive = idx === activeBannerIdx;
                  return (
                    <button
                      key={banner.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Show banner ${idx + 1}: ${banner.titleLine1}`}
                      onClick={() => setActiveBannerIdx(idx)}
                      className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                        isActive
                          ? 'w-7 bg-gradient-to-r from-violet-300 to-cyan-300 shadow-[0_0_10px_rgba(167,139,250,0.65)]'
                          : 'w-2 bg-white/25 hover:bg-white/45'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Interactive Category Filter Bar & Daily Rotation Controls */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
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
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap border cursor-pointer ${
                  activeFilter === tab.id
                    ? 'nm-btn-cta bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] border-white/20 shadow-sm'
                    : 'nm-btn-glass text-neutral-300 border-white/10 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-neutral-400 tabular-nums hidden sm:inline">
              {isLoading ? 'Loading daily selection...' : formatDailyLabel(dailyDate)}
            </span>

            <button
              type="button"
              onClick={handleRefreshDailyFeed}
              disabled={isRefreshingFeed || isLoading}
              className="nm-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/12 text-xs font-semibold text-neutral-200 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              title="Rotate daily tracks across all categories"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingFeed ? 'animate-spin text-cyan-400' : ''}`} />
              <span>{isRefreshingFeed ? 'Rotating...' : 'Refresh Mix'}</span>
            </button>
          </div>
        </div>

        {/* Clean typographic section quick-jump links when browsing All Feed */}
        {activeFilter === 'all' && !isLoading && (
          <div className="flex items-center gap-4 overflow-x-auto pb-1 text-xs text-neutral-400">
            {[
              { id: 'cat-trending', label: 'Trending' },
              { id: 'cat-artists', label: 'Artists' },
              { id: 'cat-bollywood', label: 'Bollywood' },
              { id: 'cat-punjabi', label: 'Punjabi' },
              { id: 'cat-haryanvi', label: 'Haryanvi Mix' },
              { id: 'cat-devotional', label: 'Devotional' },
              { id: 'cat-regional', label: 'South Indian' },
              { id: 'cat-global', label: 'Global Charts' },
              { id: 'cat-pop', label: 'Pop' },
              { id: 'cat-phonk', label: 'Phonk' },
              { id: 'cat-romantic', label: 'Romantic' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="hover:text-white transition whitespace-nowrap py-0.5 border-b border-transparent hover:border-cyan-400/60"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Unique Sonic Fetching Animation when loading initial tracks */}
      {isLoading && nationalBolly.length === 0 && internationalGlobal.length === 0 && (
        <SonicFetchingAnimation
          mode="grid"
          label="Curating today's soundwaves..."
          sublabel="Tuning Indian, Global & Phonk selections"
          rowCount={12}
        />
      )}

      {/* 3. Trending Right Now */}
      {activeFilter === 'all' && trendingTracks.length > 0 && (
        <CategorySection
          sectionId="cat-trending"
          categoryKey="trending"
          title="Trending Right Now"
          subtitle="Daily top-streamed masters across Indian and global charts"
          icon={<TrendingUp className="w-4 h-4 text-cyan-400" />}
          tracks={trendingTracks}
          accentBorderClass="hover:border-cyan-400/40"
          onSeeAll={() => onNavigate('search')}
          onOpenArtist={onOpenArtist}
          onLoadMore={handleLoadMoreCategory}
          isLoadingMore={Boolean(loadingCategoryMap['trending'])}
        />
      )}

      {/* 4. Popular & Featured Multiple Artists */}
      {displayedHomeArtists.length > 0 && (
        <section id="cat-artists" className="space-y-3.5 scroll-mt-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <Users className="w-4 h-4 text-violet-400 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-white tracking-tight font-['Plus_Jakarta_Sans'] truncate">
                    Popular Artists
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
                    · {homeArtists.length} artists
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 truncate mt-0.5">
                  Tap any artist to explore their top tracks, albums &amp; essentials
                </p>
              </div>
            </div>

            {homeArtists.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllHomeArtists((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-neutral-200 transition whitespace-nowrap shrink-0"
              >
                <span>{showAllHomeArtists ? 'Show Less' : `Show All (${Math.min(18, homeArtists.length)})`}</span>
                <ChevronRight
                  className={`w-3.5 h-3.5 transition-transform ${showAllHomeArtists ? 'rotate-90' : ''}`}
                />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {displayedHomeArtists.map((artist, idx) => {
              const portrait = getArtistAvatarUrl(artist.name, artist.imageUrl);
              const compactFans = formatCompactFans(artist.fanCount);
              const subText = artist.genre || compactFans || 'Verified Artist';
              return (
                <button
                  key={`${artist.id}-${idx}`}
                  type="button"
                  onClick={() => onOpenArtist(artist.name)}
                  className="group p-3.5 rounded-2xl bg-[var(--nm-surface-card)] hover:bg-[var(--nm-surface-card-hover)] border border-[var(--nm-border)] hover:border-violet-400/45 transition-all duration-200 cursor-pointer text-center flex flex-col items-center hover:-translate-y-0.5"
                >
                  <div className="relative w-20 h-20 sm:w-22 sm:h-22 rounded-full overflow-hidden bg-neutral-900 mb-2.5 border border-white/15 group-hover:border-cyan-400/60 shadow-lg transition-colors">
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
                  <h4 className="font-bold text-xs sm:text-[13px] text-white truncate w-full group-hover:text-cyan-300 transition-colors">
                    {artist.name}
                  </h4>
                  <p className="text-[11px] text-neutral-400 truncate w-full mt-0.5">
                    {subText}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 1: INDIAN & REGIONAL MUSIC */}
      {showNational && (
        <div className="space-y-8 pt-1">
          <div className="flex items-end justify-between border-b border-white/10 pb-2.5">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Indian &amp; Regional Selections
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['regional'])}
          />
        </div>
      )}

      {/* SECTION 2: GLOBAL & POP CHARTS */}
      {showInternational && (
        <div className="space-y-8 pt-2">
          <div className="flex items-end justify-between border-b border-white/10 pb-2.5">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Global Charts &amp; Rock
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['electronic'])}
          />
        </div>
      )}

      {/* SECTION 3: MOODS, CHILL & PHONK */}
      {showMoods && (
        <div className="space-y-8 pt-2">
          <div className="flex items-end justify-between border-b border-white/10 pb-2.5">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight font-['Plus_Jakarta_Sans']">
                Moods, Phonk &amp; Night Drives
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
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
            onSeeAll={() => onNavigate('search')}
            onOpenArtist={onOpenArtist}
            onLoadMore={handleLoadMoreCategory}
            isLoadingMore={Boolean(loadingCategoryMap['motivational'])}
          />
        </div>
      )}
    </div>
  );
};
