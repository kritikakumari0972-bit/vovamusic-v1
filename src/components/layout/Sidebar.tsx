import React, { useState, useEffect, useCallback } from 'react';
import {
  Home,
  Search,
  Library,
  Heart,
  Download,
  ListMusic,
  MoreHorizontal,
  Plus,
  ChevronRight,
  Music,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  FolderKanban,
  Bot,
  BarChart3,
} from 'lucide-react';
import { Playlist } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { NovaMusicLogo } from '../common/NovaMusicLogo';

export type ActiveNavTab =
  | 'home'
  | 'search'
  | 'discover'
  | 'library'
  | 'playlists'
  | 'downloads'
  | 'favorites'
  | 'history'
  | 'assistant'
  | 'analytics'
  | 'settings';

interface SidebarProps {
  activeTab: ActiveNavTab;
  onSelectTab: (tab: ActiveNavTab) => void;
  onOpenPlaylist?: (playlist: Playlist) => void;
  downloadCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenPlaylist,
}) => {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [favoritesCount, setFavoritesCount] = useState<number>(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('novamusic:sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('novamusic:sidebar-collapsed', String(next));
      } catch {}
      return next;
    });
  };

  const refreshLibraryCounts = useCallback(async () => {
    try {
      const [storedPlaylists, favs] = await Promise.all([
        dbService.getPlaylists(),
        dbService.getFavorites(),
      ]);
      setPlaylists([...storedPlaylists].sort((a, b) => b.updatedAt - a.updatedAt));
      setFavoritesCount(favs.length);
    } catch {
      // ignore read failures
    }
  }, []);

  useEffect(() => {
    refreshLibraryCounts();
    const handleSync = () => {
      refreshLibraryCounts();
    };
    window.addEventListener('novamusic:playlists-changed', handleSync);
    window.addEventListener('novamusic:favorites-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:playlists-changed', handleSync);
      window.removeEventListener('novamusic:favorites-changed', handleSync);
    };
  }, [refreshLibraryCounts]);

  useEffect(() => {
    if (!showCreateModal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCreateModal(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showCreateModal]);

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;

    const newPlaylist: Playlist = {
      id: `playlist-${Date.now()}`,
      title,
      description: newDesc.trim() || undefined,
      trackIds: [],
      tracks: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      isCustom: true,
    };

    await dbService.savePlaylist(newPlaylist);
    setNewTitle('');
    setNewDesc('');
    setShowCreateModal(false);
    if (onOpenPlaylist) {
      onOpenPlaylist(newPlaylist);
    } else {
      onSelectTab('playlists');
    }
  };

  const mainNav: Array<{ id: ActiveNavTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'discover', label: 'Discover', icon: Library },
    { id: 'library', label: 'Smart Library', icon: FolderKanban },
    { id: 'favorites', label: 'Liked Songs', icon: Heart, count: favoritesCount },
    { id: 'playlists', label: 'Playlists', icon: ListMusic, count: playlists.length },
    { id: 'downloads', label: 'Downloads', icon: Download },
    { id: 'assistant', label: 'Mix Studio', icon: Bot },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  return (
    <>
      <aside
        className={`hidden md:flex flex-col shrink-0 h-full bg-[var(--nm-surface-sidebar)] border-r border-[var(--nm-border)] select-none overflow-hidden transition-[width,background-color] duration-200 ease-out ${
          isCollapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {/* 1. Brand Header & Collapse Toggle */}
        <div
          className={`flex items-center ${
            isCollapsed ? 'flex-col gap-2.5 px-2 pt-4 pb-3' : 'justify-between gap-2 p-5 pb-4'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className={`flex items-center gap-3 min-w-0 text-left cursor-pointer ${
              isCollapsed ? 'justify-center' : ''
            }`}
            title="NovaMusic Home"
          >
            <div className="w-10 h-10 rounded-xl overflow-hidden shadow-[0_0_18px_rgba(56,189,248,0.28)] shrink-0 flex items-center justify-center">
              <NovaMusicLogo size={40} />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <span className="font-extrabold text-xl text-white tracking-tight font-['Plus_Jakarta_Sans'] block truncate">
                  NovaMusic
                </span>
                <p className="text-[11px] bg-gradient-to-r from-cyan-400 to-violet-400 bg-clip-text text-transparent font-medium truncate">
                  Studio Audio
                </p>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="nm-btn-transport p-2 rounded-xl text-neutral-400 hover:text-white border border-white/10 shrink-0 cursor-pointer"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* 2. Main Nav & Real Playlists */}
        <div
          className={`flex-1 overflow-y-auto space-y-5 scrollbar-none py-2 pb-24 ${
            isCollapsed ? 'px-2.5' : 'px-3.5'
          }`}
        >
          <nav className="space-y-1">
            {mainNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  title={isCollapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={`w-full flex items-center rounded-2xl text-xs font-semibold transition-all cursor-pointer ${
                    isCollapsed ? 'justify-center px-0 py-2' : 'justify-between px-4 py-2'
                  } ${
                    isActive
                      ? 'nm-keep-white nm-btn-accent bg-gradient-to-r from-violet-600 via-indigo-600 to-violet-600 text-white font-bold shadow-[0_0_20px_var(--nm-active-shadow)]'
                      : 'text-neutral-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div className={`flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? 'text-white'
                          : item.id === 'favorites' && favoritesCount > 0
                          ? 'text-rose-400'
                          : 'text-neutral-400'
                      }`}
                    />
                    {!isCollapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                  </div>
                  {!isCollapsed && typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        isActive ? 'text-white/90' : 'text-neutral-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Settings */}
            <button
              onClick={() => onSelectTab('settings')}
              title={isCollapsed ? 'Settings' : undefined}
              aria-label="Settings"
              className={`w-full flex items-center rounded-2xl text-xs font-semibold transition-all cursor-pointer ${
                isCollapsed ? 'justify-center px-0 py-2' : 'justify-between px-4 py-2'
              } ${
                activeTab === 'settings'
                  ? 'nm-keep-white nm-btn-accent bg-gradient-to-r from-violet-600 via-indigo-600 to-violet-600 text-white font-bold shadow-[0_0_20px_var(--nm-active-shadow)]'
                  : 'text-neutral-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <div className={`flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
                <MoreHorizontal className={`w-4 h-4 shrink-0 ${activeTab === 'settings' ? 'text-white' : 'text-neutral-400'}`} />
                {!isCollapsed && <span className="truncate whitespace-nowrap">Settings</span>}
              </div>
              {!isCollapsed && <ChevronRight className="w-3.5 h-3.5 text-neutral-500 shrink-0" />}
            </button>
          </nav>

          {/* 3. Real User Playlists Section */}
          <div className="pt-1 border-t border-white/5">
            {isCollapsed ? (
              <div className="flex flex-col items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-neutral-300 hover:text-white bg-white/5 hover:bg-violet-600/80 transition cursor-pointer"
                  title="Create New Playlist"
                  aria-label="Create New Playlist"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {playlists.map((pl) => {
                  const fallbackCover = generateDistinctiveArtworkUrl(pl.title, 'Playlist');
                  return (
                    <button
                      type="button"
                      key={pl.id}
                      onClick={() => (onOpenPlaylist ? onOpenPlaylist(pl) : onSelectTab('playlists'))}
                      title={pl.title}
                      aria-label={pl.title}
                      className="w-10 h-10 rounded-xl overflow-hidden bg-neutral-900 border border-white/10 hover:border-violet-400/50 shrink-0 flex items-center justify-center transition cursor-pointer"
                    >
                      {pl.coverUrl ? (
                        <img
                          src={pl.coverUrl}
                          alt={pl.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            if (target.src !== fallbackCover) {
                              target.src = fallbackCover;
                            }
                          }}
                        />
                      ) : (
                        <Music className="w-4 h-4 text-violet-400/70" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between px-2 mb-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectTab('playlists')}
                    className="text-xs font-bold text-neutral-300 hover:text-white tracking-wide font-['Plus_Jakarta_Sans'] transition"
                  >
                    Your Playlists
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="nm-btn-glass p-1.5 rounded-full text-neutral-300 hover:text-white border border-white/10 hover:bg-violet-600/80 transition cursor-pointer"
                    title="Create New Playlist"
                    aria-label="Create New Playlist"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {playlists.length === 0 ? (
                  <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-3.5 space-y-2.5">
                    <p className="text-[11px] text-neutral-400 leading-relaxed">
                      Create your first custom playlist to save and organize tracks.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(true)}
                      className="nm-keep-white nm-btn-accent w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Playlist</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {playlists.map((pl) => {
                      const count = pl.trackIds?.length || 0;
                      const fallbackCover = generateDistinctiveArtworkUrl(pl.title, 'Playlist');
                      return (
                        <button
                          type="button"
                          key={pl.id}
                          onClick={() => (onOpenPlaylist ? onOpenPlaylist(pl) : onSelectTab('playlists'))}
                          className="w-full flex items-center gap-3 p-1.5 px-2 rounded-xl hover:bg-white/5 text-left transition group"
                        >
                          <div className="w-9 h-9 rounded-lg overflow-hidden bg-neutral-900 border border-white/10 shrink-0 flex items-center justify-center">
                            {pl.coverUrl ? (
                              <img
                                src={pl.coverUrl}
                                alt={pl.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  const target = e.target as HTMLImageElement;
                                  if (target.src !== fallbackCover) {
                                    target.src = fallbackCover;
                                  }
                                }}
                              />
                            ) : (
                              <Music className="w-4 h-4 text-violet-400/70" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-neutral-200 group-hover:text-white truncate">
                              {pl.title}
                            </p>
                            <p className="text-[10px] text-neutral-500 font-mono tabular-nums truncate">
                              {count} {count === 1 ? 'song' : 'songs'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Sidebar Create Playlist Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreatePlaylist}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Create Playlist</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1">
                  Playlist Name
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Late Night Drives"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-300 block mb-1">
                  Description (Optional)
                </label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Mood, artists, or vibe..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-violet-500 h-20 resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="nm-btn-glass px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="nm-keep-white nm-btn-accent px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white shadow-md transition cursor-pointer"
              >
                Create Playlist
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
