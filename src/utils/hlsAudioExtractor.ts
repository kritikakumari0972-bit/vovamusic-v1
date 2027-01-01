import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';

export interface HlsVariant {
  url: string;
  bandwidth: number;
  codecs?: string;
  isAudioOnly: boolean;
}

export interface HlsMediaPlaylist {
  mapUrl: string | null;
  segmentUrls: string[];
  isEncrypted: boolean;
  isFmp4: boolean;
  isTs: boolean;
  isRawAudio: boolean;
}

function resolveHlsUri(uri: string, baseUrl: string): string {
  try {
    return new URL(uri, baseUrl).toString();
  } catch {
    return uri;
  }
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    const key = m[1].toUpperCase();
    const val = (m[3] !== undefined ? m[3] : m[4] || '').trim();
    attrs[key] = val;
  }
  return attrs;
}

/**
 * Parse an HLS master playlist. Prefers audio-only renditions if available;
 * otherwise returns muxed variants sorted lowest-bandwidth-first (saving 5x+ bytes for audio extraction).
 */
export function parseHlsMasterPlaylist(m3u8Text: string, baseUrl: string): HlsVariant[] {
  const lines = String(m3u8Text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const audioOnly: HlsVariant[] = [];
  const muxed: HlsVariant[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXT-X-MEDIA:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-MEDIA:'.length));
      if (String(attrs.TYPE || '').toUpperCase() === 'AUDIO' && attrs.URI) {
        audioOnly.push({
          url: resolveHlsUri(attrs.URI, baseUrl),
          bandwidth: 128000,
          isAudioOnly: true,
        });
      }
      continue;
    }

    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
      const bw = parseInt(attrs.BANDWIDTH || '0', 10) || 0;
      const codecs = attrs.CODECS || '';
      let nextUri = '';
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].startsWith('#')) {
          nextUri = lines[j];
          i = j;
          break;
        }
      }
      if (nextUri) {
        muxed.push({
          url: resolveHlsUri(nextUri, baseUrl),
          bandwidth: bw,
          codecs,
          isAudioOnly: Boolean(codecs && !/(avc1|hev1|hvc1|vp09|av01)/i.test(codecs) && /mp4a|mp3|opus/i.test(codecs)),
        });
      }
    }
  }

  if (audioOnly.length > 0) {
    return audioOnly;
  }

  const audioOnlyStreams = muxed.filter((v) => v.isAudioOnly).sort((a, b) => b.bandwidth - a.bandwidth);
  if (audioOnlyStreams.length > 0) {
    return audioOnlyStreams;
  }

  // Sort muxed A/V variants ascending by bandwidth (lowest video overhead -> fastest audio demux)
  return muxed.sort((a, b) => a.bandwidth - b.bandwidth);
}

/**
 * Parse an HLS media playlist into initialization map URL (for fMP4) and ordered segment URLs.
 */
export function parseHlsMediaPlaylist(m3u8Text: string, baseUrl: string): HlsMediaPlaylist {
  const lines = String(m3u8Text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let mapUrl: string | null = null;
  let isEncrypted = false;
  const segmentUrls: string[] = [];

  for (const line of lines) {
    if (line.startsWith('#EXT-X-KEY:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-KEY:'.length));
      const method = String(attrs.METHOD || 'NONE').toUpperCase();
      if (method !== 'NONE' && method !== '') {
        isEncrypted = true;
      }
      continue;
    }
    if (line.startsWith('#EXT-X-MAP:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-MAP:'.length));
      if (attrs.URI) {
        mapUrl = resolveHlsUri(attrs.URI, baseUrl);
      }
      continue;
    }
    if (!line.startsWith('#')) {
      segmentUrls.push(resolveHlsUri(line, baseUrl));
    }
  }

  const sampleSeg = (segmentUrls[0] || '').split('?')[0].toLowerCase();
  const isFmp4 = Boolean(mapUrl) || sampleSeg.endsWith('.m4s') || sampleSeg.endsWith('.mp4');
  const isRawAudio = !isFmp4 && (sampleSeg.endsWith('.aac') || sampleSeg.endsWith('.mp3'));
  const isTs = !isFmp4 && !isRawAudio;

  return {
    mapUrl,
    segmentUrls,
    isEncrypted,
    isFmp4,
    isTs,
    isRawAudio,
  };
}

