import React, { useRef, useState } from 'react';
import { X, Disc3, ShieldCheck, Upload, RefreshCw, Info, Check } from 'lucide-react';
import { Track, PlaybackSource } from '../../types/music';
import { buildHonestStreamAudioSpecs } from '../../services/audio/audioFormatInspector';
import { dbService } from '../../services/storage/indexedDbService';
import { getTrackArtwork, generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';

interface TrackAudioSpecsModalProps {
  track: Track;
  activeSource: PlaybackSource | null;
  onClose: () => void;
  onArtworkUpdated?: (newArtworkUrl: string) => void;
}

export const TrackAudioSpecsModal: React.FC<TrackAudioSpecsModalProps> = ({
  track,
  activeSource,
  onClose,
  onArtworkUpdated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const specs =
    track.audioSpecs ||
    buildHonestStreamAudioSpecs({
      formatHint: activeSource?.format,
      qualityLabel: activeSource?.quality,
      durationSeconds: track.durationSeconds,
      fileSizeBytes: activeSource?.fileSizeBytes,
    });
  const artwork = getTrackArtwork(track);

  const handleUploadArtwork = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      await dbService.saveTrackMetadataOverride(track.id, {
        customArtworkUrl: dataUrl,
        artworkUrl: dataUrl,
      });
      if (track.isLocalFile) {
        const rec = await dbService.getLocalTrackById(track.id);
        if (rec) {
          await dbService.saveLocalTrack({
            ...rec,
            track: {
              ...rec.track,
              customArtworkUrl: dataUrl,
              artworkUrl: dataUrl,
            },
          });
        }
      }
      setStatusMessage('Custom artwork applied and cached.');
      window.dispatchEvent(
        new CustomEvent('novamusic:artwork-updated', {
          detail: { trackId: track.id, artworkUrl: dataUrl },
        })
      );
      onArtworkUpdated?.(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleRefreshArtwork = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setStatusMessage(null);
    try {
      const q = `${track.title} ${track.artist}`.trim();
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=4`);
      if (res.ok) {
        const data = await res.json();
        const best = (data?.tracks || []).find((t: Track) => t.highResArtworkUrl || t.artworkUrl);
        const refreshedUrl = best?.highResArtworkUrl || best?.artworkUrl;
        if (refreshedUrl) {
          await dbService.saveTrackMetadataOverride(track.id, {
            artworkUrl: refreshedUrl,
            highResArtworkUrl: refreshedUrl,
          });
          setStatusMessage('Refreshed high-resolution artwork from catalog.');
          window.dispatchEvent(
            new CustomEvent('novamusic:artwork-updated', {
              detail: { trackId: track.id, artworkUrl: refreshedUrl },
            })
          );
          onArtworkUpdated?.(refreshedUrl);
          setRefreshing(false);
          return;
        }
      }
      const generated = generateDistinctiveArtworkUrl(track.title, track.artist);
      await dbService.saveTrackMetadataOverride(track.id, { artworkUrl: generated });
      setStatusMessage('Generated clean crisp fallback artwork.');
      window.dispatchEvent(
        new CustomEvent('novamusic:artwork-updated', {
          detail: { trackId: track.id, artworkUrl: generated },
        })
      );
      onArtworkUpdated?.(generated);
    } catch {
      setStatusMessage('Could not refresh artwork right now.');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Audio details and technical specifications"
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-[#0c0e1c] border border-white/15 p-5 sm:p-6 shadow-2xl space-y-5 text-white max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={artwork}
              alt={track.title}
              className="w-16 h-16 rounded-2xl object-cover bg-neutral-900 border border-white/10 shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">{track.title}</h3>
              <p className="text-xs text-slate-300 truncate">{track.artist}</p>
              {track.album && <p className="text-[11px] text-slate-400 truncate mt-0.5">{track.album}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition"
            aria-label="Close song specifications"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Artwork Controls */}
        <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Disc3 className="w-3.5 h-3.5 text-cyan-300" />
              Album Artwork Manager
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshArtwork}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-cyan-200 border border-white/10 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-semibold text-cyan-200 border border-cyan-400/30 transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Custom Cover
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadArtwork}
              />
            </div>
          </div>
          {statusMessage && (
            <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              {statusMessage}
            </p>
          )}
        </div>

        {/* Honest Audio Format & Codec Specifications */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-violet-300" />
              Verified Audio Technical Specs
            </h4>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                specs.isLossless
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  : 'bg-slate-800 text-slate-300 border border-white/10'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              {specs.isLossless ? 'Lossless Container Verified' : 'Compressed Stream / File'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">Format</div>
              <div className="text-sm font-bold font-mono text-white mt-0.5">
                {(specs.format || 'unknown').toUpperCase()}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">Codec</div>
              <div className="text-xs font-semibold text-white mt-0.5 truncate" title={specs.codec}>
                {specs.codec}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">Bitrate</div>
              <div className="text-sm font-bold font-mono text-cyan-300 mt-0.5">
                {specs.bitrateKbps ? `${specs.bitrateKbps} kbps` : 'N/A'}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">Sample Rate</div>
              <div className="text-sm font-bold font-mono text-white mt-0.5">
                {specs.sampleRateHz ? `${(specs.sampleRateHz / 1000).toFixed(1)} kHz` : 'Unknown'}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">Bit Depth & Channels</div>
              <div className="text-xs font-semibold font-mono text-white mt-0.5">
                {specs.bitDepth ? `${specs.bitDepth}-bit · ` : ''}
                {specs.channels === 1 ? 'Mono (1ch)' : 'Stereo (2ch)'}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
              <div className="text-[10px] text-slate-400">File Size</div>
              <div className="text-xs font-semibold font-mono text-white mt-0.5">
                {specs.fileSizeBytes
                  ? `${(specs.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                  : 'Streamed chunks'}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
            NovaMusic inspects container headers (FLAC, WAV, AIFF, OGG/Opus, MP4/M4A, MP3 ID3) directly and never labels compressed AAC/MP3 streams as Hi-Res lossless.
          </p>
        </div>
      </div>
    </div>
  );
};
