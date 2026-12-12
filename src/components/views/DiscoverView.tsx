import React from 'react';
import { 
  Compass, 
  Flame, 
  PartyPopper, 
  Sparkles, 
  Heart, 
  Moon, 
  Guitar, 
  Radio,
  Zap,
  Coffee
} from 'lucide-react';

interface DiscoverViewProps {
  onSelectCategory: (categoryName: string) => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({ onSelectCategory }) => {
  const categories = [
    {
      id: 'bollywood',
      name: 'Bollywood Hits',
      subtitle: 'Arijit Singh, Pritam, Shreya Ghoshal',
      icon: Flame,
      gradient: 'from-orange-600/30 to-rose-900/40',
      border: 'hover:border-orange-500/40',
      query: 'Bollywood Hits Arijit Singh',
    },
    {
      id: 'party',
      name: 'Superhit Party & Dance',
      subtitle: 'EDM, Club Anthems & High Energy',
      icon: PartyPopper,
      gradient: 'from-pink-600/30 to-purple-900/40',
      border: 'hover:border-pink-500/40',
      query: 'Superhit Party Songs Club Dance',
    },
    {
      id: 'punjabi',
      name: 'Punjabi Hits & Bhangra',
      subtitle: 'AP Dhillon, Diljit Dosanjh, Sidhu',
      icon: Zap,
      gradient: 'from-amber-600/30 to-red-900/40',
      border: 'hover:border-amber-500/40',
      query: 'Latest Punjabi Hits Diljit AP Dhillon',
    },
    {
      id: 'devotional',
      name: 'Bhajans & Devotional',
      subtitle: 'Hanuman Chalisa, Krishna, Shiva Aarti',
      icon: Sparkles,
      gradient: 'from-yellow-600/30 to-amber-900/40',
      border: 'hover:border-yellow-500/40',
      query: 'Peaceful morning bhajans aarti chalisa',
    },
    {
      id: 'romantic',
      name: 'Romantic Songs',
      subtitle: 'Love Ballads, Acoustic & Duets',
      icon: Heart,
      gradient: 'from-rose-600/30 to-pink-900/40',
      border: 'hover:border-rose-500/40',
      query: 'Romantic Bollywood Love Songs',
    },
    {
      id: 'sad',
      name: 'Sad Songs & Emotional',
      subtitle: 'Heartbreak, Piano & Melancholy',
      icon: Moon,
      gradient: 'from-blue-600/30 to-indigo-900/40',
      border: 'hover:border-blue-500/40',
      query: 'Sad Songs Emotional Piano',
    },
    {
      id: 'lofi',
      name: 'Lo-fi & Chill Beats',
      subtitle: 'Late Night Study, Rain & Coffee',
      icon: Coffee,
      gradient: 'from-teal-600/30 to-cyan-900/40',
      border: 'hover:border-teal-500/40',
      query: 'Lofi Chill Study Rain',
    },
    {
      id: 'synthwave',
      name: 'Synthwave & Electronic',
      subtitle: '80s Retro, Cyberpunk & Neon Bass',
      icon: Radio,
      gradient: 'from-purple-600/30 to-violet-900/40',
      border: 'hover:border-purple-500/40',
      query: 'Synthwave Electronic 80s',
    },
    {
      id: 'acoustic',
      name: 'Acoustic & Folk',
      subtitle: 'Guitar, Strings & Unplugged',
      icon: Guitar,
      gradient: 'from-emerald-600/30 to-green-900/40',
      border: 'hover:border-emerald-500/40',
      query: 'Acoustic Guitar Folk Unplugged',
    },
  ];

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Compass className="w-6 h-6 text-violet-400" />
          <h2 className="text-2xl font-extrabold text-white tracking-tight">Discover Genres & Moods</h2>
        </div>
        <p className="text-xs text-neutral-400">
          Explore curated musical landscapes, dynamic cultural rhythms, and mood-specific stations
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <div
              key={cat.id}
              onClick={() => onSelectCategory(cat.query)}
              className={`nm-keep-dark nm-card-tactile group p-6 rounded-3xl bg-[#0b0d1b] bg-gradient-to-br ${cat.gradient} border border-white/12 ${cat.border} transition-all duration-200 cursor-pointer flex flex-col justify-between h-44 shadow-lg hover:scale-[1.02]`}
            >
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-white/12 flex items-center justify-center text-white">
                  <Icon className="w-6 h-6" />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">
                  Station
                </span>
              </div>

              <div>
                <h3 className="text-lg font-extrabold text-white group-hover:text-violet-200 transition-colors">
                  {cat.name}
                </h3>
                <p className="text-xs text-neutral-300 mt-1 line-clamp-1">{cat.subtitle}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
