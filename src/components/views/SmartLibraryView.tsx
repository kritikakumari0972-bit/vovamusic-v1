import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Library,
  Upload,
  FolderOpen,
  Music,
  Play,
  Trash2,
  Tags,
  Sparkles,
  CopyCheck,
  Mic,
  Activity,
  Check,
  Download,
  FileAudio,
  AlertTriangle,
  Search,
  Edit3,
  X,
} from 'lucide-react';
import { Track } from '../../types/music';
import { dbService, LocalTrackRecord } from '../../services/storage/indexedDbService';
import { importLocalAudioFiles } from '../../services/storage/localLibraryService';
import { detectBrowserAudioCompatibility } from '../../services/audio/audioFormatInspector';
import {
  classifyTrackVariant,
  findLibraryDuplicates,
  TrackVariantLabel,
} from '../../services/intelligence/duplicateAndVariantDetector';
import {
  analyzeAudioBlobWithWebAudio,
  AudioAnalysisReport,
  buildMetadataHeuristicAnalysis,
} from '../../services/intelligence/audioAnalyzer';
import { usePlayer } from '../../services/player/playerContext';
import { resolveApiUrl } from '../../utils/apiBase';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { saveBlobToDevice } from '../../utils/nativeSaveFile';

type SmartLibraryTab = 'local' | 'categories' | 'metadata' | 'duplicates' | 'intelligence';
type SmartCategoryFilter =
  | 'most_played'
  | 'least_played'
  | 'never_played'
  | 'recent'
  | 'genres'
  | 'artists'
  | 'folders';

