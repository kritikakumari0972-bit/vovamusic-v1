import React from 'react';

interface SonicBufferingIndicatorProps {
  size?: 'xs' | 'sm' | 'md';
  variant?: 'dark' | 'light';
  className?: string;
  label?: string;
}

/**
 * Compact circular spinner used inside play buttons and inline loading controls.
 */
export const SonicBufferingIndicator: React.FC<SonicBufferingIndicatorProps> = ({
  size = 'sm',
  variant = 'dark',
  className = '',
  label = 'Loading',
}) => {
  const sizeClass =
    size === 'xs'
      ? 'w-3.5 h-3.5 border-[1.5px]'
      : size === 'md'
      ? 'w-5 h-5 border-2'
      : 'w-4 h-4 border-2';

  const colorClass =
    variant === 'light'
      ? 'border-neutral-900/20 border-t-neutral-900'
      : 'border-white/20 border-t-cyan-400';

  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-block rounded-full animate-spin ${sizeClass} ${colorClass} ${className}`}
    />
  );
};

interface SonicFetchingAnimationProps {
  mode?: 'search' | 'songs' | 'grid';
  label?: string;
  sublabel?: string;
  rowCount?: number;
}

const ROW_TITLE_WIDTHS = ['w-44', 'w-56', 'w-36', 'w-60', 'w-48', 'w-52'];
const ROW_ARTIST_WIDTHS = ['w-28', 'w-32', 'w-24', 'w-36', 'w-28', 'w-32'];

/**
 * Sleek single-line glowing sweep loader paired with minimal skeleton placeholders
 * for Search, Home, Videos, Albums, Artists, and Playlists.
 */
export const SonicFetchingAnimation: React.FC<SonicFetchingAnimationProps> = ({
  mode = 'search',
  label = 'Loading...',
  sublabel,
  rowCount,
}) => {
  const effectiveCount = rowCount ?? (mode === 'grid' ? 12 : 5);

  return (
    <div className="w-full space-y-4 py-2 select-none" role="status" aria-live="polite">
      {/* Cool Single-Line Sweep Loading Bar */}
      <div className="relative rounded-xl bg-white/[0.025] border border-white/[0.06] px-4 py-3 overflow-hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] shrink-0" />
            <p className="text-xs sm:text-sm font-medium text-neutral-200 truncate">{label}</p>
          </div>
          {sublabel && (
            <p className="hidden sm:block text-[11px] text-neutral-400 truncate shrink-0">
              {sublabel}
            </p>
          )}
        </div>

        {/* Single glowing sweep line along bottom border */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.06] overflow-hidden"
        >
          <div className="single-line-sweep bg-gradient-to-r from-transparent via-cyan-400 to-violet-400 shadow-[0_0_10px_rgba(34,211,238,0.65)]" />
        </div>
      </div>

      {/* Minimal skeleton placeholders */}
      {mode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 animate-pulse" aria-hidden="true">
          {Array.from({ length: effectiveCount }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-white/[0.025] border border-white/5 p-2.5"
            >
              <div className="aspect-square w-full rounded-xl bg-white/[0.05] mb-2.5" />
              <div className="h-3.5 w-3/4 rounded bg-white/[0.07] mb-1.5" />
              <div className="h-2.5 w-1/2 rounded bg-white/[0.04]" />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-1.5 animate-pulse" aria-hidden="true">
          {Array.from({ length: effectiveCount }).map((_, idx) => {
            const titleWidth = ROW_TITLE_WIDTHS[idx % ROW_TITLE_WIDTHS.length];
            const artistWidth = ROW_ARTIST_WIDTHS[idx % ROW_ARTIST_WIDTHS.length];
            return (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 px-3 md:px-4 py-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04]"
              >
                <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
                  <div className="w-6 h-3 rounded bg-white/[0.05] shrink-0" />
                  <div className="w-10 h-10 rounded-lg bg-white/[0.06] shrink-0" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className={`h-3.5 ${titleWidth} max-w-[72%] rounded bg-white/[0.08]`} />
                    <div className={`h-2.5 ${artistWidth} max-w-[46%] rounded bg-white/[0.04]`} />
                  </div>
                </div>
                <div className="h-3 w-9 rounded bg-white/[0.05] shrink-0" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
