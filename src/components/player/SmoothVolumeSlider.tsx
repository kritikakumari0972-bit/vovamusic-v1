import React, { useEffect, useRef, useState } from 'react';

interface SmoothVolumeSliderProps {
  volume: number;
  isMuted: boolean;
  trackTestId: string;
  fillTestId: string;
  thumbTestId: string;
  wrapperClassName?: string;
  thumbSizeClass?: string;
  showPercentLabel?: boolean;
  percentLabelClassName?: string;
  onImmediateVolumeChange: (vol: number) => void;
  onCommitVolumeChange: (vol: number) => void;
}

export const SmoothVolumeSlider: React.FC<SmoothVolumeSliderProps> = React.memo(
  ({
    volume,
    isMuted,
    trackTestId,
    fillTestId,
    thumbTestId,
    wrapperClassName = 'relative w-24 h-8 flex items-center group cursor-pointer',
    thumbSizeClass = 'w-3 h-3',
    showPercentLabel = false,
    percentLabelClassName = 'text-[11px] font-mono tabular-nums text-neutral-300 w-9 text-right shrink-0',
    onImmediateVolumeChange,
    onCommitVolumeChange,
  }) => {
    const externalVolume = isMuted ? 0 : Math.max(0, Math.min(1, volume));
    const [isDragging, setIsDragging] = useState(false);
    const [draftVolume, setDraftVolume] = useState<number | null>(null);

    const isDraggingRef = useRef(false);
    const latestDraftRef = useRef<number>(externalVolume);
    const rafCommitIdRef = useRef<number | null>(null);

    const displayVolume =
      isDragging && draftVolume !== null ? draftVolume : externalVolume;

    useEffect(() => {
      return () => {
        if (rafCommitIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafCommitIdRef.current);
          rafCommitIdRef.current = null;
        }
      };
    }, []);

    const flushCommit = (val: number) => {
      if (rafCommitIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafCommitIdRef.current);
        rafCommitIdRef.current = null;
      }
      onCommitVolumeChange(val);
    };

    const scheduleRafCommit = (val: number) => {
      if (typeof requestAnimationFrame !== 'function') {
        onCommitVolumeChange(val);
        return;
      }
      if (rafCommitIdRef.current !== null) return;
      rafCommitIdRef.current = requestAnimationFrame(() => {
        rafCommitIdRef.current = null;
        onCommitVolumeChange(latestDraftRef.current);
      });
    };

    const beginDrag = () => {
      isDraggingRef.current = true;
      setIsDragging(true);
    };

    const endDrag = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      const finalVal = latestDraftRef.current;
      flushCommit(finalVal);
      setIsDragging(false);
      setDraftVolume(null);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = Math.max(0, Math.min(1, parseFloat(e.target.value) || 0));
      latestDraftRef.current = next;
      onImmediateVolumeChange(next);

      if (isDraggingRef.current) {
        setDraftVolume(next);
        scheduleRafCommit(next);
      } else {
        onCommitVolumeChange(next);
      }
    };

    const pct = `${(displayVolume * 100).toFixed(2)}%`;

    return (
      <>
        <div className={wrapperClassName}>
          <div
            data-testid={trackTestId}
            className="relative w-full h-1.5 bg-white/15 rounded-full overflow-hidden"
          >
            <div
              data-testid={fillTestId}
              className={`h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 ${
                isDragging ? 'transition-none' : 'transition-[width] duration-75'
              }`}
              style={{ width: pct }}
            />
          </div>
          <span
            data-testid={thumbTestId}
            aria-hidden="true"
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-sm opacity-95 group-hover:scale-115 ${
              isDragging ? 'scale-115 transition-none' : 'transition-[left,transform] duration-75'
            } ${thumbSizeClass}`}
            style={{ left: pct }}
          />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={displayVolume}
            onPointerDown={beginDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onTouchStart={beginDrag}
            onTouchEnd={endDrag}
            onMouseDown={beginDrag}
            onMouseUp={endDrag}
            onBlur={endDrag}
            onChange={handleChange}
            className="nm-volume-range absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 touch-none"
            aria-label="Volume"
            aria-valuetext={`${Math.round(displayVolume * 100)}%`}
          />
        </div>
        {showPercentLabel && (
          <span className={percentLabelClassName}>
            {Math.round(displayVolume * 100)}%
          </span>
        )}
      </>
    );
  }
);

SmoothVolumeSlider.displayName = 'SmoothVolumeSlider';
