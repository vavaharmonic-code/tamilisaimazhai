import type { IncomingMessage, ServerResponse } from 'http';

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const RANGE_REGEX = /^bytes=(\d*)-(\d*)$/;
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36';

// Cap every serverless audio chunk to 1 MB so playback starts instantly
// and never hits Vercel's 4.5 MB serverless response body limit.
const MAX_CHUNK_BYTES = 1024 * 1024;

function extractFileId(req: IncomingMessage): string {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const fromQuery = parsed.searchParams.get('fileId')?.trim();
  if (fromQuery) return fromQuery;

  const segments = parsed.pathname.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] || '').trim();
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  try {
    const fileId = extractFileId(req);
    if (!DRIVE_ID_REGEX.test(fileId)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Invalid audio file ID.' }));
      return;
    }

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    const rangeMatch = rawRange ? rawRange.match(RANGE_REGEX) : null;

    let start = 0;
    let end = MAX_CHUNK_BYTES - 1;

    if (rangeMatch) {
      const parsedStart = rangeMatch[1] ? parseInt(rangeMatch[1], 10) : 0;
      const parsedEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : null;
      start = Number.isFinite(parsedStart) && parsedStart >= 0 ? parsedStart : 0;
      end =
        parsedEnd !== null && Number.isFinite(parsedEnd) && parsedEnd >= start
          ? Math.min(parsedEnd, start + MAX_CHUNK_BYTES - 1)
          : start + MAX_CHUNK_BYTES - 1;
    }

    const upstreamUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
      fileId
    )}&export=download&confirm=t`;

    const upstream = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Range: `bytes=${start}-${end}`,
      },
      redirect: 'follow',
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.statusCode = upstream.status === 416 ? 416 : 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Audio stream unavailable.' }));
      return;
    }

    const rawContentType = upstream.headers.get('content-type') || 'audio/mpeg';
    if (rawContentType.includes('text/html')) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'This Drive file is not publicly downloadable.' }));
      return;
    }

    const contentType = rawContentType.startsWith('audio/') ? rawContentType : 'audio/mpeg';
    const contentRange = upstream.headers.get('content-range');

    if (req.method === 'HEAD') {
      res.statusCode = upstream.status === 206 ? 206 : 200;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Vary', 'Range');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      res.end();
      return;
    }

    const chunkBuffer = Buffer.from(await upstream.arrayBuffer());

    res.statusCode = upstream.status === 206 ? 206 : 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Vary', 'Range');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Length', String(chunkBuffer.length));
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }

    res.end(chunkBuffer);
  } catch {
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Unable to stream audio.' }));
    }
  }
}
