export type SupportedAudioCodec =
  | 'MP3'
  | 'AAC'
  | 'M4A'
  | 'FLAC'
  | 'WAV'
  | 'OGG'
  | 'Opus'
  | 'ALAC'
  | 'WMA'
  | 'AIFF'
  | 'Unknown';

export interface CodecSupportEntry {
  format: SupportedAudioCodec;
  mimeTypes: string[];
  browserSupport: 'probably' | 'maybe' | 'unsupported';
  isLosslessContainer: boolean;
}

export interface ParsedAudioSpecs {
  format: SupportedAudioCodec;
  codec: string;
  bitrateKbps?: number;
  sampleRateHz?: number;
  bitDepth?: number;
  channels?: number;
  durationSeconds?: number;
  fileSizeBytes?: number;
  isLossless: boolean;
  isMeasuredFromHeader: boolean;
  notes: string;
  extractedMetadata?: {
    title?: string;
    artist?: string;
    album?: string;
    genre?: string;
    year?: string;
    trackNumber?: number;
    artworkDataUrl?: string;
  };
}

const CODEC_MIME_MAP: Array<{
  format: SupportedAudioCodec;
  mimeTypes: string[];
  isLosslessContainer: boolean;
}> = [
  { format: 'MP3', mimeTypes: ['audio/mpeg', 'audio/mp3'], isLosslessContainer: false },
  { format: 'AAC', mimeTypes: ['audio/aac', 'audio/mp4; codecs="mp4a.40.2"'], isLosslessContainer: false },
  { format: 'M4A', mimeTypes: ['audio/mp4', 'audio/x-m4a', 'audio/mp4; codecs="mp4a.40.2"'], isLosslessContainer: false },
  { format: 'FLAC', mimeTypes: ['audio/flac', 'audio/x-flac'], isLosslessContainer: true },
  { format: 'WAV', mimeTypes: ['audio/wav', 'audio/wave', 'audio/x-wav'], isLosslessContainer: true },
  { format: 'OGG', mimeTypes: ['audio/ogg', 'audio/ogg; codecs="vorbis"'], isLosslessContainer: false },
  { format: 'Opus', mimeTypes: ['audio/ogg; codecs="opus"', 'audio/webm; codecs="opus"', 'audio/opus'], isLosslessContainer: false },
  { format: 'ALAC', mimeTypes: ['audio/mp4; codecs="alac"', 'audio/alac'], isLosslessContainer: true },
  { format: 'WMA', mimeTypes: ['audio/x-ms-wma', 'audio/wma'], isLosslessContainer: false },
  { format: 'AIFF', mimeTypes: ['audio/aiff', 'audio/x-aiff'], isLosslessContainer: true },
];

