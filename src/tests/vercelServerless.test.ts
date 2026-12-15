import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import http from 'http';
import {
  appendChunkedQueryParam,
  parseContentRangeHeader,
  fetchMediaBlobWithRangeSupport,
} from '../utils/rangeDownload';

describe('Vercel deployment configuration & serverless handler', () => {
  const rootDir = process.cwd();

  it('has valid vercel.json routing /api/* to serverless function before SPA fallback', () => {
    const raw = fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8');
    const cfg = JSON.parse(raw);

    expect(cfg.buildCommand).toBe('npm run build');
    expect(cfg.outputDirectory).toBe('dist');
    expect(cfg.functions?.['api/index.ts']?.maxDuration).toBeGreaterThanOrEqual(30);
    const excludeFiles = cfg.functions?.['api/index.ts']?.excludeFiles;
    if (typeof excludeFiles === 'string') {
      expect(excludeFiles.length).toBeLessThanOrEqual(256);
    }
    expect(Array.isArray(cfg.rewrites)).toBe(true);

    const apiRewriteIdx = cfg.rewrites.findIndex((r: any) =>
      String(r.source).includes('/api') && String(r.destination).includes('/api/index')
    );
    const spaRewriteIdx = cfg.rewrites.findIndex((r: any) => r.destination === '/index.html');
    expect(apiRewriteIdx).toBeGreaterThanOrEqual(0);
    expect(spaRewriteIdx).toBeGreaterThan(apiRewriteIdx);
    expect(String(cfg.rewrites[spaRewriteIdx].source)).toContain('api/');
    expect(String(cfg.rewrites[spaRewriteIdx].source)).toContain('assets/');
  });

  it('handles rewritten Vercel URLs (/api/index?__vercel_path=...) cleanly in serverless mode', async () => {
    process.env.VERCEL = '1';
    process.env.SKIP_SERVER_LISTEN = 'true';
    const { default: handler } = await import('../../api/index.ts');

    const server = http.createServer((req, res) => handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${base}/api/index?__vercel_path=health`);
      expect(healthRes.status).toBe(200);
      const healthJson = await healthRes.json();
      expect(healthJson.ok).toBe(true);
      expect(healthJson.isVercel).toBe(true);

      const notFoundRes = await fetch(`${base}/api/index?__vercel_path=missing/endpoint`);
      expect(notFoundRes.status).toBe(404);
      const nfJson = await notFoundRes.json();
      expect(nfJson.error).toBe('Endpoint not found');

      const manifestRes = await fetch(`${base}/manifest.webmanifest`);
      expect(manifestRes.status).toBe(200);
      const manifestJson = await manifestRes.json();
      expect(manifestJson.name).toBe('NovaMusic');

      const indexTsRes = await fetch(`${base}/api/index.ts?__vercel_path=health`);
      expect(indexTsRes.status).toBe(200);
      const indexTsJson = await indexTsRes.json();
      expect(indexTsJson.ok).toBe(true);

      // Simulate Vercel @vercel/node pre-parsed req.body on POST routes (must not hang express.json())
      let postStatus = 0;
      let postBody = '';
      await new Promise<void>((resolve, reject) => {
        const fakeReq: any = {
          method: 'POST',
          url: '/api/playlists',
          headers: { 'content-type': 'application/json' },
          body: { name: 'Test Mix' },
          complete: true,
          on: () => fakeReq,
          once: () => fakeReq,
          removeListener: () => fakeReq,
        };
        const fakeRes: any = {
          statusCode: 200,
          headers: {} as Record<string, any>,
          writableEnded: false,
          destroyed: false,
          setHeader(k: string, v: any) {
            this.headers[k.toLowerCase()] = v;
          },
          getHeader(k: string) {
            return this.headers[k.toLowerCase()];
          },
          status(code: number) {
            this.statusCode = code;
            return this;
          },
          json(obj: any) {
            postStatus = this.statusCode;
            postBody = JSON.stringify(obj);
            this.writableEnded = true;
            resolve();
            return this;
          },
          send(val: any) {
            postStatus = this.statusCode;
            postBody = String(val || '');
            this.writableEnded = true;
            resolve();
            return this;
          },
          end(val?: any) {
            postStatus = this.statusCode;
            if (val) postBody = String(val);
            this.writableEnded = true;
            resolve();
            return this;
          },
          once() {
            return this;
          },
          on() {
            return this;
          },
        };
        Promise.resolve(handler(fakeReq, fakeRes)).catch(reject);
      });
      expect(postStatus).toBeGreaterThanOrEqual(200);
      expect(postStatus).toBeLessThan(500);
      expect(postBody.length).toBeGreaterThan(0);

      // Verify relative imports from api/index.ts, server.ts, and songDetectorGuardrails.ts always carry explicit extensions for Node 22 ESM
      for (const relFile of ['api/index.ts', 'server.ts', 'src/services/ai/songDetectorGuardrails.ts']) {
        const src = fs.readFileSync(path.join(rootDir, relFile), 'utf8');
        const imports = Array.from(src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)).map((m) => m[1]);
        for (const spec of imports) {
          expect(spec).toMatch(/\.(ts|tsx|js|mjs|json)$/);
        }
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('bundles api/index.ts cleanly to CommonJS without crashing on empty import.meta.url', async () => {
    const esbuild = await import('esbuild');
    const os = await import('os');
    const { createRequire } = await import('module');
    const outPath = path.join(os.tmpdir(), `novamusic_vercel_cjs_${Date.now()}.cjs`);

    try {
      await esbuild.build({
        entryPoints: [path.join(rootDir, 'api/index.ts')],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        outfile: outPath,
        logLevel: 'silent',
      });

      process.env.VERCEL = '1';
      process.env.SKIP_SERVER_LISTEN = 'true';
      const localRequire = createRequire(import.meta.url);
      const bundled = localRequire(outPath);
      const cjsHandler = bundled?.default || bundled;
      expect(typeof cjsHandler).toBe('function');

      const server = http.createServer((req, res) => cjsHandler(req, res));
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      const port = (server.address() as any).port;
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/index?__vercel_path=health`);
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.ok).toBe(true);
        expect(json.isVercel).toBe(true);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      try {
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      } catch {}
    }
  });
});

