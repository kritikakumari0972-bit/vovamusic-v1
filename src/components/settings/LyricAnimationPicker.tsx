import React, { useState, useEffect, useMemo } from 'react';
import { Check, RotateCw, Search, X, ChevronDown, ChevronUp } from 'lucide-react';
import {
  LYRIC_ANIMATIONS,
  LYRIC_ANIMATION_CATEGORIES,
  LyricAnimationCategory,
  LyricAnimationId,
  getLyricAnimationById,
} from '../../services/player/lyricAnimations';

interface LyricAnimationPickerProps {
  value: LyricAnimationId;
  reduceAnimations: boolean;
  onChange: (id: LyricAnimationId) => void;
}

const PREVIEW_LINES = [
  'Lost inside the midnight static',
  'Every note ignites the skyline',
  'Dancing till the morning finds us',
  'Holding on to golden silence',
];

const INITIAL_VISIBLE_COUNT = 16;

export const LyricAnimationPicker: React.FC<LyricAnimationPickerProps> = ({
  value,
  reduceAnimations,
  onChange,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | LyricAnimationCategory>('all');
  const [filterText, setFilterText] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [previewLineIdx, setPreviewLineIdx] = useState(1);
  const [replayNonce, setReplayNonce] = useState(0);

  const activePreset = useMemo(() => getLyricAnimationById(value), [value]);
  const activeCategoryLabel =
    LYRIC_ANIMATION_CATEGORIES.find((c) => c.id === activePreset.category)?.label || 'Smooth';

  useEffect(() => {
    if (reduceAnimations) return;
    const timer = window.setInterval(() => {
      setPreviewLineIdx((prev) => (prev + 1) % PREVIEW_LINES.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [reduceAnimations]);

  const filteredPresets = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return LYRIC_ANIMATIONS.filter((preset) => {
      if (selectedCategory !== 'all' && preset.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        preset.name.toLowerCase().includes(q) ||
        preset.cue.toLowerCase().includes(q) ||
        preset.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, filterText]);

  const isFiltered = selectedCategory !== 'all' || filterText.trim().length > 0;
  const visiblePresets = useMemo(() => {
    if (isFiltered || showAll) return filteredPresets;
    const slice = filteredPresets.slice(0, INITIAL_VISIBLE_COUNT);
    if (!slice.some((p) => p.id === activePreset.id)) {
      return [...slice.slice(0, INITIAL_VISIBLE_COUNT - 1), activePreset];
    }
    return slice;
  }, [filteredPresets, isFiltered, showAll, activePreset]);

  const prevLine = PREVIEW_LINES[(previewLineIdx - 1 + PREVIEW_LINES.length) % PREVIEW_LINES.length];
  const curLine = PREVIEW_LINES[previewLineIdx];
  const nextLine = PREVIEW_LINES[(previewLineIdx + 1) % PREVIEW_LINES.length];

  const handleSelect = (id: LyricAnimationId) => {
    onChange(id);
    setReplayNonce((n) => n + 1);
  };

  const staggerMs = 'staggerMs' in activePreset ? activePreset.staggerMs : 42;
  const previewWords = curLine.split(' ');

  return (
    <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] overflow-hidden divide-y divide-white/[0.06]">
      {/* Live Preview Stage */}
      <div className="p-4 sm:p-5 space-y-3.5">
        <div className="nm-keep-dark relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b0c14] px-5 py-7 sm:px-8 sm:py-9 text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{
              background:
                'radial-gradient(ellipse 65% 60% at 50% 48%, color-mix(in srgb, var(--nm-accent-primary, #8b5cf6) 28%, transparent), transparent 72%)',
            }}
          />
          <div className="relative z-10 flex flex-col items-center justify-center gap-2 min-h-[116px] sm:min-h-[128px]">
            <p className="text-xs sm:text-sm font-semibold text-white/30 truncate max-w-full">
              {prevLine}
            </p>
            <div className="lyric-stage-3d py-1 max-w-full">
              <p
                key={`lp-${activePreset.id}-${previewLineIdx}-${replayNonce}`}
                className={`text-xl sm:text-2xl md:text-[1.7rem] font-extrabold tracking-tight text-white leading-tight ${
                  !reduceAnimations && !activePreset.wordMode
                    ? `lyric-anim-base ${activePreset.activeClass}`
                    : ''
                }`}
              >
                {activePreset.wordMode && !reduceAnimations
                  ? previewWords.map((word, wIdx) => (
                      <React.Fragment key={`${wIdx}-${word}`}>
                        <span
                          className={`lyric-word-wrap ${activePreset.activeClass}`}
                          style={
                            {
                              '--ly-wi': wIdx,
                              '--ly-stagger': `${staggerMs}ms`,
                            } as React.CSSProperties
                          }
                        >
                          {word}
                        </span>
                        {wIdx < previewWords.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    ))
                  : curLine}
              </p>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-white/38 truncate max-w-full">
              {nextLine}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">{activePreset.name}</div>
            <p className="text-xs text-neutral-400 mt-0.5 tabular-nums">
              {activeCategoryLabel} · {activePreset.cue} · {LYRIC_ANIMATIONS.length} styles
            </p>
            {reduceAnimations && (
              <p className="text-[11px] text-amber-300/90 mt-1">
                Reduced animations is turned on in Performance settings.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setReplayNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Replay</span>
          </button>
        </div>
      </div>

      {/* Category Filter & Search */}
      <div className="px-4 sm:px-5 py-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Lyric animation categories"
            className="nm-segmented flex items-center gap-0.5 p-0.5 rounded-xl overflow-x-auto scrollbar-none max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[38px] sm:min-h-[32px] px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedCategory === 'all' ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
              }`}
            >
              All ({LYRIC_ANIMATIONS.length})
            </button>
            {LYRIC_ANIMATION_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[38px] sm:min-h-[32px] px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCategory === cat.id
                    ? 'nm-segmented-active'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-52 shrink-0">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${LYRIC_ANIMATIONS.length} animations...`}
              aria-label="Filter lyric animations"
              className="w-full min-h-[40px] sm:min-h-[34px] pl-8 pr-8 py-1.5 rounded-xl bg-[var(--nm-surface-input)] border border-[var(--nm-border)] text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/30 transition"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Clear animation filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Animation Grid */}
        {visiblePresets.length === 0 ? (
          <p className="text-xs text-neutral-400 py-6 text-center">
            No animations match "{filterText.trim()}".
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {visiblePresets.map((preset) => {
              const active = preset.id === activePreset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelect(preset.id)}
                  className={`group flex flex-col items-start justify-between gap-1 min-h-[56px] px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'nm-tile-selected'
                      : 'bg-white/[0.025] border-[var(--nm-border)] hover:bg-white/[0.06] hover:border-[var(--nm-border-strong)]'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-white truncate">{preset.name}</span>
                    {active && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                  </div>
                  <span className="text-[11px] text-neutral-400 truncate w-full">{preset.cue}</span>
                </button>
              );
            })}
          </div>
        )}

        {!isFiltered && filteredPresets.length > INITIAL_VISIBLE_COUNT && (
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-4 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--nm-border)] text-xs font-semibold text-white transition cursor-pointer whitespace-nowrap"
            >
              {showAll ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Show fewer</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Show all {LYRIC_ANIMATIONS.length} animations</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