export function detectBrowserAudioCompatibility(): CodecSupportEntry[] {
  const probeAudio =
    typeof document !== 'undefined' && typeof document.createElement === 'function'
      ? document.createElement('audio')
      : null;

  return CODEC_MIME_MAP.map((entry) => {
    let best: 'probably' | 'maybe' | 'unsupported' = 'unsupported';
    if (probeAudio && typeof probeAudio.canPlayType === 'function') {
      for (const mime of entry.mimeTypes) {
        const res = probeAudio.canPlayType(mime);
        if (res === 'probably') {
          best = 'probably';
          break;
        }
        if (res === 'maybe') {
          best = 'maybe';
        }
      }
    }
    return {
      format: entry.format,
      mimeTypes: entry.mimeTypes,
      browserSupport: best,
      isLosslessContainer: entry.isLosslessContainer,
    };
  });
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  if (offset + 1 >= bytes.length) return 0;
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  if (offset + 1 >= bytes.length) return 0;
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  if (offset + 3 >= bytes.length) return 0;
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  if (offset + 3 >= bytes.length) return 0;
  return (
    bytes[offset] +
    (bytes[offset + 1] << 8) +
    (bytes[offset + 2] << 16) +
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function asciiAt(bytes: Uint8Array, offset: number, len: number): string {
  if (offset + len > bytes.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function decodeTextBytes(bytes: Uint8Array, encoding: number): string {
  try {
    if (encoding === 1 || encoding === 2) {
      return new TextDecoder(encoding === 1 ? 'utf-16le' : 'utf-16be')
        .decode(bytes)
        .replace(/\0+$/g, '')
        .trim();
    }
    if (encoding === 3) {
      return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/g, '').trim();
    }
    return new TextDecoder('latin1').decode(bytes).replace(/\0+$/g, '').trim();
  } catch {
    let fallback = '';
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      if (c >= 32 && c < 127) fallback += String.fromCharCode(c);
    }
    return fallback.trim();
  }
}

function bytesToBase64DataUrl(mime: string, data: Uint8Array): string {
  const MAX_ART_BYTES = 1_500_000;
  if (!data.length || data.length > MAX_ART_BYTES) return '';
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.subarray(i, Math.min(i + chunkSize, data.length));
    binary += String.fromCharCode(...chunk);
  }
  if (typeof btoa === 'function') {
    return `data:${mime};base64,${btoa(binary)}`;
  }
  return `data:${mime};base64,${Buffer.from(data).toString('base64')}`;
}

export function extractId3v2Metadata(bytes: Uint8Array): {
  tagEndOffset: number;
  metadata?: ParsedAudioSpecs['extractedMetadata'];
} {
  if (bytes.length < 10 || asciiAt(bytes, 0, 3) !== 'ID3') {
    return { tagEndOffset: 0 };
  }
  const versionMajor = bytes[3];
  const flags = bytes[5];
  const tagSize =
    ((bytes[6] & 0x7f) << 21) |
    ((bytes[7] & 0x7f) << 14) |
    ((bytes[8] & 0x7f) << 7) |
    (bytes[9] & 0x7f);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);

  let pos = 10;
  if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize =
      versionMajor === 4
        ? ((bytes[pos] & 0x7f) << 21) |
          ((bytes[pos + 1] & 0x7f) << 14) |
          ((bytes[pos + 2] & 0x7f) << 7) |
          (bytes[pos + 3] & 0x7f)
        : readU32BE(bytes, pos);
    pos += Math.max(4, extSize);
  }

  const meta: NonNullable<ParsedAudioSpecs['extractedMetadata']> = {};
  if (versionMajor >= 3 && versionMajor <= 4) {
    while (pos + 10 <= tagEnd) {
      const frameId = asciiAt(bytes, pos, 4);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
      const frameSize =
        versionMajor === 4
          ? ((bytes[pos + 4] & 0x7f) << 21) |
            ((bytes[pos + 5] & 0x7f) << 14) |
            ((bytes[pos + 6] & 0x7f) << 7) |
            (bytes[pos + 7] & 0x7f)
          : readU32BE(bytes, pos + 4);
      if (frameSize <= 0 || pos + 10 + frameSize > tagEnd) break;
      const payload = bytes.subarray(pos + 10, pos + 10 + frameSize);
      pos += 10 + frameSize;

      if (frameId.startsWith('T') && payload.length > 1) {
        const val = decodeTextBytes(payload.subarray(1), payload[0]);
        if (!val) continue;
        if (frameId === 'TIT2') meta.title = val;
        else if (frameId === 'TPE1') meta.artist = val;
        else if (frameId === 'TALB') meta.album = val;
        else if (frameId === 'TCON') meta.genre = val.replace(/^\(\d+\)/, '').trim();
        else if (frameId === 'TYER' || frameId === 'TDRC') meta.year = val.slice(0, 4);
        else if (frameId === 'TRCK') {
          const parsed = parseInt(val.split('/')[0], 10);
          if (Number.isFinite(parsed) && parsed > 0) meta.trackNumber = parsed;
        }
      } else if (frameId === 'APIC' && payload.length > 4 && !meta.artworkDataUrl) {
        const encoding = payload[0];
        let cursor = 1;
        let mime = 'image/jpeg';
        let mimeEnd = cursor;
        while (mimeEnd < payload.length && payload[mimeEnd] !== 0) mimeEnd++;
        const rawMime = asciiAt(payload, cursor, mimeEnd - cursor).trim();
        if (rawMime.startsWith('image/')) mime = rawMime;
        cursor = mimeEnd + 2; // skip null + pictureType
        // skip description string (null-terminated)
        if (encoding === 1 || encoding === 2) {
          while (cursor + 1 < payload.length && !(payload[cursor] === 0 && payload[cursor + 1] === 0)) {
            cursor += 2;
          }
          cursor += 2;
        } else {
          while (cursor < payload.length && payload[cursor] !== 0) cursor++;
          cursor += 1;
        }
        if (cursor < payload.length) {
          const imgBytes = payload.subarray(cursor);
          const dataUrl = bytesToBase64DataUrl(mime, imgBytes);
          if (dataUrl) meta.artworkDataUrl = dataUrl;
        }
      }
    }
  }

  return {
    tagEndOffset: 10 + tagSize,
    metadata: Object.keys(meta).length > 0 ? meta : undefined,
  };
}

const MP3_BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MP3_BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MP3_SAMPLE_RATES_V1 = [44100, 48000, 32000, 0];
const MP3_SAMPLE_RATES_V2 = [22050, 24000, 16000, 0];

