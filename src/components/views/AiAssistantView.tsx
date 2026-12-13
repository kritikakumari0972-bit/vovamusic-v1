import React, { useState, useEffect, useCallback } from 'react';
import {
  Bot,
  Sparkles,
  Play,
  Plus,
  ListMusic,
  Wand2,
  TrendingUp,
  Check,
  Shuffle,
  Send,
} from 'lucide-react';
import { Playlist, Track } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { usePlayer } from '../../services/player/playerContext';
import { resolveApiUrl } from '../../utils/apiBase';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { deduplicateUpcomingQueue, smartShuffleQueue } from '../../services/player/smartPlaybackEngine';

type AssistantMode = 'discover' | 'generator' | 'optimizer';

export const AiAssistantView: React.FC = () => {
  const { playTrack, playNext } = usePlayer();
  const [tab, setTab] = useState<AssistantMode>('discover');
  const [contextTracks, setContextTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);

  // Assistant Discovery
  const [prompt, setPrompt] = useState('');
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [discoverSummary, setDiscoverSummary] = useState<string | null>(null);
  const [discoverProvider, setDiscoverProvider] = useState<string | null>(null);
  const [discoverTracks, setDiscoverTracks] = useState<Track[]>([]);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  // Energy-Curve Playlist Generator
  const [genPrompt, setGenPrompt] = useState('');
  const [energyCurve, setEnergyCurve] = useState<
    'warmup_peak_cooldown' | 'steady_high' | 'chill_fade' | 'morning_rise'
  >('warmup_peak_cooldown');
  const [targetCount, setTargetCount] = useState(10);
  const [generating, setGenerating] = useState(false);
  const [generatedPlaylist, setGeneratedPlaylist] = useState<{
    title: string;
    description: string;
    provider: string;
    tracks: Array<Track & { stageLabel?: string }>;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Playlist Optimizer
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('');
  const [optimizePreview, setOptimizePreview] = useState<{
    playlist: Playlist;
    originalCount: number;
    optimizedTracks: Track[];
    removedDuplicates: number;
  } | null>(null);
  const [optimizeSaved, setOptimizeSaved] = useState(false);

  const loadContext = useCallback(async () => {
    const [favs, history, pls] = await Promise.all([
      dbService.getFavorites(),
      dbService.getHistory(10),
      dbService.getPlaylists(),
    ]);
    setContextTracks([...favs.slice(0, 4), ...history.slice(0, 4).map((h) => h.track)]);
    setPlaylists(pls);
    if (!selectedPlaylistId && pls.length > 0) {
      setSelectedPlaylistId(pls[0].id);
    }
  }, [selectedPlaylistId]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const runAssistantQuery = async (customPrompt?: string) => {
    const q = (customPrompt ?? prompt).trim();
    if (!q) return;
    if (customPrompt) setPrompt(customPrompt);
    setLoadingDiscover(true);
    setDiscoverError(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/ai/assistant'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: q,
          mode: 'discover',
          contextTracks: contextTracks.slice(0, 6).map((t) => ({
            title: t.title,
            artist: t.artist,
            genre: t.genre,
          })),
        }),
      });
      const data = await resp.json();
      if (!data?.success) {
        setDiscoverError(data?.error || 'Could not process request.');
      } else {
        setDiscoverSummary(data.summary || null);
        setDiscoverProvider(data.provider || null);
        setDiscoverTracks(Array.isArray(data.tracks) ? data.tracks : []);
      }
    } catch {
      setDiscoverError('Network error communicating with AI assistant endpoint.');
    } finally {
      setLoadingDiscover(false);
    }
  };

  const handleGeneratePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genPrompt.trim()) return;
    setGenerating(true);
    setSavedNotice(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/ai/playlist-generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: genPrompt.trim(),
          energyCurve,
          targetCount,
        }),
      });
      const data = await resp.json();
      if (data?.success && Array.isArray(data.tracks)) {
        setGeneratedPlaylist({
          title: data.title || `${genPrompt.trim()} Mix`,
          description: data.description || '',
          provider: data.provider || 'Catalog Flow Engine',
          tracks: data.tracks,
        });
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveGeneratedPlaylist = async () => {
    if (!generatedPlaylist || generatedPlaylist.tracks.length === 0) return;
    const pl: Playlist = {
      id: `playlist-ai-${Date.now()}`,
      title: generatedPlaylist.title,
      description: generatedPlaylist.description,
      coverUrl: generatedPlaylist.tracks[0]?.artworkUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      trackIds: generatedPlaylist.tracks.map((t) => t.id),
      tracks: generatedPlaylist.tracks,
      isCustom: true,
    };
    await dbService.savePlaylist(pl);
    setSavedNotice(`Saved "${pl.title}" with ${pl.tracks?.length || 0} songs.`);
    loadContext();
  };

  const handlePreviewOptimize = () => {
    const pl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!pl || !pl.tracks?.length) return;
    setOptimizeSaved(false);
    const { cleanedQueue, removedCount } = deduplicateUpcomingQueue(pl.tracks, -1);
    const reordered = smartShuffleQueue(cleanedQueue, {
      mode: 'smart',
      avoidRepeatArtist: true,
    });
    setOptimizePreview({
      playlist: pl,
      originalCount: pl.tracks.length,
      optimizedTracks: reordered,
      removedDuplicates: removedCount,
    });
  };

  const handleApplyOptimize = async () => {
    if (!optimizePreview) return;
    const updated: Playlist = {
      ...optimizePreview.playlist,
      tracks: optimizePreview.optimizedTracks,
      trackIds: optimizePreview.optimizedTracks.map((t) => t.id),
      updatedAt: Date.now(),
    };
    await dbService.savePlaylist(updated);
    setOptimizeSaved(true);
    loadContext();
  };

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-5xl mx-auto">
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Bot className="w-6 h-6 text-cyan-400" />
          <h2 className="text-2xl font-extrabold text-white tracking-tight">Mix Studio</h2>
        </div>
        <p className="text-xs text-neutral-400">
          Natural-language song discovery, energy-curve playlist curation, and flow optimization across playable catalog tracks
        </p>
      </div>

      {/* Mode Selector */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'discover' as const, label: 'Mood & Natural Search', icon: Sparkles },
          { id: 'generator' as const, label: 'Energy-Curve Playlist Generator', icon: TrendingUp },
          { id: 'optimizer' as const, label: 'Playlist Flow Optimizer', icon: Wand2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                active
                  ? 'nm-keep-white nm-btn-accent bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow'
                  : 'nm-btn-glass bg-white/5 text-neutral-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. DISCOVERY ASSISTANT */}
      {tab === 'discover' && (
        <div className="space-y-4">
          <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAssistantQuery();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask for songs by mood, era, scene, workout pace, or vibe..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={loadingDiscover}
                className="nm-keep-white nm-btn-accent inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{loadingDiscover ? 'Searching...' : 'Build Mix'}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Late night highway drive synth & chill pop',
                '90s Bollywood romantic rain classics',
                'Acoustic focus songs for coding',
                'High energy running & gym anthems',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => runAssistantQuery(preset)}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {discoverError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {discoverError}
            </div>
          )}

          {discoverSummary && (
            <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-cyan-500/25 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">{discoverSummary}</p>
                {discoverProvider && (
                  <span className="text-[10px] font-mono text-cyan-300/80">{discoverProvider}</span>
                )}
              </div>

              {discoverTracks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      Playable Picks ({discoverTracks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => playTrack(discoverTracks[0], discoverTracks)}
                      className="nm-keep-white nm-btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>Play Mix</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {discoverTracks.map((tr) => {
                      const fb = generateDistinctiveArtworkUrl(tr.title, tr.artist);
                      return (
                        <div
                          key={tr.id}
                          onClick={() => playTrack(tr, discoverTracks)}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={getTrackArtwork(tr)}
                              alt={tr.title}
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = fb;
                              }}
                              className="w-10 h-10 rounded-lg object-cover bg-neutral-900 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{tr.title}</p>
                              <p className="text-[11px] text-neutral-400 truncate">{tr.artist}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playNext(tr);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-neutral-200 cursor-pointer shrink-0"
                          >
                            Play Next
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. ENERGY-CURVE PLAYLIST GENERATOR */}
      {tab === 'generator' && (
        <div className="space-y-4">
          <form
            onSubmit={handleGeneratePlaylist}
            className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4"
          >
            <div>
              <label className="text-xs font-bold text-neutral-300 block mb-1.5">
                Activity, Mood, or Theme
              </label>
              <input
                type="text"
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                placeholder="e.g. 45-minute twilight run, Lo-fi rainy evening study, Retro synthwave..."
                className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-400"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1.5">
                  Energy Curve Arc
                </label>
                <select
                  value={energyCurve}
                  onChange={(e) => setEnergyCurve(e.target.value as typeof energyCurve)}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
                >
                  <option value="warmup_peak_cooldown" className="bg-neutral-900">
                    Warm-Up -&gt; Peak -&gt; Cool-Down
                  </option>
                  <option value="steady_high" className="bg-neutral-900">
                    Steady High Energy
                  </option>
                  <option value="chill_fade" className="bg-neutral-900">
                    Gentle Chill Fade-Out
                  </option>
                  <option value="morning_rise" className="bg-neutral-900">
                    Gradual Morning Rise
                  </option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-300 block mb-1.5">
                  Target Tracks: <span className="font-mono text-cyan-300">{targetCount}</span>
                </label>
                <input
                  type="range"
                  min={4}
                  max={14}
                  value={targetCount}
                  onChange={(e) => setTargetCount(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={generating}
              className="nm-keep-white nm-btn-accent inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-xs font-bold text-white shadow cursor-pointer"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{generating ? 'Building Arc & Verifying Catalog...' : 'Generate Playlist'}</span>
            </button>
          </form>

          {generatedPlaylist && (
            <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-violet-500/25 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-white">{generatedPlaylist.title}</h3>
                  <p className="text-xs text-neutral-400">{generatedPlaylist.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      generatedPlaylist.tracks[0] &&
                      playTrack(generatedPlaylist.tracks[0], generatedPlaylist.tracks)
                    }
                    className="nm-keep-white nm-btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Play Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveGeneratedPlaylist}
                    className="nm-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-bold text-cyan-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Playlist</span>
                  </button>
                </div>
              </div>

              {savedNotice && (
                <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                  <Check className="w-4 h-4" />
                  <span>{savedNotice}</span>
                </div>
              )}

              <div className="space-y-1.5">
                {generatedPlaylist.tracks.map((tr, i) => (
                  <div
                    key={`${tr.id}-${i}`}
                    onClick={() => playTrack(tr, generatedPlaylist.tracks)}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-[11px] font-mono text-neutral-500 w-5">{i + 1}</span>
                      <img
                        src={getTrackArtwork(tr)}
                        alt={tr.title}
                        className="w-9 h-9 rounded-lg object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{tr.title}</p>
                        <p className="text-[11px] text-neutral-400 truncate">{tr.artist}</p>
                      </div>
                    </div>
                    {tr.stageLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/25 text-[10px] font-semibold text-cyan-200 shrink-0">
                        {tr.stageLabel}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. PLAYLIST FLOW OPTIMIZER */}
      {tab === 'optimizer' && (
        <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ListMusic className="w-4 h-4 text-violet-400" />
              <span>Deduplicate &amp; Balance Artist Spacing</span>
            </h3>
            <p className="text-xs text-neutral-400">
              Select any custom playlist to remove duplicate entries and reorder tracks for smoother flow without back-to-back artist repetition.
            </p>
          </div>

          {playlists.length === 0 ? (
            <p className="text-xs text-neutral-400 py-4">
              Create a playlist with 2 or more songs first to run the optimizer.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedPlaylistId}
                onChange={(e) => {
                  setSelectedPlaylistId(e.target.value);
                  setOptimizePreview(null);
                }}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white"
              >
                {playlists.map((p) => (
                  <option key={p.id} value={p.id} className="bg-neutral-900">
                    {p.title} ({p.trackIds?.length || 0} tracks)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handlePreviewOptimize}
                className="nm-keep-white nm-btn-accent inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Preview Flow Optimization</span>
              </button>
            </div>
          )}

          {optimizePreview && (
            <div className="p-4 rounded-2xl bg-black/25 border border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-neutral-300">
                  Original: <strong className="text-white">{optimizePreview.originalCount}</strong> · Optimized:{' '}
                  <strong className="text-cyan-300">{optimizePreview.optimizedTracks.length}</strong>{' '}
                  ({optimizePreview.removedDuplicates} duplicate removed)
                </div>
                <button
                  type="button"
                  onClick={handleApplyOptimize}
                  disabled={optimizeSaved}
                  className="nm-keep-white px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
                >
                  {optimizeSaved ? 'Saved to Playlist' : 'Approve & Apply Order'}
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1">
                {optimizePreview.optimizedTracks.map((t, i) => (
                  <div key={`${t.id}-${i}`} className="text-xs text-neutral-300 flex gap-2">
                    <span className="font-mono text-neutral-500 w-5">{i + 1}.</span>
                    <span className="font-semibold text-white truncate">{t.title}</span>
                    <span className="text-neutral-400 truncate">— {t.artist}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
