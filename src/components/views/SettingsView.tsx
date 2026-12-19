import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  X,
  HardDrive,
  Trash2,
  SlidersHorizontal,
  Waves,
  Palette,
  Check,
  RotateCcw,
  Server,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Hand,
  Gauge,
  FolderKanban,
  Tags,
  ListMusic,
  Bell,
  DownloadCloud,
  Layout,
  Activity,
  Info,
  Download,
  Upload,
  CopyCheck,
  Mic,
  BarChart3,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_APK_API_BASE,
  getApiBaseUrl,
  getCustomApiBaseUrl,
  isNativeMobileRuntime,
  normalizeBaseUrl,
  resetRemoteBackendStatus,
  setCustomApiBaseUrl,
} from '../../utils/apiBase';
import { saveBlobToDevice } from '../../utils/nativeSaveFile';
import { dbService } from '../../services/storage/indexedDbService';
import { PWAInstallButton } from '../layout/PWAInstallButton';
import { usePlayer } from '../../services/player/playerContext';
import { EQ_PRESETS, EqPresetId } from '../../services/player/audioEqualizerEngine';
import {
  DEFAULT_ENABLED_CROSSFADE_SECONDS,
  MAX_CROSSFADE_SECONDS,
} from '../../services/player/crossfadeUtils';
import {
  COLOR_PLATES,
  COLOR_PLATE_EVENT,
  ColorPlate,
  ColorPlateId,
  DEFAULT_COLOR_PLATE_ID,
  applyColorPlate,
  getStoredColorPlateId,
} from '../../services/theme/colorPlates';
import { usePlayerCustomization } from '../../hooks/usePlayerCustomization';
import {
  PLAYER_LAYOUTS,
  PERFORMANCE_PROFILES,
  PerformanceProfileId,
  ArtworkDisplayStyle,
  SeekBarStyle,
  ButtonShapeStyle,
  DEFAULT_CUSTOMIZATION,
  GestureConfig,
} from '../../services/player/playerCustomization';
import {
  VISUALIZER_MODES,
  DEFAULT_VISUALIZER_CONFIG,
  VisualizerColorSource,
  VisualizerPerformanceTier,
} from '../../services/player/visualizerConfig';
import { PlayerLayoutId } from '../../services/player/playbackMemory';
import { ActiveNavTab } from '../layout/Sidebar';
import type { SmartLibraryTab } from './SmartLibraryView';
import { TrackAudioSpecsModal } from '../player/TrackAudioSpecsModal';
import { LyricAnimationPicker } from '../settings/LyricAnimationPicker';
import { getTrackArtwork } from '../../utils/artworkHelper';

interface SettingsViewProps {
  onNavigate?: (tab: ActiveNavTab) => void;
  onOpenLibraryTab?: (tab: SmartLibraryTab) => void;
}

type SettingsCategoryId =
  | 'sec-appearance'
  | 'sec-player-ui'
  | 'sec-lyrics'
  | 'sec-audio'
  | 'sec-playback'
  | 'sec-visualizers'
  | 'sec-gestures'
  | 'sec-library'
  | 'sec-storage'
  | 'sec-performance'
  | 'sec-general';

const SETTINGS_CATEGORIES: Array<{
  id: SettingsCategoryId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
}> = [
  {
    id: 'sec-appearance',
    label: 'Appearance',
    icon: Palette,
    keywords: 'appearance theme color plate dark light amoled pure black palette canvas',
  },
  {
    id: 'sec-player-ui',
    label: 'Player & Layout',
    icon: Layout,
    keywords: 'player interface layout vinyl classic minimal 3d fullscreen glass artwork seek bar button shape parallax aura neon particle codec badge export import',
  },
  {
    id: 'sec-lyrics',
    label: 'Lyrics',
    icon: Sparkles,
    keywords: 'lyrics lyrical animation kinetic glow glitch 3d wave cinema bounce fade karaoke sync motion effects',
  },
  {
    id: 'sec-audio',
    label: 'Audio & EQ',
    icon: SlidersHorizontal,
    keywords: 'equalizer eq preset bass treble audio engine quality normalization loudness mono downmix virtual surround bitrate 320 160 track info specs',
  },
  {
    id: 'sec-playback',
    label: 'Playback',
    icon: Waves,
    keywords: 'playback gapless shuffle smart random speed rate crossfade transition',
  },
  {
    id: 'sec-visualizers',
    label: 'Visualizers',
    icon: Activity,
    keywords: 'visualizer spectrum waveform bars sensitivity speed particle density color source render tier pause inactive',
  },
  {
    id: 'sec-gestures',
    label: 'Gestures',
    icon: Hand,
    keywords: 'gestures swipe skip queue minimize double tap like seek step volume brightness',
  },
  {
    id: 'sec-library',
    label: 'Library & Tools',
    icon: FolderKanban,
    keywords: 'library local music recognition identify lyrics metadata tags duplicates variants smart playlists folders',
  },
  {
    id: 'sec-storage',
    label: 'Storage & Privacy',
    icon: HardDrive,
    keywords: 'storage offline downloads privacy backup export json reset clear database analytics',
  },
  {
    id: 'sec-performance',
    label: 'Performance',
    icon: Gauge,
    keywords: 'performance battery saver balanced high visual experience fps blur',
  },
  {
    id: 'sec-general',
    label: 'General',
    icon: Smartphone,
    keywords: 'general app install pwa media session lock screen bluetooth server endpoint android',
  },
];

const ARTWORK_LABELS: Record<ArtworkDisplayStyle, string> = {
  square: 'Square',
  rounded: 'Rounded',
  circle: 'Circle',
  vinyl: 'Vinyl',
  card3d: '3D Card',
};

const SEEK_LABELS: Record<SeekBarStyle, string> = {
  wave: 'Wave',
  waveform: 'Waveform',
  neon_bar: 'Neon',
  minimal: 'Minimal',
};

