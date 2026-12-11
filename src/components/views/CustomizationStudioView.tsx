import React, { useRef, useState } from 'react';
import {
  Palette,
  Sparkles,
  Hand,
  Gauge,
  Download,
  Upload,
  RotateCcw,
  Sliders,
  Layout,
} from 'lucide-react';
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

export const CustomizationStudioView: React.FC = () => {
  const {
    customization,
    updateCustomization,
    setPerformanceProfile: selectPerformanceProfile,
    visualizerConfig,
    updateVisualizerConfig,
  } = usePlayerCustomization();

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleExportStudio = () => {
    const payload = {
      version: 1,
      exportedAt: Date.now(),
      customization,
      visualizerConfig,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `novamusic-studio-profile-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    flashNotice('Exported studio & visualizer theme JSON.');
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
      flashNotice('Imported custom studio configuration.');
    } catch {
      flashNotice('Invalid studio configuration JSON.');
    }
  };

  const handleResetDefaults = () => {
    updateCustomization({ ...DEFAULT_CUSTOMIZATION, gestures: { ...DEFAULT_CUSTOMIZATION.gestures } });
    updateVisualizerConfig({ ...DEFAULT_VISUALIZER_CONFIG });
    flashNotice('Restored default NovaMusic studio configuration.');
  };

  const updateGesture = (patch: Partial<GestureConfig>) => {
    updateCustomization({
      gestures: {
        ...customization.gestures,
        ...patch,
      },
    });
  };

  return (
    <div className="space-y-8 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Palette className="w-6 h-6 text-violet-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Customization &amp; Visualizer Studio</h2>
          </div>
          <p className="text-xs text-neutral-400">
            Configure all 11 player layouts, 20 audio-reactive visualizers, artwork effects, gestures, and performance modes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export Profile</span>
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-violet-400" />
            <span>Import Profile</span>
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-neutral-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 font-semibold">
          {notice}
        </div>
      )}

      {/* 1. Performance Profiles */}
      <section className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Gauge className="w-4 h-4 text-cyan-400" />
          <span>Performance &amp; Battery Profile</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(PERFORMANCE_PROFILES) as Array<Exclude<PerformanceProfileId, 'custom'>>).map(
            (pid) => {
              const p = PERFORMANCE_PROFILES[pid];
              const active = customization.performanceProfile === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => selectPerformanceProfile(pid)}
                  className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-400 ring-1 ring-cyan-400/30'
                      : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-xs font-bold text-white">{p.label}</div>
                  <p className="text-[11px] text-neutral-400 mt-1 leading-snug">{p.description}</p>
                </button>
              );
            }
          )}
        </div>
      </section>

      {/* 2. 11 Player Layouts */}
      <section className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Layout className="w-4 h-4 text-violet-400" />
          <span>Player Layouts ({PLAYER_LAYOUTS.length})</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PLAYER_LAYOUTS.map((layout) => {
            const active = customization.playerLayout === layout.id;
            return (
              <button
                key={layout.id}
                type="button"
                onClick={() => updateCustomization({ playerLayout: layout.id })}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? 'bg-violet-500/20 border-violet-400 text-white'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                }`}
              >
                <div className="text-xs font-bold text-white">{layout.name}</div>
                <p className="text-[11px] text-neutral-400 mt-0.5">{layout.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Artwork, Seekbar & Surface Styling */}
      <section className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-5">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Sliders className="w-4 h-4 text-violet-400" />
          <span>Artwork, Seek Bar &amp; Surface Controls</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
            <label className="text-xs font-semibold text-neutral-300 block">Control Shape &amp; Blur</label>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
          {[
            { key: 'amoledPureBlack' as const, label: 'AMOLED Pure Black Mode' },
            { key: 'parallax3dEnabled' as const, label: '3D Artwork Pointer Parallax' },
            { key: 'animatedArtworkGlow' as const, label: 'Dynamic Artwork Aura' },
            { key: 'dynamicBannerNeon' as const, label: 'Dynamic Banner Neon Borders' },
            { key: 'particleRainEnabled' as const, label: 'Ambient Particle Rain' },
            { key: 'showTechBadgeInPlayer' as const, label: 'Show Codec / Audio Tech Pill' },
          ].map((item) => {
            const checked = Boolean(customization[item.key]);
            return (
              <label
                key={item.key}
                className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-white cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    updateCustomization({
                      [item.key]: e.target.checked,
                      performanceProfile: 'custom',
                    })
                  }
                  className="accent-violet-500 cursor-pointer"
                />
              </label>
            );
          })}
        </div>
      </section>

      {/* 4. 20-Mode Visualizer Studio */}
      <section className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <span>Audio Visualizer Engine (20 Real-Time Modes)</span>
          </h3>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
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

      {/* 5. Gesture Controls */}
      <section className="p-5 rounded-3xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Hand className="w-4 h-4 text-violet-400" />
            <span>Full Player Gesture Controls</span>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { key: 'swipeHorizontalTrack' as const, label: 'Swipe Left / Right on Art to Change Track' },
            { key: 'swipeUpQueue' as const, label: 'Swipe Up on Player to Open Queue' },
            { key: 'swipeDownMinimize' as const, label: 'Swipe Down on Player to Minimize' },
            { key: 'doubleTapArtworkLike' as const, label: 'Double-Tap Artwork to Like Song' },
            { key: 'longPressArtworkDetails' as const, label: 'Long-Press Artwork for Audio Specs' },
            { key: 'horizontalSeekSwipe' as const, label: 'Horizontal Seek Bar Scrubbing' },
            { key: 'verticalRightVolume' as const, label: 'Right-Edge Vertical Drag -> Volume' },
            { key: 'verticalLeftBrightness' as const, label: 'Left-Edge Vertical Drag -> Brightness' },
            { key: 'doubleTapPlayPause' as const, label: 'Double-Tap Transport to Play / Pause' },
          ].map((g) => (
            <label
              key={g.key}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-white cursor-pointer"
            >
              <span>{g.label}</span>
              <input
                type="checkbox"
                checked={customization.gestures[g.key]}
                onChange={(e) => updateGesture({ [g.key]: e.target.checked })}
                className="accent-cyan-400 cursor-pointer"
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
};
