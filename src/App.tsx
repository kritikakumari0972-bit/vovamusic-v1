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
import { RightSidebar } from './components/layout/RightSidebar';
import { Playlist, Album } from './types/music';
import type { SmartLibraryTab } from './components/views/SmartLibraryView';
import {
  applyCustomizationToDom,
  loadPlayerCustomization,
} from './services/player/playerCustomization';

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
const LyricsModal = lazy(() =>
  import('./components/player/LyricsModal').then((m) => ({ default: m.LyricsModal }))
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

  useEffect(() => {
    applyCustomizationToDom(loadPlayerCustomization());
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
    <div className="nm-app-shell relative flex h-screen h-[100dvh] w-full overflow-hidden bg-[var(--nm-bg-base)] text-[var(--nm-text-primary)] font-['Plus_Jakarta_Sans'] select-none transition-colors duration-200 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      {/* Ambient Animated Background */}
      <ParticleRainBackground />

      {/* Animated Futuristic Intro Loading Screen */}
      <LoadingScreen />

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

        {/* Center Main Content & Right Panel Layout */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Scrollable Page Body */}
          <main
            ref={mainRef}
            className="nm-scroll-region isolate flex-1 min-w-0 overflow-y-auto px-4 md:px-8 pt-5 pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:pb-28"
          >
            <Suspense fallback={<ViewRouteFallback />}>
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
            </Suspense>
          </main>

          {/* Desktop Right Sidebar (Now Playing & Top Charts) */}
          {activeTab === 'home' && !selectedArtist && !selectedAlbum && !selectedPlaylist && (
            <RightSidebar />
          )}
        </div>

        {/* Persistent Mini Player at bottom */}
        <MiniPlayer />

        {/* Mobile Navigation bar */}
        <MobileNav
          activeTab={activeTab}
          onSelectTab={handleNavigate}
        />

        {/* Global Modals: Full Player, Lyrics, Equalizer, and Queue */}
        {showFullPlayer && (
          <Suspense fallback={null}>
            <FullPlayerModal />
          </Suspense>
        )}
        {showLyricsModal && (
          <Suspense fallback={null}>
            <LyricsModal />
          </Suspense>
        )}
        {showEqualizerModal && (
          <Suspense fallback={null}>
            <EqualizerModal />
          </Suspense>
        )}
        {showQueueDrawer && (
          <Suspense fallback={null}>
            <QueueDrawer />
          </Suspense>
        )}
      </div>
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