/**
 * Lightweight, zero-dependency MPEG-TS audio demuxer (PAT/PMT + PES 0xC0..0xDF -> ADTS AAC or MP3).
 * Replaces FFmpeg on runtimes where static FFmpeg segfaults (e.g. gVisor).
 */
export class MpegTsAudioDemuxer {
  private pmtPid = -1;
  private audioPid = -1;
  public audioCodec: 'aac' | 'mp3' = 'aac';
  private pendingPes: Buffer[] = [];
  private inAudioPes = false;
  private carryOver = Buffer.alloc(0);

  private emitPendingPes(chunksOut: Buffer[]) {
    if (!this.inAudioPes || this.pendingPes.length === 0) {
      this.pendingPes = [];
      this.inAudioPes = false;
      return;
    }
    const pes = this.pendingPes.length === 1 ? this.pendingPes[0] : Buffer.concat(this.pendingPes);
    this.pendingPes = [];
    this.inAudioPes = false;

    if (pes.length < 9) return;
    if (pes[0] !== 0x00 || pes[1] !== 0x00 || pes[2] !== 0x01) return;
    const streamId = pes[3];
    if (streamId < 0xc0 || streamId > 0xdf) return;
    const headerDataLen = pes[8];
    const payloadOffset = 9 + headerDataLen;
    if (payloadOffset < pes.length) {
      chunksOut.push(pes.subarray(payloadOffset));
    }
  }

  private parsePat(section: Buffer) {
    if (section.length < 12) return;
    const sectionLen = ((section[1] & 0x0f) << 8) | section[2];
    const end = Math.min(section.length - 4, 3 + sectionLen - 4);
    for (let i = 8; i + 3 < end; i += 4) {
      const progNum = (section[i] << 8) | section[i + 1];
      const pid = ((section[i + 2] & 0x1f) << 8) | section[i + 3];
      if (progNum !== 0 && pid > 0) {
        this.pmtPid = pid;
        return;
      }
    }
  }

  private parsePmt(section: Buffer) {
    if (section.length < 16) return;
    const sectionLen = ((section[1] & 0x0f) << 8) | section[2];
    const programInfoLen = ((section[10] & 0x0f) << 8) | section[11];
    let pos = 12 + programInfoLen;
    const end = Math.min(section.length - 4, 3 + sectionLen - 4);
    while (pos + 4 < end) {
      const streamType = section[pos];
      const pid = ((section[pos + 1] & 0x1f) << 8) | section[pos + 2];
      const esInfoLen = ((section[pos + 3] & 0x0f) << 8) | section[pos + 4];
      if (streamType === 0x0f || streamType === 0x11) {
        this.audioPid = pid;
        this.audioCodec = 'aac';
      } else if (streamType === 0x03 || streamType === 0x04) {
        this.audioPid = pid;
        this.audioCodec = 'mp3';
      }
      pos += 5 + esInfoLen;
    }
  }

  public pushTsChunk(input: Buffer): Buffer {
    const data = this.carryOver.length > 0 ? Buffer.concat([this.carryOver, input]) : input;
    const out: Buffer[] = [];
    let offset = 0;

    // Resync if needed
    while (offset < data.length && data[offset] !== 0x47) {
      offset++;
    }

    while (offset + 188 <= data.length) {
      if (data[offset] !== 0x47) {
        const nextSync = data.indexOf(0x47, offset + 1);
        if (nextSync === -1) {
          offset = data.length;
          break;
        }
        offset = nextSync;
        if (offset + 188 > data.length) break;
      }

      const pkt = data.subarray(offset, offset + 188);
      offset += 188;

      const pusi = (pkt[1] & 0x40) !== 0;
      const pid = ((pkt[1] & 0x1f) << 8) | pkt[2];
      const afc = (pkt[3] & 0x30) >> 4;
      if ((afc & 1) === 0) continue; // no payload

      let payloadStart = 4;
      if (afc === 3) {
        const adaptLen = pkt[4];
        payloadStart = 5 + adaptLen;
        if (payloadStart >= 188) continue;
      }
      const payload = pkt.subarray(payloadStart);

      if (pid === 0x0000 && pusi && payload.length > 1) {
        const pointer = payload[0];
        if (1 + pointer < payload.length) {
          this.parsePat(payload.subarray(1 + pointer));
        }
        continue;
      }

      if (pid === this.pmtPid && this.pmtPid > 0 && pusi && payload.length > 1) {
        const pointer = payload[0];
        if (1 + pointer < payload.length) {
          this.parsePmt(payload.subarray(1 + pointer));
        }
        continue;
      }

      // Accept either discovered audioPid OR audio PES stream header (00 00 01 C0..DF) if PAT/PMT came later
      const looksLikeAudioPesStart =
        pusi &&
        payload.length >= 4 &&
        payload[0] === 0x00 &&
        payload[1] === 0x00 &&
        payload[2] === 0x01 &&
        payload[3] >= 0xc0 &&
        payload[3] <= 0xdf;

      if (looksLikeAudioPesStart && this.audioPid < 0) {
        this.audioPid = pid;
      }

      if (pid === this.audioPid && this.audioPid > 0) {
        if (pusi) {
          this.emitPendingPes(out);
          this.inAudioPes = true;
        }
        if (this.inAudioPes && payload.length > 0) {
          this.pendingPes.push(Buffer.from(payload));
        }
      }
    }

    this.carryOver = offset < data.length ? Buffer.from(data.subarray(offset)) : Buffer.alloc(0);
    return out.length > 0 ? Buffer.concat(out) : Buffer.alloc(0);
  }

