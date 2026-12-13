import React, { useState, useEffect } from 'react';
import {
  Settings,
  HardDrive,
  Trash2,
  Music2,
  Sparkles,
  Bot,
  SlidersHorizontal,
  Waves,
  Palette,
  Check,
  RotateCcw,
  Server,
  ChevronDown,
  ChevronUp,
  Hand,
  Gauge,
  FolderKanban,
  Tags,
  ListMusic,
  Bell,
  DownloadCloud,
  Shield,
  Layout,
  Activity,
  Info,
  Download,
  Upload,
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
import { ActiveNavTab } from '../layout/Sidebar';
import { TrackAudioSpecsModal } from '../player/TrackAudioSpecsModal';
import { getTrackArtwork } from '../../utils/artworkHelper';

interface SettingsViewProps {
  onNavigate?: (tab: ActiveNavTab) => void;
}

const SETTINGS_SECTIONS = [
  { id: 'sec-general', label: '1. General' },
  { id: 'sec-appearance', label: '2. Appearance & Themes' },
  { id: 'sec-player-ui', label: '3. Player Interface' },
  { id: 'sec-gestures', label: '4. Gestures' },
  { id: 'sec-equalizer', label: '5. Equalizer' },
  { id: 'sec-audio-engine', label: '6. Audio Engine' },
  { id: 'sec-playback', label: '7. Playback' },
  { id: 'sec-visualizers', label: '8. Visualizers' },
  { id: 'sec-intelligence', label: '9. Music Intelligence' },
  { id: 'sec-metadata', label: '10. Metadata' },
  { id: 'sec-library', label: '11. Library' },
  { id: 'sec-smart-playlists', label: '12. Smart Playlists' },
  { id: 'sec-ai-assistant', label: '13. Mix Studio' },
  { id: 'sec-notifications', label: '14. Media Session' },
  { id: 'sec-offline', label: '15. Offline & Storage' },
  { id: 'sec-downloads', label: '16. Downloads' },
  { id: 'sec-privacy', label: '17. Privacy & Export' },
  { id: 'sec-performance', label: '18. Performance' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({ onNavigate }) => {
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

  const [audioQuality, setAudioQuality] = useState<'320' | '160'>(() => {
    try {
      const saved =
        typeof window !== 'undefined' ? window.localStorage?.getItem('novamusic_audio_quality') : null;
      return saved === '160' ? '160' : '320';
    } catch {
      return '320';
    }
  });
  const [companionEnabled, setCompanionEnabled] = useState<boolean>(() => {
    try {
      const saved =
        typeof window !== 'undefined'
          ? window.localStorage?.getItem('novamusic_companion_enabled')
          : null;
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [showTrackSpecsModal, setShowTrackSpecsModal] = useState(false);
  const studioImportRef = React.useRef<HTMLInputElement | null>(null);
  const isNativeMobile = isNativeMobileRuntime();
  const [serverUrlInput, setServerUrlInput] = useState<string>(
    () => getCustomApiBaseUrl() || getApiBaseUrl() || DEFAULT_APK_API_BASE
  );
  const [serverNotice, setServerNotice] = useState<string | null>(null);
  const [serverTestResult, setServerTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingServer, setTestingServer] = useState(false);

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
              ? `Remote endpoint unreachable — Built-in APK Standalone Engine active (${elapsed} ms). All streaming, search, and downloads work directly.`
              : `Connected (${resp.status}) in ${elapsed} ms.`,
        });
      } else {
        setServerTestResult({
          ok: false,
          message: `Server returned HTTP ${resp.status}. Built-in APK Standalone Engine remains active automatically.`,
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
    flashStudioNotice('Exported player layout & visualizer profile JSON.');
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
      flashStudioNotice('Imported custom player layout & visualizer profile.');
    } catch {
      flashStudioNotice('Invalid player profile JSON.');
    }
  };

  const handleResetStudioDefaults = () => {
    updateCustomization({ ...DEFAULT_CUSTOMIZATION, gestures: { ...DEFAULT_CUSTOMIZATION.gestures } });
    updateVisualizerConfig({ ...DEFAULT_VISUALIZER_CONFIG });
    flashStudioNotice('Restored default player layout & visualizer settings.');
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

  const visiblePlates = COLOR_PLATES.filter((plate) =>
    plateModeFilter === 'all' ? true : plate.mode === plateModeFilter
  );

  const handleQualityChange = (q: '320' | '160') => {
    setAudioQuality(q);
    try {
      window.localStorage?.setItem('novamusic_audio_quality', q);
    } catch {}
  };

  const handleToggleCompanion = () => {
    const next = !companionEnabled;
    setCompanionEnabled(next);
    try {
      window.localStorage?.setItem('novamusic_companion_enabled', String(next));
    } catch {}
    window.dispatchEvent(new CustomEvent('novamusic:companion-toggle', { detail: { enabled: next } }));
  };

  const handleClearAllStorage = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    await dbService.clearAll();
    setResetNotice('Local database reset successfully.');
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

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const SwitchButton = ({
    checked,
    label,
    onToggle,
  }: {
    checked: boolean;
    label: string;
    onToggle: () => void;
  }) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
        checked
          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'
          : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
      }`}
    >
      {checked ? 'ON' : 'OFF'}
    </button>
  );

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-5xl mx-auto">
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Settings className="w-6 h-6 text-violet-400" />
          <h2 className="text-2xl font-extrabold text-white tracking-tight">Settings Center (18 Categories)</h2>
        </div>
        <p className="text-xs text-neutral-400">
          Complete configuration for appearance, audio engine, gestures, visualizers, intelligence, library &amp; privacy
        </p>
      </div>

      {/* Quick Category Jump Strip */}
      <div className="sticky top-0 z-20 -mx-2 px-2 py-2.5 bg-[var(--nm-bg-base)]/90 backdrop-blur-md border-y border-white/10 overflow-x-auto flex items-center gap-1.5 scrollbar-none">
        {SETTINGS_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => scrollToSection(s.id)}
            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-violet-600/30 border border-white/10 text-[11px] font-semibold text-neutral-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition"
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* 1. General */}
      <section id="sec-general" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <span>1. General &amp; PWA App Installation</span>
          </h3>
          <PWAInstallButton />
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-pink-400" />
              <span>3D Corner Companion Character</span>
            </div>
            <p className="text-[11px] text-neutral-400">Animated bottom-right 3D cyber-idol character and speech bubbles</p>
          </div>
          <SwitchButton checked={companionEnabled} label="Toggle 3D Companion" onToggle={handleToggleCompanion} />
        </div>
        {isNativeMobile && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-violet-400" />
              <span>Android Streaming Server Endpoint</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder={DEFAULT_APK_API_BASE}
                className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleTestServerConnection}
                disabled={testingServer}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/10 disabled:opacity-50 cursor-pointer"
              >
                {testingServer ? 'Testing...' : 'Test Connection'}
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
                className="nm-keep-white px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"
              >
                Save Server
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
      </section>

      {/* 2. Appearance & Themes */}
      <section id="sec-appearance" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-violet-400" />
              <span>2. Appearance &amp; Color Plates ({visiblePlates.length})</span>
            </h3>
            <p className="text-[11px] text-neutral-400">
              Active: <span className="text-neutral-200 font-semibold">{COLOR_PLATES.find((p) => p.id === activePlateId)?.name || 'Midnight Violet'}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'dark', 'light'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPlateModeFilter(mode)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                  plateModeFilter === mode
                    ? 'bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)]'
                    : 'bg-white/5 text-neutral-400 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowAllPlates((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 text-[11px] font-semibold text-neutral-300 cursor-pointer"
            >
              <span>{showAllPlates ? 'Compact' : 'Show All'}</span>
              {showAllPlates ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
            {activePlateId !== DEFAULT_COLOR_PLATE_ID && (
              <button
                type="button"
                onClick={() => handleSelectColorPlate(DEFAULT_COLOR_PLATE_ID)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 text-[11px] font-semibold text-neutral-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Default
              </button>
            )}
          </div>
        </div>

        <div className={showAllPlates ? 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2' : 'flex gap-2 overflow-x-auto pb-1'}>
          {visiblePlates.map((plate) => {
            const isSelected = activePlateId === plate.id;
            const [bgHex, cardHex, primaryHex, secondaryHex] = plate.swatches;
            return (
              <button
                key={plate.id}
                type="button"
                onClick={() => handleSelectColorPlate(plate.id)}
                className={`text-left rounded-xl p-2 border transition cursor-pointer ${
                  showAllPlates ? 'w-full' : 'w-[138px] shrink-0'
                } ${isSelected ? 'bg-violet-500/15 border-violet-400' : 'bg-white/[0.03] border-white/10'}`}
              >
                <div className="w-full h-5 rounded-md overflow-hidden flex relative mb-1.5">
                  <span className="flex-1" style={{ backgroundColor: bgHex }} />
                  <span className="flex-1" style={{ backgroundColor: cardHex }} />
                  <span className="flex-1" style={{ backgroundColor: primaryHex }} />
                  <span className="flex-1" style={{ backgroundColor: secondaryHex }} />
                  {isSelected && (
                    <span className="absolute right-0.5 top-0.5 w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="font-bold text-white truncate">{plate.name}</span>
                  <span className="text-neutral-400 capitalize">{plate.mode}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <span className="text-xs text-neutral-300">AMOLED Pure Black Canvas</span>
          <SwitchButton
            checked={customization.amoledPureBlack}
            label="Toggle AMOLED Pure Black"
            onToggle={() =>
              updateCustomization({ amoledPureBlack: !customization.amoledPureBlack })
            }
          />
        </div>
      </section>

      {/* 3. Player Interface, Layouts & Artwork Style */}
      <section id="sec-player-ui" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <Layout className="w-4 h-4 text-cyan-400" />
              <span>3. Player Interface, Layouts &amp; Artwork ({PLAYER_LAYOUTS.length} Layouts)</span>
            </h3>
            <p className="text-[11px] text-neutral-400">
              All player layout presets, artwork geometry, seek bar styles, and surface effects live right here
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-neutral-200 cursor-pointer"
            >
              <Download className="w-3 h-3 text-cyan-400" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => studioImportRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-neutral-200 cursor-pointer"
            >
              <Upload className="w-3 h-3 text-violet-400" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleResetStudioDefaults}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-neutral-200 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {studioNotice && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 font-semibold">
            {studioNotice}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {PLAYER_LAYOUTS.map((l) => {
            const active = customization.playerLayout === l.id;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => updateCustomization({ playerLayout: l.id })}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? 'bg-violet-500/20 border-violet-400 text-white'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                }`}
              >
                <div className="text-xs font-bold text-white">{l.name}</div>
                <p className="text-[11px] text-neutral-400 mt-0.5">{l.description}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-300 block">Artwork Style</label>
            <div className="flex flex-wrap gap-1.5">
              {(['square', 'rounded', 'circle', 'vinyl', 'card3d'] as ArtworkDisplayStyle[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => updateCustomization({ artworkStyle: st })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    customization.artworkStyle === st
                      ? 'nm-keep-white bg-violet-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-300 block">Seek Bar Style</label>
            <div className="flex flex-wrap gap-1.5">
              {(['wave', 'waveform', 'neon_bar', 'minimal'] as SeekBarStyle[]).map((sb) => (
                <button
                  key={sb}
                  type="button"
                  onClick={() => updateCustomization({ seekBarStyle: sb })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    customization.seekBarStyle === sb
                      ? 'nm-keep-white bg-cyan-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {sb.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-300 block">Control Shape</label>
            <div className="flex flex-wrap gap-1.5">
              {(['rounded', 'pill', 'sharp'] as ButtonShapeStyle[]).map((bs) => (
                <button
                  key={bs}
                  type="button"
                  onClick={() => updateCustomization({ buttonShape: bs })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    customization.buttonShape === bs
                      ? 'nm-keep-white bg-violet-600 text-white'
                      : 'bg-white/5 text-neutral-400 hover:text-white'
                  }`}
                >
                  {bs}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1 text-xs">
          {[
            { key: 'parallax3dEnabled' as const, label: '3D Artwork Pointer Parallax' },
            { key: 'animatedArtworkGlow' as const, label: 'Dynamic Artwork Aura' },
            { key: 'dynamicBannerNeon' as const, label: 'Full-Player Banner Neon Frame' },
            { key: 'particleRainEnabled' as const, label: 'Ambient Particle Rain' },
            { key: 'showTechBadgeInPlayer' as const, label: 'Show Codec Badge' },
          ].map((item) => {
            const checked = Boolean(customization[item.key]);
            return (
              <div
                key={item.key}
                className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/10"
              >
                <span className="text-white">{item.label}</span>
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

      {/* 4. Gestures */}
      <section id="sec-gestures" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Hand className="w-4 h-4 text-violet-400" />
            <span>4. Player Gestures &amp; Seek Interval</span>
          </h3>
          <div className="flex items-center gap-2 text-xs text-neutral-300">
            <span>Seek Step:</span>
            {[5, 10, 15, 30].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => updateGesture({ seekStepSeconds: s })}
                className={`px-2 py-1 rounded-lg font-mono text-xs cursor-pointer ${
                  customization.gestures.seekStepSeconds === s
                    ? 'nm-keep-white bg-violet-600 text-white'
                    : 'bg-white/5 text-neutral-400 hover:text-white'
                }`}
              >
                {s}s
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {[
            { key: 'swipeHorizontalTrack' as const, label: 'Swipe Left / Right to Skip Track' },
            { key: 'swipeUpQueue' as const, label: 'Swipe Up on Player to Open Queue' },
            { key: 'swipeDownMinimize' as const, label: 'Swipe Down on Player to Minimize' },
            { key: 'doubleTapArtworkLike' as const, label: 'Double-Tap Artwork to Like Song' },
            { key: 'horizontalSeekSwipe' as const, label: 'Horizontal Seek Bar Scrubbing' },
            { key: 'verticalRightVolume' as const, label: 'Right-Edge Vertical Drag → Volume' },
            { key: 'verticalLeftBrightness' as const, label: 'Left-Edge Vertical Drag → Brightness' },
            { key: 'doubleTapPlayPause' as const, label: 'Double-Tap Transport to Play / Pause' },
          ].map((g) => (
            <div
              key={g.key}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10"
            >
              <span>{g.label}</span>
              <SwitchButton
                checked={customization.gestures[g.key]}
                label={g.label}
                onToggle={() => updateGesture({ [g.key]: !customization.gestures[g.key] })}
              />
            </div>
          ))}
        </div>
      </section>

      {/* 5. Equalizer */}
      <section id="sec-equalizer" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
              <span>5. Equalizer (5 / 8 / 10 Band Real WebAudio)</span>
            </h3>
            <p className="text-[11px] text-neutral-400">
              All equalizer bands, custom curves, preamp boost, and headphone profiles live in Settings
            </p>
          </div>
          <div className="flex items-center gap-2">
            <SwitchButton checked={eqEnabled} label="Toggle EQ" onToggle={() => setEqEnabled(!eqEnabled)} />
            <button
              type="button"
              onClick={() => setShowEqualizerModal(true)}
              className="nm-keep-white px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 text-xs font-bold text-white cursor-pointer"
            >
              Open Full EQ
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(EQ_PRESETS) as Exclude<EqPresetId, 'custom'>[]).map((pid) => (
            <button
              key={pid}
              type="button"
              onClick={() => {
                if (!eqEnabled) setEqEnabled(true);
                applyEqPreset(pid);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                eqEnabled && eqPreset === pid
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              {EQ_PRESETS[pid].label}
            </button>
          ))}
        </div>
      </section>

      {/* 6. Audio Engine & Track Info */}
      <section id="sec-audio-engine" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <Music2 className="w-4 h-4 text-violet-400" />
          <span>6. Audio Engine, Stream Quality &amp; Track Info</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03]">
            <span>Volume Normalization</span>
            <SwitchButton checked={eqNormalization} label="Normalization" onToggle={() => setEqNormalization(!eqNormalization)} />
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03]">
            <span>Mono Downmix</span>
            <SwitchButton checked={eqMonoMode} label="Mono mode" onToggle={() => setEqMonoMode(!eqMonoMode)} />
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03]">
            <span>Virtual Surround</span>
            <SwitchButton checked={eqVirtualSurround} label="Virtual surround" onToggle={() => setEqVirtualSurround(!eqVirtualSurround)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-neutral-400">Preferred Stream Bitrate:</span>
          {(['320', '160'] as const).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleQualityChange(q)}
              className={`px-3 py-1 rounded-xl text-xs font-semibold cursor-pointer ${
                audioQuality === q ? 'nm-keep-white bg-violet-600 text-white' : 'bg-white/5 text-neutral-400'
              }`}
            >
              {q === '320' ? 'High (320kbps)' : 'Data Saver (160kbps)'}
            </button>
          ))}
        </div>

        {/* Track Audio Specs & Custom Artwork Manager (Moved completely into Settings) */}
        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          {currentTrack ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={getTrackArtwork(currentTrack)}
                  alt={currentTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover border border-white/10 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{currentTrack.title}</div>
                  <div className="text-[11px] text-neutral-400 truncate">
                    {currentTrack.artist} · {activeSource?.quality || 'Stream'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTrackSpecsModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-bold text-cyan-200 cursor-pointer transition"
              >
                <Info className="w-3.5 h-3.5" />
                <span>Track Info &amp; Artwork Specs</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <Info className="w-4 h-4 text-neutral-500 shrink-0" />
              <span>Play any song to inspect codec details, audio specs &amp; custom artwork here.</span>
            </div>
          )}
        </div>
      </section>

      {/* 7. Playback */}
      <section id="sec-playback" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <Waves className="w-4 h-4 text-violet-400" />
          <span>7. Smart Playback, Gapless, Crossfade &amp; Speed</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03]">
            <span>Gapless Pre-Cue</span>
            <SwitchButton checked={gaplessPlayback} label="Gapless playback" onToggle={() => setGaplessPlayback(!gaplessPlayback)} />
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03]">
            <span>Shuffle Engine</span>
            <button
              type="button"
              onClick={() => setShuffleMode(shuffleMode === 'smart' ? 'random' : 'smart')}
              className="px-2.5 py-1 rounded-lg bg-violet-600 text-white font-bold cursor-pointer"
            >
              {shuffleMode === 'smart' ? 'Smart Shuffle' : 'True Random'}
            </button>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03]">
            <span>Speed: {playbackSpeed}×</span>
            <select
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
              className="bg-black/40 border border-white/10 rounded px-2 py-1 text-white"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r} className="bg-neutral-900">
                  {r}×
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center gap-3 pt-1">
          <span className="text-xs text-neutral-300 w-28">Crossfade: {crossfadeSeconds}s</span>
          <input
            type="range"
            min={0}
            max={MAX_CROSSFADE_SECONDS}
            value={crossfadeSeconds}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v > 0) setLastActiveCrossfade(v);
              setCrossfadeSeconds(v);
            }}
            className="flex-1 accent-violet-500"
          />
          <SwitchButton
            checked={crossfadeSeconds > 0}
            label="Toggle crossfade"
            onToggle={() =>
              setCrossfadeSeconds(crossfadeSeconds > 0 ? 0 : lastActiveCrossfade || DEFAULT_ENABLED_CROSSFADE_SECONDS)
            }
          />
        </div>
      </section>

      {/* 8. Visualizers (All 20 Modes & Engine Tuning in Settings Only) */}
      <section id="sec-visualizers" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span>8. Audio Visualizers ({VISUALIZER_MODES.length} Real FFT Modes)</span>
            </h3>
            <p className="text-[11px] text-neutral-400">
              Select the Visualizer Stage or Fullscreen Visualizer layout above and tune any of the 20 modes here
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={visualizerConfig.pauseWhenInactive}
              onChange={(e) => updateVisualizerConfig({ pauseWhenInactive: e.target.checked })}
              className="accent-cyan-400"
            />
            <span>Pause canvas when inactive / paused</span>
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {VISUALIZER_MODES.map((m) => {
            const active = visualizerConfig.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => updateVisualizerConfig({ mode: m.id })}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400 text-white'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-white truncate">{m.name}</span>
                  <span className="text-[9px] text-neutral-400">{m.category}</span>
                </div>
                <p className="text-[10px] text-neutral-400 mt-0.5 line-clamp-2">{m.description}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          <div>
            <label className="text-[11px] text-neutral-300 flex justify-between mb-1">
              <span>Sensitivity</span>
              <span className="font-mono text-cyan-300">{visualizerConfig.sensitivity.toFixed(2)}×</span>
            </label>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={visualizerConfig.sensitivity}
              onChange={(e) => updateVisualizerConfig({ sensitivity: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <label className="text-[11px] text-neutral-300 flex justify-between mb-1">
              <span>Animation Speed</span>
              <span className="font-mono text-cyan-300">{visualizerConfig.speed.toFixed(2)}×</span>
            </label>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={visualizerConfig.speed}
              onChange={(e) => updateVisualizerConfig({ speed: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <label className="text-[11px] text-neutral-300 flex justify-between mb-1">
              <span>Particle Density</span>
              <span className="font-mono text-cyan-300">{visualizerConfig.particleDensity.toFixed(1)}×</span>
            </label>
            <input
              type="range"
              min={0.3}
              max={1.8}
              step={0.1}
              value={visualizerConfig.particleDensity}
              onChange={(e) => updateVisualizerConfig({ particleDensity: Number(e.target.value) })}
              className="w-full accent-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] text-neutral-300 block">Color Source &amp; Render Tier</label>
            <div className="flex gap-2">
              <select
                value={visualizerConfig.colorSource}
                onChange={(e) =>
                  updateVisualizerConfig({ colorSource: e.target.value as VisualizerColorSource })
                }
                className="flex-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white"
              >
                <option value="album" className="bg-neutral-900">Album Banner</option>
                <option value="theme" className="bg-neutral-900">Theme Palette</option>
                <option value="custom" className="bg-neutral-900">Custom Neon</option>
              </select>
              <select
                value={visualizerConfig.performanceMode}
                onChange={(e) =>
                  updateVisualizerConfig({
                    performanceMode: e.target.value as VisualizerPerformanceTier,
                  })
                }
                className="flex-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white"
              >
                <option value="high" className="bg-neutral-900">High Detail</option>
                <option value="balanced" className="bg-neutral-900">Balanced</option>
                <option value="battery_saver" className="bg-neutral-900">Battery Saver</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* 9-14: Quick Feature Hub Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section id="sec-intelligence" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <span>9. Music Intelligence &amp; Song Recognition</span>
          </h3>
          <p className="text-xs text-neutral-400">
            Analyze BPM, musical key, RMS energy &amp; vocal mix via local WebAudio PCM decoding or identify lyrics.
          </p>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('library')} className="text-xs font-bold text-cyan-300 hover:underline cursor-pointer">
              Open Recognition &amp; DSP Analyzer →
            </button>
          )}
        </section>

        <section id="sec-metadata" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Tags className="w-4 h-4 text-violet-400" />
            <span>10. Metadata &amp; Tag Management</span>
          </h3>
          <p className="text-xs text-neutral-400">
            Scan missing album/genre/year tags, bulk edit overrides safely, and export/restore JSON backups.
          </p>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('library')} className="text-xs font-bold text-violet-300 hover:underline cursor-pointer">
              Open Metadata Manager →
            </button>
          )}
        </section>

        <section id="sec-library" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-emerald-400" />
            <span>11. Library Management ({localTracksCount} local files)</span>
          </h3>
          <p className="text-xs text-neutral-400">
            Import local MP3/FLAC/WAV/AAC/OGG/Opus files and review duplicates or remix variants.
          </p>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('library')} className="text-xs font-bold text-emerald-300 hover:underline cursor-pointer">
              Manage Local &amp; Smart Library →
            </button>
          )}
        </section>

        <section id="sec-smart-playlists" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <ListMusic className="w-4 h-4 text-violet-400" />
            <span>12. Smart Playlists &amp; Folders</span>
          </h3>
          <p className="text-xs text-neutral-400">
            Rule-based auto-updating mixes and playlist folders across favorites, local &amp; saved songs.
          </p>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('playlists')} className="text-xs font-bold text-violet-300 hover:underline cursor-pointer">
              Open Smart Playlists →
            </button>
          )}
        </section>

        <section id="sec-ai-assistant" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Bot className="w-4 h-4 text-cyan-400" />
            <span>13. Mix Studio</span>
          </h3>
          <p className="text-xs text-neutral-400">
            Mood discovery, energy-curve playlists, and flow balancing across playable catalog tracks.
          </p>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('assistant')} className="nm-btn-glass px-3 py-1.5 rounded-lg border border-white/10 text-xs font-bold text-cyan-300 cursor-pointer">
              Open Mix Studio →
            </button>
          )}
        </section>

        <section id="sec-notifications" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-400" />
            <span>14. Notifications &amp; Hardware Media Session</span>
          </h3>
          <p className="text-xs text-neutral-400">
            Navigator MediaSession lock-screen metadata, headset &amp; Bluetooth play/pause/next controls are active when audio plays.
          </p>
        </section>
      </div>

      {/* 15 & 16 Offline & Downloads */}
      <section id="sec-offline" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-400" />
            <span>15 &amp; 16. Offline Storage &amp; Smart Downloads</span>
          </h3>
          <div className="flex items-center gap-2">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('downloads')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
              >
                <DownloadCloud className="w-3.5 h-3.5 text-cyan-400" /> Manage Downloads
              </button>
            )}
            <button
              onClick={handleClearAllStorage}
              onMouseLeave={() => confirmReset && setConfirmReset(false)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                confirmReset
                  ? 'nm-keep-white bg-rose-600 text-white border-rose-400/50'
                  : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmReset ? 'Confirm Reset All' : 'Reset Database'}</span>
            </button>
          </div>
        </div>
        {resetNotice && <p className="text-xs text-emerald-400">{resetNotice}</p>}
        <div id="sec-downloads" className="grid grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
            <span className="text-neutral-400 block">Storage Used</span>
            <strong className="text-white font-mono">{formatBytes(storageInfo.usedBytes)}</strong>
          </div>
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
            <span className="text-neutral-400 block">Offline Downloads</span>
            <strong className="text-white font-mono">{downloadsCount} files</strong>
          </div>
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
            <span className="text-neutral-400 block">Imported Local Audio</span>
            <strong className="text-white font-mono">{localTracksCount} tracks</strong>
          </div>
        </div>
      </section>

      {/* 17. Privacy & Export */}
      <section id="sec-privacy" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              <span>17. Privacy &amp; Complete Data Export</span>
            </h3>
            <p className="text-xs text-neutral-400">
              All playlists, favorites, history, analytics &amp; customization live privately in your browser.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-cyan-300 cursor-pointer"
              >
                Analytics Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={handleExportAllData}
              className="nm-keep-white px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white cursor-pointer"
            >
              Export All JSON
            </button>
          </div>
        </div>
      </section>

      {/* 18. Performance Profile */}
      <section id="sec-performance" className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-3">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <Gauge className="w-4 h-4 text-cyan-400" />
          <span>18. Performance &amp; Battery Mode</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(Object.keys(PERFORMANCE_PROFILES) as Array<Exclude<PerformanceProfileId, 'custom'>>).map(
            (pid) => {
              const p = PERFORMANCE_PROFILES[pid];
              const active = customization.performanceProfile === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => selectPerformanceProfile(pid)}
                  className={`p-3 rounded-2xl border text-left cursor-pointer ${
                    active ? 'bg-cyan-500/15 border-cyan-400' : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="text-xs font-bold text-white">{p.label}</div>
                  <p className="text-[11px] text-neutral-400 mt-0.5">{p.description}</p>
                </button>
              );
            }
          )}
        </div>
      </section>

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
