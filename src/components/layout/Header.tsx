import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  X,
  TrendingUp,
  AudioLines,
  Mic,
  MicOff,
  Sparkles,
  Link2,
  Quote,
  Radio,
  ArrowRight,
} from 'lucide-react';
import { ActiveNavTab } from './Sidebar';
import { SonicBufferingIndicator } from '../common/SonicFetchingAnimation';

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

const DETECTOR_EXAMPLE_CLUES = [
  { label: 'hum tere bin ab reh nahi sakte', tag: 'Hindi Lyric' },
  { label: "i said ooh i'm blinded by the lights", tag: 'English Lyric' },
  { label: 'black suit Punjabi song', tag: 'Scene Clue' },
  { label: 'stranger things season 4 song', tag: 'Movie / Show' },
];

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
  const [showDetectorPanel, setShowDetectorPanel] = useState(false);
  const [detectorInput, setDetectorInput] = useState('');
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [liveSpeechPreview, setLiveSpeechPreview] = useState('');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [audioBars, setAudioBars] = useState<number[]>(() => Array(14).fill(18));

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const detectorInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTranscriptRef = useRef<string>('');
  const voiceCancelledRef = useRef<boolean>(false);

  useEffect(() => {
    setSearchValue(searchQuery);
  }, [searchQuery]);

  const showTimedVoiceNotice = useCallback((msg: string) => {
    setVoiceNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setVoiceNotice(null);
    }, 4500);
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (meterFrameRef.current) {
      cancelAnimationFrame(meterFrameRef.current);
      meterFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioBars(Array(14).fill(18));
  }, []);

  const startLiveAudioMeter = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (voiceCancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);

      let lastTick = 0;
      const tick = (ts: number) => {
        if (!mediaStreamRef.current) return;
        if (ts - lastTick >= 65) {
          lastTick = ts;
          analyser.getByteFrequencyData(bins);
          const nextBars: number[] = [];
          for (let i = 0; i < 14; i++) {
            const val = bins[Math.min(bins.length - 1, i + 1)] || 0;
            nextBars.push(Math.max(16, Math.min(100, Math.round((val / 255) * 100))));
          }
          setAudioBars(nextBars);
        }
        meterFrameRef.current = requestAnimationFrame(tick);
      };
      meterFrameRef.current = requestAnimationFrame(tick);
    } catch {
      // Soft ambient bar pulse if Web Audio meter isn't permitted
    }
  }, []);

  const executeSongDetection = useCallback(
    (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) {
        showTimedVoiceNotice('Enter lyrics, a song clue, or paste a music link to detect.');
        return;
      }
      setVoiceNotice(null);
      setLiveSpeechPreview('');
      setSearchValue(cleaned);
      setShowSuggestions(false);
      setShowDetectorPanel(false);
      if (onSearchQueryChange) onSearchQueryChange(cleaned);
      if (onAiSearch) {
        onAiSearch(cleaned);
      } else if (onSearchSubmit) {
        onSearchSubmit(cleaned);
      } else {
        onOpenSearch();
      }
    },
    [onAiSearch, onOpenSearch, onSearchQueryChange, onSearchSubmit, showTimedVoiceNotice]
  );

  // Clean up mic/timers on unmount
  useEffect(() => {
    return () => {
      voiceCancelledRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {}
      stopAudioMeter();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, [stopAudioMeter]);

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

  // Fetch fast text search suggestions
  useEffect(() => {
    if (voiceState !== 'idle' || showDetectorPanel) return;
    const trimmed = searchValue.trim();
    if (!trimmed || trimmed.length < 2 || /^https?:\/\//i.test(trimmed)) {
      setSuggestions([]);
      setShowSuggestions(false);
      setIsSuggesting(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSuggesting(true);
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
            setSuggestions(data.suggestions.slice(0, 7));
            setShowSuggestions(true);
          } else {
            setSuggestions([]);
            setShowSuggestions(false);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSuggesting(false);
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchValue, voiceState, showDetectorPanel]);

  // Click outside to close suggestions / detector popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
        if (voiceState === 'idle') {
          setShowDetectorPanel(false);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [voiceState]);

  const stopVoiceCapture = useCallback(
    (cancel = false) => {
      voiceCancelledRef.current = cancel;
      if (recognitionRef.current) {
        try {
          if (cancel) recognitionRef.current.abort();
          else recognitionRef.current.stop();
        } catch {}
      }
      stopAudioMeter();
      setVoiceState('idle');
    },
    [stopAudioMeter]
  );

  const startLiveVoiceDetect = useCallback(
    (openPanelOnStart = true) => {
      if (voiceState === 'listening') {
        const pending = (liveSpeechPreview || latestTranscriptRef.current).trim();
        stopVoiceCapture(false);
        if (pending) {
          latestTranscriptRef.current = '';
          executeSongDetection(pending);
        }
        return;
      }

      voiceCancelledRef.current = false;
      setVoiceNotice(null);
      latestTranscriptRef.current = '';
      setLiveSpeechPreview('');
      setShowSuggestions(false);
      if (openPanelOnStart) setShowDetectorPanel(true);

      const SpeechRecCtor =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance; webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

      if (!SpeechRecCtor) {
        setShowDetectorPanel(true);
        showTimedVoiceNotice('Type or paste any lyrics, song clue, or link below for instant unlimited detection.');
        setTimeout(() => detectorInputRef.current?.focus(), 60);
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
        startLiveAudioMeter();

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
            setDetectorInput(combined);
            setSearchValue(combined);
            if (onSearchQueryChange) onSearchQueryChange(combined);
          }

          if (finalText.trim() && !submittedFinal) {
            submittedFinal = true;
            latestTranscriptRef.current = '';
            stopAudioMeter();
            setVoiceState('idle');
            recognitionRef.current = null;
            executeSongDetection(finalText.trim());
          }
        };

        recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
          recognitionRef.current = null;
          stopAudioMeter();
          setVoiceState('idle');
          if (voiceCancelledRef.current) return;

          const errCode = event?.error || '';
          if (errCode === 'not-allowed' || errCode === 'permission-denied') {
            setShowDetectorPanel(true);
            showTimedVoiceNotice('Microphone blocked — paste or type lyrics, movie clues, or a link below.');
          } else if (errCode === 'no-speech') {
            showTimedVoiceNotice('No words detected. Speak/sing clearly or type lyrics below.');
          } else if (errCode !== 'aborted') {
            setShowDetectorPanel(true);
            showTimedVoiceNotice('Live mic unavailable in this browser — type lyrics or paste a link below.');
          }
        };

        recognition.onend = () => {
          recognitionRef.current = null;
          stopAudioMeter();
          if (voiceCancelledRef.current) {
            setVoiceState('idle');
            return;
          }
          if (!submittedFinal && latestTranscriptRef.current.trim()) {
            const fallbackQuery = latestTranscriptRef.current.trim();
            latestTranscriptRef.current = '';
            setVoiceState('idle');
            executeSongDetection(fallbackQuery);
            return;
          }
          setVoiceState('idle');
        };

        recognition.start();
      } catch {
        recognitionRef.current = null;
        stopAudioMeter();
        setVoiceState('idle');
        setShowDetectorPanel(true);
        showTimedVoiceNotice('Type or paste any lyrics, song clue, or link below.');
      }
    },
    [
      executeSongDetection,
      liveSpeechPreview,
      onSearchQueryChange,
      showTimedVoiceNotice,
      startLiveAudioMeter,
      stopAudioMeter,
      stopVoiceCapture,
      voiceState,
    ]
  );

  const handleToggleDetectorPanel = () => {
    const trimmed = searchValue.trim();
    if (!showDetectorPanel) {
      setDetectorInput(trimmed);
      setShowSuggestions(false);
      setShowDetectorPanel(true);
      setTimeout(() => detectorInputRef.current?.focus(), 60);
    } else {
      if (voiceState === 'listening') stopVoiceCapture(true);
      setShowDetectorPanel(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchValue(val);
    if (showDetectorPanel) setDetectorInput(val);
    if (activeTab === 'search' && onSearchQueryChange) {
      onSearchQueryChange(val);
    }
  };

  const handleSelectSuggestion = (suggestionText: string) => {
    setSearchValue(suggestionText);
    setShowSuggestions(false);
    setShowDetectorPanel(false);
    if (onSearchQueryChange) onSearchQueryChange(suggestionText);
    if (onAiSearch) {
      onAiSearch(suggestionText);
    } else if (onSearchSubmit) {
      onSearchSubmit(suggestionText);
    } else {
      onOpenSearch();
    }
  };

  const handleSubmitSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchValue.trim();
    setShowSuggestions(false);
    setShowDetectorPanel(false);
    if (q) {
      if (onAiSearch) {
        onAiSearch(q);
      } else if (onSearchSubmit) {
        onSearchSubmit(q);
      } else {
        onOpenSearch();
      }
    } else {
      handleToggleDetectorPanel();
    }
  };

  const handleSubmitDetectorForm = (e: React.FormEvent) => {
    e.preventDefault();
    const target = (detectorInput || searchValue).trim();
    if (voiceState === 'listening') {
      stopVoiceCapture(false);
    }
    executeSongDetection(target);
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#080516]/94 border-b border-white/8 px-3 sm:px-6 md:px-8 flex items-center justify-center select-none">
      {/* Centered Unified Search Bar + Built-in Unlimited AI Song Detector */}
      <div ref={containerRef} className="w-full max-w-3xl relative">
        <form
          onSubmit={handleSubmitSearch}
          className={`relative flex items-center w-full rounded-2xl bg-[#100a24]/88 border transition-colors shadow-inner pr-1.5 ${
            voiceState === 'listening'
              ? 'border-rose-400/70 ring-1 ring-rose-400/30'
              : showDetectorPanel
              ? 'border-violet-400/60 ring-1 ring-violet-500/25'
              : 'border-white/10 hover:border-white/20 focus-within:border-white/25'
          }`}
        >
          <Search className="w-4 h-4 text-neutral-400 ml-3.5 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={searchValue}
            onChange={handleChange}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setShowSuggestions(false);
                setShowDetectorPanel(false);
                if (voiceState === 'listening') stopVoiceCapture(true);
              }
            }}
            onFocus={() => {
              if (activeTab !== 'search') onOpenSearch();
              if (suggestions.length > 0 && voiceState === 'idle' && !showDetectorPanel) {
                setShowSuggestions(true);
              }
            }}
            placeholder={
              voiceState === 'listening'
                ? 'Listening... Sing lyrics or speak a song clue'
                : 'Search songs, lyrics, movie clues, or paste YouTube/Spotify link...'
            }
            className="w-full min-w-0 bg-transparent px-3 py-2 text-xs md:text-sm text-white placeholder-neutral-400 focus:outline-none"
          />

          {searchValue && (
            <button
              type="button"
              onClick={() => {
                setSearchValue('');
                setDetectorInput('');
                setSuggestions([]);
                setShowSuggestions(false);
                if (onSearchQueryChange) onSearchQueryChange('');
                inputRef.current?.focus();
              }}
              className="p-1.5 text-neutral-400 hover:text-white transition mr-0.5 shrink-0 cursor-pointer"
              title="Clear search"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Live Voice / Sing Mic Button */}
          <button
            type="button"
            onClick={() => startLiveVoiceDetect(true)}
            className={`relative p-2 rounded-xl transition mr-1 shrink-0 cursor-pointer flex items-center justify-center ${
              voiceState === 'listening'
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.08]'
            }`}
            title={voiceState === 'listening' ? 'Stop listening & detect song' : 'Sing or speak lyrics to detect song'}
            aria-label={voiceState === 'listening' ? 'Stop voice detection' : 'Start voice song detection'}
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

          {/* AI Song Detector Toggle Button */}
          <button
            type="button"
            onClick={handleToggleDetectorPanel}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition mr-1 shrink-0 cursor-pointer border ${
              showDetectorPanel
                ? 'bg-violet-600 text-white border-violet-400/60 shadow-md shadow-violet-900/40'
                : 'bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border-violet-400/30'
            }`}
            title="AI Song Detector (Lyrics, Voice, Links & Clues — Free & Unlimited)"
            aria-label="Open AI Song Detector"
            aria-expanded={showDetectorPanel}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">AI Detect</span>
          </button>

          <div className="hidden lg:flex items-center gap-1 mr-1.5 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-neutral-400 font-mono shrink-0">
            <span>Ctrl</span>
            <span>K</span>
          </div>

          <button
            type="submit"
            disabled={isAiSearching}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-neutral-950 hover:bg-neutral-200 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] disabled:opacity-75"
            title="Search & Detect Song"
            aria-label="Search"
          >
            {isAiSearching ? (
              <SonicBufferingIndicator size="xs" variant="light" label="Detecting song" />
            ) : (
              <AudioLines className="w-3.5 h-3.5 text-violet-700 shrink-0" />
            )}
            <span className="hidden sm:inline">Search</span>
          </button>
        </form>

        {/* Inline Notice Banner */}
        {voiceNotice && !showDetectorPanel && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 px-3.5 py-2 rounded-xl bg-[#0d0f24]/98 border border-white/15 text-xs text-neutral-200 flex items-center justify-between gap-2 shadow-xl">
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

        {/* Built-in Unlimited AI Song Detector Popover */}
        {showDetectorPanel && (
          <div className="absolute top-full left-0 right-0 mt-2 z-50 bg-[#0d0a22]/98 border border-violet-400/30 rounded-2xl shadow-2xl p-4 space-y-3.5 backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white">AI Song Detector</h3>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold text-emerald-300">
                    Free & Unlimited
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Identify any song from lyrics, misheard spellings, movie clues, voice singing, or music links.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (voiceState === 'listening') stopVoiceCapture(true);
                  setShowDetectorPanel(false);
                }}
                className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-white/5 cursor-pointer"
                aria-label="Close AI Song Detector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {voiceNotice && (
              <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200 flex items-center justify-between gap-2">
                <span>{voiceNotice}</span>
                <button
                  type="button"
                  onClick={() => setVoiceNotice(null)}
                  className="text-amber-300 hover:text-white cursor-pointer"
                  aria-label="Dismiss message"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Live Voice / Sing Listener Card */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => startLiveVoiceDetect(true)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 cursor-pointer ${
                    voiceState === 'listening'
                      ? 'bg-rose-500 text-white shadow-lg shadow-rose-900/40'
                      : 'bg-violet-600 hover:bg-violet-500 text-white'
                  }`}
                >
                  {voiceState === 'listening' ? (
                    <>
                      <Radio className="w-3.5 h-3.5 animate-pulse" />
                      <span>Detect Now</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      <span>Sing or Speak</span>
                    </>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  {voiceState === 'listening' ? (
                    <p className="text-xs text-rose-200 truncate font-medium">
                      {liveSpeechPreview || 'Listening live... sing a line or say a song clue'}
                    </p>
                  ) : (
                    <p className="text-xs text-neutral-300 truncate">
                      Tap to sing a chorus or speak any Hindi/English lyrics
                    </p>
                  )}
                </div>
              </div>

              {/* Reactive Audio Spectrum Bars */}
              <div className="flex items-end gap-1 h-6 px-1 shrink-0" aria-hidden="true">
                {audioBars.map((h, i) => (
                  <span
                    key={i}
                    className={`w-1 rounded-sm transition-all duration-75 ${
                      voiceState === 'listening' ? 'bg-rose-400' : 'bg-violet-400/35'
                    }`}
                    style={{ height: `${voiceState === 'listening' ? h : 22 + ((i * 17) % 35)}%` }}
                  />
                ))}
              </div>
            </div>

            {/* Paste Lyrics, Movie Clue, or Song URL Form */}
            <form onSubmit={handleSubmitDetectorForm} className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-black/40 border border-white/10 focus-within:border-violet-400/50">
                <Quote className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <input
                  ref={detectorInputRef}
                  type="text"
                  value={detectorInput}
                  onChange={(e) => {
                    setDetectorInput(e.target.value);
                    setSearchValue(e.target.value);
                    if (activeTab === 'search' && onSearchQueryChange) {
                      onSearchQueryChange(e.target.value);
                    }
                  }}
                  placeholder="Paste lyrics, movie/actor clue, or YouTube / Spotify / JioSaavn URL..."
                  className="w-full min-w-0 bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none"
                />
                <Link2 className="w-3.5 h-3.5 text-neutral-500 shrink-0 hidden sm:block" />
              </div>

              <button
                type="submit"
                disabled={isAiSearching || !(detectorInput || searchValue).trim()}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-neutral-200 disabled:opacity-50 text-neutral-950 text-xs font-bold transition shrink-0 cursor-pointer"
              >
                <span>Identify</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Instant One-Tap Clue / Lyric Examples */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                Try Instant Clues
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DETECTOR_EXAMPLE_CLUES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => executeSongDetection(ex.label)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-violet-500/20 border border-white/8 hover:border-violet-400/40 text-[11px] text-neutral-200 hover:text-white transition cursor-pointer"
                  >
                    <span className="text-[10px] text-violet-300 font-semibold">{ex.tag}:</span>
                    <span className="truncate max-w-[190px]">{ex.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Search Suggestions Dropdown */}
        {!voiceNotice && !showDetectorPanel && showSuggestions && suggestions.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-[#0d0f24]/98 border border-white/15 rounded-2xl shadow-2xl overflow-hidden py-1.5">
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
                onClick={() => handleSelectSuggestion(item)}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-xs sm:text-sm text-neutral-200 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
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
