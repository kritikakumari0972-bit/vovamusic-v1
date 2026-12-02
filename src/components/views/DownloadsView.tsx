import React, { useState, useEffect } from 'react';
import { 
  DownloadCloud, 
  Trash2, 
  Play, 
  HardDrive, 
  ExternalLink,
  ShieldCheck
} from 'lucide-react';
import { DownloadedItem } from '../../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { dbService } from '../../services/storage/indexedDbService';
import { usePlayer } from '../../services/player/playerContext';

export const DownloadsView: React.FC = () => {
  const { playDownloadedItem, deleteDownloadedTrack } = usePlayer();
  const [downloads, setDownloads] = useState<DownloadedItem[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'audio' | 'video'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadDownloads = async () => {
    const list = await dbService.getDownloads();
    setDownloads(list.sort((a, b) => b.downloadedAt - a.downloadedAt));
  };

  useEffect(() => {
    loadDownloads();
    const handleSync = () => {
      loadDownloads();
    };
    window.addEventListener('novamusic:downloads-changed', handleSync);
    return () => {
      window.removeEventListener('novamusic:downloads-changed', handleSync);
    };
  }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    await deleteDownloadedTrack(id);
    loadDownloads();
  };

  const handleExportDisk = (item: DownloadedItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = URL.createObjectURL(item.blob);
    const a = document.createElement('a');
    a.href = url;
    const ext = item.isVideo ? 'mp4' : item.mimeType === 'audio/mp4' ? 'm4a' : 'mp3';
    a.download = `${item.title} - ${item.artist}.${ext}`.replace(/[\/\\?%*:|"<>]/g, '_');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const filteredDownloads = downloads.filter((item) => {
    if (filterType === 'audio') return !item.isVideo;
    if (filterType === 'video') return item.isVideo;
    return true;
  });

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Top Banner with Storage Counter */}
      <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-violet-950/40 via-cyan-950/30 to-black border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <DownloadCloud className="w-6 h-6 text-cyan-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Offline Downloads</h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 max-w-xl">
            Downloaded songs and 1080p Full HD videos are stored locally on your device via browser IndexedDB. Playable anytime without an internet connection.
          </p>
        </div>

        {/* Storage Counter Box */}
        <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 shrink-0 min-w-[220px]">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-300 mb-1.5">
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-violet-400" />
              Local IndexedDB Usage
            </span>
          </div>
          <div className="text-lg font-bold text-white font-mono">
            {formatBytes(downloads.reduce((acc, d) => acc + d.fileSizeBytes, 0))}
          </div>
          <div className="text-[10px] text-neutral-400 mt-1">
            {downloads.length} offline {downloads.length === 1 ? 'file' : 'files'} saved
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              filterType === 'all'
                ? 'bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            All Downloads ({downloads.length})
          </button>
          <button
            onClick={() => setFilterType('audio')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              filterType === 'audio'
                ? 'bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            Music Tracks ({downloads.filter((d) => !d.isVideo).length})
          </button>
          <button
            onClick={() => setFilterType('video')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
              filterType === 'video'
                ? 'bg-cyan-600 text-white shadow-md'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            Full HD Videos ({downloads.filter((d) => d.isVideo).length})
          </button>
        </div>
      </div>

      {/* Downloads List */}
      <div className="space-y-2">
        {filteredDownloads.length === 0 ? (
          <div className="text-center py-20 bg-white/[0.01] rounded-3xl border border-white/5 p-8 max-w-md mx-auto space-y-3">
            <DownloadCloud className="w-12 h-12 text-neutral-600 mx-auto" />
            <h4 className="font-bold text-white text-base">No Downloaded Media</h4>
            <p className="text-xs text-neutral-400">
              You haven't saved any tracks or videos yet. Browse Home, Search, or Videos and tap the download icon on authorized tracks to listen offline!
            </p>
          </div>
        ) : (
          filteredDownloads.map((item) => (
            <div
              key={item.id}
              onClick={() => playDownloadedItem(item)}
              className="group flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 hover:border-violet-500/30 transition cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-neutral-900 shrink-0">
                  <img
                    src={getTrackArtwork(item)}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const fallback = generateDistinctiveArtworkUrl(item.title, item.artist);
                      if ((e.target as HTMLImageElement).src !== fallback) {
                        (e.target as HTMLImageElement).src = fallback;
                      }
                    }}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play className="w-5 h-5 fill-white" />
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-sm text-white truncate group-hover:text-violet-300 transition-colors">
                      {item.title}
                    </h4>
                    <span
                      className={`px-2 py-0.2 rounded-full text-[9px] font-bold border ${
                        item.isVideo
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {item.isVideo ? (item.quality || 'Official Video MP4') : 'Audio Track'}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 truncate mt-0.5">{item.artist}</p>
                  <div className="flex items-center gap-2 text-[10px] text-neutral-400 font-mono mt-1">
                    <span>{formatBytes(item.fileSizeBytes)}</span>
                    <span>•</span>
                    <span>{item.quality}</span>
                    <span>•</span>
                    <span>Saved {new Date(item.downloadedAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={(e) => handleExportDisk(item, e)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-neutral-300 hover:text-white flex items-center gap-1.5 transition"
                  title="Export file to device storage"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="hidden sm:inline">Export</span>
                </button>

                <button
                  onClick={(e) => handleDelete(item.id, e)}
                  onMouseLeave={() => {
                    if (confirmDeleteId === item.id) setConfirmDeleteId(null);
                  }}
                  className={`p-2 rounded-xl transition flex items-center gap-1 text-xs font-semibold ${
                    confirmDeleteId === item.id
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2.5'
                      : 'hover:bg-rose-500/20 text-neutral-400 hover:text-rose-400'
                  }`}
                  title={confirmDeleteId === item.id ? 'Click again to confirm delete' : 'Delete from offline storage'}
                >
                  <Trash2 className="w-4 h-4" />
                  {confirmDeleteId === item.id && <span>Confirm</span>}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Compliance / Attribution note */}
      <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 flex items-center gap-3 text-xs text-neutral-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <p>
          Offline storage complies with distributor licenses. Files are stored directly in your browser's persistent sandbox for private, offline consumption.
        </p>
      </div>
    </div>
  );
};
