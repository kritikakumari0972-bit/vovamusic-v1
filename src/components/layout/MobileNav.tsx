import React, { useState } from 'react';
import {
  Home,
  Search,
  ListMusic,
  Heart,
  Menu,
  FolderKanban,
  DownloadCloud,
  BarChart3,
  Settings,
  Library,
  History,
  X,
} from 'lucide-react';
import { ActiveNavTab } from './Sidebar';

interface MobileNavProps {
  activeTab: ActiveNavTab;
  onSelectTab: (tab: ActiveNavTab) => void;
  downloadCount?: number;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const [showMoreHub, setShowMoreHub] = useState(false);

  const primaryTabs: Array<{
    id: ActiveNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'playlists', label: 'Playlists', icon: ListMusic },
    { id: 'favorites', label: 'Liked', icon: Heart },
  ];

  const moreItems: Array<{
    id: ActiveNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'library', label: 'Smart Library', icon: FolderKanban },
    { id: 'discover', label: 'Discover', icon: Library },
    { id: 'downloads', label: 'Downloads', icon: DownloadCloud },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'history', label: 'History', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const isMoreActive = moreItems.some((m) => m.id === activeTab);

  return (
    <>
      {showMoreHub && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end"
          onClick={() => setShowMoreHub(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--nm-surface-modal)] border-t border-[var(--nm-border-strong)] p-5 pb-[calc(5rem+env(safe-area-inset-bottom))] space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Library &amp; Tools</h3>
              <button
                type="button"
                onClick={() => setShowMoreHub(false)}
                className="nm-btn-transport p-1.5 rounded-lg text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {moreItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setShowMoreHub(false);
                    }}
                    className={`flex items-center gap-2.5 p-3 rounded-2xl border text-left text-xs font-bold transition cursor-pointer ${
                      active
                        ? 'nm-keep-white nm-btn-accent bg-violet-600 text-white border-violet-400'
                        : 'nm-btn-glass text-neutral-200 border-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 text-cyan-400" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--nm-surface-mobile-nav)] border-t border-[var(--nm-border)] px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] flex items-center justify-around transition-colors duration-200">
        {primaryTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setShowMoreHub(false);
                onSelectTab(tab.id);
              }}
              className={`flex-1 flex flex-col items-center justify-center py-1 px-1 relative transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'text-violet-400 font-bold' : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-1">{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setShowMoreHub((v) => !v)}
          className={`flex-1 flex flex-col items-center justify-center py-1 px-1 relative transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showMoreHub || isMoreActive
              ? 'text-cyan-400 font-bold'
              : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] mt-1">More</span>
        </button>
      </nav>
    </>
  );
};
