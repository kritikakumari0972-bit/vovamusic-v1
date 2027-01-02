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
  Compass,
  History,
  X,
} from 'lucide-react';
import { ActiveNavTab } from './Sidebar';
import { PWAInstallButton } from './PWAInstallButton';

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
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'library', label: 'Library', icon: FolderKanban },
    { id: 'downloads', label: 'Downloads', icon: DownloadCloud },
    { id: 'history', label: 'History', icon: History },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const isMoreActive = moreItems.some((m) => m.id === activeTab);

  return (
    <>
      {showMoreHub && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/82 flex items-end"
          onClick={() => setShowMoreHub(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--nm-surface-modal)] border-t border-[var(--nm-border-strong)] px-5 pt-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))] space-y-4 shadow-2xl"
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white tracking-tight">More</h3>
              <button
                type="button"
                onClick={() => setShowMoreHub(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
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
                    className={`min-h-[48px] flex items-center gap-3 px-3.5 py-3 rounded-2xl border text-left text-[13px] font-semibold transition cursor-pointer ${
                      active
                        ? 'nm-nav-active text-white border-[var(--nm-border-strong)]'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] text-neutral-200 border-[var(--nm-border)]'
                    }`}
                  >
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 ${
                        active ? 'text-[var(--nm-accent-primary)]' : 'text-neutral-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            <PWAInstallButton variant="mobile" showInstalledBadge={false} />
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile navigation"
        className="nm-mobile-nav-bar md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--nm-surface-mobile-nav)] border-t border-[var(--nm-border)] px-1 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] flex items-center justify-around transition-colors duration-200"
      >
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
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 min-h-[48px] flex flex-col items-center justify-center py-1 px-1 relative transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'text-[var(--nm-accent-primary)] font-semibold'
                  : 'text-neutral-400 hover:text-neutral-200'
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
          aria-expanded={showMoreHub}
          aria-label="More navigation options"
          className={`flex-1 min-h-[48px] flex flex-col items-center justify-center py-1 px-1 relative transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showMoreHub || isMoreActive
              ? 'text-[var(--nm-accent-primary)] font-semibold'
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
