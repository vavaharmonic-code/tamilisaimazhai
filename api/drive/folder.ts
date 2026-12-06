import type { IncomingMessage, ServerResponse } from 'http';

const DEFAULT_PUBLIC_FOLDER_IDS = [
  '1rNa6yt9imW5GziIaCMKwL90udEHnd9Bf',
  '1iqIDiHuplQJillm-OveSo4_KcxFQmuKK',
  '15irKq7_P9-jACpcvV7U7vm-GcoMCGBTV',
];
const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,80}$/;
const AUDIO_EXT_REGEX = /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;
const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36';

interface PublicDriveTrack {
  id: string;
  name: string;
  folderPath: string;
}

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

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  try {
    const parsedUrl = new URL(req.url || '/api/drive/folder', 'http://localhost');
    const rawParam = parsedUrl.searchParams.get('id')?.trim() || '';
    const folderIds = rawParam
      ? rawParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 5)
      : DEFAULT_PUBLIC_FOLDER_IDS;

    if (folderIds.length === 0 || folderIds.some((id) => !DRIVE_ID_REGEX.test(id))) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Invalid Google Drive folder ID.' }));
      return;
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

    res.statusCode = 200;
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.end(JSON.stringify({ folderId: folderIds.join(','), tracks, cached: false }));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load folder.';
    res.statusCode = 502;
    res.end(JSON.stringify({ error: message }));
  }
}
