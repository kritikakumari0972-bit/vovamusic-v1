import React, { useState, useEffect, useRef } from 'react';
import { 
  Search,
  Sparkles, 
  Music, 
  Disc, 
  Users, 
  AlertCircle,
  Flame,
  PartyPopper,
  Heart,
  Moon,
  Play,
  CheckCircle2,
  ArrowRight,
  Radio,
  Plus,
  Clock,
  X
} from 'lucide-react';
import { Track, Artist, Album, SearchIntent } from '../../types/music';
import { SearchEngine, type AiDetectionResult } from '../../services/api/searchEngine';
import { MatchingEngine } from '../../services/api/matchingEngine';
import { buildMatchReasonLabel } from '../../services/ai/searchIntelligence';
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
  getTrackArtwork,
  generateDistinctiveArtworkUrl,
  getArtistAvatarUrl,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import { SonicFetchingAnimation } from '../common/SonicFetchingAnimation';

interface SearchTrigger {
  query: string;
  mode: 'standard' | 'ai';
  nonce: number;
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
  const { playTrack, addToQueue, startInterestRadio } = usePlayer();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Track[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [detectedIntent, setDetectedIntent] = useState<SearchIntent | null>(null);
  const [aiMatch, setAiMatch] = useState<AiDetectionResult | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [loading, setLoading] = useState(false);
  const [, setLoadingMode] = useState<'standard' | 'ai'>('standard');
  const [activeTab, setActiveTab] = useState<'all' | 'songs' | 'artists' | 'albums'>('all');
  const [selectedTrackForPlaylist, setSelectedTrackForPlaylist] = useState<Track | null>(null);
  const [searched, setSearched] = useState(false);
  const [matchedLyricSnippet, setMatchedLyricSnippet] = useState<string | null>(null);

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
    { label: 'Bollywood Hits', query: 'latest popular Bollywood songs' },
    { label: 'Devotional & Bhajans', query: 'Hanuman Chalisa peaceful morning bhajans' },
    { label: 'Romantic Hindi', query: 'romantic Hindi love songs' },
    { label: 'Punjabi Hits', query: 'Punjabi dance hits' },
    { label: 'Superhit Party', query: 'superhit party dance songs' },
    { label: 'English Pop', query: 'top hits pop' },
    { label: 'Sad & Lofi', query: 'sad emotional heartbreak songs' },
  ];

  const searchAbortRef = useRef<AbortController | null>(null);
  const lastHandledNonceRef = useRef<number>(0);
  const lastImmediateSearchRef = useRef<{ query: string; timestamp: number } | null>(null);

