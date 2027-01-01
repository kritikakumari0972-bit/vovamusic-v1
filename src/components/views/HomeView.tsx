import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  motion,
  AnimatePresence,
  MotionConfig,
} from 'motion/react';
import { Play, Pause, Heart, ChevronLeft, ChevronRight, ArrowUpRight, Music, User } from 'lucide-react';
import { Playlist, Track } from '../../types/music';
import { usePlayer } from '../../services/player/playerContext';
import { dbService } from '../../services/storage/indexedDbService';
import { ActiveNavTab } from '../layout/Sidebar';
import {
  getArtistAvatarUrl,
  normalizeArtworkUrl,
} from '../../utils/artworkHelper';
import { MatchingEngine } from '../../services/api/matchingEngine';
import { SearchOrchestrator } from '../../services/api/searchOrchestrator';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { LiveBeatVisualizer } from '../common/LiveBeatVisualizer';
import { TrackArtworkImage } from '../common/TrackArtworkImage';
import {
  useResilientArtwork,
} from '../../hooks/useResilientArtwork';
import {
  loadInterestProfile,
  buildTasteSummary,
  decayScore,
  getAvoidArtistKeysSet,
} from '../../services/player/userInterestEngine';

type HomeFilterTab = 'all' | 'india' | 'global' | 'moods';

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
  region: 'india' | 'global' | 'moods';
}

interface MoodCardData {
  id: string;
  label: string;
  caption: string;
  tracks: Track[];
  accentFrom: string;
  accentTo: string;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const HERO_AUTO_MS = 7000;
const HOME_FEED_LOCAL_CACHE_KEY = 'novamusic_home_feed_cache_v4';

function getClient12HourCycleKey(): { cycleKey: string; nextRefreshAt: number } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = now.getHours();
  const slot = h < 12 ? '00' : '12';
  const nextBoundary = h < 12
    ? new Date(y, now.getMonth(), now.getDate(), 12, 0, 5, 0).getTime()
    : new Date(y, now.getMonth(), now.getDate() + 1, 0, 0, 5, 0).getTime();
  return {
    cycleKey: `${y}-${m}-${d}:${slot}`,
    nextRefreshAt: nextBoundary,
  };
}

function formatDuration(secs?: number): string {
  if (!secs || Number.isNaN(secs) || secs <= 0) return '';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getPrimaryArtist(artist?: string): string {
  const clean = String(artist || '').split(',')[0].trim();
  return clean || 'Unknown Artist';
}

function cleanAlbumLabel(album?: string, title?: string): string {
  const raw = String(album || '').trim();
  if (!raw) return '';
  if (title && raw.toLowerCase() === title.toLowerCase()) return '';
  return raw.replace(/\s*\(Original Motion Picture Soundtrack\)\s*/i, '').trim();
}

function dedupeTracks(tracks: Track[], max?: number): Track[] {
  const seenIds = new Set<string>();
  const seenCores = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (!t || !t.id || !t.title) continue;
    const core = MatchingEngine.extractCoreTitle(t.title);
    const key = core ? `${core}::${getPrimaryArtist(t.artist).toLowerCase()}` : '';
    if (seenIds.has(t.id) || (key && seenCores.has(key))) continue;
    seenIds.add(t.id);
    if (key) seenCores.add(key);
    out.push(t);
    if (max && out.length >= max) break;
  }
  return out;
}