function detectFormatFromExtensionOrMime(fileName?: string, mimeType?: string): SupportedAudioCodec {
  const lower = `${fileName || ''} ${mimeType || ''}`.toLowerCase();
  if (/\.flac\b|audio\/(?:x-)?flac/.test(lower)) return 'FLAC';
  if (/\.wav\b|audio\/(?:x-)?wav/.test(lower)) return 'WAV';
  if (/\.aiff?\b|audio\/(?:x-)?aiff/.test(lower)) return 'AIFF';
  if (/\.alac\b|alac/.test(lower)) return 'ALAC';
  if (/\.opus\b|codecs="?opus"?|audio\/opus/.test(lower)) return 'Opus';
  if (/\.ogg\b|\.oga\b|audio\/ogg/.test(lower)) return 'OGG';
  if (/\.m4a\b|audio\/(?:mp4|x-m4a)/.test(lower)) return 'M4A';
  if (/\.aac\b|audio\/aac/.test(lower)) return 'AAC';
  if (/\.wma\b|ms-wma|audio\/wma/.test(lower)) return 'WMA';
  if (/\.mp3\b|audio\/mpeg|audio\/mp3/.test(lower)) return 'MP3';
  return 'Unknown';
}

/**
 * Inspects real audio file bytes cleanly to detect codec, sample rate, bit depth,
 * channels, true bitrate, and whether the file container is genuinely lossless.
 */
