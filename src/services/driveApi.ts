import { DEFAULT_DRIVE_FOLDER_ID } from '../constants/themes';
import { Song } from '../types/music';
import { inferTamilMetadata } from '../utils/tamilMetadata';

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

/**
 * Loads all public MP3 tracks directly from the server's public Google Drive proxy
 * without requiring any Google Sign-In.
 */
export async function fetchPublicDriveSongs(
  folderId: string = DEFAULT_DRIVE_FOLDER_ID,
  existingSongs: Song[],
  cachedIds: Set<string>,
  forceRefresh = false
): Promise<Song[]> {
  const params = new URLSearchParams({ id: folderId });
  if (forceRefresh) params.set('refresh', '1');

  const res = await fetch(`/api/drive/folder?${params.toString()}`);
  const data = (await res.json()) as PublicFolderResponse;

  if (!res.ok) {
    throw new Error(data.error || 'கூகுள் டிரைவ் கோப்புறையை ஏற்ற முடியவில்லை.');
  }

  const existingById = new Map(existingSongs.map((s) => [s.id, s]));

  return (data.tracks ?? []).map((item, idx) => {
    const id = `drive_${item.id}`;
    const existing = existingById.get(id);

    if (existing) {
      return {
        ...existing,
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

export function getPublicStreamUrl(driveFileId: string): string {
  return `/api/drive/stream/${encodeURIComponent(driveFileId)}`;
}

const prefetchedIds = new Set<string>();

export function prefetchPublicDriveSong(driveFileId: string): void {
  if (!driveFileId || prefetchedIds.has(driveFileId)) return;
  prefetchedIds.add(driveFileId);
  fetch(`/api/drive/prefetch/${encodeURIComponent(driveFileId)}`).catch(() => {
    prefetchedIds.delete(driveFileId);
  });
}

/**
 * Downloads the full MP3 binary via the public stream proxy so it can be cached
 * in IndexedDB for 100% offline playback.
 */
export async function downloadPublicDriveAudioBlob(
  driveFileId: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const res = await fetch(getPublicStreamUrl(driveFileId), { signal });
  if (!res.ok) {
    throw new Error('ஆடியோ கோப்பை பதிவிறக்க முடியவில்லை.');
  }

  const contentLengthHeader = res.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
  const contentType = res.headers.get('content-type') || 'audio/mpeg';

  if (!res.body || !onProgress) {
    const blob = await res.blob();
    onProgress?.(100);
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      if (totalBytes > 0) {
        onProgress(Math.min(99, Math.round((loaded / totalBytes) * 100)));
      }
    }
  }

  onProgress(100);
  return new Blob(chunks as BlobPart[], { type: contentType });
}
