import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  X,
  TrendingUp,
  AudioLines,
  Mic,
  MicOff,
  Clock,
  Music,
  User,
} from 'lucide-react';
import { ActiveNavTab } from './Sidebar';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { hasNativeVoiceSearch, startNativeVoiceRecognition } from '../../utils/nativeSaveFile';
import type { SearchQuickPick } from '../../services/ai/searchIntelligence';
import {
  normalizeArtworkUrl,
  isCompilationArtworkUrl,
  isPlaylistOrCompilationAlbum,
  getArtistAvatarUrl,
} from '../../utils/artworkHelper';
import {
  loadRecentSearches,
  saveRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} from '../../utils/recentSearches';

const CLIENT_SUGGEST_CACHE = new Map<
  string,
  { quickPicks: SearchQuickPick[]; suggestions: string[]; ts: number }
>();
const CLIENT_SUGGEST_TTL_MS = 180_000;
const CLIENT_SUGGEST_MAX = 80;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type VoiceState = 'idle' | 'listening' | 'analyzing';

export interface PreferredTrackBanner {
  id?: string;
  title: string;
  subtitle: string;
  artworkUrl: string;
}

interface HeaderProps {
  activeTab: ActiveNavTab;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onOpenSearch: () => void;
  onNavigateHome: () => void;
  onSearchSubmit?: (query: string, preferredBanner?: PreferredTrackBanner) => void;
  onAiSearch?: (query: string, preferredBanner?: PreferredTrackBanner) => void;
  onOpenArtist?: (artistName: string) => void;
  isAiSearching?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  searchQuery = '',
  onSearchQueryChange,
  onOpenSearch,
  onSearchSubmit,
  onAiSearch,
  onOpenArtist,
  isAiSearching = false,
}) => {
  const [searchValue, setSearchValue] = useState(searchQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [quickPicks, setQuickPicks] = useState<SearchQuickPick[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [showRecent, setShowRecent] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [liveSpeechPreview, setLiveSpeechPreview] = useState('');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [failedQuickPickKeys, setFailedQuickPickKeys] = useState<Set<string>>(() => new Set());

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recognizeAbortRef = useRef<AbortController | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTranscriptRef = useRef<string>('');
  const voiceCancelledRef = useRef<boolean>(false);

  // Prevents stale debounced / in-flight search suggestions from popping up after pressing Enter or selecting
  const suppressSuggestionsRef = useRef<boolean>(false);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const suggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickPicksRef = useRef<SearchQuickPick[]>([]);
  quickPicksRef.current = quickPicks;

  const cancelPendingSuggestions = useCallback(() => {
    if (suggestTimerRef.current) {
      clearTimeout(suggestTimerRef.current);
      suggestTimerRef.current = null;
    }
    if (suggestAbortRef.current) {
      suggestAbortRef.current.abort();
      suggestAbortRef.current = null;
    }
    setIsSuggesting(false);
    setShowSuggestions(false);
    setActiveSuggestionIndex(-1);
  }, []);

  useEffect(() => {
    suppressSuggestionsRef.current = true;
    cancelPendingSuggestions();
    setSearchValue(searchQuery);
  }, [searchQuery, cancelPendingSuggestions]);

  const showTimedVoiceNotice = useCallback((msg: string) => {
    setVoiceNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setVoiceNotice(null);
    }, 4500);
  }, []);

  const executeOneClickFinder = useCallback(
    (rawQuery: string, explicitBanner?: PreferredTrackBanner) => {
      const cleaned = rawQuery.trim();
      let resolvedBanner: PreferredTrackBanner | undefined = explicitBanner;
      if (!resolvedBanner && cleaned && quickPicksRef.current.length > 0) {
        const cleanedCore = cleaned
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const matchingPick = quickPicksRef.current.find((pick) => {
          if (pick.type !== 'track') return false;
          const art = normalizeArtworkUrl(pick.artworkUrl);
          if (!art || isCompilationArtworkUrl(art)) return false;
          if (isPlaylistOrCompilationAlbum(pick.title, pick.subtitle, pick.title)) return false;
          const pickCore = pick.title
            .replace(/[\(\[]\s*from\s+["'‘“][^"'\”\)\]]+["'’”]*\s*[\)\]]/gi, '')
            .replace(/[\(\[][^)\]]*(?:feat|ft|with|version|remix|edit)[^)\]]*[\)\]]/gi, '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const subCore = (pick.subtitle || '')
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          const combined = subCore ? `${pickCore} ${subCore}` : pickCore;
          return Boolean(
            pickCore &&
              (pickCore === cleanedCore || combined === cleanedCore)
          );
        });
        if (matchingPick) {
          const art = normalizeArtworkUrl(matchingPick.artworkUrl);
          if (art) {
            resolvedBanner = {
              id: matchingPick.id,
              title: matchingPick.title,
              subtitle: matchingPick.subtitle || '',
              artworkUrl: art,
            };
          }
        }
      }
      suppressSuggestionsRef.current = true;
      cancelPendingSuggestions();
      setSuggestions([]);
      setQuickPicks([]);
      setShowSuggestions(false);
      setShowRecent(false);
      setActiveSuggestionIndex(-1);
      if (!cleaned) {
        inputRef.current?.focus();
        return;
      }
      saveRecentSearch(cleaned);
      setRecentSearches(loadRecentSearches());
      setVoiceNotice(null);
      setLiveSpeechPreview('');
      setSearchValue(cleaned);
      inputRef.current?.blur();
      if (onSearchQueryChange) onSearchQueryChange(cleaned);
      if (onAiSearch) {
        onAiSearch(cleaned, resolvedBanner);
      } else if (onSearchSubmit) {
        onSearchSubmit(cleaned, resolvedBanner);
      } else {
        onOpenSearch();
      }
    },
    [cancelPendingSuggestions, onAiSearch, onOpenSearch, onSearchQueryChange, onSearchSubmit]
  );

  const releaseMediaStream = useCallback(() => {
    if (recordTimerRef.current) {
      clearTimeout(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      mediaStreamRef.current = null;
    }
    mediaChunksRef.current = [];
  }, []);

  // Clean up mic/timers on unmount
  useEffect(() => {
    return () => {
      voiceCancelledRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {}
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      mediaRecorderRef.current = null;
      releaseMediaStream();
      try {
        recognizeAbortRef.current?.abort();
      } catch {}
      cancelPendingSuggestions();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, [cancelPendingSuggestions, releaseMediaStream]);

  // Global Ctrl+K / Cmd+K shortcut to focus search bar
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [onOpenSearch]);

  // Fetch search suggestions ONLY while actively typing (never after Enter / submit / selection)
  useEffect(() => {
    if (voiceState !== 'idle' || suppressSuggestionsRef.current) {
      cancelPendingSuggestions();
      return;
    }
    const trimmed = searchValue.trim();
    if (!trimmed || trimmed.length < 2 || /https?:\/\//i.test(trimmed)) {
      setSuggestions([]);
      setQuickPicks([]);
      setShowSuggestions(false);
      setIsSuggesting(false);
      if (!trimmed && document.activeElement === inputRef.current) {
        const latest = loadRecentSearches();
        setRecentSearches(latest);
        setShowRecent(latest.length > 0);
      } else {
        setShowRecent(false);
      }
      return;
    }

    setShowRecent(false);
    const cacheKey = trimmed.toLowerCase();
    const cached = CLIENT_SUGGEST_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.ts < CLIENT_SUGGEST_TTL_MS) {
      setQuickPicks(cached.quickPicks);
      setSuggestions(cached.suggestions);
      setActiveSuggestionIndex(-1);
      setIsSuggesting(false);
      setShowSuggestions(cached.quickPicks.length > 0 || cached.suggestions.length > 0);
      return;
    }

    const controller = new AbortController();
    suggestAbortRef.current = controller;
    const timer = setTimeout(async () => {
      if (suppressSuggestionsRef.current || controller.signal.aborted) return;
      setIsSuggesting(true);
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok && !controller.signal.aborted && !suppressSuggestionsRef.current) {
          const data = await res.json();
          const nextPicks: SearchQuickPick[] = Array.isArray(data.quickPicks)
            ? data.quickPicks.slice(0, 3)
            : [];
          const nextSugs: string[] = Array.isArray(data.suggestions)
            ? data.suggestions.slice(0, 7)
            : [];
          if (CLIENT_SUGGEST_CACHE.size >= CLIENT_SUGGEST_MAX) {
            const oldestKey = CLIENT_SUGGEST_CACHE.keys().next().value;
            if (oldestKey) CLIENT_SUGGEST_CACHE.delete(oldestKey);
          }
          CLIENT_SUGGEST_CACHE.set(cacheKey, {
            quickPicks: nextPicks,
            suggestions: nextSugs,
            ts: Date.now(),
          });
          if (
            !controller.signal.aborted &&
            !suppressSuggestionsRef.current &&
            (nextPicks.length > 0 || nextSugs.length > 0)
          ) {
            setQuickPicks(nextPicks);
            setSuggestions(nextSugs);
            setActiveSuggestionIndex(-1);
            setShowSuggestions(true);
          } else {
            setQuickPicks([]);
            setSuggestions([]);
            setActiveSuggestionIndex(-1);
            setShowSuggestions(false);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setQuickPicks([]);
          setSuggestions([]);
          setActiveSuggestionIndex(-1);
          setShowSuggestions(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSuggesting(false);
        }
      }
    }, 75);
    suggestTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchValue, voiceState, cancelPendingSuggestions]);

  // Click outside to close suggestions
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
        setShowRecent(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const stopVoiceCapture = useCallback(
    (cancel = false) => {
      voiceCancelledRef.current = cancel;
      if (recognitionRef.current) {
        try {
          if (cancel) recognitionRef.current.abort();
          else recognitionRef.current.stop();
        } catch {}
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (cancel) {
        mediaRecorderRef.current = null;
        releaseMediaStream();
        try {
          recognizeAbortRef.current?.abort();
        } catch {}
        setVoiceState('idle');
      } else if (!mediaRecorderRef.current) {
        setVoiceState('idle');
      }
    },
    [releaseMediaStream]
  );

  const startAudioClipFallback = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showTimedVoiceNotice('Voice mic is unavailable in this browser — type or paste lyrics in the search bar.');
      inputRef.current?.focus();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (voiceCancelledRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const chosenType = preferredTypes.find((t) => {
        try {
          return MediaRecorder.isTypeSupported(t);
        } catch {
          return false;
        }
      });
      const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const mime = (recorder.mimeType || chosenType || 'audio/webm').split(';')[0] || 'audio/webm';
        const blob = new Blob(mediaChunksRef.current, { type: mime });
        mediaRecorderRef.current = null;
        releaseMediaStream();

        if (voiceCancelledRef.current) {
          setVoiceState('idle');
          return;
        }
        if (blob.size < 256) {
          setVoiceState('idle');
          showTimedVoiceNotice('Recording was too short — tap the mic and sing or speak a few words.');
          return;
        }

        setVoiceState('analyzing');
        const reader = new FileReader();
        reader.onloadend = async () => {
          if (voiceCancelledRef.current) {
            setVoiceState('idle');
            return;
          }
          const resultStr = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = resultStr.indexOf(',');
          const audioBase64 = commaIdx >= 0 ? resultStr.slice(commaIdx + 1) : resultStr;
          if (!audioBase64) {
            setVoiceState('idle');
            showTimedVoiceNotice('Could not read audio clip — try typing lyrics instead.');
            return;
          }
          const controller = new AbortController();
          recognizeAbortRef.current = controller;
          try {
            const res = await fetch('/api/ai/recognize-audio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64, mimeType: mime }),
              signal: controller.signal,
            });
            const data = await res.json().catch(() => null);
            if (voiceCancelledRef.current || controller.signal.aborted) return;
            setVoiceState('idle');
            if (res.ok && data?.success && data?.aiDetection?.searchKeywords) {
              executeOneClickFinder(String(data.aiDetection.searchKeywords));
            } else if (res.ok && data?.heardLyrics) {
              executeOneClickFinder(String(data.heardLyrics));
            } else {
              showTimedVoiceNotice(
                (data && typeof data.error === 'string' && data.error) ||
                  'Could not recognize that audio clip — try typing lyrics or pasting a song link.'
              );
            }
          } catch {
            if (!controller.signal.aborted && !voiceCancelledRef.current) {
              setVoiceState('idle');
              showTimedVoiceNotice('Audio recognition failed — try typing lyrics in the search bar.');
            }
          } finally {
            if (recognizeAbortRef.current === controller) {
              recognizeAbortRef.current = null;
            }
          }
        };
        reader.onerror = () => {
          setVoiceState('idle');
          showTimedVoiceNotice('Could not process audio clip — try typing lyrics instead.');
        };
        reader.readAsDataURL(blob);
      };

      recorder.onerror = () => {
        mediaRecorderRef.current = null;
        releaseMediaStream();
        setVoiceState('idle');
        if (!voiceCancelledRef.current) {
          showTimedVoiceNotice('Microphone recording failed — type lyrics or paste a song link.');
        }
      };

      setVoiceState('listening');
      recorder.start();
      recordTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          try {
            mediaRecorderRef.current.stop();
          } catch {}
        }
      }, 6000);
    } catch {
      releaseMediaStream();
      setVoiceState('idle');
      showTimedVoiceNotice('Microphone blocked — type or paste lyrics directly in the search bar.');
    }
  }, [executeOneClickFinder, releaseMediaStream, showTimedVoiceNotice]);

  const startLiveVoiceDetect = useCallback(() => {
    if (voiceState === 'analyzing') {
      stopVoiceCapture(true);
      return;
    }
    if (voiceState === 'listening') {
      const pending = (liveSpeechPreview || latestTranscriptRef.current).trim();
      const usingRecorder = Boolean(mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive');
      stopVoiceCapture(false);
      if (!usingRecorder && pending) {
        latestTranscriptRef.current = '';
        executeOneClickFinder(pending);
      }
      return;
    }

    voiceCancelledRef.current = false;
    setVoiceNotice(null);
    latestTranscriptRef.current = '';
    setLiveSpeechPreview('');
    suppressSuggestionsRef.current = true;
    cancelPendingSuggestions();

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance; webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      if (hasNativeVoiceSearch()) {
        setVoiceState('listening');
        void startNativeVoiceRecognition(navigator.language || 'en-IN')
          .then((transcript) => {
            if (voiceCancelledRef.current) return;
            setVoiceState('idle');
            setLiveSpeechPreview(transcript);
            suppressSuggestionsRef.current = true;
            setSearchValue(transcript);
            if (onSearchQueryChange) onSearchQueryChange(transcript);
            executeOneClickFinder(transcript);
          })
          .catch((err) => {
            setVoiceState('idle');
            if (voiceCancelledRef.current) return;
            const msg = err instanceof Error ? err.message : '';
            if (msg && !/cancel/i.test(msg)) {
              showTimedVoiceNotice(msg);
            }
          });
        return;
      }
      void startAudioClipFallback();
      return;
    }

    try {
      const recognition = new SpeechRecCtor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang = navigator.language || 'en-IN';
      recognitionRef.current = recognition;

      let submittedFinal = false;
      setVoiceState('listening');

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript || '';
          if (event.results[i]?.isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }

        const combined = (finalText || interim).trim();
        if (combined) {
          latestTranscriptRef.current = combined;
          setLiveSpeechPreview(combined);
          suppressSuggestionsRef.current = true;
          setSearchValue(combined);
          if (onSearchQueryChange) onSearchQueryChange(combined);
        }

        if (finalText.trim() && !submittedFinal) {
          submittedFinal = true;
          latestTranscriptRef.current = '';
          setVoiceState('idle');
          recognitionRef.current = null;
          executeOneClickFinder(finalText.trim());
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        recognitionRef.current = null;
        setVoiceState('idle');
        if (voiceCancelledRef.current) return;

        const errCode = event?.error || '';
        if (errCode === 'not-allowed' || errCode === 'permission-denied') {
          showTimedVoiceNotice('Microphone blocked — type or paste lyrics directly in the search bar.');
        } else if (errCode === 'no-speech') {
          showTimedVoiceNotice('No words heard. Speak or sing a line clearly, or type lyrics.');
        } else if (errCode !== 'aborted') {
          showTimedVoiceNotice('Voice mic unavailable right now — type lyrics or paste a song link.');
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (voiceCancelledRef.current) {
          setVoiceState('idle');
          return;
        }
        if (!submittedFinal && latestTranscriptRef.current.trim()) {
          const fallbackQuery = latestTranscriptRef.current.trim();
          latestTranscriptRef.current = '';
          setVoiceState('idle');
          executeOneClickFinder(fallbackQuery);
          return;
        }
        setVoiceState('idle');
      };

      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceState('idle');
      showTimedVoiceNotice('Type any lyrics, song clue, or link directly in the search bar.');
    }
  }, [
    cancelPendingSuggestions,
    executeOneClickFinder,
    liveSpeechPreview,
    onSearchQueryChange,
    showTimedVoiceNotice,
    startAudioClipFallback,
    stopVoiceCapture,
    voiceState,
  ]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    suppressSuggestionsRef.current = false;
    setActiveSuggestionIndex(-1);
    setSearchValue(val);
  };

  const handleSelectSuggestion = (suggestionText: string) => {
    executeOneClickFinder(suggestionText);
  };

  const handleSelectQuickPick = (pick: SearchQuickPick) => {
    if (pick.type === 'artist' && onOpenArtist) {
      suppressSuggestionsRef.current = true;
      cancelPendingSuggestions();
      setSuggestions([]);
      setQuickPicks([]);
      setShowRecent(false);
      saveRecentSearch(pick.title);
      setRecentSearches(loadRecentSearches());
      setSearchValue(pick.title);
      inputRef.current?.blur();
      if (onSearchQueryChange) onSearchQueryChange(pick.title);
      onOpenArtist(pick.title);
      return;
    }
    const verifiedArt = pick.type === 'track' ? normalizeArtworkUrl(pick.artworkUrl) : '';
    const pickBanner: PreferredTrackBanner | undefined =
      pick.type === 'track' && verifiedArt && !isCompilationArtworkUrl(verifiedArt)
        ? {
            id: pick.id,
            title: pick.title,
            subtitle: pick.subtitle || '',
            artworkUrl: verifiedArt,
          }
        : undefined;
    executeOneClickFinder(pick.query || pick.title, pickBanner);
  };

  const totalDropdownItems = quickPicks.length + suggestions.length;

  const handleSubmitSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (showSuggestions && activeSuggestionIndex >= 0 && activeSuggestionIndex < totalDropdownItems) {
      if (activeSuggestionIndex < quickPicks.length) {
        handleSelectQuickPick(quickPicks[activeSuggestionIndex]);
      } else {
        executeOneClickFinder(suggestions[activeSuggestionIndex - quickPicks.length]);
      }
      return;
    }
    executeOneClickFinder(searchValue);
  };

  return (
    <header className="sticky top-0 z-30 min-h-[4rem] h-[calc(4rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] bg-[var(--nm-surface-header)] border-b border-[var(--nm-border)] px-3 sm:px-6 md:px-8 flex items-center justify-center select-none transition-colors duration-200">
      {/* Normal One-Click Song Finder Bar */}
      <div ref={containerRef} className="w-full max-w-2xl relative">
        <form
          onSubmit={handleSubmitSearch}
          className={`relative flex items-center w-full rounded-2xl bg-[var(--nm-surface-input)] border transition-colors shadow-inner pr-1.5 ${
            voiceState === 'listening'
              ? 'border-rose-400/70 ring-1 ring-rose-400/30'
              : voiceState === 'analyzing'
              ? 'border-violet-400/70 ring-1 ring-violet-400/30'
              : 'border-[var(--nm-border)] hover:border-[var(--nm-border-strong)] focus-within:border-violet-400/60'
          }`}
        >
          <Search className="w-4 h-4 text-neutral-400 ml-3.5 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={searchValue}
            onChange={handleChange}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.code === 'Space') {
                e.stopPropagation();
              } else if (e.key === 'ArrowDown' && showSuggestions && totalDropdownItems > 0) {
                e.preventDefault();
                setActiveSuggestionIndex((prev) => (prev + 1) % totalDropdownItems);
              } else if (e.key === 'ArrowUp' && showSuggestions && totalDropdownItems > 0) {
                e.preventDefault();
                setActiveSuggestionIndex((prev) => (prev <= 0 ? totalDropdownItems - 1 : prev - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmitSearch();
              } else if (e.key === 'Escape') {
                suppressSuggestionsRef.current = true;
                cancelPendingSuggestions();
                setShowRecent(false);
                if (voiceState !== 'idle') stopVoiceCapture(true);
              }
            }}
            onFocus={() => {
              if (voiceState !== 'idle') return;
              if (!searchValue.trim()) {
                const latest = loadRecentSearches();
                setRecentSearches(latest);
                if (latest.length > 0) setShowRecent(true);
              } else if (!suppressSuggestionsRef.current && totalDropdownItems > 0) {
                setShowSuggestions(true);
              }
            }}
            placeholder={
              voiceState === 'listening'
                ? 'Listening... Speak or sing lyrics'
                : voiceState === 'analyzing'
                ? 'Analyzing...'
                : 'Search songs, artists, or lyrics...'
            }
            className="w-full min-w-0 bg-transparent px-3 py-2 text-xs md:text-sm text-white placeholder-neutral-400 focus:outline-none select-text"
          />

          {searchValue && (
            <button
              type="button"
              onClick={() => {
                suppressSuggestionsRef.current = false;
                setSearchValue('');
                setSuggestions([]);
                setQuickPicks([]);
                setShowSuggestions(false);
                setActiveSuggestionIndex(-1);
                const latest = loadRecentSearches();
                setRecentSearches(latest);
                setShowRecent(latest.length > 0);
                inputRef.current?.focus();
              }}
              className="p-1.5 text-neutral-400 hover:text-white transition mr-0.5 shrink-0 cursor-pointer"
              title="Clear search"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Voice / Sing Song Finder Mic Button */}
          <button
            type="button"
            onClick={startLiveVoiceDetect}
            className={`nm-btn-transport relative p-2 rounded-xl border border-white/10 transition mr-1 shrink-0 cursor-pointer flex items-center justify-center ${
              voiceState === 'listening'
                ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                : voiceState === 'analyzing'
                ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                : 'text-neutral-300 hover:text-white'
            }`}
            title={
              voiceState === 'listening'
                ? 'Stop listening & search'
                : voiceState === 'analyzing'
                ? 'Cancel audio recognition'
                : 'Sing or speak lyrics to find song'
            }
            aria-label={
              voiceState === 'listening'
                ? 'Stop voice search'
                : voiceState === 'analyzing'
                ? 'Cancel audio recognition'
                : 'Start voice song search'
            }
          >
            {voiceState === 'listening' ? (
              <>
                <span aria-hidden="true" className="absolute inset-0 rounded-xl bg-rose-500/25 animate-ping" />
                <MicOff className="w-4 h-4 relative z-10" />
              </>
            ) : voiceState === 'analyzing' ? (
              <SonicBufferingIndicator size="xs" variant="dark" label="Analyzing audio" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="submit"
            disabled={isAiSearching}
            className="nm-btn-cta flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] hover:opacity-95 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-75"
            title="Search"
            aria-label="Search"
          >
            {isAiSearching ? (
              <SonicBufferingIndicator size="xs" variant="light" label="Searching" />
            ) : (
              <AudioLines className="w-3.5 h-3.5 text-violet-500 shrink-0" />
            )}
            <span className="hidden sm:inline">Search</span>
          </button>
        </form>

        {/* Inline Notice Banner */}
        {voiceNotice && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 px-3.5 py-2 rounded-xl bg-[var(--nm-surface-elevated)] border border-[var(--nm-border-strong)] text-xs text-neutral-200 flex items-center justify-between gap-2 shadow-xl">
            <span>{voiceNotice}</span>
            <button
              type="button"
              onClick={() => setVoiceNotice(null)}
              className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search Suggestions & Quick Picks Dropdown */}
        {!voiceNotice && showSuggestions && totalDropdownItems > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-[var(--nm-surface-elevated)] border border-[var(--nm-border-strong)] rounded-2xl shadow-2xl overflow-hidden py-1.5">
            {quickPicks.length > 0 && (
              <div className="pb-1 mb-1 border-b border-white/10">
                <div className="px-3.5 py-1 text-[10px] uppercase font-bold text-neutral-400 tracking-wider">
                  Quick Picks
                </div>
                {quickPicks.map((pick, idx) => {
                  const songArt =
                    pick.type === 'artist' ||
                    isPlaylistOrCompilationAlbum(pick.title, pick.subtitle, pick.title)
                      ? ''
                      : normalizeArtworkUrl(pick.artworkUrl);
                  const imgSrc =
                    pick.type === 'artist'
                      ? getArtistAvatarUrl(pick.title, pick.artworkUrl)
                      : songArt;
                  const qpKey = `${pick.type}::${pick.id}::${imgSrc}`;
                  const showBrokenFallback = !imgSrc || failedQuickPickKeys.has(qpKey);
                  return (
                    <button
                      key={`${pick.id}-${idx}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectQuickPick(pick)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2 text-left transition cursor-pointer ${
                        idx === activeSuggestionIndex
                          ? 'bg-white/[0.1] text-white'
                          : 'text-neutral-200 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      {showBrokenFallback ? (
                        <div
                          className={`w-9 h-9 bg-neutral-800 border border-white/10 flex items-center justify-center shrink-0 ${
                            pick.type === 'artist' ? 'rounded-full' : 'rounded-lg'
                          }`}
                        >
                          {pick.type === 'artist' ? (
                            <User className="w-4 h-4 text-neutral-400" />
                          ) : (
                            <Music className="w-4 h-4 text-neutral-400" />
                          )}
                        </div>
                      ) : (
                        <img
                          key={`qp-${pick.id}-${idx}-${imgSrc}`}
                          src={imgSrc}
                          alt={pick.title}
                          referrerPolicy="no-referrer"
                          onError={() => {
                            setFailedQuickPickKeys((prev) => new Set(prev).add(qpKey));
                          }}
                          className={`w-9 h-9 object-cover bg-neutral-800 shrink-0 ${
                            pick.type === 'artist' ? 'rounded-full' : 'rounded-lg'
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-white truncate">
                          {pick.title}
                        </div>
                        <div className="text-[11px] text-neutral-400 truncate">
                          {pick.type === 'artist' ? 'Artist' : pick.subtitle || 'Song'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {suggestions.length > 0 && (
              <div>
                <div className="px-3.5 py-1 text-[10px] uppercase font-bold text-neutral-400 tracking-wider flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5">
                    <TrendingUp className="w-3 h-3 text-neutral-400" />
                    <span>Search Suggestions</span>
                  </span>
                  {isSuggesting && <SonicBufferingIndicator size="xs" variant="dark" label="Updating suggestions" />}
                </div>
                {suggestions.map((item, idx) => {
                  const flatIdx = quickPicks.length + idx;
                  return (
                    <button
                      key={`${item}-${idx}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSuggestion(item)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-xs sm:text-sm transition cursor-pointer ${
                        flatIdx === activeSuggestionIndex
                          ? 'bg-white/[0.1] text-white'
                          : 'text-neutral-200 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      <Search className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <span className="truncate">{item}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Recent Searches Dropdown */}
        {!voiceNotice && !showSuggestions && showRecent && !searchValue.trim() && recentSearches.length > 0 && voiceState === 'idle' && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-[var(--nm-surface-elevated)] border border-[var(--nm-border-strong)] rounded-2xl shadow-2xl overflow-hidden py-1.5">
            <div className="px-3.5 py-1 text-[10px] uppercase font-bold text-neutral-400 tracking-wider flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3 h-3 text-neutral-400" />
                <span>Recent Searches</span>
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  clearRecentSearches();
                  setRecentSearches([]);
                  setShowRecent(false);
                }}
                className="text-[10px] font-semibold text-neutral-400 hover:text-white transition cursor-pointer"
              >
                Clear
              </button>
            </div>
            {recentSearches.slice(0, 6).map((term) => (
              <div
                key={term}
                className="flex items-center justify-between gap-1 px-2 hover:bg-white/[0.06] transition"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => executeOneClickFinder(term)}
                  className="flex items-center gap-3 px-2 py-2.5 text-left text-xs sm:text-sm text-neutral-200 hover:text-white min-w-0 flex-1 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                  <span className="truncate">{term}</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    removeRecentSearch(term);
                    const next = loadRecentSearches();
                    setRecentSearches(next);
                    if (next.length === 0) setShowRecent(false);
                  }}
                  aria-label={`Remove ${term} from recent searches`}
                  className="p-2 text-neutral-500 hover:text-white transition shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </header>
  );
};