export function inspectAudioBufferHeaders(
  bytes: Uint8Array,
  fileName?: string,
  mimeType?: string,
  totalFileSizeBytes?: number
): ParsedAudioSpecs {
  const fileSizeBytes = totalFileSizeBytes ?? bytes.length;
  const { tagEndOffset, metadata } = extractId3v2Metadata(bytes);

  // 1. FLAC ('fLaC')
  if (bytes.length >= 42 && asciiAt(bytes, 0, 4) === 'fLaC') {
    const b0 = bytes[18];
    const b1 = bytes[19];
    const b2 = bytes[20];
    const b3 = bytes[21];
    const b4 = bytes[22];
    const b5 = bytes[23];
    const b6 = bytes[24];
    const sampleRateHz = (b0 << 12) | (b1 << 4) | (b2 >> 4);
    const channels = ((b2 >> 1) & 0x07) + 1;
    const bitDepth = (((b2 & 0x01) << 4) | (b3 >> 4)) + 1;
    const totalSamplesHi = b3 & 0x0f;
    const totalSamplesLo = ((b4 << 24) >>> 0) + (b5 << 16) + (b6 << 8) + (bytes[25] || 0);
    const totalSamples = totalSamplesHi * 0x100000000 + totalSamplesLo;
    const durationSeconds = sampleRateHz > 0 && totalSamples > 0 ? totalSamples / sampleRateHz : undefined;
    const bitrateKbps =
      durationSeconds && durationSeconds > 0 && fileSizeBytes > 0
        ? Math.round((fileSizeBytes * 8) / durationSeconds / 1000)
        : undefined;

    return {
      format: 'FLAC',
      codec: 'FLAC Lossless',
      bitrateKbps,
      sampleRateHz: sampleRateHz || undefined,
      bitDepth: bitDepth || undefined,
      channels,
      durationSeconds,
      fileSizeBytes,
      isLossless: true,
      isMeasuredFromHeader: true,
      notes: 'Verified FLAC STREAMINFO header',
      extractedMetadata: metadata,
    };
  }

  // 2. WAV ('RIFF' ... 'WAVE')
  if (bytes.length >= 44 && asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WAVE') {
    let pos = 12;
    let channels: number | undefined;
    let sampleRateHz: number | undefined;
    let byteRate: number | undefined;
    let bitDepth: number | undefined;
    let dataSize: number | undefined;

    while (pos + 8 <= bytes.length) {
      const chunkId = asciiAt(bytes, pos, 4);
      const chunkSize = readU32LE(bytes, pos + 4);
      if (chunkId === 'fmt ' && pos + 24 <= bytes.length) {
        channels = readU16LE(bytes, pos + 10);
        sampleRateHz = readU32LE(bytes, pos + 12);
        byteRate = readU32LE(bytes, pos + 16);
        bitDepth = readU16LE(bytes, pos + 22);
      } else if (chunkId === 'data') {
        dataSize = chunkSize;
        break;
      }
      pos += 8 + chunkSize + (chunkSize % 2);
    }

    const durationSeconds =
      byteRate && byteRate > 0 && (dataSize || fileSizeBytes > 44)
        ? (dataSize || fileSizeBytes - 44) / byteRate
        : undefined;
    const bitrateKbps = byteRate ? Math.round((byteRate * 8) / 1000) : undefined;

    return {
      format: 'WAV',
      codec: 'Linear PCM (WAV)',
      bitrateKbps,
      sampleRateHz,
      bitDepth,
      channels,
      durationSeconds,
      fileSizeBytes,
      isLossless: true,
      isMeasuredFromHeader: true,
      notes: 'Uncompressed PCM audio stream',
      extractedMetadata: metadata,
    };
  }

  // 3. AIFF ('FORM' ... 'AIFF' | 'AIFC')
  if (bytes.length >= 38 && asciiAt(bytes, 0, 4) === 'FORM' && /^AIF[FC]$/.test(asciiAt(bytes, 8, 4))) {
    const channels = readU16BE(bytes, 20);
    const bitDepth = readU16BE(bytes, 26);
    const formSub = asciiAt(bytes, 8, 4);
    return {
      format: 'AIFF',
      codec: formSub === 'AIFC' ? 'AIFF-C' : 'PCM (AIFF)',
      channels: channels || undefined,
      bitDepth: bitDepth || undefined,
      fileSizeBytes,
      isLossless: formSub === 'AIFF',
      isMeasuredFromHeader: true,
      notes: formSub === 'AIFF' ? 'Verified uncompressed AIFF container' : 'AIFF-C compressed container',
      extractedMetadata: metadata,
    };
  }

  // 4. OGG / Opus / Vorbis ('OggS')
  if (bytes.length >= 36 && asciiAt(bytes, 0, 4) === 'OggS') {
    const segCount = bytes[26] || 0;
    const payloadOffset = 27 + segCount;
    if (payloadOffset + 19 <= bytes.length && asciiAt(bytes, payloadOffset, 8) === 'OpusHead') {
      const channels = bytes[payloadOffset + 9] || 2;
      const origSampleRate = readU32LE(bytes, payloadOffset + 12) || 48000;
      return {
        format: 'Opus',
        codec: 'Opus (Ogg)',
        sampleRateHz: origSampleRate,
        channels,
        fileSizeBytes,
        isLossless: false,
        isMeasuredFromHeader: true,
        notes: 'Verified OpusHead header',
        extractedMetadata: metadata,
      };
    }
    if (payloadOffset + 16 <= bytes.length && asciiAt(bytes, payloadOffset + 1, 6) === 'vorbis') {
      const channels = bytes[payloadOffset + 11] || 2;
      const sampleRateHz = readU32LE(bytes, payloadOffset + 12) || 44100;
      const bitrateNominal = readU32LE(bytes, payloadOffset + 20);
      return {
        format: 'OGG',
        codec: 'Vorbis (Ogg)',
        sampleRateHz,
        channels,
        bitrateKbps: bitrateNominal > 0 && bitrateNominal < 1_000_000 ? Math.round(bitrateNominal / 1000) : undefined,
        fileSizeBytes,
        isLossless: false,
        isMeasuredFromHeader: true,
        notes: 'Verified Vorbis identification header',
        extractedMetadata: metadata,
      };
    }
  }

  // 5. MP4 / M4A / ALAC ('ftyp' at offset 4)
  if (bytes.length >= 16 && asciiAt(bytes, 4, 4) === 'ftyp') {
    const headerScanWindow = Math.min(bytes.length, 4096);
    let scanText = '';
    for (let i = 0; i < headerScanWindow; i++) {
      scanText += bytes[i] >= 32 && bytes[i] <= 126 ? String.fromCharCode(bytes[i]) : ' ';
    }
    const isAlac = /\balac\b/.test(scanText);
    return {
      format: isAlac ? 'ALAC' : 'M4A',
      codec: isAlac ? 'Apple Lossless (ALAC)' : 'AAC (MP4 Container)',
      fileSizeBytes,
      isLossless: isAlac,
      isMeasuredFromHeader: true,
      notes: isAlac ? 'Verified ALAC atom in MP4 container' : 'Verified ISO Base Media MP4/M4A container',
      extractedMetadata: metadata,
    };
  }

  // 6. MP3 frame header scan (starting right after ID3v2 tag if present)
  const searchStart = Math.max(0, Math.min(tagEndOffset, bytes.length - 4));
  const searchEnd = Math.min(bytes.length - 4, searchStart + 16384);
  for (let i = searchStart; i <= searchEnd; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) {
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      const b3 = bytes[i + 3];
      const versionBits = (b1 >> 3) & 0x03; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
      const layerBits = (b1 >> 1) & 0x03; // 1 = Layer III
      const bitrateIdx = (b2 >> 4) & 0x0f;
      const srIdx = (b2 >> 2) & 0x03;
      const channelBits = (b3 >> 6) & 0x03;

      if (versionBits !== 1 && layerBits === 1 && bitrateIdx > 0 && bitrateIdx < 15 && srIdx < 3) {
        const isV1 = versionBits === 3;
        const bitrateKbps = isV1 ? MP3_BITRATES_V1_L3[bitrateIdx] : MP3_BITRATES_V2_L3[bitrateIdx];
        const sampleRateHz = isV1 ? MP3_SAMPLE_RATES_V1[srIdx] : MP3_SAMPLE_RATES_V2[srIdx];
        const channels = channelBits === 3 ? 1 : 2;
        if (bitrateKbps > 0 && sampleRateHz > 0) {
          return {
            format: 'MP3',
            codec: 'MPEG-1 Audio Layer III',
            bitrateKbps,
            sampleRateHz,
            channels,
            fileSizeBytes,
            isLossless: false,
            isMeasuredFromHeader: true,
            notes: `Verified MPEG frame header (${bitrateKbps} kbps)`,
            extractedMetadata: metadata,
          };
        }
      }
    }
  }

  const guessed = detectFormatFromExtensionOrMime(fileName, mimeType);
  return {
    format: guessed,
    codec: guessed === 'Unknown' ? 'Stream Audio' : guessed,
    fileSizeBytes,
    isLossless: false,
    isMeasuredFromHeader: false,
    notes: 'Container extension/MIME only (binary header unparsed)',
    extractedMetadata: metadata,
  };
}

