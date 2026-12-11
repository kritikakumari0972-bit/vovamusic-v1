import React, { useState, useEffect, useRef, useCallback } from 'react';
import { usePlayer } from '../../services/player/playerContext';
import { Track } from '../../types/music';
import {
  CompanionSceneController,
  CompanionAction,
  CompanionFeeling,
} from '../three/CompanionModel3D';

interface CompanionReaction {
  feeling: CompanionFeeling;
  action: CompanionAction;
  expressionEmoji: string;
  label: string;
  reply: string;
  burstEmojis: string[];
  isAi?: boolean;
}

const EXPRESSIVE_POSES: CompanionReaction[] = [
  {
    feeling: 'romantic',
    action: 'sit',
    expressionEmoji: '🥰',
    label: 'Dreamy',
    reply: 'Chilling on my glowing moon… ready for a late-night banger.',
    burstEmojis: ['🥰', '🌙', '💖'],
  },
  {
    feeling: 'laughing',
    action: 'laugh',
    expressionEmoji: '😂',
    label: 'Giggling',
    reply: 'Haha that beat literally tickled my headphones!',
    burstEmojis: ['😂', '🤣', '✨'],
  },
  {
    feeling: 'blush',
    action: 'fly',
    expressionEmoji: '🦋',
    label: 'Floating',
    reply: 'Wings out! Floating above the playlist like it’s a movie scene.',
    burstEmojis: ['🦋', '💖', '✨'],
  },
  {
    feeling: 'hyped',
    action: 'headbang',
    expressionEmoji: '🤘',
    label: 'Rocking Out',
    reply: 'Turn that bass up until the halo starts vibrating!',
    burstEmojis: ['🤘', '🔥', '⚡'],
  },
  {
    feeling: 'smug',
    action: 'moonwalk',
    expressionEmoji: '😎',
    label: 'Too Smooth',
    reply: 'Casual midnight moonwalk… yeah, I practice when you’re AFK.',
    burstEmojis: ['😎', '🪩', '✨'],
  },
  {
    feeling: 'dramatic',
    action: 'dramatic',
    expressionEmoji: '😭',
    label: 'Drama Queen',
    reply: 'Oh no, this emotional bridge just ruined my mascara!',
    burstEmojis: ['😭', '🎭', '💔'],
  },
  {
    feeling: 'chaotic',
    action: 'backflip',
    expressionEmoji: '🤩',
    label: 'Hyped Flip',
    reply: '10/10 mid-air backflip purely from music adrenaline!',
    burstEmojis: ['🤩', '⚡', '✨'],
  },
  {
    feeling: 'vibing',
    action: 'dance',
    expressionEmoji: '🎧',
    label: 'DJ Mode',
    reply: 'Locked in on the decks—this rhythm is undefeated.',
    burstEmojis: ['🎧', '🎶', '💜'],
  },
];

