import React from 'react';
import { Home, Search, ListMusic, Heart, DownloadCloud } from 'lucide-react';
import { ActiveNavTab } from './Sidebar';

interface MobileNavProps {
  activeTab: ActiveNavTab;
  onSelectTab: (tab: ActiveNavTab) => void;
  downloadCount?: number;
}

interface MobileNavItem {
  id: ActiveNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  activeTab,
  onSelectTab,
  downloadCount = 0,
}) => {
  const tabs: MobileNavItem[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'playlists', label: 'Playlists', icon: ListMusic },
    { id: 'favorites', label: 'Liked', icon: Heart },
    {
      id: 'downloads',
      label: 'Downloads',
      icon: DownloadCloud,
      count: downloadCount > 0 ? downloadCount : undefined,
    },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--nm-surface-mobile-nav)] border-t border-[var(--nm-border)] px-1 py-1.5 flex items-center justify-around transition-colors duration-200">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-1 relative transition-colors whitespace-nowrap shrink-0 ${
              isActive ? 'text-violet-400 font-bold' : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <div className="relative">
              <Icon className="w-5 h-5" />
              {tab.count !== undefined && (
                <span className="nm-keep-white absolute -top-1 -right-2 w-3.5 h-3.5 rounded-full bg-violet-600 text-white text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                  {tab.count}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-1">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
