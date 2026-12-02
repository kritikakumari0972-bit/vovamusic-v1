import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, TrendingUp, AudioLines, Mic, MicOff } from 'lucide-react';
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

type VoiceState = 'idle' | 'listening' | 'transcribing';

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
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordMaxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    }, 4000);
  }, []);

  const stopMediaTracks = useCallback(() => {
    if (recordMaxTimerRef.current) {
      clearTimeout(recordMaxTimerRef.current);
      recordMaxTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const executeVoiceQuery = useCallback(
    (spokenText: string) => {
      const cleaned = spokenText.trim();
      if (!cleaned) {
        showTimedVoiceNotice('Could not hear a song or query. Please try again.');
        return;
      }
      setVoiceNotice(null);
      setSearchValue(cleaned);
      setShowSuggestions(false);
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
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      stopMediaTracks();
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, [stopMediaTracks]);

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

  // Fetch light text search suggestions only (don't distract while speaking into mic)
  useEffect(() => {
    if (voiceState !== 'idle') return;
    const trimmed = searchValue.trim();
    if (!trimmed || trimmed.length < 2) {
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
  }, [searchValue, voiceState]);

  // Click outside to close suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Failed to encode audio recording'));
      reader.readAsDataURL(blob);
    });

  const startMediaRecorderFallback = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceState('idle');
      showTimedVoiceNotice('Microphone voice input is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (voiceCancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        setVoiceState('idle');
        return;
      }

      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      const chosenMimeType = preferredTypes.find((t) => {
        try {
          return MediaRecorder.isTypeSupported(t);
        } catch {
          return false;
        }
      });

      const recorder = chosenMimeType
        ? new MediaRecorder(stream, { mimeType: chosenMimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      setVoiceState('listening');
      setShowSuggestions(false);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopMediaTracks();
        mediaRecorderRef.current = null;
        if (voiceCancelledRef.current) {
          setVoiceState('idle');
          return;
        }

        const recordedBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || chosenMimeType || 'audio/webm',
        });
        audioChunksRef.current = [];

        if (recordedBlob.size < 300) {
          setVoiceState('idle');
          showTimedVoiceNotice('No voice audio captured. Try speaking closer to your mic.');
          return;
        }

        setVoiceState('transcribing');
        try {
          const audioBase64 = await blobToBase64(recordedBlob);
          const res = await fetch('/api/ai/transcribe-voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: recordedBlob.type || 'audio/webm',
            }),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.success) {
            throw new Error(data?.error || 'Could not transcribe voice recording.');
          }
          executeVoiceQuery(data.transcript || '');
        } catch (err: any) {
          showTimedVoiceNotice(err?.message || 'Voice search could not process audio.');
        } finally {
          setVoiceState('idle');
        }
      };

      recorder.start(250);
      recordMaxTimerRef.current = setTimeout(() => {
        try {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
        } catch {}
      }, 5500);
    } catch (err: any) {
      stopMediaTracks();
      setVoiceState('idle');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        showTimedVoiceNotice('Microphone permission blocked. Allow microphone access and retry.');
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        showTimedVoiceNotice('No microphone detected on this device.');
      } else {
        showTimedVoiceNotice('Unable to access microphone.');
      }
    }
  }, [executeVoiceQuery, showTimedVoiceNotice, stopMediaTracks]);

  const stopVoiceCapture = useCallback((cancel = false) => {
    voiceCancelledRef.current = cancel;
    if (recognitionRef.current) {
      try {
        if (cancel) recognitionRef.current.abort();
        else recognitionRef.current.stop();
      } catch {}
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    } else if (cancel) {
      stopMediaTracks();
      setVoiceState('idle');
    }
  }, [stopMediaTracks]);

  const handleMicClick = () => {
    if (voiceState === 'transcribing') return;
    if (voiceState === 'listening') {
      // Stop capture early; if live speech already captured interim text, submit it cleanly
      const pendingTranscript = latestTranscriptRef.current.trim();
      if (recognitionRef.current) {
        stopVoiceCapture(false);
        if (pendingTranscript) {
          latestTranscriptRef.current = '';
          executeVoiceQuery(pendingTranscript);
        }
      } else {
        // MediaRecorder stop triggers onstop -> transcription -> search
        stopVoiceCapture(false);
      }
      return;
    }

    voiceCancelledRef.current = false;
    setVoiceNotice(null);
    latestTranscriptRef.current = '';
    setShowSuggestions(false);
    if (activeTab !== 'search') onOpenSearch();

    const SpeechRecCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      startMediaRecorderFallback();
      return;
    }

    try {
      const recognition: SpeechRecognitionInstance = new SpeechRecCtor();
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
          setSearchValue(combined);
          if (onSearchQueryChange) onSearchQueryChange(combined);
        }

        if (finalText.trim() && !submittedFinal) {
          submittedFinal = true;
          latestTranscriptRef.current = '';
          setVoiceState('idle');
          recognitionRef.current = null;
          executeVoiceQuery(finalText.trim());
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        recognitionRef.current = null;
        if (voiceCancelledRef.current) {
          setVoiceState('idle');
          return;
        }
        const errCode = event?.error || '';
        if (errCode === 'not-allowed' || errCode === 'permission-denied') {
          setVoiceState('idle');
          showTimedVoiceNotice('Microphone permission blocked. Allow mic access in browser settings.');
          return;
        }
        if (errCode === 'network' || errCode === 'service-not-allowed' || errCode === 'audio-capture') {
          // Automatically fall back to direct MediaRecorder + Gemini audio transcription
          startMediaRecorderFallback();
          return;
        }
        setVoiceState('idle');
        if (errCode === 'no-speech') {
          showTimedVoiceNotice('No speech heard. Tap the mic and speak a song or artist.');
        } else if (errCode !== 'aborted') {
          startMediaRecorderFallback();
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
          executeVoiceQuery(fallbackQuery);
          return;
        }
        setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
      };

      recognition.start();
    } catch {
      recognitionRef.current = null;
      startMediaRecorderFallback();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchValue(val);
    if (activeTab === 'search' && onSearchQueryChange) {
      onSearchQueryChange(val);
    }
  };

  const handleSelectSuggestion = (suggestionText: string) => {
    setSearchValue(suggestionText);
    setShowSuggestions(false);
    if (onSearchQueryChange) onSearchQueryChange(suggestionText);
    if (onSearchSubmit) {
      onSearchSubmit(suggestionText);
    } else {
      onOpenSearch();
    }
  };

  const handleSubmitSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchValue.trim();
    setShowSuggestions(false);
    if (q) {
      if (onSearchSubmit) {
        onSearchSubmit(q);
      } else if (onAiSearch) {
        onAiSearch(q);
      } else {
        onOpenSearch();
      }
    } else {
      onOpenSearch();
      inputRef.current?.focus();
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#080516]/94 border-b border-white/8 px-4 md:px-8 flex items-center justify-center select-none">
      {/* Centered Wide Unified Search Input with Voice Mic & Single Search Button */}
      <div ref={containerRef} className="w-full max-w-3xl relative">
        <form
          onSubmit={handleSubmitSearch}
          className={`relative flex items-center w-full rounded-2xl bg-[#100a24]/85 border transition-colors shadow-inner pr-1.5 ${
            voiceState === 'listening'
              ? 'border-rose-400/70 ring-1 ring-rose-400/30'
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
                if (voiceState === 'listening') stopVoiceCapture(true);
              }
            }}
            onFocus={() => {
              if (activeTab !== 'search') onOpenSearch();
              if (suggestions.length > 0 && voiceState === 'idle') setShowSuggestions(true);
            }}
            placeholder={
              voiceState === 'listening'
                ? 'Listening... Speak song, artist, or category'
                : voiceState === 'transcribing'
                ? 'Transcribing voice...'
                : 'Search songs, artists, lyrics, or mood...'
            }
            className="w-full min-w-0 bg-transparent px-3 py-2 text-xs md:text-sm text-white placeholder-neutral-400 focus:outline-none"
          />

          {searchValue && (
            <button
              type="button"
              onClick={() => {
                setSearchValue('');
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

          {/* Voice Mic Search Button */}
          <button
            type="button"
            onClick={handleMicClick}
            disabled={voiceState === 'transcribing'}
            className={`relative p-2 rounded-xl transition mr-1 shrink-0 cursor-pointer flex items-center justify-center ${
              voiceState === 'listening'
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                : voiceState === 'transcribing'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 opacity-80'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.08]'
            }`}
            title={
              voiceState === 'listening'
                ? 'Stop listening & search'
                : voiceState === 'transcribing'
                ? 'Transcribing your voice...'
                : 'Search with voice microphone'
            }
            aria-label={
              voiceState === 'listening' ? 'Stop voice search' : 'Start voice search'
            }
          >
            {voiceState === 'transcribing' ? (
              <SonicBufferingIndicator size="xs" variant="dark" label="Transcribing voice" />
            ) : voiceState === 'listening' ? (
              <>
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl bg-rose-500/25 animate-ping"
                />
                <MicOff className="w-4 h-4 relative z-10" />
              </>
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <div className="hidden lg:flex items-center gap-1 mr-1.5 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-neutral-400 font-mono shrink-0">
            <span>Ctrl</span>
            <span>K</span>
          </div>

          <button
            type="submit"
            disabled={isAiSearching}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-neutral-950 hover:bg-neutral-200 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] disabled:opacity-75"
            title="AI Search songs, artists, albums, lyrics & mood"
            aria-label="AI Search"
          >
            {isAiSearching ? (
              <SonicBufferingIndicator size="xs" variant="light" label="Searching with AI" />
            ) : (
              <AudioLines className="w-3.5 h-3.5 text-violet-700 shrink-0" />
            )}
            <span className="hidden sm:inline">Search</span>
          </button>
        </form>

        {/* Inline Voice Feedback Notice */}
        {voiceNotice && (
          <div className="absolute top-full left-0 right-0 mt-1.5 z-50 px-3.5 py-2 rounded-xl bg-[#0d0f24]/98 border border-white/15 text-xs text-neutral-200 flex items-center justify-between gap-2 shadow-xl">
            <span>{voiceNotice}</span>
            <button
              type="button"
              onClick={() => setVoiceNotice(null)}
              className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Dismiss voice notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search Suggestions Dropdown */}
        {!voiceNotice && showSuggestions && suggestions.length > 0 && (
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