  public flush(): Buffer {
    const out: Buffer[] = [];
    this.emitPendingPes(out);
    this.carryOver = Buffer.alloc(0);
    return out.length > 0 ? Buffer.concat(out) : Buffer.alloc(0);
  }
}

export function findCachedAudioVariant(baseCachePathNoExt: string): { filePath: string; contentType: string } | null {
  const candidates: Array<{ ext: string; mime: string }> = [
    { ext: '.mp3', mime: 'audio/mpeg' },
    { ext: '.aac', mime: 'audio/aac' },
    { ext: '.m4a', mime: 'audio/mp4' },
  ];
  for (const c of candidates) {
    const full = `${baseCachePathNoExt}${c.ext}`;
    try {
      if (fs.existsSync(full)) {
        const sz = fs.statSync(full).size;
        if (sz > 250000) {
          return { filePath: full, contentType: c.mime };
        }
        try {
          fs.unlinkSync(full);
        } catch {}
      }
    } catch {}
  }
  return null;
}

const HLS_FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
  Accept: '*/*',
};

/**
 * Pure Node.js HLS audio streamer & background cache materializer.
 * Verifies real decoded/demuxed audio bytes from the first 2 segments BEFORE sending HTTP 200 headers,
 * so failures cleanly return `false` and fall through to alternate providers.
 */