  const handleSearch = async (textToSearch: string) => {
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
    setAiMatch(null);
    setMatchedLyricSnippet(null);
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(false);

    try {
      const data = await SearchEngine.searchComprehensive(q, controller.signal);
      setDetectedIntent(data.intent);
      const validAi = data.aiResult?.success && data.aiResult?.verifiedTrack ? data.aiResult : null;
      setAiMatch(validAi);
      setMatchedLyricSnippet(validAi?.aiDetection?.matchedLyricSnippet || null);
      setArtists(data.artists);
      const primaryArtLow = (data.intent?.detectedPrimaryArtist?.name || data.artists?.[0]?.name || '').trim().toLowerCase();
      setAlbums(
        (data.albums || []).filter((alb) => {
          if (
            !alb?.title ||
            isPlaylistOrCompilationAlbum(alb.title, alb.artist, undefined, q) ||
            isCompilationArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl)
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
          return true;
        })
      );
      setResults(data.tracks);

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

  const handleAiSearch = async (textToSearch: string) => {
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
    setAiMatch(null);
    setMatchedLyricSnippet(null);
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(true);

    const preIntent = SearchEngine.parseIntent(q);
    const wordCount = q.split(/\s+/).filter(Boolean).length;
    const isUrlOrClueOrLyric =
      !preIntent.isCategorySearch &&
      (/https?:\/\//i.test(q) ||
        /[\u0900-\u097F]/.test(q) ||
        wordCount >= 3 ||
        /^(?:lyrics?:|what song|who sings|find song|song where|song that)/i.test(q) ||
        /\b(?:season|movie|film|series|show|theme|soundtrack|lyrics?|goes\s+like|whistling|humming|saree|rain|scene|entry)\b/i.test(q));

    try {
      const [aiSettled, catalogSettled] = await Promise.allSettled([
        preIntent.isCategorySearch
          ? Promise.resolve(null)
          : SearchEngine.detectWithAi(q, controller.signal),
        SearchEngine.searchComprehensive(q, controller.signal, { skipAiDetect: true }),
      ]);

      if (controller.signal.aborted) return;

      const aiRes = aiSettled.status === 'fulfilled' ? aiSettled.value : null;
      let catalogData = catalogSettled.status === 'fulfilled' ? catalogSettled.value : null;

      const isCat = Boolean(preIntent.isCategorySearch || catalogData?.intent?.isCategorySearch);
      const aiHasValidMatch = Boolean(
        aiRes?.success &&
          aiRes?.verifiedTrack &&
          (aiRes?.aiDetection?.confidencePercent || 0) >= 75
      );
      setMatchedLyricSnippet(
        aiHasValidMatch && aiRes?.aiDetection?.matchedLyricSnippet
          ? String(aiRes.aiDetection.matchedLyricSnippet)
          : null
      );
      const aiDetMode = aiHasValidMatch ? aiRes?.aiDetection?.detectedFromMode : undefined;
      const primaryCatArtist = catalogData?.intent?.detectedPrimaryArtist?.name || '';
      const queryMatchesPrimaryArtist = Boolean(
        primaryCatArtist &&
          (MatchingEngine.phraseTokenCoverage(q, primaryCatArtist) >= 0.78 ||
            MatchingEngine.phraseTokenCoverage(primaryCatArtist, q) >= 0.85)
      );
      const aiFoundMovieSoundtrack = Boolean(!isCat && aiHasValidMatch && aiDetMode === 'movie');
      const aiFoundLyricOrClue = Boolean(
        !isCat &&
          !aiFoundMovieSoundtrack &&
          aiHasValidMatch &&
          aiRes?.aiDetection?.canonicalTitle &&
          (aiDetMode === 'lyrics' || aiDetMode === 'clue' || aiDetMode === 'url' || aiDetMode === 'typo')
      );
      const isDirectArtistSearch = Boolean(
        !isCat &&
          !isUrlOrClueOrLyric &&
          !aiFoundLyricOrClue &&
          !aiFoundMovieSoundtrack &&
          catalogData?.intent?.isArtistQuery &&
          queryMatchesPrimaryArtist
      );
      setAiMatch(aiHasValidMatch && !isCat && !isDirectArtistSearch ? aiRes : null);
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
      const shouldRefetchCanonicalCatalog =
        hasDetectedRealSong &&
        !aiFoundMovieSoundtrack &&
        !isExplicitCrossoverOrEdit &&
        Boolean(canonicalKeywords) &&
        canonicalKeywords.toLowerCase() !== q.toLowerCase() &&
        (aiFoundLyricOrClue ||
          isExplicitLyricOrPromptSyntax ||
          !titleAlreadyInQuery ||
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
      if (!isCat && !isDirectArtistSearch && aiHasValidMatch && aiRes?.verifiedTrack) combinedTracks.push(aiRes.verifiedTrack);
      if (!isCat && !isDirectArtistSearch && aiHasValidMatch && Array.isArray(aiRes?.relatedTracks)) combinedTracks.push(...aiRes.relatedTracks);
      if (catalogData?.tracks) {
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
        (t.availableSources?.length || 0) >= 2;
      const cleanedNonSpam = dedupedTracks.filter(
        (t) =>
          (aiRes?.verifiedTrack && (t.id === aiRes.verifiedTrack.id || MatchingEngine.isSameRecording(t, aiRes.verifiedTrack, canonicalKeywords || q))) ||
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
        const topIsStrongerCatalog =
          !mustPinDetected &&
          orderedPool.length > 0 &&
          verifiedIndex !== 0 &&
          MatchingEngine.phraseTokenCoverage(q, `${orderedPool[0].title} ${orderedPool[0].artist}`) >= 0.72 &&
          ((orderedPool[0].playCount || 0) >= 50_000 || (orderedPool[0].rank || 0) >= 150_000) &&
          (orderedPool[0].playCount || 0) >= (aiRes.verifiedTrack.playCount || 0);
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
        const titleAlreadyInQuery = MatchingEngine.phraseTokenCoverage(q, detectedTitle) >= 0.72;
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
      const primaryArtLow = (
        artistDetection.primaryArtist?.name ||
        artistDetection.artists?.[0]?.name ||
        ''
      )
        .trim()
        .toLowerCase();
      setAlbums(
        (catalogData?.albums || []).filter((alb) => {
          if (
            !alb?.title ||
            isPlaylistOrCompilationAlbum(alb.title, alb.artist, undefined, q) ||
            isCompilationArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl)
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
          return true;
        })
      );
      setResults(finalTracks);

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
      handleAiSearch(trimmed);
    } else {
      handleSearch(trimmed);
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
      setAiMatch(null);
      setMatchedLyricSnippet(null);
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

  const cluePrompts = [
    'tu safar mera hai tu hi meri manzil',
    'yellow saree rain song',
    'could you find a way to let me down slowly',
  ];

  const matchLabel = aiMatch?.aiDetection
    ? aiMatch.aiDetection.matchReason ||
      buildMatchReasonLabel(aiMatch.aiDetection.detectedFromMode, aiMatch.aiDetection.sourceName)
    : 'Top Result';
  const matchConfidence =
    aiMatch?.aiDetection && typeof aiMatch.aiDetection.confidencePercent === 'number'
      ? Math.round(aiMatch.aiDetection.confidencePercent)
      : null;

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Quick Category, Recent & Trending Chips when no active search */}
      {!searched && (
        <div className="space-y-5 pt-2">
          {recentSearches.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">
                  <Clock className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Recent Searches</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearches();
                    setRecentSearches([]);
                  }}
                  className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.slice(0, 6).map((term) => (
                  <div
                    key={term}
                    className="nm-btn-glass flex items-center rounded-xl bg-white/[0.04] border border-white/10 hover:border-violet-500/35 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => selectQuery(term)}
                      className="flex items-center gap-2 pl-3.5 pr-2 py-2 text-xs font-medium text-neutral-300 hover:text-white transition cursor-pointer"
                    >
                      <Clock className="w-3 h-3 text-neutral-400 shrink-0" />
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
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              <span>Trending Searches</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {suggestedQueries.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => selectQuery(item.label)}
                    className="nm-btn-glass flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-violet-500/35 text-xs font-medium text-neutral-300 hover:text-white transition cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-violet-400" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <Search className="w-3.5 h-3.5 text-emerald-400" />
              <span>Try a Lyric or Clue</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {cluePrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => selectQuery(prompt)}
                  className="nm-btn-glass px-3.5 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 hover:border-emerald-500/35 text-xs text-neutral-300 hover:text-white transition cursor-pointer text-left"
                >
                  &ldquo;{prompt}&rdquo;
                </button>
              ))}
            </div>
          </div>

          <div className="pt-1 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <Flame className="w-3.5 h-3.5 text-cyan-400" />
              <span>Explore Categories & Moods</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {categoryFilters.map((cat) => (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => selectQuery(cat.query)}
                  className="nm-btn-glass px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-violet-600/20 hover:border-violet-500/40 border border-white/10 text-xs text-neutral-300 hover:text-white transition cursor-pointer"
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Filter Tabs when search results exist */}
      {searched && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-3 rounded-2xl bg-white/[0.02] border border-white/5">
          <div className="flex items-center gap-2 text-xs overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 cursor-pointer ${
                activeTab === 'all' ? 'nm-keep-white nm-btn-accent bg-violet-600 text-white shadow-md' : 'nm-btn-glass text-neutral-300 hover:text-white bg-white/5 border border-white/10'
              }`}
            >
              All Results
            </button>
            <button
              onClick={() => setActiveTab('songs')}
              className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 cursor-pointer ${
                activeTab === 'songs' ? 'nm-keep-white nm-btn-accent bg-violet-600 text-white shadow-md' : 'nm-btn-glass text-neutral-300 hover:text-white bg-white/5 border border-white/10'
              }`}
            >
              Songs ({results.length})
            </button>
            {albums.length > 0 && (
              <button
                onClick={() => setActiveTab('albums')}
                className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 cursor-pointer ${
                  activeTab === 'albums' ? 'nm-keep-white nm-btn-accent bg-violet-600 text-white shadow-md' : 'nm-btn-glass text-neutral-300 hover:text-white bg-white/5 border border-white/10'
                }`}
              >
                Albums ({albums.length})
              </button>
            )}
            {artists.length > 0 && (
              <button
                onClick={() => setActiveTab('artists')}
                className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 cursor-pointer ${
                  activeTab === 'artists' ? 'nm-keep-white nm-btn-accent bg-violet-600 text-white shadow-md' : 'nm-btn-glass text-neutral-300 hover:text-white bg-white/5 border border-white/10'
                }`}
              >
                Artists ({artists.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unique Sonic Fetching Animation during searches */}
      {loading && (
        <SonicFetchingAnimation
          mode="search"
          label={`Searching for "${query.trim()}"...`}
          sublabel="Finding songs, artists & albums"
          rowCount={6}
        />
      )}

      {/* Query Resolution & Matched Lyric Caption */}
      {!loading &&
        searched &&
        ((detectedIntent?.correctedQuery && detectedIntent.correctedQuery.toLowerCase() !== query.toLowerCase()) ||
          (matchedLyricSnippet && results.length === 0)) && (
          <div className="flex flex-col gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs sm:text-sm text-neutral-300">
            {detectedIntent?.correctedQuery && detectedIntent.correctedQuery.toLowerCase() !== query.toLowerCase() && (
              <div className="flex items-center gap-2.5">
                <Search className="w-4 h-4 text-neutral-400 shrink-0" />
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
            {matchedLyricSnippet && results.length === 0 && (
              <div className="text-[11px] sm:text-xs text-cyan-200 italic pl-6">
                Matched lyric: &ldquo;{matchedLyricSnippet}&rdquo;
              </div>
            )}
          </div>
        )}

      {/* Results Content */}
      {!loading && searched && (
        <div className="space-y-8 sonic-enter">
          {/* Songs Section (Always shown first at top) */}
          {(activeTab === 'songs' || activeTab === 'all') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Music className="w-4 h-4 text-emerald-400" />
                  <span>Songs</span>
                </h3>
              </div>

              {results.length > 0 && (
                <div className="mb-3 space-y-2.5">
                  <div className="p-4 rounded-3xl bg-gradient-to-r from-violet-950/40 via-neutral-900/40 to-black/40 border border-violet-500/20 hover:border-violet-500/40 transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0 flex-1 w-full">
                      <button
                        type="button"
                        onClick={() =>
                          playTrack(
                            results[0],
                            detectedIntent?.isCategorySearch ? results : [results[0]],
                            detectedIntent?.isCategorySearch ? 'default' : 'search'
                          )
                        }
                        aria-label={`Play ${results[0].title}`}
                        className="group relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-neutral-900 shrink-0 shadow-lg cursor-pointer"
                      >
                        <img
                          src={getTrackArtwork(results[0])}
                          alt={results[0].title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const fb = generateDistinctiveArtworkUrl(results[0].title, results[0].artist);
                            if ((e.target as HTMLImageElement).src !== fb) {
                              (e.target as HTMLImageElement).src = fb;
                            }
                          }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Play className="w-8 h-8 fill-white text-white translate-x-0.5" />
                        </div>
                      </button>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                          <span className="font-bold uppercase tracking-wider text-violet-300">
                            {matchLabel}
                          </span>
                          {matchConfidence !== null && (
                            <span className="text-neutral-400 tabular-nums">
                              · {matchConfidence}% match
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            playTrack(
                              results[0],
                              detectedIntent?.isCategorySearch ? results : [results[0]],
                              detectedIntent?.isCategorySearch ? 'default' : 'search'
                            )
                          }
                          className="block max-w-full text-left text-base sm:text-lg font-bold text-white truncate hover:text-violet-300 transition cursor-pointer"
                        >
                          {results[0].title}
                        </button>
                        <p className="text-xs sm:text-sm text-neutral-400 truncate">
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenArtist) {
                                onOpenArtist(results[0].artist.split(',')[0].trim());
                              }
                            }}
                            className="hover:text-cyan-300 hover:underline transition text-left cursor-pointer"
                          >
                            {results[0].artist}
                          </button>
                          {results[0].album ? ` · ${results[0].album}` : ''}
                        </p>
                        {matchedLyricSnippet && (
                          <p className="text-[11px] sm:text-xs text-cyan-200/90 italic line-clamp-2 pt-0.5">
                            &ldquo;{matchedLyricSnippet}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-center justify-end shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          playTrack(
                            results[0],
                            detectedIntent?.isCategorySearch ? results : [results[0]],
                            detectedIntent?.isCategorySearch ? 'default' : 'search'
                          )
                        }
                        className="nm-btn-cta flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] font-bold text-xs shadow-lg transition hover:scale-[1.02] cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void startInterestRadio(results[0])}
                        className="nm-btn-glass flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap"
                      >
                        <Radio className="w-3.5 h-3.5 text-violet-300" />
                        <span>Start Radio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => addToQueue(results[0])}
                        className="nm-btn-glass flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white transition cursor-pointer whitespace-nowrap"
                        aria-label={`Add ${results[0].title} to queue`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">Add to Queue</span>
                      </button>
                    </div>
                  </div>

                  {aiMatch?.alternativeMatches && aiMatch.alternativeMatches.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
                      <span className="text-neutral-400">Or did you mean:</span>
                      {aiMatch.alternativeMatches.slice(0, 3).map((alt, idx) => {
                        const primaryAltArtist = (alt.artist || '').split(',')[0].trim();
                        return (
                          <button
                            key={`${alt.id}-${idx}`}
                            type="button"
                            onClick={() =>
                              selectQuery(primaryAltArtist ? `${alt.title} ${primaryAltArtist}` : alt.title)
                            }
                            className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-neutral-200 hover:text-white transition cursor-pointer truncate max-w-[240px]"
                          >
                            {alt.title}
                            {primaryAltArtist ? ` — ${primaryAltArtist}` : ''}
                          </button>
                        );
                      })}
                    </div>
                  ) : aiMatch?.aiDetection?.alternativeQueries && aiMatch.aiDetection.alternativeQueries.length > 0 ? (() => {
                    const cleanAlts = aiMatch.aiDetection.alternativeQueries
                      .filter(
                        (altQ) =>
                          !/\b(?:superhit\s+music|t-?series|sony\s+music|zee\s+music|yrf\s+music|tips\s+official|saregama|jukebox|full\s+song|whatsapp\s+status|karaoke|ringtone|mp3|vevo|official\s+channel)\b/i.test(
                            altQ
                          )
                      )
                      .slice(0, 3);
                    if (cleanAlts.length === 0) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
                        <span className="text-neutral-400">Or did you mean:</span>
                        {cleanAlts.map((altQ, idx) => (
                          <button
                            key={`${altQ}-${idx}`}
                            type="button"
                            onClick={() => selectQuery(altQ.replace(/\s*[—–]\s*/g, ' ').trim())}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-neutral-200 hover:text-white transition cursor-pointer truncate max-w-[260px]"
                          >
                            {altQ}
                          </button>
                        ))}
                      </div>
                    );
                  })() : null}
                </div>
              )}

              {results.length === 0 ? (
                <div className="text-center py-16 bg-white/[0.01] rounded-3xl border border-white/5 p-6 max-w-md mx-auto space-y-3">
                  <AlertCircle className="w-8 h-8 text-neutral-500 mx-auto" />
                  <h4 className="font-bold text-white text-sm">No Songs Found</h4>
                  <p className="text-xs text-neutral-400">
                    Try a lyric line, artist name, movie clue, or paste a Spotify or YouTube link.
                  </p>
                  {detectedIntent?.suggestions && detectedIntent.suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      {detectedIntent.suggestions.slice(0, 4).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => selectQuery(sug)}
                          className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-neutral-200 hover:text-white transition cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  {(results.length > 1 ? results.slice(1) : results).map((track, idx) => (
                    <TrackRow
                      key={`${track.id}-${idx}`}
                      track={track}
                      index={results.length > 1 ? idx + 1 : idx}
                      onPlayQueue={detectedIntent?.isCategorySearch ? results : [track]}
                      onOpenAddToPlaylist={(t) => setSelectedTrackForPlaylist(t)}
                      onOpenArtist={onOpenArtist}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Top Matching Albums Section */}
          {(activeTab === 'all' || activeTab === 'albums') && albums.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Disc className="w-4 h-4 text-cyan-400" />
                  <span>Albums</span>
                </h3>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {albums.map((alb, idx) => (
                  <button
                    key={`${alb.id}-${idx}`}
                    type="button"
                    onClick={() => onOpenAlbum && onOpenAlbum(alb)}
                    className="group w-full text-left p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-cyan-500/40 transition cursor-pointer flex flex-col justify-between"
                  >
                    <div className="w-full">
                      <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-800 mb-2 shadow-md">
                        <img
                          src={normalizeArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl) || generateDistinctiveArtworkUrl(alb.title, alb.artist)}
                          alt={alb.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const fb = generateDistinctiveArtworkUrl(alb.title, alb.artist);
                            if ((e.target as HTMLImageElement).src !== fb) {
                              (e.target as HTMLImageElement).src = fb;
                            }
                          }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <h4 className="font-bold text-xs text-white truncate group-hover:text-cyan-300">
                        {alb.title}
                      </h4>
                      <p className="text-[11px] text-neutral-400 truncate mt-0.5">{alb.artist}</p>
                    </div>
                    <div className="text-[10px] text-neutral-500 mt-2">
                      {alb.totalTracks} {Number(alb.totalTracks) === 1 ? 'track' : 'tracks'}{' '}
                      {alb.releaseDate ? `• ${alb.releaseDate.slice(0, 4)}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Artists Section (Always shown last after Songs & Albums) */}
          {(activeTab === 'all' || activeTab === 'artists') &&
            detectedIntent?.isArtistQuery &&
            (detectedIntent.detectedPrimaryArtist || artists[0]) && (() => {
              const primaryArt = detectedIntent.detectedPrimaryArtist || artists[0];
              const artImg = getArtistAvatarUrl(primaryArt.name, primaryArt.imageUrl);
              const artistTracks = results.filter((t) =>
                t.artist.toLowerCase().includes(primaryArt.name.toLowerCase())
              );
              const queueForArtist = artistTracks.length > 0 ? artistTracks : results;

              return (
                <section className="rounded-3xl bg-[var(--nm-surface-card)] border border-cyan-400/30 p-5 sm:p-6 flex flex-col sm:flex-row items-center sm:items-center justify-between gap-5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => onOpenArtist && onOpenArtist(primaryArt.name)}
                    className="flex items-center gap-4 sm:gap-5 min-w-0 flex-1 w-full text-left cursor-pointer group"
                  >
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-neutral-900 border-2 border-cyan-400/40 shrink-0 shadow-lg">
                      <img
                        src={artImg}
                        alt={primaryArt.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = getArtistAvatarUrl(primaryArt.name);
                          if ((e.target as HTMLImageElement).src !== fb) {
                            (e.target as HTMLImageElement).src = fb;
                          }
                        }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>

                    <div className="min-w-0 space-y-1 text-left">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Artist</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-white truncate group-hover:text-cyan-300 transition-colors">
                        {primaryArt.name}
                      </h3>
                      <p className="text-xs text-neutral-400 truncate">
                        {[
                          primaryArt.genre && primaryArt.genre !== 'Music' ? primaryArt.genre : 'Artist',
                          primaryArt.totalAlbums ? `${primaryArt.totalAlbums} albums` : null,
                          primaryArt.fanCount ? `${primaryArt.fanCount.toLocaleString()} fans` : null,
                          artistTracks.length > 0 ? `${artistTracks.length} songs` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto justify-end">
                    {queueForArtist.length > 0 && (
                      <button
                        type="button"
                        onClick={() => playTrack(queueForArtist[0], queueForArtist, 'search')}
                        className="nm-btn-cta flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] font-bold text-xs shadow-lg transition whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Top Songs</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenArtist && onOpenArtist(primaryArt.name)}
                      className="nm-btn-glass flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs transition whitespace-nowrap cursor-pointer"
                    >
                      <span>View Artist</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </section>
              );
            })()}

          {(activeTab === 'all' || activeTab === 'artists') && artists.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-violet-400" />
                  <span>Artists</span>
                </h3>
                <span className="text-xs text-neutral-400 tabular-nums">
                  {artists.length} {artists.length === 1 ? 'artist' : 'artists'} found
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {(activeTab === 'artists' ? artists : artists.slice(0, 6)).map((art, idx) => (
                  <button
                    key={`${art.id}-${idx}`}
                    type="button"
                    onClick={() => onOpenArtist && onOpenArtist(art.name)}
                    className="group w-full p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-violet-500/40 transition cursor-pointer text-center flex flex-col items-center"
                  >
                    <div className="w-20 h-20 rounded-full overflow-hidden bg-neutral-800 mb-2 border border-white/10 group-hover:scale-105 transition-transform shadow-md">
                      <img
                        src={getArtistAvatarUrl(art.name, art.imageUrl)}
                        alt={art.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = getArtistAvatarUrl(art.name);
                          if ((e.target as HTMLImageElement).src !== fb) {
                            (e.target as HTMLImageElement).src = fb;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <h4 className="font-bold text-xs text-white truncate w-full group-hover:text-violet-300">
                      {art.name}
                    </h4>
                    <p className="text-[10px] text-neutral-400 truncate mt-0.5 tabular-nums w-full">
                      {art.totalAlbums
                        ? `${art.totalAlbums} Albums`
                        : art.matchedTrackCount
                        ? `${art.matchedTrackCount} ${art.matchedTrackCount === 1 ? 'Song' : 'Songs'}`
                        : art.genre || 'Artist'}
                    </p>
                  </button>
                ))}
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
