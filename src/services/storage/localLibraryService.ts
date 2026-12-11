import { Track } from '../../types/music';
import { inspectAudioFile, ParsedAudioSpecs } from '../audio/audioFormatInspector';
import { dbService, LocalTrackRecord } from './indexedDbService';
import { generateDistinctiveArtworkUrl } from '../../utils/artworkHelper';

export async function computeBlobSha256(blob: Blob): Promise<string> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const bytes = Array.from(new Uint8Array(digest));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

function probeMediaDurationSeconds(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      resolve(0);
      return;
    }
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    let settled = false;
    const done = (dur: number) => {
      if (settled) return;
      settled = true;
      try {
        URL.revokeObjectURL(url);
      } catch {}
      resolve(Number.isFinite(dur) && dur > 0 ? Math.round(dur) : 0);
    };
    const timer = setTimeout(() => done(0), 2500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      clearTimeout(timer);
      done(audio.duration || 0);
    };
    audio.onerror = () => {
      clearTimeout(timer);
      done(0);
    };
    audio.src = url;
  });
}

function inferTitleAndArtistFromFilename(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 1 && dashIdx < base.length - 4) {
    return {
      artist: base.slice(0, dashIdx).trim(),
      title: base.slice(dashIdx + 3).trim(),
    };
  }
  return {
    title: base || 'Local Audio Track',
    artist: 'Local Library',
  };
}

export interface ImportedLocalResult {
  imported: Track[];
  skipped: { fileName: string; reason: string }[];
}

export async function importLocalAudioFiles(fileList: FileList | File[]): Promise<ImportedLocalResult> {
  const files = Array.from(fileList || []);
  const imported: Track[] = [];
  const skipped: { fileName: string; reason: string }[] = [];

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const isAudioMime =
      file.type.startsWith('audio/') ||
      ['mp3', 'aac', 'm4a', 'flac', 'wav', 'ogg', 'opus', 'alac', 'wma', 'aiff', 'aif', 'webm'].includes(ext);

    if (!isAudioMime) {
      skipped.push({ fileName: file.name, reason: 'Unsupported non-audio file format' });
      continue;
    }

    if (file.size < 512) {
      skipped.push({ fileName: file.name, reason: 'File too small or empty' });
      continue;
    }

    const specs: ParsedAudioSpecs = await inspectAudioFile(file, file.name);
    const probedDuration = specs.durationSeconds || (await probeMediaDurationSeconds(file));
    const sha256 = await computeBlobSha256(file);
    const fallbackNames = inferTitleAndArtistFromFilename(file.name);
    const title = specs.extractedMetadata?.title || fallbackNames.title;
    const artist = specs.extractedMetadata?.artist || fallbackNames.artist;
    const album = specs.extractedMetadata?.album || 'Local Files';
    const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const folderName = relPath.includes('/') ? relPath.split('/')[0] : 'Local Imports';
    const trackId = sha256 ? `local-${sha256.slice(0, 16)}` : `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const artworkUrl =
      specs.extractedMetadata?.artworkDataUrl || generateDistinctiveArtworkUrl(title, artist);

    const track: Track = {
      id: trackId,
      title,
      artist,
      album,
      genre: specs.extractedMetadata?.genre || 'Local Audio',
      releaseDate: specs.extractedMetadata?.year,
      trackNumber: specs.extractedMetadata?.trackNumber,
      durationSeconds: probedDuration || 180,
      artworkUrl,
      highResArtworkUrl: artworkUrl,
      primarySource: 'local',
      playbackType: 'local',
      isLocalFile: true,
      folderName,
      addedAt: Date.now(),
      audioSpecs: {
        format: specs.format,
        codec: specs.codec,
        bitrateKbps: specs.bitrateKbps,
        sampleRateHz: specs.sampleRateHz,
        bitDepth: specs.bitDepth,
        channels: specs.channels,
        fileSizeBytes: specs.fileSizeBytes,
        isLossless: specs.isLossless,
        isMeasuredFromHeader: specs.isMeasuredFromHeader,
      },
      availableSources: [
        {
          provider: 'local',
          providerTrackId: trackId,
          format: (specs.format.toLowerCase() as any) || 'mp3',
          quality: specs.isLossless
            ? `${specs.format} Lossless${specs.bitDepth ? ` ${specs.bitDepth}-bit` : ''}`
            : specs.bitrateKbps
            ? `${specs.format} ${specs.bitrateKbps}kbps`
            : specs.format,
          isFullTrack: true,
          isDownloadable: false,
          fileSizeBytes: file.size,
        },
      ],
    };

    const record: LocalTrackRecord = {
      id: trackId,
      track,
      blob: file,
      fileName: file.name,
      mimeType: file.type || 'audio/mpeg',
      fileSizeBytes: file.size,
      addedAt: Date.now(),
      folderName,
      sha256: sha256 || undefined,
    };

    await dbService.saveLocalTrack(record);
    imported.push(track);
  }

  return { imported, skipped };
}
