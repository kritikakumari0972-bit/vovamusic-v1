import React, { useState, useEffect, useCallback } from 'react';
import {
  Home,
  Search,
  Compass,
  Heart,
  Download,
  ListMusic,
  Settings,
  Plus,
  Music,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  FolderKanban,
  BarChart3,
  History,
} from 'lucide-react';
import { Playlist } from '../../types/music';
import { dbService } from '../../services/storage/indexedDbService';
import { normalizeArtworkUrl } from '../../utils/artworkHelper';
import { NovaMusicLogo } from '../common/NovaMusicLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { motion } from 'motion/react';

export type ActiveNavTab =
  | 'home'
  | 'search'
  | 'discover'
  | 'library'
  | 'playlists'
  | 'downloads'
  | 'favorites'
  | 'history'
  | 'analytics'
  | 'settings';

interface SidebarProps {
  activeTab: ActiveNavTab;
  onSelectTab: (tab: ActiveNavTab) => void;
  onOpenPlaylist?: (playlist: Playlist) => void;
  downloadCount?: number;
}

type NavItem = {
  id: ActiveNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
};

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
  const [failedCoverIds, setFailedCoverIds] = useState<Set<string>>(() => new Set());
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

  const browseNav: NavItem[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'discover', label: 'Discover', icon: Compass },
  ];

  const libraryNav: NavItem[] = [
    { id: 'library', label: 'Library', icon: FolderKanban },
    { id: 'favorites', label: 'Liked Songs', icon: Heart, count: favoritesCount },
    { id: 'playlists', label: 'Playlists', icon: ListMusic, count: playlists.length },
    { id: 'downloads', label: 'Downloads', icon: Download },
    { id: 'history', label: 'History', icon: History },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <motion.button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        whileTap={{ scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 460, damping: 28 }}
        title={isCollapsed ? item.label : undefined}
        aria-label={item.label}
        aria-current={isActive ? 'page' : undefined}
        className={`relative w-full flex items-center rounded-xl text-[13px] transition-colors duration-150 cursor-pointer ${
          isCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2'
        } ${
          isActive
            ? 'text-white font-semibold'
            : 'text-neutral-400 font-medium hover:text-white hover:bg-white/[0.05]'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId="nm-sidebar-active-pill"
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            aria-hidden="true"
            className="nm-nav-active absolute inset-0 rounded-xl pointer-events-none"
          />
        )}
        <div className={`relative z-10 flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
          <Icon
            className={`w-[17px] h-[17px] shrink-0 transition-transform duration-150 ${
              isActive
                ? 'text-[var(--nm-accent-primary)] scale-105'
                : item.id === 'favorites' && favoritesCount > 0
                ? 'text-rose-400'
                : 'text-neutral-400'
            }`}
          />
          {!isCollapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
        </div>
        {!isCollapsed && typeof item.count === 'number' && item.count > 0 && (
          <span
            className={`relative z-10 text-[11px] tabular-nums shrink-0 ${
              isActive ? 'text-white/90 font-semibold' : 'text-neutral-500'
            }`}
          >
            {item.count}
          </span>
        )}
      </motion.button>
    );
  };

  return (
    <>
      <aside
        className={`hidden md:flex flex-col shrink-0 h-full isolate bg-[var(--nm-surface-sidebar)] border-r border-[var(--nm-border)] select-none overflow-hidden transition-[width,background-color] duration-200 ease-out ${
          isCollapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        {/* 1. Brand Header & Collapse Toggle */}
        <div
          className={`flex items-center ${
            isCollapsed ? 'flex-col gap-2.5 px-2 pt-4 pb-3' : 'justify-between gap-2 px-4 pt-4 pb-3'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className={`flex items-center gap-2.5 min-w-0 text-left cursor-pointer ${
              isCollapsed ? 'justify-center' : ''
            }`}
            title="NovaMusic Home"
          >
            <div className="w-9 h-9 rounded-xl overflow-hidden shadow-md shrink-0 flex items-center justify-center">
              <NovaMusicLogo size={36} />
            </div>
            {!isCollapsed && (
              <span className="font-extrabold text-[19px] text-white tracking-tight font-['Plus_Jakarta_Sans'] block truncate">
                NovaMusic
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* 2. Main Nav & User Playlists */}
        <div
          className={`flex-1 overflow-y-auto space-y-4 scrollbar-none py-1.5 pb-24 ${
            isCollapsed ? 'px-2.5' : 'px-3'
          }`}
        >
          <nav aria-label="Primary navigation" className="space-y-4">
            <div className="space-y-0.5">{browseNav.map(renderNavButton)}</div>

            <div className="pt-3 border-t border-[var(--nm-border)] space-y-0.5">
              {libraryNav.map(renderNavButton)}
            </div>

            <div className="pt-3 border-t border-[var(--nm-border)] space-y-1.5">
              {renderNavButton({ id: 'settings', label: 'Settings', icon: Settings })}
              {!isCollapsed && (
                <div className="pt-1">
                  <PWAInstallButton variant="sidebar" showInstalledBadge={false} />
                </div>
              )}
            </div>
          </nav>

          {/* 3. Real User Playlists Section */}
          <div className="pt-3 border-t border-[var(--nm-border)]">
            {isCollapsed ? (
              <div className="flex flex-col items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-neutral-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] transition cursor-pointer"
                  title="Create New Playlist"
                  aria-label="Create New Playlist"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {playlists.map((pl) => {
                  const cov = normalizeArtworkUrl(pl.coverUrl);
                  return (
                    <button
                      type="button"
                      key={pl.id}
                      onClick={() => (onOpenPlaylist ? onOpenPlaylist(pl) : onSelectTab('playlists'))}
                      title={pl.title}
                      aria-label={pl.title}
                      className="w-10 h-10 rounded-xl overflow-hidden bg-white/[0.05] border border-[var(--nm-border)] hover:border-[var(--nm-border-strong)] shrink-0 flex items-center justify-center transition cursor-pointer"
                    >
                      {cov && !failedCoverIds.has(pl.id) ? (
                        <img
                          key={`sb-col-${pl.id}-${cov}`}
                          src={cov}
                          alt={pl.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={() =>
                            setFailedCoverIds((prev) => {
                              const next = new Set(prev);
                              next.add(pl.id);
                              return next;
                            })
                          }
                        />
                      ) : (
                        <Music className="w-4 h-4 text-neutral-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between px-2 mb-2">
                  <button
                    type="button"
                    onClick={() => onSelectTab('playlists')}
                    className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer"
                  >
                    Your Playlists
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
                    title="Create New Playlist"
                    aria-label="Create New Playlist"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {playlists.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-dashed border-[var(--nm-border-strong)] text-left text-xs text-neutral-400 hover:text-white hover:bg-white/[0.04] transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">New playlist</span>
                  </button>
                ) : (
                  <div className="space-y-0.5">
                    {playlists.map((pl) => {
                      const count = pl.trackIds?.length || 0;
                      const cov = normalizeArtworkUrl(pl.coverUrl);
                      return (
                        <button
                          type="button"
                          key={pl.id}
                          onClick={() => (onOpenPlaylist ? onOpenPlaylist(pl) : onSelectTab('playlists'))}
                          className="w-full flex items-center gap-2.5 p-1.5 px-2 rounded-xl hover:bg-white/[0.06] text-left transition group cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/[0.06] border border-[var(--nm-border)] shrink-0 flex items-center justify-center">
                            {cov && !failedCoverIds.has(pl.id) ? (
                              <img
                                key={`sb-exp-${pl.id}-${cov}`}
                                src={cov}
                                alt={pl.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                                onError={() =>
                                  setFailedCoverIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(pl.id);
                                    return next;
                                  })
                                }
                              />
                            ) : (
                              <Music className="w-3.5 h-3.5 text-neutral-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-neutral-200 group-hover:text-white truncate">
                              {pl.title}
                            </p>
                            <p className="text-[11px] text-neutral-500 tabular-nums truncate">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreatePlaylist}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--nm-surface-modal)] border border-[var(--nm-border-strong)] p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white tracking-tight">New Playlist</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-medium text-neutral-300 block mb-1.5">
                  Name
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Late Night Drives"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-neutral-300 block mb-1.5">
                  Description <span className="text-neutral-500">(optional)</span>
                </label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Mood, artists, or vibe..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[var(--nm-accent-primary)] transition h-20 resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="nm-btn-cta px-4 py-2 rounded-xl bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold transition cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
