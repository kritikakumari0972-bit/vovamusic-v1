import React, { useState, useEffect, useRef } from 'react';
import { 
  Search,
  Sparkles, 
  Music, 
  AlertCircle,
  Flame,
  PartyPopper,
  Heart,
  Moon,
  Play,
  CheckCircle2,
  ArrowRight,
  Clock,
  X,
  Zap,
  Disc3,
  ListPlus,
  TrendingUp,
  User,
} from 'lucide-react';
import { Track, Artist, Album, SearchIntent } from '../../types/music';
import { SearchEngine } from '../../services/api/searchEngine';
import { MatchingEngine } from '../../services/api/matchingEngine';
import {
  loadRecentSearches,
  saveRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} from '../../utils/recentSearches';
import { TrackRow } from '../track/TrackRow';
import { AddToPlaylistModal } from '../track/AddToPlaylistModal';
import { usePlayer } from '../../services/player/playerContext';
import {
  getArtistAvatarUrl,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import { TrackArtworkImage } from '../common/TrackArtworkImage';
import {
  artistsShareVerifiedPerson,
  extractTrackVariantTag,
  hasUnrequestedSequelOrPartNumber,
  isTributeOrImpostorArtist,
} from '../../services/ai/songDetectorGuardrails';
import { shouldSuppressCoverAlbum, scoreSearchAlbum } from '../../services/ai/junkMusicFilter';
import { SonicFetchingAnimation } from '../common/SonicFetchingAnimation';
import type { PreferredTrackBanner } from '../layout/Header';

interface SearchTrigger {
  query: string;
  mode: 'standard' | 'ai';
  nonce: number;
  preferredBanner?: PreferredTrackBanner;
}

function extractFromMovieHint(title?: string): string {
  const m = String(title || '').match(/[\(\[]\s*from\s+["'‘“]+([^"'\”\)\]]{3,})["'’”]*\s*[\)\]]/i);
  return m?.[1] ? MatchingEngine.normalize(m[1]).trim() : '';
}

function applyBannerContinuityAndGuard(
  tracks: Track[],
  searchText: string,
  preferredBanner?: PreferredTrackBanner
): Track[] {
  const out = tracks.map((t) => ({ ...t }));
  const bannerArt = preferredBanner ? normalizeArtworkUrl(preferredBanner.artworkUrl) : '';
  if (
    preferredBanner &&
    bannerArt &&
    !isCompilationArtworkUrl(bannerArt) &&
    !isPlaylistOrCompilationAlbum(preferredBanner.title, preferredBanner.subtitle, preferredBanner.title, searchText) &&
    !/^https?:\/\/i\.ytimg\.com\//i.test(bannerArt)
  ) {
    const bannerCore = MatchingEngine.extractCoreTitle(preferredBanner.title);
    const bannerVariant = extractTrackVariantTag(preferredBanner.title);
    const bannerMovie = extractFromMovieHint(preferredBanner.title);
    const bannerId = String(preferredBanner.id || '');
    const isIdMatch = (t: Track) => {
      const cleanTid = String(t.id || '');
      return Boolean(
        bannerId &&
          (bannerId === cleanTid ||
            bannerId === `sv-${cleanTid.replace(/^saavn-/, '')}` ||
            bannerId === `dz-${cleanTid.replace(/^deezer-/, '')}` ||
            t.availableSources?.some(
              (s) =>
                (s.provider === 'saavn' && bannerId === `sv-${s.providerTrackId}`) ||
                (s.provider === 'deezer' && bannerId === `dz-${s.providerTrackId}`)
            ))
      );
    };

    let matched = false;
    for (const t of out) {
      if (!isIdMatch(t)) continue;
      t.artworkUrl = bannerArt;
      t.highResArtworkUrl = bannerArt;
      matched = true;
      break;
    }

    if (!matched) {
      for (const t of out) {
        const tCore = MatchingEngine.extractCoreTitle(t.title);
        const coreMatch = Boolean(bannerCore && tCore && tCore === bannerCore);
        if (!coreMatch) continue;
        if (extractTrackVariantTag(t.title) !== bannerVariant) continue;
        const tMovie = extractFromMovieHint(t.title);
        if (bannerMovie && tMovie && !bannerMovie.includes(tMovie) && !tMovie.includes(bannerMovie)) {
          continue;
        }
        const personCheck = artistsShareVerifiedPerson(t.artist || '', preferredBanner.subtitle || '');
        if (personCheck.isFirstNameSoundalikeMismatch || !personCheck.matched) continue;
        t.artworkUrl = bannerArt;
        t.highResArtworkUrl = bannerArt;
        break;
      }
    }
  }

  const seenArtOwner = new Map<string, { coreTitle: string; albumNorm: string; artist: string }>();
  for (const t of out) {
    const rawArt = normalizeArtworkUrl(t.highResArtworkUrl || t.artworkUrl);
    if (!rawArt) continue;
    const dzMatch = rawArt.match(/\/images\/cover\/([a-z0-9]+)\//i);
    const artKey = dzMatch?.[1]
      ? `dzcover:${dzMatch[1].toLowerCase()}`
      : rawArt.split('?')[0].replace(/-\d+x\d+\./, '.').replace(/\/\d+x\d+bb/, '/artwork').toLowerCase();
    const coreT = MatchingEngine.extractCoreTitle(t.title);
    const albNorm =
      t.album && !isPlaylistOrCompilationAlbum(t.album, t.artist, t.title, searchText)
        ? MatchingEngine.normalizeBaseAlbumForArt(t.album)
        : '';
    const owner = seenArtOwner.get(artKey);
    if (owner) {
      const sameAlbum = Boolean(
        albNorm &&
          owner.albumNorm &&
          (albNorm === owner.albumNorm || albNorm.includes(owner.albumNorm) || owner.albumNorm.includes(albNorm))
      );
      const sameTitle = Boolean(coreT && owner.coreTitle && coreT === owner.coreTitle);
      const sameArtist = Boolean(
        artistsShareVerifiedPerson(t.artist || '', owner.artist || '').matched
      );
      const albumsDiffer = Boolean(albNorm && owner.albumNorm && !sameAlbum);
      if (albumsDiffer && !sameTitle && !sameArtist) {
        t.artworkUrl = '';
        t.highResArtworkUrl = '';
      }
    } else {
      seenArtOwner.set(artKey, { coreTitle: coreT, albumNorm: albNorm, artist: t.artist || '' });
    }
  }
  return out;
}

interface SearchViewProps {
  initialQuery?: string;
  searchTrigger?: SearchTrigger | null;
  onAiSearchingChange?: (loading: boolean) => void;
  onOpenArtist?: (artistName: string) => void;
  onOpenAlbum?: (album: Album) => void;
  onQueryChange?: (query: string) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({ 
  initialQuery = '', 
  searchTrigger = null,
  onAiSearchingChange,
  onOpenArtist,
  onOpenAlbum,
  onQueryChange
}) => {
  const { playTrack } = usePlayer();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Track[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [detectedIntent, setDetectedIntent] = useState<SearchIntent | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [loading, setLoading] = useState(false);
  const [, setLoadingMode] = useState<'standard' | 'ai'>('standard');
  const [activeTab, setActiveTab] = useState<'all' | 'songs' | 'artists' | 'albums'>('all');
  const [selectedTrackForPlaylist, setSelectedTrackForPlaylist] = useState<Track | null>(null);
  const [searched, setSearched] = useState(false);
  const [failedArtistImgs, setFailedArtistImgs] = useState<Set<string>>(() => new Set());

  // Suggested popular searches & natural category queries
  const suggestedQueries = [
    { label: 'Kesariya', icon: Flame },
    { label: 'Hanuman Chalisa', icon: Sparkles },
    { label: 'Arijit Singh', icon: Heart },
    { label: 'Tum Hi Ho', icon: Music },
    { label: 'Romantic Hindi Songs', icon: Heart },
    { label: 'Punjabi Dance Hits', icon: PartyPopper },
    { label: 'Taylor Swift', icon: Sparkles },
    { label: 'The Weeknd', icon: Moon },
  ];

  // Quick Category & Intent Filters
  const categoryFilters = [
    {
      label: 'Bollywood Hits',
      subtitle: 'Chart-topping Hindi releases',
      query: 'latest popular Bollywood songs',
      icon: Flame,
      gradient: 'from-rose-700/85 via-orange-700/70 to-amber-900/90',
    },
    {
      label: 'Punjabi Hits',
      subtitle: 'Bhangra & urban anthems',
      query: 'Punjabi dance hits',
      icon: Zap,
      gradient: 'from-amber-600/85 via-orange-700/70 to-red-900/90',
    },
    {
      label: 'Romantic Hindi',
      subtitle: 'Love ballads & soft duets',
      query: 'romantic Hindi love songs',
      icon: Heart,
      gradient: 'from-pink-700/85 via-rose-700/70 to-fuchsia-950/90',
    },
    {
      label: 'Devotional & Bhajans',
      subtitle: 'Aarti, chalisa & chants',
      query: 'Hanuman Chalisa peaceful morning bhajans',
      icon: Sparkles,
      gradient: 'from-yellow-700/80 via-amber-800/75 to-stone-900/95',
    },
    {
      label: 'Superhit Party',
      subtitle: 'Dance floor & club energy',
      query: 'superhit party dance songs',
      icon: PartyPopper,
      gradient: 'from-fuchsia-700/85 via-purple-700/75 to-indigo-950/95',
    },
    {
      label: 'English Pop',
      subtitle: 'Global hits & radio favorites',
      query: 'top hits pop',
      icon: Music,
      gradient: 'from-sky-700/85 via-blue-800/75 to-indigo-950/95',
    },
    {
      label: 'Sad & Lo-fi',
      subtitle: 'Late night & mellow moods',
      query: 'sad emotional heartbreak songs',
      icon: Moon,
      gradient: 'from-indigo-700/85 via-slate-800/80 to-zinc-950/95',
    },
    {
      label: '90s Classics',
      subtitle: 'Timeless evergreen melodies',
      query: '90s evergreen Bollywood hits Kumar Sanu',
      icon: Disc3,
      gradient: 'from-emerald-700/80 via-teal-800/75 to-slate-950/95',
    },
  ];

  const searchAbortRef = useRef<AbortController | null>(null);
  const lastHandledNonceRef = useRef<number>(0);
  const lastImmediateSearchRef = useRef<{ query: string; timestamp: number } | null>(null);

  const handleSearch = async (textToSearch: string, preferredBanner?: PreferredTrackBanner) => {
    const q = textToSearch.trim();
    if (!q) return;

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    saveRecentSearch(q);
    setRecentSearches(loadRecentSearches());
    setLoading(true);
    setLoadingMode('standard');
    setSearched(true);
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(false);

    try {
      const data = await SearchEngine.searchComprehensive(q, controller.signal);
      setDetectedIntent(data.intent);
      setArtists(data.artists);
      const primaryArtName = (data.intent?.detectedPrimaryArtist?.name || data.artists?.[0]?.name || '').trim();
      const primaryArtLow = primaryArtName.toLowerCase();
      const topTrackRefs = (data.tracks || []).slice(0, 4).map((t) => ({
        coreTitle: MatchingEngine.extractCoreTitle(t.title),
        artist: t.artist || '',
        album: t.album,
      }));
      setAlbums(
        (data.albums || [])
          .filter((alb) => {
            if (
              !alb?.title ||
              isPlaylistOrCompilationAlbum(alb.title, alb.artist, undefined, q) ||
              isCompilationArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl) ||
              MatchingEngine.isJunkTrack(alb.title, alb.artist || '', q, alb.title)
            ) {
              return false;
            }
            const albTitleLow = alb.title.toLowerCase();
            const albArtLow = (alb.artist || '').toLowerCase();
            if (
              primaryArtLow.length >= 4 &&
              Number(alb.totalTracks || 1) <= 2 &&
              albTitleLow.includes(primaryArtLow) &&
              !albArtLow.includes(primaryArtLow)
            ) {
              return false;
            }
            return !shouldSuppressCoverAlbum({
              album: { title: alb.title, artist: alb.artist, totalTracks: alb.totalTracks, releaseDate: alb.releaseDate },
              query: q,
              topTracks: topTrackRefs,
              topArtistName: primaryArtName,
              isArtistQuery: Boolean(data.intent?.isArtistQuery),
            });
          })
          .sort(
            (a, b) =>
              scoreSearchAlbum({
                album: { title: b.title, artist: b.artist, totalTracks: b.totalTracks, releaseDate: b.releaseDate },
                query: q,
                topTrack: topTrackRefs[0],
                topArtistName: primaryArtName,
              }) -
              scoreSearchAlbum({
                album: { title: a.title, artist: a.artist, totalTracks: a.totalTracks, releaseDate: a.releaseDate },
                query: q,
                topTrack: topTrackRefs[0],
                topArtistName: primaryArtName,
              })
          )
      );
      setResults(applyBannerContinuityAndGuard(data.tracks, q, preferredBanner));

      const missingPortraits = (data.artists || [])
        .filter((a) => !normalizeArtworkUrl(a.imageUrl))
        .map((a) => a.name);
      if (missingPortraits.length > 0 && !controller.signal.aborted) {
        fetch('/api/artist/portraits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ names: missingPortraits }),
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((pData) => {
            if (!pData?.portraits || controller.signal.aborted) return;
            const byKey = new Map<string, { imageUrl?: string; fanCount?: number; totalAlbums?: number }>(
              Object.entries(pData.portraits).map(([k, v]: [string, any]) => [k.toLowerCase(), v])
            );
            setArtists((prev) =>
              prev.map((art) => {
                const hit = byKey.get(art.name.toLowerCase());
                return hit?.imageUrl ? { ...art, imageUrl: hit.imageUrl, fanCount: art.fanCount || hit.fanCount, totalAlbums: art.totalAlbums || hit.totalAlbums } : art;
              })
            );
          })
          .catch(() => {});
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('Search failed:', err);
      }
    } finally {
      if (searchAbortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  const handleAiSearch = async (textToSearch: string, preferredBanner?: PreferredTrackBanner) => {
    const q = textToSearch.trim();
    if (!q) return;

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    saveRecentSearch(q);
    setRecentSearches(loadRecentSearches());
    setLoading(true);
    setLoadingMode('ai');
    setSearched(true);
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(true);

    const preIntent = SearchEngine.parseIntent(q);
    const wordCount = q.split(/\s+/).filter(Boolean).length;
    const hasExplicitNonTitleCue =
      /https?:\/\//i.test(q) ||
      /[\u0900-\u097F]/.test(q) ||
      /\s+x\s+/i.test(q) ||
      /^(?:lyrics?:|what\s+song|which\s+song|who\s+sings|who\s+sang|find\s+(?:the\s+|this\s+|that\s+|a\s+|me\s+)?song|play\s+(?:the\s+|this\s+|that\s+)?song|song\s+(?:where|that|which)|konsa\s+gaana|kaun\s*sa\s+gaana)/i.test(q) ||
      /\b(?:movie\s*songs?|film\s*songs?|soundtrack|ost|full\s*album|lyrics?:?|goes\s+like|whistl\w*|humm(?:ing|ed)?|saree|scene|entry\s+song|season\s+\d|episode\s+\d)\b/i.test(q);
    const isUrlOrClueOrLyric =
      !preIntent.isCategorySearch &&
      (hasExplicitNonTitleCue ||
        wordCount >= 5 ||
        /\b(?:movie|film|series|show|theme|rain)\b/i.test(q));

    try {
      let aiRes: Awaited<ReturnType<typeof SearchEngine.detectWithAi>> | null = null;
      let catalogData: Awaited<ReturnType<typeof SearchEngine.searchComprehensive>> | null = null;

      if (isUrlOrClueOrLyric && !preIntent.isCategorySearch) {
        const [aiSettled, catalogSettled] = await Promise.allSettled([
          SearchEngine.detectWithAi(q, controller.signal),
          SearchEngine.searchComprehensive(q, controller.signal, { skipAiDetect: true }),
        ]);
        if (controller.signal.aborted) return;
        aiRes = aiSettled.status === 'fulfilled' ? aiSettled.value : null;
        catalogData = catalogSettled.status === 'fulfilled' ? catalogSettled.value : null;
      } else {
        catalogData = await SearchEngine.searchComprehensive(q, controller.signal, { skipAiDetect: true });
        if (controller.signal.aborted) return;
      }

      const isCat = Boolean(preIntent.isCategorySearch || catalogData?.intent?.isCategorySearch);
      // Never let AI detection hijack a strong exact song-title (or title+artist) match already returned by catalog search
      const qCoreNorm = MatchingEngine.extractCoreTitle(q);
      const isTrackExactForQuery = (t: Track) => {
        if (hasUnrequestedSequelOrPartNumber(t.title || '', q)) return false;
        const tCore = MatchingEngine.extractCoreTitle(t.title);
        if (!qCoreNorm || !tCore) return false;
        if (
          tCore === qCoreNorm ||
          (MatchingEngine.phraseTokenCoverage(qCoreNorm, tCore) >= 0.85 &&
            MatchingEngine.phraseTokenCoverage(tCore, qCoreNorm) >= 0.72)
        ) {
          return true;
        }
        const comb = `${tCore} ${MatchingEngine.normalize(t.artist)}`;
        return (
          wordCount >= 2 &&
          MatchingEngine.phraseTokenCoverage(tCore, qCoreNorm) >= 0.8 &&
          MatchingEngine.phraseTokenCoverage(qCoreNorm, comb) >= 0.85
        );
      };
      const isTrackAuthoritative = (t: Track) => {
        if (isTributeOrImpostorArtist(t.artist || '', q)) return false;
        const rawRank = Number(t.rank || 0);
        const effRank = rawRank === 100000 ? 0 : rawRank;
        const srcCount = new Set((t.availableSources || []).map((s) => s.provider)).size;
        return (t.playCount || 0) >= 50_000 || effRank >= 120_000 || srcCount >= 2;
      };
      const strongDirectCatalogTrack =
        !isCat && !hasExplicitNonTitleCue && wordCount <= 6
          ? (catalogData?.tracks || []).slice(0, 3).find((t: Track) => isTrackExactForQuery(t) && isTrackAuthoritative(t))
          : undefined;
      const primaryCatArtist = catalogData?.intent?.detectedPrimaryArtist?.name || '';
      const queryMatchesPrimaryArtist = Boolean(
        primaryCatArtist &&
          (MatchingEngine.phraseTokenCoverage(q, primaryCatArtist) >= 0.78 ||
            MatchingEngine.phraseTokenCoverage(primaryCatArtist, q) >= 0.85)
      );
      const isDirectCatalogArtist = Boolean(
        !isCat &&
          !isUrlOrClueOrLyric &&
          catalogData?.intent?.isArtistQuery &&
          queryMatchesPrimaryArtist
      );

      if (!isUrlOrClueOrLyric && !isCat && !strongDirectCatalogTrack && !isDirectCatalogArtist) {
        aiRes = await SearchEngine.detectWithAi(q, controller.signal);
        if (controller.signal.aborted) return;
      }

      const aiDiffersFromDirectQuery = Boolean(
        strongDirectCatalogTrack && aiRes?.verifiedTrack && !isTrackExactForQuery(aiRes.verifiedTrack)
      );
      const aiHasValidMatch = Boolean(
        aiRes?.success &&
          aiRes?.verifiedTrack &&
          (aiRes?.aiDetection?.confidencePercent || 0) >= 75 &&
          !aiDiffersFromDirectQuery
      );
      const aiDetMode = aiHasValidMatch ? aiRes?.aiDetection?.detectedFromMode : undefined;
      const aiFoundMovieSoundtrack = Boolean(!isCat && aiHasValidMatch && aiDetMode === 'movie');
      const aiFoundLyricOrClue = Boolean(
        !isCat &&
          !aiFoundMovieSoundtrack &&
          aiHasValidMatch &&
          aiRes?.aiDetection?.canonicalTitle &&
          (aiDetMode === 'lyrics' || aiDetMode === 'clue' || aiDetMode === 'url' || aiDetMode === 'typo')
      );
      const isDirectArtistSearch = Boolean(
        isDirectCatalogArtist &&
          !aiFoundLyricOrClue &&
          !aiFoundMovieSoundtrack
      );
      const detectedTitle =
        !isCat && !isDirectArtistSearch && aiHasValidMatch ? aiRes?.aiDetection?.canonicalTitle?.trim() || '' : '';
      const detectedArtist =
        !isCat && !isDirectArtistSearch && aiHasValidMatch ? aiRes?.aiDetection?.canonicalArtist?.trim() || '' : '';
      const canonicalKeywords =
        (!isCat && !isDirectArtistSearch && !aiFoundMovieSoundtrack && aiHasValidMatch && aiRes?.aiDetection?.searchKeywords?.trim()) ||
        (aiFoundMovieSoundtrack ? aiRes?.aiDetection?.albumOrMovie?.trim() || q : [detectedTitle, detectedArtist].filter(Boolean).join(' ').trim());

      const hasDetectedRealSong = Boolean(!isCat && !isDirectArtistSearch && aiHasValidMatch && detectedTitle && detectedArtist);

      const isExplicitCrossoverOrEdit =
        /\s+x\s+/i.test(q) ||
        /\b(?:mashup|crossover|remix|slowed|reverb|8d|sped\s+up|nightcore|lofi|lo-fi|edit)\b/i.test(q);
      const isExplicitLyricOrPromptSyntax =
        /^https?:\/\//i.test(q) ||
        /^(?:lyrics?:|what song|who sings|find song|song where|song that)/i.test(q) ||
        /\b(?:season|movie|film|series|show|theme|soundtrack|lyrics?|goes\s+like|whistling|humming)\b/i.test(q);
      const titleAlreadyInQuery = Boolean(
        detectedTitle && MatchingEngine.phraseTokenCoverage(q, detectedTitle) >= 0.72
      );
      const catalogAlreadyHasDetectedTitle = Boolean(
        detectedTitle &&
          catalogData?.tracks?.some(
            (t) =>
              MatchingEngine.phraseTokenCoverage(detectedTitle, t.title) >= 0.8 &&
              ((t.playCount || 0) >= 15000 || (t.availableSources?.length || 0) >= 2)
          )
      );
      const shouldRefetchCanonicalCatalog =
        hasDetectedRealSong &&
        !aiFoundMovieSoundtrack &&
        !isExplicitCrossoverOrEdit &&
        Boolean(canonicalKeywords) &&
        canonicalKeywords.toLowerCase() !== q.toLowerCase() &&
        (aiFoundLyricOrClue ||
          isExplicitLyricOrPromptSyntax ||
          (!titleAlreadyInQuery && !catalogAlreadyHasDetectedTitle) ||
          !catalogData ||
          catalogData.tracks.length < 3);

      // When user entered lyrics, a URL, typo, or clue and engine resolved a song, fetch its canonical catalog
      if (shouldRefetchCanonicalCatalog) {
        const canonicalCatalog = await SearchEngine.searchComprehensive(
          canonicalKeywords,
          controller.signal,
          { skipAiDetect: true }
        );
        if (controller.signal.aborted) return;
        if (canonicalCatalog.tracks.length > 0) {
          catalogData = canonicalCatalog;
        }
      }

      const combinedTracks: Track[] = [];
      const preferCatalogFirst = Boolean(
        strongDirectCatalogTrack && !aiFoundLyricOrClue && !aiFoundMovieSoundtrack && !isUrlOrClueOrLyric
      );
      if (preferCatalogFirst && catalogData?.tracks) {
        combinedTracks.push(...catalogData.tracks);
      }
      if (!isCat && !isDirectArtistSearch && aiHasValidMatch && aiRes?.verifiedTrack) combinedTracks.push(aiRes.verifiedTrack);
      if (!isCat && !isDirectArtistSearch && aiHasValidMatch && Array.isArray(aiRes?.relatedTracks)) combinedTracks.push(...aiRes.relatedTracks);
      if (!preferCatalogFirst && catalogData?.tracks) {
        if (hasDetectedRealSong && aiFoundLyricOrClue && (aiDetMode === 'lyrics' || aiDetMode === 'clue' || aiDetMode === 'url')) {
          const coreDetectedTitle = MatchingEngine.extractCoreTitle(detectedTitle);
          combinedTracks.push(
            ...catalogData.tracks.filter((t) => {
              const coreTrackTitle = MatchingEngine.extractCoreTitle(t.title);
              return (
                (coreDetectedTitle &&
                  coreTrackTitle &&
                  (coreTrackTitle === coreDetectedTitle ||
                    MatchingEngine.phraseTokenCoverage(coreDetectedTitle, coreTrackTitle) >= 0.55)) ||
                MatchingEngine.phraseTokenCoverage(detectedTitle, t.title) >= 0.55
              );
            })
          );
        } else {
          combinedTracks.push(...catalogData.tracks);
        }
      }

      const dedupedTracks = MatchingEngine.deduplicateAndMerge(
        combinedTracks,
        canonicalKeywords || q
      );

      // Keep verified primary match first when resolving a song/lyric/clue and demote unrequested obscure/low-play covers
      const isStrongOriginalOrCatalog = (t: Track) =>
        (t.playCount || 0) >= 15000 ||
        (t.rank && t.rank !== 100000 && t.rank >= 120000) ||
        (t.availableSources?.length || 0) >= 2 ||
        (isTrackExactForQuery(t) && !isTributeOrImpostorArtist(t.artist || '', q));
      const cleanedNonSpam = dedupedTracks.filter(
        (t) =>
          (aiHasValidMatch && aiRes?.verifiedTrack && (t.id === aiRes.verifiedTrack.id || MatchingEngine.isSameRecording(t, aiRes.verifiedTrack, canonicalKeywords || q))) ||
          isStrongOriginalOrCatalog(t)
      );
      const orderedPool = cleanedNonSpam.length >= 2 ? cleanedNonSpam : dedupedTracks;

      let finalTracks = orderedPool;
      if (!isCat && !isDirectArtistSearch && aiHasValidMatch && aiRes?.verifiedTrack) {
        const verifiedIndex = orderedPool.findIndex(
          (t) =>
            t.id === aiRes.verifiedTrack!.id ||
            MatchingEngine.isSameRecording(t, aiRes.verifiedTrack!, canonicalKeywords || q)
        );
        const mustPinDetected =
          aiDetMode === 'lyrics' ||
          aiDetMode === 'clue' ||
          aiDetMode === 'url' ||
          aiDetMode === 'typo' ||
          isUrlOrClueOrLyric ||
          /\s+x\s+/i.test(q);
        const aiIsUnrequestedSequel = hasUnrequestedSequelOrPartNumber(aiRes.verifiedTrack.title || '', q);
        const topIsStrongerCatalog =
          !mustPinDetected &&
          orderedPool.length > 0 &&
          verifiedIndex !== 0 &&
          ((isTrackExactForQuery(orderedPool[0]) && aiIsUnrequestedSequel) ||
            (isTrackExactForQuery(orderedPool[0]) && isTrackAuthoritative(orderedPool[0]) && !isTrackExactForQuery(aiRes.verifiedTrack)) ||
            (MatchingEngine.phraseTokenCoverage(q, `${orderedPool[0].title} ${orderedPool[0].artist}`) >= 0.72 &&
              ((orderedPool[0].playCount || 0) >= 50_000 || (orderedPool[0].rank || 0) >= 150_000) &&
              (orderedPool[0].playCount || 0) >= (aiRes.verifiedTrack.playCount || 0)));
        if (!topIsStrongerCatalog) {
          if (verifiedIndex > 0) {
            const [pinned] = orderedPool.splice(verifiedIndex, 1);
            finalTracks = [pinned, ...orderedPool];
          } else if (verifiedIndex === -1) {
            finalTracks = [aiRes.verifiedTrack, ...orderedPool];
          }
        }
      }

      const nextIntent: SearchIntent = catalogData?.intent
        ? { ...catalogData.intent }
        : SearchEngine.parseIntent(q);

      if (aiFoundMovieSoundtrack && aiRes?.aiDetection?.albumOrMovie) {
        const movieLabel = `${aiRes.aiDetection.albumOrMovie} Soundtrack`;
        if (movieLabel.toLowerCase() !== q.toLowerCase()) {
          nextIntent.correctedQuery = movieLabel;
        }
      } else if (hasDetectedRealSong && detectedTitle) {
        const detCore = MatchingEngine.extractCoreTitle(detectedTitle);
        const titleAlreadyInQuery = Boolean(
          MatchingEngine.phraseTokenCoverage(q, detectedTitle) >= 0.72 ||
            (qCoreNorm &&
              detCore &&
              (qCoreNorm === detCore ||
                (MatchingEngine.phraseTokenCoverage(qCoreNorm, detCore) >= 0.75 &&
                  MatchingEngine.phraseTokenCoverage(detCore, qCoreNorm) >= 0.75)))
        );
        if (!titleAlreadyInQuery || aiDetMode === 'typo') {
          const displayLabel =
            detectedArtist && detectedArtist.toLowerCase() !== 'popular artist'
              ? `${detectedTitle} — ${detectedArtist}`
              : detectedTitle;
          if (displayLabel.toLowerCase() !== q.toLowerCase()) {
            nextIntent.correctedQuery = displayLabel;
          }
        }
      }

      const aiArtistCredits = aiHasValidMatch
        ? [
            detectedArtist,
            ...(Array.isArray(aiRes?.aiDetection?.featuredArtists) ? aiRes.aiDetection.featuredArtists : []),
          ].filter(Boolean)
        : [];

      const artistDetection = SearchEngine.detectAndMergeArtists(
        catalogData?.artists || [],
        finalTracks,
        q,
        aiArtistCredits
      );

      nextIntent.isArtistQuery = nextIntent.isCategorySearch
        ? false
        : Boolean(
            !aiFoundLyricOrClue &&
              (nextIntent.isArtistQuery || artistDetection.isArtistQuery) &&
              (queryMatchesPrimaryArtist || MatchingEngine.phraseTokenCoverage(q, artistDetection.primaryArtist?.name || '') >= 0.78)
          );
      if (artistDetection.primaryArtist && !nextIntent.isCategorySearch) {
        nextIntent.detectedPrimaryArtist = artistDetection.primaryArtist;
      }

      setDetectedIntent(nextIntent);
      setArtists(artistDetection.artists);
      const primaryArtName = (
        artistDetection.primaryArtist?.name ||
        artistDetection.artists?.[0]?.name ||
        ''
      ).trim();
      const primaryArtLow = primaryArtName.toLowerCase();
      const topTrackRefs = finalTracks.slice(0, 4).map((t) => ({
        coreTitle: MatchingEngine.extractCoreTitle(t.title),
        artist: t.artist || '',
        album: t.album,
      }));
      setAlbums(
        (catalogData?.albums || [])
          .filter((alb) => {
            if (
              !alb?.title ||
              isPlaylistOrCompilationAlbum(alb.title, alb.artist, undefined, q) ||
              isCompilationArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl) ||
              MatchingEngine.isJunkTrack(alb.title, alb.artist || '', q, alb.title)
            ) {
              return false;
            }
            const albTitleLow = alb.title.toLowerCase();
            const albArtLow = (alb.artist || '').toLowerCase();
            if (
              primaryArtLow.length >= 4 &&
              Number(alb.totalTracks || 1) <= 2 &&
              albTitleLow.includes(primaryArtLow) &&
              !albArtLow.includes(primaryArtLow)
            ) {
              return false;
            }
            return !shouldSuppressCoverAlbum({
              album: { title: alb.title, artist: alb.artist, totalTracks: alb.totalTracks, releaseDate: alb.releaseDate },
              query: q,
              topTracks: topTrackRefs,
              topArtistName: primaryArtName,
              isArtistQuery: Boolean(nextIntent.isArtistQuery),
            });
          })
          .sort(
            (a, b) =>
              scoreSearchAlbum({
                album: { title: b.title, artist: b.artist, totalTracks: b.totalTracks, releaseDate: b.releaseDate },
                query: q,
                topTrack: topTrackRefs[0],
                topArtistName: primaryArtName,
              }) -
              scoreSearchAlbum({
                album: { title: a.title, artist: a.artist, totalTracks: a.totalTracks, releaseDate: a.releaseDate },
                query: q,
                topTrack: topTrackRefs[0],
                topArtistName: primaryArtName,
              })
          )
      );
      setResults(applyBannerContinuityAndGuard(finalTracks, canonicalKeywords || q, preferredBanner));

      const missingPortraits = artistDetection.artists
        .filter((a) => !normalizeArtworkUrl(a.imageUrl))
        .map((a) => a.name);
      if (missingPortraits.length > 0 && !controller.signal.aborted) {
        fetch('/api/artist/portraits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ names: missingPortraits }),
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((pData) => {
            if (!pData?.portraits || controller.signal.aborted) return;
            const byKey = new Map<string, { imageUrl?: string; fanCount?: number; totalAlbums?: number }>(
              Object.entries(pData.portraits).map(([k, v]: [string, any]) => [k.toLowerCase(), v])
            );
            setArtists((prev) =>
              prev.map((art) => {
                const hit = byKey.get(art.name.toLowerCase());
                return hit?.imageUrl ? { ...art, imageUrl: hit.imageUrl, fanCount: art.fanCount || hit.fanCount, totalAlbums: art.totalAlbums || hit.totalAlbums } : art;
              })
            );
            setDetectedIntent((prev) => {
              if (!prev?.detectedPrimaryArtist) return prev;
              const hit = byKey.get(prev.detectedPrimaryArtist.name.toLowerCase());
              if (!hit?.imageUrl) return prev;
              return {
                ...prev,
                detectedPrimaryArtist: {
                  ...prev.detectedPrimaryArtist,
                  imageUrl: hit.imageUrl,
                },
              };
            });
          })
          .catch(() => {});
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('Search failed:', err);
      }
    } finally {
      if (searchAbortRef.current === controller) {
        setLoading(false);
        if (onAiSearchingChange) onAiSearchingChange(false);
      }
    }
  };

  // Handle explicit button clicks (Search / AI Search) immediately without debounce
  useEffect(() => {
    if (!searchTrigger || searchTrigger.nonce === lastHandledNonceRef.current) return;
    lastHandledNonceRef.current = searchTrigger.nonce;
    const trimmed = searchTrigger.query.trim();
    if (!trimmed) return;

    setQuery(trimmed);
    lastImmediateSearchRef.current = { query: trimmed, timestamp: Date.now() };

    if (searchTrigger.mode === 'ai') {
      handleAiSearch(trimmed, searchTrigger.preferredBanner);
    } else {
      handleSearch(trimmed, searchTrigger.preferredBanner);
    }
  }, [searchTrigger]);

  useEffect(() => {
    setQuery(initialQuery);
    const trimmed = initialQuery ? initialQuery.trim() : '';
    if (!trimmed) {
      setSearched(false);
      setResults([]);
      setArtists([]);
      setAlbums([]);
      setDetectedIntent(null);
      setRecentSearches(loadRecentSearches());
      return;
    }
  }, [initialQuery]);

  const selectQuery = (q: string) => {
    setQuery(q);
    lastImmediateSearchRef.current = { query: q.trim(), timestamp: Date.now() };
    if (onQueryChange) onQueryChange(q);
    handleAiSearch(q);
  };

  const playTopTrack = (track: Track) =>
    playTrack(
      track,
      detectedIntent?.isCategorySearch ? results : [track],
      detectedIntent?.isCategorySearch ? 'default' : 'search'
    );

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Idle Discovery State: Recent, Trending & Browse All */}
      {!searched && (
        <div className="space-y-8 pt-1">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Search</h1>
            <p className="text-sm text-neutral-400">
              Find songs, artists, albums, or jump straight into a mood.
            </p>
          </div>

          {recentSearches.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-neutral-400" />
                  <span>Recent searches</span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearches();
                    setRecentSearches([]);
                  }}
                  className="text-xs font-medium text-neutral-400 hover:text-white transition cursor-pointer"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.slice(0, 8).map((term) => (
                  <div
                    key={term}
                    className="inline-flex items-center rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => selectQuery(term)}
                      className="flex items-center gap-2 pl-3.5 pr-2 py-2 text-xs font-medium text-neutral-200 hover:text-white transition cursor-pointer"
                    >
                      <span className="max-w-[220px] truncate">{term}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        removeRecentSearch(term);
                        setRecentSearches(loadRecentSearches());
                      }}
                      aria-label={`Remove ${term} from recent searches`}
                      className="pr-2.5 pl-1 py-2 text-neutral-500 hover:text-white transition cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--nm-accent-primary)]" />
              <span>Trending now</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {suggestedQueries.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => selectQuery(item.label)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-neutral-200 hover:text-white transition whitespace-nowrap cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-neutral-400" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-3.5">
            <h2 className="text-base font-bold text-white tracking-tight">Browse all</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {categoryFilters.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => selectQuery(cat.query)}
                    className="nm-keep-dark group relative isolate overflow-hidden h-28 sm:h-32 rounded-2xl bg-[#0d0e1a] border border-white/10 hover:border-white/25 p-4 sm:p-5 text-left flex flex-col justify-between transition-[transform,border-color,filter] duration-200 hover:brightness-110 active:scale-[0.985] cursor-pointer"
                  >
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${cat.gradient}`}
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-white/[0.06]"
                    />
                    <Icon
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-3 -bottom-3 w-20 h-20 text-white/[0.15] -rotate-12 group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-300"
                    />
                    <div className="relative z-10 pr-8">
                      <div className="text-[15px] sm:text-base font-extrabold text-white leading-snug tracking-tight">
                        {cat.label}
                      </div>
                      <p className="text-xs text-white/75 mt-1 line-clamp-1">{cat.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Clean Underline Result Tabs */}
      {searched && (
        <div
          role="tablist"
          aria-label="Search result filters"
          className="flex items-center gap-1 border-b border-[var(--nm-border)] overflow-x-auto scrollbar-none"
        >
          {(
            [
              { id: 'all' as const, label: 'All', count: null },
              { id: 'songs' as const, label: 'Songs', count: results.length },
              ...(albums.length > 0 ? [{ id: 'albums' as const, label: 'Albums', count: albums.length }] : []),
              ...(artists.length > 0 ? [{ id: 'artists' as const, label: 'Artists', count: artists.length }] : []),
            ] as Array<{ id: 'all' | 'songs' | 'albums' | 'artists'; label: string; count: number | null }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className={`text-xs tabular-nums ${active ? 'text-neutral-300' : 'text-neutral-500'}`}>
                    {tab.count}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-[var(--nm-accent-primary)]"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Fetching Animation */}
      {loading && (
        <SonicFetchingAnimation
          mode="search"
          label={`Searching for "${query.trim()}"...`}
          sublabel="Finding songs, artists & albums"
          rowCount={6}
        />
      )}

      {/* Query Resolution Caption */}
      {!loading &&
        searched &&
        detectedIntent?.correctedQuery &&
        detectedIntent.correctedQuery.toLowerCase() !== query.toLowerCase() && (
          <div className="flex items-center gap-2 text-xs sm:text-sm text-neutral-400">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>
              Showing results for{' '}
              <button
                type="button"
                onClick={() => selectQuery(detectedIntent.correctedQuery!.replace(/\s+—\s+/g, ' '))}
                className="font-semibold text-white hover:underline cursor-pointer"
              >
                {detectedIntent.correctedQuery}
              </button>
            </span>
          </div>
        )}

      {/* Results Content */}
      {!loading && searched && (
        <div className="space-y-9 sonic-enter">
          {/* Detected Artist Spotlight ON TOP when user searches for a specific artist */}
          {(activeTab === 'all' || activeTab === 'artists') &&
            detectedIntent?.isArtistQuery &&
            (detectedIntent.detectedPrimaryArtist || artists[0]) && (() => {
              const primaryArt = detectedIntent.detectedPrimaryArtist || artists[0];
              const artImg = getArtistAvatarUrl(primaryArt.name, primaryArt.imageUrl);
              const artistTracks = results.filter((t) =>
                t.artist.toLowerCase().includes(primaryArt.name.toLowerCase())
              );
              const queueForArtist = artistTracks.length > 0 ? artistTracks : results;

              const showArtImg = Boolean(artImg) && !failedArtistImgs.has(artImg);

              return (
                <section className="nm-keep-dark relative isolate overflow-hidden rounded-2xl bg-[#10111b] border border-white/10 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
                  {showArtImg && (
                    <img
                      key={`sv-art-bg-${primaryArt.name}-${artImg}`}
                      src={artImg}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      onError={() => setFailedArtistImgs((prev) => new Set(prev).add(artImg))}
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 opacity-16 [transform:translateZ(0)]"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#09090f]/92 via-[#09090f]/75 to-[#09090f]/60"
                  />

                  <button
                    type="button"
                    onClick={() => onOpenArtist && onOpenArtist(primaryArt.name)}
                    className="relative z-10 flex items-center gap-4 sm:gap-5 min-w-0 flex-1 w-full text-left cursor-pointer group"
                  >
                    <div className="w-20 h-20 rounded-full overflow-hidden bg-neutral-900 border border-white/20 shrink-0 shadow-xl">
                      {showArtImg ? (
                        <img
                          key={`sv-art-av-${primaryArt.name}-${artImg}`}
                          src={artImg}
                          alt={primaryArt.name}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedArtistImgs((prev) => new Set(prev).add(artImg))}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
                          <User className="w-8 h-8 text-white/40" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-white/75">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>Artist</span>
                      </div>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-white truncate group-hover:underline">
                        {primaryArt.name}
                      </h2>
                      <p className="text-xs text-white/70 truncate tabular-nums">
                        {[
                          primaryArt.genre && primaryArt.genre !== 'Music' ? primaryArt.genre : null,
                          primaryArt.totalAlbums ? `${primaryArt.totalAlbums} albums` : null,
                          primaryArt.fanCount ? `${primaryArt.fanCount.toLocaleString()} listeners` : null,
                          artistTracks.length > 0 ? `${artistTracks.length} songs` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </button>

                  <div className="relative z-10 flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end">
                    {queueForArtist.length > 0 && (
                      <button
                        type="button"
                        onClick={() => playTrack(queueForArtist[0], queueForArtist, 'search')}
                        className="nm-keep-white inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 font-bold text-xs shadow-lg transition whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Top Songs</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenArtist && onOpenArtist(primaryArt.name)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white font-semibold text-xs transition whitespace-nowrap cursor-pointer"
                    >
                      <span>View Artist</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </section>
              );
            })()}

          {activeTab === 'all' && detectedIntent?.isArtistQuery && artists.length > 1 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">Artists</h2>
                {artists.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('artists')}
                    className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer tabular-nums"
                  >
                    See all {artists.length}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {artists.slice(0, 6).map((art, idx) => {
                  const artCardImg = getArtistAvatarUrl(art.name, art.imageUrl);
                  const showArtCardImg = Boolean(artCardImg) && !failedArtistImgs.has(artCardImg);
                  return (
                  <button
                    key={`top-art-${art.id}-${idx}`}
                    type="button"
                    onClick={() => onOpenArtist && onOpenArtist(art.name)}
                    className="group w-full p-3 rounded-2xl bg-white/[0.025] hover:bg-white/[0.07] border border-transparent hover:border-white/10 transition cursor-pointer text-center flex flex-col items-center"
                  >
                    <div className="w-24 h-24 rounded-full overflow-hidden bg-neutral-900 mb-3 border border-white/10 shadow-md">
                      {showArtCardImg ? (
                        <img
                          key={`sv-top-art-card-${art.id}-${artCardImg}`}
                          src={artCardImg}
                          alt={art.name}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedArtistImgs((prev) => new Set(prev).add(artCardImg))}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
                          <User className="w-8 h-8 text-white/40" />
                        </div>
                      )}
                    </div>
                    <h3 className="font-semibold text-xs text-white truncate max-w-full">{art.name}</h3>
                    <p className="text-[11px] text-neutral-400 truncate max-w-full mt-0.5">{art.genre || 'Artist'}</p>
                  </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Songs Section — Spotlight Split on All tab, Full List on Songs tab */}
          {(activeTab === 'songs' || activeTab === 'all') && (
            <section className="space-y-4">
              {results.length === 0 ? (
                <div className="text-center py-16 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-6 max-w-md mx-auto space-y-3">
                  <AlertCircle className="w-7 h-7 text-neutral-500 mx-auto" />
                  <h2 className="font-bold text-white text-base">No songs found</h2>
                  <p className="text-xs text-neutral-400">
                    Try a different title, artist name, or lyric line.
                  </p>
                  {detectedIntent?.suggestions && detectedIntent.suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      {detectedIntent.suggestions.slice(0, 4).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => selectQuery(sug)}
                          className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-neutral-200 hover:text-white transition cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : activeTab === 'all' ? (
                <div
                  className={
                    results.length > 1
                      ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-6 items-start'
                      : 'max-w-xl'
                  }
                >
                  {/* Top Result Spotlight */}
                  <div className="space-y-3 min-w-0">
                    <h2 className="text-base font-bold text-white tracking-tight">Top result</h2>
                    <div className="nm-keep-dark group relative isolate overflow-hidden rounded-2xl bg-[#10111b] border border-white/10 hover:border-white/20 p-5 sm:p-6 min-h-[224px] flex flex-col justify-between gap-5 transition">
                      <TrackArtworkImage
                        track={results[0]}
                        ariaHidden
                        hidePlaceholder
                        className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 opacity-16 [transform:translateZ(0)]"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090f]/95 via-[#09090f]/75 to-[#09090f]/50"
                      />

                      <div className="relative z-10 flex items-start gap-4 min-w-0">
                        <button
                          type="button"
                          onClick={() => playTopTrack(results[0])}
                          aria-label={`Play ${results[0].title}`}
                          className="relative w-24 h-24 rounded-xl overflow-hidden bg-neutral-900 shrink-0 shadow-2xl border border-white/10 cursor-pointer"
                        >
                          <TrackArtworkImage
                            track={results[0]}
                            alt={results[0].title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            iconClassName="w-8 h-8 text-white/35"
                          />
                        </button>

                        <div className="min-w-0 flex-1 space-y-1.5 pt-1">
                          <span className="text-xs font-medium text-white/65 block">Song</span>
                          <button
                            type="button"
                            onClick={() => playTopTrack(results[0])}
                            className="block max-w-full text-left text-xl sm:text-2xl font-extrabold text-white leading-tight tracking-tight line-clamp-2 hover:underline cursor-pointer"
                          >
                            {results[0].title}
                          </button>
                          <p className="text-xs sm:text-sm text-white/75 truncate">
                            <button
                              type="button"
                              onClick={() => {
                                if (onOpenArtist) {
                                  onOpenArtist(results[0].artist.split(',')[0].trim());
                                }
                              }}
                              className="hover:text-white hover:underline transition text-left cursor-pointer"
                            >
                              {results[0].artist}
                            </button>
                            {results[0].album ? ` · ${results[0].album}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="relative z-10 flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => playTopTrack(results[0])}
                          className="nm-keep-white inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 font-bold text-xs shadow-lg transition cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTrackForPlaylist(results[0])}
                          aria-label={`Add ${results[0].title} to playlist`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition cursor-pointer"
                        >
                          <ListPlus className="w-4 h-4" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Top Matching Songs beside Spotlight */}
                  {results.length > 1 && (
                    <div className="space-y-3 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-white tracking-tight">
                          {detectedIntent?.isCategorySearch ? 'Top matching hits' : 'Songs'}
                        </h2>
                        {results.length > (detectedIntent?.isCategorySearch ? 12 : 5) && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('songs')}
                            className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer tabular-nums"
                          >
                            See all {results.length}
                          </button>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        {results.slice(1, detectedIntent?.isCategorySearch ? 12 : 5).map((track, idx) => (
                          <TrackRow
                            key={`${track.id}-${idx}`}
                            track={track}
                            index={idx + 1}
                            onPlayQueue={detectedIntent?.isCategorySearch ? results : [track]}
                            onOpenAddToPlaylist={(t) => setSelectedTrackForPlaylist(t)}
                            onOpenArtist={onOpenArtist}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-white tracking-tight">
                    Songs <span className="text-xs font-medium text-neutral-400 tabular-nums ml-1">{results.length}</span>
                  </h2>
                  <div className="space-y-0.5">
                    {results.map((track, idx) => (
                      <TrackRow
                        key={`${track.id}-${idx}`}
                        track={track}
                        index={idx}
                        onPlayQueue={detectedIntent?.isCategorySearch ? results : [track]}
                        onOpenAddToPlaylist={(t) => setSelectedTrackForPlaylist(t)}
                        onOpenArtist={onOpenArtist}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Top Matching Albums Section */}
          {(activeTab === 'all' || activeTab === 'albums') && albums.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">Albums</h2>
                {activeTab === 'all' && albums.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('albums')}
                    className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer tabular-nums"
                  >
                    See all {albums.length}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {(activeTab === 'albums' ? albums : albums.slice(0, 6)).map((alb, idx) => (
                  <button
                    key={`${alb.id}-${idx}`}
                    type="button"
                    onClick={() => onOpenAlbum && onOpenAlbum(alb)}
                    className="group w-full text-left p-2.5 rounded-2xl bg-white/[0.025] hover:bg-white/[0.07] border border-transparent hover:border-white/10 transition cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-900 mb-2.5 shadow-md">
                      <TrackArtworkImage
                        track={{
                          id: alb.id,
                          title: alb.title,
                          artist: alb.artist,
                          artworkUrl: alb.artworkUrl,
                          highResArtworkUrl: alb.highResArtworkUrl,
                        }}
                        alt={alb.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        iconClassName="w-8 h-8 text-white/30"
                      />
                    </div>
                    <h3 className="font-semibold text-xs text-white truncate">{alb.title}</h3>
                    <p className="text-[11px] text-neutral-400 truncate mt-0.5">{alb.artist}</p>
                    <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                      {[
                        alb.releaseDate ? alb.releaseDate.slice(0, 4) : null,
                        alb.totalTracks ? `${alb.totalTracks} ${Number(alb.totalTracks) === 1 ? 'track' : 'tracks'}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(activeTab === 'artists' || (activeTab === 'all' && !detectedIntent?.isArtistQuery)) && artists.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">Artists</h2>
                {activeTab === 'all' && artists.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('artists')}
                    className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer tabular-nums"
                  >
                    See all {artists.length}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                {(activeTab === 'artists' ? artists : artists.slice(0, 6)).map((art, idx) => {
                  const artCardImg = getArtistAvatarUrl(art.name, art.imageUrl);
                  const showArtCardImg = Boolean(artCardImg) && !failedArtistImgs.has(artCardImg);
                  return (
                  <button
                    key={`${art.id}-${idx}`}
                    type="button"
                    onClick={() => onOpenArtist && onOpenArtist(art.name)}
                    className="group w-full p-3 rounded-2xl bg-white/[0.025] hover:bg-white/[0.07] border border-transparent hover:border-white/10 transition cursor-pointer text-center flex flex-col items-center"
                  >
                    <div className="w-24 h-24 rounded-full overflow-hidden bg-neutral-900 mb-3 border border-white/10 shadow-md">
                      {showArtCardImg ? (
                        <img
                          key={`sv-art-card-${art.id}-${artCardImg}`}
                          src={artCardImg}
                          alt={art.name}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedArtistImgs((prev) => new Set(prev).add(artCardImg))}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
                          <User className="w-8 h-8 text-white/40" />
                        </div>
                      )}
                    </div>
                    <h3 className="font-semibold text-xs text-white truncate w-full">{art.name}</h3>
                    <p className="text-[11px] text-neutral-400 truncate mt-0.5 tabular-nums w-full">
                      {art.totalAlbums
                        ? `${art.totalAlbums} albums`
                        : art.matchedTrackCount
                        ? `${art.matchedTrackCount} ${art.matchedTrackCount === 1 ? 'song' : 'songs'}`
                        : art.genre || 'Artist'}
                    </p>
                  </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {selectedTrackForPlaylist && (
        <AddToPlaylistModal
          track={selectedTrackForPlaylist}
          onClose={() => setSelectedTrackForPlaylist(null)}
        />
      )}
    </div>
  );
};