export const RomanticCornerAccent: React.FC = () => {
  const { currentTrack, isPlaying } = usePlayer();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CompanionSceneController | null>(null);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const aiCooldownUntilRef = useRef<number>(0);

  const poseIdxRef = useRef(0);
  const tapCountRef = useRef(0);
  const lastTrackIdRef = useRef<string | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const trackRef = useRef<Track | null>(currentTrack);
  const currentActionRef = useRef<CompanionAction>('sit');
  const currentFeelingRef = useRef<CompanionFeeling>('romantic');

  isPlayingRef.current = isPlaying;
  trackRef.current = currentTrack;

  const [enabled, setEnabled] = useState<boolean>(() => {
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
  const [showBubble, setShowBubble] = useState(true);
  const [reaction, setReaction] = useState<CompanionReaction>(EXPRESSIVE_POSES[0]);

  useEffect(() => {
    const onToggle = (ev: Event) => {
      const next = (ev as CustomEvent)?.detail?.enabled;
      if (typeof next === 'boolean') {
        setEnabled(next);
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'novamusic_companion_enabled') {
        setEnabled(ev.newValue === 'true');
      }
    };
    window.addEventListener('novamusic:companion-toggle', onToggle);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('novamusic:companion-toggle', onToggle);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const applyPoseToScene = useCallback((next: CompanionReaction, showToast: boolean) => {
    currentActionRef.current = next.action;
    currentFeelingRef.current = next.feeling;
    setReaction(next);

    controllerRef.current?.updateState(
      {
        action: next.action,
        feeling: next.feeling,
        isPlaying: isPlayingRef.current,
        expressionEmoji: next.expressionEmoji,
      },
      next.burstEmojis
    );

    if (showToast && next.reply) {
      setShowBubble(true);
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = setTimeout(() => {
        setShowBubble(false);
      }, 4800);
    }
  }, []);

  // Server-side Gemini AI choreography & witty punchlines
  const triggerAiChoreography = useCallback(
    async (
      eventType: string,
      opts?: {
        choice?: string;
        isFavorite?: boolean;
        showToast?: boolean;
        forceSpin?: boolean;
      }
    ) => {
      if (Date.now() < aiCooldownUntilRef.current) return;
      if (abortRef.current) abortRef.current.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      const t = trackRef.current;
      try {
        const res = await fetch('/api/ai/companion-react', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            eventType,
            trackTitle: t?.title || '',
            trackArtist: t?.artist || '',
            trackAlbum: t?.album || '',
            isPlaying: isPlayingRef.current,
            isFavorite: opts?.isFavorite,
            choice: opts?.choice || '',
            currentAction: currentActionRef.current,
            currentFeeling: currentFeelingRef.current,
            tapCount: tapCountRef.current,
          }),
        });

        if (res.status === 429) {
          aiCooldownUntilRef.current = Date.now() + 120000;
          return;
        }
        if (res.status === 503) {
          aiCooldownUntilRef.current = Date.now() + 30000;
          return;
        }

        const data = await res.json();
        if (ac.signal.aborted) return;

        if (data?.rateLimited) {
          aiCooldownUntilRef.current = Date.now() + 120000;
          return;
        }
        if (data?.fallback) {
          aiCooldownUntilRef.current = Date.now() + 120000;
          return;
        }

        if (res.ok && data?.success && data?.reaction) {
          const r = data.reaction as CompanionReaction;
          if (opts?.forceSpin || r.action === 'backflip' || r.action === 'fly') {
            controllerRef.current?.triggerSpin();
          }
          applyPoseToScene({ ...r, isAi: true }, opts?.showToast !== false);
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    },
    [applyPoseToScene]
  );

  // Initialize stable corner WebGL 3D Character Scene (only when enabled in Settings)
  useEffect(() => {
    if (!enabled) return;
    const container = mountRef.current;
    if (!container) return;

    let controller: CompanionSceneController | null = null;
    try {
      controller = new CompanionSceneController(container);
      controllerRef.current = controller;
      controller.burstEmojis(['🥰', '💖', '✨']);
    } catch {
      controllerRef.current = null;
    }

    bubbleTimerRef.current = setTimeout(() => setShowBubble(false), 5000);

    const onResize = () => controller?.handleResize();
    window.addEventListener('resize', onResize);

    // Global gentle eye/head tracking without moving her out of her corner
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const nx = (e.clientX - cx) / Math.max(240, window.innerWidth * 0.45);
      const ny = (e.clientY - cy) / Math.max(200, window.innerHeight * 0.45);
      controller?.setPointer(nx, ny);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const bootTimer = setTimeout(() => {
      void triggerAiChoreography('welcome', { showToast: true });
    }, 1100);

    return () => {
      clearTimeout(bootTimer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
      if (abortRef.current) abortRef.current.abort();
      controller?.dispose();
      controllerRef.current = null;
    };
  }, [enabled, triggerAiChoreography]);

  // Continuous rich 3D animations & feelings every 6.5s + AI funny refresh every 20s
  useEffect(() => {
    if (!enabled) return;
    const poseTimer = setInterval(() => {
      const candidates = isPlayingRef.current
        ? EXPRESSIVE_POSES.filter((p) => p.action !== 'sleep')
        : EXPRESSIVE_POSES;
      poseIdxRef.current = (poseIdxRef.current + 1) % candidates.length;
      applyPoseToScene(candidates[poseIdxRef.current], false);
    }, 6500);

    const aiTimer = setInterval(() => {
      void triggerAiChoreography('autonomous_vibe', { showToast: true });
    }, 20000);

    return () => {
      clearInterval(poseTimer);
      clearInterval(aiTimer);
    };
  }, [enabled, applyPoseToScene, triggerAiChoreography]);

  // Express lively emotions whenever track plays/changes/pauses
  useEffect(() => {
    if (!enabled) return;
    if (!currentTrack) {
      controllerRef.current?.updateState({
        action: currentActionRef.current,
        feeling: currentFeelingRef.current,
        isPlaying: false,
        expressionEmoji: reaction.expressionEmoji,
      });
      return;
    }

    if (currentTrack.id !== lastTrackIdRef.current) {
      lastTrackIdRef.current = currentTrack.id;
      controllerRef.current?.triggerSpin();
      poseIdxRef.current = (poseIdxRef.current + 1) % EXPRESSIVE_POSES.length;
      applyPoseToScene(EXPRESSIVE_POSES[poseIdxRef.current], true);
      void triggerAiChoreography('track_started', { showToast: true, forceSpin: true });
    } else if (!isPlaying) {
      applyPoseToScene(
        {
          feeling: 'dreamy',
          action: 'sleep',
          expressionEmoji: '😴',
          label: 'Snoozing',
          reply: `Paused “${currentTrack.title}” — taking a tiny moon nap.`,
          burstEmojis: ['😴', '🌙', '☁️'],
        },
        true
      );
      void triggerAiChoreography('track_paused', { showToast: true });
    } else {
      applyPoseToScene(
        {
          feeling: 'vibing',
          action: 'dance',
          expressionEmoji: '🎧',
          label: 'Vibing!',
          reply: `We’re back! Jamming to “${currentTrack.title}”.`,
          burstEmojis: ['🎧', '✨', '🎶'],
        },
        false
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack, isPlaying]);

  // React instantly with animations & feelings on Favorites & Menu/Filter choices
  useEffect(() => {
    const onFavChange = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.cleared) return;
      if (typeof detail?.isFavorite === 'boolean') {
        if (detail.isFavorite) {
          controllerRef.current?.triggerSpin();
          applyPoseToScene(
            {
              feeling: 'blush',
              action: 'fly',
              expressionEmoji: '😍',
              label: 'In Love',
              reply: 'Heart eyes! That one definitely belongs in Favorites!',
              burstEmojis: ['😍', '💖', '🦋', '✨'],
            },
            true
          );
        } else {
          applyPoseToScene(
            {
              feeling: 'dramatic',
              action: 'dramatic',
              expressionEmoji: '😭',
              label: 'Heartbroken',
              reply: 'Unliked?! My dramatic anime heart can barely survive this!',
              burstEmojis: ['😭', '💔', '🎭'],
            },
            true
          );
        }
        void triggerAiChoreography(detail.isFavorite ? 'liked_track' : 'unliked_track', {
          isFavorite: detail.isFavorite,
          showToast: true,
          forceSpin: detail.isFavorite,
        });
      }
    };

    const onUserChoice = (ev: Event) => {
      const choice = String((ev as CustomEvent)?.detail?.choice || '');
      if (!choice) return;
      poseIdxRef.current = (poseIdxRef.current + 1) % EXPRESSIVE_POSES.length;
      applyPoseToScene(EXPRESSIVE_POSES[poseIdxRef.current], false);
      void triggerAiChoreography('user_choice', {
        choice,
        showToast: true,
        forceSpin: choice === 'refresh-mix',
      });
    };

    window.addEventListener('novamusic:favorites-changed', onFavChange);
    window.addEventListener('novamusic:user-choice', onUserChoice);
    return () => {
      window.removeEventListener('novamusic:favorites-changed', onFavChange);
      window.removeEventListener('novamusic:user-choice', onUserChoice);
    };
  }, [applyPoseToScene, triggerAiChoreography]);

  const handleCharacterTap = () => {
    tapCountRef.current += 1;
    controllerRef.current?.triggerSpin();
    poseIdxRef.current = (poseIdxRef.current + 1) % EXPRESSIVE_POSES.length;
    applyPoseToScene(EXPRESSIVE_POSES[poseIdxRef.current], true);
    void triggerAiChoreography('user_tapped', { showToast: true, forceSpin: true });
  };

  if (!enabled) return null;

  return (
    <div className="fixed bottom-[140px] md:bottom-[92px] xl:bottom-3 right-2.5 xl:right-4 z-30 select-none pointer-events-none flex flex-col items-end">
      {/* Compact Self-Fading Funny Speech Bubble */}
      {showBubble && reaction.reply && (
        <div className="companion-bubble-in mb-1 max-w-[225px] sm:max-w-[248px] rounded-2xl bg-[var(--nm-surface-elevated)] border border-pink-400/35 px-3 py-2 shadow-xl">
          <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px] font-bold tracking-wide text-pink-400">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true">{reaction.expressionEmoji}</span>
              <span>{reaction.label}</span>
            </span>
            {reaction.isAi && (
              <span className="text-[9px] uppercase tracking-wider text-cyan-300/90 font-semibold">
                AI
              </span>
            )}
          </div>
          <p className="text-[11px] leading-snug text-neutral-100 font-medium">
            {reaction.reply}
          </p>
        </div>
      )}

      {/* Calm Corner 3D Interactive Companion Showcase + Live Feeling Badge */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`3D animated music companion (${reaction.label}). Click for a new move.`}
        onClick={handleCharacterTap}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCharacterTap();
          }
        }}
        className="pointer-events-auto cursor-pointer relative w-[150px] h-[150px] sm:w-[178px] sm:h-[178px] rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400/70"
      >
        <div ref={mountRef} className="w-full h-full" />
        <div className="pointer-events-none absolute bottom-1 right-1 inline-flex items-center gap-1 rounded-full bg-[var(--nm-surface-elevated)] border border-pink-400/30 px-2 py-0.5 text-[10px] font-semibold text-pink-400 shadow-sm">
          <span aria-hidden="true">{reaction.expressionEmoji}</span>
          <span>{reaction.label}</span>
        </div>
      </div>
    </div>
  );
};
