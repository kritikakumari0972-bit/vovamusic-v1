import React, { useState, useMemo } from 'react';
import {
  Flame,
  PartyPopper,
  Sparkles,
  Heart,
  Moon,
  Guitar,
  Radio,
  Zap,
  Coffee,
  Disc3,
  Music,
  ArrowUpRight,
} from 'lucide-react';

interface DiscoverViewProps {
  onSelectCategory: (categoryName: string) => void;
}

type DiscoverFilter = 'all' | 'indian' | 'moods' | 'global';

interface DiscoverCategory {
  id: string;
  name: string;
  subtitle: string;
  group: Exclude<DiscoverFilter, 'all'>;
  featured?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
  query: string;
}

const CATEGORIES: DiscoverCategory[] = [
  {
    id: 'bollywood',
    name: 'Bollywood Hits',
    subtitle: 'Arijit Singh, Pritam, Shreya Ghoshal',
    group: 'indian',
    featured: true,
    icon: Flame,
    gradient: 'from-rose-700/90 via-orange-700/75 to-amber-950',
    query: 'Bollywood Hits Arijit Singh',
  },
  {
    id: 'punjabi',
    name: 'Punjabi Hits & Bhangra',
    subtitle: 'AP Dhillon, Diljit Dosanjh, Sidhu',
    group: 'indian',
    featured: true,
    icon: Zap,
    gradient: 'from-amber-600/90 via-red-700/75 to-rose-950',
    query: 'Latest Punjabi Hits Diljit AP Dhillon',
  },
  {
    id: 'party',
    name: 'Superhit Party & Dance',
    subtitle: 'EDM, club anthems & high energy',
    group: 'moods',
    icon: PartyPopper,
    gradient: 'from-fuchsia-700/85 via-purple-800/80 to-indigo-950',
    query: 'Superhit Party Songs Club Dance',
  },
  {
    id: 'romantic',
    name: 'Romantic Songs',
    subtitle: 'Love ballads, acoustic & duets',
    group: 'moods',
    icon: Heart,
    gradient: 'from-pink-700/85 via-rose-800/80 to-stone-950',
    query: 'Romantic Bollywood Love Songs',
  },
  {
    id: 'sad',
    name: 'Sad & Emotional',
    subtitle: 'Heartbreak, piano & quiet nights',
    group: 'moods',
    icon: Moon,
    gradient: 'from-indigo-700/85 via-blue-900/85 to-slate-950',
    query: 'Sad Songs Emotional Piano',
  },
  {
    id: 'devotional',
    name: 'Bhajans & Devotional',
    subtitle: 'Hanuman Chalisa, Krishna & Shiva aarti',
    group: 'indian',
    icon: Sparkles,
    gradient: 'from-yellow-700/85 via-amber-800/80 to-stone-950',
    query: 'Peaceful morning bhajans aarti chalisa',
  },
  {
    id: 'classics',
    name: '90s Classics',
    subtitle: 'Kumar Sanu, Alka Yagnik, Udit Narayan',
    group: 'indian',
    icon: Disc3,
    gradient: 'from-emerald-700/80 via-teal-900/85 to-slate-950',
    query: '90s evergreen Bollywood hits Kumar Sanu',
  },
  {
    id: 'pop',
    name: 'English Pop',
    subtitle: 'The Weeknd, Taylor Swift, Dua Lipa',
    group: 'global',
    icon: Music,
    gradient: 'from-sky-700/85 via-blue-800/80 to-indigo-950',
    query: 'top hits pop The Weeknd Taylor Swift',
  },
  {
    id: 'lofi',
    name: 'Lo-fi & Chill Beats',
    subtitle: 'Late night study, rain & coffee',
    group: 'global',
    icon: Coffee,
    gradient: 'from-teal-700/85 via-cyan-900/80 to-slate-950',
    query: 'Lofi Chill Study Rain',
  },
  {
    id: 'synthwave',
    name: 'Synthwave & Electronic',
    subtitle: '80s retro, midnight drive & neon bass',
    group: 'global',
    icon: Radio,
    gradient: 'from-violet-700/85 via-purple-900/85 to-slate-950',
    query: 'Synthwave Electronic 80s',
  },
  {
    id: 'acoustic',
    name: 'Acoustic & Folk',
    subtitle: 'Guitar, strings & unplugged sessions',
    group: 'global',
    icon: Guitar,
    gradient: 'from-lime-800/80 via-emerald-900/85 to-stone-950',
    query: 'Acoustic Guitar Folk Unplugged',
  },
];

const FILTERS: Array<{ id: DiscoverFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'indian', label: 'Indian' },
  { id: 'moods', label: 'Moods' },
  { id: 'global', label: 'Chill & Global' },
];

export const DiscoverView: React.FC<DiscoverViewProps> = ({ onSelectCategory }) => {
  const [filter, setFilter] = useState<DiscoverFilter>('all');

  const filtered = useMemo(
    () => (filter === 'all' ? CATEGORIES : CATEGORIES.filter((c) => c.group === filter)),
    [filter]
  );

  const featured = filter === 'all' ? filtered.filter((c) => c.featured) : [];
  const rest = filter === 'all' ? filtered.filter((c) => !c.featured) : filtered;

  const renderCard = (cat: DiscoverCategory, large = false) => {
    const Icon = cat.icon;
    return (
      <button
        key={cat.id}
        type="button"
        onClick={() => onSelectCategory(cat.query)}
        className={`nm-keep-dark group relative isolate overflow-hidden rounded-2xl bg-[#0c0d18] border border-white/12 hover:border-white/30 text-left flex flex-col justify-between transition-[transform,border-color,filter] duration-200 hover:brightness-110 active:scale-[0.985] cursor-pointer ${
          large ? 'h-44 sm:h-48 p-6' : 'h-36 sm:h-40 p-5'
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${cat.gradient}`}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-white/[0.06]"
        />
        <Icon
          aria-hidden="true"
          className={`pointer-events-none absolute -right-4 -bottom-4 text-white/[0.14] -rotate-12 group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-300 ${
            large ? 'w-28 h-28' : 'w-24 h-24'
          }`}
        />

        <div className="relative z-10 flex items-center justify-between w-full">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/15 flex items-center justify-center text-white">
            <Icon className="w-5 h-5" />
          </div>
          <ArrowUpRight className="w-4 h-4 text-white/60 opacity-0 -translate-x-1 translate-y-1 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0 transition-[opacity,transform] duration-200" />
        </div>

        <div className="relative z-10 pr-10">
          <h2
            className={`font-extrabold text-white tracking-tight leading-snug ${
              large ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
            }`}
          >
            {cat.name}
          </h2>
          <p className="text-xs sm:text-[13px] text-white/75 mt-1 line-clamp-1">{cat.subtitle}</p>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Discover</h1>
          <p className="text-sm text-neutral-400">
            Explore genres, moods, and eras tailored to start a fresh session.
          </p>
        </div>

        <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none self-start sm:self-auto">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === item.id ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {featured.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {featured.map((cat) => renderCard(cat, true))}
        </div>
      )}

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
          rest.length === 4 ? 'lg:grid-cols-2' : 'lg:grid-cols-3'
        }`}
      >
        {rest.map((cat) => renderCard(cat, false))}
      </div>
    </div>
  );
};