const LayoutWireframe: React.FC<{ id: PlayerLayoutId }> = ({ id }) => {
  switch (id) {
    case 'vinyl':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex items-center justify-center gap-3 px-3 overflow-hidden relative">
          <div className="w-9 h-9 rounded-full bg-neutral-900 border border-white/25 flex items-center justify-center relative">
            <div className="w-5 h-5 rounded-full border border-white/15 flex items-center justify-center">
              <div className="w-2.5 h-2.5 rounded-full bg-[var(--nm-accent-primary)]" />
            </div>
          </div>
          <div className="space-y-1.5 flex-1 max-w-[60px]">
            <div className="h-1.5 w-full rounded-full bg-white/40" />
            <div className="h-1 w-2/3 rounded-full bg-white/20" />
            <div className="h-1 w-full rounded-full bg-[var(--nm-accent-primary)]/70 mt-2" />
          </div>
        </div>
      );
    case 'visualizer_focused':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex flex-col items-center justify-end px-4 pb-2.5 gap-1.5 overflow-hidden">
          <div className="flex items-end gap-1 h-7">
            <span className="w-1.5 h-3 rounded-t bg-[var(--nm-accent-primary)]/60" />
            <span className="w-1.5 h-5 rounded-t bg-[var(--nm-accent-primary)]/80" />
            <span className="w-1.5 h-7 rounded-t bg-[var(--nm-accent-primary)]" />
            <span className="w-1.5 h-4 rounded-t bg-[var(--nm-accent-secondary)]/85" />
            <span className="w-1.5 h-6 rounded-t bg-[var(--nm-accent-primary)]/90" />
            <span className="w-1.5 h-3 rounded-t bg-[var(--nm-accent-primary)]/55" />
          </div>
          <div className="h-1 w-16 rounded-full bg-white/25" />
        </div>
      );
    case 'compact':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex items-center gap-2.5 px-3 overflow-hidden">
          <div className="w-8 h-8 rounded-md bg-white/18 shrink-0" />
          <div className="flex-1 space-y-1.5">
            <div className="h-1.5 w-3/4 rounded-full bg-white/40" />
            <div className="h-1 w-1/2 rounded-full bg-white/20" />
            <div className="h-1 w-full rounded-full bg-[var(--nm-accent-primary)]/70" />
          </div>
        </div>
      );
    case 'artwork_focused':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex flex-col items-center justify-center gap-1.5 px-3 overflow-hidden">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--nm-accent-primary)]/55 to-white/20 border border-white/20" />
          <div className="h-1 w-12 rounded-full bg-white/25" />
        </div>
      );
    case 'amoled':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-black border border-white/15 flex flex-col items-center justify-center gap-1.5 px-3 overflow-hidden">
          <div className="w-6 h-6 rounded-md bg-neutral-900 border border-white/25" />
          <div className="h-1 w-14 rounded-full bg-white/75" />
          <div className="h-1 w-10 rounded-full bg-[var(--nm-accent-primary)]" />
        </div>
      );
    case 'glass':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-gradient-to-br from-[var(--nm-accent-primary)]/35 via-[#14172a] to-[var(--nm-accent-secondary)]/25 border border-white/15 flex items-center justify-center p-2 overflow-hidden">
          <div className="w-full h-full rounded-md bg-white/12 border border-white/20 flex items-center gap-2 px-2">
            <div className="w-6 h-6 rounded bg-white/25 shrink-0" />
            <div className="flex-1 space-y-1">
              <div className="h-1.5 w-2/3 rounded-full bg-white/50" />
              <div className="h-1 w-full rounded-full bg-white/25" />
            </div>
          </div>
        </div>
      );
    case 'fullscreen':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-gradient-to-t from-black/80 via-[var(--nm-accent-primary)]/35 to-[var(--nm-accent-secondary)]/30 border border-white/15 flex flex-col justify-end p-2 gap-1 overflow-hidden">
          <div className="h-1.5 w-1/2 rounded-full bg-white/60" />
          <div className="h-1 w-full rounded-full bg-white/25 overflow-hidden">
            <div className="h-full w-1/2 bg-white" />
          </div>
        </div>
      );
    case 'minimal':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex flex-col items-center justify-center gap-2 px-4 overflow-hidden">
          <div className="w-6 h-6 rounded-md bg-white/20" />
          <div className="h-0.5 w-14 rounded-full bg-white/30" />
        </div>
      );
    case 'premium':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex flex-col items-center justify-center gap-1.5 px-3 overflow-hidden relative">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-[var(--nm-accent-primary)]/60 to-white/25 border border-white/25 -rotate-6 shadow-md" />
          <div className="h-1 w-14 rounded-full bg-[var(--nm-accent-primary)]/70" />
        </div>
      );
    case 'custom':
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-dashed border-white/25 flex items-center justify-center gap-1.5 px-3 overflow-hidden">
          <div className="w-6 h-8 rounded border border-dashed border-white/30 bg-white/5" />
          <div className="flex flex-col gap-1.5">
            <div className="w-10 h-3 rounded border border-dashed border-[var(--nm-accent-primary)]/60 bg-[var(--nm-accent-primary)]/10" />
            <div className="w-10 h-3 rounded border border-dashed border-white/25 bg-white/5" />
          </div>
        </div>
      );
    default:
      return (
        <div className="nm-keep-dark h-14 w-full rounded-lg bg-[#0d0f1a] border border-white/10 flex flex-col items-center justify-center gap-1.5 px-3 overflow-hidden">
          <div className="w-6 h-6 rounded-md bg-white/25 border border-white/15" />
          <div className="h-1 w-16 rounded-full bg-white/20 overflow-hidden">
            <div className="h-full w-2/5 bg-[var(--nm-accent-primary)]" />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
            <span className="w-2.5 h-2.5 rounded-full bg-white/75" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
          </div>
        </div>
      );
  }
};