export const SmartLibraryView: React.FC = () => {
  const { playTrack, playLocalTrackRecord, deleteDownloadedTrack } = usePlayer();
  const [activeSubTab, setActiveSubTab] = useState<SmartLibraryTab>('local');

  const [localRecords, setLocalRecords] = useState<LocalTrackRecord[]>([]);
  const [libraryPool, setLibraryPool] = useState<Track[]>([]);
  const [playCounts, setPlayCounts] = useState<Map<string, number>>(new Map());
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [downloadIds, setDownloadIds] = useState<Map<string, string>>(new Map());

  // Local import state
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [localFolderFilter, setLocalFolderFilter] = useState<string>('ALL');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const metadataImportRef = useRef<HTMLInputElement | null>(null);
  const analysisFileRef = useRef<HTMLInputElement | null>(null);

  // Smart Categories state
  const [categoryFilter, setCategoryFilter] = useState<SmartCategoryFilter>('most_played');
  const [selectedGroupValue, setSelectedGroupValue] = useState<string>('ALL');

  // Metadata Manager state
  const [metaFilter, setMetaFilter] = useState<'all' | 'missing_meta' | 'missing_art'>('all');
  const [metaSearch, setMetaSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    artist: string;
    album: string;
    genre: string;
    releaseDate: string;
    trackNumber: string;
    bpm: string;
    musicalKey: string;
    mood: string;
  }>({
    title: '',
    artist: '',
    album: '',
    genre: '',
    releaseDate: '',
    trackNumber: '',
    bpm: '',
    musicalKey: '',
    mood: '',
  });
  const [bulkDraft, setBulkDraft] = useState({ album: '', genre: '', releaseDate: '', folderName: '' });
  const [bulkPreviewConfirm, setBulkPreviewConfirm] = useState(false);
  const [metaNotice, setMetaNotice] = useState<string | null>(null);

  // Duplicates & variants
  const [variantFilter, setVariantFilter] = useState<TrackVariantLabel | 'ALL'>('ALL');

  // Song Recognition & DSP Audio Analysis state
  const [recognitionQuery, setRecognitionQuery] = useState('');
  const [recognitionFocus, setRecognitionFocus] = useState<'all' | '90s' | 'lyrics' | 'movie'>('all');
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [recognitionResult, setRecognitionResult] = useState<{
    success: boolean;
    error?: string;
    confidence?: number;
    track?: Track | null;
    related?: Track[];
    explanation?: string;
    matchedLyricSnippet?: string;
    albumOrMovie?: string;
    releaseYear?: number;
    detectedFromMode?: string;
  } | null>(null);
  const [analyzingDsp, setAnalyzingDsp] = useState(false);
  const [analysisReport, setAnalysisReport] = useState<AudioAnalysisReport | null>(null);
  const [analysisLabel, setAnalysisLabel] = useState<string>('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const codecSupport = useMemo(() => detectBrowserAudioCompatibility(), []);

  const refreshLibraryData = useCallback(async () => {
    const [locals, favs, downloads, history, playlists, analytics] = await Promise.all([
      dbService.getLocalTracks(),
      dbService.getFavorites(),
      dbService.getDownloads(),
      dbService.getHistory(150),
      dbService.getPlaylists(),
      dbService.getAnalyticsEvents(1500),
    ]);

    setLocalRecords(locals);
    setFavoriteIds(new Set(favs.map((f) => f.id)));

    const dlMap = new Map<string, string>();
    downloads.forEach((d) => dlMap.set(d.trackId, d.id));
    setDownloadIds(dlMap);

    const counts = new Map<string, number>();
    history.forEach((h) => counts.set(h.track.id, (counts.get(h.track.id) || 0) + 1));
    analytics.forEach((ev) => {
      counts.set(ev.trackId, Math.max(counts.get(ev.trackId) || 0, 1));
    });
    setPlayCounts(counts);

    const poolMap = new Map<string, Track>();
    const add = (t: Track) => {
      if (!t?.id) return;
      if (!poolMap.has(t.id)) {
        poolMap.set(t.id, dbService.applyMetadataOverride(t));
      }
    };
    locals.forEach((r) => add(r.track));
    favs.forEach(add);
    downloads.forEach((d) =>
      add({
        id: d.trackId,
        title: d.title,
        artist: d.artist,
        album: d.album,
        durationSeconds: d.durationSeconds,
        artworkUrl: d.artworkUrl,
        primarySource: d.sourceProvider,
        playbackType: 'downloaded',
        audioSpecs: d.audioSpecs,
        folderName: d.folderName,
        addedAt: d.downloadedAt,
        availableSources: [
          {
            provider: d.sourceProvider,
            providerTrackId: d.trackId,
            isFullTrack: true,
            isDownloadable: false,
          },
        ],
      })
    );
    history.forEach((h) => add(h.track));
    playlists.forEach((p) => (p.tracks || []).forEach(add));

    setLibraryPool(Array.from(poolMap.values()));
  }, []);

  useEffect(() => {
    refreshLibraryData();
    const sync = () => refreshLibraryData();
    window.addEventListener('novamusic:local-tracks-changed', sync);
    window.addEventListener('novamusic:favorites-changed', sync);
    window.addEventListener('novamusic:downloads-changed', sync);
    window.addEventListener('novamusic:metadata-changed', sync);
    window.addEventListener('novamusic:history-changed', sync);
    return () => {
      window.removeEventListener('novamusic:local-tracks-changed', sync);
      window.removeEventListener('novamusic:favorites-changed', sync);
      window.removeEventListener('novamusic:downloads-changed', sync);
      window.removeEventListener('novamusic:metadata-changed', sync);
      window.removeEventListener('novamusic:history-changed', sync);
    };
  }, [refreshLibraryData]);

  const handleImportFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImporting(true);
    setImportNotice(null);
    try {
      const result = await importLocalAudioFiles(files);
      setImportNotice(
        `Imported ${result.imported.length} audio ${
          result.imported.length === 1 ? 'file' : 'files'
        }${result.skipped.length > 0 ? ` (${result.skipped.length} unsupported skipped)` : ''}.`
      );
      await refreshLibraryData();
    } catch {
      setImportNotice('Could not read selected files.');
    } finally {
      setImporting(false);
    }
  };

  const localFolders = useMemo(() => {
    const s = new Set<string>();
    localRecords.forEach((r) => {
      if (r.folderName) s.add(r.folderName);
    });
    return Array.from(s).sort();
  }, [localRecords]);

  const filteredLocalRecords = useMemo(() => {
    if (localFolderFilter === 'ALL') return localRecords;
    return localRecords.filter((r) => r.folderName === localFolderFilter);
  }, [localRecords, localFolderFilter]);

  // Smart Categories computed tracks
  const categoryGroups = useMemo(() => {
    if (categoryFilter === 'genres') {
      const s = new Set<string>();
      libraryPool.forEach((t) => s.add(t.genre?.trim() || 'Uncategorized'));
      return Array.from(s).sort();
    }
    if (categoryFilter === 'artists') {
      const s = new Set<string>();
      libraryPool.forEach((t) => s.add(t.artist?.trim() || 'Unknown Artist'));
      return Array.from(s).sort();
    }
    if (categoryFilter === 'folders') {
      const s = new Set<string>();
      libraryPool.forEach((t) => s.add(t.folderName?.trim() || 'Library Root'));
      return Array.from(s).sort();
    }
    return [];
  }, [categoryFilter, libraryPool]);

  const categoryTracks = useMemo(() => {
    const list = [...libraryPool];
    if (categoryFilter === 'most_played') {
      return list
        .filter((t) => (playCounts.get(t.id) || 0) > 0)
        .sort((a, b) => (playCounts.get(b.id) || 0) - (playCounts.get(a.id) || 0));
    }
    if (categoryFilter === 'least_played') {
      return list.sort((a, b) => (playCounts.get(a.id) || 0) - (playCounts.get(b.id) || 0));
    }
    if (categoryFilter === 'never_played') {
      return list.filter((t) => (playCounts.get(t.id) || 0) === 0);
    }
    if (categoryFilter === 'recent') {
      return list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }
    if (categoryFilter === 'genres' && selectedGroupValue !== 'ALL') {
      return list.filter((t) => (t.genre?.trim() || 'Uncategorized') === selectedGroupValue);
    }
    if (categoryFilter === 'artists' && selectedGroupValue !== 'ALL') {
      return list.filter((t) => (t.artist?.trim() || 'Unknown Artist') === selectedGroupValue);
    }
    if (categoryFilter === 'folders' && selectedGroupValue !== 'ALL') {
      return list.filter((t) => (t.folderName?.trim() || 'Library Root') === selectedGroupValue);
    }
    return list;
  }, [libraryPool, categoryFilter, selectedGroupValue, playCounts]);

  // Metadata Manager filtered list
  const metadataTracks = useMemo(() => {
    const q = metaSearch.trim().toLowerCase();
    return libraryPool.filter((t) => {
      if (q && !`${t.title} ${t.artist} ${t.album || ''}`.toLowerCase().includes(q)) return false;
      if (metaFilter === 'missing_meta') {
        return !t.album || !t.genre || !t.releaseDate;
      }
      if (metaFilter === 'missing_art') {
        return !t.artworkUrl;
      }
      return true;
    });
  }, [libraryPool, metaSearch, metaFilter]);

  const openEditor = (track: Track) => {
    setEditingTrack(track);
    setEditDraft({
      title: track.title || '',
      artist: track.artist || '',
      album: track.album || '',
      genre: track.genre || '',
      releaseDate: track.releaseDate || '',
      trackNumber: track.trackNumber ? String(track.trackNumber) : '',
      bpm: track.bpm ? String(track.bpm) : '',
      musicalKey: track.musicalKey || '',
      mood: track.mood || '',
    });
  };

  const saveSingleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrack) return;
    await dbService.saveTrackMetadataOverride(editingTrack.id, {
      title: editDraft.title.trim() || editingTrack.title,
      artist: editDraft.artist.trim() || editingTrack.artist,
      album: editDraft.album.trim() || undefined,
      genre: editDraft.genre.trim() || undefined,
      releaseDate: editDraft.releaseDate.trim() || undefined,
      trackNumber: editDraft.trackNumber ? Number(editDraft.trackNumber) : undefined,
      bpm: editDraft.bpm ? Number(editDraft.bpm) : undefined,
      musicalKey: editDraft.musicalKey.trim() || undefined,
      mood: editDraft.mood.trim() || undefined,
    });
    setEditingTrack(null);
    setMetaNotice('Saved metadata update.');
    setTimeout(() => setMetaNotice(null), 3000);
    await refreshLibraryData();
  };

  const applyBulkEdit = async () => {
    if (selectedIds.size === 0) return;
    const patch: Partial<Track> = {};
    if (bulkDraft.album.trim()) patch.album = bulkDraft.album.trim();
    if (bulkDraft.genre.trim()) patch.genre = bulkDraft.genre.trim();
    if (bulkDraft.releaseDate.trim()) patch.releaseDate = bulkDraft.releaseDate.trim();
    if (bulkDraft.folderName.trim()) patch.folderName = bulkDraft.folderName.trim();
    if (Object.keys(patch).length === 0) return;

    for (const id of selectedIds) {
      await dbService.saveTrackMetadataOverride(id, patch);
    }
    setBulkPreviewConfirm(false);
    setSelectedIds(new Set());
    setBulkDraft({ album: '', genre: '', releaseDate: '', folderName: '' });
    setMetaNotice(`Updated metadata on ${selectedIds.size} selected tracks.`);
    setTimeout(() => setMetaNotice(null), 3500);
    await refreshLibraryData();
  };

  const handleExportMetadata = () => {
    const json = dbService.exportMetadataOverridesJson();
    const blob = new Blob([json], { type: 'application/json' });
    void saveBlobToDevice(
      blob,
      `novamusic-metadata-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  // Duplicates & variants
  const duplicateGroups = useMemo(() => {
    const shaMap = new Map<string, string>();
    localRecords.forEach((r) => {
      if (r.sha256) shaMap.set(r.track.id, r.sha256);
    });
    return findLibraryDuplicates(libraryPool, shaMap);
  }, [libraryPool, localRecords]);

  const variantFilteredTracks = useMemo(() => {
    if (variantFilter === 'ALL') return libraryPool;
    return libraryPool.filter((t) => classifyTrackVariant(t) === variantFilter);
  }, [libraryPool, variantFilter]);

  // Song Recognition handler
  const runRecognizeSong = async (rawInput: string, focusOverride?: 'all' | '90s' | 'lyrics' | 'movie') => {
    const q = rawInput.trim();
    if (!q) return;
    const focus = focusOverride || recognitionFocus;
    let shapedQuery = q;
    if (focus === '90s' && !/\b(19\d{2}|90s|80s|70s|old|classic|original)\b/i.test(q)) {
      shapedQuery = `${q} 90s original`;
    } else if (focus === 'lyrics' && !/^(lyrics?:|line)/i.test(q)) {
      shapedQuery = `lyrics: ${q}`;
    } else if (focus === 'movie' && !/\b(movie|film|soundtrack)\b/i.test(q)) {
      shapedQuery = `${q} movie song`;
    }

    setRecognizing(true);
    setRecognitionResult(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/ai/recognize-audio'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: shapedQuery }),
      });
      const data = await resp.json();
      setRecognitionResult({
        success: Boolean(data?.success),
        error: data?.error,
        confidence: data?.aiDetection?.confidencePercent,
        track: data?.verifiedTrack || null,
        related: Array.isArray(data?.relatedTracks) ? data.relatedTracks : [],
        explanation: data?.aiDetection?.explanation,
        matchedLyricSnippet: data?.aiDetection?.matchedLyricSnippet,
        albumOrMovie: data?.aiDetection?.albumOrMovie,
        releaseYear: data?.aiDetection?.releaseYear,
        detectedFromMode: data?.aiDetection?.detectedFromMode,
      });
    } catch {
      setRecognitionResult({
        success: false,
        error: 'Network error reaching song recognition service.',
      });
    } finally {
      setRecognizing(false);
    }
  };

  const handleRecognizeSong = async (e: React.FormEvent) => {
    e.preventDefault();
    await runRecognizeSong(recognitionQuery);
  };

  const handleVoiceClueInput = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setRecognitionResult({
        success: false,
        error: 'Voice input is not supported in this browser. Type your lyrics or clue above.',
      });
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setIsListeningVoice(true);
      rec.onresult = (ev: any) => {
        const spoken = String(ev?.results?.[0]?.[0]?.transcript || '').trim();
        setIsListeningVoice(false);
        if (spoken) {
          setRecognitionQuery(spoken);
          void runRecognizeSong(spoken);
        }
      };
      rec.onerror = () => {
        setIsListeningVoice(false);
      };
      rec.onend = () => {
        setIsListeningVoice(false);
      };
      rec.start();
    } catch {
      setIsListeningVoice(false);
    }
  };

  // Real DSP audio analysis handlers
  const handleAnalyzeBlob = async (blob: Blob, label: string, fallbackGenre?: string) => {
    setAnalyzingDsp(true);
    setAnalysisError(null);
    setAnalysisLabel(label);
    try {
      const rep = await analyzeAudioBlobWithWebAudio(blob, fallbackGenre);
      setAnalysisReport(rep);
    } catch (err: any) {
      setAnalysisError(err?.message || 'Unable to decode this audio file with browser WebAudio.');
      setAnalysisReport(null);
    } finally {
      setAnalyzingDsp(false);
    }
  };

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Library className="w-6 h-6 text-violet-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Smart Library &amp; Music Intelligence</h2>
          </div>
          <p className="text-xs text-neutral-400">
            Import local audio files, inspect codecs, edit metadata safely, clean duplicates, and analyze real DSP waveforms
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {[
          { id: 'local' as const, label: `Local Music (${localRecords.length})`, icon: FileAudio },
          { id: 'categories' as const, label: 'Smart Categories', icon: Sparkles },
          { id: 'metadata' as const, label: 'Metadata Manager', icon: Tags },
          { id: 'duplicates' as const, label: `Duplicates (${duplicateGroups.length})`, icon: CopyCheck },
          { id: 'intelligence' as const, label: 'Recognition & DSP', icon: Activity },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                active
                  ? 'nm-keep-white bg-violet-600 text-white shadow-md'
                  : 'bg-white/5 text-neutral-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. LOCAL MUSIC IMPORT & CODEC INSPECTOR */}
      {activeSubTab === 'local' && (
        <div className="space-y-5">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleImportFiles(e.dataTransfer.files);
            }}
            className="rounded-3xl bg-gradient-to-br from-violet-950/35 via-slate-900/60 to-cyan-950/25 border border-dashed border-violet-400/35 p-6 text-center space-y-3"
          >
            <Upload className="w-8 h-8 text-cyan-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">Import Local Audio Files or Folders</h3>
              <p className="text-xs text-neutral-400 max-w-xl mx-auto">
                Supports MP3, AAC, M4A, FLAC, WAV, OGG, Opus, ALAC, WMA, and AIFF. Parses ID3v2 tags, embedded cover art, sample rate &amp; lossless headers locally in your browser.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*,.mp3,.aac,.m4a,.flac,.wav,.ogg,.opus,.alac,.wma,.aiff"
                className="hidden"
                onChange={(e) => handleImportFiles(e.target.files)}
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                className="hidden"
                onChange={(e) => handleImportFiles(e.target.files)}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="nm-keep-white nm-btn-accent inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{importing ? 'Inspecting Audio Headers...' : 'Choose Audio Files'}</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => folderInputRef.current?.click()}
                className="nm-btn-glass inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-white cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-cyan-400" />
                <span>Scan Music Folder</span>
              </button>
            </div>
            {importNotice && (
              <p className="text-xs font-semibold text-emerald-400 pt-1">{importNotice}</p>
            )}
          </div>

          {/* Device Codec Support Row */}
          <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-4 space-y-2">
            <div className="text-xs font-bold text-neutral-300">Browser Playback Compatibility</div>
            <div className="flex flex-wrap gap-1.5">
              {codecSupport.map((c) => (
                <span
                  key={c.format}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                    c.browserSupport === 'probably'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : c.browserSupport === 'maybe'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                  }`}
                >
                  {c.format}: {c.browserSupport === 'unsupported' ? 'Not Supported' : c.browserSupport}
                </span>
              ))}
            </div>
          </div>

          {/* Folder Filter + Imported Tracks */}
          {localFolders.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLocalFolderFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  localFolderFilter === 'ALL'
                    ? 'bg-violet-600 text-white'
                    : 'bg-white/5 text-neutral-400 hover:text-white'
                }`}
              >
                All Folders ({localRecords.length})
              </button>
              {localFolders.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLocalFolderFilter(f)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    localFolderFilter === f
                      ? 'bg-violet-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {filteredLocalRecords.length === 0 ? (
            <div className="text-center py-12 rounded-2xl bg-white/[0.02] border border-white/5 text-xs text-neutral-400">
              No local audio files imported yet. Drop MP3, FLAC, WAV, AAC, M4A, or OGG files above to start.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredLocalRecords.map((rec) => {
                const track = dbService.applyMetadataOverride(rec.track);
                const fb = generateDistinctiveArtworkUrl(track.title, track.artist);
                return (
                  <div
                    key={rec.id}
                    onClick={() =>
                      playLocalTrackRecord(
                        rec,
                        filteredLocalRecords.map((r) => r.track)
                      )
                    }
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={getTrackArtwork(track)}
                        alt={track.title}
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = fb;
                        }}
                        className="w-11 h-11 rounded-xl object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-white truncate">{track.title}</h4>
                          {track.audioSpecs?.format && (
                            <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono text-neutral-200 uppercase">
                              {track.audioSpecs.format}
                            </span>
                          )}
                          {track.audioSpecs?.isLossless && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-bold text-emerald-300">
                              Lossless
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-400 truncate">
                          {track.artist} {track.album ? `· ${track.album}` : ''}
                        </p>
                        <p className="text-[10px] text-neutral-500 font-mono">
                          {(rec.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                          {track.audioSpecs?.sampleRateHz ? ` · ${(track.audioSpecs.sampleRateHz / 1000).toFixed(1)} kHz` : ''}
                          {track.audioSpecs?.channels ? ` · ${track.audioSpecs.channels}ch` : ''}
                          {` · ${rec.folderName}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubTab('intelligence');
                          handleAnalyzeBlob(rec.blob, track.title, track.genre);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 text-[11px] font-semibold cursor-pointer"
                      >
                        DSP Analyze
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(track)}
                        className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white cursor-pointer"
                        title="Edit Metadata"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playLocalTrackRecord(
                            rec,
                            filteredLocalRecords.map((r) => r.track)
                          )
                        }
                        className="p-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
                        title="Play"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                      </button>
                      <button
                        type="button"
                        onClick={() => dbService.deleteLocalTrack(rec.id)}
                        className="p-2 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title="Remove local track"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. SMART CATEGORIES */}
      {activeSubTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'most_played' as const, label: 'Most Played' },
              { id: 'least_played' as const, label: 'Least Played' },
              { id: 'never_played' as const, label: 'Never Played' },
              { id: 'recent' as const, label: 'Recently Added' },
              { id: 'genres' as const, label: 'By Genre' },
              { id: 'artists' as const, label: 'By Artist' },
              { id: 'folders' as const, label: 'By Folder' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(c.id);
                  setSelectedGroupValue('ALL');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  categoryFilter === c.id
                    ? 'bg-violet-600 text-white'
                    : 'bg-white/5 text-neutral-400 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {categoryGroups.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedGroupValue('ALL')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  selectedGroupValue === 'ALL'
                    ? 'bg-cyan-600 text-white'
                    : 'bg-white/5 text-neutral-400 hover:text-white'
                }`}
              >
                All ({libraryPool.length})
              </button>
              {categoryGroups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSelectedGroupValue(g)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    selectedGroupValue === g
                      ? 'bg-cyan-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          )}

          {categoryTracks.length === 0 ? (
            <div className="text-center py-12 rounded-2xl bg-white/[0.02] border border-white/5 text-xs text-neutral-400">
              No tracks match this category yet. Play, favorite, or import songs to build your smart library.
            </div>
          ) : (
            <div className="space-y-1.5">
              {categoryTracks.slice(0, 60).map((t) => {
                const plays = playCounts.get(t.id) || 0;
                const fb = generateDistinctiveArtworkUrl(t.title, t.artist);
                return (
                  <div
                    key={t.id}
                    onClick={() => playTrack(t, categoryTracks)}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={getTrackArtwork(t)}
                        alt={t.title}
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = fb;
                        }}
                        className="w-10 h-10 rounded-lg object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{t.title}</p>
                        <p className="text-[11px] text-neutral-400 truncate">
                          {t.artist} {t.genre ? `· ${t.genre}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-neutral-400 shrink-0">
                      {plays} {plays === 1 ? 'play' : 'plays'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. METADATA MANAGER */}
      {activeSubTab === 'metadata' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={metaSearch}
                  onChange={(e) => setMetaSearch(e.target.value)}
                  placeholder="Filter library..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              {[
                { id: 'all' as const, label: 'All Tracks' },
                { id: 'missing_meta' as const, label: 'Missing Album/Genre/Year' },
                { id: 'missing_art' as const, label: 'Missing Artwork' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetaFilter(m.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    metaFilter === m.id
                      ? 'bg-violet-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={metadataImportRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const txt = await f.text();
                    const n = dbService.importMetadataOverridesJson(txt);
                    setMetaNotice(`Imported metadata for ${n} tracks.`);
                    refreshLibraryData();
                  } catch {
                    setMetaNotice('Invalid JSON metadata backup file.');
                  }
                }}
              />
              <button
                type="button"
                onClick={handleExportMetadata}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>Backup JSON</span>
              </button>
              <button
                type="button"
                onClick={() => metadataImportRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-violet-400" />
                <span>Restore JSON</span>
              </button>
            </div>
          </div>

          {metaNotice && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
              {metaNotice}
            </div>
          )}

          {/* Bulk Editor Bar */}
          {selectedIds.size > 0 && (
            <div className="p-4 rounded-2xl bg-violet-950/35 border border-violet-400/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">
                  Bulk Edit ({selectedIds.size} selected)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs text-neutral-400 hover:text-white"
                >
                  Clear selection
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder="Set Album..."
                  value={bulkDraft.album}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, album: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Set Genre..."
                  value={bulkDraft.genre}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, genre: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Set Year (e.g. 2024)..."
                  value={bulkDraft.releaseDate}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, releaseDate: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Set Folder..."
                  value={bulkDraft.folderName}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, folderName: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 text-xs text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                {!bulkPreviewConfirm ? (
                  <button
                    type="button"
                    onClick={() => setBulkPreviewConfirm(true)}
                    className="nm-keep-white px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
                  >
                    Review &amp; Apply Changes
                  </button>
                ) : (
                  <>
                    <span className="text-xs text-amber-300">
                      Confirm saving overrides to {selectedIds.size} tracks?
                    </span>
                    <button
                      type="button"
                      onClick={() => setBulkPreviewConfirm(false)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 text-xs text-neutral-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyBulkEdit}
                      className="nm-keep-white px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                    >
                      Approve &amp; Save
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            {metadataTracks.slice(0, 60).map((t) => {
              const checked = selectedIds.has(t.id);
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = new Set(selectedIds);
                        if (checked) next.delete(t.id);
                        else next.add(t.id);
                        setSelectedIds(next);
                      }}
                      className="accent-violet-500 cursor-pointer"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{t.title}</p>
                      <p className="text-[11px] text-neutral-400 truncate">
                        {t.artist} · {t.album || 'No Album'} · {t.genre || 'No Genre'} · {t.releaseDate || 'No Year'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditor(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-200 cursor-pointer shrink-0"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. DUPLICATES & VERSION CLASSIFIER */}
      {activeSubTab === 'duplicates' && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white">Potential Library Duplicates</h3>
            {duplicateGroups.length === 0 ? (
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2 text-xs text-emerald-300">
                <Check className="w-4 h-4 shrink-0" />
                <span>No duplicate songs or identical file hashes detected across your library.</span>
              </div>
            ) : (
              <div className="space-y-3">
                {duplicateGroups.map((grp) => (
                  <div
                    key={grp.key}
                    className="p-4 rounded-2xl bg-amber-500/5 border border-amber-400/25 space-y-2.5"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <AlertTriangle className="w-4 h-4" />
                      <span>{grp.reason} ({grp.tracks.length} copies)</span>
                    </div>
                    <div className="space-y-1.5">
                      {grp.tracks.map((tr) => (
                        <div
                          key={`${grp.key}-${tr.id}`}
                          className="flex items-center justify-between gap-3 p-2 rounded-xl bg-black/25 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-white">{tr.title}</span>
                            <span className="text-neutral-400"> — {tr.artist}</span>
                            <span className="ml-2 text-[10px] font-mono text-neutral-500">
                              [{tr.primarySource}] {Math.round(tr.durationSeconds || 0)}s
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => playTrack(tr)}
                              className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] text-white cursor-pointer"
                            >
                              Play
                            </button>
                            {tr.isLocalFile && (
                              <button
                                type="button"
                                onClick={() => dbService.deleteLocalTrack(tr.id)}
                                className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-[11px] text-rose-300 cursor-pointer"
                              >
                                Remove Local
                              </button>
                            )}
                            {downloadIds.has(tr.id) && (
                              <button
                                type="button"
                                onClick={() => deleteDownloadedTrack(downloadIds.get(tr.id)!)}
                                className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-[11px] text-rose-300 cursor-pointer"
                              >
                                Remove Download
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white">Version &amp; Variant Classifier</h3>
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'Original', 'Remix', 'Acoustic', 'Live', 'Cover', 'Instrumental', 'Slowed / Reverb'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVariantFilter(v)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    variantFilter === v ? 'bg-violet-600 text-white' : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {variantFilteredTracks.slice(0, 30).map((t) => (
                <div
                  key={t.id}
                  onClick={() => playTrack(t)}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/5 cursor-pointer hover:bg-white/[0.07]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                    <p className="text-[11px] text-neutral-400 truncate">{t.artist}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-violet-500/15 border border-violet-500/30 text-[10px] font-bold text-violet-300 shrink-0">
                    {classifyTrackVariant(t)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. SONG RECOGNITION & REAL AUDIO DSP ANALYSIS */}
      {activeSubTab === 'intelligence' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Song Recognition */}
          <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Mic className="w-4 h-4 text-cyan-400" />
                <span>Song Recognition &amp; Lyric Identification</span>
              </h3>
              <p className="text-xs text-neutral-400">
                Enter partial lyrics, Hinglish lines, 90s movie scenes, or paste a music link to verify the original release.
              </p>
            </div>

            {/* Era & Mode Focus Selector */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all' as const, label: 'All Eras' },
                { id: '90s' as const, label: '80s / 90s Classic' },
                { id: 'lyrics' as const, label: 'Lyric Line' },
                { id: 'movie' as const, label: 'Movie / Scene' },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setRecognitionFocus(mode.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    recognitionFocus === mode.id
                      ? 'bg-cyan-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleRecognizeSong} className="flex gap-2">
              <input
                type="text"
                value={recognitionQuery}
                onChange={(e) => setRecognitionQuery(e.target.value)}
                placeholder={
                  recognitionFocus === '90s'
                    ? "Type 80s/90s song, movie or lyric (e.g. 'tip tip barsa paani')..."
                    : recognitionFocus === 'lyrics'
                    ? "Paste any lyric line (e.g. 'tu safar mera hai tu hi meri manzil')..."
                    : recognitionFocus === 'movie'
                    ? "Describe movie or scene (e.g. 'train station song ddlj')..."
                    : "Type lyrics, 90s classic, or song clue..."
                }
                className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleVoiceClueInput}
                title="Speak lyrics or clue"
                className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                  isListeningVoice
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 animate-pulse'
                    : 'bg-white/5 border-white/10 text-neutral-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={recognizing}
                className="nm-keep-white px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white cursor-pointer shrink-0"
              >
                {recognizing ? 'Matching...' : 'Identify'}
              </button>
            </form>

            {/* Quick Example Clues */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-neutral-500 mr-1">Try:</span>
              {[
                'tu safar mera hai tu hi meri manzil',
                'tip tip barsa paani 90s',
                'pehle nasha',
                'i want it that way',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setRecognitionQuery(sample);
                    void runRecognizeSong(sample, 'all');
                  }}
                  className="px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/10 border border-white/10 text-[10px] text-neutral-300 hover:text-white cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>

            {recognitionResult && (
              <div className="p-4 rounded-2xl bg-black/25 border border-white/10 space-y-3">
                {recognitionResult.success && recognitionResult.track ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-300">
                        Verified Match {recognitionResult.confidence ? `(${recognitionResult.confidence}% match)` : ''}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px] text-neutral-400">
                        {(recognitionResult.albumOrMovie || recognitionResult.track.album) && (
                          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                            {recognitionResult.albumOrMovie || recognitionResult.track.album}
                          </span>
                        )}
                        {recognitionResult.releaseYear && (
                          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono">
                            {recognitionResult.releaseYear}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <img
                        src={getTrackArtwork(recognitionResult.track)}
                        alt={recognitionResult.track.title}
                        className="w-12 h-12 rounded-xl object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">
                          {recognitionResult.track.title}
                        </p>
                        <p className="text-xs text-neutral-400 truncate">
                          {recognitionResult.track.artist}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => playTrack(recognitionResult.track!)}
                        className="nm-keep-white px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
                      >
                        Play
                      </button>
                    </div>

                    {recognitionResult.matchedLyricSnippet && (
                      <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-[11px] text-cyan-200 italic">
                        &ldquo;{recognitionResult.matchedLyricSnippet}&rdquo;
                      </div>
                    )}

                    {recognitionResult.explanation && (
                      <p className="text-[11px] text-neutral-400">{recognitionResult.explanation}</p>
                    )}

                    {recognitionResult.related && recognitionResult.related.length > 0 && (
                      <div className="pt-2 border-t border-white/10 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                          Other Possible Matches
                        </div>
                        <div className="space-y-1">
                          {recognitionResult.related.slice(0, 4).map((rel) => (
                            <div
                              key={rel.id}
                              onClick={() => playTrack(rel)}
                              className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] cursor-pointer transition"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={getTrackArtwork(rel)}
                                  alt={rel.title}
                                  className="w-8 h-8 rounded-lg object-cover bg-neutral-900 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">{rel.title}</p>
                                  <p className="text-[10px] text-neutral-400 truncate">
                                    {rel.artist}
                                    {rel.album ? ` · ${rel.album}` : ''}
                                  </p>
                                </div>
                              </div>
                              <Play className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-amber-300">
                    {recognitionResult.error || 'No confident song match could be verified.'}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Measured DSP vs Metadata Heuristic Analyzer */}
          <div className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-violet-400" />
                <span>Audio DSP Analyzer (BPM, Key &amp; Structure)</span>
              </h3>
              <p className="text-xs text-neutral-400">
                Decode real audio files via WebAudio for measured BPM, musical key, RMS energy &amp; intro/outro timing — cleanly separated from metadata estimates.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                ref={analysisFileRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleAnalyzeBlob(file, file.name);
                }}
              />
              <button
                type="button"
                disabled={analyzingDsp}
                onClick={() => analysisFileRef.current?.click()}
                className="nm-keep-white px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
              >
                {analyzingDsp ? 'Decoding PCM...' : 'Measure Local Audio File (DSP)'}
              </button>

              {libraryPool.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const sample = libraryPool[0];
                    setAnalysisLabel(sample.title);
                    setAnalysisReport(buildMetadataHeuristicAnalysis(sample));
                    setAnalysisError(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
                >
                  Inspect Metadata Estimate ({libraryPool[0].title.slice(0, 18)})
                </button>
              )}
            </div>

            {analysisError && (
              <p className="text-xs text-rose-400">{analysisError}</p>
            )}

            {analysisReport && (
              <div className="p-4 rounded-2xl bg-black/25 border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white truncate">{analysisLabel}</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono ${
                      analysisReport.mode === 'measured_pcm'
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {analysisReport.modeLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-white/[0.03]">
                    <span className="text-[10px] text-neutral-500 block">Estimated BPM</span>
                    <span className="font-bold text-white font-mono">
                      {analysisReport.bpm || '—'} ({analysisReport.tempoCategory})
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/[0.03]">
                    <span className="text-[10px] text-neutral-500 block">Musical Key</span>
                    <span className="font-bold text-white">{analysisReport.musicalKey || 'Unmeasured'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/[0.03]">
                    <span className="text-[10px] text-neutral-500 block">Energy / Mood</span>
                    <span className="font-bold text-white">{analysisReport.energyPercent}% · {analysisReport.mood}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white/[0.03]">
                    <span className="text-[10px] text-neutral-500 block">Vocal Mix</span>
                    <span className="font-bold text-white">{analysisReport.vocalCharacter}</span>
                  </div>
                  {analysisReport.introSeconds !== undefined && (
                    <div className="p-2 rounded-lg bg-white/[0.03]">
                      <span className="text-[10px] text-neutral-500 block">Intro / Outro</span>
                      <span className="font-bold text-white font-mono">
                        {analysisReport.introSeconds}s / {analysisReport.outroStartSeconds ?? '—'}s
                      </span>
                    </div>
                  )}
                  {analysisReport.peakDbfs !== undefined && (
                    <div className="p-2 rounded-lg bg-white/[0.03]">
                      <span className="text-[10px] text-neutral-500 block">Peak / Crest</span>
                      <span className="font-bold text-white font-mono">
                        {analysisReport.peakDbfs} dBFS / {analysisReport.dynamicRangeDb} dB
                      </span>
                    </div>
                  )}
                </div>

                <ul className="text-[11px] text-neutral-400 space-y-0.5 list-disc pl-4">
                  {analysisReport.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Single Track Metadata Edit Modal */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setEditingTrack(null)}
        >
          <form
            onSubmit={saveSingleEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Music className="w-4 h-4 text-violet-400" />
                <span>Edit Track Metadata</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-neutral-400 block mb-1">Title</label>
                <input
                  type="text"
                  value={editDraft.title}
                  onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                  required
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Artist</label>
                <input
                  type="text"
                  value={editDraft.artist}
                  onChange={(e) => setEditDraft((d) => ({ ...d, artist: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                  required
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Album</label>
                <input
                  type="text"
                  value={editDraft.album}
                  onChange={(e) => setEditDraft((d) => ({ ...d, album: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Genre</label>
                <input
                  type="text"
                  value={editDraft.genre}
                  onChange={(e) => setEditDraft((d) => ({ ...d, genre: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Year / Release Date</label>
                <input
                  type="text"
                  value={editDraft.releaseDate}
                  onChange={(e) => setEditDraft((d) => ({ ...d, releaseDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Track #</label>
                <input
                  type="number"
                  value={editDraft.trackNumber}
                  onChange={(e) => setEditDraft((d) => ({ ...d, trackNumber: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">BPM</label>
                <input
                  type="number"
                  value={editDraft.bpm}
                  onChange={(e) => setEditDraft((d) => ({ ...d, bpm: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Musical Key</label>
                <input
                  type="text"
                  value={editDraft.musicalKey}
                  onChange={(e) => setEditDraft((d) => ({ ...d, musicalKey: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="px-4 py-2 rounded-xl bg-white/5 text-xs font-semibold text-neutral-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="nm-keep-white px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
              >
                Save Override
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
