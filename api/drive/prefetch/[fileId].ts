import type { IncomingMessage, ServerResponse } from 'http';

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36';

function extractFileId(req: IncomingMessage): string {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const fromQuery = parsed.searchParams.get('fileId')?.trim();
  if (fromQuery) return fromQuery;

  const segments = parsed.pathname.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] || '').trim();
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  const fileId = extractFileId(req);
  if (!DRIVE_ID_REGEX.test(fileId)) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Invalid audio file ID.' }));
    return;
  }

  try {
    const upstreamUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
      fileId
    )}&export=download&confirm=t`;

    const upstream = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Range: 'bytes=0-1023',
      },
      redirect: 'follow',
    });

    const contentRange = upstream.headers.get('content-range') || '';
    const totalMatch = contentRange.match(/\/(\d+)$/);
    const totalSize = totalMatch?.[1] ? parseInt(totalMatch[1], 10) : 0;

    res.statusCode = 200;
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    res.end(JSON.stringify({ ready: upstream.ok || upstream.status === 206, totalSize }));
  } catch {
    res.statusCode = 200;
    res.end(JSON.stringify({ ready: false, totalSize: 0 }));
  }
}
