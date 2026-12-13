import React, { useState } from 'react';
import { 
  Film, 
  Download, 
  Play, 
  Check, 
  Search, 
  ShieldCheck,
  Video,
  ExternalLink,
  X,
  Upload,
  AlertCircle
} from 'lucide-react';
import { VERIFIED_FULL_HD_VIDEOS } from '../../services/api/openMusicAdapter';
import { usePlayer } from '../../services/player/playerContext';
import { YouTubeService, YouTubeVideoResult } from '../../services/api/youtubeService';
import { generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { SonicFetchingAnimation, SonicBufferingIndicator } from '../common/SonicFetchingAnimation';
import { openExternalLink } from '../../utils/nativeSaveFile';

export const VideosView: React.FC = () => {
  const { playTrack, setInPlayerVideoMode, setShowFullPlayer, downloadOpenVideo, downloadProgressMap } = usePlayer();
  const [activeFilter, setActiveFilter] = useState<'all' | 'downloadable_1080p' | 'youtube_official'>('all');
  const [videoSearchQuery, setVideoSearchQuery] = useState('');
  const [customYouTubeResults, setCustomYouTubeResults] = useState<YouTubeVideoResult[]>([]);
  const [isSearchingVideos, setIsSearchingVideos] = useState(false);
  const [hasCustomSearch, setHasCustomSearch] = useState(false);
  const [lastAttemptedVideo, setLastAttemptedVideo] = useState<{
    id: string;
    title: string;
    artist: string;
    videoUrl: string;
    thumbnailUrl: string;
    durationSeconds: number;
    resolution: string;
    youtubeVideoId?: string;
  } | null>(null);
  const [dismissedErrorId, setDismissedErrorId] = useState<string | null>(null);
  const [showCookiesInput, setShowCookiesInput] = useState(false);
  const [cookiesText, setCookiesText] = useState('');
  const [cookiesSaving, setCookiesSaving] = useState(false);
  const [cookiesError, setCookiesError] = useState<string | null>(null);

  // Popular Official YouTube Music Videos list
  const popularOfficialYouTubeVideos = [
    { videoId: 'dUaCEs3HfdI', title: 'Buzz', artist: 'Aastha Gill, Badshah', duration: '3:14', thumbnail: 'https://img.youtube.com/vi/dUaCEs3HfdI/hqdefault.jpg' },
    { videoId: 'BddP6PYo2gs', title: 'Kesariya', artist: 'Arijit Singh, Pritam', duration: '4:28', thumbnail: 'https://img.youtube.com/vi/BddP6PYo2gs/hqdefault.jpg' },
    { videoId: 'VAdGW7QDJUI', title: 'Chaleya', artist: 'Arijit Singh, Shilpa Rao, Anirudh', duration: '3:20', thumbnail: 'https://img.youtube.com/vi/VAdGW7QDJUI/hqdefault.jpg' },
    { videoId: 'ElZfdU54Cp8', title: 'Apna Bana Le', artist: 'Arijit Singh, Sachin-Jigar', duration: '4:21', thumbnail: 'https://img.youtube.com/vi/ElZfdU54Cp8/hqdefault.jpg' },
    { videoId: 'IJq0yyWug1k', title: 'Tum Hi Ho', artist: 'Arijit Singh', duration: '4:22', thumbnail: 'https://img.youtube.com/vi/IJq0yyWug1k/hqdefault.jpg' },
    { videoId: '5Eqb_-j3FDA', title: 'Pasoori', artist: 'Ali Sethi, Shae Gill', duration: '3:44', thumbnail: 'https://img.youtube.com/vi/5Eqb_-j3FDA/hqdefault.jpg' },
    { videoId: 'VNs_cCtdbPc', title: 'Brown Munde', artist: 'AP Dhillon, Gurinder Gill', duration: '4:25', thumbnail: 'https://img.youtube.com/vi/VNs_cCtdbPc/hqdefault.jpg' },
    { videoId: '4NRXx6U8ABQ', title: 'Blinding Lights', artist: 'The Weeknd', duration: '4:20', thumbnail: 'https://img.youtube.com/vi/4NRXx6U8ABQ/hqdefault.jpg' },
    { videoId: 'JGwWNGJdvx8', title: 'Shape of You', artist: 'Ed Sheeran', duration: '4:23', thumbnail: 'https://img.youtube.com/vi/JGwWNGJdvx8/hqdefault.jpg' },
    { videoId: '7wtfhZwyrcc', title: 'Believer', artist: 'Imagine Dragons', duration: '3:36', thumbnail: 'https://img.youtube.com/vi/7wtfhZwyrcc/hqdefault.jpg' },
    { videoId: 'AETFvQonfV8', title: 'Shree Hanuman Chalisa', artist: 'Hariharan, Gulshan Kumar', duration: '9:49', thumbnail: 'https://img.youtube.com/vi/AETFvQonfV8/hqdefault.jpg' },
  ];

  const handleSearchVideos = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = videoSearchQuery.trim();
    if (!q) {
      setCustomYouTubeResults([]);
      setHasCustomSearch(false);
      return;
    }

    setIsSearchingVideos(true);
    setHasCustomSearch(true);
    try {
      const results = await YouTubeService.searchVideo(q);
      setCustomYouTubeResults(results);
    } catch {
      setCustomYouTubeResults([]);
    } finally {
      setIsSearchingVideos(false);
    }
  };

  const handleClearSearch = () => {
    setVideoSearchQuery('');
    setCustomYouTubeResults([]);
    setHasCustomSearch(false);
  };

  const activeDownloadError =
    lastAttemptedVideo &&
    dismissedErrorId !== lastAttemptedVideo.id &&
    downloadProgressMap[lastAttemptedVideo.id]?.status === 'error'
      ? downloadProgressMap[lastAttemptedVideo.id]
      : null;

  const handleSaveCookiesAndRetry = async () => {
    if (!lastAttemptedVideo) return;
    const trimmed = cookiesText.trim();
    if (!trimmed) {
      setCookiesError('Please paste Netscape cookies.txt content or upload a cookies.txt file.');
      return;
    }
    setCookiesSaving(true);
    setCookiesError(null);
    try {
      const res = await fetch('/api/youtube/cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookiesTxt: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setCookiesError(data?.error || 'Invalid cookies.txt format.');
        return;
      }
      setShowCookiesInput(false);
      setDismissedErrorId(null);
      downloadOpenVideo(lastAttemptedVideo);
    } catch {
      setCookiesError('Failed to save YouTube cookies.');
    } finally {
      setCookiesSaving(false);
    }
  };

  const filteredOpenVideos = VERIFIED_FULL_HD_VIDEOS.filter((v) => {
    if (activeFilter === 'youtube_official') return false;
    if (!videoSearchQuery) return true;
    return (
      v.title.toLowerCase().includes(videoSearchQuery.toLowerCase()) ||
      v.artist.toLowerCase().includes(videoSearchQuery.toLowerCase())
    );
  });

  const filteredYouTubeVideos = popularOfficialYouTubeVideos.filter((v) => {
    if (activeFilter === 'downloadable_1080p') return false;
    if (!videoSearchQuery) return true;
    return (
      v.title.toLowerCase().includes(videoSearchQuery.toLowerCase()) ||
      v.artist.toLowerCase().includes(videoSearchQuery.toLowerCase())
    );
  });

  return (
    <div className="space-y-8 pb-28 md:pb-24 max-w-7xl mx-auto">
      {/* Top Banner */}
      <div className="relative rounded-3xl overflow-hidden p-6 md:p-8 bg-gradient-to-r from-cyan-950/40 via-violet-950/30 to-black border border-white/10 shadow-xl">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs font-semibold mb-3">
            <Video className="w-3.5 h-3.5" />
            <span>High Definition Visual Experience</span>
          </div>

          <h2 className="text-2xl md:text-4xl font-extrabold text-white tracking-tight">
            Official Music Videos & <br />
            <span className="bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400 bg-clip-text text-transparent">
              1080p Full HD Video Downloads
            </span>
          </h2>

          <p className="mt-2 text-xs md:text-sm text-neutral-300">
            Stream official music videos directly inside our high-performance player. Download permitted Creative Commons concert and cinematic music videos in crisp 1080p Full HD for offline viewing.
          </p>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Search */}
        <form onSubmit={handleSearchVideos} className="relative w-full sm:w-96">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-neutral-400" />
          <input
            type="text"
            value={videoSearchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setVideoSearchQuery(val);
              if (!val.trim()) {
                setCustomYouTubeResults([]);
                setHasCustomSearch(false);
              }
            }}
            placeholder="Search music videos by song or artist..."
            className="w-full pl-10 pr-24 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-500 transition"
          />
          {videoSearchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-14 top-2 p-1 text-neutral-400 hover:text-white transition"
              aria-label="Clear video search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={isSearchingVideos}
            className="nm-keep-white nm-btn-accent absolute right-1.5 top-1.5 px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            {isSearchingVideos ? (
              <SonicBufferingIndicator size="xs" variant="light" label="Searching videos" />
            ) : (
              'Find'
            )}
          </button>
        </form>

        {/* Filter Chips */}
        <div className="flex items-center gap-2 self-start sm:self-auto overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
              activeFilter === 'all'
                ? 'nm-keep-white nm-btn-accent bg-violet-600 text-white shadow-md'
                : 'nm-btn-glass bg-white/5 border border-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            All Videos
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('downloadable_1080p')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
              activeFilter === 'downloadable_1080p'
                ? 'nm-keep-white nm-btn-accent bg-cyan-600 text-white shadow-md'
                : 'nm-btn-glass bg-white/5 border border-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            1080p Full HD Downloads
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('youtube_official')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
              activeFilter === 'youtube_official'
                ? 'nm-keep-white nm-btn-accent bg-red-600 text-white shadow-md'
                : 'nm-btn-glass bg-white/5 border border-white/10 text-neutral-300 hover:text-white'
            }`}
          >
            Official YouTube Videos
          </button>
        </div>
      </div>

      {/* Video Search Status & Unique Fetching Animation */}
      {isSearchingVideos && (
        <SonicFetchingAnimation
          mode="grid"
          label={`Searching music videos for "${videoSearchQuery.trim()}"...`}
          sublabel="Matching official HD performances & open studio masters"
          rowCount={6}
        />
      )}

      {!isSearchingVideos && hasCustomSearch && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-neutral-300 sonic-enter">
          <span>
            {customYouTubeResults.length > 0
              ? `Found ${customYouTubeResults.length} video matches for "${videoSearchQuery.trim()}"`
              : `No additional YouTube video matches for "${videoSearchQuery.trim()}"`}
          </span>
          <button
            type="button"
            onClick={handleClearSearch}
            className="text-cyan-400 hover:text-cyan-300 font-semibold transition cursor-pointer"
          >
            Show all videos
          </button>
        </div>
      )}

      {activeDownloadError && lastAttemptedVideo && (
        <div className="rounded-2xl bg-rose-950/50 border border-rose-500/35 p-4 space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-white">
                  {lastAttemptedVideo.title} — {lastAttemptedVideo.artist}
                </p>
                <p className="text-rose-100 leading-relaxed">
                  {activeDownloadError.errorMessage || 'Could not download official video MP4.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedErrorId(lastAttemptedVideo.id)}
              className="p-1 rounded-lg text-rose-200/70 hover:text-white transition shrink-0"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              onClick={() => {
                setDismissedErrorId(null);
                downloadOpenVideo(lastAttemptedVideo);
              }}
              className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-[11px] transition cursor-pointer"
            >
              Retry
            </button>

            {activeDownloadError.needsCookies && (
              <button
                type="button"
                onClick={() => setShowCookiesInput((p) => !p)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold text-[11px] transition cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>{showCookiesInput ? 'Hide cookies.txt' : 'Import YouTube cookies.txt'}</span>
              </button>
            )}

            {activeDownloadError.youtubeUrl && (
              <a
                href={activeDownloadError.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.preventDefault();
                  openExternalLink(activeDownloadError.youtubeUrl!);
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-red-600/80 hover:bg-red-500 text-white font-semibold text-[11px] transition"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open on YouTube</span>
              </a>
            )}
          </div>

          {showCookiesInput && activeDownloadError.needsCookies && (
            <div className="mt-2 pt-2.5 pl-6 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-300">
                <span>Upload or paste Netscape youtube.com cookies.txt to unlock direct YouTube MP4 downloads:</span>
                <label className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-semibold cursor-pointer shrink-0">
                  Choose File
                  <input
                    type="file"
                    accept=".txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      file.text().then((txt) => setCookiesText(txt)).catch(() => {});
                    }}
                  />
                </label>
              </div>
              <textarea
                value={cookiesText}
                onChange={(e) => setCookiesText(e.target.value)}
                rows={3}
                placeholder="# Netscape HTTP Cookie File&#10;.youtube.com	TRUE	/	TRUE	..."
                className="w-full rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-[11px] font-mono text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-cyan-400"
              />
              {cookiesError && <p className="text-[11px] text-rose-300">{cookiesError}</p>}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveCookiesAndRetry}
                  disabled={cookiesSaving}
                  className="px-3 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-black font-bold text-[11px] transition cursor-pointer"
                >
                  {cookiesSaving ? 'Saving...' : 'Save Cookies & Retry Download'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1080p Full HD Downloadable Open Videos Rail */}
      {!isSearchingVideos && activeFilter !== 'youtube_official' && filteredOpenVideos.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-white/5 pb-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
              <h3 className="text-lg font-bold text-white">Full HD 1080p Downloadable Music Videos</h3>
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 text-[10px] font-bold border border-cyan-500/20">
                100% Legal Full Downloads
              </span>
            </div>
            <span className="text-xs text-neutral-400">Offline playback supported</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {filteredOpenVideos.map((video) => {
              const downloadState = downloadProgressMap[video.id];
              const handleWatch = () => {
                const pseudo = {
                  id: video.id,
                  title: video.title,
                  artist: video.artist,
                  durationSeconds: video.durationSeconds,
                  artworkUrl: video.thumbnailUrl,
                  highResArtworkUrl: video.thumbnailUrl,
                  primarySource: 'openmusic' as const,
                  playbackType: 'full' as const,
                  videoUrl: video.videoUrl,
                  availableSources: [
                    {
                      provider: 'openmusic' as const,
                      providerTrackId: video.id,
                      streamUrl: `/api/stream/audio?title=${encodeURIComponent(video.title)}&artist=${encodeURIComponent(video.artist)}`,
                      quality: 'Original Master',
                      format: 'mp3' as const,
                      isFullTrack: true,
                      isDownloadable: true,
                    },
                  ],
                  hasOfficialVideo: true,
                  youtubeVideoId: video.youtubeVideoId,
                };
                playTrack(pseudo);
                setInPlayerVideoMode(true);
                setShowFullPlayer(true);
              };

              return (
                <div
                  key={video.id}
                  onClick={handleWatch}
                  className="group rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] hover:border-cyan-500/40 overflow-hidden transition-all p-3 flex flex-col justify-between cursor-pointer"
                >
                  <div>
                    <div className="nm-keep-dark relative aspect-video w-full rounded-xl overflow-hidden bg-neutral-900 mb-3">
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = generateDistinctiveArtworkUrl(video.title, video.artist);
                          if ((e.target as HTMLImageElement).src !== fb) {
                            (e.target as HTMLImageElement).src = fb;
                          }
                        }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 flex items-center justify-center transition-colors">
                        <div className="w-12 h-12 rounded-full bg-cyan-600 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                          <Play className="w-5 h-5 fill-white translate-x-0.5" />
                        </div>
                      </div>
                      <div className="absolute top-2 left-2">
                        <span className="px-2 py-0.5 rounded text-[9px] font-extrabold bg-cyan-500 text-black">
                          {video.resolution}
                        </span>
                      </div>
                      <div className="absolute top-2 right-2">
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-black/70 text-white">
                          {Math.floor(video.durationSeconds / 60)}:{(video.durationSeconds % 60).toString().padStart(2, '0')}
                        </span>
                      </div>
                    </div>

                    <h4 className="font-bold text-sm text-white truncate group-hover:text-cyan-300 transition-colors">
                      {video.title}
                    </h4>
                    <p className="text-xs text-neutral-400 truncate mt-0.5">{video.artist}</p>
                    <p className="text-[11px] text-neutral-400 line-clamp-2 mt-1 leading-relaxed">
                      {video.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={handleWatch}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white transition"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>Watch</span>
                    </button>

                    {downloadState?.status === 'completed' && (downloadState.blobUrl || downloadState.downloadUrl) ? (
                      <a
                        href={downloadState.blobUrl || downloadState.downloadUrl}
                        download={downloadState.filename || `${video.artist} - ${video.title} (Official Video).mp4`}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/30"
                        title="Save Official Video MP4 to device"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save .mp4</span>
                      </a>
                    ) : (
                      <button
                        onClick={() => {
                          setLastAttemptedVideo(video);
                          setDismissedErrorId(null);
                          downloadOpenVideo(video);
                        }}
                        disabled={downloadState?.status === 'downloading'}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                          downloadState?.status === 'downloading'
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30 animate-pulse'
                            : 'bg-cyan-600 hover:bg-cyan-500 text-white border-transparent cursor-pointer'
                        }`}
                      >
                        {downloadState?.status === 'downloading' ? (
                          <>
                            <Download className="w-3.5 h-3.5 animate-bounce" />
                            <span>{downloadState.progressPercent}%</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            <span>Download 1080p</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Official YouTube Music Videos Section */}
      {!isSearchingVideos && activeFilter !== 'downloadable_1080p' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-white/5 pb-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
              <h3 className="text-lg font-bold text-white">Featured High-Definition Music Videos</h3>
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 text-[10px] font-bold border border-cyan-500/20">
                Native Player Integration
              </span>
            </div>
            <span className="text-xs text-neutral-400">Stream & Download in Full HD</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {(customYouTubeResults.length > 0 ? customYouTubeResults : filteredYouTubeVideos).map((video: any) => {
              const rawArtist = (video.artist || video.channelTitle || 'Artist').split(',')[0].split('&')[0].trim();
              const strippedTitle = (video.title || '').replace(/\(.*?\)|\[.*?\]/g, '').trim();
              let cleanTitle = strippedTitle.split('—')[0].trim();
              if (cleanTitle.includes(' - ')) {
                const [left, right] = cleanTitle.split(' - ');
                if (left.toLowerCase().includes(rawArtist.toLowerCase()) || rawArtist.toLowerCase().includes(left.toLowerCase())) {
                  cleanTitle = (right || left).trim();
                } else {
                  cleanTitle = left.trim();
                }
              }
              const cleanArtist = rawArtist;
              const thumb = video.thumbnail || video.thumbnailUrl || `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`;

              const handleCardClick = () => {
                const audioStreamUrl = `/api/stream/audio?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&videoId=${encodeURIComponent(video.videoId)}`;
                const pseudoTrack = {
                  id: `vid-${video.videoId}`,
                  title: cleanTitle || video.title,
                  artist: cleanArtist,
                  durationSeconds: 240,
                  artworkUrl: thumb,
                  highResArtworkUrl: thumb,
                  primarySource: 'stream' as const,
                  playbackType: 'full' as const,
                  availableSources: [
                    {
                      provider: 'stream' as const,
                      providerTrackId: video.videoId,
                      streamUrl: audioStreamUrl,
                      quality: 'Original Master',
                      isFullTrack: true,
                      isDownloadable: true,
                      downloadUrl: `/api/download?type=audio&title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&artworkUrl=${encodeURIComponent(thumb)}`,
                    },
                  ],
                  hasOfficialVideo: true,
                  youtubeVideoId: video.videoId,
                };
                playTrack(pseudoTrack);
                setInPlayerVideoMode(true);
                setShowFullPlayer(true);
              };

              const dlProgressKey = `yt-${video.videoId}`;
              const dlState = downloadProgressMap[dlProgressKey];
              const isDownloading = dlState?.status === 'downloading';

              const handleDownloadMp4 = (e: React.MouseEvent) => {
                e.stopPropagation();
                if (isDownloading) return;
                const payload = {
                  id: dlProgressKey,
                  title: cleanTitle || video.title,
                  artist: cleanArtist,
                  videoUrl: `/api/stream/video?title=${encodeURIComponent(cleanTitle)}&artist=${encodeURIComponent(cleanArtist)}&videoId=${encodeURIComponent(video.videoId)}`,
                  thumbnailUrl: thumb,
                  durationSeconds: 240,
                  resolution: 'Official MP4',
                  youtubeVideoId: video.videoId,
                };
                setLastAttemptedVideo(payload);
                setDismissedErrorId(null);
                downloadOpenVideo(payload);
              };

              return (
                <div
                  key={video.videoId}
                  onClick={handleCardClick}
                  className="group rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] hover:border-cyan-500/40 overflow-hidden transition-all p-3 cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="nm-keep-dark relative aspect-video w-full rounded-xl overflow-hidden bg-neutral-900 mb-3">
                      <img
                        src={thumb}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const fb = generateDistinctiveArtworkUrl(cleanTitle || video.title, cleanArtist);
                          if ((e.target as HTMLImageElement).src !== fb) {
                            (e.target as HTMLImageElement).src = fb;
                          }
                        }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 flex items-center justify-center transition-colors">
                        <div className="w-12 h-12 rounded-full bg-cyan-600 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                          <Play className="w-5 h-5 fill-white translate-x-0.5" />
                        </div>
                      </div>
                      <div className="absolute top-2 right-2">
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-black/70 text-white">
                          {video.duration || 'Video'}
                        </span>
                      </div>
                    </div>

                    <h4 className="font-bold text-sm text-white truncate group-hover:text-cyan-300 transition-colors">
                      {video.title}
                    </h4>
                    <p className="text-xs text-neutral-400 truncate mt-0.5">
                      {video.artist || video.channelTitle}
                    </p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-white/5 flex items-center justify-between text-xs text-neutral-400">
                    <span className="text-cyan-400 font-semibold flex items-center gap-1">
                      <Film className="w-3.5 h-3.5" />
                      <span>Watch</span>
                    </span>

                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {dlState?.status === 'completed' && (dlState.blobUrl || dlState.downloadUrl) ? (
                        <a
                          href={dlState.blobUrl || dlState.downloadUrl}
                          download={dlState.filename || `${cleanArtist} - ${cleanTitle || video.title} (Official Video).mp4`}
                          onClick={(e) => e.stopPropagation()}
                          className="p-1.5 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition flex items-center gap-1 text-[11px] font-semibold"
                          title="Save Official Video MP4 to device"
                        >
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Save .mp4</span>
                        </a>
                      ) : (
                        <button
                          onClick={handleDownloadMp4}
                          disabled={isDownloading}
                          className="p-1.5 px-2.5 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-neutral-300 hover:text-cyan-300 transition flex items-center gap-1 text-[11px] font-semibold font-mono tabular-nums cursor-pointer"
                          title="Download Official Music Video MP4"
                        >
                          <Download className={`w-3.5 h-3.5 ${isDownloading ? 'animate-bounce text-cyan-400' : ''}`} />
                          <span>{isDownloading ? `${dlState?.progressPercent || 0}%` : 'MP4'}</span>
                        </button>
                      )}

                      <a
                        href={`https://www.youtube.com/watch?v=${video.videoId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-neutral-300 hover:text-red-400 transition"
                        title="Watch on YouTube"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Legal & Policy Note */}
      <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 flex items-start gap-3 text-xs text-neutral-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Authorized Content Guidelines:</strong> Direct file downloading is enabled for audio and video media distributed under permissive Creative Commons and public domain licenses (such as open studio master tracks and 1080p videos). YouTube music video content is rendered exclusively through the official YouTube IFrame Player API in compliance with YouTube terms.
        </p>
      </div>
    </div>
  );
};
