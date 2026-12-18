import type { IncomingMessage, ServerResponse } from 'http';

const APP_APK_DRIVE_FILE_ID = '1RyQQ9RD8-wmdOAGJoE_macEeOQj2uBtH';
const MAX_VERCEL_BODY_BYTES = 4 * 1024 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  const directDriveUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
    APP_APK_DRIVE_FILE_ID
  )}&export=download&confirm=t`;

  try {
    const upstream = await fetch(directDriveUrl, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        ...(req.method === 'HEAD' ? { Range: 'bytes=0-0' } : {}),
      },
      redirect: 'follow',
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.statusCode = 302;
      res.setHeader('Location', directDriveUrl);
      res.end();
      return;
    }

    const contentType = upstream.headers.get('content-type') || '';
    const contentLength = Number(upstream.headers.get('content-length') || '0');

    // If Drive ever serves HTML or a file larger than Vercel's 4.5MB response limit, fall back to direct Drive redirect
    if (contentType.includes('text/html') || contentLength > MAX_VERCEL_BODY_BYTES) {
      res.statusCode = 302;
      res.setHeader('Location', directDriveUrl);
      res.end();
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader(
      'Content-Disposition',
      "attachment; filename=\"isaimazhai.apk\"; filename*=UTF-8''%E0%AE%87%E0%AE%9A%E0%AF%88%20%E0%AE%AE%E0%AE%B4%E0%AF%88.apk"
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'HEAD') {
      if (contentLength > 0) {
        res.setHeader('Content-Length', String(contentLength));
      }
      res.end();
      return;
    }

    const apkBuffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(apkBuffer.length));
    res.end(apkBuffer);
  } catch {
    res.statusCode = 302;
    res.setHeader('Location', directDriveUrl);
    res.end();
  }
}
