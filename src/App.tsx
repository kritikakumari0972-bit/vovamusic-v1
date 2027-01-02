import { useState, useRef, useEffect, lazy, Suspense } from 'react';
import { MotionConfig } from 'motion/react';
import { PlayerProvider, usePlayer } from './services/player/playerContext';
import { initCapacitorNativeBridge } from './utils/capacitorBridge';
import { Sidebar, ActiveNavTab } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';
import { Header, type PreferredTrackBanner } from './components/layout/Header';
import { OfflineBanner } from './components/layout/OfflineBanner';
import { MiniPlayer } from './components/player/MiniPlayer';
import { LoadingScreen } from './components/layout/LoadingScreen';
import { ParticleRainBackground } from './components/layout/ParticleRainBackground';
import { HomeView } from './components/views/HomeView';
import { Playlist, Album } from './types/music';
import type { SmartLibraryTab } from './components/views/SmartLibraryView';
import {
  applyCustomizationToDom,
  loadPlayerCustomization,
} from './services/player/playerCustomization';
import { useAnimatedPresence } from './hooks/useAnimatedPresence';

import { LyricsModal } from './components/player/LyricsModal';

// Code-split secondary views and heavy modals for fast startup on mobile & desktop
const SearchView = lazy(() =>
  import('./components/views/SearchView').then((m) => ({ default: m.SearchView }))
);
const DiscoverView = lazy(() =>
  import('./components/views/DiscoverView').then((m) => ({ default: m.DiscoverView }))
);
const SmartLibraryView = lazy(() =>
  import('./components/views/SmartLibraryView').then((m) => ({ default: m.SmartLibraryView }))
);
const PlaylistsView = lazy(() =>
  import('./components/views/PlaylistsView').then((m) => ({ default: m.PlaylistsView }))
);
const PlaylistDetailView = lazy(() =>
  import('./components/views/PlaylistDetailView').then((m) => ({ default: m.PlaylistDetailView }))
);
const AlbumDetailView = lazy(() =>
  import('./components/views/AlbumDetailView').then((m) => ({ default: m.AlbumDetailView }))
);
const DownloadsView = lazy(() =>
  import('./components/views/DownloadsView').then((m) => ({ default: m.DownloadsView }))
);
const FavoritesView = lazy(() =>
  import('./components/views/FavoritesView').then((m) => ({ default: m.FavoritesView }))
);
const HistoryView = lazy(() =>
  import('./components/views/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const ArtistDetailView = lazy(() =>
  import('./components/views/ArtistDetailView').then((m) => ({ default: m.ArtistDetailView }))
);
const AnalyticsView = lazy(() =>
  import('./components/views/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const SettingsView = lazy(() =>
  import('./components/views/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const EqualizerModal = lazy(() =>
  import('./components/player/EqualizerModal').then((m) => ({ default: m.EqualizerModal }))
);
const QueueDrawer = lazy(() =>
  import('./components/player/QueueDrawer').then((m) => ({ default: m.QueueDrawer }))
);
const FullPlayerModal = lazy(() =>
  import('./components/player/FullPlayerModal').then((m) => ({ default: m.FullPlayerModal }))
);

function ViewRouteFallback() {
  return (
    <div className="space-y-4 animate-pulse py-4" aria-hidden="true">
      <div className="h-8 w-48 rounded-xl bg-white/[0.06]" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div key={idx} className="aspect-square rounded-2xl bg-white/[0.04]" />
        ))}
      </div>
    </div>
  );
}

