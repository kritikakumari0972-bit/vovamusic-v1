import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Track, RepeatMode, PlaybackSource, DownloadedItem } from '../../types/music';
import { dbService } from '../storage/indexedDbService';
import { YouTubeService } from '../api/youtubeService';
import { findVerifiedOfficialVideo, isValidYouTubeVideoId } from '../../utils/officialVideoMatcher';
import {
  classifyTrackVibe,
  STRICT_ISOLATED_VIBES,
  getVibeClusterDisplayName,
  filterQueueForTrackVibe,
  areTracksTasteCompatible,
} from '../../utils/vibeClassifier';
import {
  audioEqualizerEngine,
  isCorsCapableAudioUrl,
  EqPresetId,
  EqBandCount,
  DeviceAudioProfileId,
  CustomEqProfile,
  AudioOutputDiagnostics,
} from './audioEqualizerEngine';
import {
  computeEqualPowerGains,
  loadPersistedCrossfadeSeconds,
  savePersistedCrossfadeSeconds,
  shouldTriggerAutoCrossfade,
} from './crossfadeUtils';
import {
  loadPlaybackSession,
  savePlaybackSession,
  SavedPlaybackSession,
  ShuffleMode,
  sanitizeRestorableSourceUrl,
  resolveResumeSeekTarget,
  shouldPreservePendingResumeSeek,
} from './playbackMemory';
import {
  smartShuffleQueue,
  deduplicateUpcomingQueue,
  checkCrossfadeCompatibility,
  saveQueueBackup,
  loadQueueBackups,
  deleteQueueBackup,
  QueueBackupSnapshot,
} from './smartPlaybackEngine';
import { computeBlobSha256 } from '../storage/localLibraryService';
import { LocalTrackRecord } from '../storage/indexedDbService';
import {
  isNativeMobileRuntime,
  isRemoteBackendReachable,
  markRemoteBackendUnreachable,
  resolveApiUrl,
} from '../../utils/apiBase';
import { resolveDirectAudioUrlStandalone } from '../../utils/apkStandaloneApi';
import { fetchMediaBlobWithRangeSupport } from '../../utils/rangeDownload';
import { notifyNativePlaybackState, saveBlobToDevice } from '../../utils/nativeSaveFile';
import {
  TrackTransitionPhase,
  SONG_STARTING_TRANSITION_MS,
  shouldEnterNearEndPhase,
  resolveNextTransitionPhase,
} from './trackTransition';
import {
  resolveQueueAdvance,
  resolveAutoplayRecoveryTracks,
  buildEmergencyFeedFallbackCandidates,
  isNearEndProgressStalled,
  shouldAcceptTrackEndTrigger,
  pickDirectAudioFallbackUrl,
  selectNextInterestCandidate,
} from './autoNextResolver';
import {
  AutoPlayMode,
  InterestProfile,
  InterestRequestPayload,
  buildInterestRequestPayload,
  buildTasteSummary,
  getDismissedKeysSet,
  loadAutoPlayPreferences,
  loadInterestProfile,
  pickPersonalizedRadioSeed,
  rankAndSequenceRecommendations,
  recordExplicitFeedback,
  recordPlayEvent,
  recordTrackStarted,
  saveAutoPlayPreferences,
  saveInterestProfile,
} from './userInterestEngine';
import {
  shouldIgnoreMediaPauseEvent,
  resolveTogglePlayPauseIntent,
  shouldSkipDuplicateTrackTap,
} from './playbackStabilityHelpers';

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
  eqBandCount: EqBandCount;
  eqBands: number[];
  eqPreset: EqPresetId;
  eqBassBoostDb: number;
  eqTrebleBoostDb: number;
  eqBalance: number;
  eqMonoMode: boolean;
  eqNormalization: boolean;
  eqReplayGainDb: number;
  eqVirtualSurround: boolean;
  eqDeviceProfile: DeviceAudioProfileId;
  eqCustomProfiles: CustomEqProfile[];
  showEqualizerModal: boolean;
  repeatMode: RepeatMode;
  isShuffled: boolean;
  shuffleMode: ShuffleMode;
  gaplessPlayback: boolean;
  resumedSessionNotice: string | null;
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
  autoPlayEnabled: boolean;
  autoPlayMode: AutoPlayMode;
  isLoadingInterest: boolean;
  tasteSummary: { topArtists: string[]; topVibe: string | null };
  trackTransitionPhase: TrackTransitionPhase;
  trackTransitionSeq: number;

  // Actions
  setSleepTimer: (minutes: number | 'end_of_track' | null) => void;
  setPlaybackSpeed: (speed: number) => void;
  setCrossfadeSeconds: (seconds: number) => void;
  setGaplessPlayback: (enabled: boolean) => void;
  setShuffleMode: (mode: ShuffleMode) => void;
  dedupeQueue: () => number;
  listQueueSnapshots: () => QueueBackupSnapshot[];
  createQueueSnapshot: (name?: string) => QueueBackupSnapshot | null;
  restoreQueueSnapshot: (snapshot: QueueBackupSnapshot) => void;
  removeQueueSnapshot: (id: string) => void;
  dismissResumedSessionNotice: () => void;
  seekBy: (deltaSeconds: number) => void;
  dismissPlaybackError: () => void;
  playTrack: (track: Track, newQueue?: Track[], source?: 'search' | 'queue' | 'autoplay' | 'default') => Promise<void>;
  playLocalTrackRecord: (record: LocalTrackRecord, queueTracks?: Track[]) => void;
  togglePlayPause: () => void;
  setIsPlaying: (playing: boolean) => void;
  setIsBuffering: (buffering: boolean) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  getPreciseTimeSeconds: () => number;
  seekTo: (seconds: number) => void;
  setVolumeLevel: (volume: number) => void;
  setVolumeImmediate: (volume: number) => void;
  setVolumeBoostLevel: (boost: number) => void;
  setAudioMasterMode: (mode: 'hifi' | 'bass_boost' | 'vocal' | 'flat') => void;
  setEqEnabled: (enabled: boolean) => void;
  setEqBandCount: (count: EqBandCount) => void;
  setEqBandGain: (bandIndex: number, gainDb: number) => void;
  setEqBassBoostDb: (db: number) => void;
  setEqTrebleBoostDb: (db: number) => void;
  setEqBalance: (balance: number) => void;
  setEqMonoMode: (mono: boolean) => void;
  setEqNormalization: (enabled: boolean) => void;
  setEqReplayGainDb: (db: number) => void;
  setEqVirtualSurround: (enabled: boolean) => void;
  setEqDeviceProfile: (profileId: DeviceAudioProfileId) => void;
  saveEqCustomProfile: (name: string) => CustomEqProfile | null;
  loadEqCustomProfile: (profileId: string) => void;
  deleteEqCustomProfile: (profileId: string) => void;
  getAudioOutputDiagnostics: () => AudioOutputDiagnostics;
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
  setAutoPlayEnabled: (enabled: boolean) => void;
  setAutoPlayMode: (mode: AutoPlayMode) => void;
  dismissRecommendation: (track: Track, scope?: 'track' | 'artist') => void;
  undoDismissRecommendation: (track: Track) => void;
  startInterestRadio: (seedTrack?: Track | null) => Promise<void>;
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
  cancelDownload: (progressKey: string) => void;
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

  const getPreciseTimeSeconds = useCallback(() => {
    if (externalVideoControllerRef.current) {
      const vt = externalVideoControllerRef.current.getCurrentTime();
      if (Number.isFinite(vt) && vt >= 0) return vt;
    }
    const audio = audioElementRef.current;
    if (audio && Number.isFinite(audio.currentTime) && audio.currentTime >= 0) {
      return audio.currentTime;
    }
    return currentTimeRef.current || 0;
  }, []);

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
  const [eqBandCount, setEqBandCountState] = useState<EqBandCount>(initialEqState.bandCount);
  const [eqBands, setEqBands] = useState<number[]>(initialEqState.bands);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(initialEqState.preset);
  const [eqBassBoostDb, setEqBassBoostDbState] = useState<number>(initialEqState.bassBoostDb);
  const [eqTrebleBoostDb, setEqTrebleBoostDbState] = useState<number>(initialEqState.trebleBoostDb);
  const [eqBalance, setEqBalanceState] = useState<number>(initialEqState.balance);
  const [eqMonoMode, setEqMonoModeState] = useState<boolean>(initialEqState.monoMode);
  const [eqNormalization, setEqNormalizationState] = useState<boolean>(initialEqState.normalizationEnabled);
  const [eqReplayGainDb, setEqReplayGainDbState] = useState<number>(initialEqState.replayGainDb);
  const [eqVirtualSurround, setEqVirtualSurroundState] = useState<boolean>(initialEqState.virtualSurround);
  const [eqDeviceProfile, setEqDeviceProfileState] = useState<DeviceAudioProfileId>(initialEqState.deviceProfile);
  const [eqCustomProfiles, setEqCustomProfiles] = useState<CustomEqProfile[]>(initialEqState.customProfiles);
  const [isMuted, setIsMuted] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffleMode, setShuffleModeState] = useState<ShuffleMode>('smart');
  const [gaplessPlayback, setGaplessPlaybackState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' ? window.localStorage?.getItem('novamusic_gapless') !== 'false' : true;
    } catch {
      return true;
    }
  });
  const [resumedSessionNotice, setResumedSessionNotice] = useState<string | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [activeSource, setActiveSource] = useState<PlaybackSource | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [isVideoResolving, setIsVideoResolving] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [isOfflinePlayback, setIsOfflinePlayback] = useState(false);
  const [inPlayerVideoMode, setInPlayerVideoMode] = useState(false);
  const inPlayerVideoModeRef = useRef(false);
  inPlayerVideoModeRef.current = inPlayerVideoMode;

  // Modals & Panels (No separate video session modal!)
  const [showFullPlayer, setShowFullPlayer] = useState(false);
  const [showLyricsModal, setShowLyricsModal] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [showEqualizerModal, setShowEqualizerModal] = useState(false);
  const [trackTransitionPhase, setTrackTransitionPhase] = useState<TrackTransitionPhase>('idle');
  const [trackTransitionSeq, setTrackTransitionSeq] = useState<number>(0);
  const trackTransitionPhaseRef = useRef<TrackTransitionPhase>('idle');
  trackTransitionPhaseRef.current = trackTransitionPhase;
  const trackTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerStartingTransition = useCallback(() => {
    if (trackTransitionTimerRef.current) {
      clearTimeout(trackTransitionTimerRef.current);
      trackTransitionTimerRef.current = null;
    }
    trackTransitionPhaseRef.current = 'starting';
    setTrackTransitionPhase('starting');
    setTrackTransitionSeq((seq) => seq + 1);
    trackTransitionTimerRef.current = setTimeout(() => {
      trackTransitionTimerRef.current = null;
      if (trackTransitionPhaseRef.current === 'starting') {
        trackTransitionPhaseRef.current = 'idle';
        setTrackTransitionPhase('idle');
      }
    }, SONG_STARTING_TRANSITION_MS);
  }, []);

  // Downloads tracking & active abort controllers
  const [downloadProgressMap, setDownloadProgressMap] = useState<Record<string, DownloadProgress>>({});
  const downloadAbortMapRef = useRef<Map<string, AbortController>>(new Map());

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
  const shuffleModeRef = useRef<ShuffleMode>(shuffleMode);
  shuffleModeRef.current = shuffleMode;
  const gaplessPlaybackRef = useRef<boolean>(gaplessPlayback);
  gaplessPlaybackRef.current = gaplessPlayback;
  const favoriteIdsRef = useRef<Set<string>>(new Set());
  const sessionRestoredRef = useRef<boolean>(false);
  const restoredSessionDataRef = useRef<SavedPlaybackSession | null>(null);
  const restoredHydratedRef = useRef<boolean>(false);
  const pendingResumeSeekRef = useRef<{ trackId: string; positionSeconds: number } | null>(null);
  const hydrateSeqRef = useRef<number>(0);
  const lastSessionSaveTsRef = useRef<number>(0);

  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const nativeFallbackOnlyAudioRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());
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

  // Intelligent User Interest Autoplay Flow (Persisted across sessions)
  const [userInterestCluster, setUserInterestCluster] = useState<string | null>(null);
  const [userInterestUpcoming, setUserInterestUpcoming] = useState<Track[]>([]);
  const userInterestUpcomingRef = useRef<Track[]>([]);
  const interestProfileRef = useRef<InterestProfile | null>(null);
  const getInterestProfile = useCallback((): InterestProfile => {
    if (!interestProfileRef.current) {
      interestProfileRef.current = loadInterestProfile();
    }
    return interestProfileRef.current;
  }, []);
  const [autoPlayPrefsInit] = useState(() => loadAutoPlayPreferences());
  const [autoPlayEnabled, setAutoPlayEnabledState] = useState<boolean>(autoPlayPrefsInit.enabled);
  const autoPlayEnabledRef = useRef<boolean>(autoPlayPrefsInit.enabled);
  const [autoPlayMode, setAutoPlayModeState] = useState<AutoPlayMode>(autoPlayPrefsInit.mode);
  const autoPlayModeRef = useRef<AutoPlayMode>(autoPlayPrefsInit.mode);
  const [isLoadingInterest, setIsLoadingInterest] = useState<boolean>(false);
  const [tasteSummary, setTasteSummary] = useState<{ topArtists: string[]; topVibe: string | null }>(() =>
    buildTasteSummary(getInterestProfile())
  );
  const interestAnchorTrackRef = useRef<Track | null>(null);
  const autoPlayChainCountRef = useRef<number>(0);
  const favoriteIdsInitializedRef = useRef<boolean>(false);
  const recentPlayedKeysRef = useRef<Set<string>>(new Set());
  const recentPlayedTitlesRef = useRef<string[]>([]);
  const recentArtistKeysRef = useRef<string[]>([]);
  const engagedArtistsRef = useRef<Map<string, number>>(new Map());
  const engagedArtistSamplesRef = useRef<Map<string, Track>>(new Map());
  const engagedTracksRef = useRef<Track[]>([]);
  const skippedArtistCountsRef = useRef<Map<string, number>>(new Map());
  const maxPlaybackPositionRef = useRef<number>(0);
  const prewarmedTrackIdRef = useRef<string>('');
  const recordedOutcomeSessionRef = useRef<number>(-1);
  const isFetchingInterestRef = useRef<boolean>(false);
  const interestFetchSeqRef = useRef<number>(0);
  const lastPlaySourceRef = useRef<'search' | 'queue' | 'autoplay' | 'default'>('default');
  const consecutiveAutoplayErrorsRef = useRef<number>(0);
  const endedHandledSessionRef = useRef<number>(-1);
  const activeAudioSessionIdRef = useRef<number>(-1);
  const isTrackLoadingRef = useRef<boolean>(false);
  const suppressPauseUntilPerfRef = useRef<number>(0);
  const manualPauseRequestedRef = useRef<boolean>(false);
  const lastPlayClickTrackIdRef = useRef<string>('');
  const lastPlayClickPerfRef = useRef<number>(0);
  const lastNativeMediaSyncTsRef = useRef<number>(0);
  const lastRepeatRestartAtRef = useRef<number>(0);
  const advanceSeqRef = useRef<number>(0);
  const lastAutoAdvanceTsRef = useRef<number>(0);
  const lastAutoAdvanceSessionRef = useRef<number>(-1);
  const errorHandledForSessionRef = useRef<number>(-1);
  const triggerPlaybackFailureRef = useRef<(sessionId: number, reason?: unknown) => void>(() => {});
  const endedSafeguardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTimeAdvanceAtRef = useRef<number>(Date.now());
  const lastObservedTimeRef = useRef<number>(-1);
  const lastAdvanceAutoRef = useRef<boolean>(false);

  const commitInterestProfile = useCallback((next: InterestProfile) => {
    interestProfileRef.current = next;
    saveInterestProfile(next);
    setTasteSummary(buildTasteSummary(next));
  }, []);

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
      ].slice(0, 80);
    }
    // Keep memory bounded while retaining both recent track IDs and recent normalized titles
    if (recentPlayedKeysRef.current.size > 220) {
      const tail = Array.from(recentPlayedKeysRef.current).slice(-140);
      const keep = new Set<string>(tail);
      for (const t of recentPlayedTitlesRef.current.slice(0, 65)) {
        const k = normalizeTrackIdentityKey(t);
        if (k) keep.add(k);
      }
      recentPlayedKeysRef.current = keep;
    }
    commitInterestProfile(
      recordTrackStarted(getInterestProfile(), track, lastPlaySourceRef.current)
    );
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
      engagedArtistSamplesRef.current.set(primaryArtist, prev);
      const tTitleKey = normalizeTrackIdentityKey(prev.title);
      if (prev.title) {
        engagedTracksRef.current = [
          prev,
          ...engagedTracksRef.current.filter(
            (t) =>
              t.id !== prev.id &&
              (!tTitleKey || normalizeTrackIdentityKey(t.title) !== tTitleKey)
          ),
        ].slice(0, 12);
      }
      const prevSkips = skippedArtistCountsRef.current.get(artistKey) || 0;
      if (prevSkips > 0) {
        if (prevSkips <= 1) skippedArtistCountsRef.current.delete(artistKey);
        else skippedArtistCountsRef.current.set(artistKey, prevSkips - 1);
      }
    } else if (
      reason === 'manual_switch' &&
      totalDur >= 45 &&
      listenedSec < 25 &&
      (listenedSec >= 1.5 || lastAdvanceAutoRef.current || lastPlaySourceRef.current === 'autoplay')
    ) {
      const nextSkips = Math.min(5, (skippedArtistCountsRef.current.get(artistKey) || 0) + 1);
      skippedArtistCountsRef.current.set(artistKey, nextSkips);
      if (userInterestUpcomingRef.current.length > 0) {
        const pruned = userInterestUpcomingRef.current.filter((t) => {
          if (!t || t.id === prev.id) return false;
          // On a single accidental early skip, keep other tracks from the artist (softly demoted by engine);
          // prune the artist across the upcoming buffer once skipped 2+ times.
          if (nextSkips >= 2 && getPrimaryArtistKey(t.artist) === artistKey) return false;
          return true;
        });
        if (pruned.length !== userInterestUpcomingRef.current.length) {
          userInterestUpcomingRef.current = pruned;
          setUserInterestUpcoming(pruned);
        }
      }
    }

    commitInterestProfile(
      recordPlayEvent(getInterestProfile(), prev, {
        listenedSec,
        durationSec: totalDur,
        completed: reason === 'complete',
        source: lastPlaySourceRef.current,
      })
    );

    if (listenedSec >= 4) {
      dbService
        .addAnalyticsEvent({
          id: `an-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          trackId: prev.id,
          title: prev.title,
          artist: prev.artist,
          album: prev.album,
          genre: prev.genre,
          timestamp: Date.now(),
          listenedSeconds: Math.round(listenedSec),
          durationSeconds: Math.round(totalDur),
          completed: reason === 'complete' || ratio >= 0.85,
          source: prev.primarySource,
        })
        .catch(() => {});
    }
    try {
      window.dispatchEvent(new CustomEvent('novamusic:interest-updated'));
    } catch {}
  };

  const resolveTrackAudioStreamUrl = (track: Track): string => {
    const candidateSource =
      track.availableSources.find((s) => {
        const clean = sanitizeRestorableSourceUrl(s.streamUrl);
        return clean.startsWith('/api/stream/audio');
      }) ||
      track.availableSources.find((s) => {
        const clean = sanitizeRestorableSourceUrl(s.streamUrl);
        return s.isFullTrack !== false && clean.startsWith('http');
      }) ||
      track.availableSources.find((s) => {
        const clean = sanitizeRestorableSourceUrl(s.streamUrl);
        return clean.startsWith('/api/');
      }) ||
      track.availableSources.find((s) => Boolean(sanitizeRestorableSourceUrl(s.streamUrl)));

    const attachedStream = sanitizeRestorableSourceUrl(candidateSource?.streamUrl);
    const saavnSource =
      candidateSource?.provider === 'saavn'
        ? candidateSource
        : track.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
    const saavnTrackId = saavnSource?.providerTrackId || '';

    let chosen = '';
    if (attachedStream.startsWith('/api/stream/audio')) {
      chosen = attachedStream;
    } else if (attachedStream.startsWith('http')) {
      chosen = `/api/stream/audio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}&streamUrl=${encodeURIComponent(attachedStream)}`;
    } else {
      chosen = `/api/stream/audio?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist)}`;
    }
    if (saavnTrackId && !chosen.includes('saavnId=')) {
      chosen += `&saavnId=${encodeURIComponent(saavnTrackId)}`;
    }
    if (track.durationSeconds && track.durationSeconds >= 45 && !chosen.includes('duration=')) {
      chosen += `&duration=${Math.round(track.durationSeconds)}`;
    }
    return resolveApiUrl(chosen);
  };

  const resolvePlayableAudioUrlForClient = async (track: Track, apiOrStreamUrl: string): Promise<string> => {
    if (!isNativeMobileRuntime()) return apiOrStreamUrl;
    if (isRemoteBackendReachable() && !apiOrStreamUrl.startsWith('blob:')) {
      return apiOrStreamUrl;
    }
    const embeddedDirect = pickDirectAudioFallbackUrl(track);
    const isLikelyPreviewUrl = (u: string) =>
      /(?:dzcdn\.net|itunes\.apple\.com|audio-ssl\.itunes|\/preview|preview\.)/i.test(u);
    if (embeddedDirect && !isLikelyPreviewUrl(embeddedDirect)) return embeddedDirect;
    const saavnSource = track.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
    const resolvedDirect = await resolveDirectAudioUrlStandalone({
      title: track.title,
      artist: track.artist,
      saavnId: saavnSource?.providerTrackId || '',
      directUrl: apiOrStreamUrl,
    });
    return resolvedDirect || embeddedDirect || apiOrStreamUrl;
  };

  const getBestPersistablePositionSeconds = useCallback((trackId?: string): number => {
    const pending = pendingResumeSeekRef.current;
    if (pending && (!trackId || pending.trackId === trackId) && pending.positionSeconds > 0.25) {
      return pending.positionSeconds;
    }
    if (externalVideoControllerRef.current) {
      const vidTime = externalVideoControllerRef.current.getCurrentTime();
      if (Number.isFinite(vidTime) && vidTime > 0) return vidTime;
    }
    const audioTime = audioElementRef.current?.currentTime;
    if (typeof audioTime === 'number' && Number.isFinite(audioTime) && audioTime > 0) {
      return audioTime;
    }
    return Number.isFinite(currentTimeRef.current) && currentTimeRef.current > 0
      ? currentTimeRef.current
      : 0;
  }, []);

  const flushPlaybackSessionNow = useCallback(
    (explicitPositionSeconds?: number) => {
      const activeTrack = currentTrackRef.current;
      if (!activeTrack) return;
      const pos =
        typeof explicitPositionSeconds === 'number' && Number.isFinite(explicitPositionSeconds)
          ? Math.max(0, explicitPositionSeconds)
          : getBestPersistablePositionSeconds(activeTrack.id);
      lastSessionSaveTsRef.current = performance.now();
      savePlaybackSession({
        track: activeTrack,
        positionSeconds: pos,
        queue: queueRef.current,
        queueIndex: queueIndexRef.current,
        isShuffled: isShuffledRef.current,
        shuffleMode: shuffleModeRef.current,
        repeatMode: repeatModeRef.current,
        playbackSpeed: playbackSpeedRef.current,
        savedAt: Date.now(),
      });
    },
    [getBestPersistablePositionSeconds]
  );

  const tryApplyPendingResumeSeek = useCallback(
    (audio: HTMLAudioElement): boolean => {
      const pending = pendingResumeSeekRef.current;
      if (!pending || currentTrackRef.current?.id !== pending.trackId) {
        return false;
      }
      if (audio.readyState < 1) {
        return false;
      }
      const knownDur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : durationRef.current || currentTrackRef.current?.durationSeconds || null;
      const target = resolveResumeSeekTarget(pending.positionSeconds, knownDur);
      if (target <= 0.25) {
        pendingResumeSeekRef.current = null;
        return false;
      }
      if (audio.seekable && audio.seekable.length === 0 && audio.readyState >= 2) {
        pendingResumeSeekRef.current = null;
        return false;
      }
      if (Math.abs((audio.currentTime || 0) - target) <= 1.75) {
        pendingResumeSeekRef.current = null;
        setCurrentTime(audio.currentTime || target);
        return true;
      }
      try {
        audio.currentTime = target;
      } catch {
        return false;
      }
      if (Math.abs((audio.currentTime || 0) - target) <= 2.25) {
        pendingResumeSeekRef.current = null;
        setCurrentTime(audio.currentTime);
        return true;
      }
      return false;
    },
    [setCurrentTime]
  );

  const hydrateAudioForRestoredTrack = useCallback(
    async (track: Track, targetPositionSeconds: number, autoPlay: boolean) => {
      const audio = audioElementRef.current;
      if (!audio) return;
      const hydrateSession = playbackSessionIdRef.current;
      const myHydrateSeq = ++hydrateSeqRef.current;
      isTrackLoadingRef.current = true;
      try {
        const cleanTrack = dbService.applyMetadataOverride(track);
        const targetPos = resolveResumeSeekTarget(
          targetPositionSeconds,
          cleanTrack.durationSeconds || durationRef.current || null
        );
        if (targetPos > 0.25) {
          pendingResumeSeekRef.current = { trackId: cleanTrack.id, positionSeconds: targetPos };
        } else {
          pendingResumeSeekRef.current = null;
        }

        let resolvedUrl = '';
        let isCorsCapable = true;

        if (cleanTrack.isLocalFile) {
          try {
            const localRec = await dbService.getLocalTrackById(cleanTrack.id);
            if (localRec?.blob) {
              if (activeBlobUrlRef.current) {
                try {
                  URL.revokeObjectURL(activeBlobUrlRef.current);
                } catch {}
              }
              const blobUrl = URL.createObjectURL(localRec.blob);
              activeBlobUrlRef.current = blobUrl;
              resolvedUrl = blobUrl;
              isCorsCapable = false;
              setIsOfflinePlayback(true);
            }
          } catch {}
        }

        if (!resolvedUrl) {
          try {
            const downloaded = await dbService.getDownloadByTrackId(cleanTrack.id);
            if (downloaded?.blob && !downloaded.isVideo) {
              if (activeBlobUrlRef.current) {
                try {
                  URL.revokeObjectURL(activeBlobUrlRef.current);
                } catch {}
              }
              const blobUrl = URL.createObjectURL(downloaded.blob);
              activeBlobUrlRef.current = blobUrl;
              resolvedUrl = blobUrl;
              isCorsCapable = false;
              setIsOfflinePlayback(true);
            }
          } catch {}
        }

        if (!resolvedUrl) {
          const baseStreamUrl = resolveTrackAudioStreamUrl(cleanTrack);
          resolvedUrl = await resolvePlayableAudioUrlForClient(cleanTrack, baseStreamUrl);
          isCorsCapable = isCorsCapableAudioUrl(resolvedUrl);
        }

        if (
          hydrateSeqRef.current !== myHydrateSeq ||
          audioElementRef.current !== audio ||
          playbackSessionIdRef.current !== hydrateSession ||
          (currentTrackRef.current && currentTrackRef.current.id !== cleanTrack.id)
        ) {
          return;
        }

        if (!resolvedUrl) {
          if (autoPlay) {
            setPlaybackError('Track source expired. Select this song again to replay.');
          }
          return;
        }

        const isBlobUrl = /^blob:|^data:/i.test(resolvedUrl);
        const allowCors = !nativeFallbackOnlyAudioRef.current.has(audio);
        const corsReadable = isBlobUrl || (isCorsCapable && allowCors);
        audio.crossOrigin = corsReadable && !isBlobUrl ? 'anonymous' : null;
        activeAudioSessionIdRef.current = hydrateSession;
        manualPauseRequestedRef.current = false;
        suppressPauseUntilPerfRef.current = performance.now() + 550;
        isTrackLoadingRef.current = false;
        audio.src = resolvedUrl;
        audio.playbackRate = playbackSpeedRef.current;
        audio.defaultPlaybackRate = playbackSpeedRef.current;
        audio.volume = isMutedRef.current ? 0 : volumeRef.current;
        audioEqualizerEngine.setAttachedCorsReadable(corsReadable);
        try {
          audio.load();
        } catch {}

        tryApplyPendingResumeSeek(audio);

        if (autoPlay) {
          setPlaybackError(null);
          setIsBuffering(true);
          setIsPlaying(true);
          audioEqualizerEngine.unlockFromUserGesture();
          try {
            await audio.play();
            if (audioElementRef.current === audio && playbackSessionIdRef.current === hydrateSession) {
              tryApplyPendingResumeSeek(audio);
              setIsPlaying(true);
            }
          } catch (err: any) {
            if (err?.name !== 'AbortError') {
              suppressPauseUntilPerfRef.current = 0;
              setIsPlaying(false);
              setIsBuffering(false);
              if (err?.name === 'NotAllowedError') {
                setPlaybackError('Click Play to resume listening.');
              } else {
                setPlaybackError(err?.message || 'Could not resume playback.');
              }
            }
          }
        }
      } finally {
        if (hydrateSeqRef.current === myHydrateSeq) {
          isTrackLoadingRef.current = false;
        }
      }
    },
    [tryApplyPendingResumeSeek]
  );

  // Hydrate persisted listening memory, favorites cache, and safe paused session restore on mount
  useEffect(() => {
    const persisted = getInterestProfile();
    for (const k of persisted.recentPlayedKeys || []) {
      if (k) recentPlayedKeysRef.current.add(k);
    }
    for (const t of persisted.recentPlayedTitles || []) {
      const k = normalizeTrackIdentityKey(t);
      if (k) recentPlayedKeysRef.current.add(k);
      if (t && !recentPlayedTitlesRef.current.includes(t)) {
        recentPlayedTitlesRef.current.push(t);
      }
    }
    recentPlayedTitlesRef.current = recentPlayedTitlesRef.current.slice(0, 80);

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
        recentPlayedTitlesRef.current = recentPlayedTitlesRef.current.slice(0, 80);
      })
      .catch(() => {});

    const syncFavIds = () => {
      dbService
        .getFavorites()
        .then((favs) => {
          const prevIds = favoriteIdsRef.current;
          const nextIds = new Set(favs.map((f) => f.id));
          if (favoriteIdsInitializedRef.current) {
            let prof = getInterestProfile();
            let changed = false;
            for (const f of favs) {
              if (!prevIds.has(f.id)) {
                prof = recordExplicitFeedback(prof, f, 'like');
                changed = true;
              }
            }
            if (changed) commitInterestProfile(prof);
          }
          favoriteIdsInitializedRef.current = true;
          favoriteIdsRef.current = nextIds;
        })
        .catch(() => {});
    };
    syncFavIds();
    window.addEventListener('novamusic:favorites-changed', syncFavIds);

    if (!sessionRestoredRef.current) {
      sessionRestoredRef.current = true;
      const saved = loadPlaybackSession();
      if (saved && saved.track && !currentTrackRef.current) {
        const track = dbService.applyMetadataOverride(saved.track);
        const restoredPos = resolveResumeSeekTarget(saved.positionSeconds || 0, track.durationSeconds || null);
        restoredSessionDataRef.current = { ...saved, track, positionSeconds: restoredPos };
        currentTrackRef.current = track;
        setCurrentTrack(track);
        setDuration(track.durationSeconds || 0);
        setCurrentTime(restoredPos);
        if (restoredPos > 0.25) {
          pendingResumeSeekRef.current = { trackId: track.id, positionSeconds: restoredPos };
        }
        if (saved.queue.length > 0) {
          queueRef.current = saved.queue;
          const idx = saved.queueIndex >= 0 ? saved.queueIndex : 0;
          queueIndexRef.current = idx;
          setQueue(saved.queue);
          setQueueIndex(idx);
        } else {
          queueRef.current = [track];
          queueIndexRef.current = 0;
          setQueue([track]);
          setQueueIndex(0);
        }
        setIsShuffled(saved.isShuffled);
        setShuffleModeState(saved.shuffleMode);
        setRepeatMode(saved.repeatMode);
        playbackSpeedRef.current = saved.playbackSpeed;
        setPlaybackSpeedState(saved.playbackSpeed);
        setActiveVideoId(track.youtubeVideoId || null);

        setResumedSessionNotice(
          restoredPos > 5
            ? `Restored "${track.title}" at ${Math.floor(restoredPos / 60)}:${Math.floor(restoredPos % 60).toString().padStart(2, '0')}`
            : `Restored "${track.title}" from your last session`
        );
      }
    }

    const handleExitFlush = () => {
      flushPlaybackSessionNow();
    };
    const handleVisibilityFlush = () => {
      if (document.visibilityState === 'hidden') {
        flushPlaybackSessionNow();
      }
    };
    window.addEventListener('pagehide', handleExitFlush);
    window.addEventListener('beforeunload', handleExitFlush);
    document.addEventListener('visibilitychange', handleVisibilityFlush);

    return () => {
      handleExitFlush();
      window.removeEventListener('novamusic:favorites-changed', syncFavIds);
      window.removeEventListener('pagehide', handleExitFlush);
      window.removeEventListener('beforeunload', handleExitFlush);
      document.removeEventListener('visibilitychange', handleVisibilityFlush);
    };
  }, [commitInterestProfile, flushPlaybackSessionNow, getInterestProfile, setCurrentTime]);

  // Persist playback session cleanly whenever key playback state changes
  useEffect(() => {
    if (!currentTrack) return;
    flushPlaybackSessionNow();
  }, [currentTrack?.id, queue, queueIndex, isShuffled, shuffleMode, repeatMode, playbackSpeed, isPlaying, flushPlaybackSessionNow]);

  const buildTastePayload = async (
    track: Track,
    forceRefresh = false
  ): Promise<InterestRequestPayload> => {
    const extraTasteArtists: Array<{ name: string; weight: number }> = [];
    const extraTasteGenres: Array<{ name: string; weight: number }> = [];
    const extraTasteTracks: string[] = [];
    const seedArtistKey = getPrimaryArtistKey(track.artist);

    // Always collect compatible tastes (even on strict vibes — areTracksTasteCompatible guards isolation)
    for (const et of engagedTracksRef.current) {
      if (!et?.title) continue;
      if (!areTracksTasteCompatible(track, et)) continue;
      extraTasteTracks.push(et.title.trim());
      if (extraTasteTracks.length >= 6) break;
    }

    engagedArtistsRef.current.forEach((score, artistName) => {
      const sample = engagedArtistSamplesRef.current.get(artistName);
      if (!sample || !areTracksTasteCompatible(track, sample)) return;
      extraTasteArtists.push({ name: artistName, weight: score * 2 });
    });

    try {
      const [favorites, playlists, history] = await Promise.all([
        dbService.getFavorites().catch(() => [] as Track[]),
        dbService.getPlaylists().catch(() => []),
        dbService.getHistory(45).catch(() => [] as { id: string; track: Track; timestamp: number }[]),
      ]);
      for (const fav of favorites.slice(0, 24)) {
        if (!areTracksTasteCompatible(track, fav)) continue;
        if (fav.artist) extraTasteArtists.push({ name: fav.artist, weight: 4 });
        if (fav.genre) extraTasteGenres.push({ name: fav.genre, weight: 2 });
        if (fav.title) extraTasteTracks.push(fav.title.trim());
      }
      for (const pl of playlists.slice(0, 6)) {
        for (const pt of (pl?.tracks || []).slice(0, 12)) {
          if (!areTracksTasteCompatible(track, pt)) continue;
          if (pt.artist) extraTasteArtists.push({ name: pt.artist, weight: 3 });
          if (pt.genre) extraTasteGenres.push({ name: pt.genre, weight: 2 });
          if (pt.title) extraTasteTracks.push(pt.title.trim());
        }
      }
      history.slice(0, 35).forEach((entry, idx) => {
        const ht = entry?.track;
        if (!ht || !areTracksTasteCompatible(track, ht)) return;
        if (ht.artist) extraTasteArtists.push({ name: ht.artist, weight: idx < 10 ? 2 : 1 });
        if (ht.genre) extraTasteGenres.push({ name: ht.genre, weight: 1 });
        if (idx < 8 && ht.title) extraTasteTracks.push(ht.title.trim());
      });
    } catch {}

    const extraAvoidArtistKeys = Array.from(skippedArtistCountsRef.current.entries())
      .filter(([aKey, cnt]) => cnt >= 2 && aKey !== seedArtistKey)
      .map(([aKey]) => aKey)
      .slice(0, 8);

    return buildInterestRequestPayload(getInterestProfile(), track, {
      mode: autoPlayModeRef.current,
      anchorTrack: interestAnchorTrackRef.current,
      queueTracks: queueRef.current,
      extraTasteArtists,
      extraTasteGenres,
      extraTasteTracks,
      extraAvoidArtistKeys,
      forceRefresh,
    });
  };

  const fetchInterestRecommendations = async (
    track: Track,
    timeoutMs = 11500,
    forceRefresh = false
  ): Promise<Response> => {
    const payload = await buildTastePayload(track, forceRefresh);
    return fetch(resolveApiUrl('/api/recommendations/user-interest'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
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
    return selectNextInterestCandidate(pool, seedTrack, {
      recentPlayedKeys: recentPlayedKeysRef.current,
      recentArtistKeys: recentArtistKeysRef.current,
      skippedArtistCounts: skippedArtistCountsRef.current,
      dislikedTrackKeys: getDismissedKeysSet(getInterestProfile()),
    });
  };

  const orderInterestPoolForDisplay = (pool: Track[], seedTrack?: Track | null): Track[] => {
    if (pool.length === 0) return pool;
    const sequenced = rankAndSequenceRecommendations(pool, seedTrack, getInterestProfile(), {
      mode: autoPlayModeRef.current,
      recentArtistKeys: recentArtistKeysRef.current,
    });
    if (sequenced.length <= 1) return sequenced;
    const { nextSong, remaining } = pickRandomizedInterestTrack(sequenced, seedTrack);
    return nextSong ? [nextSong, ...remaining] : sequenced;
  };

  const fetchEmergencyFeedCandidates = async (seedTrack: Track | null | undefined): Promise<Track[]> => {
    const dislikedKeys = getDismissedKeysSet(getInterestProfile());
    const seedVibe = seedTrack ? classifyTrackVibe(seedTrack) : null;
    const isStrictVibeSeed = Boolean(
      seedVibe &&
        ['Devotional', '90s English', 'Anime', 'K-Pop', 'Haryanvi', 'Sufi', '90s Bollywood', 'English', 'Phonk'].includes(
          seedVibe
        )
    );
    const preferCompatible = (list: Track[]): Track[] => {
      if (list.length === 0) return list;
      const compatible = list.filter((t) => areTracksTasteCompatible(seedTrack, t));
      if (compatible.length > 0) return compatible;
      // Strict vibe / language tracks should NEVER silently turn into random mismatched genres
      return isStrictVibeSeed ? [] : list;
    };

    // 1. User favorites & listening history first (personal & taste-compatible, never generic charts)
    try {
      const [favorites, hist] = await Promise.all([
        dbService.getFavorites().catch(() => [] as Track[]),
        dbService.getHistory(30).catch(() => [] as { id: string; track: Track; timestamp: number }[]),
      ]);
      const histTracks = hist.map((h) => h?.track).filter(Boolean) as Track[];
      const personalPool = filterUnplayedFreshTracks(
        preferCompatible(
          buildEmergencyFeedFallbackCandidates(
            { favorites, history: histTracks },
            seedTrack,
            recentPlayedKeysRef.current,
            dislikedKeys,
            String(Date.now())
          )
        ),
        seedTrack
      );
      if (personalPool.length > 0) return personalPool;
    } catch {}

    // 2. Targeted artist/vibe search on server directly so fallback matches active taste
    if (seedTrack) {
      try {
        const primaryArtist = getPrimaryArtistName(seedTrack.artist);
        const vibeSearchTerm =
          seedVibe === 'Devotional'
            ? `${primaryArtist || 'hindu'} bhajan aarti`
            : `${primaryArtist || seedTrack.title} ${seedVibe || ''}`.trim();
        const searchRes = await fetch(
          resolveApiUrl(`/api/search?q=${encodeURIComponent(vibeSearchTerm)}`),
          { signal: AbortSignal.timeout(5000) }
        );
        if (searchRes.ok) {
          const sData = await searchRes.json();
          const sTracks: Track[] = Array.isArray(sData?.tracks) ? sData.tracks : [];
          const freshCompatible = filterUnplayedFreshTracks(
            sTracks.filter((t) => areTracksTasteCompatible(seedTrack, t)),
            seedTrack
          );
          if (freshCompatible.length > 0) return freshCompatible;
        }
      } catch {}
    }

    // 3. Last resort: Home feed filtered strictly for compatibility + rotated seed
    try {
      const feedRes = await fetch(resolveApiUrl('/api/home/feed'), {
        signal: AbortSignal.timeout(5000),
      });
      if (feedRes.ok) {
        const feedData = await feedRes.json();
        const fromFeed = buildEmergencyFeedFallbackCandidates(
          feedData,
          seedTrack,
          recentPlayedKeysRef.current,
          dislikedKeys,
          String(Date.now())
        );
        const picked = filterUnplayedFreshTracks(preferCompatible(fromFeed), seedTrack);
        if (picked.length > 0) return picked;
      }
    } catch {}

    return preferCompatible(
      buildEmergencyFeedFallbackCandidates(
        { queue: queueRef.current },
        seedTrack,
        recentPlayedKeysRef.current,
        dislikedKeys,
        String(Date.now())
      )
    );
  };

  const fetchUserInterestTracks = async (
    track: Track,
    options?: { append?: boolean; forceRefresh?: boolean }
  ) => {
    const append = Boolean(options?.append);
    const forceRefresh = Boolean(options?.forceRefresh);
    if (isFetchingInterestRef.current && append && !forceRefresh) return;
    const fetchSeq = append && !forceRefresh ? interestFetchSeqRef.current : ++interestFetchSeqRef.current;
    const showLoading = !append || forceRefresh;
    isFetchingInterestRef.current = true;
    if (showLoading) setIsLoadingInterest(true);
    try {
      const res = await fetchInterestRecommendations(track, 11500, forceRefresh);
      if (res.ok) {
        const data = await res.json();
        // Discard stale responses if user already switched tracks
        if (fetchSeq !== interestFetchSeqRef.current) return;
        if (append && currentTrackRef.current?.id !== track.id) return;

        if (data.clusterName) setUserInterestCluster(data.clusterName);
        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
          const recovered = resolveAutoplayRecoveryTracks({
            seedTrack: track,
            rawTracks: data.tracks,
            applyVibeFilter: (tracks) => tracks.filter((t) => areTracksTasteCompatible(track, t)),
            filterUnplayedFresh: (tracks) =>
              filterUnplayedFreshTracks(
                tracks,
                track,
                append ? userInterestUpcomingRef.current : []
              ),
          });
          if (recovered.length > 0) {
            if (append) {
              const dedupedCombined = filterUnplayedFreshTracks(
                [...userInterestUpcomingRef.current, ...recovered],
                track
              );
              const merged = orderInterestPoolForDisplay(
                (dedupedCombined.length > 0 ? dedupedCombined : recovered).slice(0, 24),
                track
              );
              userInterestUpcomingRef.current = merged;
              setUserInterestUpcoming(merged);
            } else {
              const ordered = orderInterestPoolForDisplay(recovered, track);
              userInterestUpcomingRef.current = ordered;
              setUserInterestUpcoming(ordered);
            }
            return;
          }
        }
      }

      // Fallback pre-seed if recommendation endpoint had no usable tracks so song-end remains seamless
      if (!append && fetchSeq === interestFetchSeqRef.current && userInterestUpcomingRef.current.length === 0) {
        const emergency = await fetchEmergencyFeedCandidates(track);
        if (fetchSeq === interestFetchSeqRef.current && emergency.length > 0) {
          const slice = orderInterestPoolForDisplay(emergency.slice(0, 12), track);
          userInterestUpcomingRef.current = slice;
          setUserInterestUpcoming(slice);
        }
      }
    } catch (err) {
      console.warn('Could not fetch user interest recommendations:', err);
      if (!append && fetchSeq === interestFetchSeqRef.current && userInterestUpcomingRef.current.length === 0) {
        const emergency = await fetchEmergencyFeedCandidates(track);
        if (fetchSeq === interestFetchSeqRef.current && emergency.length > 0) {
          const slice = orderInterestPoolForDisplay(emergency.slice(0, 12), track);
          userInterestUpcomingRef.current = slice;
          setUserInterestUpcoming(slice);
        }
      }
    } finally {
      isFetchingInterestRef.current = false;
      if (showLoading && fetchSeq === interestFetchSeqRef.current) {
        setIsLoadingInterest(false);
      }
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
    setEqBandCountState(snap.bandCount);
    setEqBands(snap.bands);
    setEqPreset(snap.preset);
    setVolumeBoost(snap.preampBoost);
    setEqBassBoostDbState(snap.bassBoostDb);
    setEqTrebleBoostDbState(snap.trebleBoostDb);
    setEqBalanceState(snap.balance);
    setEqMonoModeState(snap.monoMode);
    setEqNormalizationState(snap.normalizationEnabled);
    setEqReplayGainDbState(snap.replayGainDb);
    setEqVirtualSurroundState(snap.virtualSurround);
    setEqDeviceProfileState(snap.deviceProfile);
    setEqCustomProfiles(snap.customProfiles);
    if (snap.preset === 'hifi' || snap.preset === 'bass_boost' || snap.preset === 'vocal' || snap.preset === 'flat') {
      setAudioMasterModeState(snap.preset);
    }
  }, []);

  const setEqEnabled = useCallback((enabled: boolean) => {
    audioEqualizerEngine.setEnabled(enabled);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqBandCount = useCallback((count: EqBandCount) => {
    audioEqualizerEngine.setBandCount(count);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqBandGain = useCallback((bandIndex: number, gainDb: number) => {
    audioEqualizerEngine.setBandGain(bandIndex, gainDb);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqBassBoostDb = useCallback((db: number) => {
    audioEqualizerEngine.setBassBoostDb(db);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqTrebleBoostDb = useCallback((db: number) => {
    audioEqualizerEngine.setTrebleBoostDb(db);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqBalance = useCallback((bal: number) => {
    audioEqualizerEngine.setBalance(bal);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqMonoMode = useCallback((mono: boolean) => {
    audioEqualizerEngine.setMonoMode(mono);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqNormalization = useCallback((enabled: boolean) => {
    audioEqualizerEngine.setNormalizationEnabled(enabled);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqReplayGainDb = useCallback((db: number) => {
    audioEqualizerEngine.setReplayGainDb(db);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqVirtualSurround = useCallback((enabled: boolean) => {
    audioEqualizerEngine.setVirtualSurround(enabled);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const setEqDeviceProfile = useCallback((profileId: DeviceAudioProfileId) => {
    audioEqualizerEngine.setDeviceProfile(profileId);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const saveEqCustomProfile = useCallback((name: string) => {
    const prof = audioEqualizerEngine.saveCustomProfile(name);
    syncEqReactStateFromEngine();
    return prof;
  }, [syncEqReactStateFromEngine]);

  const loadEqCustomProfile = useCallback((profileId: string) => {
    audioEqualizerEngine.loadCustomProfile(profileId);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const deleteEqCustomProfile = useCallback((profileId: string) => {
    audioEqualizerEngine.deleteCustomProfile(profileId);
    syncEqReactStateFromEngine();
  }, [syncEqReactStateFromEngine]);

  const getAudioOutputDiagnostics = useCallback(() => audioEqualizerEngine.getOutputDiagnostics(), []);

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
    if (currentTrack) {
      currentTrackRef.current = currentTrack;
    } else if (!restoredSessionDataRef.current) {
      currentTrackRef.current = null;
    }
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

  const nextTrackRef = useRef<(options?: { crossfadeMs?: number; fromTrackEnd?: boolean }) => void>(() => {});
  const previousTrackRef = useRef<() => void>(() => {});
  const togglePlayPauseRef = useRef<() => void>(() => {});
  const seekToRef = useRef<(seconds: number) => void>(() => {});
  const seekByRef = useRef<(deltaSeconds: number) => void>(() => {});
  const lastMediaSessionPosUpdateRef = useRef<number>(0);

  // Unlock suspended WebAudio AudioContext on first user gesture (required by iOS Safari / WebKit / Android Chrome)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unlockOnce = () => {
      audioEqualizerEngine.unlockFromUserGesture();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Flush playback position reliably on background, tab switch, or native app pause
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFlush = () => flushPlaybackSessionNow();
    const handleVis = () => {
      if (document.visibilityState === 'hidden') {
        flushPlaybackSessionNow();
      }
    };
    window.addEventListener('novamusic:flush-session', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      window.removeEventListener('novamusic:flush-session', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [flushPlaybackSessionNow]);

  // Initialize Native Audio Element & lazily connect Web Audio Equalizer only when non-flat DSP is active
  useEffect(() => {
    let cleanupCurrentAudio: (() => void) | null = null;

    const mountNativeAudio = (skipOldTeardown = false): HTMLAudioElement => {
      if (!skipOldTeardown && cleanupCurrentAudio) {
        cleanupCurrentAudio();
        cleanupCurrentAudio = null;
      }

      const audio = new Audio();
      audio.crossOrigin = null;
      audio.preload = 'auto';
      audio.setAttribute('playsinline', '');
      audio.setAttribute('webkit-playsinline', '');
      audio.setAttribute('x-webkit-airplay', 'allow');
      audio.playbackRate = playbackSpeedRef.current;
      audio.defaultPlaybackRate = playbackSpeedRef.current;
      audio.volume = isMutedRef.current ? 0 : volumeRef.current;
      audioElementRef.current = audio;
      audioEqualizerEngine.attachAudioElement(audio, false);

      const isStale = () => audioElementRef.current !== audio;

      const triggerEndedOnce = () => {
        const sessionId = playbackSessionIdRef.current;
        if (
          !shouldAcceptTrackEndTrigger({
            isStaleElement: isStale(),
            isVideoSuspended: audioSuspendedForVideoRef.current,
            isTrackLoading: isTrackLoadingRef.current,
            activeAudioSessionId: activeAudioSessionIdRef.current,
            playbackSessionId: sessionId,
            endedHandledSessionId: endedHandledSessionRef.current,
            readyState: audio.readyState,
          })
        ) {
          return;
        }
        if (endedSafeguardTimerRef.current) {
          clearTimeout(endedSafeguardTimerRef.current);
          endedSafeguardTimerRef.current = null;
        }
        if (repeatModeRef.current === 'one') {
          const nowRepeat = Date.now();
          if (nowRepeat - lastRepeatRestartAtRef.current < 1000) return;
          lastRepeatRestartAtRef.current = nowRepeat;
          lastObservedTimeRef.current = 0;
          lastTimeAdvanceAtRef.current = nowRepeat;
          audio.currentTime = 0;
          audio.playbackRate = playbackSpeedRef.current;
          audio.play().catch((e) => {
            if (e?.name !== 'AbortError') console.warn('Repeat play error:', e);
          });
          return;
        }
        endedHandledSessionRef.current = sessionId;
        trackTransitionPhaseRef.current = 'ending';
        setTrackTransitionPhase('ending');
        recordListenOutcome('complete');
        nextTrackRef.current({ fromTrackEnd: true });
      };

      const handleTimeUpdate = () => {
        if (isStale() || audioSuspendedForVideoRef.current || isTrackLoadingRef.current) return;
        if (activeAudioSessionIdRef.current !== playbackSessionIdRef.current) return;
        if (Math.abs(audio.playbackRate - playbackSpeedRef.current) > 0.05) {
          audio.playbackRate = playbackSpeedRef.current;
        }
        const curPos = audio.currentTime || 0;
        const pendingResume = pendingResumeSeekRef.current;
        if (
          pendingResume &&
          currentTrackRef.current?.id === pendingResume.trackId &&
          shouldPreservePendingResumeSeek({
            pendingTargetSeconds: pendingResume.positionSeconds,
            currentAudioTimeSeconds: curPos,
          })
        ) {
          tryApplyPendingResumeSeek(audio);
          return;
        }
        if (pendingResume && currentTrackRef.current?.id === pendingResume.trackId) {
          pendingResumeSeekRef.current = null;
        }

        const nowMs = Date.now();
        if (Math.abs(curPos - lastObservedTimeRef.current) > 0.05) {
          lastObservedTimeRef.current = curPos;
          lastTimeAdvanceAtRef.current = nowMs;
        }
        if (curPos > maxPlaybackPositionRef.current) {
          maxPlaybackPositionRef.current = curPos;
        }
        setCurrentTime(curPos);

        const nearEnd = shouldEnterNearEndPhase({
          currentTime: curPos,
          duration: audio.duration || 0,
          isPlaying: !audio.paused,
          isPausedForVideo: audioSuspendedForVideoRef.current,
          repeatMode: repeatModeRef.current,
        });
        if (trackTransitionPhaseRef.current !== 'starting') {
          const nextPhase = resolveNextTransitionPhase({
            currentPhase: trackTransitionPhaseRef.current,
            isNearEnd: nearEnd,
            justStartedTrack: false,
          });
          if (nextPhase !== trackTransitionPhaseRef.current) {
            trackTransitionPhaseRef.current = nextPhase;
            setTrackTransitionPhase(nextPhase);
          }
        }

        const nowPerf = performance.now();
        if (currentTrackRef.current && nowPerf - lastSessionSaveTsRef.current > 2400) {
          flushPlaybackSessionNow(curPos);
        }

        if (
          nowPerf - lastMediaSessionPosUpdateRef.current > 950 &&
          audio.duration &&
          isFinite(audio.duration) &&
          audio.duration > 0
        ) {
          lastMediaSessionPosUpdateRef.current = nowPerf;
          try {
            if (
              typeof navigator !== 'undefined' &&
              'mediaSession' in navigator &&
              typeof navigator.mediaSession.setPositionState === 'function'
            ) {
              navigator.mediaSession.setPositionState({
                duration: audio.duration,
                playbackRate: audio.playbackRate || 1,
                position: Math.min(audio.duration, Math.max(0, curPos)),
              });
            }
          } catch {}
          if (currentTrackRef.current && nowPerf - lastNativeMediaSyncTsRef.current >= 8000) {
            lastNativeMediaSyncTsRef.current = nowPerf;
            const ct = currentTrackRef.current;
            const artUrl = ct.highResArtworkUrl || ct.artworkUrl || '';
            notifyNativePlaybackState(isPlayingRef.current, ct.title, ct.artist, {
              album: ct.album || 'NovaMusic',
              artworkUrl: /^https?:\/\//i.test(artUrl) ? artUrl : '',
              durationSeconds: audio.duration,
              currentTimeSeconds: curPos,
              playbackRate: audio.playbackRate || 1,
            });
          }
        }

        // Keep Auto Radio buffer topped up well before song ends so auto-next is instantaneous
        const totalDur = audio.duration && isFinite(audio.duration) && audio.duration > 35 ? audio.duration : 0;
        if (
          autoPlayEnabledRef.current &&
          totalDur > 0 &&
          curPos / totalDur >= 0.4 &&
          userInterestUpcomingRef.current.length <= 2 &&
          currentTrackRef.current &&
          !isFetchingInterestRef.current
        ) {
          fetchUserInterestTracks(currentTrackRef.current, { append: true });
        }

        // Pre-warm the next song stream once 72% (or <= 26s left) of current track has played for gapless automatic flow
        if (gaplessPlaybackRef.current && totalDur > 0 && (curPos / totalDur >= 0.72 || totalDur - curPos <= 26)) {
          const curTrackId = currentTrackRef.current?.id || '';
          if (curTrackId && prewarmedTrackIdRef.current !== curTrackId) {
            prewarmedTrackIdRef.current = curTrackId;
            const curQ = queueRef.current;
            const qIdx = queueIndexRef.current;
            const upcomingTrack =
              qIdx >= 0 && qIdx + 1 < curQ.length
                ? curQ[qIdx + 1]
                : userInterestUpcomingRef.current[0];
            if (upcomingTrack && !upcomingTrack.isLocalFile) {
              const nextStreamUrl = resolveTrackAudioStreamUrl(upcomingTrack);
              const directUrl = pickDirectAudioFallbackUrl(upcomingTrack);
              const prewarmTarget =
                isNativeMobileRuntime() && !isRemoteBackendReachable()
                  ? directUrl
                  : nextStreamUrl && nextStreamUrl.includes('/api/stream/audio')
                  ? nextStreamUrl
                  : directUrl;
              if (prewarmTarget && /^https?:\/\/|^\//i.test(prewarmTarget)) {
                fetch(prewarmTarget, {
                  headers: { Range: 'bytes=0-65535' },
                  signal: AbortSignal.timeout(8000),
                }).catch(() => {});
              }
            }
          }
        }

        // Guard against premature crossfade / EOF auto-advance when progressive streams temporarily report a short duration
        const reportedDur = Number.isFinite(audio.duration) ? audio.duration : 0;
        const expectedTrackDur = currentTrackRef.current?.durationSeconds || 0;
        const isDurationReliableForEnd =
          reportedDur >= 15 &&
          (expectedTrackDur < 60 || reportedDur >= expectedTrackDur * 0.72);

        // Seamless automatic crossfade before track end when Crossfade is enabled in Settings
        const autoCf = isDurationReliableForEnd
          ? shouldTriggerAutoCrossfade({
              currentTime: curPos,
              duration: reportedDur,
              playbackSpeed: playbackSpeedRef.current,
              crossfadeSeconds: crossfadeSecondsRef.current,
              repeatMode: repeatModeRef.current,
              isPaused: audio.paused,
              alreadyTriggered: crossfadeTriggeredForSessionRef.current,
              isVideoSuspended: audioSuspendedForVideoRef.current,
            })
          : { trigger: false, fadeDurationMs: 0 };
        if (autoCf.trigger) {
          const hasNextTarget =
            (queueRef.current.length > 0 &&
              (queueIndexRef.current + 1 < queueRef.current.length ||
                (repeatModeRef.current === 'all' && queueRef.current.length > 0))) ||
            userInterestUpcomingRef.current.length > 0;
          if (hasNextTarget) {
            crossfadeTriggeredForSessionRef.current = true;
            nextTrackRef.current({ crossfadeMs: autoCf.fadeDurationMs, fromTrackEnd: true });
            return;
          }
        }

        // Recover if browser audio stalls right at track tail without firing `ended`
        if (
          audio.ended ||
          (isDurationReliableForEnd &&
            audio.readyState >= 2 &&
            isNearEndProgressStalled({
              currentTime: curPos,
              duration: reportedDur,
              isPlaying: !audio.paused,
              isVideoSuspended: audioSuspendedForVideoRef.current,
              isTrackLoading: isTrackLoadingRef.current,
              readyState: audio.readyState,
              lastAdvanceAtMs: lastTimeAdvanceAtRef.current,
              nowMs,
            }))
        ) {
          triggerEndedOnce();
        }
      };

      const handleDurationChange = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        if (!isNaN(audio.duration) && audio.duration > 0 && isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
      };

      const handleEnded = () => {
        triggerEndedOnce();
      };

      const handleFailureForActiveAudio = (failSessionId: number, _reason?: unknown) => {
        if (isStale() || audioSuspendedForVideoRef.current || isTrackLoadingRef.current) return;
        if (failSessionId !== playbackSessionIdRef.current) return;
        if (activeAudioSessionIdRef.current !== failSessionId) return;
        // Avoid concurrent retry/skip timers firing twice for the same error attempt
        if (errorRetryTimerRef.current || autoplaySkipTimerRef.current) return;

        stopIncomingCrossfade(true);

        const cur = currentTrackRef.current;
        const canAutoSkip =
          (lastPlaySourceRef.current === 'autoplay' || lastAdvanceAutoRef.current) &&
          consecutiveAutoplayErrorsRef.current < 3;

        const directFallbackUrl = pickDirectAudioFallbackUrl(cur);
        const maxRetries = directFallbackUrl ? 2 : 1;

        if (errorRetryCountRef.current >= maxRetries || !cur) {
          setIsBuffering(false);
          setIsPlaying(false);
          if (errorHandledForSessionRef.current === failSessionId) return;
          errorHandledForSessionRef.current = failSessionId;
          if (canAutoSkip && endedHandledSessionRef.current !== failSessionId) {
            consecutiveAutoplayErrorsRef.current += 1;
            setPlaybackError('Skipping unavailable track...');
            autoplaySkipTimerRef.current = setTimeout(() => {
              autoplaySkipTimerRef.current = null;
              if (
                playbackSessionIdRef.current === failSessionId &&
                endedHandledSessionRef.current !== failSessionId &&
                !audioSuspendedForVideoRef.current
              ) {
                endedHandledSessionRef.current = failSessionId;
                nextTrackRef.current({ fromTrackEnd: true });
              }
            }, 750);
            return;
          }
          setPlaybackError('Could not play track. Please try another song.');
          return;
        }

        const attempt = ++errorRetryCountRef.current;
        const saavnSource = cur.availableSources.find((s) => s.provider === 'saavn' && s.providerTrackId);
        const saavnId = saavnSource?.providerTrackId || '';
        const shouldUseDirectCdn =
          Boolean(directFallbackUrl) && (attempt === 2 || isNativeMobileRuntime());
        const isFastCorsRecovery =
          attempt === 1 && audio.crossOrigin === 'anonymous' && !audioEqualizerEngine.isGraphAttached();
        const savedPosBeforeRetry =
          Number.isFinite(audio.currentTime) && audio.currentTime > 1.5
            ? audio.currentTime
            : currentTimeRef.current > 1.5
            ? currentTimeRef.current
            : 0;
        const knownMaxDur =
          Number.isFinite(audio.duration) && audio.duration > 10
            ? audio.duration
            : cur.durationSeconds || 0;
        const resumeAtSec =
          savedPosBeforeRetry > 1.5 && (!knownMaxDur || savedPosBeforeRetry < knownMaxDur - 3)
            ? savedPosBeforeRetry
            : 0;

        // Keep buffering state active during automatic reconnect so UI doesn't flash paused
        setIsBuffering(true);
        setPlaybackError(isFastCorsRecovery ? null : 'Reconnecting audio...');

        errorRetryTimerRef.current = setTimeout(async () => {
          errorRetryTimerRef.current = null;
          if (isStale() || audioSuspendedForVideoRef.current) return;
          if (
            audioElementRef.current &&
            currentTrackRef.current?.id === cur.id &&
            playbackSessionIdRef.current === failSessionId
          ) {
            if (activeBlobUrlRef.current) {
              URL.revokeObjectURL(activeBlobUrlRef.current);
              activeBlobUrlRef.current = null;
            }
            let nextUrl = '';
            if (shouldUseDirectCdn) {
              nextUrl = directFallbackUrl;
            } else if (isNativeMobileRuntime()) {
              markRemoteBackendUnreachable();
              nextUrl = await resolveDirectAudioUrlStandalone({
                title: cur.title,
                artist: cur.artist,
                saavnId,
              });
            }
            if (!nextUrl) {
              const durParam = cur.durationSeconds && cur.durationSeconds >= 45 ? `&duration=${Math.round(cur.durationSeconds)}` : '';
              nextUrl = resolveApiUrl(
                `/api/stream/audio?title=${encodeURIComponent(cur.title)}&artist=${encodeURIComponent(cur.artist)}${
                  saavnId ? `&saavnId=${encodeURIComponent(saavnId)}` : ''
                }${durParam}`
              );
            }
            if (
              isStale() ||
              audioSuspendedForVideoRef.current ||
              playbackSessionIdRef.current !== failSessionId
            ) {
              return;
            }
            // Drop CORS anonymous on fallback recovery and mount a fresh element ONLY if WebAudio was actually bound
            // (reusing the same element preserves the user-gesture unlock across retries)
            let targetAudio = audio;
            if (audioEqualizerEngine.isGraphAttached()) {
              audioEqualizerEngine.teardownForNativeFallback();
              targetAudio = mountNativeAudio();
            }
            nativeFallbackOnlyAudioRef.current.add(targetAudio);
            if (resumeAtSec > 1.5) {
              pendingResumeSeekRef.current = { trackId: cur.id, positionSeconds: resumeAtSec };
            }
            manualPauseRequestedRef.current = false;
            suppressPauseUntilPerfRef.current = performance.now() + 550;
            targetAudio.crossOrigin = null;
            audioEqualizerEngine.setAttachedCorsReadable(false);
            activeAudioSessionIdRef.current = failSessionId;
            targetAudio.src = nextUrl;
            targetAudio.playbackRate = playbackSpeedRef.current;
            targetAudio.defaultPlaybackRate = playbackSpeedRef.current;
            targetAudio.play().catch((retryErr) => {
              if (retryErr?.name !== 'AbortError' && audioElementRef.current === targetAudio) {
                triggerPlaybackFailureRef.current(failSessionId, retryErr);
              }
            });
          }
        }, isFastCorsRecovery ? 40 : 480);
      };

      triggerPlaybackFailureRef.current = handleFailureForActiveAudio;

      const handleError = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        console.warn('Audio element error:', audio.error);
        handleFailureForActiveAudio(playbackSessionIdRef.current, audio.error);
      };

      const handleLoadedMetadata = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        if (!isNaN(audio.duration) && audio.duration > 0 && isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
        tryApplyPendingResumeSeek(audio);
      };

      const handleLoadedDataOrProgress = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        tryApplyPendingResumeSeek(audio);
      };

      const handlePlay = () => {
        if (isStale() || audioSuspendedForVideoRef.current || isTrackLoadingRef.current) return;
        manualPauseRequestedRef.current = false;
        if (endedSafeguardTimerRef.current) {
          clearTimeout(endedSafeguardTimerRef.current);
          endedSafeguardTimerRef.current = null;
        }
        tryApplyPendingResumeSeek(audio);
        lastTimeAdvanceAtRef.current = Date.now();
        audioEqualizerEngine.resumeIfNeeded();
        audio.playbackRate = playbackSpeedRef.current;
        setIsPlaying(true);
        setPlaybackError(null);
        setResumedSessionNotice(null);
      };

      const handlePause = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        if (
          shouldIgnoreMediaPauseEvent({
            isTrackLoading: isTrackLoadingRef.current,
            isManualPause: manualPauseRequestedRef.current,
            nowPerfMs: performance.now(),
            suppressPauseUntilPerfMs: suppressPauseUntilPerfRef.current,
            activeAudioSessionId: activeAudioSessionIdRef.current,
            playbackSessionId: playbackSessionIdRef.current,
          })
        ) {
          return;
        }
        manualPauseRequestedRef.current = false;
        stopOutgoingCrossfade();
        stopIncomingCrossfade(true);
        setIsPlaying(false);
        setIsBuffering(false);
        flushPlaybackSessionNow();
        if (audio.ended && !audioSuspendedForVideoRef.current) {
          const pausedSession = playbackSessionIdRef.current;
          if (endedSafeguardTimerRef.current) clearTimeout(endedSafeguardTimerRef.current);
          endedSafeguardTimerRef.current = setTimeout(() => {
            endedSafeguardTimerRef.current = null;
            if (
              playbackSessionIdRef.current === pausedSession &&
              activeAudioSessionIdRef.current === pausedSession &&
              !isTrackLoadingRef.current &&
              audio.ended
            ) {
              triggerEndedOnce();
            }
          }, 180);
        }
      };

      const handleWaiting = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        setIsBuffering(true);
      };

      const handlePlaying = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        isTrackLoadingRef.current = false;
        suppressPauseUntilPerfRef.current = 0;
        manualPauseRequestedRef.current = false;
        errorRetryCountRef.current = 0;
        errorHandledForSessionRef.current = -1;
        consecutiveAutoplayErrorsRef.current = 0;
        tryApplyPendingResumeSeek(audio);
        audioEqualizerEngine.resumeIfNeeded();
        startIncomingFadeRampIfPending(audio);
        setIsBuffering(false);
        setIsPlaying(true);
        setPlaybackError(null);
        setResumedSessionNotice(null);
      };

      const handleCanPlay = () => {
        if (isStale() || audioSuspendedForVideoRef.current) return;
        tryApplyPendingResumeSeek(audio);
        setIsBuffering(false);
      };

      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('durationchange', handleDurationChange);
      audio.addEventListener('loadedmetadata', handleLoadedMetadata);
      audio.addEventListener('loadeddata', handleLoadedDataOrProgress);
      audio.addEventListener('progress', handleLoadedDataOrProgress);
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
        audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
        audio.removeEventListener('loadeddata', handleLoadedDataOrProgress);
        audio.removeEventListener('progress', handleLoadedDataOrProgress);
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

    const upgradeAudioForCorsWebAudio = () => {
      const curAudio = audioElementRef.current;
      if (!curAudio || audioSuspendedForVideoRef.current) return;
      if (nativeFallbackOnlyAudioRef.current.has(curAudio)) return;
      const curSrc = curAudio.src || curAudio.currentSrc || '';
      if (!curSrc) {
        curAudio.crossOrigin = 'anonymous';
        return;
      }
      if (/^blob:|^data:/i.test(curSrc) || curAudio.crossOrigin === 'anonymous') {
        audioEqualizerEngine.ensureGraph(audioEqualizerEngine.hasVisualizerConsumers());
        return;
      }
      // NEVER tear down or reload an actively playing stream unless active DSP actually requires WebAudio
      if (!curAudio.paused && !audioEqualizerEngine.needsActiveDsp()) {
        return;
      }
      const prevTime = curAudio.currentTime || 0;
      const wasPlaying = !curAudio.paused;
      const nextAudio = mountNativeAudio();
      nextAudio.crossOrigin = 'anonymous';
      activeAudioSessionIdRef.current = playbackSessionIdRef.current;
      isTrackLoadingRef.current = false;
      nextAudio.src = curSrc;
      nextAudio.playbackRate = playbackSpeedRef.current;
      nextAudio.defaultPlaybackRate = playbackSpeedRef.current;
      nextAudio.volume = isMutedRef.current ? 0 : volumeRef.current;
      audioEqualizerEngine.attachAudioElement(nextAudio, true);
      audioEqualizerEngine.ensureGraph(audioEqualizerEngine.hasVisualizerConsumers());
      try {
        nextAudio.load();
      } catch {}
      const restore = () => {
        if (audioElementRef.current !== nextAudio) return;
        if (prevTime > 0 && isFinite(prevTime)) {
          try {
            nextAudio.currentTime = prevTime;
          } catch {}
        } else {
          tryApplyPendingResumeSeek(nextAudio);
        }
        audioEqualizerEngine.resumeIfNeeded();
        if (wasPlaying) {
          nextAudio.play().catch(() => {});
        }
      };
      if (nextAudio.readyState >= 1) restore();
      else nextAudio.addEventListener('loadedmetadata', restore, { once: true });
    };

    const restorePureNativeAudio = (preservePlayback = true) => {
      const prev = audioElementRef.current;
      const prevSrc = preservePlayback ? prev?.currentSrc || prev?.src || '' : '';
      const prevTime = preservePlayback ? prev?.currentTime || 0 : 0;
      const wasActivelyPlaying = Boolean(
        preservePlayback && prev && !prev.paused && !audioSuspendedForVideoRef.current
      );

      const nextAudio = mountNativeAudio();
      if (!preservePlayback || !prevSrc) return;
      nativeFallbackOnlyAudioRef.current.add(nextAudio);

      activeAudioSessionIdRef.current = playbackSessionIdRef.current;
      isTrackLoadingRef.current = false;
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
    audioEqualizerEngine.setCorsUpgradeHandler(upgradeAudioForCorsWebAudio);

    if (restoredSessionDataRef.current && !restoredHydratedRef.current) {
      restoredHydratedRef.current = true;
      const saved = restoredSessionDataRef.current;
      void hydrateAudioForRestoredTrack(saved.track, saved.positionSeconds || 0, false);
    }

    return () => {
      audioEqualizerEngine.setNativeRestoreHandler(null);
      audioEqualizerEngine.setCorsUpgradeHandler(null);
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
      if (endedSafeguardTimerRef.current) {
        clearTimeout(endedSafeguardTimerRef.current);
        endedSafeguardTimerRef.current = null;
      }
      if (cleanupCurrentAudio) {
        cleanupCurrentAudio();
        cleanupCurrentAudio = null;
      }
      if (trackTransitionTimerRef.current) {
        clearTimeout(trackTransitionTimerRef.current);
        trackTransitionTimerRef.current = null;
      }
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
    };
  }, [
    flushPlaybackSessionNow,
    hydrateAudioForRestoredTrack,
    startIncomingFadeRampIfPending,
    stopIncomingCrossfade,
    stopOutgoingCrossfade,
    tryApplyPendingResumeSeek,
  ]);


  // Handle Play Track
  const playTrack = async (
    track: Track,
    newQueue?: Track[],
    source: 'search' | 'queue' | 'autoplay' | 'default' = 'default',
    options?: { crossfadeMs?: number; fromAutoAdvance?: boolean }
  ) => {
    if (!audioElementRef.current) return;
    const nowTapPerf = performance.now();
    if (
      source !== 'autoplay' &&
      !options?.fromAutoAdvance &&
      shouldSkipDuplicateTrackTap({
        nextTrackId: track.id,
        currentTrackId: currentTrackRef.current?.id,
        isTrackLoading: isTrackLoadingRef.current,
        nowPerfMs: nowTapPerf,
        lastActivationPerfMs: lastPlayClickPerfRef.current,
      })
    ) {
      return;
    }
    lastPlayClickTrackIdRef.current = track.id;
    lastPlayClickPerfRef.current = nowTapPerf;

    // Resume/unlock AudioContext synchronously during user gesture before any async stream resolution (critical for iOS/macOS WebKit & Android)
    if (source !== 'autoplay' && !options?.fromAutoAdvance) {
      audioEqualizerEngine.unlockFromUserGesture();
    } else {
      audioEqualizerEngine.resumeIfNeeded();
    }
    if (
      !options?.fromAutoAdvance &&
      source !== 'autoplay' &&
      currentTrackRef.current &&
      currentTrackRef.current.id !== track.id
    ) {
      recordListenOutcome('manual_switch');
    }
    const cfCompat = checkCrossfadeCompatibility({
      inVideoMode: audioSuspendedForVideoRef.current,
      isCurrentPreviewOnly: currentTrackRef.current?.playbackType === 'preview',
      gaplessPlayback: gaplessPlaybackRef.current,
      crossfadeSeconds: crossfadeSecondsRef.current,
    });
    const configuredCrossfadeMs = cfCompat.allowed ? cfCompat.effectiveDurationMs : 0;
    const requestedCrossfadeMs =
      typeof options?.crossfadeMs === 'number' ? options.crossfadeMs : configuredCrossfadeMs;

    track = dbService.applyMetadataOverride(track);
    hydrateSeqRef.current += 1;
    pendingResumeSeekRef.current = null;
    maxPlaybackPositionRef.current = 0;
    prewarmedTrackIdRef.current = '';
    crossfadeTriggeredForSessionRef.current = false;
    lastObservedTimeRef.current = -1;
    lastTimeAdvanceAtRef.current = Date.now();
    lastAdvanceAutoRef.current = source === 'autoplay' || Boolean(options?.fromAutoAdvance);
    setResumedSessionNotice(null);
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
    if (endedSafeguardTimerRef.current) {
      clearTimeout(endedSafeguardTimerRef.current);
      endedSafeguardTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    errorHandledForSessionRef.current = -1;
    lastPlaySourceRef.current = source;
    if (source !== 'autoplay' && !options?.fromAutoAdvance) {
      consecutiveAutoplayErrorsRef.current = 0;
    }
    if (source !== 'autoplay') {
      autoPlayChainCountRef.current = 0;
      userInterestUpcomingRef.current = [];
      setUserInterestUpcoming([]);
      setUserInterestCluster(getVibeClusterDisplayName(classifyTrackVibe(track)));
    } else {
      autoPlayChainCountRef.current += 1;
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

    isTrackLoadingRef.current = true;
    manualPauseRequestedRef.current = false;
    suppressPauseUntilPerfRef.current = performance.now() + 550;
    const sessionId = ++playbackSessionIdRef.current;
    currentTrackRef.current = track;
    audioSuspendedForVideoRef.current = false;
    externalVideoControllerRef.current = null;
    setPlaybackError(null);
    setIsOfflinePlayback(false);
    setInPlayerVideoMode(false); // start in standard artwork view
    setIsVideoResolving(false);
    setIsBuffering(true);
    setIsPlaying(true);

    // Pause outgoing audio immediately unless crossfading so ended/pause tail events from Track A never fire into Track B
    if (requestedCrossfadeMs <= 0) {
      try {
        audioElementRef.current.pause();
      } catch {}
    }

    try {
      // 1. Check if track is a local imported file or downloaded locally in IndexedDB
      recordPlayedTrack(track);
      if (track.isLocalFile) {
        const localRec = await dbService.getLocalTrackById(track.id);
        if (localRec) {
          if (playbackSessionIdRef.current !== sessionId) return;
          playLocalTrackRecord(localRec, newQueue);
          return;
        }
      }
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
        if (source !== 'autoplay') {
          interestAnchorTrackRef.current = track;
          fetchUserInterestTracks(track, { append: false });
        } else if (userInterestUpcomingRef.current.length <= 3) {
          fetchUserInterestTracks(track, { append: true });
        }
        return;
      }

      // 2. Select best playback source (NEVER pick a 30s preview URL or dead blob URL over full-length /api/stream/audio)
      const chosenStreamUrl = resolveTrackAudioStreamUrl(track);
      const candidateSource =
        track.availableSources.find((s) => sanitizeRestorableSourceUrl(s.streamUrl).startsWith('/api/stream/audio')) ||
        track.availableSources.find((s) => s.isFullTrack !== false && sanitizeRestorableSourceUrl(s.streamUrl).startsWith('http')) ||
        track.availableSources.find((s) => sanitizeRestorableSourceUrl(s.streamUrl).startsWith('/api/')) ||
        track.availableSources[0];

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

      // Trigger user-interest recommendations: anchor & replace on explicit track switch, append when running low during autoplay
      if (source !== 'autoplay') {
        interestAnchorTrackRef.current = track;
        fetchUserInterestTracks(track, { append: false });
      } else {
        const curVibe = classifyTrackVibe(track);
        const isStrictAnchor = Boolean(curVibe && STRICT_ISOLATED_VIBES.has(curVibe));
        if (!isStrictAnchor && autoPlayChainCountRef.current > 0 && autoPlayChainCountRef.current % 5 === 0) {
          interestAnchorTrackRef.current = track;
        }
        if (userInterestUpcomingRef.current.length <= 4) {
          fetchUserInterestTracks(track, { append: true });
        }
      }

      setCurrentTrack(track);
      triggerStartingTransition();
      setDuration(track.durationSeconds || 0);
      setCurrentTime(0);
      const verifiedReg = findVerifiedOfficialVideo(track.title, track.artist);
      const initialVideoId =
        verifiedReg?.videoId ||
        (isValidYouTubeVideoId(track.youtubeVideoId) ? track.youtubeVideoId.trim() : null);
      setActiveVideoId(initialVideoId);

      // Resolve verified official YouTube music video ID in background (strict title+artist match)
      if (!initialVideoId) {
        setIsVideoResolving(true);
        YouTubeService.resolveVideoId(track.title, track.artist, {
          durationSeconds: track.durationSeconds,
          album: track.album,
        })
          .then((vid) => {
            if (playbackSessionIdRef.current === sessionId && isValidYouTubeVideoId(vid)) {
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

      // Resolve direct CDN URL in APK standalone mode before calling audio.play()
      const playableStreamUrl = await resolvePlayableAudioUrlForClient(track, chosenStreamUrl);
      if (playbackSessionIdRef.current !== sessionId) {
        return;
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
      const isBlobUrl = /^blob:|^data:/i.test(playableStreamUrl);
      const allowCors = !nativeFallbackOnlyAudioRef.current.has(audio);
      const isCorsCapable = allowCors && isCorsCapableAudioUrl(playableStreamUrl);
      if (!didCrossfade) {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {}
      }
      audio.crossOrigin = isCorsCapable && !isBlobUrl ? 'anonymous' : null;
      activeAudioSessionIdRef.current = sessionId;
      manualPauseRequestedRef.current = false;
      suppressPauseUntilPerfRef.current = performance.now() + 550;
      isTrackLoadingRef.current = false;
      audio.src = playableStreamUrl;
      audio.playbackRate = playbackSpeedRef.current;
      audio.defaultPlaybackRate = playbackSpeedRef.current;
      audio.volume = didCrossfade ? 0 : (isMutedRef.current ? 0 : volumeRef.current);
      audioEqualizerEngine.setAttachedCorsReadable(isCorsCapable);
      audioEqualizerEngine.resumeIfNeeded();

      try {
        await audio.play();
        if (playbackSessionIdRef.current === sessionId) {
          setIsPlaying(true);
          dbService.addHistory(track).catch(() => {});
        }
      } catch (err: any) {
        stopIncomingCrossfade(true);
        if (err?.name === 'AbortError' || playbackSessionIdRef.current !== sessionId) {
          return;
        }
        if (err?.name === 'NotAllowedError') {
          suppressPauseUntilPerfRef.current = 0;
          setIsPlaying(false);
          setIsBuffering(false);
          setPlaybackError('Autoplay paused by browser policy. Click Play to start listening.');
          return;
        }

        console.warn('Audio playback error:', err);
        if (!audio.error) {
          triggerPlaybackFailureRef.current(sessionId, err);
        }
      }
    } finally {
      if (playbackSessionIdRef.current === sessionId) {
        isTrackLoadingRef.current = false;
      }
    }
  };

  // Play an imported local audio file from IndexedDB
  const playLocalTrackRecord = (record: LocalTrackRecord, queueTracks?: Track[]) => {
    if (!audioElementRef.current) return;
    if (errorRetryTimerRef.current) {
      clearTimeout(errorRetryTimerRef.current);
      errorRetryTimerRef.current = null;
    }
    if (autoplaySkipTimerRef.current) {
      clearTimeout(autoplaySkipTimerRef.current);
      autoplaySkipTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    errorHandledForSessionRef.current = -1;
    hydrateSeqRef.current += 1;
    pendingResumeSeekRef.current = null;
    crossfadeTriggeredForSessionRef.current = false;
    isTrackLoadingRef.current = true;
    playbackSessionIdRef.current += 1;
    audioSuspendedForVideoRef.current = false;
    externalVideoControllerRef.current = null;
    setPlaybackError(null);
    setIsBuffering(false);
    setIsOfflinePlayback(true);
    setIsVideoResolving(false);
    setActiveVideoId(null);
    setInPlayerVideoMode(false);
    setResumedSessionNotice(null);

    const cfCompat = checkCrossfadeCompatibility({
      inVideoMode: false,
      isCurrentPreviewOnly: false,
      gaplessPlayback: gaplessPlaybackRef.current,
      crossfadeSeconds: crossfadeSecondsRef.current,
    });
    const requestedFadeMs = cfCompat.allowed ? cfCompat.effectiveDurationMs : 0;
    const didCrossfade = beginDualDeckCrossfade(requestedFadeMs);

    if (!didCrossfade && activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
    }

    const blobUrl = URL.createObjectURL(record.blob);
    activeBlobUrlRef.current = blobUrl;

    const base = record.track;
    const rawFormat = (base.audioSpecs?.format || '').toLowerCase();
    const mappedFormat: PlaybackSource['format'] =
      rawFormat === 'mp3' ||
      rawFormat === 'm4a' ||
      rawFormat === 'flac' ||
      rawFormat === 'wav' ||
      rawFormat === 'ogg' ||
      rawFormat === 'opus' ||
      rawFormat === 'aac' ||
      rawFormat === 'alac' ||
      rawFormat === 'wma' ||
      rawFormat === 'aiff' ||
      rawFormat === 'mp4'
        ? rawFormat
        : 'stream';

    const rawTrack: Track = {
      ...base,
      id: record.id,
      artworkUrl: base.customArtworkUrl || base.artworkUrl || '',
      customArtworkUrl: base.customArtworkUrl,
      primarySource: 'local',
      playbackType: 'local',
      isLocalFile: true,
      folderName: record.folderName,
      addedAt: record.addedAt,
      availableSources: [
        {
          provider: 'local',
          providerTrackId: record.id,
          streamUrl: blobUrl,
          quality: base.audioSpecs?.isLossless
            ? `Lossless ${(base.audioSpecs.format || 'AUDIO').toUpperCase()}`
            : base.audioSpecs?.bitrateKbps
            ? `${base.audioSpecs.bitrateKbps}kbps ${(base.audioSpecs.format || 'AUDIO').toUpperCase()}`
            : (base.audioSpecs?.format || 'Local Audio').toUpperCase(),
          format: mappedFormat,
          fileSizeBytes: record.fileSizeBytes,
          isFullTrack: true,
          isDownloadable: false,
        },
      ],
    };

    const track = dbService.applyMetadataOverride(rawTrack);
    currentTrackRef.current = track;
    setCurrentTrack(track);
    triggerStartingTransition();
    setActiveSource(track.availableSources[0]);
    setDuration(track.durationSeconds || 0);
    setCurrentTime(0);

    if (queueTracks && queueTracks.length > 0) {
      const idx = queueTracks.findIndex((t) => t.id === track.id);
      const resolvedIdx = idx >= 0 ? idx : 0;
      queueRef.current = queueTracks;
      queueIndexRef.current = resolvedIdx;
      setQueue(queueTracks);
      setQueueIndex(resolvedIdx);
    } else if (queueRef.current.every((t) => t.id !== track.id)) {
      queueRef.current = [track];
      queueIndexRef.current = 0;
      setQueue([track]);
      setQueueIndex(0);
    }

    const audio = audioElementRef.current;
    if (!audio) return;
    audio.crossOrigin = null;
    activeAudioSessionIdRef.current = playbackSessionIdRef.current;
    manualPauseRequestedRef.current = false;
    suppressPauseUntilPerfRef.current = performance.now() + 450;
    isTrackLoadingRef.current = false;
    audio.src = blobUrl;
    audio.playbackRate = playbackSpeedRef.current;
    audio.defaultPlaybackRate = playbackSpeedRef.current;
    audio.volume = didCrossfade ? 0 : (isMutedRef.current ? 0 : volumeRef.current);
    audioEqualizerEngine.setAttachedCorsReadable(true);
    audioEqualizerEngine.resumeIfNeeded();
    audio.play().catch((err) => {
      stopIncomingCrossfade(true);
      if (err?.name !== 'AbortError') {
        suppressPauseUntilPerfRef.current = 0;
        setIsPlaying(false);
        console.warn('Local audio play error:', err);
      }
    });
    setIsPlaying(true);
    recordPlayedTrack(track);
    dbService.addHistory(track).catch(() => {});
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
    if (autoplaySkipTimerRef.current) {
      clearTimeout(autoplaySkipTimerRef.current);
      autoplaySkipTimerRef.current = null;
    }
    errorRetryCountRef.current = 0;
    errorHandledForSessionRef.current = -1;
    hydrateSeqRef.current += 1;
    pendingResumeSeekRef.current = null;
    crossfadeTriggeredForSessionRef.current = false;
    isTrackLoadingRef.current = true;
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

    const rawPseudoTrack: Track = {
      id: item.trackId,
      title: item.title,
      artist: item.artist,
      album: item.album,
      durationSeconds: item.durationSeconds,
      artworkUrl: item.artworkUrl,
      primarySource: item.sourceProvider,
      playbackType: 'downloaded',
      videoUrl: item.isVideo ? blobUrl : undefined,
      audioSpecs: item.audioSpecs,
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

    const pseudoTrack = dbService.applyMetadataOverride(rawPseudoTrack);
    currentTrackRef.current = pseudoTrack;
    setCurrentTrack(pseudoTrack);
    triggerStartingTransition();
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
    audio.crossOrigin = null;
    activeAudioSessionIdRef.current = playbackSessionIdRef.current;
    manualPauseRequestedRef.current = false;
    suppressPauseUntilPerfRef.current = performance.now() + 450;
    isTrackLoadingRef.current = false;
    audio.src = blobUrl;
    audio.playbackRate = playbackSpeedRef.current;
    audio.defaultPlaybackRate = playbackSpeedRef.current;
    audio.volume = didCrossfade ? 0 : (isMutedRef.current ? 0 : volumeRef.current);
    audioEqualizerEngine.setAttachedCorsReadable(true);
    audioEqualizerEngine.resumeIfNeeded();
    audio.play().catch((err) => {
      stopIncomingCrossfade(true);
      if (err?.name !== 'AbortError') {
        suppressPauseUntilPerfRef.current = 0;
        setIsPlaying(false);
        console.warn('Audio play error:', err);
      }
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
      nextTrackRef.current({ fromTrackEnd: true });
    }
  }, [setCurrentTime]);

  const togglePlayPause = () => {
    const activeTrack = currentTrackRef.current || currentTrack;
    if (!activeTrack) return;

    if (externalVideoControllerRef.current) {
      if (inPlayerVideoModeRef.current) {
        if (isPlayingRef.current) {
          externalVideoControllerRef.current.pause();
          setIsPlaying(false);
          flushPlaybackSessionNow();
        } else {
          setPlaybackError(null);
          setResumedSessionNotice(null);
          externalVideoControllerRef.current.play();
          setIsPlaying(true);
        }
        return;
      }
      // Clear stale video controller if user exited video mode
      externalVideoControllerRef.current = null;
      audioSuspendedForVideoRef.current = false;
    }

    if (!audioElementRef.current) return;
    const audio = audioElementRef.current;
    const toggleIntent = resolveTogglePlayPauseIntent({
      isPlaying: isPlayingRef.current,
      isTrackLoading: isTrackLoadingRef.current,
      audioPaused: audio.paused,
      audioEnded: audio.ended,
      audioReadyState: audio.readyState,
    });
    if (toggleIntent === 'pause') {
      manualPauseRequestedRef.current = true;
      suppressPauseUntilPerfRef.current = 0;
      audio.pause();
      return;
    }
    if (toggleIntent === 'cancel_loading') {
      playbackSessionIdRef.current += 1;
      hydrateSeqRef.current += 1;
      isTrackLoadingRef.current = false;
      manualPauseRequestedRef.current = true;
      suppressPauseUntilPerfRef.current = 0;
      try {
        audio.pause();
      } catch {}
      setIsPlaying(false);
      setIsBuffering(false);
      flushPlaybackSessionNow();
      return;
    }

    // Clear any stale loading / video locks when user explicitly taps Play
    isTrackLoadingRef.current = false;
    manualPauseRequestedRef.current = false;
    suppressPauseUntilPerfRef.current = performance.now() + 450;
    audioSuspendedForVideoRef.current = false;
    activeAudioSessionIdRef.current = playbackSessionIdRef.current;
    setPlaybackError(null);
    setResumedSessionNotice(null);
    audioEqualizerEngine.unlockFromUserGesture();

    if (audio.ended) {
      try {
        audio.currentTime = 0;
      } catch {}
    }

    const resumePos =
      pendingResumeSeekRef.current?.trackId === activeTrack.id
        ? pendingResumeSeekRef.current.positionSeconds
        : audio.ended
        ? 0
        : currentTimeRef.current || 0;
    const hasSrc = Boolean(audio.currentSrc || audio.getAttribute('src'));

    if (!hasSrc || audio.error) {
      void hydrateAudioForRestoredTrack(activeTrack, resumePos, true);
      return;
    }

    if (resumePos > 0.25 && Math.abs((audio.currentTime || 0) - resumePos) > 1.75) {
      pendingResumeSeekRef.current = { trackId: activeTrack.id, positionSeconds: resumePos };
      tryApplyPendingResumeSeek(audio);
    }

    setIsPlaying(true);
    audio.play().catch((err) => {
      if (err?.name === 'AbortError') return;
      if (err?.name === 'NotAllowedError') {
        suppressPauseUntilPerfRef.current = 0;
        setIsPlaying(false);
        setPlaybackError('Click Play to start listening.');
        return;
      }
      // Recover automatically if stream URL/blob/CORS state failed
      nativeFallbackOnlyAudioRef.current.add(audio);
      void hydrateAudioForRestoredTrack(activeTrack, resumePos, true);
    });
  };

  const seekTo = (seconds: number) => {
    if (externalVideoControllerRef.current) {
      const extDur = externalVideoControllerRef.current.getDuration() || durationRef.current || 300;
      const clamped = Math.max(0, Math.min(extDur, seconds));
      pendingResumeSeekRef.current = null;
      externalVideoControllerRef.current.seekTo(clamped);
      setCurrentTime(clamped);
      flushPlaybackSessionNow(clamped);
      return;
    }

    if (!audioElementRef.current) return;
    const audio = audioElementRef.current;
    const maxDur =
      audio.duration && isFinite(audio.duration)
        ? audio.duration
        : durationRef.current || currentTrackRef.current?.durationSeconds || 300;
    const clamped = Math.max(0, Math.min(maxDur, seconds));
    pendingResumeSeekRef.current =
      currentTrackRef.current && audio.readyState < 1 && clamped > 0.25
        ? { trackId: currentTrackRef.current.id, positionSeconds: clamped }
        : null;
    try {
      audio.currentTime = clamped;
    } catch {}
    setCurrentTime(clamped);
    flushPlaybackSessionNow(clamped);
    const activeT = currentTrackRef.current;
    if (activeT) {
      const art = activeT.highResArtworkUrl || activeT.artworkUrl || '';
      notifyNativePlaybackState(isPlayingRef.current, activeT.title, activeT.artist, {
        album: activeT.album || 'NovaMusic',
        artworkUrl: /^https?:\/\//i.test(art) ? art : '',
        durationSeconds: maxDur,
        currentTimeSeconds: clamped,
        playbackRate: playbackSpeedRef.current || 1,
      });
    }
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

  const setVolumeImmediate = useCallback((newVol: number) => {
    const val = Math.max(0, Math.min(1, newVol));
    volumeRef.current = val;
    if (externalVideoControllerRef.current) {
      externalVideoControllerRef.current.setVolume(val, isMutedRef.current);
    }
    if (audioElementRef.current && !incomingFadeStateRef.current) {
      audioElementRef.current.volume = isMutedRef.current ? 0 : val;
    }
  }, []);

  const setVolumeLevel = (newVol: number) => {
    const val = Math.max(0, Math.min(1, newVol));
    volumeRef.current = val;
    setVolume(val);
    if (externalVideoControllerRef.current) {
      externalVideoControllerRef.current.setVolume(val, isMutedRef.current);
    }
    if (audioElementRef.current && !incomingFadeStateRef.current) {
      audioElementRef.current.volume = isMutedRef.current ? 0 : val;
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

  const nextTrack = async (options?: { crossfadeMs?: number; fromTrackEnd?: boolean }) => {
    const nowAdvance = Date.now();
    const advanceSession = playbackSessionIdRef.current;
    if (options?.fromTrackEnd) {
      if (
        lastAutoAdvanceSessionRef.current === advanceSession &&
        nowAdvance - lastAutoAdvanceTsRef.current < 1500
      ) {
        return;
      }
      lastAutoAdvanceSessionRef.current = advanceSession;
      lastAutoAdvanceTsRef.current = nowAdvance;
    } else {
      recordListenOutcome('manual_switch');
    }

    const myAdvanceSeq = ++advanceSeqRef.current;
    const isSupersededAdvance = () =>
      advanceSeqRef.current !== myAdvanceSeq || playbackSessionIdRef.current !== advanceSession;

    const curQueue = queueRef.current;
    const curIdx = queueIndexRef.current;
    const cfOpt = {
      ...(options?.crossfadeMs !== undefined ? { crossfadeMs: options.crossfadeMs } : {}),
      ...(options?.fromTrackEnd ? { fromAutoAdvance: true } : {}),
    };

    // 1 & 2. Advance deterministically in the visible Up Next queue order (or wrap around when Repeat All is active)
    const queueNext = resolveQueueAdvance(curQueue, curIdx, repeatModeRef.current);
    if (queueNext) {
      queueIndexRef.current = queueNext.nextIndex;
      setQueueIndex(queueNext.nextIndex);
      void playTrack(queueNext.track, undefined, 'queue', cfOpt);
      return;
    }

    // Stop cleanly after manual queue ends when user disabled Auto-Play
    if (options?.fromTrackEnd && !autoPlayEnabledRef.current) {
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }

    // 3. Auto Radio Autoplay: Pick an unseen, artist-diverse track matching the user's vibe
      if (userInterestUpcomingRef.current.length > 0) {
        const { nextSong, remaining } = pickRandomizedInterestTrack(
          userInterestUpcomingRef.current,
          currentTrackRef.current
        );

        if (nextSong) {
          const orderedRemaining = orderInterestPoolForDisplay(remaining, nextSong);
          userInterestUpcomingRef.current = orderedRemaining;
          setUserInterestUpcoming(orderedRemaining);
          void playTrack(nextSong, undefined, 'autoplay', cfOpt);
          if (orderedRemaining.length <= 4) {
            fetchUserInterestTracks(nextSong, { append: true });
          }
          return;
        }
      }

      // 4. Dynamically fetch fresh Auto Radio recommendations when upcoming buffer is exhausted
      const cur = currentTrackRef.current;
      if (cur) {
        try {
          const res = await fetchInterestRecommendations(cur, 11500);
          if (isSupersededAdvance()) return;
          if (res.ok) {
            const data = await res.json();
            if (isSupersededAdvance()) return;
            if (data.clusterName) setUserInterestCluster(data.clusterName);
            if (Array.isArray(data.tracks) && data.tracks.length > 0) {
              const candidates = resolveAutoplayRecoveryTracks({
                seedTrack: cur,
                rawTracks: data.tracks,
                applyVibeFilter: (tracks) => tracks.filter((t) => areTracksTasteCompatible(cur, t)),
                filterUnplayedFresh: (tracks) => filterUnplayedFreshTracks(tracks, cur),
              });

              const { nextSong, remaining } = pickRandomizedInterestTrack(candidates, cur);
              if (nextSong) {
                const orderedRemaining = orderInterestPoolForDisplay(remaining, nextSong);
                userInterestUpcomingRef.current = orderedRemaining;
                setUserInterestUpcoming(orderedRemaining);
                void playTrack(nextSong, undefined, 'autoplay', cfOpt);
                return;
              }
            }
          }
        } catch (err) {
          console.warn('Smart interest auto-play recovery error:', err);
        }

        if (isSupersededAdvance()) return;

        // 5. Emergency fallback: use cached home feed / local history / queue pool so song end never silently stalls
        try {
          const emergencyPool = await fetchEmergencyFeedCandidates(cur);
          if (isSupersededAdvance()) return;
          if (emergencyPool.length > 0) {
            const { nextSong, remaining } = pickRandomizedInterestTrack(emergencyPool, cur);
            const chosen = nextSong || emergencyPool[0];
            if (chosen) {
              const orderedRemaining = orderInterestPoolForDisplay(remaining.slice(0, 12), chosen);
              userInterestUpcomingRef.current = orderedRemaining;
              setUserInterestUpcoming(orderedRemaining);
              void playTrack(chosen, undefined, 'autoplay', cfOpt);
              return;
            }
          }
        } catch {}
      }

    if (!isSupersededAdvance()) {
      setIsPlaying(false);
    }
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
  seekByRef.current = seekBy;

  const setGaplessPlayback = (enabled: boolean) => {
    gaplessPlaybackRef.current = enabled;
    setGaplessPlaybackState(enabled);
    try {
      window.localStorage?.setItem('novamusic_gapless', enabled ? 'true' : 'false');
    } catch {}
  };

  const setShuffleMode = (mode: ShuffleMode) => {
    shuffleModeRef.current = mode;
    setShuffleModeState(mode);
    if (isShuffledRef.current && queueRef.current.length > 2) {
      const splitIdx = queueIndexRef.current >= 0 ? queueIndexRef.current + 1 : 0;
      const playedPrefix = queueRef.current.slice(0, splitIdx);
      const upcoming = queueRef.current.slice(splitIdx);
      const shuffledUpcoming = smartShuffleQueue(upcoming, {
        mode,
        seedTrack: currentTrackRef.current,
        recentTrackIds: recentPlayedKeysRef.current,
        favoriteTrackIds: favoriteIdsRef.current,
        avoidRepeatArtist: mode === 'smart',
      });
      const nextQ = [...playedPrefix, ...shuffledUpcoming];
      queueRef.current = nextQ;
      setQueue(nextQ);
    }
  };

  const dedupeQueue = (): number => {
    const res = deduplicateUpcomingQueue(queueRef.current, queueIndexRef.current);
    if (res.removedCount > 0) {
      queueRef.current = res.cleanedQueue;
      setQueue(res.cleanedQueue);
    }
    return res.removedCount;
  };

  const listQueueSnapshots = () => loadQueueBackups();

  const createQueueSnapshot = (name?: string) => {
    if (queueRef.current.length === 0) return null;
    const label = (name || '').trim() || `Queue (${queueRef.current.length} songs)`;
    return saveQueueBackup(label, queueRef.current, queueIndexRef.current);
  };

  const restoreQueueSnapshot = (snapshot: QueueBackupSnapshot) => {
    if (!snapshot?.tracks || snapshot.tracks.length === 0) return;
    const idx = Math.max(0, Math.min(snapshot.tracks.length - 1, snapshot.queueIndex || 0));
    queueRef.current = snapshot.tracks;
    queueIndexRef.current = idx;
    setQueue(snapshot.tracks);
    setQueueIndex(idx);
    playTrack(snapshot.tracks[idx], snapshot.tracks, 'queue');
  };

  const removeQueueSnapshot = (id: string) => {
    deleteQueueBackup(id);
  };

  const dismissResumedSessionNotice = () => {
    setResumedSessionNotice(null);
  };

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
      const shuffledUpcoming = smartShuffleQueue(upcoming, {
        mode: shuffleModeRef.current,
        seedTrack: currentTrackRef.current,
        recentTrackIds: recentPlayedKeysRef.current,
        favoriteTrackIds: favoriteIdsRef.current,
        avoidRepeatArtist: shuffleModeRef.current === 'smart',
      });
      const nextQ = [...playedPrefix, ...shuffledUpcoming];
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

  const setAutoPlayEnabled = (enabled: boolean) => {
    autoPlayEnabledRef.current = enabled;
    setAutoPlayEnabledState(enabled);
    saveAutoPlayPreferences({ enabled, mode: autoPlayModeRef.current });
  };

  const setAutoPlayMode = (mode: AutoPlayMode) => {
    autoPlayModeRef.current = mode;
    setAutoPlayModeState(mode);
    saveAutoPlayPreferences({ enabled: autoPlayEnabledRef.current, mode });
    const cur = currentTrackRef.current;
    if (userInterestUpcomingRef.current.length > 0) {
      const reordered = orderInterestPoolForDisplay(userInterestUpcomingRef.current, cur);
      userInterestUpcomingRef.current = reordered;
      setUserInterestUpcoming(reordered);
    }
    if (cur) {
      fetchUserInterestTracks(cur, { append: false, forceRefresh: true });
    }
  };

  const dismissRecommendation = (track: Track, scope: 'track' | 'artist' = 'track') => {
    if (!track) return;
    const action = scope === 'artist' ? 'dismiss_artist' : 'dislike';
    commitInterestProfile(recordExplicitFeedback(getInterestProfile(), track, action));
    const targetTitleKey = normalizeTrackIdentityKey(track.title);
    const targetArtistKey = getPrimaryArtistKey(track.artist);
    const filtered = userInterestUpcomingRef.current.filter((t) => {
      if (!t || t.id === track.id) return false;
      if (targetTitleKey && normalizeTrackIdentityKey(t.title) === targetTitleKey) return false;
      if (scope === 'artist' && targetArtistKey && getPrimaryArtistKey(t.artist) === targetArtistKey) {
        return false;
      }
      return true;
    });
    userInterestUpcomingRef.current = filtered;
    setUserInterestUpcoming(filtered);
    const cur = currentTrackRef.current;
    if (cur && filtered.length <= 3) {
      fetchUserInterestTracks(cur, { append: true });
    }
    try {
      window.dispatchEvent(new CustomEvent('novamusic:interest-updated'));
    } catch {}
  };

  const undoDismissRecommendation = (track: Track) => {
    if (!track) return;
    commitInterestProfile(recordExplicitFeedback(getInterestProfile(), track, 'undo_dislike'));
    const cur = currentTrackRef.current;
    if (cur && cur.id === track.id) return;
    const exists = userInterestUpcomingRef.current.some((t) => t.id === track.id);
    if (!exists) {
      const next = [track, ...userInterestUpcomingRef.current];
      userInterestUpcomingRef.current = next;
      setUserInterestUpcoming(next);
    }
    try {
      window.dispatchEvent(new CustomEvent('novamusic:interest-updated'));
    } catch {}
  };

  const startInterestRadio = async (seedTrack?: Track | null) => {
    setAutoPlayEnabled(true);
    let seed = seedTrack || currentTrackRef.current;
    if (!seed) {
      setIsLoadingInterest(true);
      try {
        const [favorites, history] = await Promise.all([
          dbService.getFavorites().catch(() => [] as Track[]),
          dbService.getHistory(30).catch(() => [] as { id: string; track: Track; timestamp: number }[]),
        ]);
        const histTracks = history.map((h) => h?.track).filter(Boolean) as Track[];
        let feedTracks: Track[] = [];
        if (favorites.length === 0 && histTracks.length === 0) {
          const feedRes = await fetch(resolveApiUrl('/api/home/feed'), { signal: AbortSignal.timeout(5000) }).catch(
            () => null
          );
          if (feedRes && feedRes.ok) {
            const feedData = await feedRes.json();
            for (const val of Object.values(feedData || {})) {
              if (Array.isArray(val)) {
                for (const item of val) {
                  if (item && typeof item === 'object' && (item as Track).id && (item as Track).title) {
                    feedTracks.push(item as Track);
                  }
                }
              }
            }
          }
        }
        seed = pickPersonalizedRadioSeed(getInterestProfile(), favorites, histTracks, feedTracks);
      } catch {
        seed = null;
      } finally {
        if (!seed) setIsLoadingInterest(false);
      }
    }
    if (!seed) return;
    interestAnchorTrackRef.current = seed;
    await playTrack(seed, [seed], 'default');
  };

  const switchPlaybackSource = (source: PlaybackSource) => {
    if (!audioElementRef.current || !source.streamUrl) return;
    errorRetryCountRef.current = 0;
    const rawProxied = resolveApiUrl(
      source.streamUrl.startsWith('http') && currentTrackRef.current
        ? `/api/stream/audio?title=${encodeURIComponent(currentTrackRef.current.title)}&artist=${encodeURIComponent(currentTrackRef.current.artist)}&streamUrl=${encodeURIComponent(source.streamUrl)}`
        : source.streamUrl
    );
    const proxiedUrl =
      isNativeMobileRuntime() && !isRemoteBackendReachable() && /^https?:\/\//i.test(source.streamUrl)
        ? source.streamUrl
        : rawProxied;
    setActiveSource({ ...source, streamUrl: proxiedUrl });
    const audio = audioElementRef.current;
    const prevTime = audio.currentTime || 0;
    const shouldResume = isPlaying;
    const isBlobUrl = /^blob:|^data:/i.test(proxiedUrl);
    const isCorsCapable = isCorsCapableAudioUrl(proxiedUrl);
    audio.crossOrigin = isCorsCapable && !isBlobUrl ? 'anonymous' : null;
    audio.src = proxiedUrl;
    audio.playbackRate = playbackSpeedRef.current;
    audio.defaultPlaybackRate = playbackSpeedRef.current;
    audioEqualizerEngine.setAttachedCorsReadable(isCorsCapable);
    audioEqualizerEngine.resumeIfNeeded();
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

  const cancelDownload = (progressKey: string) => {
    const ctrl = downloadAbortMapRef.current.get(progressKey);
    if (ctrl) {
      try {
        ctrl.abort();
      } catch {}
      downloadAbortMapRef.current.delete(progressKey);
    }
    setDownloadProgressMap((prev) => {
      if (!prev[progressKey]) return prev;
      return {
        ...prev,
        [progressKey]: {
          ...prev[progressKey],
          status: 'error',
          errorMessage: 'Download cancelled',
        },
      };
    });
  };

  // Download track directly as MP3 and save file to user's device + Offline IndexedDB with SHA-256 verification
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

    const abortController = new AbortController();
    downloadAbortMapRef.current.set(track.id, abortController);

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
      const expectedTotal = chosenSource?.fileSizeBytes || 5000000;
      const { blob, mimeType } = await fetchMediaBlobWithRangeSupport({
        url: downloadTargetUrl,
        signal: abortController.signal,
        fallbackTotalBytes: expectedTotal,
        defaultMimeType: 'audio/mpeg',
        onProgress: (receivedBytes, totalBytes) => {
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
        },
      });
      if (blob.size < 10000) throw new Error('Downloaded audio file was empty.');

      const sha256 = await computeBlobSha256(blob);

      const downloadFileName = `${track.artist ? `${track.artist} - ` : ''}${track.title}.mp3`.replace(/[/\\?%*:|"<>]/g, '_');
      await saveBlobToDevice(blob, downloadFileName, mimeType);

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
        sha256,
        verifiedIntegrity: Boolean(sha256),
        audioSpecs: track.audioSpecs,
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
      const isCancelled = err?.name === 'AbortError';
      console.warn('Audio download error:', err);
      if (!isCancelled) {
        setPlaybackError('Could not download MP3 for this track. Please try again.');
      }
      setDownloadProgressMap((prev) => ({
        ...prev,
        [track.id]: {
          trackId: track.id,
          progressPercent: 0,
          totalBytes: 0,
          receivedBytes: 0,
          status: 'error',
          errorMessage: isCancelled ? 'Download cancelled' : (err.message || 'Audio download failed.'),
        },
      }));
      return false;
    } finally {
      downloadAbortMapRef.current.delete(track.id);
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

      // Trigger automatic save to device Downloads (native MediaStore inside Android APK or browser anchor on Web)
      try {
        await saveBlobToDevice(blob, finalFilename, 'video/mp4');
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
        await saveBlobToDevice(blob, finalFilename, 'video/mp4');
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

  // Sync MediaSession API & OS hardware media keys (iOS Lock Screen, macOS Control Center, Android Notification, Windows Media Overlay)
  useEffect(() => {
    if (!currentTrack || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const rawArt = currentTrack.customArtworkUrl || currentTrack.highResArtworkUrl || currentTrack.artworkUrl || '';
      const resolvedArt =
        rawArt && /^https?:\/\//i.test(rawArt)
          ? rawArt
          : typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}/pwa-512x512.png`
          : '';
      const artworkEntries: MediaImage[] = resolvedArt
        ? resolvedArt.endsWith('.png')
          ? [
              { src: resolvedArt.replace('512x512', '192x192'), sizes: '192x192', type: 'image/png' },
              { src: resolvedArt, sizes: '512x512', type: 'image/png' },
            ]
          : [
              { src: resolvedArt, sizes: '192x192', type: 'image/jpeg' },
              { src: resolvedArt, sizes: '512x512', type: 'image/jpeg' },
            ]
        : [];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'NovaMusic',
        artwork: artworkEntries,
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        if (!isPlayingRef.current) togglePlayPauseRef.current();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (isPlayingRef.current) togglePlayPauseRef.current();
      });
      try {
        navigator.mediaSession.setActionHandler('stop', () => {
          if (isPlayingRef.current) togglePlayPauseRef.current();
        });
      } catch {}
      navigator.mediaSession.setActionHandler('previoustrack', () => previousTrackRef.current());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextTrackRef.current());
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        seekByRef.current(-(details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        seekByRef.current(details.seekOffset || 10);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekToRef.current(details.seekTime);
      });
      if (typeof navigator.mediaSession.setPositionState === 'function') {
        const dur =
          durationRef.current > 0 && isFinite(durationRef.current)
            ? durationRef.current
            : currentTrack.durationSeconds || 0;
        if (dur > 0) {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: playbackSpeedRef.current || 1,
            position: Math.min(dur, Math.max(0, currentTimeRef.current || 0)),
          });
        }
      }
    } catch {}
  }, [
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.album,
    currentTrack?.artworkUrl,
    currentTrack?.highResArtworkUrl,
    currentTrack?.customArtworkUrl,
    isPlaying,
  ]);

  // Keep Android native ForegroundService, MediaSession notification, WakeLock & audio focus synchronized in Capacitor APK
  useEffect(() => {
    if (!currentTrack) {
      notifyNativePlaybackState(false, '', '');
      return;
    }
    const dur =
      durationRef.current > 0 && isFinite(durationRef.current)
        ? durationRef.current
        : currentTrack.durationSeconds || 0;
    const rawArt = currentTrack.highResArtworkUrl || currentTrack.artworkUrl || '';
    lastNativeMediaSyncTsRef.current = performance.now();
    notifyNativePlaybackState(isPlaying, currentTrack.title, currentTrack.artist, {
      album: currentTrack.album || 'NovaMusic',
      artworkUrl: /^https?:\/\//i.test(rawArt) ? rawArt : '',
      durationSeconds: dur,
      currentTimeSeconds: currentTimeRef.current || 0,
      playbackRate: playbackSpeedRef.current || 1,
    });
  }, [
    isPlaying,
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.artworkUrl,
    currentTrack?.highResArtworkUrl,
    playbackSpeed,
  ]);

  // Handle native Android lockscreen / notification shade / headset / Bluetooth media control actions
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleNativeMediaAction = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const action = String(detail.action || '').toLowerCase();
      if (action === 'play') {
        if (!isPlayingRef.current) togglePlayPauseRef.current();
      } else if (action === 'pause' || action === 'stop') {
        if (isPlayingRef.current) togglePlayPauseRef.current();
      } else if (action === 'toggle') {
        togglePlayPauseRef.current();
      } else if (action === 'next') {
        nextTrackRef.current();
      } else if (action === 'prev') {
        previousTrackRef.current();
      } else if (action === 'seekto' && typeof detail.positionSec === 'number') {
        seekToRef.current(detail.positionSec);
      }
    };
    window.addEventListener('novamusic:native-media-action', handleNativeMediaAction);
    return () => window.removeEventListener('novamusic:native-media-action', handleNativeMediaAction);
  }, []);

  // Global OS-safe desktop keyboard shortcuts (Windows, macOS, Linux, iPadOS hardware keyboard)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const isEditableEl = (el: EventTarget | null) => {
        if (!el || typeof (el as HTMLElement).tagName !== 'string') return false;
        const h = el as HTMLElement;
        const t = h.tagName;
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || h.isContentEditable) return true;
        return Boolean(h.closest?.('input, textarea, select, [contenteditable="true"]'));
      };
      if (isEditableEl(target) || isEditableEl(activeEl) || path.some(isEditableEl)) return;
      if (!currentTrack) return;

      const tag = target?.tagName;
      const lowerKey = e.key.toLowerCase();
      if (e.code === 'Space') {
        if (tag === 'BUTTON' || tag === 'A' || target?.getAttribute('role') === 'button') return;
        e.preventDefault();
        togglePlayPause();
      } else if ((e.code === 'ArrowRight' && e.shiftKey) || lowerKey === 'n') {
        e.preventDefault();
        nextTrack();
      } else if ((e.code === 'ArrowLeft' && e.shiftKey) || lowerKey === 'p') {
        e.preventDefault();
        previousTrack();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekBy(5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-5);
      } else if (e.code === 'ArrowUp' && e.shiftKey) {
        e.preventDefault();
        setVolumeLevel(Math.min(1, volumeRef.current + 0.1));
      } else if (e.code === 'ArrowDown' && e.shiftKey) {
        e.preventDefault();
        setVolumeLevel(Math.max(0, volumeRef.current - 0.1));
      } else if (lowerKey === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (lowerKey === 'f') {
        e.preventDefault();
        setShowFullPlayer((v) => !v);
      } else if (lowerKey === 'l') {
        e.preventDefault();
        setShowLyricsModal((v) => !v);
      } else if (lowerKey === 'q') {
        e.preventDefault();
        setShowQueueDrawer((v) => !v);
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
        eqBandCount,
        eqBands,
        eqPreset,
        eqBassBoostDb,
        eqTrebleBoostDb,
        eqBalance,
        eqMonoMode,
        eqNormalization,
        eqReplayGainDb,
        eqVirtualSurround,
        eqDeviceProfile,
        eqCustomProfiles,
        showEqualizerModal,
        isMuted,
        repeatMode,
        isShuffled,
        shuffleMode,
        gaplessPlayback,
        resumedSessionNotice,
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
        autoPlayEnabled,
        autoPlayMode,
        isLoadingInterest,
        tasteSummary,
        trackTransitionPhase,
        trackTransitionSeq,
        setSleepTimer,
        setPlaybackSpeed,
        setCrossfadeSeconds,
        setGaplessPlayback,
        setShuffleMode,
        dedupeQueue,
        listQueueSnapshots,
        createQueueSnapshot,
        restoreQueueSnapshot,
        removeQueueSnapshot,
        dismissResumedSessionNotice,
        seekBy,
        dismissPlaybackError,
        playTrack,
        playLocalTrackRecord,
        togglePlayPause,
        setIsPlaying,
        setIsBuffering,
        setCurrentTime,
        setDuration,
        getPreciseTimeSeconds,
        seekTo,
        setVolumeLevel,
        setVolumeImmediate,
        setVolumeBoostLevel,
        setAudioMasterMode,
        setEqEnabled,
        setEqBandCount,
        setEqBandGain,
        setEqBassBoostDb,
        setEqTrebleBoostDb,
        setEqBalance,
        setEqMonoMode,
        setEqNormalization,
        setEqReplayGainDb,
        setEqVirtualSurround,
        setEqDeviceProfile,
        saveEqCustomProfile,
        loadEqCustomProfile,
        deleteEqCustomProfile,
        getAudioOutputDiagnostics,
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
        setAutoPlayEnabled,
        setAutoPlayMode,
        dismissRecommendation,
        undoDismissRecommendation,
        startInterestRadio,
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
        cancelDownload,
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
