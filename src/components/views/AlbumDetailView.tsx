import React, { useState, useEffect } from 'react';
import { ArrowLeft, Play, Shuffle, Disc, Clock } from 'lucide-react';
import { Album, Track } from '../../types/music';
import { usePlayer } from '../../services/player/playerContext';
import { TrackRow } from '../track/TrackRow';
import {
  generateDistinctiveArtworkUrl,
  normalizeArtworkUrl,
  isPlaylistOrCompilationAlbum,
  isCompilationArtworkUrl,
} from '../../utils/artworkHelper';
import { SonicFetchingAnimation } from '../common/SonicFetchingAnimation';

interface AlbumDetailViewProps {
  album: Album;
  onBack: () => void;
  onOpenArtist?: (artistName: string) => void;
}

export const AlbumDetailView: React.FC<AlbumDetailViewProps> = ({ album, onBack, onOpenArtist }) => {
  const { playTrack } = usePlayer();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    setLoading(true);
    setTracks([]);

    fetch(`/api/album/${encodeURIComponent(album.id)}/tracks`, { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return;
        if (data.tracks && data.tracks.length > 0) {
          const albIsComp =
            isPlaylistOrCompilationAlbum(album.title, album.artist) ||
            isCompilationArtworkUrl(album.highResArtworkUrl || album.artworkUrl);
          const fallbackAlbArt = albIsComp ? '' : normalizeArtworkUrl(album.highResArtworkUrl || album.artworkUrl);
          const mapped = data.tracks.map((t: Track) => {
            const trackIsComp = isPlaylistOrCompilationAlbum(t.album, t.artist, t.title);
            const cleanTrackArt = trackIsComp ? '' : normalizeArtworkUrl(t.artworkUrl);
            const cleanTrackHi = trackIsComp ? '' : normalizeArtworkUrl(t.highResArtworkUrl);
            return {
              ...t,
              album: albIsComp ? t.album : album.title,
              artworkUrl: cleanTrackArt || fallbackAlbArt,
              highResArtworkUrl: cleanTrackHi || fallbackAlbArt,
            };
          });
          setTracks(mapped);
          setLoading(false);
          return;
        }

        // Fallback to direct iTunes lookup if needed
        const cleanId = album.id.replace(/^(itunes|deezer)-/, '');
        fetch(`https://itunes.apple.com/lookup?id=${cleanId}&entity=song`, { signal: controller.signal })
          .then((r) => r.json())
          .then((itunesData) => {
            if (!mounted) return;
            if (itunesData?.results && Array.isArray(itunesData.results)) {
              const songs = itunesData.results
                .filter((item: any) => item.wrapperType === 'track')
                .map((item: any) => {
                  const artwork = normalizeArtworkUrl(item.artworkUrl100 || album.artworkUrl);
                  const duration = item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 210;

                  return {
                    id: `itunes-${item.trackId}`,
                    title: item.trackName,
                    artist: item.artistName,
                    album: album.title,
                    durationSeconds: duration,
                    artworkUrl: artwork,
                    highResArtworkUrl: artwork,
                    releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : album.releaseDate,
                    genre: item.primaryGenreName || album.genre,
                    primarySource: 'itunes' as const,
                    playbackType: 'full' as const,
                    hasOfficialVideo: true,
                    availableSources: [
                      {
                        provider: 'itunes' as const,
                        providerTrackId: String(item.trackId),
                        streamUrl: `/api/stream/audio?title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(item.artistName || album.artist)}`,
                        quality: 'Original Master',
                        format: 'mp3' as const,
                        isFullTrack: true,
                        isDownloadable: true,
                        downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(item.artistName || album.artist)}`,
                      },
                    ],
                  };
                });
              setTracks(songs);
            }
            setLoading(false);
          })
          .catch((err) => {
            if (err?.name !== 'AbortError' && mounted) setLoading(false);
          });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && mounted) setLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [album.id]);

  const handlePlayAll = () => {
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

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="nm-btn-glass inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-neutral-300 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      {/* Album Header */}
      <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6 p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-violet-950/40 via-neutral-900/40 to-black border border-white/10 shadow-2xl">
        <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 shadow-2xl shrink-0">
          <img
            src={normalizeArtworkUrl(album.highResArtworkUrl || album.artworkUrl) || generateDistinctiveArtworkUrl(album.title, album.artist)}
            alt={album.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const fb = generateDistinctiveArtworkUrl(album.title, album.artist);
              if ((e.target as HTMLImageElement).src !== fb) {
                (e.target as HTMLImageElement).src = fb;
              }
            }}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
          <div className="flex items-center justify-center sm:justify-start gap-1.5 text-cyan-400 font-semibold text-xs uppercase tracking-wider">
            <Disc className="w-4 h-4" />
            <span>Official Album</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight truncate">
            {album.title}
          </h2>

          <p
            onClick={() => onOpenArtist && onOpenArtist(album.artist)}
            className="text-sm sm:text-base font-semibold text-violet-300 hover:underline cursor-pointer"
          >
            {album.artist}
          </p>

          <div className="flex items-center justify-center sm:justify-start gap-3 text-xs text-neutral-400">
            {album.releaseDate && <span>Released {album.releaseDate}</span>}
            <span>•</span>
            <span>{tracks.length > 0 ? tracks.length : album.totalTracks} songs</span>
            {album.genre && (
              <>
                <span>•</span>
                <span>{album.genre}</span>
              </>
            )}
          </div>

          <div className="pt-3 flex items-center justify-center sm:justify-start gap-3">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
              className="nm-keep-white nm-btn-accent flex items-center gap-2 px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-bold text-xs shadow-lg shadow-violet-900/40 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Play Album</span>
            </button>
            <button
              type="button"
              onClick={handleShuffle}
              disabled={tracks.length === 0}
              className="nm-btn-glass flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/5 disabled:opacity-40 text-neutral-300 hover:text-white font-semibold text-xs border border-white/10 cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>Shuffle</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tracks List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-2 text-xs text-neutral-400">
          <span># Title</span>
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Time</span>
          </span>
        </div>

        {loading ? (
          <SonicFetchingAnimation
            mode="songs"
            label={`Loading "${album.title}" tracklist...`}
            sublabel={album.artist}
            rowCount={5}
          />
        ) : tracks.length === 0 ? (
          <div className="text-center py-16 text-neutral-500 text-xs">
            No tracks were returned for this album.
          </div>
        ) : (
          <div className="space-y-1 sonic-enter">
            {tracks.map((track, idx) => (
              <TrackRow
                key={`${track.id}-${idx}`}
                track={track}
                index={idx}
                onPlayQueue={tracks}
                onOpenArtist={onOpenArtist}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
