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

    if (parsed.pathname === '/api/index') {
      const qs = parsed.searchParams.toString();
      req.url = `/api${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // Preserve raw req.url if URL parsing fails
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  normalizeVercelRequestUrl(req);
  return app(req as any, res as any);
}
