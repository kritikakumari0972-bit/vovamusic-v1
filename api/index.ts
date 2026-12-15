import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server.ts';

function normalizeVercelRequestUrl(req: IncomingMessage): void {
  const rawUrl = String(req.url || '/');
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const pathParam = parsed.searchParams.get('__vercel_path');
    if (pathParam !== null) {
      parsed.searchParams.delete('__vercel_path');
      const cleanedPath = pathParam.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${cleanedPath}${qs ? `?${qs}` : ''}`;
      return;
    }

    if (parsed.pathname === '/api/index' || parsed.pathname === '/api/index.ts') {
      const qs = parsed.searchParams.toString();
      req.url = `/api${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // Preserve raw req.url if URL parsing fails
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  normalizeVercelRequestUrl(req);
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    res.once('finish', done);
    res.once('close', done);
    res.once('error', done);
    try {
      app(req as any, res as any, (err?: unknown) => {
        if (err && !res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Internal server error' }));
        }
        done();
      });
    } catch {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Internal server error' }));
      }
      done();
    }
  });
}
