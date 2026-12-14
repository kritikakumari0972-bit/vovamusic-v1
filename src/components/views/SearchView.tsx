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
  ArrowRight
} from 'lucide-react';
import { Track, Artist, Album, SearchIntent } from '../../types/music';
import { SearchEngine } from '../../services/api/searchEngine';
import { MatchingEngine } from '../../services/api/matchingEngine';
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
  const { playTrack } = usePlayer();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<Track[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [detectedIntent, setDetectedIntent] = useState<SearchIntent | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMode, setLoadingMode] = useState<'standard' | 'ai'>('standard');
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

    setLoading(true);
    setLoadingMode('standard');
    setSearched(true);
    setMatchedLyricSnippet(null);
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(false);

    try {
      const data = await SearchEngine.searchComprehensive(q, controller.signal);
      setDetectedIntent(data.intent);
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

    setLoading(true);
    setLoadingMode('ai');
    setSearched(true);
    setMatchedLyricSnippet(null);
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(true);

    const preIntent = SearchEngine.parseIntent(q);
    const wordCount = q.split(/\s+/).filter(Boolean).length;
    const isUrlOrClueOrLyric =
      !preIntent.isCategorySearch &&
      (/^https?:\/\//i.test(q) ||
        wordCount >= 3 ||
        /^(?:lyrics?:|what song|who sings|find song|song where|song that)/i.test(q) ||
        /\b(?:season|movie|film|series|show|theme|soundtrack|lyrics?|goes\s+like|whistling|humming)\b/i.test(q));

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
      return;
    }
  }, [initialQuery]);

  const selectQuery = (q: string) => {
    setQuery(q);
    lastImmediateSearchRef.current = { query: q.trim(), timestamp: Date.now() };
    if (onQueryChange) onQueryChange(q);
    handleAiSearch(q);
  };

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Quick Category & Trending Chips when no active search */}
      {!searched && (
        <div className="space-y-4 pt-2">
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

          <div className="pt-2 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-400">
              <Flame className="w-3.5 h-3.5 text-cyan-400" />
              <span>Explore Categories & Moods</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {categoryFilters.map((cat) => (
                <button
                  key={cat.label}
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

          <div className="text-xs text-neutral-400">
            Live Official Releases
          </div>
        </div>
      )}

      {/* Unique Sonic Fetching Animation during searches */}
      {loading && (
        <SonicFetchingAnimation
          mode="search"
          label={`Searching for "${query.trim()}"...`}
          sublabel={
            loadingMode === 'ai'
              ? 'Finding matching songs, lyrics, artists & albums'
              : 'Aligning verified tracks, artists & albums'
          }
          rowCount={6}
        />
      )}

      {/* Query Resolution & Matched Lyric Caption */}
      {!loading && searched && ((detectedIntent?.correctedQuery && detectedIntent.correctedQuery.toLowerCase() !== query.toLowerCase()) || matchedLyricSnippet) && (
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
          {matchedLyricSnippet && (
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
                <span className="text-xs text-neutral-400">{results.length} authentic tracks</span>
              </div>

              {results.length > 0 && (
                <div className="mb-3 p-4 rounded-3xl bg-gradient-to-r from-violet-950/40 via-neutral-900/40 to-black/40 border border-violet-500/20 hover:border-violet-500/40 transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div
                    onClick={() =>
                      playTrack(
                        results[0],
                        detectedIntent?.isCategorySearch ? results : [results[0]],
                        detectedIntent?.isCategorySearch ? 'default' : 'search'
                      )
                    }
                    className="flex items-center gap-4 cursor-pointer group min-w-0 flex-1"
                  >
                    <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-neutral-900 shrink-0 shadow-lg">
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
                    </div>

                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-violet-300">
                        Top Result
                      </span>
                      <h4 className="text-base sm:text-lg font-bold text-white truncate group-hover:text-violet-300 transition">
                        {results[0].title}
                      </h4>
                      <p className="text-xs sm:text-sm text-neutral-400 truncate">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onOpenArtist) {
                              onOpenArtist(results[0].artist.split(',')[0].trim());
                            }
                          }}
                          className="hover:text-cyan-300 hover:underline transition text-left"
                        >
                          {results[0].artist}
                        </button>
                        {results[0].album ? ` · ${results[0].album}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        playTrack(
                          results[0],
                          detectedIntent?.isCategorySearch ? results : [results[0]],
                          detectedIntent?.isCategorySearch ? 'default' : 'search'
                        )
                      }
                      className="nm-btn-cta flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] font-bold text-xs shadow-lg transition hover:scale-105 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play</span>
                    </button>
                  </div>
                </div>
              )}

              {results.length === 0 ? (
                <div className="text-center py-16 bg-white/[0.01] rounded-3xl border border-white/5 p-6 max-w-md mx-auto space-y-2">
                  <AlertCircle className="w-8 h-8 text-neutral-500 mx-auto" />
                  <h4 className="font-bold text-white text-sm">No Songs Found</h4>
                  <p className="text-xs text-neutral-400">
                    Try searching by artist name or track title.
                  </p>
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
                  <div
                    key={`${alb.id}-${idx}`}
                    onClick={() => onOpenAlbum && onOpenAlbum(alb)}
                    className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-cyan-500/40 transition cursor-pointer flex flex-col justify-between"
                  >
                    <div>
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
                      {alb.totalTracks} tracks {alb.releaseDate ? `• ${alb.releaseDate.slice(0, 4)}` : ''}
                    </div>
                  </div>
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
                  <div
                    onClick={() => onOpenArtist && onOpenArtist(primaryArt.name)}
                    className="flex items-center gap-4 sm:gap-5 min-w-0 flex-1 cursor-pointer group"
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
                        <span>Verified Artist</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-white truncate group-hover:text-cyan-300 transition-colors">
                        {primaryArt.name}
                      </h3>
                      <p className="text-xs text-neutral-400 truncate">
                        {[
                          primaryArt.genre && primaryArt.genre !== 'Music' ? primaryArt.genre : 'Verified Artist',
                          primaryArt.totalAlbums ? `${primaryArt.totalAlbums} albums` : null,
                          primaryArt.fanCount ? `${primaryArt.fanCount.toLocaleString()} fans` : null,
                          artistTracks.length > 0 ? `${artistTracks.length} matching tracks` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>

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
                  <div
                    key={`${art.id}-${idx}`}
                    onClick={() => onOpenArtist && onOpenArtist(art.name)}
                    className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-violet-500/40 transition cursor-pointer text-center flex flex-col items-center"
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
                    <p className="text-[10px] text-neutral-400 truncate mt-0.5 tabular-nums">
                      {art.totalAlbums
                        ? `${art.totalAlbums} Albums`
                        : art.matchedTrackCount
                        ? `${art.matchedTrackCount} ${art.matchedTrackCount === 1 ? 'Song' : 'Songs'}`
                        : art.genre || 'Artist'}
                    </p>
                  </div>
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
