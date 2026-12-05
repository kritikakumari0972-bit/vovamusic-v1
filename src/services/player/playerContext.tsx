import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Track, RepeatMode, PlaybackSource, DownloadedItem } from '../../types/music';
import { dbService } from '../storage/indexedDbService';
import { YouTubeService } from '../api/youtubeService';
import {
  classifyTrackVibe,
  STRICT_ISOLATED_VIBES,
  getVibeClusterDisplayName,
  filterQueueForTrackVibe,
} from '../../utils/vibeClassifier';
import {
  audioEqualizerEngine,
  EqPresetId,
} from './audioEqualizerEngine';
import {
  computeEqualPowerGains,
  loadPersistedCrossfadeSeconds,
  savePersistedCrossfadeSeconds,
  shouldTriggerAutoCrossfade,
} from './crossfadeUtils';
import { resolveApiUrl } from '../../utils/apiBase';

export interface ExternalVideoController {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (volume: number, isMuted: boolean) => void;
  setPlaybackRate: (speed: number) => void;
}

interface DownloadProgress {
  trackId: string;
  progressPercent: number;
  totalBytes: number;
  receivedBytes: number;
  status: 'downloading' | 'completed' | 'error';
  errorMessage?: string;
  phaseLabel?: string;
  blobUrl?: string;
  downloadUrl?: string;
  filename?: string;
  needsCookies?: boolean;
  youtubeUrl?: string;
  code?: string;
}

interface PlayerTimeContextType {
  currentTime: number;
  duration: number;
}

const PlayerTimeContext = createContext<PlayerTimeContextType>({
  currentTime: 0,
  duration: 0,
});

interface PlayerContextType {
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isVideoResolving: boolean;
  volume: number;
  volumeBoost: number;
  isMuted: boolean;
  audioMasterMode: 'hifi' | 'bass_boost' | 'vocal' | 'flat';
  eqEnabled: boolean;
  eqBands: number[];
  eqPreset: EqPresetId;
  showEqualizerModal: boolean;
  repeatMode: RepeatMode;
  isShuffled: boolean;
  queue: Track[];
  queueIndex: number;
  activeSource: PlaybackSource | null;
  activeVideoId: string | null;
  showFullPlayer: boolean;
  showLyricsModal: boolean;
  showQueueDrawer: boolean;
  inPlayerVideoMode: boolean;
  downloadProgressMap: Record<string, DownloadProgress>;
  playbackError: string | null;
  isOfflinePlayback: boolean;
  sleepTimerRemaining: number | null;
  playbackSpeed: number;
  crossfadeSeconds: number;
  userInterestCluster: string | null;
  userInterestUpcoming: Track[];

  // Actions
  setSleepTimer: (minutes: number | 'end_of_track' | null) => void;
  setPlaybackSpeed: (speed: number) => void;
  setCrossfadeSeconds: (seconds: number) => void;
  seekBy: (deltaSeconds: number) => void;
  dismissPlaybackError: () => void;
  playTrack: (track: Track, newQueue?: Track[], source?: 'search' | 'queue' | 'autoplay' | 'default') => Promise<void>;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  setIsBuffering: (buffering: boolean) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  seekTo: (seconds: number) => void;
  setVolumeLevel: (volume: number) => void;
  setVolumeBoostLevel: (boost: number) => void;
  setAudioMasterMode: (mode: 'hifi' | 'bass_boost' | 'vocal' | 'flat') => void;
  setEqEnabled: (enabled: boolean) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  applyEqPreset: (presetId: EqPresetId) => void;
  resetEq: () => void;
  setShowEqualizerModal: (show: boolean) => void;
  toggleMute: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  addToQueue: (track: Track) => void;
  playNext: (track: Track) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  playQueueIndex: (index: number) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  refreshUserInterestUpcoming: () => void;
  switchPlaybackSource: (source: PlaybackSource) => void;
  toggleInPlayerVideo: () => void;
  setInPlayerVideoMode: (mode: boolean) => void;
  suspendAudioForVideo: (suspended: boolean, resumeSeekTime?: number, forTrackId?: string) => void;
  registerVideoController: (controller: ExternalVideoController | null) => void;
  handleExternalVideoEnded: () => void;
  setShowFullPlayer: (show: boolean) => void;
  setShowLyricsModal: (show: boolean) => void;
  setShowQueueDrawer: (show: boolean) => void;
  downloadTrack: (track: Track, source?: PlaybackSource) => Promise<boolean>;
  downloadVideo: (track: Track, explicitVideoId?: string) => Promise<boolean>;
  downloadOpenVideo: (videoItem: { id: string; title: string; artist: string; videoUrl: string; thumbnailUrl: string; durationSeconds: number; resolution: string; youtubeVideoId?: string }) => Promise<boolean>;
  deleteDownloadedTrack: (downloadId: string) => Promise<void>;
  playDownloadedItem: (item: DownloadedItem) => void;
}

const PlayerContext = createContext<PlayerContextType | null>(null);

