import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  X,
  TrendingUp,
  AudioLines,
  Mic,
  MicOff,
} from 'lucide-react';
import { ActiveNavTab } from './Sidebar';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { hasNativeVoiceSearch, startNativeVoiceRecognition } from '../../utils/nativeSaveFile';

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

type VoiceState = 'idle' | 'listening';

interface HeaderProps {
  activeTab: ActiveNavTab;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onOpenSearch: () => void;
  onNavigateHome: () => void;
  onSearchSubmit?: (query: string) => void;
  onAiSearch?: (query: string) => void;
  isAiSearching?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  searchQuery = '',
  onSearchQueryChange,
  onOpenSearch,
  onSearchSubmit,
  onAiSearch,
  isAiSearching = false,
}) => {
  const [searchValue, setSearchValue] = useState(searchQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [liveSpeechPreview, setLiveSpeechPreview] = useState('');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTranscriptRef = useRef<string>('');
  const voiceCancelledRef = useRef<boolean>(false);

  // Prevents stale debounced / in-flight search suggestions from popping up after pressing Enter or selecting
  const suppressSuggestionsRef = useRef<boolean>(false);
  const suggestAbortRef = useRef<AbortController | null>(null);
  const suggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      suppressSuggestionsRef.current = true;
      cancelPendingSuggestions();
      setSuggestions([]);
      setShowSuggestions(false);
      setActiveSuggestionIndex(-1);
      if (!cleaned) {
        inputRef.current?.focus();
        return;
      }
      setVoiceNotice(null);
      setLiveSpeechPreview('');
      setSearchValue(cleaned);
      inputRef.current?.blur();
      if (onSearchQueryChange) onSearchQueryChange(cleaned);
      if (onAiSearch) {
        onAiSearch(cleaned);
      } else if (onSearchSubmit) {
        onSearchSubmit(cleaned);
      } else {
        onOpenSearch();
      }
    },
    [cancelPendingSuggestions, onAiSearch, onOpenSearch, onSearchQueryChange, onSearchSubmit]
  );

  // Clean up mic/timers on unmount
  useEffect(() => {
    return () => {
      voiceCancelledRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {}
      cancelPendingSuggestions();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, [cancelPendingSuggestions]);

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
    if (!trimmed || trimmed.length < 2 || /^https?:\/\//i.test(trimmed)) {
      setSuggestions([]);
      setShowSuggestions(false);
      setIsSuggesting(false);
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
          if (
            !controller.signal.aborted &&
            !suppressSuggestionsRef.current &&
            Array.isArray(data.suggestions) &&
            data.suggestions.length > 0
          ) {
            setSuggestions(data.suggestions.slice(0, 7));
            setActiveSuggestionIndex(-1);
            setShowSuggestions(true);
          } else {
            setSuggestions([]);
            setActiveSuggestionIndex(-1);
            setShowSuggestions(false);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setActiveSuggestionIndex(-1);
          setShowSuggestions(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSuggesting(false);
        }
      }
    }, 180);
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
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const stopVoiceCapture = useCallback((cancel = false) => {
    voiceCancelledRef.current = cancel;
    if (recognitionRef.current) {
      try {
        if (cancel) recognitionRef.current.abort();
        else recognitionRef.current.stop();
      } catch {}
    }
    setVoiceState('idle');
  }, []);

  const startLiveVoiceDetect = useCallback(() => {
    if (voiceState === 'listening') {
      const pending = (liveSpeechPreview || latestTranscriptRef.current).trim();
      stopVoiceCapture(false);
      if (pending) {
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
      showTimedVoiceNotice('Voice mic is unavailable in this browser — type or paste lyrics in the search bar.');
      inputRef.current?.focus();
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

  const handleSubmitSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (
      showSuggestions &&
      activeSuggestionIndex >= 0 &&
      activeSuggestionIndex < suggestions.length
    ) {
      executeOneClickFinder(suggestions[activeSuggestionIndex]);
      return;
    }
    executeOneClickFinder(searchValue);
  };

  const isApplePlatform =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');

  return (
    <header className="sticky top-0 z-30 min-h-[4rem] h-[calc(4rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] bg-[var(--nm-surface-header)] border-b border-[var(--nm-border)] px-3 sm:px-6 md:px-8 flex items-center justify-center select-none transition-colors duration-200">
      {/* Normal One-Click Song Finder Bar */}
      <div ref={containerRef} className="w-full max-w-2xl relative">
        <form
          onSubmit={handleSubmitSearch}
          className={`relative flex items-center w-full rounded-2xl bg-[var(--nm-surface-input)] border transition-colors shadow-inner pr-1.5 ${
            voiceState === 'listening'
              ? 'border-rose-400/70 ring-1 ring-rose-400/30'
              : 'border-[var(--nm-border)] hover:border-[var(--nm-border-strong)] focus-within:border-violet-400/60'
          }`}
        >
          <Search className="w-4 h-4 text-neutral-400 ml-3.5 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={searchValue}
            onChange={handleChange}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && showSuggestions && suggestions.length > 0) {
                e.preventDefault();
                setActiveSuggestionIndex((prev) => (prev + 1) % suggestions.length);
              } else if (e.key === 'ArrowUp' && showSuggestions && suggestions.length > 0) {
                e.preventDefault();
                setActiveSuggestionIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmitSearch();
              } else if (e.key === 'Escape') {
                suppressSuggestionsRef.current = true;
                cancelPendingSuggestions();
                if (voiceState === 'listening') stopVoiceCapture(true);
              }
            }}
            onFocus={() => {
              if (!suppressSuggestionsRef.current && suggestions.length > 0 && voiceState === 'idle') {
                setShowSuggestions(true);
              }
            }}
            placeholder={
              voiceState === 'listening'
                ? 'Listening... Sing lyrics or speak a song clue'
                : 'Search songs, lyrics, artists, movie clues, or paste a link...'
            }
            className="w-full min-w-0 bg-transparent px-3 py-2 text-xs md:text-sm text-white placeholder-neutral-400 focus:outline-none"
          />

          {searchValue && (
            <button
              type="button"
              onClick={() => {
                suppressSuggestionsRef.current = false;
                setSearchValue('');
                setSuggestions([]);
                setShowSuggestions(false);
                setActiveSuggestionIndex(-1);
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
                : 'text-neutral-300 hover:text-white'
            }`}
            title={voiceState === 'listening' ? 'Stop listening & search' : 'Sing or speak lyrics to find song'}
            aria-label={voiceState === 'listening' ? 'Stop voice search' : 'Start voice song search'}
          >
            {voiceState === 'listening' ? (
              <>
                <span aria-hidden="true" className="absolute inset-0 rounded-xl bg-rose-500/25 animate-ping" />
                <MicOff className="w-4 h-4 relative z-10" />
              </>
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <div className="hidden lg:flex items-center gap-1 mr-1.5 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-neutral-400 font-mono shrink-0">
            <span>{isApplePlatform ? '⌘' : 'Ctrl'}</span>
            <span>K</span>
          </div>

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

        {/* Search Suggestions Dropdown */}
        {!voiceNotice && showSuggestions && suggestions.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-[var(--nm-surface-elevated)] border border-[var(--nm-border-strong)] rounded-2xl shadow-2xl overflow-hidden py-1.5">
            <div className="px-3 py-1 text-[10px] uppercase font-bold text-neutral-400 tracking-wider flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5">
                <TrendingUp className="w-3 h-3 text-neutral-400" />
                <span>Search Suggestions</span>
              </span>
              {isSuggesting && <SonicBufferingIndicator size="xs" variant="dark" label="Updating suggestions" />}
            </div>
            {suggestions.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelectSuggestion(item)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-xs sm:text-sm transition cursor-pointer ${
                  idx === activeSuggestionIndex
                    ? 'bg-white/[0.1] text-white'
                    : 'text-neutral-200 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                <span className="truncate">{item}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
};
