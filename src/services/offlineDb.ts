import { Playlist, Song } from '../types/music';

const DB_NAME = 'IsaiDriveOfflineDB';
const DB_VERSION = 1;
const STORE_SONGS = 'songs';
const STORE_BLOBS = 'audioBlobs';
const STORE_PLAYLISTS = 'playlists';

interface StoredAudioBlob {
  songId: string;
  blob: Blob;
  sizeBytes: number;
  cachedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SONGS)) {
        db.createObjectStore(STORE_SONGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'songId' });
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAllSongs(): Promise<Song[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_SONGS, 'readonly');
  return reqToPromise(tx.objectStore(STORE_SONGS).getAll());
}

export async function putSongsBatch(songs: Song[]): Promise<void> {
  if (songs.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_SONGS, 'readwrite');
  const store = tx.objectStore(STORE_SONGS);
  for (const song of songs) {
    store.put(song);
  }
  await txDone(tx);
}

export async function putSong(song: Song): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SONGS, 'readwrite');
  tx.objectStore(STORE_SONGS).put(song);
  await txDone(tx);
}

export async function deleteSongRecord(songId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_SONGS, STORE_BLOBS], 'readwrite');
  tx.objectStore(STORE_SONGS).delete(songId);
  tx.objectStore(STORE_BLOBS).delete(songId);
  await txDone(tx);
}

export async function clearAllSongsAndCache(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_SONGS, STORE_BLOBS], 'readwrite');
  tx.objectStore(STORE_SONGS).clear();
  tx.objectStore(STORE_BLOBS).clear();
  await txDone(tx);
}

export async function saveOfflineAudioBlob(songId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readwrite');
  const record: StoredAudioBlob = {
    songId,
    blob,
    sizeBytes: blob.size,
    cachedAt: Date.now(),
  };
  tx.objectStore(STORE_BLOBS).put(record);
  await txDone(tx);
}

export async function getOfflineAudioBlob(songId: string): Promise<Blob | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readonly');
  const result = await reqToPromise<StoredAudioBlob | undefined>(
    tx.objectStore(STORE_BLOBS).get(songId)
  );
  return result?.blob ?? null;
}

export async function deleteOfflineAudioBlob(songId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readwrite');
  tx.objectStore(STORE_BLOBS).delete(songId);
  await txDone(tx);
}

export async function getOfflineBlobStats(): Promise<{
  cachedIds: Set<string>;
  totalBytes: number;
}> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, 'readonly');
  const store = tx.objectStore(STORE_BLOBS);
  const cachedIds = new Set<string>();
  let totalBytes = 0;

  return new Promise((resolve, reject) => {
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        const val = cursor.value as StoredAudioBlob;
        cachedIds.add(val.songId);
        totalBytes += val.sizeBytes || val.blob?.size || 0;
        cursor.continue();
      } else {
        resolve({ cachedIds, totalBytes });
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PLAYLISTS, 'readonly');
  return reqToPromise(tx.objectStore(STORE_PLAYLISTS).getAll());
}

export async function putPlaylist(playlist: Playlist): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PLAYLISTS, 'readwrite');
  tx.objectStore(STORE_PLAYLISTS).put(playlist);
  await txDone(tx);
}

export async function deletePlaylistRecord(playlistId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PLAYLISTS, 'readwrite');
  tx.objectStore(STORE_PLAYLISTS).delete(playlistId);
  await txDone(tx);
}
