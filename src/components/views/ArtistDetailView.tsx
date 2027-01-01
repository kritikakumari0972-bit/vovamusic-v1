import React, { useState, useEffect } from 'react';
import { ArrowLeft, Play, Shuffle, CheckCircle2, Clock, User } from 'lucide-react';
import { Track, Album } from '../../types/music';
import { SearchEngine } from '../../services/api/searchEngine';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';
import {
  getArtistAvatarUrl,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import { TrackArtworkImage } from '../common/TrackArtworkImage';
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
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [fanCount, setFanCount] = useState<number | undefined>();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setAvatarFailed(false);
  }, [artistName, artistAvatar]);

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

  const handleShuffle = () => {
    if (tracks.length > 0) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled);
    }
  };

  const avatar = getArtistAvatarUrl(artistName, artistAvatar);
  const showAvatarImg = Boolean(avatar) && !avatarFailed;

  return (
    <div className="space-y-8 pb-10 max-w-6xl mx-auto">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-neutral-300 hover:text-white transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {/* Ambient Blurred Artist Hero */}
      <section className="nm-keep-dark relative isolate overflow-hidden rounded-3xl p-6 sm:p-10 bg-[#10111b] border border-white/10 flex flex-col sm:flex-row items-center sm:items-end gap-6">
        {showAvatarImg && (
          <img
            key={`art-bg-${artistName}-${avatar}`}
            src={avatar}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-105 opacity-18 [transform:translateZ(0)]"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090f]/92 via-[#09090f]/60 to-[#09090f]/35"
        />

        <div className="relative z-10 w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden bg-neutral-900 border-2 border-white/20 shadow-2xl shrink-0">
          {showAvatarImg ? (
            <img
              key={`art-av-${artistName}-${avatar}`}
              src={avatar}
              alt={artistName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950">
              <User className="w-14 h-14 text-white/35" />
            </div>
          )}
        </div>

        <div className="relative z-10 space-y-2 text-center sm:text-left min-w-0 flex-1">
          <p className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-medium text-white/80">
            <CheckCircle2 className="w-4 h-4 text-sky-400" />
            <span>Artist</span>
          </p>

          <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight truncate">
            {artistName}
          </h1>

          <p className="text-xs sm:text-sm text-white/75 tabular-nums">
            {[
              tracks.length > 0 ? `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}` : null,
              albums.length > 0 ? `${albums.length} ${albums.length === 1 ? 'album' : 'albums'}` : null,
              fanCount ? `${fanCount.toLocaleString()} listeners` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          <div className="pt-3 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <button
              type="button"
              onClick={handlePlayTop}
              disabled={tracks.length === 0}
              className="nm-keep-white inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white text-neutral-950 hover:bg-neutral-200 disabled:opacity-40 font-bold text-xs shadow-lg transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Play Top Tracks</span>
            </button>
            <button
              type="button"
              onClick={handleShuffle}
              disabled={tracks.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 border border-white/15 text-white font-semibold text-xs transition cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>Shuffle</span>
            </button>
          </div>
        </div>
      </section>

      {/* Albums */}
      {albums.length > 0 && (
        <section className="space-y-3.5">
          <h2 className="text-base font-bold text-white tracking-tight">Albums</h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            {albums.map((alb, idx) => (
              <button
                key={`${alb.id}-${idx}`}
                type="button"
                onClick={() => onOpenAlbum && onOpenAlbum(alb)}
                className="group w-full text-left p-2.5 rounded-2xl bg-white/[0.025] hover:bg-white/[0.07] border border-transparent hover:border-white/10 transition cursor-pointer flex flex-col"
              >
                <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-neutral-900 mb-2.5 shadow-md">
                  <TrackArtworkImage
                    track={{
                      id: alb.id,
                      title: alb.title,
                      artist: alb.artist,
                      artworkUrl: alb.artworkUrl,
                      highResArtworkUrl: alb.highResArtworkUrl,
                    }}
                    alt={alb.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    iconClassName="w-8 h-8 text-white/30"
                  />
                </div>
                <h3 className="font-semibold text-xs text-white truncate">{alb.title}</h3>
                <p className="text-[11px] text-neutral-400 truncate mt-0.5 tabular-nums">
                  {[
                    alb.releaseDate ? alb.releaseDate.slice(0, 4) : null,
                    alb.totalTracks ? `${alb.totalTracks} tracks` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Album'}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* All Tracks */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white tracking-tight">
            Songs{' '}
            {tracks.length > 0 && (
              <span className="text-xs font-medium text-neutral-400 tabular-nums ml-1">{tracks.length}</span>
            )}
          </h2>
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={handlePlayTop}
              className="text-xs font-semibold text-neutral-400 hover:text-white transition cursor-pointer"
            >
              Play all
            </button>
          )}
        </div>

        {loading ? (
          <SonicFetchingAnimation
            mode="songs"
            label={`Gathering songs by ${artistName}...`}
            sublabel="Loading songs & albums"
            rowCount={5}
          />
        ) : (
          <div className="space-y-1">
            <div className="flex items-center justify-between px-3 pb-2 text-xs text-neutral-500 border-b border-[var(--nm-border)]">
              <span className="flex items-center gap-4">
                <span className="w-5 text-right tabular-nums">#</span>
                <span>Title</span>
              </span>
              <Clock className="w-3.5 h-3.5 mr-2" aria-label="Duration" />
            </div>
            <div className="pt-1 space-y-0.5 sonic-enter">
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
          </div>
        )}
      </section>
    </div>
  );
};