function mergeUniqueAppend(existing: Track[], incoming: Track[]): Track[] {
  const normalizeArtKey = (tr: Track): string => {
    const u = String(tr.highResArtworkUrl || tr.artworkUrl || '').trim();
    if (!u) return '';
    const dz = u.match(/\/images\/cover\/([a-z0-9]+)\//i);
    if (dz?.[1]) return `dzcover:${dz[1].toLowerCase()}`;
    return u.split('?')[0].replace(/-\d+x\d+\./, '.').replace(/\/\d+x\d+bb/, '/artwork').toLowerCase();
  };
  const coreKey = (tr: Track): string =>
    MatchingEngine.extractCoreTitle(tr.title)
      .replace(
        /\b(?:piano|special|arabic|punjabi|bengali|bhojpuri|tamil|telugu|ambient|chipmunks?|hardstyle|hypertechno|version)\b/gi,
        ''
      )
      .replace(/\s+/g, ' ')
      .trim();

  const seenIds = new Set(existing.map((t) => t.id));
  const seenKeys = new Set(existing.map((t) => coreKey(t)).filter(Boolean));
  const seenArt = new Set(existing.map((t) => normalizeArtKey(t)).filter(Boolean));
  const additions: Track[] = [];
  for (const item of incoming) {
    const tk = coreKey(item);
    const ak = normalizeArtKey(item);
    if (seenIds.has(item.id) || (tk && seenKeys.has(tk)) || (ak && seenArt.has(ak))) continue;
    seenIds.add(item.id);
    if (tk) seenKeys.add(tk);
    if (ak) seenArt.add(ak);
    additions.push(item);
  }
  return [...existing, ...additions];
}

// ---------------------------------------------------------------------------
// Featured Animated Vinyl Showcase (Hero)
// ---------------------------------------------------------------------------
interface FeaturedShowcaseProps {
  tracks: Track[];
  onOpenArtist: (artistName: string) => void;
}

const FeaturedShowcase: React.FC<FeaturedShowcaseProps> = ({ tracks, onOpenArtist }) => {
  const { playTrack, currentTrack, isPlaying, isBuffering, togglePlayPause } = usePlayer();
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPausedByHover, setIsPausedByHover] = useState(false);
  const [isFav, setIsFav] = useState(false);
  const [heartPulse, setHeartPulse] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);

  const safeTracks = tracks.slice(0, 5);
  const currentIdx = safeTracks.length > 0 ? activeIdx % safeTracks.length : 0;
  const activeTrack = safeTracks[currentIdx];
  const { src: heroArt, handleError: handleHeroArtError } = useResilientArtwork(activeTrack);

  useEffect(() => {
    if (safeTracks.length <= 1 || isPausedByHover) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % safeTracks.length);
    }, HERO_AUTO_MS);
    return () => window.clearInterval(id);
  }, [safeTracks.length, isPausedByHover, currentIdx]);

  useEffect(() => {
    if (!activeTrack) return;
    let cancelled = false;
    dbService.isFavorite(activeTrack.id).then((fav) => {
      if (!cancelled) setIsFav(fav);
    });
    const onFavChange = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.cleared) {
        if (!cancelled) setIsFav(false);
        return;
      }
      if (!detail?.trackId || detail.trackId === activeTrack.id) {
        if (typeof detail?.isFavorite === 'boolean') {
          if (!cancelled) setIsFav(detail.isFavorite);
        } else {
          dbService.isFavorite(activeTrack.id).then((fav) => {
            if (!cancelled) setIsFav(fav);
          });
        }
      }
    };
    window.addEventListener('novamusic:favorites-changed', onFavChange);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', onFavChange);
    };
  }, [activeTrack]);

  if (!activeTrack) return null;

  const isCurrent = Boolean(
    currentTrack &&
      (currentTrack.id === activeTrack.id || MatchingEngine.isSameRecording(currentTrack, activeTrack))
  );
  const isThisPlaying = isCurrent && isPlaying;
  const isThisBuffering = isCurrent && isBuffering;

  const albumLabel = cleanAlbumLabel(activeTrack.album, activeTrack.title);
  const durationLabel = formatDuration(activeTrack.durationSeconds);

  const handleMouseLeave = () => {
    setIsPausedByHover(false);
  };

  const stepSlide = (dir: -1 | 1) => {
    setActiveIdx((prev) => (prev + dir + safeTracks.length) % safeTracks.length);
  };

  const handlePrimaryPlay = () => {
    if (isCurrent) togglePlayPause();
    else playTrack(activeTrack, [activeTrack]);
  };

  return (
    <motion.section
      ref={stageRef}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
      onMouseEnter={() => setIsPausedByHover(true)}
      onMouseLeave={handleMouseLeave}
      aria-label="Featured spotlight"
      className="nm-keep-dark relative overflow-hidden rounded-[28px] bg-[#0b0c16] shadow-[0_30px_80px_-28px_rgba(0,0,0,0.65)]"
    >
      {/* Cross-fading static-scale blurred artwork backdrop (no animated blur scaling) */}
      <AnimatePresence mode="sync">
        <motion.div
          key={`hero-bg-${activeTrack.id}-${heroArt}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
          className="absolute inset-0 pointer-events-none"
        >
          {heroArt && (
            <img
              key={`hero-bg-img-${activeTrack.id}-${heroArt}`}
              src={heroArt}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={handleHeroArtError}
              className="nm-ambient-drift w-full h-full object-cover saturate-115 opacity-22"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#070811]/94 via-[#090a14]/78 to-[#090a14]/52" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#070811]/90 via-transparent to-black/25" />
        </motion.div>
      </AnimatePresence>

      {/* Main content stage */}
      <div className="relative z-10 flex flex-col-reverse md:flex-row md:items-center justify-between gap-7 md:gap-8 px-6 pt-8 pb-6 sm:px-10 sm:pt-11 sm:pb-8 lg:px-12 lg:py-11 min-h-[340px] sm:min-h-[380px] lg:min-h-[420px]">
        {/* Left column: editorial title & animated actions */}
        <div className="flex-1 min-w-0 max-w-xl flex flex-col justify-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={`hero-copy-${activeTrack.id}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
              className="space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-white/70">
                <span>Featured</span>
                {activeTrack.genre && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeTrack.genre}</span>
                  </>
                )}
                {durationLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{durationLabel}</span>
                  </>
                )}
              </div>

              <h1
                className="font-['Fraunces',serif] font-semibold tracking-[-0.025em] text-white leading-[1.06] text-balance"
                style={{ fontSize: 'clamp(2rem, 4.4vw, 3.65rem)' }}
              >
                {activeTrack.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:text-[15px] text-white/80">
                <button
                  type="button"
                  onClick={() => onOpenArtist(getPrimaryArtist(activeTrack.artist))}
                  className="font-medium text-white hover:underline underline-offset-4 cursor-pointer text-left"
                >
                  {activeTrack.artist}
                </button>
                {albumLabel && (
                  <>
                    <span aria-hidden="true" className="text-white/40">
                      ·
                    </span>
                    <span className="text-white/65 truncate max-w-[260px]">{albumLabel}</span>
                  </>
                )}
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Animated Action Row */}
          <div className="flex items-center gap-3 mt-7">
            <motion.button
              type="button"
              onClick={handlePrimaryPlay}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="nm-sheen-btn inline-flex items-center gap-2.5 h-12 px-7 rounded-full bg-white text-[#09090b] text-sm font-bold shadow-[0_14px_34px_-10px_rgba(255,255,255,0.45)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              {isThisBuffering ? (
                <SonicBufferingIndicator size="xs" variant="light" label={`Loading ${activeTrack.title}`} />
              ) : isThisPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
              )}
              <span>{isThisPlaying ? 'Pause' : 'Play'}</span>
            </motion.button>

            <motion.button
              type="button"
              onClick={async () => {
                const next = await dbService.toggleFavorite(activeTrack);
                setIsFav(next);
                if (next) setHeartPulse((p) => p + 1);
              }}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.88 }}
              aria-label={isFav ? `Remove ${activeTrack.title} from liked` : `Like ${activeTrack.title}`}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                isFav
                  ? 'bg-rose-500/28 text-rose-400 ring-1 ring-rose-400/50'
                  : 'bg-white/12 text-white/90 hover:bg-white/22 ring-1 ring-white/15'
              }`}
            >
              <motion.span
                key={heartPulse}
                initial={heartPulse > 0 ? { scale: 0.6 } : false}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 14 }}
                className="flex items-center justify-center"
              >
                <Heart className={`w-5 h-5 ${isFav ? 'fill-rose-400' : ''}`} />
              </motion.span>
            </motion.button>

            {safeTracks.length > 1 && (
              <div className="flex items-center gap-1.5 ml-1">
                <motion.button
                  type="button"
                  onClick={() => stepSlide(-1)}
                  whileTap={{ scale: 0.9 }}
                  aria-label="Previous featured track"
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-white/12 hover:bg-white/22 text-white/85 hover:text-white transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={() => stepSlide(1)}
                  whileTap={{ scale: 0.9 }}
                  aria-label="Next featured track"
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-white/12 hover:bg-white/22 text-white/85 hover:text-white transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </motion.button>
              </div>
            )}
          </div>
        </div>

        {/* Right column: Floating Sleeve & Spinning Vinyl Disc (flat compositor-safe layers) */}
        <div className="relative flex items-center justify-center md:justify-end shrink-0 pr-14 sm:pr-16 lg:pr-20 self-center md:self-auto">
          <div
            onClick={handlePrimaryPlay}
            role="button"
            tabIndex={0}
            aria-label={isThisPlaying ? `Pause ${activeTrack.title}` : `Play ${activeTrack.title}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlePrimaryPlay();
              }
            }}
            className="group/stage relative w-[164px] h-[164px] sm:w-[210px] sm:h-[210px] md:w-[238px] md:h-[238px] lg:w-[268px] lg:h-[268px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 rounded-2xl transition-transform duration-300 ease-out hover:-translate-y-1"
          >
            {/* Expanding soundwave ripple rings while playing */}
            {isThisPlaying && (
              <>
                <span
                  aria-hidden="true"
                  className="nm-sound-ripple absolute -inset-3 rounded-full border border-white/25 pointer-events-none translate-x-[18%]"
                />
                <span
                  aria-hidden="true"
                  className="nm-sound-ripple-delay absolute -inset-3 rounded-full border border-white/20 pointer-events-none translate-x-[18%]"
                />
              </>
            )}

            {/* Soft radial contact glow behind sleeve (no blur-3xl inside transform layer) */}
            <div
              aria-hidden="true"
              className="absolute -inset-6 rounded-full pointer-events-none opacity-65 transition-opacity duration-500 group-hover/stage:opacity-90"
              style={{
                background: 'radial-gradient(circle at center, rgba(255,255,255,0.16) 0%, transparent 68%)',
              }}
            />

            {/* Spinning Vinyl Disc sliding out from behind sleeve */}
            <motion.div
              aria-hidden="true"
              animate={{
                x: isThisPlaying ? '42%' : '26%',
              }}
              whileHover={{ x: '44%' }}
              transition={{ type: 'spring', stiffness: 180, damping: 22 }}
              className="absolute inset-[4%] rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.72)] overflow-hidden"
            >
              <div
                className={`relative w-full h-full rounded-full nm-vinyl-grooves ${
                  isThisPlaying ? 'nm-vinyl-spinning' : 'nm-vinyl-idle'
                }`}
              >
                <div className="absolute inset-0 rounded-full nm-vinyl-sheen" />
                {/* Vinyl center label using real cover artwork */}
                <div className="absolute inset-[31%] rounded-full overflow-hidden ring-2 ring-black/60 shadow-inner bg-neutral-900">
                  {heroArt && (
                    <img
                      key={`vinyl-lbl-${activeTrack.id}-${heroArt}`}
                      src={heroArt}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={handleHeroArtError}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                {/* Center spindle hole */}
                <div className="absolute inset-[47%] rounded-full bg-[#0a0a0e] ring-1 ring-white/25" />
              </div>
            </motion.div>

            {/* Floating Album Sleeve */}
            <AnimatePresence mode="wait">
              <motion.div
                key={`hero-sleeve-${activeTrack.id}-${heroArt}`}
                initial={{ opacity: 0, scale: 0.9, rotate: -4 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.94, rotate: 3 }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                className="relative w-full h-full rounded-2xl overflow-hidden shadow-[0_28px_60px_-14px_rgba(0,0,0,0.8)] ring-1 ring-white/15 bg-neutral-900"
              >
                {heroArt ? (
                  <img
                    key={`hero-sleeve-img-${activeTrack.id}-${heroArt}`}
                    src={heroArt}
                    alt={activeTrack.title}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onError={handleHeroArtError}
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover/stage:scale-105"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black">
                    <Music className="w-16 h-16 text-white/25" />
                  </div>
                )}

                {/* Hover / playing overlay */}
                <div
                  className={`absolute inset-0 bg-black/35 flex items-center justify-center transition-opacity duration-200 ${
                    isThisPlaying || isThisBuffering
                      ? 'opacity-100'
                      : 'opacity-0 group-hover/stage:opacity-100'
                  }`}
                >
                  {isThisBuffering ? (
                    <SonicBufferingIndicator size="md" variant="dark" label={`Loading ${activeTrack.title}`} />
                  ) : isThisPlaying ? (
                    <LiveBeatVisualizer isPlaying bars={4} variant="compact" className="h-6" />
                  ) : (
                    <span className="w-14 h-14 rounded-full bg-white text-[#09090b] flex items-center justify-center shadow-xl">
                      <Play className="w-6 h-6 fill-current translate-x-[1px]" />
                    </span>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Bottom animated track selector strip */}
      {safeTracks.length > 1 && (
        <div className="relative z-10 px-6 pb-5 sm:px-10 lg:px-12">
          <div className="grid grid-cols-5 gap-2 sm:gap-3">
            {safeTracks.map((tr, idx) => {
              const selected = idx === currentIdx;
              return (
                <button
                  key={`hero-sel-${tr.id}-${idx}`}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-label={`Spotlight ${tr.title}`}
                  className={`group/thumb relative flex flex-col gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-lg py-1 transition-opacity ${
                    selected ? 'opacity-100' : 'opacity-50 hover:opacity-85'
                  }`}
                >
                  {/* Animated progress rail */}
                  <div className="relative h-[2px] w-full rounded-full bg-white/20 overflow-hidden">
                    {selected && (
                      <div
                        key={`prog-${currentIdx}-${isPausedByHover ? 'p' : 'r'}`}
                        className="nm-hero-progress-fill absolute inset-0 bg-white rounded-full"
                        style={{
                          animationPlayState: isPausedByHover ? 'paused' : 'running',
                        }}
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-md overflow-hidden bg-neutral-900 shrink-0 ring-1 ring-white/10">
                      <TrackArtworkImage
                        track={tr}
                        alt=""
                        ariaHidden
                        className="w-full h-full object-cover"
                        iconClassName="w-3.5 h-3.5 text-white/35"
                      />
                    </div>
                    <span className="hidden lg:block text-xs font-medium text-white truncate">
                      {tr.title}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </motion.section>
  );
};

// ---------------------------------------------------------------------------
// Animated Borderless Artwork Card
// ---------------------------------------------------------------------------
interface ShelfCardProps {
  track: Track;
  queue: Track[];
  index: number;
  isRail?: boolean;
  onOpenArtist: (artistName: string) => void;
  className?: string;
}

const ShelfCard: React.FC<ShelfCardProps> = React.memo(
  ({ track, queue, index, isRail = false, onOpenArtist, className = '' }) => {
    const { playTrack, currentTrack, isPlaying, isBuffering, togglePlayPause } = usePlayer();
    const { src: artworkSrc, handleError: handleArtworkError } = useResilientArtwork(track);

    const isCurrent = Boolean(
      currentTrack &&
        (currentTrack.id === track.id || MatchingEngine.isSameRecording(currentTrack, track))
    );
    const isThisPlaying = isCurrent && isPlaying;
    const isThisBuffering = isCurrent && isBuffering;

    return (
      <motion.div
        initial={isRail ? false : { opacity: 0, y: 16 }}
        whileInView={isRail ? undefined : { opacity: 1, y: 0 }}
        viewport={isRail ? undefined : { once: true, amount: 'some' }}
        transition={{
          duration: 0.4,
          delay: Math.min(index * 0.035, 0.24),
          ease: EASE_OUT_EXPO,
        }}
        whileHover={{ y: -5 }}
        onClick={() => (isCurrent ? togglePlayPause() : playTrack(track, [track]))}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isCurrent) togglePlayPause();
            else playTrack(track, [track]);
          }
        }}
        className={`group flex flex-col cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] rounded-xl ${className}`}
      >
        <div className="relative aspect-square w-full mb-2.5">
          {/* Subtle peeking vinyl disc on hover */}
          <div
            aria-hidden="true"
            className={`absolute inset-[8%] rounded-full nm-vinyl-grooves shadow-md transition-transform duration-500 ease-out pointer-events-none ${
              isThisPlaying
                ? 'translate-x-[16%] -translate-y-[8%] nm-vinyl-spinning'
                : 'translate-x-0 translate-y-0 opacity-0 group-hover:opacity-100 group-hover:translate-x-[11%] group-hover:-translate-y-[7%]'
            }`}
          />

          <div
            className={`nm-keep-dark nm-card-glint relative w-full h-full rounded-xl overflow-hidden bg-neutral-900/90 shadow-[0_10px_28px_-14px_rgba(0,0,0,0.45)] group-hover:shadow-[0_24px_44px_-14px_rgba(0,0,0,0.65)] transition-shadow duration-300 ${
              isCurrent ? 'ring-2 ring-[var(--nm-accent-secondary)] shadow-[0_18px_38px_-12px_var(--nm-secondary-glow)]' : ''
            }`}
          >
            {artworkSrc ? (
              <img
                key={`${track.id}-${artworkSrc}`}
                src={artworkSrc}
                alt={track.title}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={handleArtworkError}
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.07]"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black">
                <Music className="w-10 h-10 text-white/30" />
              </div>
            )}

            {(isThisPlaying || isThisBuffering) && (
              <div className="absolute inset-0 bg-black/30 pointer-events-none" />
            )}

          {(isThisPlaying || isThisBuffering) && (
            <div className="absolute top-2.5 left-2.5 h-6 px-2 rounded-md bg-black/78 flex items-center pointer-events-none">
              {isThisBuffering ? (
                <SonicBufferingIndicator size="xs" variant="dark" label={`Loading ${track.title}`} />
              ) : (
                <LiveBeatVisualizer isPlaying={isThisPlaying} bars={3} variant="compact" className="h-3" />
              )}
            </div>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={(e) => {
              e.stopPropagation();
              if (isCurrent) togglePlayPause();
              else playTrack(track, [track]);
            }}
            aria-label={
              isThisBuffering
                ? `Loading ${track.title}`
                : isThisPlaying
                ? `Pause ${track.title}`
                : `Play ${track.title}`
            }
            className={`absolute bottom-2.5 right-2.5 w-11 h-11 rounded-full flex items-center justify-center bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] shadow-[0_10px_24px_rgba(0,0,0,0.38)] transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] ${
              isCurrent
                ? 'opacity-100 translate-y-0 scale-100'
                : 'opacity-0 translate-y-2.5 scale-90 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100'
            }`}
          >
            {isThisBuffering ? (
              <span
                role="status"
                aria-label={`Loading ${track.title}`}
                className="inline-block w-3.5 h-3.5 rounded-full border-[1.5px] border-current/25 border-t-current animate-spin"
              />
            ) : isThisPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
            )}
          </motion.button>
          </div>
        </div>

        <h3
          className={`text-[13px] sm:text-sm font-semibold truncate leading-snug transition-colors ${
            isCurrent ? 'text-[var(--nm-accent-secondary)]' : 'text-[var(--nm-text-primary)]'
          }`}
          title={track.title}
        >
          {track.title}
        </h3>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenArtist(getPrimaryArtist(track.artist));
          }}
          className="text-xs text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] truncate text-left mt-0.5 transition-colors cursor-pointer"
          title={track.artist}
        >
          {track.artist}
        </button>
      </motion.div>
    );
  }
);

// ---------------------------------------------------------------------------
// Editorial Top Charts Bento (#1 Spotlight + Animated Rows #2-#7)
// ---------------------------------------------------------------------------
interface ChartRowProps {
  track: Track;
  rank: number;
  queue: Track[];
  onOpenArtist: (artistName: string) => void;
}

const ChartRow: React.FC<ChartRowProps> = React.memo(({ track, rank, queue, onOpenArtist }) => {
  const { playTrack, currentTrack, isPlaying, isBuffering, togglePlayPause } = usePlayer();
  const { src: artworkSrc, handleError: handleArtworkError } = useResilientArtwork(track);
  const [isFav, setIsFav] = useState(false);
  const [heartPulse, setHeartPulse] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const syncFav = () => {
      dbService.isFavorite(track.id).then((fav) => {
        if (!cancelled) setIsFav(fav);
      });
    };
    syncFav();
    const onFavChange = (ev: Event) => {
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
    window.addEventListener('novamusic:favorites-changed', onFavChange);
    return () => {
      cancelled = true;
      window.removeEventListener('novamusic:favorites-changed', onFavChange);
    };
  }, [track.id]);

  const isCurrent = Boolean(
    currentTrack &&
      (currentTrack.id === track.id || MatchingEngine.isSameRecording(currentTrack, track))
  );
  const isThisPlaying = isCurrent && isPlaying;
  const isThisBuffering = isCurrent && isBuffering;
  const durationLabel = formatDuration(track.durationSeconds);

  return (
    <motion.div
      initial={{ opacity: 0, x: 14 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.38, delay: Math.min((rank - 2) * 0.045, 0.25), ease: EASE_OUT_EXPO }}
      whileHover={{ x: 4 }}
      onClick={() => (isCurrent ? togglePlayPause() : playTrack(track, [track]))}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (isCurrent) togglePlayPause();
          else playTrack(track, [track]);
        }
      }}
      className="group relative flex items-center gap-3.5 px-3 py-2.5 min-h-[64px] rounded-xl hover:bg-[var(--nm-surface-subtle)] border-b border-[var(--nm-border)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] overflow-hidden"
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-2.5 bottom-2.5 w-[2.5px] rounded-full transition-all duration-200 ${
          isCurrent
            ? 'bg-[var(--nm-accent-secondary)] opacity-100 scale-y-100'
            : 'bg-[var(--nm-accent-primary)] opacity-0 scale-y-50 group-hover:opacity-100 group-hover:scale-y-100'
        }`}
      />
      <span
        className={`w-7 text-center text-sm font-['Fraunces',serif] font-semibold tabular-nums shrink-0 ${
          isCurrent ? 'text-[var(--nm-accent-secondary)]' : 'text-[var(--nm-text-muted)]'
        }`}
      >
        {isThisPlaying ? (
          <span className="inline-flex justify-center">
            <LiveBeatVisualizer isPlaying bars={3} variant="compact" className="h-3.5" />
          </span>
        ) : (
          `0${rank}`
        )}
      </span>

      <div className="nm-keep-dark relative w-12 h-12 rounded-lg overflow-hidden bg-neutral-900 shrink-0 shadow-sm">
        {artworkSrc ? (
          <img
            key={`${track.id}-${artworkSrc}`}
            src={artworkSrc}
            alt={track.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={handleArtworkError}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-neutral-900">
            <Music className="w-4 h-4 text-white/35" />
          </div>
        )}
        <div
          className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
            isThisBuffering ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {isThisBuffering ? (
            <SonicBufferingIndicator size="xs" variant="dark" label={`Loading ${track.title}`} />
          ) : isThisPlaying ? (
            <Pause className="w-4 h-4 text-white fill-white" />
          ) : (
            <Play className="w-4 h-4 text-white fill-white translate-x-[0.5px]" />
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <p
          className={`text-sm font-semibold truncate leading-snug ${
            isCurrent ? 'text-[var(--nm-accent-secondary)]' : 'text-[var(--nm-text-primary)]'
          }`}
        >
          {track.title}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenArtist(getPrimaryArtist(track.artist));
          }}
          className="text-xs text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] truncate block max-w-full text-left transition-colors cursor-pointer"
        >
          {track.artist}
        </button>
      </div>

      <motion.button
        type="button"
        whileTap={{ scale: 0.8 }}
        onClick={async (e) => {
          e.stopPropagation();
          const next = await dbService.toggleFavorite(track);
          setIsFav(next);
          if (next) setHeartPulse((p) => p + 1);
        }}
        aria-label={isFav ? `Remove ${track.title} from liked` : `Like ${track.title}`}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] ${
          isFav
            ? 'text-rose-500 opacity-100'
            : 'text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] opacity-0 group-hover:opacity-100'
        }`}
      >
        <motion.span
          key={heartPulse}
          initial={heartPulse > 0 ? { scale: 0.5 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 14 }}
          className="flex items-center justify-center"
        >
          <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500' : ''}`} />
        </motion.span>
      </motion.button>

      {durationLabel && (
        <span className="hidden sm:inline text-xs text-[var(--nm-text-muted)] tabular-nums w-10 text-right shrink-0">
          {durationLabel}
        </span>
      )}
    </motion.div>
  );
});