export async function inspectAudioFile(file: File | Blob, fileName?: string): Promise<ParsedAudioSpecs> {
  const headSlice = file.slice(0, Math.min(file.size, 262144));
  const buffer = await headSlice.arrayBuffer();
  return inspectAudioBufferHeaders(
    new Uint8Array(buffer),
    fileName || (file instanceof File ? file.name : undefined),
    file.type,
    file.size
  );
}

/**
 * Computes honest format specifications for streaming or local tracks without
 * ever inflating lossy streams into fake "lossless" claims.
 */
export function buildHonestStreamAudioSpecs(options: {
  formatHint?: string;
  qualityLabel?: string;
  mimeType?: string;
  durationSeconds?: number;
  fileSizeBytes?: number;
  sampleRateHz?: number;
  bitDepth?: number;
  channels?: number;
  bitrateKbps?: number;
  isMeasuredFromFile?: boolean;
}): ParsedAudioSpecs {
  const hint = `${options.formatHint || ''} ${options.qualityLabel || ''} ${options.mimeType || ''}`.toLowerCase();
  let format: SupportedAudioCodec = detectFormatFromExtensionOrMime(options.formatHint, options.mimeType);
  if (format === 'Unknown') {
    if (hint.includes('aac')) format = 'AAC';
    else if (hint.includes('m4a')) format = 'M4A';
    else if (hint.includes('mp3')) format = 'MP3';
  }

  let parsedBitrate = options.bitrateKbps;
  if (!parsedBitrate) {
    const kbpsMatch = hint.match(/(\d{2,4})\s*kbps/);
    if (kbpsMatch) parsedBitrate = parseInt(kbpsMatch[1], 10);
  }

  const isLosslessContainer = format === 'FLAC' || format === 'WAV' || format === 'ALAC' || format === 'AIFF';
  const isLossless = Boolean(options.isMeasuredFromFile && isLosslessContainer);

  return {
    format,
    codec:
      format === 'FLAC'
        ? 'FLAC Lossless'
        : format === 'WAV'
        ? 'Linear PCM (WAV)'
        : format === 'ALAC'
        ? 'Apple Lossless (ALAC)'
        : format === 'AAC' || format === 'M4A'
        ? 'AAC-LC'
        : format === 'Opus'
        ? 'Opus'
        : format === 'OGG'
        ? 'Ogg Vorbis'
        : format === 'MP3'
        ? 'MPEG Layer III (MP3)'
        : 'Adaptive Stream',
    bitrateKbps: parsedBitrate,
    sampleRateHz: options.sampleRateHz,
    bitDepth: isLossless ? options.bitDepth : undefined,
    channels: options.channels || 2,
    durationSeconds: options.durationSeconds,
    fileSizeBytes: options.fileSizeBytes,
    isLossless,
    isMeasuredFromHeader: Boolean(options.isMeasuredFromFile),
    notes: isLossless
      ? 'Verified lossless source audio'
      : 'Standard compressed delivery (lossless not claimed for lossy streams)',
  };
}
