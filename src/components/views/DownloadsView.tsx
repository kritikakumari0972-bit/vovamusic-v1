import React, { useState, useEffect, useMemo } from 'react';
import {
  DownloadCloud,
  Trash2,
  Play,
  HardDrive,
  ExternalLink,
  ShieldCheck,
  XCircle,
  Compass,
  Folder,
} from 'lucide-react';
import { DownloadedItem } from '../../types/music';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';
import { dbService } from '../../services/storage/indexedDbService';
import { computeBlobSha256 } from '../../services/storage/localLibraryService';
import { usePlayer } from '../../services/player/playerContext';
import { saveBlobToDevice } from '../../utils/nativeSaveFile';
import { ActiveNavTab } from '../layout/Sidebar';

interface DownloadsViewProps {
  onNavigate?: (tab: ActiveNavTab) => void;
}

export const DownloadsView: React.FC<DownloadsViewProps> = ({ onNavigate }) => {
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
    const ext = item.isVideo ? 'mp4' : item.mimeType === 'audio/mp4' ? 'm4a' : 'mp3';
    const filename = `${item.title} - ${item.artist}.${ext}`.replace(/[\/\\?%*:|"<>]/g, '_');
    void saveBlobToDevice(item.blob, filename, item.mimeType);
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const totalBytes = useMemo(
    () => downloads.reduce((acc, d) => acc + d.fileSizeBytes, 0),
    [downloads]
  );

  const audioCount = useMemo(() => downloads.filter((d) => !d.isVideo).length, [downloads]);
  const videoCount = useMemo(() => downloads.filter((d) => d.isVideo).length, [downloads]);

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
    <div className="space-y-6 pb-10 max-w-6xl mx-auto">
      {/* Header + Inline Storage Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Downloads</h1>
          <p className="text-sm text-neutral-400">
            Saved songs and videos ready for offline playback.
          </p>
        </div>

        <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] self-start sm:self-auto shrink-0">
          <HardDrive className="w-4 h-4 text-neutral-400 shrink-0" />
          <div className="flex items-baseline gap-2 text-xs">
            <span className="text-neutral-400">Offline storage</span>
            <span className="text-sm font-bold text-white tabular-nums">{formatBytes(totalBytes)}</span>
            <span className="text-neutral-500 tabular-nums">
              · {downloads.length} {downloads.length === 1 ? 'file' : 'files'}
            </span>
          </div>
        </div>
      </div>

      {/* Active / Failed Transfers */}
      {activeTransfers.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-white">Transfers</h2>
          <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
            {activeTransfers.map(([key, prog]) => (
              <div key={key} className="px-4 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-white truncate">
                      {prog.filename || prog.trackId}
                    </span>
                    <span className={`tabular-nums shrink-0 ${prog.status === 'error' ? 'text-rose-400' : 'text-neutral-300'}`}>
                      {prog.status === 'error' ? 'Failed' : `${prog.progressPercent}%`}
                    </span>
                  </div>
                  {prog.status === 'downloading' ? (
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${prog.progressPercent}%`,
                          backgroundColor: 'var(--nm-accent-primary)',
                        }}
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-rose-400">{prog.errorMessage || 'Download interrupted.'}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => cancelDownload(key)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-white/6 hover:bg-rose-500/15 text-xs font-semibold text-neutral-300 hover:text-rose-400 transition cursor-pointer shrink-0"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{prog.status === 'error' ? 'Dismiss' : 'Cancel'}</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      {(downloads.length > 0 || filterType !== 'all' || folderFilter !== 'ALL') && (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
            {[
              { id: 'all' as const, label: 'All', count: downloads.length },
              { id: 'audio' as const, label: 'Music', count: audioCount },
              { id: 'video' as const, label: 'Videos', count: videoCount },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  filterType === tab.id ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {tab.label} <span className="opacity-70 ml-0.5">{tab.count}</span>
              </button>
            ))}
          </div>

          {folders.length > 0 && (
            <div className="nm-segmented inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full scrollbar-none">
              <button
                type="button"
                onClick={() => setFolderFilter('ALL')}
                className={`px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  folderFilter === 'ALL' ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                }`}
              >
                All folders
              </button>
              {folders.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setFolderFilter(folderFilter === folder ? 'ALL' : folder)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-[9px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    folderFilter === folder ? 'nm-segmented-active' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <Folder className="w-3 h-3" />
                  <span>{folder}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Downloads List */}
      {filteredDownloads.length === 0 ? (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] py-20 px-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-[var(--nm-border)] flex items-center justify-center mx-auto text-neutral-300">
            <DownloadCloud className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-bold text-white">
              {downloads.length === 0 ? 'No downloads yet' : 'No matching downloads'}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
              {downloads.length === 0
                ? 'Tap the download icon on any available song or video to listen offline.'
                : 'Try switching the filter to see your other saved files.'}
            </p>
          </div>
          {downloads.length === 0 && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="nm-btn-cta inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-full bg-[var(--nm-cta-bg)] text-[var(--nm-cta-text)] text-xs font-bold cursor-pointer"
            >
              <Compass className="w-4 h-4" />
              <span>Explore Music</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-[var(--nm-surface-card)] border border-[var(--nm-border)] divide-y divide-white/[0.06] overflow-hidden">
          {filteredDownloads.map((item) => {
            const vStatus = verifyStatusMap[item.id];
            const mediaLabel = item.isVideo ? item.quality || 'Video' : 'Audio';
            const metaParts = [
              item.artist,
              mediaLabel,
              formatBytes(item.fileSizeBytes),
              `Saved ${new Date(item.downloadedAt).toLocaleDateString()}`,
            ].filter(Boolean);

            return (
              <div
                key={item.id}
                onClick={() => playDownloadedItem(item)}
                className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="nm-keep-dark relative w-12 h-12 rounded-xl overflow-hidden bg-neutral-900 shrink-0">
                    <img
                      key={`dl-${item.id}-${getTrackArtwork(item)}`}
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
                    <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-4 h-4 text-white fill-white" />
                    </div>
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-sm font-semibold text-white truncate">{item.title}</h3>
                    <p className="text-xs text-neutral-400 tabular-nums truncate">
                      {metaParts.join(' · ')}
                      {vStatus === 'verified' && (
                        <span className="text-emerald-400 font-medium"> · Verified</span>
                      )}
                      {vStatus === 'mismatch' && (
                        <span className="text-rose-400 font-medium"> · Mismatch</span>
                      )}
                      {vStatus === 'unhashed' && (
                        <span className="text-neutral-500"> · No checksum</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {item.sha256 && (
                    <button
                      type="button"
                      onClick={(e) => handleVerifyIntegrity(item, e)}
                      className="px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                      title="Verify stored file integrity"
                    >
                      Verify
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => handleExportDisk(item, e)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-white/6 hover:bg-white/12 text-xs font-medium text-neutral-200 hover:text-white transition cursor-pointer"
                    title="Export file to device"
                    aria-label={`Export ${item.title}`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Export</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => handleDelete(item.id, e)}
                    onMouseLeave={() => {
                      if (confirmDeleteId === item.id) setConfirmDeleteId(null);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl text-xs font-semibold transition cursor-pointer ${
                      confirmDeleteId === item.id
                        ? 'px-3 bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        : 'w-9 text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10'
                    }`}
                    title={confirmDeleteId === item.id ? 'Click again to delete' : 'Remove download'}
                    aria-label={confirmDeleteId === item.id ? `Confirm delete ${item.title}` : `Remove ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                    {confirmDeleteId === item.id && <span>Confirm</span>}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quiet Privacy Line */}
      <p className="text-xs text-neutral-500 flex items-center gap-2">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Saved files remain privately on this device.</span>
      </p>
    </div>
  );
};
