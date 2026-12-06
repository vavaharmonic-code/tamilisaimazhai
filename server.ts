import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PUBLIC_FOLDER_IDS = [
  '1rNa6yt9imW5GziIaCMKwL90udEHnd9Bf',
  '1iqIDiHuplQJillm-OveSo4_KcxFQmuKK',
  '15irKq7_P9-jACpcvV7U7vm-GcoMCGBTV',
];
const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const RANGE_REGEX = /^bytes=(\d*)-(\d*)$/;
const AUDIO_EXT_REGEX = /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36';

interface PublicDriveTrack {
  id: string;
  name: string;
  folderPath: string;
}

interface FolderCacheEntry {
  tracks: PublicDriveTrack[];
  fetchedAt: number;
}

interface ResolvedStreamEntry {
  finalUrl: string;
  contentType: string;
  totalSize: number;
  headChunk: Buffer;
  cachedAt: number;
}

const folderCache = new Map<string, FolderCacheEntry>();
const resolvedStreamCache = new Map<string, ResolvedStreamEntry>();
const inflightResolves = new Map<string, Promise<ResolvedStreamEntry | null>>();

const FOLDER_CACHE_TTL_MS = 5 * 60 * 1000;
const STREAM_CACHE_TTL_MS = 20 * 60 * 1000;
const MAX_STREAM_CACHE_ITEMS = 40;
const HEAD_CHUNK_SIZE = 131072; // 128 KB instant-start buffer

interface RagamAiPayload {
  raagamTamil?: string;
  raagamEnglish?: string;
  arohanam?: string;
  avarohanam?: string;
  timeSignature?: string;
  taalamTamil?: string;
  sruthiNote?: string;
  sruthiKattai?: string;
  tempoBpm?: number;
  noteTamil?: string;
}

const ragamResultCache = new Map<string, RagamAiPayload | null>();

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function parseEmbeddedFolderHtml(html: string): {
  files: Array<{ id: string; name: string }>;
  subfolders: Array<{ id: string; name: string }>;
} {
  const files: Array<{ id: string; name: string }> = [];
  const subfolders: Array<{ id: string; name: string }> = [];
  const seenFiles = new Set<string>();
  const seenFolders = new Set<string>();

  const fileRegex =
    /href="https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)\/[^"]*"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  for (const match of html.matchAll(fileRegex)) {
    const id = match[1];
    const name = decodeHtmlEntities(match[2].trim());
    if (id && name && AUDIO_EXT_REGEX.test(name) && !seenFiles.has(id)) {
      seenFiles.add(id);
      files.push({ id, name });
    }
  }

  const folderRegex =
    /href="https:\/\/drive\.google\.com\/drive\/folders\/([a-zA-Z0-9_-]+)[^"]*"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  for (const match of html.matchAll(folderRegex)) {
    const id = match[1];
    const name = decodeHtmlEntities(match[2].trim());
    if (id && name && !seenFolders.has(id)) {
      seenFolders.add(id);
      subfolders.push({ id, name });
    }
  }

  return { files, subfolders };
}

async function listPublicDriveFolderRecursive(rootFolderId: string): Promise<PublicDriveTrack[]> {
  const tracks: PublicDriveTrack[] = [];
  const visited = new Set<string>([rootFolderId]);
  const queue: Array<{ id: string; path: string; depth: number }> = [
    { id: rootFolderId, path: 'தமிழ் பாடல்கள்', depth: 0 },
  ];

  const MAX_FOLDERS = 25;
  const MAX_DEPTH = 4;
  let processed = 0;

  while (queue.length > 0 && processed < MAX_FOLDERS) {
    const current = queue.shift()!;
    processed++;

    const url = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(
      current.id
    )}#list`;

    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
    });

    if (!response.ok) {
      if (processed === 1) {
        throw new Error(`Unable to read public Google Drive folder (${response.status})`);
      }
      continue;
    }

    const html = await response.text();
    const { files, subfolders } = parseEmbeddedFolderHtml(html);

    for (const file of files) {
      tracks.push({
        id: file.id,
        name: file.name,
        folderPath: current.path,
      });
    }

    if (current.depth < MAX_DEPTH) {
      for (const sub of subfolders) {
        if (!visited.has(sub.id)) {
          visited.add(sub.id);
          queue.push({
            id: sub.id,
            path: `${current.path} / ${sub.name}`,
            depth: current.depth + 1,
          });
        }
      }
    }
  }

  return tracks;
}

