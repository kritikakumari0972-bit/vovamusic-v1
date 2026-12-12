import React, { useState, useEffect, useMemo } from 'react';
import {
  DownloadCloud,
  Trash2,
  Play,
  HardDrive,
  ExternalLink,
  ShieldCheck,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  Folder,
} from 'lucide-react';
import { DownloadedItem } from '../../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { dbService } from '../../services/storage/indexedDbService';
import { computeBlobSha256 } from '../../services/storage/localLibraryService';
import { usePlayer } from '../../services/player/playerContext';

export const DownloadsView: React.FC = () => {
  const {
    playDownloadedItem,
    deleteDownloadedTrack,
    downloadProgressMap,
    cancelDownload,
  } = usePlayer();
  const [downloads, setDownloads] = useState<DownloadedItem[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'audio' | 'video'>('all');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [verifyStatusMap, setVerifyStatusMap] = useState<Record<string, 'verified' | 'mismatch' | 'unhashed'>>({});

  const loadDownloads = async () => {
    const list = await dbService.getDownloads();
    setDownloads(list.sort((a, b) => b.downloadedAt - a.downloadedAt));
  };

  useEffect(() => {
    loadDownloads();
    const handleSync = () => loadDownloads();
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

  const handleVerifyIntegrity = async (item: DownloadedItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!item.sha256) {
      setVerifyStatusMap((prev) => ({ ...prev, [item.id]: 'unhashed' }));
      return;
    }
    const actual = await computeBlobSha256(item.blob);
    setVerifyStatusMap((prev) => ({
      ...prev,
      [item.id]: actual && actual === item.sha256 ? 'verified' : 'mismatch',
    }));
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
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const activeTransfers = useMemo(
    () =>
      Object.entries(downloadProgressMap).filter(
        ([, prog]) => prog.status === 'downloading' || prog.status === 'error'
      ),
    [downloadProgressMap]
  );

  const folders = useMemo(() => {
    const s = new Set<string>();
    downloads.forEach((d) => {
      if (d.folderName?.trim()) s.add(d.folderName.trim());
    });
    return Array.from(s).sort();
  }, [downloads]);

  const filteredDownloads = downloads.filter((item) => {
    if (filterType === 'audio' && item.isVideo) return false;
    if (filterType === 'video' && !item.isVideo) return false;
    if (folderFilter !== 'ALL' && (item.folderName || '') !== folderFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6 pb-28 md:pb-24 max-w-6xl mx-auto">
      {/* Top Banner with Storage Counter */}
      <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-violet-950/40 via-cyan-950/30 to-black border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-xl">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <DownloadCloud className="w-6 h-6 text-cyan-400" />
            <h2 className="text-2xl font-extrabold text-white tracking-tight">Smart Offline Downloads</h2>
          </div>
          <p className="text-xs sm:text-sm text-neutral-300 max-w-xl">
            Downloaded songs and videos are saved locally via IndexedDB with SHA-256 integrity checksums and one-click export.
          </p>
        </div>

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

      {/* Active / Failed Transfers */}
      {activeTransfers.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
            Active &amp; Recent Transfers
          </h3>
          {activeTransfers.map(([key, prog]) => (
            <div
              key={key}
              className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white truncate">
                    {prog.filename || prog.trackId}
                  </span>
                  <span className="font-mono text-cyan-300">
                    {prog.status === 'error' ? 'Failed' : `${prog.progressPercent}%`}
                  </span>
                </div>
                {prog.status === 'downloading' ? (
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all"
                      style={{ width: `${prog.progressPercent}%` }}
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-rose-300">{prog.errorMessage || 'Download interrupted'}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => cancelDownload(key)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 flex items-center gap-1 cursor-pointer shrink-0"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>{prog.status === 'error' ? 'Dismiss' : 'Cancel'}</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              filterType === 'all'
                ? 'nm-keep-white bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            All ({downloads.length})
          </button>
          <button
            onClick={() => setFilterType('audio')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              filterType === 'audio'
                ? 'nm-keep-white bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            Music ({downloads.filter((d) => !d.isVideo).length})
          </button>
          <button
            onClick={() => setFilterType('video')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              filterType === 'video'
                ? 'nm-keep-white bg-cyan-600 text-white shadow-md'
                : 'bg-white/5 text-neutral-400 hover:text-white'
            }`}
          >
            Videos ({downloads.filter((d) => d.isVideo).length})
          </button>

          {folders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setFolderFilter(folderFilter === folder ? 'ALL' : folder)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                folderFilter === folder
                  ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                  : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              <Folder className="w-3 h-3" />
              <span>{folder}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Downloads List */}
      <div className="space-y-2">
        {filteredDownloads.length === 0 ? (
          <div className="text-center py-20 bg-white/[0.01] rounded-3xl border border-white/5 p-8 max-w-md mx-auto space-y-3">
            <DownloadCloud className="w-12 h-12 text-neutral-600 mx-auto" />
            <h4 className="font-bold text-white text-base">No Downloaded Media</h4>
            <p className="text-xs text-neutral-400">
              You haven&apos;t saved any tracks or videos yet. Tap the download icon on authorized tracks to listen offline.
            </p>
          </div>
        ) : (
          filteredDownloads.map((item) => {
            const vStatus = verifyStatusMap[item.id];
            return (
              <div
                key={item.id}
                onClick={() => playDownloadedItem(item)}
                className="group flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 hover:border-violet-500/30 transition cursor-pointer"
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
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-sm text-white truncate group-hover:text-violet-300 transition-colors">
                        {item.title}
                      </h4>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                          item.isVideo
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {item.isVideo ? item.quality || 'Official Video MP4' : 'Audio Track'}
                      </span>
                      {item.sha256 && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 text-[9px] font-mono text-emerald-300"
                          title={`SHA-256: ${item.sha256}`}
                        >
                          <ShieldCheck className="w-3 h-3" /> SHA-256
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-400 truncate mt-0.5">{item.artist}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-neutral-400 font-mono mt-1">
                      <span>{formatBytes(item.fileSizeBytes)}</span>
                      <span>•</span>
                      <span>{item.quality}</span>
                      <span>•</span>
                      <span>Saved {new Date(item.downloadedAt).toLocaleDateString()}</span>
                      {vStatus === 'verified' && (
                        <span className="text-emerald-300 flex items-center gap-0.5">
                          • <CheckCircle2 className="w-3 h-3" /> Checksum Verified
                        </span>
                      )}
                      {vStatus === 'mismatch' && (
                        <span className="text-rose-400 flex items-center gap-0.5">
                          • <AlertTriangle className="w-3 h-3" /> Integrity Mismatch
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {item.sha256 && (
                    <button
                      type="button"
                      onClick={(e) => handleVerifyIntegrity(item, e)}
                      className="nm-btn-glass px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                      title="Recompute SHA-256 checksum on stored Blob"
                    >
                      Verify
                    </button>
                  )}

                  <button
                    onClick={(e) => handleExportDisk(item, e)}
                    className="nm-btn-glass px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-neutral-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer"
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
                    className={`p-2 rounded-xl transition flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                      confirmDeleteId === item.id
                        ? 'nm-btn-danger bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2.5'
                        : 'nm-btn-transport border border-white/8 hover:bg-rose-500/20 text-neutral-400 hover:text-rose-400'
                    }`}
                    title={confirmDeleteId === item.id ? 'Click again to confirm delete' : 'Delete from offline storage'}
                  >
                    <Trash2 className="w-4 h-4" />
                    {confirmDeleteId === item.id && <span>Confirm</span>}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Compliance note */}
      <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 flex items-center gap-3 text-xs text-neutral-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <p>
          Offline storage complies with distributor licenses. Files and SHA-256 verification checksums remain locally inside your browser&apos;s sandbox.
        </p>
      </div>
    </div>
  );
};
