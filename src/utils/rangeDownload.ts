export interface RangeDownloadOptions {
  url: string;
  signal?: AbortSignal;
  fallbackTotalBytes?: number;
  defaultMimeType?: string;
  chunkBytes?: number;
  onProgress?: (receivedBytes: number, totalBytes: number) => void;
}

export interface RangeDownloadResult {
  blob: Blob;
  mimeType: string;
  totalBytes: number;
}

const DEFAULT_SLICE_BYTES = 2 * 1024 * 1024;

export function parseContentRangeHeader(
  headerValue: string | null | undefined
): { start: number; end: number; total: number } | null {
  if (!headerValue) return null;
  const m = headerValue.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  const end = parseInt(m[2], 10);
  const total = m[3] === '*' ? NaN : parseInt(m[3], 10);
  if (isNaN(start) || isNaN(end) || end < start) return null;
  return {
    start,
    end,
    total: isNaN(total) ? end + 1 : total,
  };
}

export function appendChunkedQueryParam(rawUrl: string): string {
  if (!rawUrl || !rawUrl.includes('/api/download') || rawUrl.includes('chunked=')) {
    return rawUrl;
  }
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}chunked=1`;
}

async function readStreamChunks(
  response: Response,
  chunks: BlobPart[],
  startReceived: number,
  knownTotal: number,
  onProgress?: (receivedBytes: number, totalBytes: number) => void
): Promise<number> {
  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > 0) {
      chunks.push(ab);
      const nextReceived = startReceived + ab.byteLength;
      onProgress?.(nextReceived, Math.max(knownTotal, nextReceived));
      return nextReceived;
    }
    return startReceived;
  }

  const reader = response.body.getReader();
  let received = startReceived;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.length > 0) {
      chunks.push(value as unknown as BlobPart);
      received += value.length;
      onProgress?.(received, Math.max(knownTotal, received));
    }
  }
  return received;
}

export async function fetchMediaBlobWithRangeSupport(
  opts: RangeDownloadOptions
): Promise<RangeDownloadResult> {
  const targetUrl = appendChunkedQueryParam(opts.url);
  const sliceSize = opts.chunkBytes ?? DEFAULT_SLICE_BYTES;
  const fallbackTotal = opts.fallbackTotalBytes || 5_000_000;
  const defaultMime = opts.defaultMimeType || 'audio/mpeg';

  const firstRes = await fetch(targetUrl, { signal: opts.signal });
  const firstCt = (firstRes.headers.get('content-type') || '').toLowerCase();
  if (!firstRes.ok || firstCt.includes('application/json') || firstCt.includes('text/html')) {
    throw new Error(`Media download failed (${firstRes.status})`);
  }

  const resolvedMime = firstCt.includes('/')
    ? firstCt.split(';')[0].trim()
    : defaultMime;
  const chunks: BlobPart[] = [];

  if (firstRes.status !== 206) {
    const cl = firstRes.headers.get('content-length');
    const expectedTotal = cl ? parseInt(cl, 10) : fallbackTotal;
    const receivedBytes = await readStreamChunks(
      firstRes,
      chunks,
      0,
      expectedTotal,
      opts.onProgress
    );
    const blob = new Blob(chunks, { type: resolvedMime });
    return { blob, mimeType: resolvedMime, totalBytes: receivedBytes || blob.size };
  }

  const firstRange = parseContentRangeHeader(firstRes.headers.get('content-range'));
  const totalBytes = firstRange?.total || fallbackTotal;
  let receivedBytes = await readStreamChunks(
    firstRes,
    chunks,
    0,
    totalBytes,
    opts.onProgress
  );

  let nextOffset = firstRange ? firstRange.end + 1 : receivedBytes;
  let guardCount = 0;

  while (nextOffset > 0 && nextOffset < totalBytes && guardCount < 128) {
    guardCount += 1;
    const rangeEnd = Math.min(totalBytes - 1, nextOffset + sliceSize - 1);
    const partRes = await fetch(targetUrl, {
      signal: opts.signal,
      headers: {
        Range: `bytes=${nextOffset}-${rangeEnd}`,
      },
    });

    if (partRes.status === 416) {
      break;
    }

    const partCt = (partRes.headers.get('content-type') || '').toLowerCase();
    if (!partRes.ok || partCt.includes('application/json') || partCt.includes('text/html')) {
      throw new Error(`Media range chunk failed (${partRes.status})`);
    }

    const prevReceived = receivedBytes;
    receivedBytes = await readStreamChunks(
      partRes,
      chunks,
      receivedBytes,
      totalBytes,
      opts.onProgress
    );

    const added = receivedBytes - prevReceived;
    if (added <= 0) {
      break;
    }

    const partRange = parseContentRangeHeader(partRes.headers.get('content-range'));
    nextOffset = partRange ? partRange.end + 1 : nextOffset + added;
  }

  const blob = new Blob(chunks, { type: resolvedMime });
  return {
    blob,
    mimeType: resolvedMime,
    totalBytes: blob.size || totalBytes,
  };
}