export async function streamHlsAudioPureNode(
  hlsUrl: string,
  baseCachePathNoExt: string,
  _req: Request,
  res: Response
): Promise<boolean> {
  if (!hlsUrl || !hlsUrl.startsWith('http')) return false;

  try {
    let playlistUrl = hlsUrl;
    let playlistText = await fetch(playlistUrl, {
      headers: HLS_FETCH_HEADERS,
      signal: AbortSignal.timeout(6000),
    }).then((r) => (r.ok ? r.text() : ''));

    if (!playlistText || !playlistText.includes('#EXT')) return false;

    // Resolve master -> variant media playlist (max 2 levels)
    if (playlistText.includes('#EXT-X-STREAM-INF')) {
      const variants = parseHlsMasterPlaylist(playlistText, playlistUrl);
      if (variants.length === 0) return false;
      playlistUrl = variants[0].url;
      playlistText = await fetch(playlistUrl, {
        headers: HLS_FETCH_HEADERS,
        signal: AbortSignal.timeout(6000),
      }).then((r) => (r.ok ? r.text() : ''));
      if (!playlistText) return false;
    }

    const media = parseHlsMediaPlaylist(playlistText, playlistUrl);
    if (media.isEncrypted || media.segmentUrls.length === 0) {
      return false;
    }

    let initChunk: Buffer | null = null;
    if (media.mapUrl) {
      const mapBuf = await fetch(media.mapUrl, {
        headers: HLS_FETCH_HEADERS,
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
      if (!mapBuf || mapBuf.byteLength === 0) return false;
      initChunk = Buffer.from(mapBuf);
    }

    const demuxer = media.isTs ? new MpegTsAudioDemuxer() : null;
    const processSegment = (segBuf: Buffer): Buffer => {
      if (demuxer) {
        return demuxer.pushTsChunk(segBuf);
      }
      return segBuf;
    };

    const fetchSeg = async (url: string): Promise<Buffer | null> => {
      try {
        const r = await fetch(url, {
          headers: HLS_FETCH_HEADERS,
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) return null;
        return Buffer.from(await r.arrayBuffer());
      } catch {
        return null;
      }
    };

    // Fetch first 2 segments upfront to verify valid audio before sending response headers
    const initialCount = Math.min(2, media.segmentUrls.length);
    const initialRaw = await Promise.all(media.segmentUrls.slice(0, initialCount).map(fetchSeg));
    if (res.destroyed || res.writableEnded) return true;

    const initialOutChunks: Buffer[] = [];
    if (initChunk) initialOutChunks.push(initChunk);

    for (const seg of initialRaw) {
      if (!seg || seg.length === 0) {
        return false;
      }
      const processed = processSegment(seg);
      if (processed.length > 0) {
        initialOutChunks.push(processed);
      }
    }

    const initialCombined = Buffer.concat(initialOutChunks);
    if (initialCombined.length < 1024) {
      return false;
    }

    const ext = media.isFmp4
      ? '.m4a'
      : demuxer?.audioCodec === 'mp3' || media.segmentUrls[0]?.split('?')[0].toLowerCase().endsWith('.mp3')
        ? '.mp3'
        : '.aac';
    const contentType = ext === '.m4a' ? 'audio/mp4' : ext === '.mp3' ? 'audio/mpeg' : 'audio/aac';
    const finalCachePath = `${baseCachePathNoExt}${ext}`;
    const dir = path.dirname(finalCachePath);
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {}
    }
    const tempCachePath = `${finalCachePath}.tmp_${Date.now()}`;
    const cacheStream = fs.createWriteStream(tempCachePath);
    let cacheBytesWritten = 0;
    cacheStream.on('error', () => {});

    res.writeHead(200, {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Disposition',
      'Accept-Ranges': 'none',
      'Cache-Control': 'no-cache',
    });

    const writeChunk = async (chunk: Buffer) => {
      if (!chunk || chunk.length === 0) return;
      cacheBytesWritten += chunk.length;
      try {
        if (!cacheStream.destroyed) cacheStream.write(chunk);
      } catch {}
      if (!res.writableEnded && !res.destroyed) {
        if (!res.write(chunk)) {
          await new Promise<void>((resolve) => {
            const done = () => {
              res.off('drain', done);
              res.off('close', done);
              resolve();
            };
            res.once('drain', done);
            res.once('close', done);
          });
        }
      }
    };

    await writeChunk(initialCombined);

    let abortedByClient = false;
    const onClose = () => {
      if (!res.writableFinished) abortedByClient = true;
    };
    res.once('close', onClose);

    const BATCH_SIZE = 5;
    for (let idx = initialCount; idx < media.segmentUrls.length; idx += BATCH_SIZE) {
      if (abortedByClient || res.destroyed || res.writableEnded) break;
      const batchUrls = media.segmentUrls.slice(idx, idx + BATCH_SIZE);
      const batchRaw = await Promise.all(batchUrls.map(fetchSeg));
      for (const seg of batchRaw) {
        if (abortedByClient || res.destroyed || res.writableEnded) break;
        if (!seg) continue;
        const processed = processSegment(seg);
        if (processed.length > 0) {
          await writeChunk(processed);
        }
      }
    }

    if (demuxer && !abortedByClient) {
      const tail = demuxer.flush();
      if (tail.length > 0) {
        await writeChunk(tail);
      }
    }

    res.off('close', onClose);
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }

    cacheStream.end(() => {
      if (!abortedByClient && cacheBytesWritten > 250000) {
        try {
          if (fs.existsSync(tempCachePath)) {
            fs.renameSync(tempCachePath, finalCachePath);
          }
        } catch {}
      } else {
        try {
          if (fs.existsSync(tempCachePath)) fs.unlinkSync(tempCachePath);
        } catch {}
      }
    });

    return true;
  } catch {
    if (res.headersSent) {
      if (!res.writableEnded && !res.destroyed) {
        try {
          res.end();
        } catch {}
      }
      return true;
    }
    return false;
  }
}
