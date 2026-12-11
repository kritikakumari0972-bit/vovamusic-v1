import { useState, useRef, useEffect } from 'react';
import { PlayerProvider, usePlayer } from './services/player/playerContext';
import { initCapacitorNativeBridge } from './utils/capacitorBridge';
import { Sidebar, ActiveNavTab } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';
import { Header } from './components/layout/Header';
import { OfflineBanner } from './components/layout/OfflineBanner';
import { MiniPlayer } from './components/player/MiniPlayer';
import { FullPlayerModal } from './components/player/FullPlayerModal';
import { LyricsModal } from './components/player/LyricsModal';
import { QueueDrawer } from './components/player/QueueDrawer';
import { EqualizerModal } from './components/player/EqualizerModal';
import { LoadingScreen } from './components/layout/LoadingScreen';
import { ParticleRainBackground } from './components/layout/ParticleRainBackground';
import { RomanticCornerAccent } from './components/layout/RomanticCornerAccent';

// Views
import { HomeView } from './components/views/HomeView';
import { SearchView } from './components/views/SearchView';
import { DiscoverView } from './components/views/DiscoverView';
import { SmartLibraryView } from './components/views/SmartLibraryView';
import { PlaylistsView } from './components/views/PlaylistsView';
import { PlaylistDetailView } from './components/views/PlaylistDetailView';
import { AlbumDetailView } from './components/views/AlbumDetailView';
import { DownloadsView } from './components/views/DownloadsView';
import { FavoritesView } from './components/views/FavoritesView';
import { HistoryView } from './components/views/HistoryView';
import { ArtistDetailView } from './components/views/ArtistDetailView';
import { AiAssistantView } from './components/views/AiAssistantView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { SettingsView } from './components/views/SettingsView';
import { RightSidebar } from './components/layout/RightSidebar';
import { Playlist, Album } from './types/music';
import {
  applyCustomizationToDom,
  loadPlayerCustomization,
} from './services/player/playerCustomization';

function AppContent() {
  const [activeTab, setActiveTab] = useState<ActiveNavTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTrigger, setSearchTrigger] = useState<{ query: string; mode: 'standard' | 'ai'; nonce: number } | null>(null);
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null);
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
  } = usePlayer();

  useEffect(() => {
    applyCustomizationToDom(loadPlayerCustomization());
  }, []);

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
    window.dispatchEvent(
      new CustomEvent('novamusic:user-choice', { detail: { choice: tab } })
    );
  };

  const handleOpenSearchWithQuery = (query: string) => {
    setSelectedPlaylist(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery(query);
    setActiveTab('search');
    setSearchTrigger((prev) => ({ query, mode: 'standard', nonce: (prev?.nonce ?? 0) + 1 }));
    scrollMainTop();
    window.dispatchEvent(
      new CustomEvent('novamusic:user-choice', { detail: { choice: `search:${query}` } })
    );
  };

  const handleAiSearchWithQuery = (query: string) => {
    setSelectedPlaylist(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery(query);
    setActiveTab('search');
    setSearchTrigger((prev) => ({ query, mode: 'ai', nonce: (prev?.nonce ?? 0) + 1 }));
    scrollMainTop();
    window.dispatchEvent(
      new CustomEvent('novamusic:user-choice', { detail: { choice: `ai-search:${query}` } })
    );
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
    <div className="relative flex h-screen w-screen overflow-hidden bg-[var(--nm-bg-base)] text-[var(--nm-text-primary)] font-['Plus_Jakarta_Sans'] select-none transition-colors duration-200">
      {/* Ambient Animated Background */}
      <ParticleRainBackground />

      {/* Animated Romantic Bottom-Right Vinyl & Floating Notes Accent */}
      <RomanticCornerAccent />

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
      <div className="relative z-10 flex-1 flex flex-col h-full overflow-hidden">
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
          onSearchSubmit={(q) => handleAiSearchWithQuery(q)}
          onAiSearch={(q) => handleAiSearchWithQuery(q)}
          isAiSearching={isAiSearching}
        />

        {/* Center Main Content & Right Panel Layout */}
        <div className="flex-1 flex overflow-hidden">
          {/* Scrollable Page Body */}
          <main ref={mainRef} className="flex-1 overflow-y-auto px-4 md:px-8 pt-5 pb-36 md:pb-28">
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
                  <SmartLibraryView />
                )}

                {activeTab === 'playlists' && (
                  <PlaylistsView
                    onOpenPlaylist={handleOpenPlaylist}
                  />
                )}

                {activeTab === 'downloads' && (
                  <DownloadsView />
                )}

                {activeTab === 'favorites' && (
                  <FavoritesView
                    onOpenArtist={handleOpenArtist}
                  />
                )}

                {activeTab === 'history' && (
                  <HistoryView
                    onOpenArtist={handleOpenArtist}
                  />
                )}

                {activeTab === 'assistant' && (
                  <AiAssistantView />
                )}

                {activeTab === 'analytics' && (
                  <AnalyticsView />
                )}

                {activeTab === 'settings' && (
                  <SettingsView onNavigate={handleNavigate} />
                )}
              </>
            )}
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
        <FullPlayerModal />
        <LyricsModal />
        <EqualizerModal />
        <QueueDrawer />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <PlayerProvider>
      <AppContent />
    </PlayerProvider>
  );
}