describe('rangeDownload utility for Vercel 4.5MB payload limit', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('parses HTTP Content-Range headers accurately', () => {
    expect(parseContentRangeHeader('bytes 0-2097151/5242880')).toEqual({
      start: 0,
      end: 2097151,
      total: 5242880,
    });
    expect(parseContentRangeHeader('bytes 2097152-4194303/*')).toEqual({
      start: 2097152,
      end: 4194303,
      total: 4194304,
    });
    expect(parseContentRangeHeader('invalid')).toBeNull();
  });

  it('appends chunked=1 only to /api/download URLs once', () => {
    expect(appendChunkedQueryParam('/api/download?type=audio&title=Test')).toBe(
      '/api/download?type=audio&title=Test&chunked=1'
    );
    expect(appendChunkedQueryParam('/api/download?type=audio&chunked=1')).toBe(
      '/api/download?type=audio&chunked=1'
    );
    expect(appendChunkedQueryParam('https://cdn.example.com/song.mp3')).toBe(
      'https://cdn.example.com/song.mp3'
    );
  });

  it('reassembles multi-chunk 206 Partial Content downloads transparently', async () => {
    const fullBytes = new Uint8Array(10);
    for (let i = 0; i < 10; i++) fullBytes[i] = 65 + i;

    const mockFetch = vi.fn(async (_url: any, init?: RequestInit) => {
      const range = (init?.headers as Record<string, string>)?.Range;
      if (!range) {
        return new Response(fullBytes.slice(0, 4), {
          status: 206,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Content-Range': 'bytes 0-3/10',
            'Content-Length': '4',
          },
        });
      }
      if (range === 'bytes=4-7') {
        return new Response(fullBytes.slice(4, 8), {
          status: 206,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Content-Range': 'bytes 4-7/10',
            'Content-Length': '4',
          },
        });
      }
      return new Response(fullBytes.slice(8, 10), {
        status: 206,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Range': 'bytes 8-9/10',
          'Content-Length': '2',
        },
      });
    });

    globalThis.fetch = mockFetch as any;

    const progressUpdates: Array<[number, number]> = [];
    const res = await fetchMediaBlobWithRangeSupport({
      url: '/api/download?type=audio&title=Test',
      chunkBytes: 4,
      onProgress: (r, t) => progressUpdates.push([r, t]),
    });

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(res.totalBytes).toBe(10);
    expect(res.mimeType).toBe('audio/mpeg');
    const text = await res.blob.text();
    expect(text).toBe('ABCDEFGHIJ');
    expect(progressUpdates[progressUpdates.length - 1]).toEqual([10, 10]);
  });

  it('handles standard 200 OK full responses in a single request', async () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const mockFetch = vi.fn(async () => {
      return new Response(payload, {
        status: 200,
        headers: {
          'Content-Type': 'audio/mp4',
          'Content-Length': '6',
        },
      });
    });
    globalThis.fetch = mockFetch as any;

    const res = await fetchMediaBlobWithRangeSupport({
      url: '/api/download?type=audio&title=Local',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.totalBytes).toBe(6);
    expect(res.mimeType).toBe('audio/mp4');
  });
});
