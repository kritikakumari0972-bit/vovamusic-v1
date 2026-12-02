import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  HardDrive, 
  Trash2, 
  Music2,
  Sparkles,
  Bot,
  SlidersHorizontal
} from 'lucide-react';
import { dbService } from '../../services/storage/indexedDbService';
import { PWAInstallButton } from '../layout/PWAInstallButton';
import { usePlayer } from '../../services/player/playerContext';
import { EQ_PRESETS, EqPresetId } from '../../services/player/audioEqualizerEngine';

export const SettingsView: React.FC = () => {
  const {
    eqEnabled,
    setEqEnabled,
    eqPreset,
    applyEqPreset,
    setShowEqualizerModal,
  } = usePlayer();
  const [storageInfo, setStorageInfo] = useState<{ usedBytes: number; quotaBytes: number }>({ usedBytes: 0, quotaBytes: 0 });
  const [downloadsCount, setDownloadsCount] = useState(0);
  const [audioQuality, setAudioQuality] = useState<'320' | '160'>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage?.getItem('novamusic_audio_quality') : null;
      return saved === '160' ? '160' : '320';
    } catch {
      return '320';
    }
  });
  const [companionEnabled, setCompanionEnabled] = useState<boolean>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage?.getItem('novamusic_companion_enabled') : null;
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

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
          <h2 className="text-2xl font-extrabold text-white tracking-tight">Settings & Diagnostics</h2>
        </div>
        <p className="text-xs text-neutral-400">
          Manage local storage, audio stream preferences, and inspect multi-source API status
        </p>
      </div>

      {/* 3D Animated Companion Model Toggle */}
      <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/5 space-y-4">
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
      <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/5 space-y-4">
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
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-500 hover:opacity-95 text-white text-xs font-bold shadow-md transition cursor-pointer"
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
      <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/5 space-y-4">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <Music2 className="w-4 h-4 text-violet-400" />
          <span>Streaming & Download Preferences</span>
        </h3>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div>
            <div className="text-xs font-semibold text-white">Audio Stream Quality</div>
            <div className="text-[11px] text-neutral-400">Select preferred playback bitrate when source offers multiple tiers</div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleQualityChange('320')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                audioQuality === '320'
                  ? 'bg-violet-600 text-white shadow-md'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              Very High (320kbps MP3)
            </button>
            <button
              onClick={() => handleQualityChange('160')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                audioQuality === '160'
                  ? 'bg-violet-600 text-white shadow-md'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              Data Saver (160kbps)
            </button>
          </div>
        </div>
      </div>

      {/* PWA & Install Status */}
      <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/5 space-y-4">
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

      {/* Storage & IndexedDB Management */}
      <div className="p-6 rounded-3xl bg-white/[0.03] border border-white/5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-400" />
            <span>Local Storage & IndexedDB</span>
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
                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400/50'
                  : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/20'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmReset ? 'Confirm Reset All Data' : 'Reset Local Database'}</span>
            </button>
          </div>
        </div>

        {resetNotice && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 font-medium">
            {resetNotice}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="text-[11px] text-neutral-400">IndexedDB Used</div>
            <div className="text-sm font-bold text-white font-mono mt-0.5">
              {formatBytes(storageInfo.usedBytes)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5">
            <div className="text-[11px] text-neutral-400">Offline Files Saved</div>
            <div className="text-sm font-bold text-white font-mono mt-0.5">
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
