import { useEffect, useState } from 'react';

export type AnimatedPresencePhase = 'closed' | 'entering' | 'open' | 'exiting';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Keeps lazily loaded modals / drawers mounted cleanly through their GPU-composited
 * exit transition so minimize, close, and dismiss animations never cut off abruptly.
 */
export function useAnimatedPresence(isOpen: boolean, exitDurationMs = 240) {
  const [mounted, setMounted] = useState(isOpen);
  const [phase, setPhase] = useState<AnimatedPresencePhase>(isOpen ? 'open' : 'closed');

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      setPhase('entering');
      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(() => setPhase('open'))
        : undefined;
      return () => {
        if (raf !== undefined && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(raf);
        }
      };
    }

    if (!mounted) {
      setPhase('closed');
      return;
    }

    if (prefersReducedMotion() || exitDurationMs <= 0) {
      setMounted(false);
      setPhase('closed');
      return;
    }

    setPhase('exiting');
    const timer = window.setTimeout(() => {
      setMounted(false);
      setPhase('closed');
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [isOpen, exitDurationMs, mounted]);

  return {
    mounted,
    exiting: phase === 'exiting',
    entering: phase === 'entering',
    phase,
  };
}
