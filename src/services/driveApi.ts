import { DEFAULT_DRIVE_FOLDER_ID } from '../constants/themes';
import christianCatalogSnapshot from '../data/christianCatalog.json';
import classicCatalogSnapshot from '../data/classicCatalog.json';
import devotionalCatalogSnapshot from '../data/devotionalCatalog.json';
import driveCatalogSnapshot from '../data/driveCatalog.json';
import islamicCatalogSnapshot from '../data/islamicCatalog.json';
import new2kCatalogSnapshot from '../data/new2kCatalog.json';
import { Song } from '../types/music';
import { formatSongTitle, inferTamilMetadata } from '../utils/tamilMetadata';

interface PublicDriveTrackDto {
  id: string;
  name: string;
  folderPath: string;
}

interface PublicFolderResponse {
  folderId: string;
  tracks: PublicDriveTrackDto[];
  error?: string;
}

let backendProxyAvailable = true;

export function isDriveProxyAvailable(): boolean {
  return backendProxyAvailable;
}

function mapTracksToSongs(
  tracks: PublicDriveTrackDto[],
  existingSongs: Song[],
  cachedIds: Set<string>
): Song[] {
  const existingById = new Map(existingSongs.map((s) => [s.id, s]));

  return tracks.map((item, idx) => {
    const id = `drive_${item.id}`;
    const existing = existingById.get(id);

    if (existing) {
      return {
        ...existing,
        title: formatSongTitle(existing.title),
        fileName: item.name,
        folderPath: item.folderPath || existing.folderPath,
        isOfflineCached: cachedIds.has(id),
      };
    }

    const inferred = inferTamilMetadata(item.name, item.folderPath);
    return {
      id,
      source: 'drive',
      driveFileId: item.id,
      fileName: item.name,
      mimeType: 'audio/mpeg',
      sizeBytes: 0,
      durationSec: 0,
      folderPath: item.folderPath || 'தமிழ் பாடல்கள்',
      addedAt: Date.now() - idx,
      title: inferred.title,
      movie: inferred.movie,
      composer: inferred.composer,
      singers: inferred.singers,
      year: inferred.year,
      era: inferred.era,
      mood: inferred.mood,
      tags: inferred.tags,
      coverArt: inferred.coverArt,
      favorite: false,
      isOfflineCached: cachedIds.has(id),
      playCount: 0,
    };
  });
}

function getFallbackCatalogTracks(folderId: string): PublicDriveTrackDto[] {
  const snapshots = [
    new2kCatalogSnapshot as PublicFolderResponse,
    driveCatalogSnapshot as PublicFolderResponse,
    classicCatalogSnapshot as PublicFolderResponse,
    devotionalCatalogSnapshot as PublicFolderResponse,
    islamicCatalogSnapshot as PublicFolderResponse,
    christianCatalogSnapshot as PublicFolderResponse,
  ];
  for (const snapshot of snapshots) {
    if (
      snapshot &&
      snapshot.folderId === folderId &&
      Array.isArray(snapshot.tracks) &&
      snapshot.tracks.length > 0
    ) {
      return snapshot.tracks;
    }
  }
  return [];
}

/**
 * Loads all public MP3 tracks directly from the server's public Google Drive proxy
 * without requiring any Google Sign-In. Safely falls back to the synced Drive
 * catalog if running in a static-only environment where /api routes aren't active.
 */
