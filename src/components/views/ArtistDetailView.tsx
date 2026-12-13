import React, { useState, useEffect } from 'react';
import { ArrowLeft, Play, Disc, CheckCircle2, Music } from 'lucide-react';
import { Track, Album } from '../../types/music';
import { SearchEngine } from '../../services/api/searchEngine';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';
import {
  generateDistinctiveArtworkUrl,
  getArtistAvatarUrl,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import { SonicFetchingAnimation } from '../common/SonicFetchingAnimation';

interface ArtistDetailViewProps {
  artistName: string;
  onBack: () => void;
  onOpenAlbum?: (album: Album) => void;
}

export const ArtistDetailView: React.FC<ArtistDetailViewProps> = ({ 
  artistName, 
  onBack,
  onOpenAlbum 
}) => {
  const { playTrack } = usePlayer();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [artistAvatar, setArtistAvatar] = useState<string>('');
  const [fanCount, setFanCount] = useState<number | undefined>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    setLoading(true);
    setArtistAvatar('');
    setFanCount(undefined);
    setAlbums([]);

    // Fetch rich discography from backend
    fetch(`/api/artist/${encodeURIComponent(artistName)}/discography`, { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return;
        const fetchedAvatar = data.artist?.imageUrl || '';
        if (fetchedAvatar) {
          setArtistAvatar(fetchedAvatar);
        }
        if (data.artist?.fanCount) {
          setFanCount(data.artist.fanCount);
        }
        if (data.albums && data.albums.length > 0) {
          setAlbums(
            data.albums.filter(
              (alb: Album) =>
                alb?.title &&
                !isPlaylistOrCompilationAlbum(alb.title, alb.artist || artistName) &&
                !isCompilationArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl)
            )
          );
        }
        if (data.tracks && data.tracks.length > 0) {
          setTracks(data.tracks);
          setLoading(false);
          return;
        }

        // Fallback to SearchEngine (never replace verified artist portrait with song artwork)
        SearchEngine.search(artistName).then(({ tracks: results }) => {
          if (mounted) {
            setTracks(results);
            setLoading(false);
          }
        });
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || !mounted) return;
        SearchEngine.search(artistName).then(({ tracks: results }) => {
          if (mounted) {
            setTracks(results);
            setLoading(false);
          }
        });
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [artistName]);

  const handlePlayTop = () => {
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks);
    }
  };

  const avatar = getArtistAvatarUrl(artistName, artistAvatar);

  return (
    <div className="space-y-8 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="nm-btn-glass inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-neutral-300 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {/* Artist Profile Header */}
      <div className="relative rounded-3xl overflow-hidden p-6 sm:p-10 bg-gradient-to-r from-violet-950/40 via-neutral-900/40 to-black border border-white/10 shadow-2xl flex flex-col sm:flex-row items-center sm:items-end gap-6">
        <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden bg-neutral-900 border-2 border-violet-500/30 shadow-2xl shrink-0">
          <img
            src={avatar}
            alt={artistName}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const fallback = getArtistAvatarUrl(artistName);
              if ((e.target as HTMLImageElement).src !== fallback) {
                (e.target as HTMLImageElement).src = fallback;
              }
            }}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
          <div className="flex items-center justify-center sm:justify-start gap-1.5 text-violet-400 font-semibold text-xs uppercase tracking-wider">
            <CheckCircle2 className="w-4 h-4 text-cyan-400" />
            <span>Verified Artist</span>
          </div>

          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight truncate">
            {artistName}
          </h2>

          <p className="text-xs text-neutral-400">
            {tracks.length} verified songs {fanCount ? `• ${fanCount.toLocaleString()} Monthly Listeners` : ''}
          </p>

          <div className="pt-2 flex items-center justify-center sm:justify-start gap-3">
            <button
              type="button"
              onClick={handlePlayTop}
              disabled={tracks.length === 0}
              className="nm-keep-white nm-btn-accent flex items-center gap-2 px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-xs shadow-lg shadow-violet-900/40 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Play Top Tracks</span>
            </button>
          </div>
        </div>
      </div>

      {/* Official Albums Section */}
      {albums.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Disc className="w-5 h-5 text-cyan-400" />
            <span>Albums & Discography</span>
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {albums.map((alb, idx) => (
              <div
                key={`${alb.id}-${idx}`}
                onClick={() => onOpenAlbum && onOpenAlbum(alb)}
                className="group p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-cyan-500/40 transition cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-800 mb-2 shadow-md">
                    <img
                      src={normalizeArtworkUrl(alb.highResArtworkUrl || alb.artworkUrl) || generateDistinctiveArtworkUrl(alb.title, alb.artist)}
                      alt={alb.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fb = generateDistinctiveArtworkUrl(alb.title, alb.artist);
                        if ((e.target as HTMLImageElement).src !== fb) {
                          (e.target as HTMLImageElement).src = fb;
                        }
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <h4 className="font-bold text-xs text-white truncate group-hover:text-cyan-300">
                    {alb.title}
                  </h4>
                  <p className="text-[10px] text-neutral-400 truncate mt-0.5">{alb.releaseDate ? alb.releaseDate.slice(0, 4) : 'Album'}</p>
                </div>
                <div className="text-[10px] text-neutral-500 mt-2">
                  {alb.totalTracks} tracks
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All Tracks Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Music className="w-5 h-5 text-violet-400" />
            <span>All Songs ({tracks.length})</span>
          </h3>
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => playTrack(tracks[0], tracks)}
              className="nm-btn-glass flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-violet-300 hover:text-white cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play All</span>
            </button>
          )}
        </div>

        {loading ? (
          <SonicFetchingAnimation
            mode="songs"
            label={`Gathering songs by ${artistName}...`}
            sublabel="Pulling verified studio masters & top releases"
            rowCount={5}
          />
        ) : (
          <div className="space-y-1 sonic-enter">
            {tracks.map((track, idx) => (
              <TrackRow
                key={`${track.id}-${idx}`}
                track={track}
                index={idx}
                onPlayQueue={tracks}
                onOpenArtist={() => {}}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
