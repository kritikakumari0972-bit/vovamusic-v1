import React, { useState } from 'react';
import { Moon, X, Clock, Timer } from 'lucide-react';
import { usePlayer } from '../../services/player/playerContext';

interface SleepTimerModalProps {
  onClose: () => void;
}

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({ onClose }) => {
  const { sleepTimerRemaining, setSleepTimer } = usePlayer();
  const [customMinutes, setCustomMinutes] = useState('');

  const presetOptions = [
    { label: '5 minutes', minutes: 5 },
    { label: '10 minutes', minutes: 10 },
    { label: '15 minutes', minutes: 15 },
    { label: '30 minutes', minutes: 30 },
    { label: '45 minutes', minutes: 45 },
    { label: '1 hour', minutes: 60 },
  ];

  const handleSelectMinutes = (min: number) => {
    setSleepTimer(min);
    onClose();
  };

  const handleEndOfTrack = () => {
    setSleepTimer('end_of_track');
    onClose();
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(customMinutes, 10);
    if (!isNaN(val) && val > 0 && val <= 360) {
      setSleepTimer(val);
      onClose();
    }
  };

  const handleCancelTimer = () => {
    setSleepTimer(null);
    onClose();
  };

  const formatRemaining = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/82 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] shadow-2xl p-6 text-white space-y-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-600/20 text-violet-400 border border-violet-500/30">
              <Moon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base tracking-tight">Sleep Timer</h3>
              <p className="text-xs text-neutral-400">Stop playback automatically</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Current Timer Status (if active) */}
        {sleepTimerRemaining !== null && sleepTimerRemaining > 0 && (
          <div className="flex items-center justify-between p-3 rounded-2xl bg-violet-950/40 border border-violet-500/30">
            <div className="flex items-center gap-2 text-violet-300">
              <Clock className="w-4 h-4 animate-pulse" />
              <span className="text-xs font-semibold">Active:</span>
              <span className="text-xs font-mono font-bold text-white">
                {formatRemaining(sleepTimerRemaining)} remaining
              </span>
            </div>
            <button
              onClick={handleCancelTimer}
              className="text-[11px] font-bold text-rose-400 hover:text-rose-300 transition px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20"
            >
              Turn Off
            </button>
          </div>
        )}

        {/* Presets List */}
        <div className="space-y-1.5">
          <button
            onClick={handleEndOfTrack}
            className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 hover:border-violet-500/30 border border-transparent text-xs font-semibold transition"
          >
            <span>End of current song</span>
            <Timer className="w-4 h-4 text-violet-400" />
          </button>

          {presetOptions.map((opt) => (
            <button
              key={opt.minutes}
              onClick={() => handleSelectMinutes(opt.minutes)}
              className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 hover:border-violet-500/30 border border-transparent text-xs font-semibold transition"
            >
              <span>{opt.label}</span>
              <span className="text-[11px] text-neutral-400">{opt.minutes}m</span>
            </button>
          ))}
        </div>

        {/* Custom Minutes Input */}
        <form onSubmit={handleCustomSubmit} className="pt-2 border-t border-white/5 flex gap-2">
          <input
            type="number"
            min={1}
            max={360}
            placeholder="Custom (e.g. 20 min)..."
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            className="flex-1 px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500 transition"
          />
          <button
            type="submit"
            disabled={!customMinutes || parseInt(customMinutes, 10) <= 0}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-bold text-white transition shadow-md shadow-violet-900/30"
          >
            Set
          </button>
        </form>

        {sleepTimerRemaining !== null && (
          <button
            onClick={handleCancelTimer}
            className="w-full py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-bold transition border border-rose-500/20"
          >
            Cancel Sleep Timer
          </button>
        )}
      </div>
    </div>
  );
};
