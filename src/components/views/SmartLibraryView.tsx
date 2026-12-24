import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Upload,
  FolderOpen,
  Music,
  Play,
  Trash2,
  Mic,
  Check,
  Download,
  AlertTriangle,
  Search,
  Edit3,
  X,
  ChevronDown,
  ChevronUp,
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

export type SmartLibraryTab = 'local' | 'categories' | 'metadata' | 'duplicates' | 'intelligence';
type SmartCategoryFilter =
  | 'most_played'
  | 'least_played'
  | 'never_played'
  | 'recent'
  | 'genres'
  | 'artists'
  | 'folders';

interface SmartLibraryViewProps {
  tabRequest?: { tab: SmartLibraryTab; nonce: number } | null;
}

export const SmartLibraryView: React.FC<SmartLibraryViewProps> = ({ tabRequest }) => {
  const { playTrack, playLocalTrackRecord, deleteDownloadedTrack } = usePlayer();
  const [activeSubTab, setActiveSubTab] = useState<SmartLibraryTab>('local');
  const [showFormatSupport, setShowFormatSupport] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const [localRecords, setLocalRecords] = useState<LocalTrackRecord[]>([]);
  const [libraryPool, setLibraryPool] = useState<Track[]>([]);
  const [playCounts, setPlayCounts] = useState<Map<string, number>>(new Map());
  const [, setFavoriteIds] = useState<Set<string>>(new Set());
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

  useEffect(() => {
    if (tabRequest) {
      setActiveSubTab(tabRequest.tab);
    }
  }, [tabRequest]);

  const codecSupport = useMemo(() => detectBrowserAudioCompatibility(), []);
  const groupedCodecSupport = useMemo(() => {
    const supported: string[] = [];
    const limited: string[] = [];
    const unsupported: string[] = [];
    codecSupport.forEach((c) => {
      if (c.browserSupport === 'probably') supported.push(c.format);
      else if (c.browserSupport === 'maybe') limited.push(c.format);
      else unsupported.push(c.format);
    });
    return { supported, limited, unsupported };
  }, [codecSupport]);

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
      setAnalysisError(err?.message || 'Unable to decode this audio file.');
      setAnalysisReport(null);
    } finally {
      setAnalyzingDsp(false);
    }
  };

  const tabs: Array<{ id: SmartLibraryTab; label: string; count: number | null }> = [
    { id: 'local', label: 'Local Music', count: localRecords.length > 0 ? localRecords.length : null },
    { id: 'categories', label: 'Smart Categories', count: null },
    { id: 'metadata', label: 'Metadata', count: null },
    { id: 'duplicates', label: 'Duplicates', count: duplicateGroups.length > 0 ? duplicateGroups.length : null },
    { id: 'intelligence', label: 'Identify Song', count: null },
  ];

  const hasBulkDraftValues =
    Boolean(bulkDraft.album.trim()) ||
    Boolean(bulkDraft.genre.trim()) ||
    Boolean(bulkDraft.releaseDate.trim()) ||
    Boolean(bulkDraft.folderName.trim());

  const playableFormatCount =
    groupedCodecSupport.supported.length + groupedCodecSupport.limited.length;

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Library</h1>
        <p className="text-sm text-neutral-400">
          Import local audio, organize tags, spot duplicates, or identify songs.
        </p>
      </div>

      {/* Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="flex items-center gap-1 border-b border-[var(--nm-border)] overflow-x-auto scrollbar-none"
      >
        {tabs.map((tab) => {
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSubTab(tab.id)}
              className={`relative inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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

      {/* 1. LOCAL MUSIC */}
      {activeSubTab === 'local' && (
        <div className="space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isDraggingFiles) setIsDraggingFiles(true);
            }}
            onDragLeave={() => setIsDraggingFiles(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFiles(false);
              handleImportFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl bg-[var(--nm-surface-card)] border border-dashed px-6 py-10 text-center space-y-4 transition-colors ${
              isDraggingFiles
                ? 'border-[var(--nm-accent-primary)] bg-white/[0.04]'
                : 'border-[var(--nm-border-strong)]'
            }`}
          >
            <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-[var(--nm-border)] flex items-center justify-center mx-auto text-neutral-200">
              <Upload className="w-5 h-5" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-base font-bold text-white tracking-tight">
                Import audio files or folders
              </h2>
              <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
                Drop MP3, FLAC, WAV, AAC, M4A, OGG, Opus, or AIFF here. Tags and cover art are read privately on your device.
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
                className="nm-btn-cta inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                <span>{importing ? 'Importing files...' : 'Choose Audio Files'}</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-full bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white whitespace-nowrap transition cursor-pointer disabled:opacity-60"
              >
                <FolderOpen className="w-4 h-4 text-neutral-300" />
                <span>Scan Music Folder</span>
              </button>
            </div>
            {importNotice && (
              <p className="text-xs font-medium text-emerald-400 pt-1">{importNotice}</p>
            )}
          </div>

          {/* Folder Filter */}
          {localFolders.length > 0 && (
            <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
              <button
                type="button"
                onClick={() => setLocalFolderFilter('ALL')}
                className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  localFolderFilter === 'ALL' ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                }`}
              >
                All <span className="opacity-70 ml-0.5">{localRecords.length}</span>
              </button>
              {localFolders.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLocalFolderFilter(f)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    localFolderFilter === f ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {/* Imported Tracks */}
          {localRecords.length > 0 && filteredLocalRecords.length === 0 ? (
            <p className="text-sm text-neutral-400 py-8 text-center">No files in this folder.</p>
          ) : filteredLocalRecords.length > 0 ? (
            <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
              {filteredLocalRecords.map((rec) => {
                const track = dbService.applyMetadataOverride(rec.track);
                const fb = generateDistinctiveArtworkUrl(track.title, track.artist);
                const specParts: string[] = [];
                if (track.audioSpecs?.format) specParts.push(track.audioSpecs.format.toUpperCase());
                specParts.push(`${(rec.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB`);
                if (track.audioSpecs?.sampleRateHz) {
                  specParts.push(`${(track.audioSpecs.sampleRateHz / 1000).toFixed(1)} kHz`);
                }
                if (track.audioSpecs?.channels) specParts.push(`${track.audioSpecs.channels}ch`);
                if (rec.folderName) specParts.push(rec.folderName);

                return (
                  <div
                    key={rec.id}
                    onClick={() =>
                      playLocalTrackRecord(
                        rec,
                        filteredLocalRecords.map((r) => r.track)
                      )
                    }
                    className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <img
                        key={`sl-trk-${track.id}-${getTrackArtwork(track)}`}
                        src={getTrackArtwork(track)}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = fb;
                        }}
                        className="w-11 h-11 rounded-xl object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <h3 className="text-sm font-semibold text-white truncate">{track.title}</h3>
                        <p className="text-xs text-neutral-400 truncate">
                          {track.artist}
                          {track.album ? ` · ${track.album}` : ''}
                        </p>
                        <p className="text-[11px] text-neutral-500 tabular-nums truncate">
                          {track.audioSpecs?.isLossless && (
                            <span className="text-emerald-400 font-medium">Lossless · </span>
                          )}
                          {specParts.join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubTab('intelligence');
                          handleAnalyzeBlob(rec.blob, track.title, track.genre);
                        }}
                        className="hidden sm:inline-flex items-center px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                      >
                        Analyze
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(track)}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                        title="Edit metadata"
                        aria-label={`Edit metadata for ${track.title}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playLocalTrackRecord(
                            rec,
                            filteredLocalRecords.map((r) => r.track)
                          )
                        }
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-neutral-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
                        title="Play"
                        aria-label={`Play ${track.title}`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => dbService.deleteLocalTrack(rec.id)}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                        title="Remove local file"
                        aria-label={`Remove ${track.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Collapsible Supported Audio Formats */}
          <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] overflow-hidden">
            <button
              type="button"
              aria-expanded={showFormatSupport}
              onClick={() => setShowFormatSupport((prev) => !prev)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[48px] text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-xs font-semibold text-neutral-200">Supported audio formats</span>
              <span className="inline-flex items-center gap-2 text-xs text-neutral-400 tabular-nums shrink-0">
                <span>{playableFormatCount} ready on this device</span>
                {showFormatSupport ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>
            {showFormatSupport && (
              <div className="px-4 py-3.5 border-t border-[var(--nm-border)] space-y-2 text-xs">
                {groupedCodecSupport.supported.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-emerald-400 w-24 shrink-0">Supported</span>
                    <span className="text-neutral-300">{groupedCodecSupport.supported.join(' · ')}</span>
                  </div>
                )}
                {groupedCodecSupport.limited.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-amber-400 w-24 shrink-0">Limited</span>
                    <span className="text-neutral-300">{groupedCodecSupport.limited.join(' · ')}</span>
                  </div>
                )}
                {groupedCodecSupport.unsupported.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-neutral-500 w-24 shrink-0">Unsupported</span>
                    <span className="text-neutral-400">{groupedCodecSupport.unsupported.join(' · ')}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. SMART CATEGORIES */}
      {activeSubTab === 'categories' && (
        <div className="space-y-4">
          <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
            {[
              { id: 'most_played' as const, label: 'Most Played' },
              { id: 'least_played' as const, label: 'Least Played' },
              { id: 'never_played' as const, label: 'Never Played' },
              { id: 'recent' as const, label: 'Recently Added' },
              { id: 'genres' as const, label: 'Genre' },
              { id: 'artists' as const, label: 'Artist' },
              { id: 'folders' as const, label: 'Folder' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(c.id);
                  setSelectedGroupValue('ALL');
                }}
                className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  categoryFilter === c.id ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {categoryGroups.length > 0 && (
            <div>
              <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSelectedGroupValue('ALL')}
                  className={`px-2.5 py-1.5 min-h-[34px] rounded-[9px] text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedGroupValue === 'ALL' ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  All <span className="opacity-70 ml-0.5">{libraryPool.length}</span>
                </button>
                {categoryGroups.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setSelectedGroupValue(g)}
                    className={`px-2.5 py-1.5 min-h-[34px] rounded-[9px] text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedGroupValue === g ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          )}

          {categoryTracks.length === 0 ? (
            <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] py-14 px-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-white">No songs in this view yet</p>
              <p className="text-xs text-neutral-400">
                Play, like, or import music to organize it automatically here.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
              {categoryTracks.slice(0, 60).map((t) => {
                const plays = playCounts.get(t.id) || 0;
                const fb = generateDistinctiveArtworkUrl(t.title, t.artist);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => playTrack(t, categoryTracks)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 min-h-[56px] text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        key={`sl-t-${t.id}-${getTrackArtwork(t)}`}
                        src={getTrackArtwork(t)}
                        alt={t.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = fb;
                        }}
                        className="w-10 h-10 rounded-lg object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{t.title}</p>
                        <p className="text-xs text-neutral-400 truncate">
                          {t.artist}
                          {t.genre ? ` · ${t.genre}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-neutral-400 tabular-nums whitespace-nowrap shrink-0">
                      {plays} {plays === 1 ? 'play' : 'plays'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. METADATA */}
      {activeSubTab === 'metadata' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={metaSearch}
                  onChange={(e) => setMetaSearch(e.target.value)}
                  placeholder="Filter tracks..."
                  className="w-full pl-9 pr-8 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
                {metaSearch && (
                  <button
                    type="button"
                    onClick={() => setMetaSearch('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
                {[
                  { id: 'all' as const, label: 'All' },
                  { id: 'missing_meta' as const, label: 'Missing tags' },
                  { id: 'missing_art' as const, label: 'Missing art' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetaFilter(m.id)}
                    className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      metaFilter === m.id ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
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
                    setMetaNotice('Invalid metadata backup file.');
                  }
                }}
              />
              <button
                type="button"
                onClick={handleExportMetadata}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white whitespace-nowrap transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup</span>
              </button>
              <button
                type="button"
                onClick={() => metadataImportRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white whitespace-nowrap transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore</span>
              </button>
            </div>
          </div>

          {metaNotice && (
            <p className="text-xs font-medium text-emerald-400">{metaNotice}</p>
          )}

          {/* Bulk Editor Bar */}
          {selectedIds.size > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border-strong)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white tabular-nums">
                  Bulk edit · {selectedIds.size} selected
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setBulkPreviewConfirm(false);
                  }}
                  className="text-xs text-neutral-400 hover:text-white transition cursor-pointer"
                >
                  Clear selection
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder="Album"
                  value={bulkDraft.album}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, album: e.target.value }))}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
                <input
                  type="text"
                  placeholder="Genre"
                  value={bulkDraft.genre}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, genre: e.target.value }))}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
                <input
                  type="text"
                  placeholder="Year (e.g. 2024)"
                  value={bulkDraft.releaseDate}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, releaseDate: e.target.value }))}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
                <input
                  type="text"
                  placeholder="Folder"
                  value={bulkDraft.folderName}
                  onChange={(e) => setBulkDraft((d) => ({ ...d, folderName: e.target.value }))}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!bulkPreviewConfirm ? (
                  <button
                    type="button"
                    disabled={!hasBulkDraftValues}
                    onClick={() => setBulkPreviewConfirm(true)}
                    className="nm-btn-cta px-4 py-2 min-h-[38px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    Review &amp; Apply
                  </button>
                ) : (
                  <>
                    <span className="text-xs text-amber-400">
                      Save changes to {selectedIds.size} tracks?
                    </span>
                    <button
                      type="button"
                      onClick={() => setBulkPreviewConfirm(false)}
                      className="px-3 py-2 min-h-[38px] rounded-full bg-white/6 hover:bg-white/12 text-xs font-semibold text-neutral-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyBulkEdit}
                      className="nm-btn-cta px-4 py-2 min-h-[38px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer"
                    >
                      Confirm &amp; Save
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {metadataTracks.length === 0 ? (
            <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] py-14 px-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-white">No tracks to edit</p>
              <p className="text-xs text-neutral-400">
                {libraryPool.length === 0
                  ? 'Import local files, like songs, or play tracks to edit their tags here.'
                  : 'Try a different filter or search phrase.'}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
              {metadataTracks.slice(0, 60).map((t) => {
                const checked = selectedIds.has(t.id);
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.03] transition-colors"
                  >
                    <label className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (checked) next.delete(t.id);
                          else next.add(t.id);
                          setSelectedIds(next);
                        }}
                        className="w-4 h-4 rounded accent-[var(--nm-accent-primary)] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{t.title}</p>
                        <p className="text-xs text-neutral-400 truncate">
                          {[t.artist, t.album || 'No album', t.genre || 'No genre', t.releaseDate || 'No year'].join(' · ')}
                        </p>
                      </div>
                    </label>

                    <button
                      type="button"
                      onClick={() => openEditor(t)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-white/6 hover:bg-white/12 text-xs font-semibold text-neutral-200 hover:text-white transition cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. DUPLICATES & VERSION CLASSIFIER */}
      {activeSubTab === 'duplicates' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-base font-bold text-white tracking-tight">Potential duplicates</h2>
            {duplicateGroups.length === 0 ? (
              <div className="px-4 py-4 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] flex items-center gap-2.5 text-sm text-neutral-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>No duplicate songs found in your library.</span>
              </div>
            ) : (
              <div className="space-y-3">
                {duplicateGroups.map((grp) => (
                  <div
                    key={grp.key}
                    className="rounded-2xl bg-[var(--nm-surface-card)] border border-amber-500/25 overflow-hidden"
                  >
                    <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--nm-border)] text-xs font-semibold text-amber-400">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span className="tabular-nums">
                        {grp.reason} · {grp.tracks.length} copies
                      </span>
                    </div>
                    <div className="divide-y divide-white/[0.06]">
                      {grp.tracks.map((tr) => (
                        <div
                          key={`${grp.key}-${tr.id}`}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">{tr.title}</p>
                            <p className="text-xs text-neutral-400 tabular-nums truncate">
                              {tr.artist} · {tr.primarySource} · {Math.round(tr.durationSeconds || 0)}s
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => playTrack(tr)}
                              className="px-3 py-1.5 min-h-[36px] rounded-lg bg-white/6 hover:bg-white/12 text-xs font-semibold text-neutral-200 hover:text-white transition cursor-pointer"
                            >
                              Play
                            </button>
                            {tr.isLocalFile && (
                              <button
                                type="button"
                                onClick={() => dbService.deleteLocalTrack(tr.id)}
                                className="px-3 py-1.5 min-h-[36px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-400 transition cursor-pointer"
                              >
                                Remove Local
                              </button>
                            )}
                            {downloadIds.has(tr.id) && (
                              <button
                                type="button"
                                onClick={() => deleteDownloadedTrack(downloadIds.get(tr.id)!)}
                                className="px-3 py-1.5 min-h-[36px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-400 transition cursor-pointer"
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
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-white tracking-tight">Version classifier</h2>
            <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
              {(['ALL', 'Original', 'Remix', 'Acoustic', 'Live', 'Cover', 'Instrumental', 'Slowed / Reverb'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVariantFilter(v)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    variantFilter === v ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {v === 'ALL' ? 'All' : v}
                </button>
              ))}
            </div>

            {variantFilteredTracks.length === 0 ? (
              <p className="text-sm text-neutral-400 py-8 text-center rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)]">
                No tracks match this version filter yet.
              </p>
            ) : (
              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] grid grid-cols-1 sm:grid-cols-2 overflow-hidden">
                {variantFilteredTracks.slice(0, 30).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => playTrack(t)}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[0.04] transition-colors cursor-pointer border-t border-[var(--nm-border)] first:border-t-0 sm:[&:nth-child(2)]:border-t-0 sm:odd:border-r sm:[&:last-child:nth-child(odd)]:col-span-2 sm:[&:last-child:nth-child(odd)]:border-r-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{t.title}</p>
                      <p className="text-xs text-neutral-400 truncate">{t.artist}</p>
                    </div>
                    <span className="text-xs font-medium text-neutral-400 whitespace-nowrap shrink-0">
                      {classifyTrackVariant(t)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 5. IDENTIFY SONG & AUDIO ANALYZER */}
      {activeSubTab === 'intelligence' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Song Recognition */}
          <div className="p-5 sm:p-6 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white tracking-tight">Song recognition</h2>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Enter partial lyrics, Hinglish lines, movie scenes, or paste a music link to find the original release.
              </p>
            </div>

            <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
              {[
                { id: 'all' as const, label: 'All Eras' },
                { id: '90s' as const, label: '80s / 90s' },
                { id: 'lyrics' as const, label: 'Lyric Line' },
                { id: 'movie' as const, label: 'Movie / Scene' },
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setRecognitionFocus(mode.id)}
                  className={`px-3 py-1.5 min-h-[34px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    recognitionFocus === mode.id ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleRecognizeSong} className="flex items-center gap-2">
              <input
                type="text"
                value={recognitionQuery}
                onChange={(e) => setRecognitionQuery(e.target.value)}
                placeholder={
                  recognitionFocus === '90s'
                    ? "80s/90s song, movie, or lyric..."
                    : recognitionFocus === 'lyrics'
                    ? "Paste any lyric line..."
                    : recognitionFocus === 'movie'
                    ? "Describe a movie or scene..."
                    : "Type lyrics, classic title, or clue..."
                }
                className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-xs sm:text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)]"
              />
              <button
                type="button"
                onClick={handleVoiceClueInput}
                title="Speak lyrics or clue"
                aria-label="Speak lyrics or clue"
                className={`inline-flex items-center justify-center w-11 h-11 rounded-xl border transition cursor-pointer shrink-0 ${
                  isListeningVoice
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-400'
                    : 'bg-white/[0.05] border-[var(--nm-border)] text-neutral-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={recognizing}
                className="nm-btn-cta px-4 py-2.5 min-h-[44px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-60"
              >
                {recognizing ? 'Matching...' : 'Identify'}
              </button>
            </form>

            {/* Plain Inline Example Links */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-neutral-400">
              <span className="text-neutral-500">Try:</span>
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
                  className="hover:text-white underline decoration-current/30 hover:decoration-current/70 underline-offset-4 transition cursor-pointer text-left"
                >
                  {sample}
                </button>
              ))}
            </div>

            {recognitionResult && (
              <div className="pt-4 border-t border-[var(--nm-border)] space-y-3.5">
                {recognitionResult.success && recognitionResult.track ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-400 tabular-nums">
                        Match{recognitionResult.confidence ? ` · ${recognitionResult.confidence}%` : ''}
                      </span>
                      <span className="text-neutral-400 tabular-nums">
                        {[
                          recognitionResult.albumOrMovie || recognitionResult.track.album,
                          recognitionResult.releaseYear,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <img
                        key={`sl-rec-${recognitionResult.track.id}-${getTrackArtwork(recognitionResult.track)}`}
                        src={getTrackArtwork(recognitionResult.track)}
                        alt={recognitionResult.track.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-xl object-cover bg-neutral-900 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">
                          {recognitionResult.track.title}
                        </p>
                        <p className="text-xs text-neutral-400 truncate mt-0.5">
                          {recognitionResult.track.artist}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => playTrack(recognitionResult.track!)}
                        className="nm-btn-cta inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
                      </button>
                    </div>

                    {recognitionResult.matchedLyricSnippet && (
                      <p className="text-xs text-neutral-300 italic leading-relaxed">
                        &ldquo;{recognitionResult.matchedLyricSnippet}&rdquo;
                      </p>
                    )}

                    {recognitionResult.explanation && (
                      <p className="text-xs text-neutral-400 leading-relaxed">
                        {recognitionResult.explanation}
                      </p>
                    )}

                    {recognitionResult.related && recognitionResult.related.length > 0 && (
                      <div className="pt-3 border-t border-[var(--nm-border)] space-y-2">
                        <div className="text-xs font-semibold text-neutral-300">
                          Other possible matches
                        </div>
                        <div className="divide-y divide-white/[0.06]">
                          {recognitionResult.related.slice(0, 4).map((rel) => (
                            <button
                              key={rel.id}
                              type="button"
                              onClick={() => playTrack(rel)}
                              className="w-full flex items-center justify-between gap-2.5 py-2 text-left hover:bg-white/[0.04] rounded-lg px-1.5 -mx-1.5 transition cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  key={`sl-rel-${rel.id}-${getTrackArtwork(rel)}`}
                                  src={getTrackArtwork(rel)}
                                  alt={rel.title}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-lg object-cover bg-neutral-900 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">{rel.title}</p>
                                  <p className="text-[11px] text-neutral-400 truncate">
                                    {rel.artist}
                                    {rel.album ? ` · ${rel.album}` : ''}
                                  </p>
                                </div>
                              </div>
                              <Play className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-amber-400">
                    {recognitionResult.error || 'No confident song match could be found.'}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Audio Analyzer */}
          <div className="p-5 sm:p-6 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white tracking-tight">Audio analyzer</h2>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Measure tempo, key, and energy for local audio files directly on your device.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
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
                className="nm-btn-cta px-4 py-2.5 min-h-[44px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {analyzingDsp ? 'Analyzing...' : 'Analyze Local File'}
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
                  className="px-4 py-2.5 min-h-[44px] rounded-full bg-white/6 hover:bg-white/12 border border-white/10 text-xs font-semibold text-neutral-200 hover:text-white transition cursor-pointer"
                >
                  Estimate from {libraryPool[0].title.slice(0, 18)}
                </button>
              )}
            </div>

            {analysisError && (
              <p className="text-xs text-rose-400">{analysisError}</p>
            )}

            {analysisReport && (
              <div className="pt-4 border-t border-[var(--nm-border)] space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-white truncate">{analysisLabel}</span>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      analysisReport.mode === 'measured_pcm' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {analysisReport.modeLabel}
                  </span>
                </div>

                <dl className="grid grid-cols-2 border-y border-[var(--nm-border)] text-xs">
                  <div className="py-2.5 pr-3">
                    <dt className="text-neutral-400">Tempo</dt>
                    <dd className="font-semibold text-white tabular-nums mt-0.5">
                      {analysisReport.bpm ? `${analysisReport.bpm} BPM` : '—'} · {analysisReport.tempoCategory}
                    </dd>
                  </div>
                  <div className="py-2.5 pl-3 border-l border-[var(--nm-border)]">
                    <dt className="text-neutral-400">Key</dt>
                    <dd className="font-semibold text-white mt-0.5">
                      {analysisReport.musicalKey || 'Unmeasured'}
                    </dd>
                  </div>
                  <div className="py-2.5 pr-3 border-t border-[var(--nm-border)]">
                    <dt className="text-neutral-400">Energy &amp; mood</dt>
                    <dd className="font-semibold text-white tabular-nums mt-0.5">
                      {analysisReport.energyPercent}% · {analysisReport.mood}
                    </dd>
                  </div>
                  <div className="py-2.5 pl-3 border-t border-l border-[var(--nm-border)]">
                    <dt className="text-neutral-400">Vocal mix</dt>
                    <dd className="font-semibold text-white mt-0.5">{analysisReport.vocalCharacter}</dd>
                  </div>
                  {analysisReport.introSeconds !== undefined && (
                    <div className="py-2.5 pr-3 border-t border-[var(--nm-border)]">
                      <dt className="text-neutral-400">Intro / outro</dt>
                      <dd className="font-semibold text-white tabular-nums mt-0.5">
                        {analysisReport.introSeconds}s / {analysisReport.outroStartSeconds ?? '—'}s
                      </dd>
                    </div>
                  )}
                  {analysisReport.peakDbfs !== undefined && (
                    <div className="py-2.5 pl-3 border-t border-l border-[var(--nm-border)]">
                      <dt className="text-neutral-400">Peak / range</dt>
                      <dd className="font-semibold text-white tabular-nums mt-0.5">
                        {analysisReport.peakDbfs} dBFS / {analysisReport.dynamicRangeDb} dB
                      </dd>
                    </div>
                  )}
                </dl>

                {analysisReport.notes.length > 0 && (
                  <ul className="text-xs text-neutral-400 space-y-1 list-disc pl-4">
                    {analysisReport.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Single Track Metadata Edit Modal */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 nm-backdrop-enter p-4"
          onClick={() => setEditingTrack(null)}
        >
          <form
            onSubmit={saveSingleEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-5 sm:p-6 shadow-2xl space-y-5 nm-modal-enter"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Music className="w-4 h-4 text-neutral-400 shrink-0" />
                <h2 className="text-base font-bold text-white truncate">Edit metadata</h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                aria-label="Close modal"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Title</label>
                <input
                  type="text"
                  value={editDraft.title}
                  onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                  required
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Artist</label>
                <input
                  type="text"
                  value={editDraft.artist}
                  onChange={(e) => setEditDraft((d) => ({ ...d, artist: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                  required
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Album</label>
                <input
                  type="text"
                  value={editDraft.album}
                  onChange={(e) => setEditDraft((d) => ({ ...d, album: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Genre</label>
                <input
                  type="text"
                  value={editDraft.genre}
                  onChange={(e) => setEditDraft((d) => ({ ...d, genre: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Year</label>
                <input
                  type="text"
                  value={editDraft.releaseDate}
                  onChange={(e) => setEditDraft((d) => ({ ...d, releaseDate: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Track number</label>
                <input
                  type="number"
                  value={editDraft.trackNumber}
                  onChange={(e) => setEditDraft((d) => ({ ...d, trackNumber: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">BPM</label>
                <input
                  type="number"
                  value={editDraft.bpm}
                  onChange={(e) => setEditDraft((d) => ({ ...d, bpm: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
              <div>
                <label className="text-neutral-400 font-medium block mb-1.5">Musical key</label>
                <input
                  type="text"
                  value={editDraft.musicalKey}
                  onChange={(e) => setEditDraft((d) => ({ ...d, musicalKey: e.target.value }))}
                  className="w-full px-3 py-2 min-h-[40px] rounded-xl bg-white/[0.05] border border-[var(--nm-border)] text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="px-4 py-2 min-h-[40px] rounded-full bg-white/6 hover:bg-white/12 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="nm-btn-cta px-5 py-2 min-h-[40px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
