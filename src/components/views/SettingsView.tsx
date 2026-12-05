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
} from 'lucide-react';
import {
  DEFAULT_APK_API_BASE,
  getApiBaseUrl,
  getCustomApiBaseUrl,
  isNativeMobileRuntime,
  setCustomApiBaseUrl,
} from '../../utils/apiBase';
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

export const SettingsView: React.FC = () => {
  const {
    eqEnabled,
    setEqEnabled,
    eqPreset,
    applyEqPreset,
    setShowEqualizerModal,
    crossfadeSeconds,
    setCrossfadeSeconds,
  } = usePlayer();
  const [lastActiveCrossfade, setLastActiveCrossfade] = useState<number>(
    crossfadeSeconds > 0 ? crossfadeSeconds : DEFAULT_ENABLED_CROSSFADE_SECONDS
  );
  const [storageInfo, setStorageInfo] = useState<{ usedBytes: number; quotaBytes: number }>({
    usedBytes: 0,
    quotaBytes: 0,
  });
  const [downloadsCount, setDownloadsCount] = useState(0);
  const [activePlateId, setActivePlateId] = useState<ColorPlateId>(() => getStoredColorPlateId());
  const [plateModeFilter, setPlateModeFilter] = useState<'all' | 'dark' | 'light'>('all');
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
  const isNativeMobile = isNativeMobileRuntime();
  const [serverUrlInput, setServerUrlInput] = useState<string>(() => getCustomApiBaseUrl() || getApiBaseUrl() || DEFAULT_APK_API_BASE);
  const [serverNotice, setServerNotice] = useState<string | null>(null);

  useEffect(() => {
    const syncPlate = (ev: Event) => {
      const detailPlate = (ev as CustomEvent)?.detail?.plate as ColorPlate | undefined;
      if (detailPlate?.id) {
        setActivePlateId(detailPlate.id);
      } else {
        setActivePlateId(getStoredColorPlateId());
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'novamusic_color_plate') {
        const nextId = getStoredColorPlateId();
        setActivePlateId(nextId);
        applyColorPlate(nextId, { persist: false, emit: true });
      }
    };
    window.addEventListener(COLOR_PLATE_EVENT, syncPlate);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(COLOR_PLATE_EVENT, syncPlate);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const handleSelectColorPlate = (plateId: ColorPlateId) => {
    setActivePlateId(plateId);
    applyColorPlate(plateId, { persist: true, emit: true });
    window.dispatchEvent(
      new CustomEvent('novamusic:user-choice', { detail: { choice: `theme:${plateId}` } })
    );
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
    window.dispatchEvent(
      new CustomEvent('novamusic:companion-toggle', { detail: { enabled: next } })
    );
  };

  const loadStorage = async () => {
    const info = await dbService.getStorageEstimate();
    setStorageInfo(info);
    const downloads = await dbService.getDownloads();
    setDownloadsCount(downloads.length);
  };

  useEffect(() => {
    loadStorage();
  }, []);

  const handleClearAllStorage = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    await dbService.clearAll();
    setResetNotice('Local data reset successfully.');
    setTimeout(() => setResetNotice(null), 4000);
    loadStorage();
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  return (
    <div className="space-y-8 pb-28 md:pb-24 max-w-4xl mx-auto">
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Settings className="w-6 h-6 text-violet-400" />
          <h2 className="text-2xl font-extrabold text-white tracking-tight">Settings &amp; Appearance</h2>
        </div>
        <p className="text-xs text-neutral-400">
          Customize your app color plate, audio stream preferences, equalizer, and local storage
        </p>
      </div>

      {/* Color Plates Selector (Changes Entire App Theme, Surfaces, Particles & Accents) */}
      <section
        aria-labelledby="color-plates-heading"
        className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-5 shadow-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="color-plates-heading" className="font-bold text-sm text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-violet-400" />
              <span>Color Plates</span>
            </h3>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              Transforms backgrounds, sidebars, player controls, ambient aura, and accents across every screen
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-1 rounded-xl bg-white/5 border border-white/10">
              {(['all', 'dark', 'light'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPlateModeFilter(mode)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition cursor-pointer ${
                    plateModeFilter === mode
                      ? 'bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] shadow-sm'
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
                title="Reset to Midnight Violet"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Default</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {visiblePlates.map((plate) => {
            const isSelected = activePlateId === plate.id;
            const [bgHex, cardHex, primaryHex, secondaryHex] = plate.swatches;

            return (
              <button
                key={plate.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectColorPlate(plate.id)}
                className={`group relative text-left rounded-2xl p-3 border transition-all duration-150 cursor-pointer flex flex-col gap-3 min-h-[124px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  isSelected
                    ? 'bg-violet-500/15 border-violet-400 ring-1 ring-violet-400/40 shadow-md'
                    : 'bg-white/[0.03] hover:bg-white/[0.07] border-[var(--nm-border)] hover:border-[var(--nm-border-strong)] hover:-translate-y-0.5'
                }`}
              >
                {/* Live Miniature UI Palette Preview */}
                <div
                  aria-hidden="true"
                  className="w-full h-14 rounded-xl p-2 flex items-center justify-between gap-2 border overflow-hidden relative"
                  style={{
                    backgroundColor: bgHex,
                    borderColor: plate.mode === 'light' ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.12)',
                  }}
                >
                  <div
                    className="h-full w-3 rounded-md shrink-0"
                    style={{ backgroundColor: cardHex }}
                  />
                  <div
                    className="flex-1 h-full rounded-lg p-1.5 flex flex-col justify-between"
                    style={{ backgroundColor: cardHex }}
                  >
                    <div className="flex items-center gap-1">
                      <span
                        className="h-2 w-7 rounded-full"
                        style={{ backgroundColor: primaryHex }}
                      />
                      <span
                        className="h-2 w-3 rounded-full"
                        style={{ backgroundColor: secondaryHex }}
                      />
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full opacity-90"
                      style={{
                        background: `linear-gradient(90deg, ${primaryHex}, ${secondaryHex})`,
                      }}
                    />
                  </div>

                  {isSelected && (
                    <span
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center shadow"
                      style={{ backgroundColor: primaryHex, color: '#ffffff' }}
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </span>
                  )}
                </div>

                {/* Plate Label & Swatch Strip */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">{plate.name}</span>
                    <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/20"
                        style={{ backgroundColor: primaryHex }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/20"
                        style={{ backgroundColor: secondaryHex }}
                      />
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-400 leading-snug line-clamp-2">
                    <span className="capitalize font-medium text-neutral-300">{plate.mode}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{plate.subtitle}</span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3D Animated Companion Model Toggle */}
      <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <Bot className="w-4 h-4 text-pink-400" />
          <span>3D Companion Model</span>
        </h3>

        <div className="flex items-center justify-between gap-4 pt-1">
          <div>
            <div className="text-xs font-semibold text-white">Show 3D Corner Character</div>
            <div className="text-[11px] text-neutral-400">
              Turn the animated bottom-right 3D cyber-idol character and speech bubbles on or off
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={companionEnabled}
            aria-label={companionEnabled ? 'Turn off 3D companion model' : 'Turn on 3D companion model'}
            onClick={handleToggleCompanion}
            className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 border ${
              companionEnabled
                ? 'bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 border-pink-400/45 shadow-sm'
                : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
            }`}
          >
            <span
              className={`inline-flex h-4 w-7 items-center rounded-full transition-colors p-0.5 ${
                companionEnabled ? 'bg-pink-500' : 'bg-neutral-600'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-white transition-transform ${
                  companionEnabled ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </span>
            <span>{companionEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </div>

      {/* Audio Equalizer & Sound Profile */}
      <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
              <span>Audio Equalizer</span>
            </h3>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              8-band frequency shaping synced with real-time song beat spectrum
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={eqEnabled}
              aria-label={eqEnabled ? 'Turn off equalizer' : 'Turn on equalizer'}
              onClick={() => setEqEnabled(!eqEnabled)}
              className={`relative inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 border ${
                eqEnabled
                  ? 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/45'
                  : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
              }`}
            >
              <span
                className={`inline-flex h-4 w-7 items-center rounded-full transition-colors p-0.5 ${
                  eqEnabled ? 'bg-cyan-400' : 'bg-neutral-600'
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full bg-white transition-transform ${
                    eqEnabled ? 'translate-x-3' : 'translate-x-0'
                  }`}
                />
              </span>
              <span>{eqEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowEqualizerModal(true)}
              className="nm-keep-white px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 hover:opacity-95 text-white text-xs font-bold shadow-md transition cursor-pointer"
            >
              Open Equalizer
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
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
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'
                    : 'bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white border-white/10'
                }`}
              >
                {EQ_PRESETS[pid].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Audio Stream Preferences */}
      <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <Music2 className="w-4 h-4 text-violet-400" />
          <span>Streaming &amp; Download Preferences</span>
        </h3>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div>
            <div className="text-xs font-semibold text-white">Audio Stream Quality</div>
            <div className="text-[11px] text-neutral-400">
              Select preferred playback bitrate when source offers multiple tiers
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleQualityChange('320')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                audioQuality === '320'
                  ? 'nm-keep-white bg-violet-600 text-white shadow-md'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              Very High (320kbps MP3)
            </button>
            <button
              onClick={() => handleQualityChange('160')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                audioQuality === '160'
                  ? 'nm-keep-white bg-violet-600 text-white shadow-md'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              Data Saver (160kbps)
            </button>
          </div>
        </div>
      </div>

      {/* Smooth Song Crossfade */}
      <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <Waves className="w-4 h-4 text-violet-400" />
              <span>Crossfade Transitions</span>
            </h3>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              {crossfadeSeconds > 0
                ? `Smoothly blends the end of each song into the next over ${crossfadeSeconds}s`
                : 'Off — songs play back-to-back without overlapping fade'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={crossfadeSeconds > 0}
            aria-label={crossfadeSeconds > 0 ? 'Turn off song crossfade' : 'Turn on song crossfade'}
            onClick={() => {
              if (crossfadeSeconds > 0) {
                setLastActiveCrossfade(crossfadeSeconds);
                setCrossfadeSeconds(0);
              } else {
                setCrossfadeSeconds(lastActiveCrossfade || DEFAULT_ENABLED_CROSSFADE_SECONDS);
              }
            }}
            className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 border ${
              crossfadeSeconds > 0
                ? 'bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border-violet-400/45 shadow-sm'
                : 'bg-white/5 hover:bg-white/10 text-neutral-300 border-white/10'
            }`}
          >
            <span
              className={`inline-flex h-4 w-7 items-center rounded-full transition-colors p-0.5 ${
                crossfadeSeconds > 0 ? 'bg-violet-500' : 'bg-neutral-600'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-white transition-transform ${
                  crossfadeSeconds > 0 ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </span>
            <span>{crossfadeSeconds > 0 ? `${crossfadeSeconds}s ON` : 'OFF'}</span>
          </button>
        </div>

        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-4">
            <span className="text-[11px] font-mono text-neutral-400 w-7">Off</span>
            <input
              type="range"
              min={0}
              max={MAX_CROSSFADE_SECONDS}
              step={1}
              value={crossfadeSeconds}
              aria-label="Crossfade duration in seconds"
              onChange={(e) => {
                const next = Number(e.target.value);
                if (next > 0) setLastActiveCrossfade(next);
                setCrossfadeSeconds(next);
              }}
              className="flex-1 accent-violet-500 cursor-pointer h-1.5 rounded-full bg-white/10"
            />
            <span className="text-xs font-mono font-bold text-violet-300 w-10 text-right tabular-nums">
              {crossfadeSeconds > 0 ? `${crossfadeSeconds}s` : 'Off'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {[0, 3, 5, 8, 12].map((sec) => {
              const active = crossfadeSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    if (sec > 0) setLastActiveCrossfade(sec);
                    setCrossfadeSeconds(sec);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    active
                      ? 'bg-violet-500/20 text-violet-200 border-violet-400/45'
                      : 'bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white border-white/10'
                  }`}
                >
                  {sec === 0 ? 'Off' : `${sec}s`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* PWA & Install Status */}
      <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <span>Progressive Web App (PWA) Status</span>
          </h3>

          <PWAInstallButton />
        </div>

        <p className="text-xs text-neutral-300 leading-relaxed">
          NovaMusic is fully PWA-compliant with standalone display mode, background service worker caching, and offline IndexedDB support. You can install it on Android, iOS, Windows, macOS, or ChromeOS for a full native music streaming experience.
        </p>
      </div>

      {/* Android APK Streaming Server Connection */}
      {isNativeMobile && (
        <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-violet-400" />
              <span>Android Streaming Server</span>
            </h3>
          </div>
          <p className="text-xs text-neutral-300 leading-relaxed">
            Configure the NovaMusic backend server URL used for search, lyrics, and audio/video streaming.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={serverUrlInput}
              onChange={(e) => setServerUrlInput(e.target.value)}
              placeholder={DEFAULT_APK_API_BASE}
              className="flex-1 px-3.5 py-2 rounded-xl bg-black/30 border border-white/10 text-xs text-white focus:outline-none focus:border-violet-400"
            />
            <button
              type="button"
              onClick={() => {
                const saved = setCustomApiBaseUrl(serverUrlInput);
                setServerUrlInput(saved || DEFAULT_APK_API_BASE);
                setServerNotice(saved ? 'Server URL updated.' : 'Reset to default cloud server.');
                setTimeout(() => setServerNotice(null), 3500);
              }}
              className="nm-keep-white px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition cursor-pointer"
            >
              Save Server
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomApiBaseUrl('');
                setServerUrlInput(DEFAULT_APK_API_BASE);
                setServerNotice('Restored default NovaMusic cloud server.');
                setTimeout(() => setServerNotice(null), 3500);
              }}
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-semibold transition cursor-pointer"
            >
              Default
            </button>
          </div>
          {serverNotice && (
            <p className="text-xs text-emerald-400 font-medium">{serverNotice}</p>
          )}
        </div>
      )}

      {/* Storage & IndexedDB Management */}
      <div className="p-6 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-400" />
            <span>Local Storage &amp; IndexedDB</span>
          </h3>

          <div className="flex items-center gap-2">
            {confirmReset && (
              <button
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-semibold transition"
              >
                Cancel
              </button>
            )}
            <button
              onClick={handleClearAllStorage}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                confirmReset
                  ? 'nm-keep-white bg-rose-600 hover:bg-rose-500 text-white border-rose-400/50'
                  : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/20'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmReset ? 'Confirm Reset All Data' : 'Reset Local Database'}</span>
            </button>
          </div>
        </div>

        {resetNotice && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-400 font-medium">
            {resetNotice}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="text-[11px] text-neutral-400">IndexedDB Used</div>
            <div className="text-sm font-bold text-white font-mono mt-0.5 tabular-nums">
              {formatBytes(storageInfo.usedBytes)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="text-[11px] text-neutral-400">Offline Files Saved</div>
            <div className="text-sm font-bold text-white font-mono mt-0.5 tabular-nums">
              {downloadsCount} items
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-neutral-400">Storage Mode</div>
            <div className="text-sm font-bold text-cyan-400 mt-0.5">Persistent Offline Storage</div>
          </div>
        </div>
      </div>
    </div>
  );
};