const ChartSpotlightCard: React.FC<{
  track: Track;
  queue: Track[];
  onOpenArtist: (artistName: string) => void;
}> = ({ track, queue, onOpenArtist }) => {
  const { playTrack, currentTrack, isPlaying, isBuffering, togglePlayPause } = usePlayer();
  const { src: artworkSrc, handleError: handleArtworkError } = useResilientArtwork(track);

  const isCurrent = Boolean(
    currentTrack &&
      (currentTrack.id === track.id || MatchingEngine.isSameRecording(currentTrack, track))
  );
  const isThisPlaying = isCurrent && isPlaying;
  const isThisBuffering = isCurrent && isBuffering;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
      onClick={() => (isCurrent ? togglePlayPause() : playTrack(track, [track]))}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (isCurrent) togglePlayPause();
          else playTrack(track, [track]);
        }
      }}
      className="nm-keep-dark group relative overflow-hidden rounded-2xl aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[380px] bg-neutral-900 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)]"
    >
      {artworkSrc ? (
        <img
          key={`chart1-${track.id}-${artworkSrc}`}
          src={artworkSrc}
          alt={track.title}
          referrerPolicy="no-referrer"
          onError={handleArtworkError}
          className={`w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06] ${
            isThisPlaying ? 'nm-spotlight-kenburns' : ''
          }`}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 via-neutral-900 to-black">
          <Music className="w-14 h-14 text-white/25" />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/15" />

      <div className="absolute top-5 left-5 flex items-center gap-3 text-white">
        <span className="font-['Fraunces',serif] text-4xl sm:text-5xl font-semibold leading-none tracking-tight">
          01
        </span>
        {isThisPlaying && (
          <LiveBeatVisualizer isPlaying bars={3} variant="compact" className="h-4 mt-1" />
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-['Fraunces',serif] text-xl sm:text-2xl font-semibold text-white leading-tight truncate">
            {track.title}
          </h3>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenArtist(getPrimaryArtist(track.artist));
            }}
            className="text-sm text-white/80 hover:text-white truncate block max-w-full mt-1 transition-colors cursor-pointer"
          >
            {track.artist}
          </button>
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.9 }}
          onClick={(e) => {
            e.stopPropagation();
            if (isCurrent) togglePlayPause();
            else playTrack(track, [track]);
          }}
          aria-label={isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className="w-12 h-12 rounded-full bg-white text-[#09090b] flex items-center justify-center shrink-0 shadow-xl cursor-pointer"
        >
          {isThisBuffering ? (
            <SonicBufferingIndicator size="xs" variant="light" label={`Loading ${track.title}`} />
          ) : isThisPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current translate-x-[0.5px]" />
          )}
        </motion.button>
      </div>
    </motion.div>
  );
};