function isAllowedGoogleHost(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'drive.usercontent.google.com' ||
      parsed.hostname === 'drive.google.com' ||
      parsed.hostname.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

function setStreamCache(fileId: string, entry: ResolvedStreamEntry) {
  if (resolvedStreamCache.has(fileId)) {
    resolvedStreamCache.delete(fileId);
  } else if (resolvedStreamCache.size >= MAX_STREAM_CACHE_ITEMS) {
    const oldestKey = resolvedStreamCache.keys().next().value;
    if (oldestKey) resolvedStreamCache.delete(oldestKey);
  }
  resolvedStreamCache.set(fileId, entry);
}

async function resolveAndCacheHeadChunk(fileId: string): Promise<ResolvedStreamEntry | null> {
  const existing = resolvedStreamCache.get(fileId);
  if (existing && Date.now() - existing.cachedAt < STREAM_CACHE_TTL_MS) {
    return existing;
  }

  const inflight = inflightResolves.get(fileId);
  if (inflight) return inflight;

  const task = (async (): Promise<ResolvedStreamEntry | null> => {
    try {
      const upstreamUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
        fileId
      )}&export=download&confirm=t`;

      const upstream = await fetch(upstreamUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Range: `bytes=0-${HEAD_CHUNK_SIZE - 1}`,
        },
        redirect: 'follow',
      });

      if (!upstream.ok && upstream.status !== 206) {
        return null;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      if (contentType.includes('text/html')) {
        return null;
      }

      const contentRange = upstream.headers.get('content-range');
      let totalSize = 0;
      if (contentRange) {
        const totalMatch = contentRange.match(/\/(\d+)$/);
        if (totalMatch?.[1]) totalSize = parseInt(totalMatch[1], 10);
      }
      if (!totalSize) {
        const cl = upstream.headers.get('content-length');
        if (cl) totalSize = parseInt(cl, 10);
      }

      const headChunk = Buffer.from(await upstream.arrayBuffer());
      const finalUrl = isAllowedGoogleHost(upstream.url) ? upstream.url : upstreamUrl;

      const entry: ResolvedStreamEntry = {
        finalUrl,
        contentType: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
        totalSize: totalSize || headChunk.length,
        headChunk,
        cachedAt: Date.now(),
      };

      setStreamCache(fileId, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inflightResolves.delete(fileId);
    }
  })();

  inflightResolves.set(fileId, task);
  return task;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Public Google Drive folder listing endpoint (supports multiple folders, no sign-in required)
  app.get('/api/drive/folder', async (req, res) => {
    try {
      const rawParam = typeof req.query.id === 'string' ? req.query.id.trim() : '';
      const folderIds = rawParam
        ? rawParam
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 5)
        : DEFAULT_PUBLIC_FOLDER_IDS;

      if (folderIds.length === 0 || folderIds.some((id) => !DRIVE_ID_REGEX.test(id))) {
        return res.status(400).json({ error: 'Invalid Google Drive folder ID.' });
      }

      const cacheKey = folderIds.join(',');
      const forceRefresh = req.query.refresh === '1';
      const cached = folderCache.get(cacheKey);
      if (!forceRefresh && cached && Date.now() - cached.fetchedAt < FOLDER_CACHE_TTL_MS) {
        return res.json({ folderId: cacheKey, tracks: cached.tracks, cached: true });
      }

      const perFolderResults = await Promise.all(
        folderIds.map((fid) => listPublicDriveFolderRecursive(fid))
      );

      const seenIds = new Set<string>();
      const tracks: PublicDriveTrack[] = [];
      for (const list of perFolderResults) {
        for (const item of list) {
          if (!seenIds.has(item.id)) {
            seenIds.add(item.id);
            tracks.push(item);
          }
        }
      }

      folderCache.set(cacheKey, { tracks, fetchedAt: Date.now() });

      // Quietly pre-warm the very first track's head chunk for instant initial playback
      if (tracks[0]?.id) {
        void resolveAndCacheHeadChunk(tracks[0].id);
      }

      return res.json({ folderId: cacheKey, tracks, cached: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load folder.';
      return res.status(502).json({ error: message });
    }
  });

  // Lightweight pre-warm endpoint so next/hovered tracks start instantaneously
  app.get('/api/drive/prefetch/:fileId', async (req, res) => {
    const fileId = req.params.fileId;
    if (!DRIVE_ID_REGEX.test(fileId)) {
      return res.status(400).json({ error: 'Invalid audio file ID.' });
    }
    const entry = await resolveAndCacheHeadChunk(fileId);
    return res.json({ ready: Boolean(entry), totalSize: entry?.totalSize ?? 0 });
  });

  // Fast Public Google Drive MP3 audio streaming proxy with head-chunk cache & HTTP Range support
  app.get('/api/drive/stream/:fileId', async (req, res) => {
    try {
      const fileId = req.params.fileId;
      if (!DRIVE_ID_REGEX.test(fileId)) {
        return res.status(400).json({ error: 'Invalid audio file ID.' });
      }

      const incomingRange = typeof req.headers.range === 'string' ? req.headers.range : '';
      const rangeMatch = incomingRange ? incomingRange.match(RANGE_REGEX) : null;

      // Fast path: serve initial Range bytes straight from in-memory head chunk (< 5ms!)
      const cachedEntry = resolvedStreamCache.get(fileId);
      const validCache =
        cachedEntry && Date.now() - cachedEntry.cachedAt < STREAM_CACHE_TTL_MS
          ? cachedEntry
          : null;

      if (validCache && rangeMatch) {
        const start = rangeMatch[1] ? parseInt(rangeMatch[1], 10) : 0;
        const requestedEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : null;

        // If browser asks for bytes=0- (open-ended initial probe) or inside headChunk, serve cached head instantly
        if (start < validCache.headChunk.length) {
          const maxEnd = validCache.headChunk.length - 1;
          const end =
            requestedEnd !== null ? Math.min(requestedEnd, maxEnd) : maxEnd;

          if (end >= start) {
            const slice = validCache.headChunk.subarray(start, end + 1);
            res.status(206);
            res.setHeader('Content-Type', validCache.contentType);
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.setHeader('Content-Length', String(slice.length));
            res.setHeader(
              'Content-Range',
              `bytes ${start}-${end}/${validCache.totalSize}`
            );
            return res.end(slice);
          }
        }
      }

      // If no cache yet and browser sends initial open-ended range bytes=0-, warm head chunk & serve immediately
      if (!validCache && rangeMatch && (!rangeMatch[1] || rangeMatch[1] === '0')) {
        const warmed = await resolveAndCacheHeadChunk(fileId);
        if (warmed && warmed.headChunk.length > 0) {
          const requestedEnd = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : null;
          const maxEnd = warmed.headChunk.length - 1;
          const end = requestedEnd !== null ? Math.min(requestedEnd, maxEnd) : maxEnd;
          if (end >= 0) {
            const slice = warmed.headChunk.subarray(0, end + 1);
            res.status(206);
            res.setHeader('Content-Type', warmed.contentType);
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.setHeader('Content-Length', String(slice.length));
            res.setHeader('Content-Range', `bytes 0-${end}/${warmed.totalSize}`);
            return res.end(slice);
          }
        }
      }

      // Stream directly from cached final Google media URL (skipping 302 redirect hop)
      const fallbackUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
        fileId
      )}&export=download&confirm=t`;
      const targetUrl =
        validCache && isAllowedGoogleHost(validCache.finalUrl)
          ? validCache.finalUrl
          : fallbackUrl;

      const upstreamHeaders: Record<string, string> = { 'User-Agent': USER_AGENT };
      if (rangeMatch) {
        upstreamHeaders.Range = incomingRange;
      }

      let upstream = await fetch(targetUrl, {
        headers: upstreamHeaders,
        redirect: 'follow',
      });

      // If cached signed URL expired, seamlessly retry via canonical Drive download URL
      if (!upstream.ok && upstream.status !== 206 && targetUrl !== fallbackUrl) {
        resolvedStreamCache.delete(fileId);
        upstream = await fetch(fallbackUrl, {
          headers: upstreamHeaders,
          redirect: 'follow',
        });
      }

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).json({ error: 'Audio stream unavailable.' });
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      if (contentType.includes('text/html')) {
        return res.status(502).json({ error: 'This Drive file is not publicly downloadable.' });
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType.startsWith('audio/') ? contentType : 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstream.body) {
        return res.end();
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('stream/web').ReadableStream
      );
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      res.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to stream audio.' });
      }
    }
  });

  // Optional Gemini-powered Tamil song Raagam & Taalam lookup (falls back cleanly if key is absent)
  app.post('/api/ragam/analyze', express.json({ limit: '16kb' }), async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.json({ available: false });
    }

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const movie = typeof body.movie === 'string' ? body.movie.trim() : '';
      const composer = typeof body.composer === 'string' ? body.composer.trim() : '';
      const singers = typeof body.singers === 'string' ? body.singers.trim() : '';

      if (!title) {
        return res.status(400).json({ available: false, error: 'Missing song title.' });
      }

      const cacheKey = `${title}|${movie}|${composer}`.toLowerCase();
      if (ragamResultCache.has(cacheKey)) {
        const cached = ragamResultCache.get(cacheKey);
        return res.json({ available: Boolean(cached), data: cached });
      }

      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey });

      const prompt = [
        'You are an expert in Tamil film music, Carnatic musicology, and Indian rhythm/taalam.',
        'Identify the musical details of this Tamil song ONLY if you are reasonably confident. If unknown or ambiguous, set raagamEnglish to null.',
        `Song Title: ${title}`,
        movie ? `Movie/Album: ${movie}` : '',
        composer ? `Composer: ${composer}` : '',
        singers ? `Singers: ${singers}` : '',
        'Return a single JSON object with keys:',
        '- raagamTamil (string or null, Tamil script name e.g. "ஹம்சத்வனி")',
        '- raagamEnglish (string or null, e.g. "Hamsadhwani")',
        '- arohanam (string or null, e.g. "S R2 G3 P N3 S")',
        '- avarohanam (string or null, e.g. "S N3 P G3 R2 S")',
        '- timeSignature (string or null, one of "4/4", "3/4", "6/8", "7/8", "5/8", "2/4")',
        '- taalamTamil (string or null, e.g. "ஆதி தாளம் (Adi Taalam)")',
        '- sruthiNote (string or null, e.g. "C", "D#", "G")',
        '- sruthiKattai (string or null, e.g. "1 கட்டை", "5 கட்டை")',
        '- tempoBpm (number or null, integer BPM)',
        '- noteTamil (string or null, brief 1-sentence Tamil note about the song raga/mood)',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const text = response.text?.trim();
      if (!text) {
        ragamResultCache.set(cacheKey, null);
        return res.json({ available: false });
      }

      const parsed = JSON.parse(text) as RagamAiPayload;
      if (!parsed || !parsed.raagamEnglish) {
        ragamResultCache.set(cacheKey, null);
        return res.json({ available: false });
      }

      ragamResultCache.set(cacheKey, parsed);
      return res.json({ available: true, data: parsed });
    } catch {
      return res.json({ available: false });
    }
  });

  // Ensure any unknown /api route returns valid JSON instead of HTML/plain text
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  // Prevent mobile browsers from serving stale cached HTML or Service Workers
  app.use((req, res, next) => {
    const p = req.path;
    if (
      p === '/' ||
      p === '/index.html' ||
      p === '/sw.js' ||
      p === '/registerSW.js' ||
      p === '/manifest.webmanifest'
    ) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // When HMR is disabled in middlewareMode, serve Vite's client helpers without opening a failing WebSocket
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Isai Mazhai server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