function AppContent() {
  const [activeTab, setActiveTab] = useState<ActiveNavTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTrigger, setSearchTrigger] = useState<{
    query: string;
    mode: 'standard' | 'ai';
    nonce: number;
    preferredBanner?: PreferredTrackBanner;
  } | null>(null);
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);
  const [libraryTabRequest, setLibraryTabRequest] = useState<{ tab: SmartLibraryTab; nonce: number } | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const {
    showFullPlayer,
    setShowFullPlayer,
    showLyricsModal,
    setShowLyricsModal,
    showEqualizerModal,
    setShowEqualizerModal,
    showQueueDrawer,
    setShowQueueDrawer,
    inPlayerVideoMode,
    setInPlayerVideoMode,
  } = usePlayer();

  const fullPlayerPresence = useAnimatedPresence(showFullPlayer, 220);
  const lyricsPresence = useAnimatedPresence(showLyricsModal, 210);
  const equalizerPresence = useAnimatedPresence(showEqualizerModal, 200);
  const queuePresence = useAnimatedPresence(showQueueDrawer, 200);
  const isBackgroundOccluded = showFullPlayer || showLyricsModal;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
    if (!isCoarsePointer) return;

    const root = document.documentElement;
    let baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height || window.innerHeight);

    const isEditableFocused = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || el.isContentEditable) return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return !['range', 'checkbox', 'radio', 'button', 'submit', 'file'].includes(type);
      }
      return false;
    };

    const syncKeyboardState = () => {
      const curH = window.visualViewport?.height ?? window.innerHeight;
      if (!isEditableFocused() && curH > baselineHeight) {
        baselineHeight = curH;
      }
      const shrunkEnough = baselineHeight - curH > 135;
      root.classList.toggle('nm-keyboard-open', isEditableFocused() && shrunkEnough);
    };

    const onFocusIn = () => window.setTimeout(syncKeyboardState, 60);
    const onFocusOut = () => window.setTimeout(syncKeyboardState, 80);

    window.visualViewport?.addEventListener('resize', syncKeyboardState);
    window.addEventListener('resize', syncKeyboardState);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      root.classList.remove('nm-keyboard-open');
      window.visualViewport?.removeEventListener('resize', syncKeyboardState);
      window.removeEventListener('resize', syncKeyboardState);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    applyCustomizationToDom(loadPlayerCustomization());
    // Preload interactive player overlay chunks gently during browser idle time so opening/maximizing never stutters on desktop
    const preload = () => {
      void import('./components/player/FullPlayerModal');
      void import('./components/player/EqualizerModal');
      void import('./components/player/QueueDrawer');
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    const cancelRic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (typeof ric === 'function') {
      const id = ric(preload, { timeout: 2000 });
      return () => cancelRic?.(id);
    }
    const timer = window.setTimeout(preload, 900);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!showFullPlayer && inPlayerVideoMode) {
      setInPlayerVideoMode(false);
    }
  }, [showFullPlayer, inPlayerVideoMode, setInPlayerVideoMode]);

  const backStateRef = useRef({
    showEqualizerModal,
    showLyricsModal,
    showQueueDrawer,
    showFullPlayer,
    selectedArtist,
    selectedAlbum,
    selectedPlaylist,
    activeTab,
  });
  backStateRef.current = {
    showEqualizerModal,
    showLyricsModal,
    showQueueDrawer,
    showFullPlayer,
    selectedArtist,
    selectedAlbum,
    selectedPlaylist,
    activeTab,
  };

  useEffect(() => {
    return initCapacitorNativeBridge(() => {
      const s = backStateRef.current;
      if (s.showEqualizerModal) {
        setShowEqualizerModal(false);
        return true;
      }
      if (s.showLyricsModal) {
        setShowLyricsModal(false);
        return true;
      }
      if (s.showQueueDrawer) {
        setShowQueueDrawer(false);
        return true;
      }
      if (s.showFullPlayer) {
        setShowFullPlayer(false);
        return true;
      }
      if (s.selectedArtist) {
        setSelectedArtist(null);
        return true;
      }
      if (s.selectedAlbum) {
        setSelectedAlbum(null);
        return true;
      }
      if (s.selectedPlaylist) {
        setSelectedPlaylist(null);
        return true;
      }
      if (s.activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }
      return false;
    });
  }, [setShowEqualizerModal, setShowLyricsModal, setShowQueueDrawer, setShowFullPlayer]);

  const scrollMainTop = () => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (tab: ActiveNavTab) => {
    setSelectedPlaylist(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setActiveTab(tab);
    scrollMainTop();
  };

  const handleOpenLibraryTab = (tab: SmartLibraryTab) => {
    setSelectedPlaylist(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setActiveTab('library');
    setLibraryTabRequest((prev) => ({ tab, nonce: (prev?.nonce ?? 0) + 1 }));
    scrollMainTop();
  };

  const handleOpenSearchWithQuery = (query: string, preferredBanner?: PreferredTrackBanner) => {
    setSelectedPlaylist(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery(query);
    setActiveTab('search');
    setSearchTrigger((prev) => ({ query, mode: 'standard', nonce: (prev?.nonce ?? 0) + 1, preferredBanner }));
    scrollMainTop();
  };

  const handleAiSearchWithQuery = (query: string, preferredBanner?: PreferredTrackBanner) => {
    setSelectedPlaylist(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery(query);
    setActiveTab('search');
    setSearchTrigger((prev) => ({ query, mode: 'ai', nonce: (prev?.nonce ?? 0) + 1, preferredBanner }));
    scrollMainTop();
  };

  const handleOpenArtist = (artistName: string) => {
    setSelectedPlaylist(null);
    setSelectedAlbum(null);
    setSelectedArtist(artistName);
    scrollMainTop();
  };

  const handleOpenPlaylist = (playlist: Playlist) => {
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSelectedPlaylist(playlist);
    scrollMainTop();
  };

  const handleOpenAlbum = (album: Album) => {
    setSelectedArtist(null);
    setSelectedPlaylist(null);
    setSelectedAlbum(album);
    scrollMainTop();
  };

  return (
    <div
      className="nm-app-shell relative flex h-screen h-[100dvh] w-full overflow-hidden bg-[var(--nm-bg-base)] text-[var(--nm-text-primary)] font-['Plus_Jakarta_Sans'] select-none transition-colors duration-200 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      {/* Ambient Animated Background (pauses canvas loop while fullscreen modals cover it) */}
      <ParticleRainBackground paused={isBackgroundOccluded} />

      {/* Animated Futuristic Intro Loading Screen */}
      <LoadingScreen />

      {/* Background App Chrome (paused when covered by FullPlayer or Lyrics modals) */}
      <div
        className={`relative flex flex-1 min-w-0 h-full overflow-hidden ${
          isBackgroundOccluded ? 'nm-app-occluded pointer-events-none' : ''
        }`}
      >
        {/* Desktop Left Sidebar */}
        <div className="relative z-10 flex shrink-0">
          <Sidebar
            activeTab={activeTab}
            onSelectTab={handleNavigate}
            onOpenPlaylist={handleOpenPlaylist}
          />
        </div>

        {/* Main Viewport Container */}
        <div className="relative z-10 flex-1 flex flex-col h-full min-w-0 overflow-hidden">
          <OfflineBanner />

          <Header
            activeTab={activeTab}
            searchQuery={searchQuery}
            onSearchQueryChange={(q) => {
              setSearchQuery(q);
              if (activeTab !== 'search') setActiveTab('search');
            }}
            onOpenSearch={() => handleNavigate('search')}
            onNavigateHome={() => handleNavigate('home')}
            onSearchSubmit={(q, banner) => handleAiSearchWithQuery(q, banner)}
            onAiSearch={(q, banner) => handleAiSearchWithQuery(q, banner)}
            onOpenArtist={handleOpenArtist}
            isAiSearching={isAiSearching}
          />

          {/* Center Main Content Layout */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Scrollable Page Body */}
            <main
              ref={mainRef}
              className="nm-scroll-region isolate flex-1 min-w-0 overflow-y-auto px-4 md:px-8 pt-5 pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:pb-28"
            >
              <Suspense fallback={<ViewRouteFallback />}>
                <div
                  key={
                    selectedArtist
                      ? `artist:${selectedArtist}`
                      : selectedAlbum
                      ? `album:${selectedAlbum.id}`
                      : selectedPlaylist
                      ? `playlist:${selectedPlaylist.id}`
                      : activeTab
                  }
                  className="nm-view-enter"
                >
                  {selectedArtist ? (
                    <ArtistDetailView
                      artistName={selectedArtist}
                      onBack={() => setSelectedArtist(null)}
                      onOpenAlbum={handleOpenAlbum}
                    />
                  ) : selectedAlbum ? (
                    <AlbumDetailView
                      album={selectedAlbum}
                      onBack={() => setSelectedAlbum(null)}
                      onOpenArtist={handleOpenArtist}
                    />
                  ) : selectedPlaylist ? (
                    <PlaylistDetailView
                      playlist={selectedPlaylist}
                      onBack={() => setSelectedPlaylist(null)}
                      onOpenArtist={handleOpenArtist}
                    />
                  ) : (
                    <>
                      {activeTab === 'home' && (
                        <HomeView
                          onNavigate={handleNavigate}
                          onOpenArtist={handleOpenArtist}
                          onOpenAlbum={(albumTitle) => handleOpenSearchWithQuery(albumTitle)}
                          onOpenPlaylist={handleOpenPlaylist}
                        />
                      )}

                      {activeTab === 'search' && (
                        <SearchView
                          initialQuery={searchQuery}
                          searchTrigger={searchTrigger}
                          onAiSearchingChange={setIsAiSearching}
                          onOpenArtist={handleOpenArtist}
                          onOpenAlbum={handleOpenAlbum}
                          onQueryChange={(q) => setSearchQuery(q)}
                        />
                      )}

                      {activeTab === 'discover' && (
                        <DiscoverView
                          onSelectCategory={(query) => handleOpenSearchWithQuery(query)}
                        />
                      )}

                      {activeTab === 'library' && (
                        <SmartLibraryView tabRequest={libraryTabRequest} />
                      )}

                      {activeTab === 'playlists' && (
                        <PlaylistsView
                          onOpenPlaylist={handleOpenPlaylist}
                        />
                      )}

                      {activeTab === 'downloads' && (
                        <DownloadsView onNavigate={handleNavigate} />
                      )}

                      {activeTab === 'favorites' && (
                        <FavoritesView
                          onOpenArtist={handleOpenArtist}
                          onNavigate={handleNavigate}
                        />
                      )}

                      {activeTab === 'history' && (
                        <HistoryView
                          onOpenArtist={handleOpenArtist}
                          onNavigate={handleNavigate}
                        />
                      )}

                      {activeTab === 'analytics' && (
                        <AnalyticsView
                          onNavigate={handleNavigate}
                          onOpenArtist={handleOpenArtist}
                        />
                      )}

                      {activeTab === 'settings' && (
                        <SettingsView
                          onNavigate={handleNavigate}
                          onOpenLibraryTab={handleOpenLibraryTab}
                        />
                      )}
                    </>
                  )}
                </div>
              </Suspense>
            </main>
          </div>

          {/* Persistent Mini Player at bottom */}
          <MiniPlayer />

          {/* Mobile Navigation bar */}
          <MobileNav
            activeTab={activeTab}
            onSelectTab={handleNavigate}
          />
        </div>
      </div>

      {/* Global Modals rendered outside .nm-app-occluded so player & lyrics animations always run freely */}
      {fullPlayerPresence.mounted && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-[#05060d]" aria-hidden="true" />}>
          <FullPlayerModal isClosing={fullPlayerPresence.exiting} isOccluded={showLyricsModal} />
        </Suspense>
      )}
      {lyricsPresence.mounted && (
        <LyricsModal isClosing={lyricsPresence.exiting} />
      )}
      {equalizerPresence.mounted && (
        <Suspense fallback={null}>
          <EqualizerModal isClosing={equalizerPresence.exiting} />
        </Suspense>
      )}
      {queuePresence.mounted && (
        <Suspense fallback={null}>
          <QueueDrawer isClosing={queuePresence.exiting} />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <PlayerProvider>
        <AppContent />
      </PlayerProvider>
    </MotionConfig>
  );
}