const PlayerTimeBridge: React.FC<{
  subscribe: (cb: (time: number, dur: number) => void) => () => void;
  getSnapshot: () => PlayerTimeContextType;
  children: React.ReactNode;
}> = ({ subscribe, getSnapshot, children }) => {
  const [timeState, setTimeState] = useState<PlayerTimeContextType>(getSnapshot);

  useEffect(() => {
    return subscribe((currentTime, duration) => {
      setTimeState((prev) =>
        prev.currentTime === currentTime && prev.duration === duration
          ? prev
          : { currentTime, duration }
      );
    });
  }, [subscribe]);

  return (
    <PlayerTimeContext.Provider value={timeState}>
      {children}
    </PlayerTimeContext.Provider>
  );
};

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const timeSubscribersRef = useRef<Set<(time: number, dur: number) => void>>(new Set());

  const notifyTimeSubscribers = useCallback(() => {
    const t = currentTimeRef.current;
    const d = durationRef.current;
    timeSubscribersRef.current.forEach((cb) => cb(t, d));
  }, []);

  const subscribeTime = useCallback((cb: (time: number, dur: number) => void) => {
    timeSubscribersRef.current.add(cb);
    return () => {
      timeSubscribersRef.current.delete(cb);
    };
  }, []);

  const getTimeSnapshot = useCallback(
    () => ({ currentTime: currentTimeRef.current, duration: durationRef.current }),
    []
  );

  const setCurrentTime = useCallback(
    (time: number) => {
      currentTimeRef.current = time;
      notifyTimeSubscribers();
    },
    [notifyTimeSubscribers]
  );

  const setDuration = useCallback(
    (dur: number) => {
      durationRef.current = dur;
      notifyTimeSubscribers();
    },
    [notifyTimeSubscribers]
  );
  const [initialEqState] = useState(() => audioEqualizerEngine.getState());
  const [volume, setVolume] = useState(1.0); // 100% full master volume by default
  const [volumeBoost, setVolumeBoost] = useState(initialEqState.preampBoost); // 1.0 to 1.5x boost
  const [audioMasterMode, setAudioMasterModeState] = useState<'hifi' | 'bass_boost' | 'vocal' | 'flat'>(
    initialEqState.preset === 'bass_boost' ||
      initialEqState.preset === 'vocal' ||
      initialEqState.preset === 'flat'
      ? initialEqState.preset
      : 'hifi'
  );
  const [eqEnabled, setEqEnabledState] = useState<boolean>(initialEqState.enabled);
  const [eqBands, setEqBands] = useState<number[]>(initialEqState.bands);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEqState.preset);
  const [isMuted, setIsMuted] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isShuffled, setIsShuffled] = useState(false);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [activeSource, setActiveSource] = useState<PlaybackSource | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [isVideoResolving, setIsVideoResolving] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isOfflinePlayback, setIsOfflinePlayback] = useState(false);
  const [inPlayerVideoMode, setInPlayerVideoMode] = useState(false);

  // Modals & Panels (No separate video session modal!)
  const [showFullPlayer, setShowFullPlayer] = useState(false);
  const [showLyricsModal, setShowLyricsModal] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [showEqualizerModal, setShowEqualizerModal] = useState(false);

  // Downloads tracking
  const [downloadProgressMap, setDownloadProgressMap] = useState<Record<string, DownloadProgress>>({});

  // Sleep Timer, Speed & Crossfade state
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState<number | null>(null);
  const sleepTimerEndRef = useRef<number | null>(null);
  const [playbackSpeed, setPlaybackSpeedState] = useState<number>(1.0);
  const playbackSpeedRef = useRef<number>(1.0);
  const [crossfadeSeconds, setCrossfadeSecondsState] = useState<number>(() =>
    loadPersistedCrossfadeSeconds()
  );
  const crossfadeSecondsRef = useRef<number>(crossfadeSeconds);
  crossfadeSecondsRef.current = crossfadeSeconds;

  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);
  const playbackSessionIdRef = useRef(0);
  const errorRetryCountRef = useRef(0);
  const errorRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoplaySkipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioSuspendedForVideoRef = useRef(false);
  const externalVideoControllerRef = useRef<ExternalVideoController | null>(null);

  const crossfadeTriggeredForSessionRef = useRef(false);
  const mountFreshAudioRef = useRef<((skipOldTeardown?: boolean) => HTMLAudioElement) | null>(null);
  const detachCurrentListenersRef = useRef<(() => void) | null>(null);
  const outgoingFadeStateRef = useRef<{
    audio: HTMLAudioElement;
    blobUrl: string | null;
    eqCleanup: (() => void) | null;
    timer: ReturnType<typeof setInterval> | null;
    startVolumeFactor: number;
    startMs: number;
    durationMs: number;
  } | null>(null);
  const incomingFadeStateRef = useRef<{
    audio: HTMLAudioElement;
    timer: ReturnType<typeof setInterval> | null;
    startMs: number | null;
    durationMs: number;
  } | null>(null);

  const activeVideoIdRef = useRef<string | null>(activeVideoId);
  activeVideoIdRef.current = activeVideoId;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  const queueRef = useRef<Track[]>(queue);
  queueRef.current = queue;
  const unshuffledQueueOrderRef = useRef<Track[]>([]);
  const queueIndexRef = useRef<number>(queueIndex);
  queueIndexRef.current = queueIndex;
  const isShuffledRef = useRef<boolean>(isShuffled);
  isShuffledRef.current = isShuffled;
  const isMutedRef = useRef<boolean>(isMuted);
  isMutedRef.current = isMuted;
  const volumeRef = useRef<number>(volume);
  volumeRef.current = volume;

  // Intelligent User Interest Autoplay Flow (Always active across all functions)
  const [userInterestCluster, setUserInterestCluster] = useState<string | null>(null);
  const [userInterestUpcoming, setUserInterestUpcoming] = useState<Track[]>([]);
  const userInterestUpcomingRef = useRef<Track[]>([]);
  const recentPlayedKeysRef = useRef<Set<string>>(new Set());
  const recentPlayedTitlesRef = useRef<string[]>([]);
  const recentArtistKeysRef = useRef<string[]>([]);
  const engagedArtistsRef = useRef<Map<string, number>>(new Map());
  const engagedTracksRef = useRef<string[]>([]);
  const skippedArtistCountsRef = useRef<Map<string, number>>(new Map());
  const maxPlaybackPositionRef = useRef<number>(0);
  const prewarmedTrackIdRef = useRef<string>('');
  const recordedOutcomeSessionRef = useRef<number>(-1);
  const isFetchingInterestRef = useRef<boolean>(false);
  const interestFetchSeqRef = useRef<number>(0);
  const lastPlaySourceRef = useRef<'search' | 'queue' | 'autoplay' | 'default'>('default');
  const consecutiveAutoplayErrorsRef = useRef<number>(0);

  useEffect(() => {
    userInterestUpcomingRef.current = userInterestUpcoming;
  }, [userInterestUpcoming]);

  const normalizeTrackIdentityKey = (title?: string): string => {
    return String(title || '')
      .toLowerCase()
      .replace(/\s*[\(\[][^)\]]*[\)\]]\s*/g, ' ')
      .replace(/\b(feat\.?|ft\.?|from|lofi|slowed|reverb|remix|version)\b/gi, ' ')
      .replace(/[^a-z0-9]/g, '');
  };

  const getPrimaryArtistName = (artist?: string): string => {
    return String(artist || '')
      .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\bwith\b/i)[0]
      ?.trim() || '';
  };

  const getPrimaryArtistKey = (artist?: string): string => {
    return getPrimaryArtistName(artist)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  };

  const recordPlayedTrack = (track: Track) => {
    if (!track) return;
    if (track.id) recentPlayedKeysRef.current.add(track.id);
    const titleKey = normalizeTrackIdentityKey(track.title);
    if (titleKey) recentPlayedKeysRef.current.add(titleKey);
    const aKey = getPrimaryArtistKey(track.artist);
    if (aKey) {
      recentArtistKeysRef.current = [aKey, ...recentArtistKeysRef.current.filter((x) => x !== aKey)].slice(0, 6);
    }
    const cleanTitle = String(track.title || '').trim();
    if (cleanTitle) {
      recentPlayedTitlesRef.current = [
        cleanTitle,
        ...recentPlayedTitlesRef.current.filter(
          (t) => normalizeTrackIdentityKey(t) !== titleKey
        ),
      ].slice(0, 60);
    }
    // Keep memory bounded while holding ~60 recent tracks so nothing repeats soon
    if (recentPlayedKeysRef.current.size > 160) {
      const keep = new Set<string>();
      for (const t of recentPlayedTitlesRef.current.slice(0, 45)) {
        const k = normalizeTrackIdentityKey(t);
        if (k) keep.add(k);
      }
      recentPlayedKeysRef.current = keep;
    }
  };

  const recordListenOutcome = (reason: 'complete' | 'manual_switch') => {
    const prev = currentTrackRef.current;
    if (!prev) return;
    if (recordedOutcomeSessionRef.current === playbackSessionIdRef.current) return;
    recordedOutcomeSessionRef.current = playbackSessionIdRef.current;
    const primaryArtist = getPrimaryArtistName(prev.artist);
    const artistKey = getPrimaryArtistKey(prev.artist);
    if (!primaryArtist || !artistKey) return;

    const listenedSec = Math.max(
      maxPlaybackPositionRef.current,
      audioElementRef.current?.currentTime || 0,
      currentTimeRef.current || 0
    );
    const totalDur = Math.max(
      durationRef.current || 0,
      prev.durationSeconds || 0,
      180
    );
    const ratio = listenedSec / totalDur;

    if (reason === 'complete' || listenedSec >= 45 || ratio >= 0.48) {
      engagedArtistsRef.current.set(
        primaryArtist,
        Math.min(6, (engagedArtistsRef.current.get(primaryArtist) || 0) + 1)
      );
      const tTitle = String(prev.title || '').trim();
      if (tTitle) {
        engagedTracksRef.current = [
          tTitle,
          ...engagedTracksRef.current.filter((t) => t.toLowerCase() !== tTitle.toLowerCase()),
        ].slice(0, 12);
      }
      const prevSkips = skippedArtistCountsRef.current.get(artistKey) || 0;
      if (prevSkips > 0) {
        if (prevSkips <= 1) skippedArtistCountsRef.current.delete(artistKey);
        else skippedArtistCountsRef.current.set(artistKey, prevSkips - 1);
      }
    } else if (reason === 'manual_switch' && totalDur >= 65 && listenedSec >= 2 && listenedSec < 22) {
      skippedArtistCountsRef.current.set(
        artistKey,
        Math.min(5, (skippedArtistCountsRef.current.get(artistKey) || 0) + 1)
      );
    }
  };

  const resolveTrackAudioStreamUrl = (track: Track): string => {
    const isPreviewUrl = (u?: string) =>
      !!u && /dzcdn\.net|itunes\.apple\.com|audio-ssl\.itunes|apple\.com\/.*preview|_96\.mp4/i.test(u);

    const candidateSource =
      track.availableSources.find((s) => s.streamUrl && s.streamUrl.startsWith('/api/stream/audio') && !isPreviewUrl(s.streamUrl)) ||
      track.availableSources.find((s) => s.isFullTrack !== false && s.streamUrl && s.streamUrl.startsWith('http') && !isPreviewUrl(s.streamUrl)) ||
      track.availableSources.find((s) => s.streamUrl && s.streamUrl.startsWith('/api/')) ||
      track.availableSources[0];

    const attachedStream = candidateSource?.streamUrl || '';
    const saavnSource =
      candidateSource?.provider === 'saavn'
        ? candidateSource
        : track.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
    const saavnTrackId = saavnSource?.providerTrackId || '';

    let chosen = '';
    if (attachedStream.startsWith('/api/stream/audio')) {
      chosen = attachedStream;
      if (saavnTrackId && !chosen.includes('saavnId=')) {
        chosen += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
      }
    } else if (attachedStream.startsWith('http') && !isPreviewUrl(attachedStream)) {
      chosen = `/api/stream/audio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&streamUrl=${encodeURIComponent(attachedStream)}`;
      if (saavnTrackId) chosen += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
    } else {
      chosen = `/api/stream/audio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
      if (saavnTrackId) chosen += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
    }
    return resolveApiUrl(chosen);
  };

  // Hydrate recent listening memory on mount so even fresh sessions respect real user history & favorites
  useEffect(() => {
    dbService
      .getHistory(35)
      .then((hist) => {
        for (const item of hist) {
          if (item?.track?.id) recentPlayedKeysRef.current.add(item.track.id);
          const k = normalizeTrackIdentityKey(item?.track?.title);
          if (k) recentPlayedKeysRef.current.add(k);
          const title = String(item?.track?.title || '').trim();
          if (title && !recentPlayedTitlesRef.current.includes(title)) {
            recentPlayedTitlesRef.current.push(title);
          }
        }
        recentPlayedTitlesRef.current = recentPlayedTitlesRef.current.slice(0, 40);
      })
      .catch(() => {});
  }, []);

  const buildTasteQueryUrl = async (track: Track): Promise<string> => {
    const artistWeights = new Map<string, number>();
    const genreWeights = new Map<string, number>();
    const tasteTrackSet = new Set<string>(engagedTracksRef.current.slice(0, 5));
    const seedArtistKey = getPrimaryArtistKey(track.artist);

    const addArtistWeight = (rawArtist?: string, weight = 1) => {
      const primary = getPrimaryArtistName(rawArtist);
      if (
        !primary ||
        primary.length < 2 ||
        /^(various artists?|unknown artist|t-?series|zee music|sony music)$/i.test(primary)
      ) {
        return;
      }
      const pKey = getPrimaryArtistKey(primary);
      if (pKey && pKey !== seedArtistKey && (skippedArtistCountsRef.current.get(pKey) || 0) >= 2) {
        return;
      }
      artistWeights.set(primary, (artistWeights.get(primary) || 0) + weight);
    };

    const addGenreWeight = (rawGenre?: string, weight = 1) => {
      const g = String(rawGenre || '')
        .replace(/\s*flow$/i, '')
        .replace(/\s*·\s*personalized$/i, '')
        .trim();
      if (!g || g.length < 2 || /^music$/i.test(g)) return;
      genreWeights.set(g, (genreWeights.get(g) || 0) + weight);
    };

    addArtistWeight(track.artist, 2);
    addGenreWeight(track.genre, 2);

    const activeVibe = classifyTrackVibe(track);
    const isStrictVibeSeed = Boolean(activeVibe && STRICT_ISOLATED_VIBES.has(activeVibe));

    if (!isStrictVibeSeed) {
      engagedArtistsRef.current.forEach((score, artistName) => {
        addArtistWeight(artistName, score * 2);
      });

      try {
        const [favorites, playlists, history] = await Promise.all([
          dbService.getFavorites().catch(() => [] as Track[]),
          dbService.getPlaylists().catch(() => []),
          dbService.getHistory(45).catch(() => [] as { id: string; track: Track; timestamp: number }[]),
        ]);
        for (const fav of favorites.slice(0, 24)) {
          const fv = classifyTrackVibe(fav);
          if (activeVibe && fv && fv !== activeVibe) continue;
          addArtistWeight(fav.artist, 4);
          addGenreWeight(fav.genre, 2);
          if (fav.title) tasteTrackSet.add(fav.title.trim());
        }
        for (const pl of playlists.slice(0, 6)) {
          for (const pt of (pl?.tracks || []).slice(0, 12)) {
            const pv = classifyTrackVibe(pt);
            if (activeVibe && pv && pv !== activeVibe) continue;
            addArtistWeight(pt.artist, 3);
            addGenreWeight(pt.genre, 2);
            if (pt.title) tasteTrackSet.add(pt.title.trim());
          }
        }
        history.slice(0, 35).forEach((entry, idx) => {
          const ht = entry?.track;
          if (!ht) return;
          const hv = classifyTrackVibe(ht);
          if (activeVibe && hv && hv !== activeVibe) return;
          addArtistWeight(ht.artist, idx < 10 ? 2 : 1);
          addGenreWeight(ht.genre, 1);
          if (idx < 8 && ht.title) tasteTrackSet.add(ht.title.trim());
        });
      } catch {}
    }

    const topTasteArtists = Array.from(artistWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)
      .slice(0, 7);

    const topTasteGenres = Array.from(genreWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([g]) => g)
      .slice(0, 4);

    const avoidArtists = Array.from(skippedArtistCountsRef.current.entries())
      .filter(([aKey, cnt]) => cnt >= 1 && aKey !== seedArtistKey)
      .map(([aKey]) => aKey)
      .slice(0, 6);

    const excludePool = new Set<string>(recentPlayedTitlesRef.current.slice(0, 35));
    for (const qTrack of queueRef.current.slice(0, 20)) {
      if (qTrack?.title) excludePool.add(qTrack.title.trim());
    }
    if (track?.title) excludePool.add(track.title.trim());

    const resolvedGenreParam =
      String(track.genre || '').replace(/\s*flow$/i, '').trim() || activeVibe || '';

    const sessionSeed = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const params = new URLSearchParams({
      trackTitle: track.title || '',
      artist: track.artist || '',
      genre: resolvedGenreParam,
      language: track.language || '',
      tasteArtists: topTasteArtists.join(','),
      tasteGenres: topTasteGenres.join(','),
      tasteTracks: Array.from(tasteTrackSet).slice(0, 8).join('||'),
      avoidArtists: avoidArtists.join(','),
      excludeTitles: Array.from(excludePool).slice(0, 45).join('||'),
      sessionSeed,
    });
    return `/api/recommendations/user-interest?${params.toString()}`;
  };

  const filterUnplayedFreshTracks = (
    candidates: Track[],
    seedTrack?: Track | null,
    existingBuffer: Track[] = []
  ): Track[] => {
    const seen = new Set<string>(recentPlayedKeysRef.current);
    for (const qt of queueRef.current) {
      if (qt?.id) seen.add(qt.id);
      const k = normalizeTrackIdentityKey(qt?.title);
      if (k) seen.add(k);
    }
    for (const bt of existingBuffer) {
      if (bt?.id) seen.add(bt.id);
      const k = normalizeTrackIdentityKey(bt?.title);
      if (k) seen.add(k);
    }
    if (seedTrack?.id) seen.add(seedTrack.id);
    if (seedTrack?.title) {
      const k = normalizeTrackIdentityKey(seedTrack.title);
      if (k) seen.add(k);
    }

    const out: Track[] = [];
    for (const t of candidates) {
      if (!t || !t.title) continue;
      const tKey = normalizeTrackIdentityKey(t.title);
      if ((t.id && seen.has(t.id)) || (tKey && seen.has(tKey))) continue;
      if (t.id) seen.add(t.id);
      if (tKey) seen.add(tKey);
      out.push(t);
    }
    return out;
  };

  const pickRandomizedInterestTrack = (
    pool: Track[],
    seedTrack?: Track | null
  ): { nextSong: Track | null; remaining: Track[] } => {
    if (!pool || pool.length === 0) return { nextSong: null, remaining: [] };
    const curId = seedTrack?.id;
    const curTitleKey = normalizeTrackIdentityKey(seedTrack?.title);
    const curArtistKey = getPrimaryArtistKey(seedTrack?.artist);
    const recentArtistSet = new Set(recentArtistKeysRef.current.slice(0, 2));
    if (curArtistKey) recentArtistSet.add(curArtistKey);

    const unseen = pool.filter((t) => {
      if (!t || t.id === curId) return false;
      const tk = normalizeTrackIdentityKey(t.title);
      if (curTitleKey && tk === curTitleKey) return false;
      return !recentPlayedKeysRef.current.has(t.id) && (!tk || !recentPlayedKeysRef.current.has(tk));
    });

    const usable = unseen.length > 0 ? unseen : pool.filter((t) => t && t.id !== curId);
    if (usable.length === 0) return { nextSong: null, remaining: [] };

    const nonSkipped = usable.filter(
      (t) => (skippedArtistCountsRef.current.get(getPrimaryArtistKey(t.artist)) || 0) < 1
    );
    const eligible = nonSkipped.length > 0 ? nonSkipped : usable;

    const freshArtist = eligible.filter(
      (t) => !recentArtistSet.has(getPrimaryArtistKey(t.artist))
    );
    const nonRepeatSeedArtist = curArtistKey
      ? eligible.filter((t) => getPrimaryArtistKey(t.artist) !== curArtistKey)
      : eligible;
    const candidatePool =
      freshArtist.length > 0
        ? freshArtist
        : nonRepeatSeedArtist.length > 0
        ? nonRepeatSeedArtist
        : eligible;

    // Weighted selection over top 5 matches so top user-interest tracks lead while staying dynamic
    const candidateWindow = candidatePool.slice(0, Math.min(5, candidatePool.length));
    const weights = candidateWindow.map((_, idx) => candidateWindow.length - idx + 1);
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    let roll = Math.random() * totalWeight;
    let chosen = candidateWindow[0];
    for (let i = 0; i < candidateWindow.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        chosen = candidateWindow[i];
        break;
      }
    }
    const remaining = pool.filter((t) => t && t.id !== chosen.id);
    return { nextSong: chosen, remaining };
  };

  const fetchUserInterestTracks = async (
    track: Track,
    options?: { append?: boolean; forceRefresh?: boolean }
  ) => {
    const append = Boolean(options?.append);
    const forceRefresh = Boolean(options?.forceRefresh);
    if (isFetchingInterestRef.current && append && !forceRefresh) return;
    const fetchSeq = append && !forceRefresh ? interestFetchSeqRef.current : ++interestFetchSeqRef.current;
    isFetchingInterestRef.current = true;
    try {
      const url = await buildTasteQueryUrl(track);
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        // Discard stale responses if user already switched tracks
        if (fetchSeq !== interestFetchSeqRef.current) return;
        if (append && currentTrackRef.current?.id !== track.id) return;

        if (data.clusterName) setUserInterestCluster(data.clusterName);
        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
          const seedVibe = classifyTrackVibe(track);
          const filteredByVibe = seedVibe
            ? STRICT_ISOLATED_VIBES.has(seedVibe)
              ? data.tracks.filter((t: Track) => classifyTrackVibe(t) === seedVibe)
              : filterQueueForTrackVibe(track, data.tracks).filter((t: Track) => t.id !== track.id)
            : data.tracks;
          const usableTracks =
            filteredByVibe.length > 0
              ? filteredByVibe
              : seedVibe && STRICT_ISOLATED_VIBES.has(seedVibe)
              ? []
              : data.tracks;
          if (usableTracks.length === 0) return;

          if (append) {
            const additions = filterUnplayedFreshTracks(
              usableTracks,
              track,
              userInterestUpcomingRef.current
            );
            if (additions.length > 0) {
              const merged = [...userInterestUpcomingRef.current, ...additions].slice(0, 24);
              userInterestUpcomingRef.current = merged;
              setUserInterestUpcoming(merged);
            }
          } else {
            const fresh = filterUnplayedFreshTracks(usableTracks, track);
            if (fresh.length > 0) {
              userInterestUpcomingRef.current = fresh;
              setUserInterestUpcoming(fresh);
            }
          }
        }
      }
    } catch (err) {
      console.warn('Could not fetch user interest recommendations:', err);
    } finally {
      isFetchingInterestRef.current = false;
    }
  };

  const setSleepTimer = (minutes: number | 'end_of_track' | null) => {
    if (minutes === null) {
      sleepTimerEndRef.current = null;
      setSleepTimerRemaining(null);
      return;
    }

    if (minutes === 'end_of_track') {
      const audio = audioElementRef.current;
      const cur = audio?.currentTime || currentTimeRef.current || 0;
      const dur = (audio && !isNaN(audio.duration) && audio.duration > 0) ? audio.duration : durationRef.current || 210;
      const leftSec = Math.max(5, Math.round(dur - cur));
      sleepTimerEndRef.current = Date.now() + leftSec * 1000;
      setSleepTimerRemaining(leftSec);
      return;
    }

    if (typeof minutes === 'number' && minutes > 0) {
      const leftSec = Math.round(minutes * 60);
      sleepTimerEndRef.current = Date.now() + leftSec * 1000;
      setSleepTimerRemaining(leftSec);
    }
  };

  // Sleep Timer Countdown Tick
  useEffect(() => {
    const interval = setInterval(() => {
      if (sleepTimerEndRef.current !== null) {
        const diffMs = sleepTimerEndRef.current - Date.now();
        const diffSec = Math.max(0, Math.round(diffMs / 1000));
        setSleepTimerRemaining(diffSec);

        if (diffSec <= 0) {
          sleepTimerEndRef.current = null;
          setSleepTimerRemaining(null);
          if (audioElementRef.current) {
            audioElementRef.current.pause();
          }
          setIsPlaying(false);
          setIsBuffering(false);
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const syncEqReactStateFromEngine = useCallback(() => {
    const snap = audioEqualizerEngine.getState();
    setEqEnabledState(snap.enabled);
    setEqBands(snap.bands);
    setEqPreset(snap.preset);
    setVolumeBoost(snap.preampBoost);
    if (snap.preset === 'hifi' || snap.preset === 'bass_boost' || snap.preset === 'vocal' || snap.preset === 'flat') {
      setAudioMasterModeState(snap.preset);
    }
  }, []);

  const setEqEnabled = useCallback((enabled: boolean) => {
    audioEqualizerEngine.setEnabled(enabled);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqBandGain = useCallback((bandIndex: number, gainDb: number) => {
    audioEqualizerEngine.setBandGain(bandIndex, gainDb);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const applyEqPreset = useCallback((presetId: EqPresetId) => {
    audioEqualizerEngine.applyPreset(presetId);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const resetEq = useCallback(() => {
    audioEqualizerEngine.reset();
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setAudioMasterMode = (mode: 'hifi' | 'bass_boost' | 'vocal' | 'flat') => {
    audioEqualizerEngine.setEnabled(true);
    audioEqualizerEngine.applyPreset(mode);
    syncEqReactStateFromEngine();
  };

  const setVolumeBoostLevel = (boost: number) => {
    audioEqualizerEngine.setPreampBoost(boost);
    syncEqReactStateFromEngine();
  };

  const repeatModeRef = useRef<RepeatMode>(repeatMode);
  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  const currentTrackRef = useRef<Track | null>(null);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const stopOutgoingCrossfade = useCallback(() => {
    const st = outgoingFadeStateRef.current;
    if (!st) return;
    outgoingFadeStateRef.current = null;
    if (st.timer) {
      clearInterval(st.timer);
    }
    try {
      st.audio.pause();
      st.audio.removeAttribute('src');
      st.audio.load();
    } catch {}
    if (st.blobUrl) {
      try {
        URL.revokeObjectURL(st.blobUrl);
      } catch {}
    }
    if (st.eqCleanup) {
      try {
        st.eqCleanup();
      } catch {}
    }
  }, []);

  const stopIncomingCrossfade = useCallback((restoreFullVolume = true) => {
    const st = incomingFadeStateRef.current;
    if (!st) return;
    incomingFadeStateRef.current = null;
    if (st.timer) {
      clearInterval(st.timer);
    }
    if (restoreFullVolume && audioElementRef.current === st.audio) {
      st.audio.volume = isMutedRef.current ? 0 : volumeRef.current;
    }
  }, []);

  const startIncomingFadeRampIfPending = useCallback((audio: HTMLAudioElement) => {
    const st = incomingFadeStateRef.current;
    if (!st || st.audio !== audio || st.startMs !== null) return;
    st.startMs = performance.now();
    st.timer = setInterval(() => {
      const cur = incomingFadeStateRef.current;
      if (!cur || cur.audio !== audio || audioElementRef.current !== audio || cur.startMs === null) {
        if (cur?.timer) clearInterval(cur.timer);
        return;
      }
      if (audio.paused || audioSuspendedForVideoRef.current) {
        stopIncomingCrossfade(true);
        return;
      }
      const elapsed = performance.now() - cur.startMs;
      const progress = Math.min(1, Math.max(0, elapsed / cur.durationMs));
      const { incomingGain } = computeEqualPowerGains(progress);
      const masterVol = isMutedRef.current ? 0 : volumeRef.current;
      audio.volume = Math.max(0, Math.min(1, masterVol * incomingGain));
      if (progress >= 1) {
        stopIncomingCrossfade(true);
      }
    }, 25);
  }, [stopIncomingCrossfade]);

  const beginDualDeckCrossfade = useCallback(
    (fadeDurationMs: number): boolean => {
      stopOutgoingCrossfade();
      stopIncomingCrossfade(false);

      const oldAudio = audioElementRef.current;
      if (
        fadeDurationMs < 300 ||
        !oldAudio ||
        oldAudio.paused ||
        audioSuspendedForVideoRef.current ||
        externalVideoControllerRef.current ||
        !(oldAudio.currentSrc || oldAudio.src) ||
        oldAudio.currentTime <= 0.25 ||
        oldAudio.readyState < 2 ||
        !mountFreshAudioRef.current
      ) {
        return false;
      }

      const oldBlobUrl = activeBlobUrlRef.current;
      activeBlobUrlRef.current = null;

      if (detachCurrentListenersRef.current) {
        detachCurrentListenersRef.current();
        detachCurrentListenersRef.current = null;
      }

      const eqCleanup = audioEqualizerEngine.detachCurrentGraphForCrossfade();
      const newAudio = mountFreshAudioRef.current(true);

      const currentMaster = isMutedRef.current ? 0 : volumeRef.current;
      const startVolumeFactor =
        currentMaster > 0.01 ? Math.max(0.05, Math.min(1, oldAudio.volume / currentMaster)) : 1;

      const fadeStartMs = performance.now();
      const outTimer = setInterval(() => {
        const cur = outgoingFadeStateRef.current;
        if (!cur || cur.audio !== oldAudio) {
          clearInterval(outTimer);
          return;
        }
        const elapsed = performance.now() - cur.startMs;
        const progress = Math.min(1, Math.max(0, elapsed / cur.durationMs));
        const { outgoingGain } = computeEqualPowerGains(progress);
        const masterVol = isMutedRef.current ? 0 : volumeRef.current;
        try {
          oldAudio.volume = Math.max(
            0,
            Math.min(1, masterVol * cur.startVolumeFactor * outgoingGain)
          );
        } catch {}

        if (progress >= 1 || oldAudio.ended || oldAudio.paused) {
          stopOutgoingCrossfade();
        }
      }, 25);

      outgoingFadeStateRef.current = {
        audio: oldAudio,
        blobUrl: oldBlobUrl,
        eqCleanup,
        timer: outTimer,
        startVolumeFactor,
        startMs: fadeStartMs,
        durationMs: fadeDurationMs,
      };

      newAudio.volume = 0;
      incomingFadeStateRef.current = {
        audio: newAudio,
        timer: null,
        startMs: null,
        durationMs: fadeDurationMs,
      };

      return true;
    },
    [stopIncomingCrossfade, stopOutgoingCrossfade]
  );

  const nextTrackRef = useRef<(options?: { crossfadeMs?: number }) => void>(() => {});
  const previousTrackRef = useRef<() => void>(() => {});
  const togglePlayPauseRef = useRef<() => void>(() => {});
  const seekToRef = useRef<(seconds: number) => void>(() => {});

  // Initialize Native Audio Element & lazily connect Web Audio Equalizer only when non-flat DSP is active
  useEffect(() => {
    let cleanupCurrentAudio: (() => void) | null = null;

    const mountNativeAudio = (skipOldTeardown = false): HTMLAudioElement => {
      if (!skipOldTeardown && cleanupCurrentAudio) {
        cleanupCurrentAudio();
        cleanupCurrentAudio = null;
      }

      const audio = new Audio();
      audio.preload = 'auto';
      audio.playbackRate = playbackSpeedRef.current;
      audio.defaultPlaybackRate = playbackSpeedRef.current;
      audio.volume = isMutedRef.current ? 0 : volumeRef.current;
      audioElementRef.current = audio;
      audioEqualizerEngine.attachAudioElement(audio);

      const isStale = () => audioElementRef.current !== audio;

      const handleTimeUpdate = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        if (Math.abs(audio.playbackRate - playbackSpeedRef.current) > 0.01) {
          audio.playbackRate = playbackSpeedRef.current;
        }
        const curPos = audio.currentTime || 0;
        if (curPos > maxPlaybackPositionRef.current) {
          maxPlaybackPositionRef.current = curPos;
        }
        setCurrentTime(curPos);

        // Pre-warm the next song stream once 72% (or <= 26s left) of current track has played for gapless automatic flow
        const totalDur = audio.duration && isFinite(audio.duration) && audio.duration > 35 ? audio.duration : 0;
        if (totalDur > 0 && (curPos / totalDur >= 0.72 || totalDur - curPos <= 26)) {
          const curTrackId = currentTrackRef.current?.id || '';
          if (curTrackId && prewarmedTrackIdRef.current !== curTrackId) {
            prewarmedTrackIdRef.current = curTrackId;
            const curQ = queueRef.current;
            const qIdx = queueIndexRef.current;
            const upcomingTrack =
              qIdx >= 0 && qIdx + 1 < curQ.length
                ? curQ[qIdx + 1]
                : userInterestUpcomingRef.current[0];
            if (upcomingTrack) {
              const nextStreamUrl = resolveTrackAudioStreamUrl(upcomingTrack);
              if (nextStreamUrl && nextStreamUrl.includes('/api/stream/audio')) {
                fetch(nextStreamUrl, {
                  headers: { Range: 'bytes=0-32767' },
                  signal: AbortSignal.timeout(8000),
                }).catch(() => {});
              }
            }
          }
        }

        // Seamless automatic crossfade before track end when Crossfade is enabled in Settings
        const autoCf = shouldTriggerAutoCrossfade({
          currentTime: curPos,
          duration: audio.duration || 0,
          playbackSpeed: playbackSpeedRef.current,
          crossfadeSeconds: crossfadeSecondsRef.current,
          repeatMode: repeatModeRef.current,
          isPaused: audio.paused,
          alreadyTriggered: crossfadeTriggeredForSessionRef.current,
          isVideoSuspended: audioSuspendedForVideoRef.current,
        });
        if (autoCf.trigger) {
          const hasNextTarget =
            (queueRef.current.length > 0 &&
              (queueIndexRef.current + 1 < queueRef.current.length ||
                (repeatModeRef.current === 'all' && queueRef.current.length > 1))) ||
            userInterestUpcomingRef.current.length > 0;
          if (hasNextTarget) {
            crossfadeTriggeredForSessionRef.current = true;
            nextTrackRef.current({ crossfadeMs: autoCf.fadeDurationMs });
          }
        }
      };

      const handleDurationChange = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        if (!isNaN(audio.duration) && audio.duration > 0 && isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
      };

      const handleEnded = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        if (repeatModeRef.current === 'one') {
          audio.currentTime = 0;
          audio.playbackRate = playbackSpeedRef.current;
          audio.play().catch((e) => {
            if (e?.name !== 'AbortError') console.warn('Repeat play error:', e);
          });
        } else {
          recordListenOutcome('complete');
          nextTrackRef.current();
        }
      };

      const handleError = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        console.warn('Audio element error:', audio.error);
        stopIncomingCrossfade(true);
        setIsBuffering(false);
        setIsPlaying(false);

        if (errorRetryTimerRef.current) {
          clearTimeout(errorRetryTimerRef.current);
          errorRetryTimerRef.current = null;
        }

        if (errorRetryCountRef.current >= 1 || !currentTrackRef.current) {
          if (lastPlaySourceRef.current === 'autoplay' && consecutiveAutoplayErrorsRef.current < 5) {
            consecutiveAutoplayErrorsRef.current += 1;
            const failSession = playbackSessionIdRef.current;
            setPlaybackError('Skipping unavailable track...');
            if (autoplaySkipTimerRef.current) clearTimeout(autoplaySkipTimerRef.current);
            autoplaySkipTimerRef.current = setTimeout(() => {
              autoplaySkipTimerRef.current = null;
              if (playbackSessionIdRef.current === failSession && !audioSuspendedForVideoRef.current) {
                nextTrackRef.current();
              }
            }, 250);
            return;
          }
          setPlaybackError('Could not play track. Please try another song.');
          return;
        }

        errorRetryCountRef.current += 1;
        setPlaybackError('Streaming glitch detected. Retrying master audio stream...');
        const cur = currentTrackRef.current;
        const retrySessionId = playbackSessionIdRef.current;
        const saavnSource = cur.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
        const saavnId = saavnSource?.providerTrackId || '';

        errorRetryTimerRef.current = setTimeout(() => {
          errorRetryTimerRef.current = null;
          if (isStale() || audioSuspendedForVideoRef.current) return;
          if (
            audioElementRef.current &&
            currentTrackRef.current?.id === cur.id &&
            playbackSessionIdRef.current === retrySessionId
          ) {
            if (activeBlobUrlRef.current) {
              URL.revokeObjectURL(activeBlobUrlRef.current);
              activeBlobUrlRef.current = null;
            }
            let retryUrl = `/api/stream/audio?title=${encodeURIComponent(cur.title)}&artist=${encodeURIComponent(cur.artist)}`;
            if (saavnId) retryUrl += `&saavnId=${encodeURIComponent(saavnId)}`;
            audio.src = resolveApiUrl(retryUrl);
            audio.playbackRate = playbackSpeedRef.current;
            audio.defaultPlaybackRate = playbackSpeedRef.current;
            audio.play().catch(() => {
              setIsBuffering(false);
              setIsPlaying(false);
              if (lastPlaySourceRef.current === 'autoplay' && consecutiveAutoplayErrorsRef.current < 5) {
                consecutiveAutoplayErrorsRef.current += 1;
                nextTrackRef.current();
                return;
              }
              setPlaybackError('Could not play track. Please select another song.');
            });
          }
        }, 1200);
      };

      const handlePlay = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        audioEqualizerEngine.resumeIfNeeded();
        audio.playbackRate = playbackSpeedRef.current;
        setIsPlaying(true);
        setPlaybackError(null);
      };

      const handlePause = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        stopOutgoingCrossfade();
        stopIncomingCrossfade(true);
        setIsPlaying(false);
        setIsBuffering(false);
      };

      const handleWaiting = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        setIsBuffering(true);
      };

      const handlePlaying = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        errorRetryCountRef.current = 0;
        consecutiveAutoplayErrorsRef.current = 0;
        startIncomingFadeRampIfPending(audio);
        setIsBuffering(false);
        setIsPlaying(true);
      };

      const handleCanPlay = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        setIsBuffering(false);
      };

      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('durationchange', handleDurationChange);
      audio.addEventListener('ended', handleEnded);
      audio.addEventListener('error', handleError);
      audio.addEventListener('play', handlePlay);
      audio.addEventListener('pause', handlePause);
      audio.addEventListener('waiting', handleWaiting);
      audio.addEventListener('playing', handlePlaying);
      audio.addEventListener('canplay', handleCanPlay);

      const detachListeners = () => {
        audio.removeEventListener('timeupdate', handleTimeUpdate);
        audio.removeEventListener('durationchange', handleDurationChange);
        audio.removeEventListener('ended', handleEnded);
        audio.removeEventListener('error', handleError);
        audio.removeEventListener('play', handlePlay);
        audio.removeEventListener('pause', handlePause);
        audio.removeEventListener('waiting', handleWaiting);
        audio.removeEventListener('playing', handlePlaying);
        audio.removeEventListener('canplay', handleCanPlay);
      };

      detachCurrentListenersRef.current = detachListeners;

      cleanupCurrentAudio = () => {
        detachListeners();
        audio.pause();
        audio.removeAttribute('src');
        try {
          audio.load();
        } catch {}
      };

      return audio;
    };

    mountFreshAudioRef.current = mountNativeAudio;

    const restorePureNativeAudio = (preservePlayback = true) => {
      const prev = audioElementRef.current;
      const prevSrc = preservePlayback ? prev?.currentSrc || prev?.src || '' : '';
      const prevTime = preservePlayback ? prev?.currentTime || 0 : 0;
      const wasActivelyPlaying = Boolean(
        preservePlayback && prev && !prev.paused && !audioSuspendedForVideoRef.current
      );

      const nextAudio = mountNativeAudio();
      if (!preservePlayback || !prevSrc) return;

      nextAudio.src = prevSrc;
      nextAudio.playbackRate = playbackSpeedRef.current;
      nextAudio.defaultPlaybackRate = playbackSpeedRef.current;
      nextAudio.volume = isMutedRef.current ? 0 : volumeRef.current;

      const seekAndResume = () => {
        if (audioElementRef.current !== nextAudio) return;
        if (prevTime > 0 && isFinite(prevTime)) {
          try {
            nextAudio.currentTime = prevTime;
          } catch {}
        }
        if (wasActivelyPlaying) {
          nextAudio.play().catch(() => {});
        }
      };

      if (nextAudio.readyState >= 1) {
        seekAndResume();
      } else {
        nextAudio.addEventListener('loadedmetadata', seekAndResume, { once: true });
      }
    };

    mountNativeAudio();
    audioEqualizerEngine.setNativeRestoreHandler(restorePureNativeAudio);

    return () => {
      audioEqualizerEngine.setNativeRestoreHandler(null);
      mountFreshAudioRef.current = null;
      detachCurrentListenersRef.current = null;
      stopOutgoingCrossfade();
      stopIncomingCrossfade(false);
      if (errorRetryTimerRef.current) {
        clearTimeout(errorRetryTimerRef.current);
        errorRetryTimerRef.current = null;
      }
      if (autoplaySkipTimerRef.current) {
        clearTimeout(autoplaySkipTimerRef.current);
        autoplaySkipTimerRef.current = null;
      }
      if (cleanupCurrentAudio) {
        cleanupCurrentAudio();
        cleanupCurrentAudio = null;
      }
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
    };
  }, [startIncomingFadeRampIfPending, stopIncomingCrossfade, stopOutgoingCrossfade]);


  // Handle Play Track
  const playTrack = async (
    track: Track,
    newQueue?: Track[],
    source: 'search' | 'queue' | 'autoplay' | 'default' = 'default',
    options?: { crossfadeMs?: number }
  ) => {
    if (!audioElementRef.current) return;
    if (source !== 'autoplay' && currentTrackRef.current && currentTrackRef.current.id !== track.id) {
      recordListenOutcome('manual_switch');
    }
    const configuredCrossfadeMs =
      crossfadeSecondsRef.current > 0
        ? Math.min(1800, Math.max(600, Math.round(crossfadeSecondsRef.current * 450)))
        : 0;
    const requestedCrossfadeMs =
      typeof options?.crossfadeMs === 'number' ? options.crossfadeMs : configuredCrossfadeMs;

    maxPlaybackPositionRef.current = 0;
    prewarmedTrackIdRef.current = '';
    crossfadeTriggeredForSessionRef.current = false;
    if (requestedCrossfadeMs <= 0) {
      // Restore clean native <audio> seamlessly at track transition when user returned to Flat / OFF
      audioEqualizerEngine.restoreNativeIfFlatOnTrackChange();
    }
    if (errorRetryTimerRef.current) {
      clearTimeout(errorRetryTimerRef.current);
      errorRetryTimerRef.current = null;
    }
    if (autoplaySkipTimerRef.current) {
      clearTimeout(autoplaySkipTimerRef.current);
      autoplaySkipTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    lastPlaySourceRef.current = source;
    if (source !== 'autoplay') {
      consecutiveAutoplayErrorsRef.current = 0;
      userInterestUpcomingRef.current = [];
      setUserInterestUpcoming([]);
      setUserInterestCluster(getVibeClusterDisplayName(classifyTrackVibe(track)));
    } else {
      // Remove played autoplay pick immediately from Recommended Next list
      const trackKey = normalizeTrackIdentityKey(track.title);
      const pruned = userInterestUpcomingRef.current.filter(
        (t) => t.id !== track.id && (!trackKey || normalizeTrackIdentityKey(t.title) !== trackKey)
      );
      if (pruned.length !== userInterestUpcomingRef.current.length) {
        userInterestUpcomingRef.current = pruned;
        setUserInterestUpcoming(pruned);
      }
    }

    const sessionId = ++playbackSessionIdRef.current;
    currentTrackRef.current = track;
    audioSuspendedForVideoRef.current = false;
    externalVideoControllerRef.current = null;
    setPlaybackError(null);
    setIsOfflinePlayback(false);
    setInPlayerVideoMode(false); // start in standard artwork view
    setIsVideoResolving(false);

    // 1. Check if track is already downloaded locally in IndexedDB
    recordPlayedTrack(track);
    const downloaded = await dbService.getDownloadByTrackId(track.id);
    if (downloaded) {
      if (playbackSessionIdRef.current !== sessionId) return;
      playDownloadedItem(downloaded, { crossfadeMs: requestedCrossfadeMs, preserveSession: true });
      if (source === 'search') {
        queueRef.current = [track];
        queueIndexRef.current = 0;
        setQueue([track]);
        setQueueIndex(0);
      } else if (newQueue) {
        const filteredQueue = filterQueueForTrackVibe(track, newQueue);
        const idx = filteredQueue.findIndex((t) => t.id === track.id);
        const resolvedIdx = idx >= 0 ? idx : 0;
        queueRef.current = filteredQueue;
        queueIndexRef.current = resolvedIdx;
        setQueue(filteredQueue);
        setQueueIndex(resolvedIdx);
      } else if (source !== 'autoplay' && source !== 'queue') {
        queueRef.current = [track];
        queueIndexRef.current = 0;
        setQueue([track]);
        setQueueIndex(0);
      }
      if (source !== 'autoplay' || userInterestUpcomingRef.current.length <= 3) {
        fetchUserInterestTracks(track, { append: source === 'autoplay' });
      }
      return;
    }

    // 2. Select best playback source (NEVER pick a 30s preview URL over full-length /api/stream/audio)
    let chosenStreamUrl = '';
    const isPreviewUrl = (u?: string) =>
      !!u && /dzcdn\.net|itunes\.apple\.com|audio-ssl\.itunes|apple\.com\/.*preview|_96\.mp4/i.test(u);

    const candidateSource =
      track.availableSources.find((s) => s.streamUrl && s.streamUrl.startsWith('/api/stream/audio') && !isPreviewUrl(s.streamUrl)) ||
      track.availableSources.find((s) => s.isFullTrack !== false && s.streamUrl && s.streamUrl.startsWith('http') && !isPreviewUrl(s.streamUrl)) ||
      track.availableSources.find((s) => s.streamUrl && s.streamUrl.startsWith('/api/')) ||
      track.availableSources[0];

    const attachedStream = candidateSource?.streamUrl || '';
    const saavnSource =
      candidateSource?.provider === 'saavn'
        ? candidateSource
        : track.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
    const saavnTrackId = saavnSource?.providerTrackId || '';

    if (attachedStream.startsWith('/api/stream/audio')) {
      chosenStreamUrl = attachedStream;
      if (saavnTrackId && !chosenStreamUrl.includes('saavnId=')) {
        chosenStreamUrl += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
      }
    } else if (attachedStream.startsWith('http') && !isPreviewUrl(attachedStream)) {
      chosenStreamUrl = `/api/stream/audio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&streamUrl=${encodeURIComponent(attachedStream)}`;
      if (saavnTrackId) {
        chosenStreamUrl += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
      }
    } else {
      chosenStreamUrl = `/api/stream/audio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
      if (saavnTrackId) {
        chosenStreamUrl += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
      }
    }
    chosenStreamUrl = resolveApiUrl(chosenStreamUrl);

    const bestSource = candidateSource || track.availableSources[0] || null;
    setActiveSource(
      bestSource
        ? { ...bestSource, streamUrl: chosenStreamUrl, isFullTrack: true, quality: 'Original Master' }
        : {
            provider: 'stream',
            providerTrackId: track.id,
            streamUrl: chosenStreamUrl,
            quality: 'Original Master',
            format: 'mp3',
            isFullTrack: true,
            isDownloadable: true,
          }
    );

    // Update queue synchronously via queueRef so autoplay and queue navigation never duplicate entries
    if (source === 'search') {
      const nextQ = [track];
      unshuffledQueueOrderRef.current = [];
      queueRef.current = nextQ;
      queueIndexRef.current = 0;
      setQueue(nextQ);
      setQueueIndex(0);
    } else if (newQueue) {
      const filteredQueue = filterQueueForTrackVibe(track, newQueue);
      const idx = filteredQueue.findIndex((t) => t.id === track.id);
      const resolvedIdx = idx >= 0 ? idx : 0;
      unshuffledQueueOrderRef.current = [...filteredQueue];
      let finalQueue = filteredQueue;
      let finalIdx = resolvedIdx;
      if (isShuffledRef.current && filteredQueue.length > 2) {
        const currentItem = filteredQueue[resolvedIdx];
        const rest = filteredQueue.filter((_, i) => i !== resolvedIdx);
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        finalQueue = [currentItem, ...rest];
        finalIdx = 0;
      }
      queueRef.current = finalQueue;
      queueIndexRef.current = finalIdx;
      setQueue(finalQueue);
      setQueueIndex(finalIdx);
    } else if (source === 'autoplay') {
      const existingIdx = queueRef.current.findIndex((t) => t.id === track.id);
      if (existingIdx >= 0) {
        queueIndexRef.current = existingIdx;
        setQueueIndex(existingIdx);
      } else {
        const nextQ = [...queueRef.current, track];
        const nextIdx = nextQ.length - 1;
        queueRef.current = nextQ;
        queueIndexRef.current = nextIdx;
        setQueue(nextQ);
        setQueueIndex(nextIdx);
      }
    } else if (source !== 'queue') {
      // Standalone track switch (e.g. VideosView): isolate queue to this track so autoplay matches its vibe
      const nextQ = [track];
      unshuffledQueueOrderRef.current = [];
      queueRef.current = nextQ;
      queueIndexRef.current = 0;
      setQueue(nextQ);
      setQueueIndex(0);
    }

    // Trigger user-interest recommendations: replace on explicit track switch, append when running low during autoplay
    if (source !== 'autoplay') {
      fetchUserInterestTracks(track, { append: false });
    } else if (userInterestUpcomingRef.current.length <= 4) {
      fetchUserInterestTracks(track, { append: true });
    }

    setCurrentTrack(track);
    setDuration(track.durationSeconds || 0);
    setCurrentTime(0);
    setActiveVideoId(track.youtubeVideoId || null);

    // Resolve verified official YouTube music video ID in background (strict title+artist match)
    if (!track.youtubeVideoId) {
      setIsVideoResolving(true);
      YouTubeService.resolveVideoId(track.title, track.artist)
        .then((vid) => {
          if (playbackSessionIdRef.current === sessionId && vid) {
            setActiveVideoId(vid);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (playbackSessionIdRef.current === sessionId) {
            setIsVideoResolving(false);
          }
        });
    } else {
      setIsVideoResolving(false);
    }

    // Set audio src and play (with dual-deck equal-power crossfade when enabled)
    const didCrossfade = beginDualDeckCrossfade(requestedCrossfadeMs);
    const audio = audioElementRef.current;
    if (!audio) return;
    if (!didCrossfade && activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }

    setIsBuffering(true);
    audioEqualizerEngine.resumeIfNeeded();
    if (!didCrossfade) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {}
    }
    audio.src = chosenStreamUrl;
    audio.playbackRate = playbackSpeedRef.current;
    audio.defaultPlaybackRate = playbackSpeedRef.current;
    audio.volume = didCrossfade ? 0 : (isMutedRef.current ? 0 : volumeRef.current);

    try {
      await audio.play();
      if (playbackSessionIdRef.current === sessionId) {
        setIsPlaying(true);
        dbService.addHistory(track).catch(() => {});
      }
    } catch (err: any) {
      stopIncomingCrossfade(true);
      if (err?.name === 'AbortError' || playbackSessionIdRef.current !== sessionId) {
        // Track was quickly superseded by another track selection - expected behavior
        return;
      }
      if (err?.name === 'NotAllowedError') {
        setIsPlaying(false);
        setIsBuffering(false);
        setPlaybackError('Autoplay paused by browser policy. Click Play to start listening.');
        return;
      }

      console.warn('Audio playback error:', err);
      setIsPlaying(false);
      setIsBuffering(false);
      if (source === 'autoplay' && consecutiveAutoplayErrorsRef.current < 3) {
        consecutiveAutoplayErrorsRef.current += 1;
        setTimeout(() => {
          if (playbackSessionIdRef.current === sessionId) {
            nextTrackRef.current();
          }
        }, 250);
        return;
      }
      setPlaybackError(err?.message || 'Press Play to start listening.');
    }
  };

  // Play a locally downloaded item from Blob (supports both offline MP3 and offline 1080p MP4)
  const playDownloadedItem = (
    item: DownloadedItem,
    options?: { crossfadeMs?: number; preserveSession?: boolean }
  ) => {
    if (!audioElementRef.current) return;
    if (errorRetryTimerRef.current) {
      clearTimeout(errorRetryTimerRef.current);
      errorRetryTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    crossfadeTriggeredForSessionRef.current = false;
    if (!options?.preserveSession) {
      playbackSessionIdRef.current += 1;
    }
    audioSuspendedForVideoRef.current = false;
    externalVideoControllerRef.current = null;

    setPlaybackError(null);
    setIsBuffering(false);
    setIsOfflinePlayback(true);
    setIsVideoResolving(false);
    setActiveVideoId(null);

    const configuredFadeMs =
      crossfadeSecondsRef.current > 0
        ? Math.min(1800, Math.max(600, Math.round(crossfadeSecondsRef.current * 450)))
        : 0;
    const requestedFadeMs =
      typeof options?.crossfadeMs === 'number' ? options.crossfadeMs : configuredFadeMs;
    const didCrossfade = !item.isVideo && beginDualDeckCrossfade(requestedFadeMs);

    if (!didCrossfade && activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
    }

    const blobUrl = URL.createObjectURL(item.blob);
    activeBlobUrlRef.current = blobUrl;

    const pseudoTrack: Track = {
      id: item.trackId,
      title: item.title,
      artist: item.artist,
      album: item.album,
      durationSeconds: item.durationSeconds,
      artworkUrl: item.artworkUrl,
      primarySource: item.sourceProvider,
      playbackType: 'downloaded',
      videoUrl: item.isVideo ? blobUrl : undefined,
      availableSources: [
        {
          provider: item.sourceProvider,
          providerTrackId: item.trackId,
          streamUrl: blobUrl,
          quality: item.quality,
          isFullTrack: true,
          isDownloadable: false,
        },
      ],
    };

    currentTrackRef.current = pseudoTrack;
    setCurrentTrack(pseudoTrack);
    setActiveSource(pseudoTrack.availableSources[0]);
    setDuration(item.durationSeconds);
    setCurrentTime(0);

    if (item.isVideo) {
      setInPlayerVideoMode(true);
      setShowFullPlayer(true);
    } else {
      setInPlayerVideoMode(false);
    }

    const audio = audioElementRef.current;
    if (!audio) return;
    audio.src = blobUrl;
    audio.playbackRate = playbackSpeedRef.current;
    audio.defaultPlaybackRate = playbackSpeedRef.current;
    audio.volume = didCrossfade ? 0 : (isMutedRef.current ? 0 : volumeRef.current);
    audio.play().catch((err) => {
      stopIncomingCrossfade(true);
      if (err?.name !== 'AbortError') console.warn('Audio play error:', err);
    });
    setIsPlaying(true);
    dbService.addHistory(pseudoTrack).catch(() => {});
  };

  const suspendAudioForVideo = useCallback(
    (suspended: boolean, resumeSeekTime?: number, forTrackId?: string) => {
      const audio = audioElementRef.current;
      // Ignore unmount/cleanup callbacks from a previous track after user switched songs
      if (forTrackId && currentTrackRef.current?.id && forTrackId !== currentTrackRef.current.id) {
        return;
      }
      audioSuspendedForVideoRef.current = suspended;
      if (suspended) {
        stopOutgoingCrossfade();
        stopIncomingCrossfade(true);
      }
      if (!audio) return;

      if (suspended) {
        if (!audio.paused) {
          audio.pause();
        }
        return;
      }

      // Restore master <audio> playback when exiting YouTube / native video mode
      if (typeof resumeSeekTime === 'number' && isFinite(resumeSeekTime) && resumeSeekTime >= 0) {
        try {
          audio.currentTime = resumeSeekTime;
        } catch {}
        setCurrentTime(resumeSeekTime);
      }
      audio.volume = isMutedRef.current ? 0 : volumeRef.current;
      audio.playbackRate = playbackSpeedRef.current;
      if (isPlayingRef.current) {
        audio.play().catch((err) => {
          if (err?.name !== 'AbortError') {
            console.warn('Resume audio after video exit error:', err);
          }
        });
      }
    },
    [setCurrentTime]
  );

  const registerVideoController = useCallback((controller: ExternalVideoController | null) => {
    externalVideoControllerRef.current = controller;
  }, []);

  const handleExternalVideoEnded = useCallback(() => {
    if (repeatModeRef.current === 'one' && externalVideoControllerRef.current) {
      externalVideoControllerRef.current.seekTo(0);
      externalVideoControllerRef.current.play();
      setCurrentTime(0);
      setIsPlaying(true);
    } else {
      nextTrackRef.current();
    }
  }, [setCurrentTime]);

  const togglePlayPause = () => {
    if (!currentTrack) return;
    if (externalVideoControllerRef.current) {
      if (isPlaying) {
        externalVideoControllerRef.current.pause();
        setIsPlaying(false);
      } else {
        setPlaybackError(null);
        externalVideoControllerRef.current.play();
        setIsPlaying(true);
      }
      return;
    }

    if (!audioElementRef.current) return;
    const audio = audioElementRef.current;
    if (isPlaying) {
      audio.pause();
    } else {
      setPlaybackError(null);
      audioEqualizerEngine.resumeIfNeeded();
      audio.play().catch((err) => {
        if (err?.name !== 'AbortError') {
          if (err?.name === 'NotAllowedError') {
            setPlaybackError('Click Play to start listening.');
          } else {
            setPlaybackError(err.message || 'Could not resume playback.');
          }
        }
      });
    }
  };

  const seekTo = (seconds: number) => {
    if (externalVideoControllerRef.current) {
      const extDur = externalVideoControllerRef.current.getDuration() || durationRef.current || 300;
      const clamped = Math.max(0, Math.min(extDur, seconds));
      externalVideoControllerRef.current.seekTo(clamped);
      setCurrentTime(clamped);
      return;
    }

    if (!audioElementRef.current) return;
    const maxDur =
      audioElementRef.current.duration && isFinite(audioElementRef.current.duration)
        ? audioElementRef.current.duration
        : durationRef.current || 300;
    const clamped = Math.max(0, Math.min(maxDur, seconds));
    audioElementRef.current.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const seekBy = (deltaSeconds: number) => {
    const baseTime = externalVideoControllerRef.current
      ? externalVideoControllerRef.current.getCurrentTime()
      : audioElementRef.current?.currentTime || 0;
    seekTo(baseTime + deltaSeconds);
  };

  const setPlaybackSpeed = (speed: number) => {
    const clamped = Math.max(0.5, Math.min(2.0, speed));
    playbackSpeedRef.current = clamped;
    setPlaybackSpeedState(clamped);
    if (externalVideoControllerRef.current) {
      externalVideoControllerRef.current.setPlaybackRate(clamped);
    }
    if (audioElementRef.current) {
      audioElementRef.current.playbackRate = clamped;
      audioElementRef.current.defaultPlaybackRate = clamped;
    }
  };

  const setCrossfadeSeconds = (seconds: number) => {
    const saved = savePersistedCrossfadeSeconds(seconds);
    crossfadeSecondsRef.current = saved;
    setCrossfadeSecondsState(saved);
    if (saved <= 0) {
      stopOutgoingCrossfade();
      stopIncomingCrossfade(true);
    }
  };

  const dismissPlaybackError = () => {
    setPlaybackError(null);
  };

  const setVolumeLevel = (newVol: number) => {
    const val = Math.max(0, Math.min(1, newVol));
    volumeRef.current = val;
    setVolume(val);
    if (externalVideoControllerRef.current) {
      externalVideoControllerRef.current.setVolume(val, isMuted);
    }
    if (audioElementRef.current && !incomingFadeStateRef.current) {
      audioElementRef.current.volume = isMuted ? 0 : val;
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (externalVideoControllerRef.current) {
      externalVideoControllerRef.current.setVolume(volume, nextMuted);
    }
    if (audioElementRef.current && !incomingFadeStateRef.current) {
      audioElementRef.current.volume = nextMuted ? 0 : volume;
    }
  };

  const nextTrack = async (options?: { crossfadeMs?: number }) => {
    recordListenOutcome('manual_switch');
    const curQueue = queueRef.current;
    const curIdx = queueIndexRef.current;
    const cfOpt = options?.crossfadeMs !== undefined ? { crossfadeMs: options.crossfadeMs } : undefined;

    // 1. Advance deterministically in the visible Up Next queue order
    if (curQueue.length > 0) {
      const nextIdx = curIdx + 1;
      if (nextIdx < curQueue.length) {
        queueIndexRef.current = nextIdx;
        setQueueIndex(nextIdx);
        playTrack(curQueue[nextIdx], undefined, 'queue', cfOpt);
        return;
      }

      if (repeatModeRef.current === 'all' && curQueue.length > 1) {
        queueIndexRef.current = 0;
        setQueueIndex(0);
        playTrack(curQueue[0], undefined, 'queue', cfOpt);
        return;
      }
    }

    // 2. Randomized AI-Curated Autoplay: Pick an unseen, artist-diverse track matching the user's vibe
    if (userInterestUpcomingRef.current.length > 0) {
      const { nextSong, remaining } = pickRandomizedInterestTrack(
        userInterestUpcomingRef.current,
        currentTrackRef.current
      );

      if (nextSong) {
        userInterestUpcomingRef.current = remaining;
        setUserInterestUpcoming(remaining);
        playTrack(nextSong, undefined, 'autoplay', cfOpt);
        if (remaining.length <= 4) {
          fetchUserInterestTracks(nextSong, { append: true });
        }
        return;
      }
    }

    // 3. Dynamically fetch fresh personalized AI discovery when upcoming buffer is exhausted
    if (currentTrackRef.current) {
      try {
        const cur = currentTrackRef.current;
        const url = await buildTasteQueryUrl(cur);
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (data.clusterName) setUserInterestCluster(data.clusterName);
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            const seedVibe = classifyTrackVibe(cur);
            const filteredByVibe = seedVibe
              ? STRICT_ISOLATED_VIBES.has(seedVibe)
                ? data.tracks.filter((t: Track) => classifyTrackVibe(t) === seedVibe)
                : filterQueueForTrackVibe(cur, data.tracks).filter((t: Track) => t.id !== cur.id)
              : data.tracks;
            const usableTracks: Track[] =
              filteredByVibe.length > 0
                ? filteredByVibe
                : seedVibe && STRICT_ISOLATED_VIBES.has(seedVibe)
                ? []
                : data.tracks;
            const freshList = filterUnplayedFreshTracks(usableTracks, cur);
            const candidates: Track[] =
              freshList.length > 0
                ? freshList
                : usableTracks.filter((t: Track) => t.id !== cur.id);

            const { nextSong, remaining } = pickRandomizedInterestTrack(candidates, cur);
            if (nextSong) {
              userInterestUpcomingRef.current = remaining;
              setUserInterestUpcoming(remaining);
              playTrack(nextSong, undefined, 'autoplay', cfOpt);
              return;
            }
          }
        }
      } catch (err) {
        console.warn('Smart interest auto-play recovery error:', err);
      }
    }

    setIsPlaying(false);
  };
  nextTrackRef.current = nextTrack;

  const previousTrack = () => {
    const curPos = externalVideoControllerRef.current
      ? externalVideoControllerRef.current.getCurrentTime()
      : audioElementRef.current?.currentTime || 0;
    if (curPos > 3) {
      seekTo(0);
      return;
    }

    const curQueue = queueRef.current;
    if (curQueue.length === 0) return;
    let prevIdx = queueIndexRef.current - 1;
    if (prevIdx < 0) {
      prevIdx = repeatModeRef.current === 'all' ? curQueue.length - 1 : 0;
    }
    queueIndexRef.current = prevIdx;
    setQueueIndex(prevIdx);
    playTrack(curQueue[prevIdx], undefined, 'queue');
  };
  previousTrackRef.current = previousTrack;
  togglePlayPauseRef.current = togglePlayPause;
  seekToRef.current = seekTo;

  const toggleShuffle = () => {
    const nextShuffled = !isShuffledRef.current;
    isShuffledRef.current = nextShuffled;
    setIsShuffled(nextShuffled);

    const curQueue = queueRef.current;
    const curIdx = queueIndexRef.current;
    if (curQueue.length <= 2) return;

    const splitIdx = curIdx >= 0 ? curIdx + 1 : 0;
    const playedPrefix = curQueue.slice(0, splitIdx);
    const upcoming = curQueue.slice(splitIdx);
    if (upcoming.length <= 1) return;

    if (nextShuffled) {
      unshuffledQueueOrderRef.current = [...curQueue];
      const shuffled = [...upcoming];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      const nextQ = [...playedPrefix, ...shuffled];
      queueRef.current = nextQ;
      setQueue(nextQ);
    } else if (unshuffledQueueOrderRef.current.length > 0) {
      const orderMap = new Map<string, number>();
      unshuffledQueueOrderRef.current.forEach((t, i) => orderMap.set(t.id, i));
      const restored = [...upcoming].sort((a, b) => {
        const ia = orderMap.get(a.id);
        const ib = orderMap.get(b.id);
        if (ia !== undefined && ib !== undefined) return ia - ib;
        if (ia !== undefined) return -1;
        if (ib !== undefined) return 1;
        return 0;
      });
      const nextQ = [...playedPrefix, ...restored];
      unshuffledQueueOrderRef.current = [];
      queueRef.current = nextQ;
      setQueue(nextQ);
    }
  };

  const cycleRepeatMode = () => {
    setRepeatMode((prev) => {
      if (prev === 'off') return 'all';
      if (prev === 'all') return 'one';
      return 'off';
    });
  };

  const stripPromotedFromInterest = (track: Track) => {
    const trackKey = normalizeTrackIdentityKey(track.title);
    const pruned = userInterestUpcomingRef.current.filter(
      (t) => t.id !== track.id && (!trackKey || normalizeTrackIdentityKey(t.title) !== trackKey)
    );
    if (pruned.length !== userInterestUpcomingRef.current.length) {
      userInterestUpcomingRef.current = pruned;
      setUserInterestUpcoming(pruned);
    }
  };

  const ensureQueueAnchored = (): { baseQueue: Track[]; baseIdx: number } => {
    const curQueue = queueRef.current;
    const curIdx = queueIndexRef.current;
    if (curQueue.length === 0 && currentTrackRef.current) {
      const anchored = [currentTrackRef.current];
      queueRef.current = anchored;
      queueIndexRef.current = 0;
      setQueue(anchored);
      setQueueIndex(0);
      return { baseQueue: anchored, baseIdx: 0 };
    }
    return { baseQueue: curQueue, baseIdx: curIdx };
  };

  const addToQueue = (track: Track) => {
    if (!track) return;
    const { baseQueue, baseIdx } = ensureQueueAnchored();
    const upcomingStart = baseIdx >= 0 ? baseIdx + 1 : 0;
    const trackKey = normalizeTrackIdentityKey(track.title);
    const alreadyUpcoming = baseQueue.slice(upcomingStart).some(
      (t) => t.id === track.id || (trackKey && normalizeTrackIdentityKey(t.title) === trackKey)
    );
    if (!alreadyUpcoming) {
      const nextQ = [...baseQueue, track];
      queueRef.current = nextQ;
      setQueue(nextQ);
      if (isShuffledRef.current && unshuffledQueueOrderRef.current.length > 0) {
        unshuffledQueueOrderRef.current = [...unshuffledQueueOrderRef.current, track];
      }
    }
    stripPromotedFromInterest(track);
  };

  const playNext = (track: Track) => {
    if (!track) return;
    const { baseQueue, baseIdx } = ensureQueueAnchored();
    const insertIdx = baseIdx >= 0 ? baseIdx + 1 : 0;
    const trackKey = normalizeTrackIdentityKey(track.title);
    const prefix = baseQueue.slice(0, insertIdx);
    const remainingUpcoming = baseQueue.slice(insertIdx).filter(
      (t) => t.id !== track.id && (!trackKey || normalizeTrackIdentityKey(t.title) !== trackKey)
    );
    const nextQ = [...prefix, track, ...remainingUpcoming];
    queueRef.current = nextQ;
    setQueue(nextQ);
    if (isShuffledRef.current && unshuffledQueueOrderRef.current.length > 0) {
      unshuffledQueueOrderRef.current = [
        ...unshuffledQueueOrderRef.current.filter((t) => t.id !== track.id),
        track,
      ];
    }
    stripPromotedFromInterest(track);
  };

  const moveQueueItem = (fromIndex: number, toIndex: number) => {
    const curQueue = queueRef.current;
    const minUpcomingIdx = queueIndexRef.current >= 0 ? queueIndexRef.current + 1 : 0;
    if (curQueue.length <= minUpcomingIdx + 1) return;
    const clampedFrom = Math.max(minUpcomingIdx, Math.min(curQueue.length - 1, fromIndex));
    const clampedTo = Math.max(minUpcomingIdx, Math.min(curQueue.length - 1, toIndex));
    if (clampedFrom === clampedTo) return;
    const nextQ = [...curQueue];
    const [moved] = nextQ.splice(clampedFrom, 1);
    nextQ.splice(clampedTo, 0, moved);
    queueRef.current = nextQ;
    setQueue(nextQ);
  };

  const playQueueIndex = (index: number) => {
    const curQueue = queueRef.current;
    if (index < 0 || index >= curQueue.length) return;
    queueIndexRef.current = index;
    setQueueIndex(index);
    playTrack(curQueue[index], undefined, 'queue');
  };

  const removeFromQueue = (index: number) => {
    const curIdx = queueIndexRef.current;
    const removed = queueRef.current[index];
    const nextQ = queueRef.current.filter((_, i) => i !== index);
    queueRef.current = nextQ;
    setQueue(nextQ);
    if (removed && unshuffledQueueOrderRef.current.length > 0) {
      unshuffledQueueOrderRef.current = unshuffledQueueOrderRef.current.filter(
        (t) => t.id !== removed.id
      );
    }
    if (index === curIdx) {
      if (nextQ.length === 0) {
        queueIndexRef.current = -1;
        setQueueIndex(-1);
        nextTrack();
      } else {
        const clampedIdx = Math.min(curIdx, nextQ.length - 1);
        queueIndexRef.current = clampedIdx;
        setQueueIndex(clampedIdx);
        playTrack(nextQ[clampedIdx], undefined, 'queue');
      }
    } else if (index < curIdx) {
      const nextIdx = Math.max(0, curIdx - 1);
      queueIndexRef.current = nextIdx;
      setQueueIndex(nextIdx);
    }
  };

  const clearQueue = () => {
    unshuffledQueueOrderRef.current = [];
    if (currentTrackRef.current) {
      const anchored = [currentTrackRef.current];
      queueRef.current = anchored;
      queueIndexRef.current = 0;
      setQueue(anchored);
      setQueueIndex(0);
    } else {
      queueRef.current = [];
      queueIndexRef.current = -1;
      setQueue([]);
      setQueueIndex(-1);
    }
  };

  const refreshUserInterestUpcoming = () => {
    const cur = currentTrackRef.current;
    if (!cur) return;
    fetchUserInterestTracks(cur, { append: false, forceRefresh: true });
  };

  const switchPlaybackSource = (source: PlaybackSource) => {
    if (!audioElementRef.current || !source.streamUrl) return;
    errorRetryCountRef.current = 0;
    const proxiedUrl = resolveApiUrl(
      source.streamUrl.startsWith('http') && currentTrackRef.current
        ? `/api/stream/audio?title=${encodeURIComponent(currentTrackRef.current.title)}&artist=${encodeURIComponent(currentTrackRef.current.artist)}&streamUrl=${encodeURIComponent(source.streamUrl)}`
        : source.streamUrl
    );
    setActiveSource({ ...source, streamUrl: proxiedUrl });
    const audio = audioElementRef.current;
    const prevTime = audio.currentTime || 0;
    const shouldResume = isPlaying;
    audioEqualizerEngine.resumeIfNeeded();
    audio.src = proxiedUrl;
    audio.playbackRate = playbackSpeedRef.current;
    audio.defaultPlaybackRate = playbackSpeedRef.current;
    audio.addEventListener(
      'loadedmetadata',
      () => {
        if (prevTime > 0 && isFinite(prevTime)) {
          try {
            audio.currentTime = prevTime;
          } catch {}
        }
        if (shouldResume) {
          audio.play().catch(console.warn);
        }
      },
      { once: true }
    );
  };

  // Toggle in-player video view inside the music player (visual accompaniment without interrupting master audio)
  const toggleInPlayerVideo = () => {
    setInPlayerVideoMode((prev) => !prev);
  };

  // Download track directly as MP3 and save file to user's device + Offline IndexedDB
  const downloadTrack = async (track: Track, source?: PlaybackSource): Promise<boolean> => {
    const chosenSource = source || track.availableSources.find((s) => s.isDownloadable && s.downloadUrl) || track.availableSources[0];
    const directStreamFallback = chosenSource?.streamUrl?.startsWith('http') ? chosenSource.streamUrl : '';
    const artworkParam = track.highResArtworkUrl || track.artworkUrl || '';

    let downloadTargetUrl = '';
    if (source?.downloadUrl && source.downloadUrl.startsWith('/api/download')) {
      downloadTargetUrl = source.downloadUrl;
    } else {
      const apiDl = track.availableSources.find((s) => s.downloadUrl && s.downloadUrl.startsWith('/api/download'));
      downloadTargetUrl =
        apiDl?.downloadUrl ||
        `/api/download?type=audio&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
    }
    const saavnSource = track.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
    const saavnTrackId = saavnSource?.providerTrackId || '';
    if (saavnTrackId && !downloadTargetUrl.includes('saavnId=')) {
      downloadTargetUrl += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
    }
    if (directStreamFallback && !downloadTargetUrl.includes('streamUrl=')) {
      downloadTargetUrl += `&streamUrl=${encodeURIComponent(directStreamFallback)}`;
    }
    if (artworkParam && artworkParam.startsWith('http') && !downloadTargetUrl.includes('artworkUrl=')) {
      downloadTargetUrl += `&artworkUrl=${encodeURIComponent(artworkParam)}`;
    }
    downloadTargetUrl = resolveApiUrl(downloadTargetUrl);

    setDownloadProgressMap((prev) => ({
      ...prev,
      [track.id]: {
        trackId: track.id,
        progressPercent: 8,
        totalBytes: chosenSource?.fileSizeBytes || 5000000,
        receivedBytes: 0,
        status: 'downloading',
      },
    }));

    try {
      const response = await fetch(downloadTargetUrl);
      const ct = (response.headers.get('content-type') || '').toLowerCase();
      if (!response.ok || ct.includes('application/json') || ct.includes('text/html')) {
        throw new Error(`Audio download failed (${response.status})`);
      }

      const contentLength = response.headers.get('content-length');
      const totalBytes = contentLength ? parseInt(contentLength, 10) : chosenSource?.fileSizeBytes || 5000000;
      let receivedBytes = 0;

      if (!response.body) throw new Error('ReadableStream not supported');

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.length;
          const percent = Math.min(99, Math.round((receivedBytes / Math.max(1, totalBytes)) * 100));
          setDownloadProgressMap((prev) => ({
            ...prev,
            [track.id]: {
              trackId: track.id,
              progressPercent: percent,
              totalBytes,
              receivedBytes,
              status: 'downloading',
            },
          }));
        }
      }

      const mimeType = 'audio/mpeg';
      const blob = new Blob(chunks as any, { type: mimeType });
      if (blob.size < 10000) throw new Error('Downloaded audio file was empty.');

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${track.artist ? `${track.artist} - ` : ''}${track.title}.mp3`.replace(/[/\\?%*:|"<>]/g, '_');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);

      const downloadedItem: DownloadedItem = {
        id: `download-${track.id}-${Date.now()}`,
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        artworkUrl: track.artworkUrl,
        blob,
        mimeType,
        fileSizeBytes: blob.size,
        downloadedAt: Date.now(),
        durationSeconds: track.durationSeconds,
        isVideo: false,
        quality: chosenSource?.quality || '320kbps MP3',
        sourceProvider: chosenSource?.provider || 'stream',
      };

      await dbService.saveDownload(downloadedItem);

      setDownloadProgressMap((prev) => ({
        ...prev,
        [track.id]: {
          trackId: track.id,
          progressPercent: 100,
          totalBytes: blob.size,
          receivedBytes: blob.size,
          status: 'completed',
        },
      }));

      return true;
    } catch (err: any) {
      console.warn('Audio download error:', err);
      setPlaybackError('Could not download MP3 for this track. Please try again.');
      setDownloadProgressMap((prev) => ({
        ...prev,
        [track.id]: {
          trackId: track.id,
          progressPercent: 0,
          totalBytes: 0,
          receivedBytes: 0,
          status: 'error',
          errorMessage: err.message || 'Audio download failed.',
        },
      }));
      return false;
    }
  };

  // Download real official music video MP4 directly to device + Offline IndexedDB (never fake still-image slideshows)
  const downloadVideo = async (track: Track, explicitVideoId?: string): Promise<boolean> => {
    const resolvedCurrentVid = currentTrackRef.current?.id === track.id ? activeVideoIdRef.current : '';
    const vid = explicitVideoId || track.youtubeVideoId || resolvedCurrentVid || '';
    const progressKey = `video-${track.id}`;

    const cleanTitle = (track.title || 'track').replace(/[/\\?%*:|"<>]/g, '_');
    const cleanArtist = (track.artist || '').replace(/[/\\?%*:|"<>]/g, '_');
    const fallbackFilename = cleanArtist
      ? `${cleanArtist} - ${cleanTitle} (Official Video).mp4`
      : `${cleanTitle} (Official Video).mp4`;

    // Prevent duplicate concurrent video downloads for the same track
    if (downloadProgressMap[progressKey]?.status === 'downloading') {
      return false;
    }

    // Revoke previous blob URL for this track if re-downloading
    const prevBlobUrl = downloadProgressMap[progressKey]?.blobUrl;
    if (prevBlobUrl) {
      try { URL.revokeObjectURL(prevBlobUrl); } catch {}
    }

    let prepPercent = 10;
    setDownloadProgressMap((prev) => ({
      ...prev,
      [progressKey]: {
        trackId: progressKey,
        progressPercent: prepPercent,
        totalBytes: 12000000,
        receivedBytes: 0,
        status: 'downloading',
        phaseLabel: 'Fetching Official Video...',
      },
    }));

    const prepTimer = window.setInterval(() => {
      prepPercent = Math.min(54, prepPercent + (prepPercent < 32 ? 4 : 2));
      setDownloadProgressMap((prev) => {
        const cur = prev[progressKey];
        if (!cur || cur.status !== 'downloading' || cur.receivedBytes > 0) return prev;
        return {
          ...prev,
          [progressKey]: {
            ...cur,
            progressPercent: prepPercent,
            phaseLabel: 'Extracting Official MP4...',
          },
        };
      });
    }, 850);

    try {
      const prepareRes = await fetch('/api/video/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: track.title,
          artist: track.artist || '',
          videoId: vid,
        }),
        signal: AbortSignal.timeout(160000),
      });

      window.clearInterval(prepTimer);

      const prepData = await prepareRes.json().catch(() => null);
      if (!prepareRes.ok || !prepData?.ok || !prepData?.downloadUrl) {
        const richErr = new Error(prepData?.error || `Official video download failed (${prepareRes.status})`) as Error & {
          needsCookies?: boolean;
          youtubeUrl?: string;
          code?: string;
        };
        richErr.needsCookies = Boolean(prepData?.needsCookies);
        richErr.youtubeUrl = prepData?.youtubeUrl;
        richErr.code = prepData?.code;
        throw richErr;
      }

      const cachedDownloadUrl: string = prepData.downloadUrl;
      const finalFilename: string = prepData.filename || fallbackFilename;
      const expectedBytes: number = prepData.fileSizeBytes || 12000000;
      const qualityLabel =
        (typeof prepData.resolution === 'string' && prepData.resolution.trim()) ||
        (prepData.source === 'youtube' ? 'Official YouTube MP4' : 'Official Music Video MP4');

      setDownloadProgressMap((prev) => ({
        ...prev,
        [progressKey]: {
          trackId: progressKey,
          progressPercent: 58,
          totalBytes: expectedBytes,
          receivedBytes: 0,
          status: 'downloading',
          phaseLabel: 'Downloading Official MP4...',
        },
      }));

      const response = await fetch(cachedDownloadUrl, {
        signal: AbortSignal.timeout(180000),
      });
      const ct = (response.headers.get('content-type') || '').toLowerCase();
      if (!response.ok || ct.includes('application/json') || ct.includes('text/html')) {
        throw new Error(`Video stream failed (${response.status})`);
      }

      const contentLength = response.headers.get('content-length');
      const totalBytes = contentLength ? parseInt(contentLength, 10) : expectedBytes;
      let receivedBytes = 0;

      if (!response.body) throw new Error('ReadableStream not supported');

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.length;
          const transferPct = Math.round((receivedBytes / Math.max(1, totalBytes)) * 41);
          const percent = Math.min(99, 58 + transferPct);
          setDownloadProgressMap((prev) => ({
            ...prev,
            [progressKey]: {
              trackId: progressKey,
              progressPercent: percent,
              totalBytes,
              receivedBytes,
              status: 'downloading',
              phaseLabel: 'Saving Official MP4...',
            },
          }));
        }
      }

      const blob = new Blob(chunks as any, { type: 'video/mp4' });
      if (blob.size < 50000) throw new Error('Downloaded video file was incomplete.');

      const blobUrl = URL.createObjectURL(blob);

      // Save to Offline IndexedDB first so it is always available in DownloadsView
      const downloadedItem: DownloadedItem = {
        id: `download-vid-${track.id}-${Date.now()}`,
        trackId: `vid-${track.id}`,
        title: track.title,
        artist: track.artist,
        album: track.album,
        artworkUrl: track.artworkUrl,
        blob,
        mimeType: 'video/mp4',
        fileSizeBytes: blob.size,
        downloadedAt: Date.now(),
        durationSeconds: track.durationSeconds,
        isVideo: true,
        quality: qualityLabel,
        sourceProvider: 'stream',
      };

      await dbService.saveDownload(downloadedItem);

      // Trigger automatic browser save (UI also surfaces a direct Save button in case iframe blocks async download)
      try {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = finalFilename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch {}

      setDownloadProgressMap((prev) => ({
        ...prev,
        [progressKey]: {
          trackId: progressKey,
          progressPercent: 100,
          totalBytes: blob.size,
          receivedBytes: blob.size,
          status: 'completed',
          phaseLabel: 'Official MP4 Saved',
          blobUrl,
          downloadUrl: cachedDownloadUrl,
          filename: finalFilename,
        },
      }));

      return true;
    } catch (err: any) {
      window.clearInterval(prepTimer);
      console.warn('Video download error:', err);
      const errMsg = err?.message || 'Could not download official music video for this song.';
      if (!err?.needsCookies) {
        setPlaybackError(errMsg);
      }
      setDownloadProgressMap((prev) => ({
        ...prev,
        [progressKey]: {
          trackId: progressKey,
          progressPercent: 0,
          totalBytes: 0,
          receivedBytes: 0,
          status: 'error',
          errorMessage: errMsg,
          needsCookies: Boolean(err?.needsCookies),
          youtubeUrl: err?.youtubeUrl,
          code: err?.code,
        },
      }));
      return false;
    }
  };

  // Download real official music video MP4 directly to device + Offline IndexedDB
  const downloadOpenVideo = async (videoItem: {
    id: string;
    title: string;
    artist: string;
    videoUrl: string;
    thumbnailUrl: string;
    durationSeconds: number;
    resolution: string;
    youtubeVideoId?: string;
  }): Promise<boolean> => {
    const cleanTitle = (videoItem.title || 'video').replace(/[/\\?%*:|"<>]/g, '_');
    const cleanArtist = (videoItem.artist || '').replace(/[/\\?%*:|"<>]/g, '_');
    const fallbackFilename = cleanArtist
      ? `${cleanArtist} - ${cleanTitle} (Official Video).mp4`
      : `${cleanTitle} (Official Video).mp4`;

    let prepPercent = 12;
    setDownloadProgressMap((prev) => ({
      ...prev,
      [videoItem.id]: {
        trackId: videoItem.id,
        progressPercent: prepPercent,
        totalBytes: 12000000,
        receivedBytes: 0,
        status: 'downloading',
        phaseLabel: 'Fetching Official Video...',
      },
    }));

    const prepTimer = window.setInterval(() => {
      prepPercent = Math.min(54, prepPercent + 3);
      setDownloadProgressMap((prev) => {
        const cur = prev[videoItem.id];
        if (!cur || cur.status !== 'downloading' || cur.receivedBytes > 0) return prev;
        return { ...prev, [videoItem.id]: { ...cur, progressPercent: prepPercent, phaseLabel: 'Extracting Official MP4...' } };
      });
    }, 850);

    try {
      const prepareRes = await fetch('/api/video/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: videoItem.title,
          artist: videoItem.artist,
          videoId: videoItem.youtubeVideoId || '',
        }),
        signal: AbortSignal.timeout(160000),
      });

      window.clearInterval(prepTimer);

      const prepData = await prepareRes.json().catch(() => null);
      if (!prepareRes.ok || !prepData?.ok || !prepData?.downloadUrl) {
        const richErr = new Error(prepData?.error || `Official video download failed (${prepareRes.status})`) as Error & {
          needsCookies?: boolean;
          youtubeUrl?: string;
          code?: string;
        };
        richErr.needsCookies = Boolean(prepData?.needsCookies);
        richErr.youtubeUrl = prepData?.youtubeUrl;
        richErr.code = prepData?.code;
        throw richErr;
      }

      const cachedDownloadUrl: string = prepData.downloadUrl;
      const finalFilename: string = prepData.filename || fallbackFilename;

      const response = await fetch(cachedDownloadUrl, { signal: AbortSignal.timeout(180000) });
      const ct = (response.headers.get('content-type') || '').toLowerCase();
      if (!response.ok || ct.includes('application/json') || ct.includes('text/html')) {
        throw new Error(`Video download failed (${response.status})`);
      }

      const contentLength = response.headers.get('content-length');
      const totalBytes = contentLength ? parseInt(contentLength, 10) : prepData.fileSizeBytes || 12000000;
      let receivedBytes = 0;

      if (!response.body) throw new Error('ReadableStream not supported');
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.length;
          const percent = Math.min(99, 58 + Math.round((receivedBytes / Math.max(1, totalBytes)) * 41));
          setDownloadProgressMap((prev) => ({
            ...prev,
            [videoItem.id]: {
              trackId: videoItem.id,
              progressPercent: percent,
              totalBytes,
              receivedBytes,
              status: 'downloading',
              phaseLabel: 'Saving Official MP4...',
            },
          }));
        }
      }

      const blob = new Blob(chunks as any, { type: 'video/mp4' });
      const blobUrl = URL.createObjectURL(blob);

      await dbService.saveDownload({
        id: `download-vid-${videoItem.id}-${Date.now()}`,
        trackId: videoItem.id,
        title: videoItem.title,
        artist: videoItem.artist,
        artworkUrl: videoItem.thumbnailUrl,
        blob,
        mimeType: 'video/mp4',
        fileSizeBytes: blob.size,
        downloadedAt: Date.now(),
        durationSeconds: videoItem.durationSeconds,
        isVideo: true,
        quality:
          (typeof prepData.resolution === 'string' && prepData.resolution.trim()) ||
          (prepData.source === 'youtube' ? 'Official YouTube MP4' : 'Official Music Video MP4'),
        sourceProvider: 'stream',
      });

      try {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = finalFilename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch {}

      setDownloadProgressMap((prev) => ({
        ...prev,
        [videoItem.id]: {
          trackId: videoItem.id,
          progressPercent: 100,
          totalBytes: blob.size,
          receivedBytes: blob.size,
          status: 'completed',
          blobUrl,
          downloadUrl: cachedDownloadUrl,
          filename: finalFilename,
        },
      }));
      return true;
    } catch (err: any) {
      window.clearInterval(prepTimer);
      console.warn('Video download error:', err);
      const errMsg = err?.message || 'Could not download official video file.';
      if (!err?.needsCookies) {
        setPlaybackError(errMsg);
      }
      setDownloadProgressMap((prev) => ({
        ...prev,
        [videoItem.id]: {
          trackId: videoItem.id,
          progressPercent: 0,
          totalBytes: 0,
          receivedBytes: 0,
          status: 'error',
          errorMessage: errMsg,
          needsCookies: Boolean(err?.needsCookies),
          youtubeUrl: err?.youtubeUrl,
          code: err?.code,
        },
      }));
      return false;
    }
  };

  const deleteDownloadedTrack = async (downloadId: string) => {
    await dbService.deleteDownload(downloadId);
  };

  // Sync MediaSession API & OS hardware media keys
  useEffect(() => {
    if (!currentTrack || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const art = currentTrack.highResArtworkUrl || currentTrack.artworkUrl;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'NovaMusic',
        artwork: art && art.startsWith('http') ? [{ src: art, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => togglePlayPauseRef.current());
      navigator.mediaSession.setActionHandler('pause', () => togglePlayPauseRef.current());
      navigator.mediaSession.setActionHandler('previoustrack', () => previousTrackRef.current());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrackRef.current());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekToRef.current(details.seekTime);
      });
    } catch {}
  }, [currentTrack?.id, isPlaying]);

  // Global keyboard shortcuts when not typing in form fields
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
      if (!currentTrack) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.code === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        nextTrack();
      } else if (e.code === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        previousTrack();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekBy(5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-5);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.code === 'Escape' && showFullPlayer) {
        setShowFullPlayer(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentTrack?.id, isPlaying, isMuted, showFullPlayer]);

  return (
    <PlayerContext.Provider
      value={{
        currentTrack,
        isPlaying,
        isBuffering,
        isVideoResolving,
        volume,
        volumeBoost,
        audioMasterMode,
        eqEnabled,
        eqBands,
        eqPreset,
        showEqualizerModal,
        isMuted,
        repeatMode,
        isShuffled,
        queue,
        queueIndex,
        activeSource,
        activeVideoId,
        showFullPlayer,
        showLyricsModal,
        showQueueDrawer,
        inPlayerVideoMode,
        downloadProgressMap,
        playbackError,
        isOfflinePlayback,
        sleepTimerRemaining,
        playbackSpeed,
        crossfadeSeconds,
        userInterestCluster,
        userInterestUpcoming,
        setSleepTimer,
        setPlaybackSpeed,
        setCrossfadeSeconds,
        seekBy,
        dismissPlaybackError,
        playTrack,
        togglePlayPause,
        setIsPlaying,
        setIsBuffering,
        setCurrentTime,
        setDuration,
        seekTo,
        setVolumeLevel,
        setVolumeBoostLevel,
        setAudioMasterMode,
        setEqEnabled,
        setEqBandGain,
        applyEqPreset,
        resetEq,
        setShowEqualizerModal,
        toggleMute,
        nextTrack: () => nextTrack(),
        previousTrack,
        toggleShuffle,
        cycleRepeatMode,
        addToQueue,
        playNext,
        moveQueueItem,
        playQueueIndex,
        removeFromQueue,
        clearQueue,
        refreshUserInterestUpcoming,
        switchPlaybackSource,
        toggleInPlayerVideo,
        setInPlayerVideoMode,
        suspendAudioForVideo,
        registerVideoController,
        handleExternalVideoEnded,
        setShowFullPlayer,
        setShowLyricsModal,
        setShowQueueDrawer,
        downloadTrack,
        downloadVideo,
        downloadOpenVideo,
        deleteDownloadedTrack,
        playDownloadedItem,
      }}
    >
      <PlayerTimeBridge subscribe={subscribeTime} getSnapshot={getTimeSnapshot}>
        {children}
      </PlayerTimeBridge>
    </PlayerContext.Provider>
  );
};

export const usePlayer = () => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
};

export const usePlayerTime = () => {
  return useContext(PlayerTimeContext);
};