export async function fetchPublicDriveSongs(
  folderId: string = DEFAULT_DRIVE_FOLDER_ID,
  existingSongs: Song[],
  cachedIds: Set<string>,
  forceRefresh = false
): Promise<Song[]> {
  const params = new URLSearchParams({ id: folderId });
  if (forceRefresh) params.set('refresh', '1');

  try {
    const res = await fetch(`/api/drive/folder?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });

    const contentType = res.headers.get('content-type') || '';
    const rawBody = await res.text();

    let data: PublicFolderResponse | null = null;
    if (contentType.includes('application/json') || rawBody.trim().startsWith('{')) {
      try {
        data = JSON.parse(rawBody) as PublicFolderResponse;
      } catch {
        data = null;
      }
    }

    if (res.ok && data && Array.isArray(data.tracks)) {
      backendProxyAvailable = true;
      if (data.tracks.length > 0) {
        return mapTracksToSongs(data.tracks, existingSongs, cachedIds);
      }
      const fallbackTracks = getFallbackCatalogTracks(folderId);
      if (fallbackTracks.length > 0) {
        return mapTracksToSongs(fallbackTracks, existingSongs, cachedIds);
      }
      return [];
    }

    // If /api returned a non-JSON 404/error page (e.g. static deployment or Vercel without server.ts),
    // gracefully fall back to the synced real Google Drive folder catalog.
    if (!data || res.status === 404) {
      backendProxyAvailable = false;
      const fallbackTracks = getFallbackCatalogTracks(folderId);
      if (fallbackTracks.length > 0) {
        return mapTracksToSongs(fallbackTracks, existingSongs, cachedIds);
      }
    }

    throw new Error(data?.error || 'கூகுள் டிரைவ் கோப்புறையை ஏற்ற முடியவில்லை.');
  } catch (err) {
    const fallbackTracks = getFallbackCatalogTracks(folderId);
    if (fallbackTracks.length > 0) {
      backendProxyAvailable = false;
      return mapTracksToSongs(fallbackTracks, existingSongs, cachedIds);
    }
    if (err instanceof Error && !err.message.includes('JSON')) {
      throw err;
    }
    throw new Error('கூகுள் டிரைவ் கோப்புறையை ஏற்ற முடியவில்லை.');
  }
}

export function getDirectDriveStreamUrl(driveFileId: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
    driveFileId
  )}&export=download&confirm=t`;
}

export function getPublicStreamUrl(driveFileId: string): string {
  if (!backendProxyAvailable) {
    return getDirectDriveStreamUrl(driveFileId);
  }
  return `/api/drive/stream/${encodeURIComponent(driveFileId)}`;
}

const prefetchedIds = new Set<string>();

export function prefetchPublicDriveSong(driveFileId: string): void {
  if (!backendProxyAvailable || !driveFileId || prefetchedIds.has(driveFileId)) return;
  prefetchedIds.add(driveFileId);
  fetch(`/api/drive/prefetch/${encodeURIComponent(driveFileId)}`).catch(() => {
    prefetchedIds.delete(driveFileId);
  });
}

/**
 * Downloads the full MP3 binary via the public stream proxy so it can be cached
 * in IndexedDB for 100% offline playback. Automatically loops over 1 MB Range
 * chunks when the server responds with 206 Partial Content (e.g., on Vercel).
 */
export async function downloadPublicDriveAudioBlob(
  driveFileId: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const url = getPublicStreamUrl(driveFileId);
  const CHUNK_SIZE = 1024 * 1024;
  const parts: BlobPart[] = [];

  let offset = 0;
  let totalBytes = 0;
  let contentType = 'audio/mpeg';

  while (true) {
    const res = await fetch(url, {
      signal,
      headers: {
        Range: `bytes=${offset}-${offset + CHUNK_SIZE - 1}`,
      },
    });

    if (!res.ok && res.status !== 206) {
      throw new Error('ஆடியோ கோப்பை பதிவிறக்க முடியவில்லை.');
    }

    const ct = res.headers.get('content-type') || 'audio/mpeg';
    if (ct.includes('text/html')) {
      throw new Error('ஆடியோ கோப்பை பதிவிறக்க முடியவில்லை.');
    }
    if (ct.startsWith('audio/')) {
      contentType = ct;
    }

    const contentRange = res.headers.get('content-range');
    if (contentRange) {
      const totalMatch = contentRange.match(/\/(\d+)$/);
      if (totalMatch?.[1]) {
        totalBytes = parseInt(totalMatch[1], 10);
      }
    }

    const chunkBuf = await res.arrayBuffer();
    if (chunkBuf.byteLength === 0) break;

    parts.push(chunkBuf);
    offset += chunkBuf.byteLength;

    if (totalBytes > 0) {
      onProgress?.(Math.min(99, Math.round((offset / totalBytes) * 100)));
    }

    // If server returned full file (200) or we reached totalBytes, we're done
    if (res.status === 200 || (totalBytes > 0 && offset >= totalBytes)) {
      break;
    }

    // Safety guard if totalBytes wasn't reported and a partial chunk was smaller than requested
    if (totalBytes === 0 && chunkBuf.byteLength < CHUNK_SIZE) {
      break;
    }
  }

  onProgress?.(100);
  return new Blob(parts, { type: contentType });
}