const SwitchButton: React.FC<{
  checked: boolean;
  label: string;
  onToggle: () => void;
}> = ({ checked, label, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onToggle}
    className="nm-switch relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nm-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--nm-surface-card)] cursor-pointer"
  >
    <span
      className={`nm-keep-white pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  onNavigate,
  onOpenLibraryTab,
}) => {
  const {
    currentTrack,
    activeSource,
    eqEnabled,
    setEqEnabled,
    eqPreset,
    applyEqPreset,
    eqNormalization,
    setEqNormalization,
    eqMonoMode,
    setEqMonoMode,
    eqVirtualSurround,
    setEqVirtualSurround,
    setShowEqualizerModal,
    crossfadeSeconds,
    setCrossfadeSeconds,
    gaplessPlayback,
    setGaplessPlayback,
    shuffleMode,
    setShuffleMode,
    playbackSpeed,
    setPlaybackSpeed,
  } = usePlayer();

  const {
    customization,
    updateCustomization,
    setPerformanceProfile: selectPerformanceProfile,
    visualizerConfig,
    updateVisualizerConfig,
  } = usePlayerCustomization();

  const [settingsSearch, setSettingsSearch] = useState('');
  const [activeSection, setActiveSection] = useState<SettingsCategoryId>('sec-appearance');
  const [lastActiveCrossfade, setLastActiveCrossfade] = useState<number>(
    crossfadeSeconds > 0 ? crossfadeSeconds : DEFAULT_ENABLED_CROSSFADE_SECONDS
  );
  const [storageInfo, setStorageInfo] = useState<{ usedBytes: number; quotaBytes: number }>({
    usedBytes: 0,
    quotaBytes: 0,
  });
  const [downloadsCount, setDownloadsCount] = useState(0);
  const [localTracksCount, setLocalTracksCount] = useState(0);
  const [activePlateId, setActivePlateId] = useState<ColorPlateId>(() => getStoredColorPlateId());
  const [plateModeFilter, setPlateModeFilter] = useState<'all' | 'dark' | 'light'>('all');
  const [showAllPlates, setShowAllPlates] = useState(false);
  const [showAllVisualizers, setShowAllVisualizers] = useState(false);

  const [audioQuality, setAudioQuality] = useState<'320' | '160'>(() => {
    try {
      const saved =
        typeof window !== 'undefined' ? window.localStorage?.getItem('novamusic_audio_quality') : null;
      return saved === '160' ? '160' : '320';
    } catch {
      return '320';
    }
  });
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [showTrackSpecsModal, setShowTrackSpecsModal] = useState(false);
  const studioImportRef = useRef<HTMLInputElement | null>(null);
  const isNativeMobile = isNativeMobileRuntime();
  const [serverUrlInput, setServerUrlInput] = useState<string>(
    () => getCustomApiBaseUrl() || getApiBaseUrl() || DEFAULT_APK_API_BASE
  );
  const [serverNotice, setServerNotice] = useState<string | null>(null);
  const [serverTestResult, setServerTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingServer, setTestingServer] = useState(false);

  const normalizedSearch = settingsSearch.trim().toLowerCase();

  const matchingSectionIds = useMemo(() => {
    if (!normalizedSearch) return new Set<SettingsCategoryId>(SETTINGS_CATEGORIES.map((c) => c.id));
    const tokens = normalizedSearch.split(/\s+/).filter(Boolean);
    return new Set<SettingsCategoryId>(
      SETTINGS_CATEGORIES.filter((cat) => {
        const hay = `${cat.label.toLowerCase()} ${cat.keywords}`;
        return tokens.every((t) => hay.includes(t));
      }).map((c) => c.id)
    );
  }, [normalizedSearch]);

  const showSec = (id: SettingsCategoryId) => matchingSectionIds.has(id);

  // Scroll-spy against the main scroll region
  useEffect(() => {
    if (normalizedSearch) return;
    const scrollRoot = document.querySelector('.nm-scroll-region');
    if (!scrollRoot || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveSection(visible[0].target.id as SettingsCategoryId);
        }
      },
      {
        root: scrollRoot,
        rootMargin: '-12% 0px -65% 0px',
        threshold: 0,
      }
    );

    SETTINGS_CATEGORIES.forEach((cat) => {
      const el = document.getElementById(cat.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [normalizedSearch]);

  const handleTestServerConnection = async () => {
    const clean = normalizeBaseUrl(serverUrlInput) || DEFAULT_APK_API_BASE;
    setTestingServer(true);
    setServerTestResult(null);
    resetRemoteBackendStatus();
    const started = performance.now();
    try {
      const resp = await fetch(`${clean}/api/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
      const elapsed = Math.round(performance.now() - started);
      if (resp.ok) {
        const mode = resp.headers.get('x-novamusic-mode');
        setServerTestResult({
          ok: true,
          message:
            mode === 'apk-standalone'
              ? `Remote endpoint unreachable — Built-in APK Standalone Engine active (${elapsed} ms).`
              : `Connected (${resp.status}) in ${elapsed} ms.`,
        });
      } else {
        setServerTestResult({
          ok: false,
          message: `Server returned HTTP ${resp.status}. Built-in APK Standalone Engine remains active.`,
        });
      }
    } catch (err: any) {
      setServerTestResult({
        ok: false,
        message: err?.message || 'Unable to reach remote server. Built-in APK Standalone Engine active.',
      });
    } finally {
      setTestingServer(false);
    }
  };

  const flashStudioNotice = (msg: string) => {
    setStudioNotice(msg);
    setTimeout(() => setStudioNotice(null), 3500);
  };

  const updateGesture = (patch: Partial<GestureConfig>) => {
    updateCustomization({
      gestures: {
        ...customization.gestures,
        ...patch,
      },
    });
  };

  const handleExportStudio = () => {
    const payload = {
      version: 1,
      exportedAt: Date.now(),
      customization,
      visualizerConfig,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    void saveBlobToDevice(
      blob,
      `novamusic-studio-profile-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    flashStudioNotice('Player layout & visualizer profile exported.');
  };

  const handleImportStudio = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed?.customization) {
        updateCustomization({ ...DEFAULT_CUSTOMIZATION, ...parsed.customization });
      }
      if (parsed?.visualizerConfig) {
        updateVisualizerConfig({ ...DEFAULT_VISUALIZER_CONFIG, ...parsed.visualizerConfig });
      }
      flashStudioNotice('Custom player profile imported.');
    } catch {
      flashStudioNotice('Invalid player profile JSON.');
    }
  };

  const handleResetStudioDefaults = () => {
    updateCustomization({ ...DEFAULT_CUSTOMIZATION, gestures: { ...DEFAULT_CUSTOMIZATION.gestures } });
    updateVisualizerConfig({ ...DEFAULT_VISUALIZER_CONFIG });
    flashStudioNotice('Default player layout & visualizer settings restored.');
  };

  useEffect(() => {
    const syncPlate = (ev: Event) => {
      const detailPlate = (ev as CustomEvent)?.detail?.plate as ColorPlate | undefined;
      if (detailPlate?.id) setActivePlateId(detailPlate.id);
      else setActivePlateId(getStoredColorPlateId());
    };
    window.addEventListener(COLOR_PLATE_EVENT, syncPlate);
    return () => window.removeEventListener(COLOR_PLATE_EVENT, syncPlate);
  }, []);

  const loadStorage = async () => {
    const [info, downloads, locals] = await Promise.all([
      dbService.getStorageEstimate(),
      dbService.getDownloads(),
      dbService.getLocalTracks(),
    ]);
    setStorageInfo(info);
    setDownloadsCount(downloads.length);
    setLocalTracksCount(locals.length);
  };

  useEffect(() => {
    loadStorage();
  }, []);

  const handleSelectColorPlate = (plateId: ColorPlateId) => {
    setActivePlateId(plateId);
    applyColorPlate(plateId, { persist: true, emit: true });
  };

  const filteredPlates = useMemo(
    () =>
      COLOR_PLATES.filter((plate) =>
        plateModeFilter === 'all' ? true : plate.mode === plateModeFilter
      ),
    [plateModeFilter]
  );

  const displayedPlates = useMemo(() => {
    if (showAllPlates || plateModeFilter !== 'all') return filteredPlates;
    const slice = filteredPlates.slice(0, 8);
    const active = filteredPlates.find((p) => p.id === activePlateId);
    if (active && !slice.some((p) => p.id === active.id)) {
      return [...slice.slice(0, 7), active];
    }
    return slice;
  }, [filteredPlates, showAllPlates, plateModeFilter, activePlateId]);

  const displayedVisualizers = useMemo(() => {
    if (showAllVisualizers) return VISUALIZER_MODES;
    const slice = VISUALIZER_MODES.slice(0, 8);
    const active = VISUALIZER_MODES.find((m) => m.id === visualizerConfig.mode);
    if (active && !slice.some((m) => m.id === active.id)) {
      return [...slice.slice(0, 7), active];
    }
    return slice;
  }, [showAllVisualizers, visualizerConfig.mode]);

  const handleQualityChange = (q: '320' | '160') => {
    setAudioQuality(q);
    try {
      window.localStorage?.setItem('novamusic_audio_quality', q);
    } catch {}
  };

  const handleClearAllStorage = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    await dbService.clearAll();
    setResetNotice('Local library reset complete.');
    setTimeout(() => setResetNotice(null), 4000);
    loadStorage();
  };

  const handleExportAllData = async () => {
    const [playlists, favorites, history, analytics] = await Promise.all([
      dbService.getPlaylists(),
      dbService.getFavorites(),
      dbService.getHistory(200),
      dbService.getAnalyticsEvents(2000),
    ]);
    const dump = {
      exportedAt: new Date().toISOString(),
      playlists,
      favorites,
      history,
      analytics,
      metadataOverrides: dbService.getTrackMetadataOverrides(),
      customization,
      visualizerConfig,
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    await saveBlobToDevice(
      blob,
      `novamusic-full-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const scrollToSection = (id: SettingsCategoryId) => {
    if (normalizedSearch && !matchingSectionIds.has(id)) {
      setSettingsSearch('');
    }
    setActiveSection(id);
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const openLibrarySection = (tab: SmartLibraryTab) => {
    if (onOpenLibraryTab) {
      onOpenLibraryTab(tab);
    } else if (onNavigate) {
      onNavigate('library');
    }
  };

  const activePlate = COLOR_PLATES.find((p) => p.id === activePlateId);

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Page Header + Live Search */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-1">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Settings</h1>
          <p className="text-sm text-neutral-400">
            Personalize appearance, playback, sound, and local storage.
          </p>
        </div>

        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
            placeholder="Search settings..."
            aria-label="Search settings"
            className="w-full h-10 pl-10 pr-9 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
          />
          {settingsSearch && (
            <button
              type="button"
              onClick={() => setSettingsSearch('')}
              aria-label="Clear settings search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile Sticky Category Bar */}
      <div className="lg:hidden sticky top-0 z-20 -mx-4 px-4 py-2 bg-[var(--nm-bg-base)]/95 backdrop-blur-md border-y border-[var(--nm-border)] overflow-x-auto flex items-center gap-1 scrollbar-none">
        {SETTINGS_CATEGORIES.map((cat) => {
          const isActive = activeSection === cat.id && showSec(cat.id);
          const isMuted = normalizedSearch.length > 0 && !showSec(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => scrollToSection(cat.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-[color] cursor-pointer ${
                isActive
                  ? 'nm-nav-active text-white'
                  : isMuted
                  ? 'text-neutral-500/60 hover:text-neutral-300'
                  : 'text-neutral-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* 2-Column Sticky Rail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[216px_minmax(0,1fr)] gap-6 lg:gap-10 items-start">
        <nav
          aria-label="Settings sections"
          className="hidden lg:block sticky top-5 space-y-0.5"
        >
          {SETTINGS_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeSection === cat.id && showSec(cat.id);
            const isMuted = normalizedSearch.length > 0 && !showSec(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => scrollToSection(cat.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-[color] text-left cursor-pointer ${
                  isActive
                    ? 'nm-nav-active text-white font-semibold'
                    : isMuted
                    ? 'text-neutral-500/50 hover:text-neutral-300 font-medium'
                    : 'text-neutral-400 hover:text-white hover:bg-white/[0.06] font-medium'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[var(--nm-accent-primary)]' : 'text-neutral-400'
                  }`}
                />
                <span className="truncate whitespace-nowrap">{cat.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-8 min-w-0">
          {matchingSectionIds.size === 0 && (
            <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] px-6 py-14 text-center space-y-3">
              <Search className="w-7 h-7 text-neutral-500 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-white">No matching settings</h2>
                <p className="text-xs text-neutral-400">
                  Nothing matched &ldquo;{settingsSearch.trim()}&rdquo;.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsSearch('')}
                className="px-4 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer"
              >
                Clear search
              </button>
            </div>
          )}

          {/* Appearance */}
          {showSec('sec-appearance') && (
            <section id="sec-appearance" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white tracking-tight">Appearance</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Active palette: <span className="text-neutral-200 font-medium">{activePlate?.name || 'Midnight Violet'}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl">
                    {(['all', 'dark', 'light'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPlateModeFilter(mode)}
                        className={`px-3 py-1 rounded-[9px] text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                          plateModeFilter === mode
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  {activePlateId !== DEFAULT_COLOR_PLATE_ID && (
                    <button
                      type="button"
                      onClick={() => handleSelectColorPlate(DEFAULT_COLOR_PLATE_ID)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-neutral-300 hover:text-white transition cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {displayedPlates.map((plate) => {
                      const isSelected = activePlateId === plate.id;
                      const [bgHex, cardHex, primaryHex, secondaryHex] = plate.swatches;
                      return (
                        <button
                          key={plate.id}
                          type="button"
                          onClick={() => handleSelectColorPlate(plate.id)}
                          aria-pressed={isSelected}
                          className={`text-left rounded-xl p-2 border transition cursor-pointer ${
                            isSelected
                              ? 'nm-tile-selected'
                              : 'border-white/[0.08] hover:border-white/20 hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="w-full h-7 rounded-lg overflow-hidden flex relative mb-2 border border-black/15">
                            <span className="flex-1" style={{ backgroundColor: bgHex }} />
                            <span className="flex-1" style={{ backgroundColor: cardHex }} />
                            <span className="flex-1" style={{ backgroundColor: primaryHex }} />
                            <span className="flex-1" style={{ backgroundColor: secondaryHex }} />
                            {isSelected && (
                              <span className="nm-keep-white absolute right-1 top-1 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-xs">
                            <span className="font-semibold text-white truncate">{plate.name}</span>
                            <span className="text-[11px] text-neutral-400 capitalize shrink-0">{plate.mode}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {plateModeFilter === 'all' && filteredPlates.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllPlates((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
                    >
                      <span>{showAllPlates ? 'Show fewer palettes' : `Show all ${filteredPlates.length} palettes`}</span>
                      {showAllPlates ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white">AMOLED Pure Black</div>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Replace dark surfaces with true black for OLED screens.
                    </p>
                  </div>
                  <SwitchButton
                    checked={customization.amoledPureBlack}
                    label="Toggle AMOLED Pure Black"
                    onToggle={() =>
                      updateCustomization({ amoledPureBlack: !customization.amoledPureBlack })
                    }
                  />
                </div>
              </div>
            </section>
          )}

          {/* Player & Layout */}
          {showSec('sec-player-ui') && (
            <section id="sec-player-ui" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white tracking-tight">Player &amp; Layout</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Choose a full-screen player preset and tune artwork geometry.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    ref={studioImportRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportStudio(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleExportStudio}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-neutral-300 hover:text-white transition cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => studioImportRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-neutral-300 hover:text-white transition cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetStudioDefaults}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-neutral-300 hover:text-white transition cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {studioNotice && (
                <p className="text-xs font-medium text-emerald-400 px-1">{studioNotice}</p>
              )}

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="p-4 sm:p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {PLAYER_LAYOUTS.map((l) => {
                      const active = customization.playerLayout === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => updateCustomization({ playerLayout: l.id })}
                          aria-pressed={active}
                          className={`group p-2.5 rounded-xl border text-left transition cursor-pointer space-y-2 ${
                            active
                              ? 'nm-tile-selected'
                              : 'border-white/[0.08] hover:border-white/20 hover:bg-white/[0.03]'
                          }`}
                        >
                          <LayoutWireframe id={l.id} />
                          <div className="px-0.5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-bold text-white truncate">{l.name}</span>
                              {active && <Check className="w-3.5 h-3.5 text-[var(--nm-accent-primary)] shrink-0" />}
                            </div>
                            <p className="text-[11px] text-neutral-400 mt-0.5 line-clamp-2 leading-snug">
                              {l.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Artwork Style */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <span className="text-sm font-medium text-white shrink-0">Artwork shape</span>
                  <div className="nm-segmented inline-flex flex-wrap items-center p-0.5 rounded-xl gap-0.5">
                    {(['square', 'rounded', 'circle', 'vinyl', 'card3d'] as ArtworkDisplayStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateCustomization({ artworkStyle: st })}
                        className={`px-2.5 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          customization.artworkStyle === st
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {ARTWORK_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Seek Bar Style */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <span className="text-sm font-medium text-white shrink-0">Seek bar</span>
                  <div className="nm-segmented inline-flex flex-wrap items-center p-0.5 rounded-xl gap-0.5">
                    {(['wave', 'waveform', 'neon_bar', 'minimal'] as SeekBarStyle[]).map((sb) => (
                      <button
                        key={sb}
                        type="button"
                        onClick={() => updateCustomization({ seekBarStyle: sb })}
                        className={`px-2.5 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          customization.seekBarStyle === sb
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {SEEK_LABELS[sb]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Control Shape */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <span className="text-sm font-medium text-white shrink-0">Control buttons</span>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5">
                    {(['rounded', 'pill', 'sharp'] as ButtonShapeStyle[]).map((bs) => (
                      <button
                        key={bs}
                        type="button"
                        onClick={() => updateCustomization({ buttonShape: bs })}
                        className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                          customization.buttonShape === bs
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {bs}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Surface Toggles */}
                {[
                  { key: 'parallax3dEnabled' as const, label: '3D artwork parallax', desc: 'Subtle tilt following pointer motion.' },
                  { key: 'animatedArtworkGlow' as const, label: 'Dynamic artwork aura', desc: 'Soft color backdrop sampled from the active cover.' },
                  { key: 'dynamicBannerNeon' as const, label: 'Player neon frame', desc: 'Animated rim glow around the full-player stage.' },
                  { key: 'particleRainEnabled' as const, label: 'Ambient particles', desc: 'Gentle background drift while browsing.' },
                  { key: 'showTechBadgeInPlayer' as const, label: 'Show audio format label', desc: 'Display bitrate and format details in the player.' },
                ].map((item) => {
                  const checked = Boolean(customization[item.key]);
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white">{item.label}</div>
                        <p className="text-xs text-neutral-400 mt-0.5">{item.desc}</p>
                      </div>
                      <SwitchButton
                        checked={checked}
                        label={item.label}
                        onToggle={() =>
                          updateCustomization({
                            [item.key]: !checked,
                            performanceProfile: 'custom',
                          })
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Lyrics Animations (Settings only) */}
          {showSec('sec-lyrics') && (
            <section id="sec-lyrics" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Lyrics Animations</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Choose how active lines animate inside the lyrics player.
                </p>
              </div>
              <LyricAnimationPicker
                value={customization.lyricAnimation}
                reduceAnimations={customization.reduceAnimations}
                onChange={(lyricAnimation) => updateCustomization({ lyricAnimation })}
              />
            </section>
          )}

          {/* Audio & EQ */}
          {showSec('sec-audio') && (
            <section id="sec-audio" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Audio &amp; Equalizer</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Shape frequency response, loudness, and streaming quality.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="px-4 sm:px-5 py-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-white">Equalizer</div>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        Pick a preset or fine-tune individual bands.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setShowEqualizerModal(true)}
                        className="px-3.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap"
                      >
                        Open Full EQ
                      </button>
                      <SwitchButton
                        checked={eqEnabled}
                        label="Toggle equalizer"
                        onToggle={() => setEqEnabled(!eqEnabled)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(EQ_PRESETS) as Exclude<EqPresetId, 'custom'>[]).map((pid) => {
                      const active = eqEnabled && eqPreset === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => {
                            if (!eqEnabled) setEqEnabled(true);
                            applyEqPreset(pid);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
                            active
                              ? 'nm-tile-selected text-white'
                              : 'border-transparent bg-white/5 text-neutral-400 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          {EQ_PRESETS[pid].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Streaming quality</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Preferred audio bitrate for online playback.</p>
                  </div>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 shrink-0">
                    {(['320', '160'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleQualityChange(q)}
                        className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          audioQuality === q
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {q === '320' ? 'High · 320 kbps' : 'Saver · 160 kbps'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Volume normalization</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Keep perceived loudness consistent across songs.</p>
                  </div>
                  <SwitchButton
                    checked={eqNormalization}
                    label="Toggle volume normalization"
                    onToggle={() => setEqNormalization(!eqNormalization)}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Mono audio</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Combine left and right channels for single-ear listening.</p>
                  </div>
                  <SwitchButton
                    checked={eqMonoMode}
                    label="Toggle mono audio"
                    onToggle={() => setEqMonoMode(!eqMonoMode)}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Virtual surround</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Widen stereo staging on headphones.</p>
                  </div>
                  <SwitchButton
                    checked={eqVirtualSurround}
                    label="Toggle virtual surround"
                    onToggle={() => setEqVirtualSurround(!eqVirtualSurround)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  {currentTrack ? (
                    <>
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          key={`settings-cur-${currentTrack.id}-${getTrackArtwork(currentTrack)}`}
                          src={getTrackArtwork(currentTrack)}
                          alt={currentTrack.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{currentTrack.title}</div>
                          <div className="text-xs text-neutral-400 truncate">
                            {currentTrack.artist} · {activeSource?.quality || 'Stream'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTrackSpecsModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap"
                      >
                        <Info className="w-3.5 h-3.5" />
                        <span>Track Info &amp; Artwork</span>
                      </button>
                    </>
                  ) : (
                    <div className="flex items-center gap-2.5 text-xs text-neutral-400">
                      <Info className="w-4 h-4 text-neutral-500 shrink-0" />
                      <span>Play any song to inspect audio details or customize its artwork.</span>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Playback */}
          {showSec('sec-playback') && (
            <section id="sec-playback" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Playback</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Control transitions, queue ordering, and speed.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Gapless playback</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Pre-cue the next track for seamless album flow.</p>
                  </div>
                  <SwitchButton
                    checked={gaplessPlayback}
                    label="Toggle gapless playback"
                    onToggle={() => setGaplessPlayback(!gaplessPlayback)}
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Shuffle mode</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Smart avoids back-to-back repeats from the same artist.</p>
                  </div>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 shrink-0">
                    {(['smart', 'random'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setShuffleMode(m)}
                        className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          shuffleMode === m ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {m === 'smart' ? 'Smart Shuffle' : 'True Random'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div className="text-sm font-medium text-white">Playback speed</div>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 shrink-0">
                    {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setPlaybackSpeed(r)}
                        className={`px-2.5 py-1.5 rounded-[9px] text-xs font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          playbackSpeed === r ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {r}×
                      </button>
                    ))}
                  </div>
                </div>

                <div className="px-4 sm:px-5 py-4 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-white">Crossfade</div>
                      <p className="text-xs text-neutral-400 mt-0.5 tabular-nums">
                        {crossfadeSeconds > 0 ? `Blend tracks over ${crossfadeSeconds}s` : 'Off'}
                      </p>
                    </div>
                    <SwitchButton
                      checked={crossfadeSeconds > 0}
                      label="Toggle crossfade"
                      onToggle={() =>
                        setCrossfadeSeconds(
                          crossfadeSeconds > 0
                            ? 0
                            : lastActiveCrossfade || DEFAULT_ENABLED_CROSSFADE_SECONDS
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-neutral-500 tabular-nums w-5">0s</span>
                    <input
                      type="range"
                      min={0}
                      max={MAX_CROSSFADE_SECONDS}
                      value={crossfadeSeconds}
                      aria-label="Crossfade duration in seconds"
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (v > 0) setLastActiveCrossfade(v);
                        setCrossfadeSeconds(v);
                      }}
                      className="nm-range flex-1"
                    />
                    <span className="text-[11px] text-neutral-500 tabular-nums w-7 text-right">
                      {MAX_CROSSFADE_SECONDS}s
                    </span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Visualizers */}
          {showSec('sec-visualizers') && (
            <section id="sec-visualizers" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Visualizers</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Pair with Visualizer Stage or Fullscreen Immersion for live reactive motion.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {displayedVisualizers.map((m) => {
                      const active = visualizerConfig.mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateVisualizerConfig({ mode: m.id })}
                          aria-pressed={active}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'nm-tile-selected'
                              : 'border-white/[0.08] hover:border-white/20 hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-white truncate">{m.name}</span>
                            {active && <Check className="w-3.5 h-3.5 text-[var(--nm-accent-primary)] shrink-0" />}
                          </div>
                          <p className="text-[11px] text-neutral-400 mt-1 line-clamp-2 leading-snug">
                            {m.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {VISUALIZER_MODES.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllVisualizers((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
                    >
                      <span>
                        {showAllVisualizers
                          ? 'Show fewer visualizers'
                          : `Show all ${VISUALIZER_MODES.length} modes`}
                      </span>
                      {showAllVisualizers ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 px-4 sm:px-5 py-4">
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-neutral-200">Sensitivity</span>
                      <span className="text-neutral-400 tabular-nums">{visualizerConfig.sensitivity.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      value={visualizerConfig.sensitivity}
                      aria-label="Visualizer sensitivity"
                      onChange={(e) => updateVisualizerConfig({ sensitivity: Number(e.target.value) })}
                      className="nm-range w-full"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-neutral-200">Animation speed</span>
                      <span className="text-neutral-400 tabular-nums">{visualizerConfig.speed.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={visualizerConfig.speed}
                      aria-label="Visualizer animation speed"
                      onChange={(e) => updateVisualizerConfig({ speed: Number(e.target.value) })}
                      className="nm-range w-full"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-neutral-200">Particle density</span>
                      <span className="text-neutral-400 tabular-nums">{visualizerConfig.particleDensity.toFixed(1)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={1.8}
                      step={0.1}
                      value={visualizerConfig.particleDensity}
                      aria-label="Visualizer particle density"
                      onChange={(e) => updateVisualizerConfig({ particleDensity: Number(e.target.value) })}
                      className="nm-range w-full"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <span className="text-sm font-medium text-white">Color source</span>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 shrink-0">
                    {(
                      [
                        { id: 'album', label: 'Artwork' },
                        { id: 'theme', label: 'Theme' },
                        { id: 'custom', label: 'Neon' },
                      ] as Array<{ id: VisualizerColorSource; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateVisualizerConfig({ colorSource: opt.id })}
                        className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          visualizerConfig.colorSource === opt.id
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <span className="text-sm font-medium text-white">Render quality</span>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 shrink-0">
                    {(
                      [
                        { id: 'high', label: 'High' },
                        { id: 'balanced', label: 'Balanced' },
                        { id: 'battery_saver', label: 'Battery Saver' },
                      ] as Array<{ id: VisualizerPerformanceTier; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateVisualizerConfig({ performanceMode: opt.id })}
                        className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          visualizerConfig.performanceMode === opt.id
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Pause when idle</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Stop rendering while audio is paused or tab is hidden.</p>
                  </div>
                  <SwitchButton
                    checked={visualizerConfig.pauseWhenInactive}
                    label="Pause visualizer when inactive"
                    onToggle={() =>
                      updateVisualizerConfig({ pauseWhenInactive: !visualizerConfig.pauseWhenInactive })
                    }
                  />
                </div>
              </div>
            </section>
          )}

          {/* Gestures */}
          {showSec('sec-gestures') && (
            <section id="sec-gestures" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Gestures</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Touch shortcuts inside the full-screen player.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Seek skip interval</div>
                    <p className="text-xs text-neutral-400 mt-0.5">Seconds jumped when tapping forward or back.</p>
                  </div>
                  <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 shrink-0">
                    {[5, 10, 15, 30].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => updateGesture({ seekStepSeconds: s })}
                        className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          customization.gestures.seekStepSeconds === s
                            ? 'nm-segmented-active'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {s}s
                      </button>
                    ))}
                  </div>
                </div>

                {[
                  { key: 'swipeHorizontalTrack' as const, label: 'Swipe artwork to skip track' },
                  { key: 'swipeUpQueue' as const, label: 'Swipe up to open queue' },
                  { key: 'swipeDownMinimize' as const, label: 'Swipe down to minimize player' },
                  { key: 'doubleTapArtworkLike' as const, label: 'Double-tap artwork to like song' },
                  { key: 'horizontalSeekSwipe' as const, label: 'Horizontal drag to scrub progress' },
                  { key: 'verticalRightVolume' as const, label: 'Drag right edge to adjust volume' },
                  { key: 'verticalLeftBrightness' as const, label: 'Drag left edge to adjust brightness' },
                  { key: 'doubleTapPlayPause' as const, label: 'Double-tap transport to play or pause' },
                ].map((g) => (
                  <div
                    key={g.key}
                    className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5"
                  >
                    <span className="text-sm font-medium text-white">{g.label}</span>
                    <SwitchButton
                      checked={customization.gestures[g.key]}
                      label={g.label}
                      onToggle={() => updateGesture({ [g.key]: !customization.gestures[g.key] })}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Library & Tools */}
          {showSec('sec-library') && (
            <section id="sec-library" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Library &amp; Tools</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Jump directly to your local audio, metadata, and discovery utilities.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
                {[
                  {
                    icon: FolderKanban,
                    title: 'Local music',
                    desc: `${localTracksCount} imported ${localTracksCount === 1 ? 'file' : 'files'} — add MP3, FLAC, WAV, AAC, or OGG.`,
                    onClick: () => openLibrarySection('local'),
                  },
                  {
                    icon: Mic,
                    title: 'Song recognition & analyzer',
                    desc: 'Identify tracks from lyrics or measure BPM, key, and energy.',
                    onClick: () => openLibrarySection('intelligence'),
                  },
                  {
                    icon: Tags,
                    title: 'Metadata & tag manager',
                    desc: 'Fix missing album, genre, or year fields and back up edits.',
                    onClick: () => openLibrarySection('metadata'),
                  },
                  {
                    icon: CopyCheck,
                    title: 'Duplicates & versions',
                    desc: 'Review matching copies and browse remixes or live cuts.',
                    onClick: () => openLibrarySection('duplicates'),
                  },
                  {
                    icon: ListMusic,
                    title: 'Smart playlists & folders',
                    desc: 'Create auto-updating mixes synced with your library.',
                    onClick: () => onNavigate?.('playlists'),
                  },
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <button
                      key={row.title}
                      type="button"
                      onClick={row.onClick}
                      className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 text-left hover:bg-white/[0.04] transition cursor-pointer group"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <Icon className="w-[18px] h-[18px] text-neutral-400 group-hover:text-white shrink-0 transition-colors" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white">{row.title}</div>
                          <p className="text-xs text-neutral-400 mt-0.5 truncate">{row.desc}</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-white shrink-0 transition-colors" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Storage & Privacy */}
          {showSec('sec-storage') && (
            <section id="sec-storage" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Storage &amp; Privacy</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Playlists, liked songs, history, and preferences stay privately on your device.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
                <div className="grid grid-cols-3 divide-x divide-white/[0.06]">
                  <div className="px-4 sm:px-5 py-4">
                    <span className="text-xs text-neutral-400 block">Storage used</span>
                    <span className="text-lg font-bold text-white tabular-nums mt-0.5 block">
                      {formatBytes(storageInfo.usedBytes)}
                    </span>
                  </div>
                  <div className="px-4 sm:px-5 py-4">
                    <span className="text-xs text-neutral-400 block">Downloads</span>
                    <span className="text-lg font-bold text-white tabular-nums mt-0.5 block">
                      {downloadsCount}
                    </span>
                  </div>
                  <div className="px-4 sm:px-5 py-4">
                    <span className="text-xs text-neutral-400 block">Local tracks</span>
                    <span className="text-lg font-bold text-white tabular-nums mt-0.5 block">
                      {localTracksCount}
                    </span>
                  </div>
                </div>

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('downloads')}
                    className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 text-left hover:bg-white/[0.04] transition cursor-pointer group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <DownloadCloud className="w-[18px] h-[18px] text-neutral-400 group-hover:text-white shrink-0" />
                      <span className="text-sm font-medium text-white">Manage offline downloads</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-white shrink-0" />
                  </button>
                )}

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('analytics')}
                    className="w-full flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 text-left hover:bg-white/[0.04] transition cursor-pointer group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <BarChart3 className="w-[18px] h-[18px] text-neutral-400 group-hover:text-white shrink-0" />
                      <span className="text-sm font-medium text-white">View listening analytics</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-500 group-hover:text-white shrink-0" />
                  </button>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Export full backup</div>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Save playlists, favorites, history, analytics, and settings as JSON.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportAllData}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div>
                    <div className="text-sm font-medium text-white">Reset local library</div>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {resetNotice || 'Remove saved playlists, downloads, favorites, and history.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearAllStorage}
                    onMouseLeave={() => confirmReset && setConfirmReset(false)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      confirmReset
                        ? 'nm-keep-white bg-rose-600 text-white border-rose-500'
                        : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/25'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{confirmReset ? 'Confirm Reset' : 'Reset Data'}</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Performance */}
          {showSec('sec-performance') && (
            <section id="sec-performance" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Performance</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Balance visual effects and battery usage.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(Object.keys(PERFORMANCE_PROFILES) as Array<Exclude<PerformanceProfileId, 'custom'>>).map(
                    (pid) => {
                      const p = PERFORMANCE_PROFILES[pid];
                      const active = customization.performanceProfile === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => selectPerformanceProfile(pid)}
                          aria-pressed={active}
                          className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'nm-tile-selected'
                              : 'border-white/[0.08] hover:border-white/20 hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-white">{p.label}</span>
                            {active && <Check className="w-4 h-4 text-[var(--nm-accent-primary)] shrink-0" />}
                          </div>
                          <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{p.description}</p>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            </section>
          )}

          {/* General */}
          {showSec('sec-general') && (
            <section id="sec-general" className="scroll-mt-16 lg:scroll-mt-6 space-y-3">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">General</h2>
                <p className="text-xs text-neutral-400 mt-0.5">
                  App installation, media controls, and device connection.
                </p>
              </div>

              <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06]">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Bell className="w-[18px] h-[18px] text-neutral-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white">Lock screen &amp; headset controls</div>
                      <p className="text-xs text-neutral-400 mt-0.5">
                        Now-playing artwork and Bluetooth play, pause, and skip keys stay synced automatically.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white">Install NovaMusic</div>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Add to your home screen or desktop when supported by your browser.
                    </p>
                  </div>
                  <PWAInstallButton />
                </div>

                {isNativeMobile && (
                  <div className="px-4 sm:px-5 py-4 space-y-3">
                    <div className="text-sm font-medium text-white flex items-center gap-2">
                      <Server className="w-4 h-4 text-neutral-400" />
                      <span>Streaming server endpoint</span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={serverUrlInput}
                        onChange={(e) => setServerUrlInput(e.target.value)}
                        placeholder={DEFAULT_APK_API_BASE}
                        className="flex-1 h-10 px-3.5 rounded-xl bg-black/30 border border-white/10 text-xs text-white focus:outline-none focus:border-[var(--nm-accent-primary)]"
                      />
                      <button
                        type="button"
                        onClick={handleTestServerConnection}
                        disabled={testingServer}
                        className="h-10 px-3.5 rounded-xl bg-white/8 hover:bg-white/15 text-white text-xs font-semibold border border-white/10 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {testingServer ? 'Testing...' : 'Test'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const saved = setCustomApiBaseUrl(serverUrlInput);
                          setServerUrlInput(saved || DEFAULT_APK_API_BASE);
                          setServerTestResult(null);
                          setServerNotice(saved ? 'Server URL saved.' : 'Restored default server.');
                          setTimeout(() => setServerNotice(null), 3000);
                        }}
                        className="nm-btn-cta h-10 px-4 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Save
                      </button>
                    </div>
                    {serverNotice && <p className="text-xs text-emerald-400">{serverNotice}</p>}
                    {serverTestResult && (
                      <p className={`text-xs ${serverTestResult.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {serverTestResult.message}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {showTrackSpecsModal && currentTrack && (
        <TrackAudioSpecsModal
          track={currentTrack}
          activeSource={activeSource}
          onClose={() => setShowTrackSpecsModal(false)}
        />
      )}
    </div>
  );
};
