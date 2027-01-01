import type { IncomingMessage, ServerResponse } from 'http';
import { del, list, put } from '@vercel/blob';

type UsageMode = 'browser' | 'installed';

interface UserStatsResponse {
  totalUsers: number;
  browserUsers: number;
  installedUsers: number;
}

const DEVICE_PREFIX = 'stats/devices/';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;

// Warm-instance fallback when running locally without BLOB_READ_WRITE_TOKEN
const memoryDevices = new Map<string, UsageMode>();

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8');
      if (raw.length > 4096) raw = raw.slice(0, 4096);
    });
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function summarizeFromMap(map: Map<string, UsageMode>): UserStatsResponse {
  let browserUsers = 0;
  let installedUsers = 0;
  for (const mode of map.values()) {
    if (mode === 'installed') installedUsers++;
    else browserUsers++;
  }
  return {
    totalUsers: browserUsers + installedUsers,
    browserUsers,
    installedUsers,
  };
}

async function listBlobDevices(): Promise<Map<string, UsageMode>> {
  const devices = new Map<string, UsageMode>();
  let cursor: string | undefined;

  do {
    const page = await list({
      prefix: DEVICE_PREFIX,
      limit: 1000,
      ...(cursor ? { cursor } : {}),
    });

    for (const blob of page.blobs) {
      const rest = blob.pathname.slice(DEVICE_PREFIX.length);
      const match = rest.match(/^(.+)__(browser|installed)\.json$/);
      if (!match) continue;
      const deviceId = match[1];
      const mode = match[2] as UsageMode;
      const existing = devices.get(deviceId);
      // Installed supersedes browser if both paths temporarily coexist for one device
      if (!existing || mode === 'installed') {
        devices.set(deviceId, mode);
      }
    }

    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return devices;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const hasBlobToken = Boolean((process.env.BLOB_READ_WRITE_TOKEN || '').trim());

  if (req.method === 'GET') {
    try {
      const summary = hasBlobToken
        ? summarizeFromMap(await listBlobDevices())
        : summarizeFromMap(memoryDevices);
      res.statusCode = 200;
      res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
      res.end(JSON.stringify(summary));
    } catch {
      res.statusCode = 200;
      res.end(JSON.stringify(summarizeFromMap(memoryDevices)));
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const rawId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
      const mode: UsageMode = body.mode === 'installed' ? 'installed' : 'browser';

      if (!SAFE_ID_REGEX.test(rawId)) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Invalid deviceId.' }));
        return;
      }

      memoryDevices.set(rawId, mode);

      if (hasBlobToken) {
        const targetPath = `${DEVICE_PREFIX}${rawId}__${mode}.json`;
        const oldPath = `${DEVICE_PREFIX}${rawId}__${mode === 'installed' ? 'browser' : 'installed'}.json`;

        await put(
          targetPath,
          JSON.stringify({ mode, updatedAt: Date.now() }),
          {
            access: 'public',
            allowOverwrite: true,
            addRandomSuffix: false,
            contentType: 'application/json',
          }
        );

        // Best-effort cleanup of superseded mode entry for the same device
        void del(oldPath).catch(() => {});

        const summary = summarizeFromMap(await listBlobDevices());
        res.statusCode = 200;
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(summary));
        return;
      }

      res.statusCode = 200;
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(summarizeFromMap(memoryDevices)));
    } catch {
      res.statusCode = 200;
      res.end(JSON.stringify(summarizeFromMap(memoryDevices)));
    }
    return;
  }

  res.statusCode = 405;
  res.end(JSON.stringify({ error: 'Method not allowed.' }));
}