// ---------------------------------------------------------------------------
// Wide Atmospheric Mood Tiles
// ---------------------------------------------------------------------------
const MoodStrip: React.FC<{ moods: MoodCardData[] }> = ({ moods }) => {
  const { playTrack } = usePlayer();
  const activeMoods = moods.filter((m) => m.tracks.length > 0);
  if (activeMoods.length === 0) return null;

  return (
    <section className="nm-cv-section">
      <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[var(--nm-text-primary)] mb-4">
        Moods
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {activeMoods.map((mood, idx) => {
          const lead = mood.tracks[0];
          return (
            <motion.button
              key={mood.id}
              type="button"
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.42, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
              whileHover={{ y: -5, scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => playTrack(lead, mood.tracks)}
              className="nm-keep-dark group relative overflow-hidden rounded-2xl aspect-[16/10] sm:aspect-[4/3] text-left shadow-[0_14px_34px_-14px_rgba(0,0,0,0.5)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)]"
            >
              <TrackArtworkImage
                track={lead}
                alt={mood.label}
                className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                placeholderClassName="w-full h-full bg-neutral-900"
                iconClassName="w-7 h-7 text-white/20"
              />
              <div
                className="absolute inset-0 opacity-75 transition-opacity duration-300 group-hover:opacity-85"
                style={{
                  background: `linear-gradient(155deg, ${mood.accentFrom} 0%, ${mood.accentTo} 100%)`,
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

              <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-['Fraunces',serif] text-lg sm:text-xl font-semibold text-white leading-none">
                    {mood.label}
                  </div>
                  <div className="text-[11px] text-white/75 mt-1 truncate">
                    {mood.caption}
                  </div>
                </div>
                <span className="w-8 h-8 rounded-full bg-white/22 text-white flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:bg-white group-hover:text-[#09090b]">
                  <ArrowUpRight className="w-4 h-4" />
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
};

// ---------------------------------------------------------------------------
// Horizontal Snap Shelf / Responsive Grid
// ---------------------------------------------------------------------------
interface MusicShelfProps {
  sectionId?: string;
  categoryKey: string;
  title: string;
  tracks: Track[];
  layout: 'rail' | 'grid';
  onOpenArtist: (artistName: string) => void;
  onLoadMore: (categoryKey: string) => Promise<void>;
  isLoadingMore: boolean;
}

const MusicShelf: React.FC<MusicShelfProps> = ({
  sectionId,
  categoryKey,
  title,
  tracks,
  layout,
  onOpenArtist,
  onLoadMore,
  isLoadingMore,
}) => {
  const railRef = useRef<HTMLDivElement>(null);

  if (!tracks || tracks.length === 0) return null;

  const scrollRail = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(360, el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <motion.section
      id={sectionId}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
      className="nm-cv-section group/shelf scroll-mt-6"
    >
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[var(--nm-text-primary)] truncate">
          {title}
        </h2>

        <div className="flex items-center gap-1 shrink-0">
          {layout === 'rail' && (
            <div className="hidden md:flex items-center gap-0.5 mr-1 opacity-0 group-hover/shelf:opacity-100 focus-within:opacity-100 transition-opacity">
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => scrollRail(-1)}
                aria-label={`Scroll ${title} left`}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] hover:bg-[var(--nm-surface-subtle)] transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => scrollRail(1)}
                aria-label={`Scroll ${title} right`}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] hover:bg-[var(--nm-surface-subtle)] transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </motion.button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onLoadMore(categoryKey)}
            disabled={isLoadingMore}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
          >
            {isLoadingMore ? (
              <span
                role="status"
                aria-label={`Loading more ${title}`}
                className="inline-block w-3.5 h-3.5 rounded-full border-[1.5px] border-current/25 border-t-current animate-spin"
              />
            ) : (
              <>
                <span>More</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {layout === 'rail' ? (
        <div
          ref={railRef}
          className="flex gap-4 sm:gap-5 overflow-x-auto scrollbar-none snap-x snap-mandatory pt-4 pb-2 -mx-4 px-4 md:mx-0 md:px-0"
        >
          {tracks.map((track, idx) => (
            <ShelfCard
              key={`${track.id}-${idx}`}
              track={track}
              queue={tracks}
              index={idx}
              isRail
              onOpenArtist={onOpenArtist}
              className="w-[148px] sm:w-[168px] lg:w-[184px] shrink-0 snap-start"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-6 sm:gap-x-5 sm:gap-y-7 pt-3">
          {tracks.map((track, idx) => (
            <ShelfCard
              key={`${track.id}-${idx}`}
              track={track}
              queue={tracks}
              index={idx}
              onOpenArtist={onOpenArtist}
            />
          ))}
        </div>
      )}
    </motion.section>
  );
};

// ---------------------------------------------------------------------------
// Clean Loading Skeleton (matches Hero + Shelves geometry)
// ---------------------------------------------------------------------------
const HomeSkeleton: React.FC = () => (
  <div className="space-y-10 animate-pulse" aria-busy="true" aria-label="Loading homepage">
    <div className="h-[340px] sm:h-[390px] rounded-[28px] bg-[var(--nm-surface-subtle)]" />
    <div className="h-10 w-64 rounded-full bg-[var(--nm-surface-subtle)]" />
    {[0, 1].map((row) => (
      <div key={row} className="space-y-4">
        <div className="h-5 w-32 rounded bg-[var(--nm-surface-subtle)]" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <div className="aspect-square rounded-xl bg-[var(--nm-surface-subtle)]" />
              <div className="h-3.5 w-3/4 rounded bg-[var(--nm-surface-subtle)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--nm-surface-subtle)]" />
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// Main HomeView
// ---------------------------------------------------------------------------
export const HomeView: React.FC<HomeViewProps> = ({ onOpenArtist }) => {
  const [activeFilter, setActiveFilter] = useState<HomeFilterTab>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [loadingCategoryMap, setLoadingCategoryMap] = useState<Record<string, boolean>>({});
  const [categoryPageMap, setCategoryPageMap] = useState<Record<string, number>>({});

  const [trendingTracks, setTrendingTracks] = useState<Track[]>([]);
  const [recommendedTracks, setRecommendedTracks] = useState<Track[]>([]);
  const [partyTracks, setPartyTracks] = useState<Track[]>([]);
  const [tasteLabel, setTasteLabel] = useState<string>('Picked For You');
  const [topChartsTracks, setTopChartsTracks] = useState<Track[]>([]);
  const [featuredArtists, setFeaturedArtists] = useState<
    Array<{ id: string; name: string; imageUrl: string; genre?: string; region?: string }>
  >([]);
  const [hydratedPortraits, setHydratedPortraits] = useState<Record<string, string>>({});
  const [failedArtistPortraits, setFailedArtistPortraits] = useState<Set<string>>(() => new Set());
  const attemptedPortraitsRef = useRef<Set<string>>(new Set());

  // National
  const [nationalBolly, setNationalBolly] = useState<Track[]>([]);
  const [nationalPunjabi, setNationalPunjabi] = useState<Track[]>([]);
  const [nationalHaryanvi, setNationalHaryanvi] = useState<Track[]>([]);
  const [nationalDevotional, setNationalDevotional] = useState<Track[]>([]);
  const [nationalRegional, setNationalRegional] = useState<Track[]>([]);

  // International & Moods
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
    if (Array.isArray(data.trending)) setTrendingTracks(data.trending);
    if (Array.isArray(data.recommended)) setRecommendedTracks(data.recommended);
    if (typeof data.tasteLabel === 'string' && data.tasteLabel.trim()) {
      setTasteLabel(data.tasteLabel.trim());
    }
    const incomingParty = Array.isArray(data.party)
      ? data.party
      : Array.isArray(data.international?.party)
      ? data.international.party
      : null;
    if (incomingParty) setPartyTracks(incomingParty);
    if (Array.isArray(data.topCharts)) setTopChartsTracks(data.topCharts);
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
    let boundaryTimer: ReturnType<typeof setTimeout> | null = null;

    const loadPersonalizedFeed = async (forceFetch = false) => {
      const { cycleKey, nextRefreshAt } = getClient12HourCycleKey();
      const tzOffset = new Date().getTimezoneOffset();

      // Gather user taste signals (favorites + listening history + interest profile)
      const [historyEntries, favorites] = await Promise.all([
        dbService.getHistory(30).catch(() => [] as Array<{ id: string; track: Track; timestamp: number }>),
        dbService.getFavorites().catch(() => [] as Track[]),
      ]);
      const historyTracks: Track[] = historyEntries.map((h) => h.track).filter(Boolean);
      const profile = loadInterestProfile();
      const now = Date.now();
      const tasteSummary = buildTasteSummary(profile, now);

      const topProfileArtists = Object.values(profile.artists || {})
        .map((entry) => ({
          name: entry.label,
          score: decayScore(entry.score, entry.updatedAt, now),
        }))
        .filter((x) => x.score >= 1.5 && Boolean(x.name))
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((x) => x.name);

      const historyArtists = [...favorites.slice(0, 4), ...historyTracks.slice(0, 6)]
        .map((t) => getPrimaryArtist(t.artist))
        .filter((a) => a && a !== 'Unknown Artist');

      const mergedArtists = Array.from(new Set([...tasteSummary.topArtists, ...topProfileArtists, ...historyArtists])).slice(0, 6);
      const topProfileVibes = Object.values(profile.vibes || {})
        .map((entry) => ({ label: entry.label, score: decayScore(entry.score, entry.updatedAt, now) }))
        .filter((x) => x.score >= 1.0 && Boolean(x.label))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.label.toLowerCase());
      const favGenres = [...favorites.slice(0, 5), ...historyTracks.slice(0, 5)]
        .map((t) => String(t.genre || '').toLowerCase().trim())
        .filter((g) => g && g !== 'music');
      const mergedGenres = Array.from(new Set([...topProfileVibes, ...favGenres])).slice(0, 5);

      const mergedLanguages = Array.from(
        new Set(
          Object.values(profile.languages || {})
            .map((entry) => ({ label: entry.label, score: decayScore(entry.score, entry.updatedAt, now) }))
            .filter((x) => x.score >= 1.0 && Boolean(x.label))
            .sort((a, b) => b.score - a.score)
            .map((x) => x.label.toLowerCase())
        )
      ).slice(0, 4);
      const primaryVibe = tasteSummary.topVibe || topProfileVibes[0] || '';
      const excludeTitles = historyTracks.slice(0, 8).map((t) => t.title).filter(Boolean);
      const avoidArtists = Array.from(getAvoidArtistKeysSet(profile)).slice(0, 14);
      const favIdsSig = favorites.slice(0, 6).map((f) => f.id).join(',');

      const interestSig = `${mergedArtists.join('|')}::${mergedGenres.join('|')}::${mergedLanguages.join('|')}::${primaryVibe}::${avoidArtists.join('|')}::${favIdsSig}`;

      try {
        const rawCache = localStorage.getItem(HOME_FEED_LOCAL_CACHE_KEY);
        if (!forceFetch && rawCache) {
          const parsed = JSON.parse(rawCache);
          if (parsed?.payload) {
            // Hydrate immediately so Home feels instant even offline/slow network
            if (isMounted) {
              applyFeedPayload(parsed.payload);
              setIsLoading(false);
            }
            if (
              parsed.cycleKey === cycleKey &&
              parsed.interestSig === interestSig &&
              Date.now() < Number(parsed.nextRefreshAt || 0)
            ) {
              return;
            }
          }
        }
      } catch {
        // ignore storage parse failure
      }

      const qs = new URLSearchParams();
      qs.set('tzOffset', String(tzOffset));
      if (mergedArtists.length > 0) qs.set('artists', mergedArtists.join(','));
      if (mergedGenres.length > 0) qs.set('genres', mergedGenres.join(','));
      if (mergedLanguages.length > 0) qs.set('languages', mergedLanguages.join(','));
      if (primaryVibe) qs.set('vibe', primaryVibe);
      if (excludeTitles.length > 0) qs.set('exclude', excludeTitles.join(','));
      if (avoidArtists.length > 0) qs.set('avoidArtists', avoidArtists.join(','));
      if (forceFetch) qs.set('refresh', '1');

      try {
        const res = await fetch(`/api/home/feed?${qs.toString()}`);
        const data = res.ok ? await res.json() : null;
        if (!isMounted || !data) return;
        applyFeedPayload(data);
        try {
          localStorage.setItem(
            HOME_FEED_LOCAL_CACHE_KEY,
            JSON.stringify({
              cycleKey: data.cycleKey || cycleKey,
              nextRefreshAt: Number(data.nextRefreshAt || nextRefreshAt),
              interestSig,
              payload: data,
            })
          );
        } catch {
          // ignore storage quota errors
        }
      } catch {
        // ignore transient network errors
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    const schedule12HourRefresh = () => {
      if (boundaryTimer) clearTimeout(boundaryTimer);
      const { nextRefreshAt } = getClient12HourCycleKey();
      const delay = Math.max(5000, Math.min(nextRefreshAt - Date.now() + 1500, 12 * 60 * 60 * 1000 + 5000));
      boundaryTimer = setTimeout(() => {
        if (!isMounted) return;
        loadPersonalizedFeed(true).finally(() => schedule12HourRefresh());
      }, delay);
    };

    let tasteRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    const handleTasteUpdated = () => {
      if (tasteRefreshTimer) clearTimeout(tasteRefreshTimer);
      tasteRefreshTimer = setTimeout(() => {
        if (isMounted) {
          void loadPersonalizedFeed(false);
        }
      }, 650);
    };

    loadPersonalizedFeed(false);
    schedule12HourRefresh();

    const handleResumeCheck = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      try {
        const rawCache = localStorage.getItem(HOME_FEED_LOCAL_CACHE_KEY);
        const parsed = rawCache ? JSON.parse(rawCache) : null;
        const { cycleKey } = getClient12HourCycleKey();
        if (!parsed || parsed.cycleKey !== cycleKey || Date.now() >= Number(parsed.nextRefreshAt || 0)) {
          loadPersonalizedFeed(false);
          schedule12HourRefresh();
        }
      } catch {
        loadPersonalizedFeed(false);
      }
    };

    window.addEventListener('focus', handleResumeCheck);
    window.addEventListener('novamusic:interest-updated', handleTasteUpdated);
    window.addEventListener('novamusic:favorites-changed', handleTasteUpdated);
    document.addEventListener('visibilitychange', handleResumeCheck);
    return () => {
      isMounted = false;
      if (boundaryTimer) clearTimeout(boundaryTimer);
      if (tasteRefreshTimer) clearTimeout(tasteRefreshTimer);
      window.removeEventListener('focus', handleResumeCheck);
      window.removeEventListener('novamusic:interest-updated', handleTasteUpdated);
      window.removeEventListener('novamusic:favorites-changed', handleTasteUpdated);
      document.removeEventListener('visibilitychange', handleResumeCheck);
    };
  }, [applyFeedPayload]);

  const handleLoadMoreCategory = async (categoryKey: string) => {
    if (loadingCategoryMap[categoryKey]) return;
    const nextPage = (categoryPageMap[categoryKey] || 0) + 1;
    setLoadingCategoryMap((prev) => ({ ...prev, [categoryKey]: true }));
    try {
      const res = await fetch(
        `/api/home/category-more?category=${encodeURIComponent(categoryKey)}&page=${nextPage}&tzOffset=${new Date().getTimezoneOffset()}`
      );
      if (res.ok) {
        const data = await res.json();
        const incoming: Track[] = Array.isArray(data?.tracks) ? data.tracks : [];
        if (incoming.length > 0) {
          const setters: Record<string, React.Dispatch<React.SetStateAction<Track[]>>> = {
            trending: setTrendingTracks,
            party: setPartyTracks,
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

  // Pick 5 diverse spotlight tracks from trending / charts / recommended (never recent history)
  const spotlightTracks = useMemo(() => {
    const candidates: Track[] = [];
    if (trendingTracks[0]) candidates.push(trendingTracks[0]);
    if (internationalGlobal[0]) candidates.push(internationalGlobal[0]);
    if (nationalBolly[0]) candidates.push(nationalBolly[0]);
    if (nationalPunjabi[0]) candidates.push(nationalPunjabi[0]);
    if (recommendedTracks[0]) candidates.push(recommendedTracks[0]);
    return dedupeTracks([...candidates, ...trendingTracks, ...topChartsTracks], 5);
  }, [trendingTracks, internationalGlobal, nationalBolly, nationalPunjabi, recommendedTracks, topChartsTracks]);

  const chartTracks = useMemo(() => {
    const source = topChartsTracks.length > 0 ? topChartsTracks : trendingTracks;
    return dedupeTracks(source, 7);
  }, [topChartsTracks, trendingTracks]);

  const moodCards: MoodCardData[] = useMemo(
    () => [
      {
        id: 'party',
        label: 'Party Hits',
        caption: 'Turn up the night',
        tracks: partyTracks,
        accentFrom: 'rgba(217, 70, 239, 0.72)',
        accentTo: 'rgba(28, 12, 44, 0.9)',
      },
      {
        id: 'romantic',
        label: 'Romantic',
        caption: 'Soft melodies',
        tracks: internationalRomantic,
        accentFrom: 'rgba(190, 24, 93, 0.72)',
        accentTo: 'rgba(49, 10, 48, 0.88)',
      },
      {
        id: 'relax',
        label: 'Chill',
        caption: 'Slow down',
        tracks: internationalRelax,
        accentFrom: 'rgba(13, 148, 136, 0.68)',
        accentTo: 'rgba(10, 28, 44, 0.88)',
      },
      {
        id: 'phonk',
        label: 'Phonk',
        caption: 'Late-night drive',
        tracks: internationalPhonk,
        accentFrom: 'rgba(109, 40, 217, 0.72)',
        accentTo: 'rgba(17, 12, 34, 0.9)',
      },
      {
        id: 'motivational',
        label: 'Workout',
        caption: 'High energy',
        tracks: internationalMotivational,
        accentFrom: 'rgba(217, 70, 23, 0.72)',
        accentTo: 'rgba(30, 14, 10, 0.88)',
      },
    ],
    [partyTracks, internationalRomantic, internationalRelax, internationalPhonk, internationalMotivational]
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
        const reg: 'india' | 'global' | 'moods' =
          art.region === 'international'
            ? 'global'
            : art.region === 'moods'
            ? 'moods'
            : 'india';
        byKey.set(k, {
          id: art.id,
          name: cleanName,
          imageUrl:
            normalizeArtworkUrl(art.imageUrl) ||
            normalizeArtworkUrl(hydratedPortraits[cleanName.toLowerCase()]) ||
            '',
          region: reg,
        });
      }
    }

    const extract = (list: Track[], region: 'india' | 'global' | 'moods') => {
      for (const t of list) {
        const names = SearchOrchestrator.splitArtistCredits(t.artist).filter(
          (s) => s.length >= 2 && s.length <= 40 && !LABEL_IGNORE.test(s) && !LABEL_SUB_IGNORE.test(s)
        );
        for (const n of names) {
          const k = n.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!k || byKey.has(k)) continue;
          byKey.set(k, {
            id: `artist-${k}`,
            name: n,
            imageUrl: normalizeArtworkUrl(hydratedPortraits[n.toLowerCase()]) || '',
            region,
          });
        }
      }
    };

    extract(nationalBolly, 'india');
    extract(nationalPunjabi, 'india');
    extract(nationalRegional, 'india');
    extract(internationalGlobal, 'global');
    extract(internationalPop, 'global');
    extract(internationalRock, 'global');
    extract(internationalPhonk, 'moods');
    extract(internationalRomantic, 'moods');
    extract(internationalRelax, 'moods');

    const all = Array.from(byKey.values());
    if (activeFilter === 'all') return all.slice(0, 14);
    const matching = all.filter((a) => a.region === activeFilter);
    const rest = all.filter((a) => a.region !== activeFilter);
    return [...matching, ...rest].slice(0, 14);
  }, [
    featuredArtists,
    hydratedPortraits,
    activeFilter,
    nationalBolly,
    nationalPunjabi,
    nationalRegional,
    internationalGlobal,
    internationalPop,
    internationalRock,
    internationalPhonk,
    internationalRomantic,
    internationalRelax,
  ]);

  useEffect(() => {
    const missing = homeArtists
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
        const updates: Record<string, string> = {};
        for (const [rawName, val] of Object.entries<any>(data.portraits)) {
          const cleanImg = normalizeArtworkUrl(val?.imageUrl);
          if (cleanImg) updates[rawName.toLowerCase()] = cleanImg;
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

  const artistRailRef = useRef<HTMLDivElement>(null);
  const shelfLayout: 'rail' | 'grid' = activeFilter === 'all' ? 'rail' : 'grid';
  const hasAnyTracks =
    trendingTracks.length > 0 ||
    nationalBolly.length > 0 ||
    internationalGlobal.length > 0 ||
    internationalRomantic.length > 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1440px] mx-auto space-y-9 sm:space-y-12 pb-10 select-none">
        {isLoading && !hasAnyTracks ? (
          <HomeSkeleton />
        ) : (
          <>
            {/* Featured Animated Vinyl Stage */}
            <FeaturedShowcase tracks={spotlightTracks} onOpenArtist={onOpenArtist} />

            {/* Sliding Spring Filter Tabs (no For You / Radio buttons, no recent history clutter) */}
            <nav
              aria-label="Home categories"
              className="flex items-center overflow-x-auto scrollbar-none -my-2 py-2"
            >
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--nm-surface-subtle)] border border-[var(--nm-border)]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'india', label: 'India' },
                    { id: 'global', label: 'Global' },
                    { id: 'moods', label: 'Moods' },
                  ] as const
                ).map((tab) => {
                  const active = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id)}
                      className={`relative h-9 px-5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] ${
                        active
                          ? 'text-[var(--nm-bg-base)]'
                          : 'text-[var(--nm-text-secondary)] hover:text-[var(--nm-text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="nm-home-filter-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[var(--nm-text-primary)] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeFilter}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                className="space-y-10 sm:space-y-12"
              >
                {/* Personalized Picked For You Shelf */}
                {activeFilter === 'all' && recommendedTracks.length > 0 && (
                  <MusicShelf
                    sectionId="cat-recommended"
                    categoryKey="trending"
                    title={tasteLabel || 'Picked For You'}
                    tracks={recommendedTracks}
                    layout="rail"
                    onOpenArtist={onOpenArtist}
                    onLoadMore={handleLoadMoreCategory}
                    isLoadingMore={Boolean(loadingCategoryMap['trending'])}
                  />
                )}

                {/* Trending Shelf */}
                {activeFilter === 'all' && trendingTracks.length > 0 && (
                  <MusicShelf
                    sectionId="cat-trending"
                    categoryKey="trending"
                    title="Trending Now"
                    tracks={trendingTracks}
                    layout="rail"
                    onOpenArtist={onOpenArtist}
                    onLoadMore={handleLoadMoreCategory}
                    isLoadingMore={Boolean(loadingCategoryMap['trending'])}
                  />
                )}

                {/* Party Hits Shelf */}
                {activeFilter === 'all' && partyTracks.length > 0 && (
                  <MusicShelf
                    sectionId="cat-party"
                    categoryKey="party"
                    title="Party Hits"
                    tracks={partyTracks}
                    layout="rail"
                    onOpenArtist={onOpenArtist}
                    onLoadMore={handleLoadMoreCategory}
                    isLoadingMore={Boolean(loadingCategoryMap['party'])}
                  />
                )}

                {/* Editorial Top Charts Split (#1 spotlight + rows 2-7) */}
                {activeFilter === 'all' && chartTracks.length > 0 && (
                  <section id="cat-charts" className="nm-cv-section scroll-mt-6">
                    <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[var(--nm-text-primary)] mb-4">
                      Top Charts
                    </h2>
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-stretch">
                      <div className="lg:col-span-5">
                        <ChartSpotlightCard
                          track={chartTracks[0]}
                          queue={chartTracks}
                          onOpenArtist={onOpenArtist}
                        />
                      </div>
                      <div className="lg:col-span-7 flex flex-col justify-between">
                        {chartTracks.slice(1, 7).map((track, idx) => (
                          <ChartRow
                            key={`chart-${track.id}-${idx}`}
                            track={track}
                            rank={idx + 2}
                            queue={chartTracks}
                            onOpenArtist={onOpenArtist}
                          />
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                {/* Wide Cinematic Mood Tiles */}
                {activeFilter === 'all' && <MoodStrip moods={moodCards} />}

                {/* Living Artists Stage (circular portrait + rotating hover halo) */}
                {homeArtists.length > 0 && (
                  <motion.section
                    id="cat-artists"
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 'some' }}
                    transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                    className="nm-cv-section group/shelf scroll-mt-6"
                  >
                    <div className="flex items-center justify-between gap-4 mb-4">
                      <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[var(--nm-text-primary)]">
                        Artists
                      </h2>
                      <div className="hidden md:flex items-center gap-0.5 opacity-0 group-hover/shelf:opacity-100 focus-within:opacity-100 transition-opacity">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          onClick={() => artistRailRef.current?.scrollBy({ left: -480, behavior: 'smooth' })}
                          aria-label="Scroll artists left"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] hover:bg-[var(--nm-surface-subtle)] transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          onClick={() => artistRailRef.current?.scrollBy({ left: 480, behavior: 'smooth' })}
                          aria-label="Scroll artists right"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--nm-text-muted)] hover:text-[var(--nm-text-primary)] hover:bg-[var(--nm-surface-subtle)] transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </motion.button>
                      </div>
                    </div>

                    <div
                      ref={artistRailRef}
                      className="flex gap-5 sm:gap-6 overflow-x-auto scrollbar-none snap-x snap-mandatory py-2 -mx-4 px-4 md:mx-0 md:px-0"
                    >
                      {homeArtists.map((artist, idx) => {
                        const portrait = getArtistAvatarUrl(artist.name, artist.imageUrl);
                        const showPortrait = Boolean(portrait) && !failedArtistPortraits.has(portrait);
                        return (
                          <motion.button
                            key={`${artist.id}-${idx}`}
                            type="button"
                            whileHover={{ y: -4 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => onOpenArtist(artist.name)}
                            className="group flex flex-col items-center gap-3 w-[112px] sm:w-[132px] shrink-0 snap-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] rounded-xl"
                          >
                            <div className="relative w-full aspect-square p-[3px] rounded-full">
                              <span
                                aria-hidden="true"
                                className="nm-artist-halo absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                              />
                              <div className="relative w-full h-full rounded-full overflow-hidden bg-[var(--nm-surface-subtle)] ring-2 ring-[var(--nm-bg-base)]">
                                {showPortrait ? (
                                  <img
                                    key={`hv-art-${artist.name}-${portrait}`}
                                    src={portrait}
                                    alt={artist.name}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    decoding="async"
                                    onError={() => {
                                      setFailedArtistPortraits((prev) => new Set(prev).add(portrait));
                                    }}
                                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-110"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
                                    <User className="w-10 h-10 text-white/35" />
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className="text-[13px] font-semibold text-[var(--nm-text-primary)] truncate w-full text-center transition-colors group-hover:text-[var(--nm-accent-secondary)]">
                              {artist.name}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </motion.section>
                )}

                {/* India */}
                {(activeFilter === 'all' || activeFilter === 'india') && (
                  <>
                    <MusicShelf
                      sectionId="cat-bollywood"
                      categoryKey="bollywood"
                      title="Bollywood"
                      tracks={nationalBolly}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['bollywood'])}
                    />
                    <MusicShelf
                      sectionId="cat-punjabi"
                      categoryKey="punjabi"
                      title="Punjabi"
                      tracks={nationalPunjabi}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['punjabi'])}
                    />
                    <MusicShelf
                      sectionId="cat-haryanvi"
                      categoryKey="haryanvi"
                      title="Haryanvi"
                      tracks={nationalHaryanvi}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['haryanvi'])}
                    />
                    <MusicShelf
                      sectionId="cat-regional"
                      categoryKey="regional"
                      title="South Indian"
                      tracks={nationalRegional}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['regional'])}
                    />
                    <MusicShelf
                      sectionId="cat-devotional"
                      categoryKey="devotional"
                      title="Devotional"
                      tracks={nationalDevotional}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['devotional'])}
                    />
                  </>
                )}

                {/* Global */}
                {(activeFilter === 'all' || activeFilter === 'global') && (
                  <>
                    <MusicShelf
                      sectionId="cat-global"
                      categoryKey="global"
                      title="Global"
                      tracks={internationalGlobal}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['global'])}
                    />
                    <MusicShelf
                      sectionId="cat-pop"
                      categoryKey="pop"
                      title="Pop"
                      tracks={internationalPop}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['pop'])}
                    />
                    {activeFilter === 'global' && partyTracks.length > 0 && (
                      <MusicShelf
                        sectionId="cat-global-party"
                        categoryKey="party"
                        title="Party Hits"
                        tracks={partyTracks}
                        layout={shelfLayout}
                        onOpenArtist={onOpenArtist}
                        onLoadMore={handleLoadMoreCategory}
                        isLoadingMore={Boolean(loadingCategoryMap['party'])}
                      />
                    )}
                    <MusicShelf
                      sectionId="cat-rock"
                      categoryKey="rock"
                      title="Rock"
                      tracks={internationalRock}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['rock'])}
                    />
                    <MusicShelf
                      sectionId="cat-electronic"
                      categoryKey="electronic"
                      title="Electronic"
                      tracks={internationalElectronic}
                      layout={shelfLayout}
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['electronic'])}
                    />
                  </>
                )}

                {/* Moods */}
                {activeFilter === 'moods' && (
                  <>
                    <MusicShelf
                      sectionId="cat-party-moods"
                      categoryKey="party"
                      title="Party Hits"
                      tracks={partyTracks}
                      layout="grid"
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['party'])}
                    />
                    <MusicShelf
                      sectionId="cat-romantic"
                      categoryKey="romantic"
                      title="Romantic"
                      tracks={internationalRomantic}
                      layout="grid"
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['romantic'])}
                    />
                    <MusicShelf
                      sectionId="cat-relax"
                      categoryKey="relax"
                      title="Chill"
                      tracks={internationalRelax}
                      layout="grid"
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['relax'])}
                    />
                    <MusicShelf
                      sectionId="cat-phonk"
                      categoryKey="phonk"
                      title="Phonk"
                      tracks={internationalPhonk}
                      layout="grid"
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['phonk'])}
                    />
                    <MusicShelf
                      sectionId="cat-sad"
                      categoryKey="sad"
                      title="Sad"
                      tracks={internationalSad}
                      layout="grid"
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['sad'])}
                    />
                    <MusicShelf
                      sectionId="cat-motivational"
                      categoryKey="motivational"
                      title="Workout"
                      tracks={internationalMotivational}
                      layout="grid"
                      onOpenArtist={onOpenArtist}
                      onLoadMore={handleLoadMoreCategory}
                      isLoadingMore={Boolean(loadingCategoryMap['motivational'])}
                    />
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </>
        )}
      </div>
    </MotionConfig>
  );
};
