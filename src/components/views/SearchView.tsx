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
import { getTrackArtwork, generateDistinctiveArtworkUrl, getArtistAvatarUrl, normalizeArtworkUrl } from '../../utils/artworkHelper';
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
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(false);

    try {
      const data = await SearchEngine.searchComprehensive(q, controller.signal);
      setDetectedIntent(data.intent);
      setArtists(data.artists);
      setAlbums(data.albums);
      setResults(data.tracks);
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
    setActiveTab('all');
    if (onAiSearchingChange) onAiSearchingChange(true);

    const preIntent = SearchEngine.parseIntent(q);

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
      const detectedTitle = !isCat ? aiRes?.aiDetection?.canonicalTitle?.trim() || '' : '';
      const detectedArtist = !isCat ? aiRes?.aiDetection?.canonicalArtist?.trim() || '' : '';
      const canonicalKeywords =
        (!isCat && aiRes?.aiDetection?.searchKeywords?.trim()) ||
        [detectedTitle, detectedArtist].filter(Boolean).join(' ').trim();

      // If raw descriptive prompt yielded few catalog tracks/artists, fetch clean canonical matches too
      if (
        !isCat &&
        canonicalKeywords &&
        canonicalKeywords.toLowerCase() !== q.toLowerCase() &&
        (!catalogData || catalogData.tracks.length < 3)
      ) {
        const canonicalCatalog = await SearchEngine.searchComprehensive(
          canonicalKeywords,
          controller.signal,
          { skipAiDetect: true }
        );
        if (controller.signal.aborted) return;
        catalogData = canonicalCatalog;
      }

      const combinedTracks: Track[] = [];
      if (!isCat && aiRes?.verifiedTrack) combinedTracks.push(aiRes.verifiedTrack);
      if (!isCat && Array.isArray(aiRes?.relatedTracks)) combinedTracks.push(...aiRes.relatedTracks);
      if (catalogData?.tracks) combinedTracks.push(...catalogData.tracks);

      const dedupedTracks = MatchingEngine.deduplicateAndMerge(
        combinedTracks,
        canonicalKeywords || q
      );

      // Keep the AI-verified primary match pinned at #1 when present
      let finalTracks = dedupedTracks;
      if (!isCat && aiRes?.verifiedTrack) {
        const verifiedIndex = dedupedTracks.findIndex(
          (t) =>
            t.id === aiRes.verifiedTrack!.id ||
            MatchingEngine.isSameRecording(t, aiRes.verifiedTrack!, canonicalKeywords || q)
        );
        if (verifiedIndex > 0) {
          const [pinned] = dedupedTracks.splice(verifiedIndex, 1);
          finalTracks = [pinned, ...dedupedTracks];
        } else if (verifiedIndex === -1) {
          finalTracks = [aiRes.verifiedTrack, ...dedupedTracks];
        }
      }

      const nextIntent: SearchIntent = catalogData?.intent
        ? { ...catalogData.intent }
        : SearchEngine.parseIntent(q);

      if (detectedTitle) {
        const displayLabel =
          detectedArtist && detectedArtist.toLowerCase() !== 'popular artist'
            ? `${detectedTitle} — ${detectedArtist}`
            : detectedTitle;
        if (displayLabel.toLowerCase() !== q.toLowerCase()) {
          nextIntent.correctedQuery = displayLabel;
        }
      }

      const aiArtistCredits = [
        detectedArtist,
        ...(Array.isArray(aiRes?.aiDetection?.featuredArtists) ? aiRes.aiDetection.featuredArtists : []),
      ].filter(Boolean);

      const artistDetection = SearchEngine.detectAndMergeArtists(
        catalogData?.artists || [],
        finalTracks,
        q,
        aiArtistCredits
      );

      nextIntent.isArtistQuery = nextIntent.isCategorySearch
        ? false
        : Boolean(nextIntent.isArtistQuery || artistDetection.isArtistQuery);
      if (artistDetection.primaryArtist && !nextIntent.isCategorySearch) {
        nextIntent.detectedPrimaryArtist = artistDetection.primaryArtist;
      }

      setDetectedIntent(nextIntent);
      setArtists(artistDetection.artists);
      setAlbums(catalogData?.albums || []);
      setResults(finalTracks);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('AI search failed:', err);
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

    // Skip debounced re-fetch if an explicit Search / AI Search trigger just launched for this query
    if (
      lastImmediateSearchRef.current &&
      lastImmediateSearchRef.current.query === trimmed &&
      Date.now() - lastImmediateSearchRef.current.timestamp < 1000
    ) {
      return;
    }

    // Debounce unified search so typing never creates UI lag
    const timer = setTimeout(() => {
      handleSearch(trimmed);
    }, 350);

    return () => clearTimeout(timer);
  }, [initialQuery]);

  const selectQuery = (q: string) => {
    setQuery(q);
    lastImmediateSearchRef.current = { query: q.trim(), timestamp: Date.now() };
    if (onQueryChange) onQueryChange(q);
    handleSearch(q);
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
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 hover:border-violet-500/30 text-xs font-medium text-neutral-300 hover:text-white transition"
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
                  className="px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-violet-600/20 hover:border-violet-500/40 border border-white/5 text-xs text-neutral-300 hover:text-white transition"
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
              className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 ${
                activeTab === 'all' ? 'bg-violet-600 text-white shadow-md' : 'text-neutral-400 hover:text-white bg-white/5'
              }`}
            >
              All Results
            </button>
            <button
              onClick={() => setActiveTab('songs')}
              className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 ${
                activeTab === 'songs' ? 'bg-violet-600 text-white shadow-md' : 'text-neutral-400 hover:text-white bg-white/5'
              }`}
            >
              Songs ({results.length})
            </button>
            {albums.length > 0 && (
              <button
                onClick={() => setActiveTab('albums')}
                className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 ${
                  activeTab === 'albums' ? 'bg-violet-600 text-white shadow-md' : 'text-neutral-400 hover:text-white bg-white/5'
                }`}
              >
                Albums ({albums.length})
              </button>
            )}
            {artists.length > 0 && (
              <button
                onClick={() => setActiveTab('artists')}
                className={`px-3.5 py-1.5 rounded-xl font-semibold transition shrink-0 ${
                  activeTab === 'artists' ? 'bg-violet-600 text-white shadow-md' : 'text-neutral-400 hover:text-white bg-white/5'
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
          label={
            loadingMode === 'ai'
              ? `Matching "${query.trim()}" across lyrics & soundtracks...`
              : `Scanning global catalog for "${query.trim()}"...`
          }
          sublabel={
            loadingMode === 'ai'
              ? 'Resolving vocal phrases, movie scenes & master recordings'
              : 'Aligning verified tracks, artists & albums'
          }
          rowCount={6}
        />
      )}

      {/* Query Resolution Caption */}
      {!loading && searched && detectedIntent?.correctedQuery && detectedIntent.correctedQuery.toLowerCase() !== query.toLowerCase() && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs sm:text-sm text-neutral-300">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <div>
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
                      onClick={() =>
                        playTrack(
                          results[0],
                          detectedIntent?.isCategorySearch ? results : [results[0]],
                          detectedIntent?.isCategorySearch ? 'default' : 'search'
                        )
                      }
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-black font-bold text-xs shadow-lg hover:bg-neutral-200 transition hover:scale-105 active:scale-95"
                    >
                      <Play className="w-3.5 h-3.5 fill-black" />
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
                <section className="rounded-3xl bg-gradient-to-r from-[#131836]/90 via-[#0d1024]/90 to-[#090a16]/90 border border-cyan-400/25 p-5 sm:p-6 flex flex-col sm:flex-row items-center sm:items-center justify-between gap-5 shadow-xl">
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
                        <span>Detected Artist</span>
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
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-bold text-xs shadow-lg transition active:scale-95 whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 fill-black" />
                        <span>Play Top Songs</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenArtist && onOpenArtist(primaryArt.name)}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs transition whitespace-nowrap"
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
                  <span>{detectedIntent?.isArtistQuery ? 'Detected Artists' : 'Artists in Results'}</span>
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
