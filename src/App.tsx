import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, LogOut, RefreshCw, X } from 'lucide-react';
import { AiAgentModal } from './components/AiAgentModal';
import { AndroidPhonePlayer } from './components/AndroidPhonePlayer';
import { CaptureModal } from './components/CaptureModal';
import { DeveloperModal } from './components/DeveloperModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RagamInfoModal } from './components/RagamInfoModal';
import { SongListSection } from './components/SongListSection';
import {
  CreatePlaylistModal,
  DeletePlaylistModal,
  SongTagModal,
} from './components/SongTagModal';
import { ThemePicker } from './components/ThemePicker';
import { TA } from './constants/i18n';
import {
  CLASSIC_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_ID,
  DEVOTIONAL_CHRISTIAN_FOLDER_ID,
  DEVOTIONAL_HINDU_FOLDER_ID,
  DEVOTIONAL_ISLAMIC_FOLDER_ID,
  NEW_2K_DRIVE_FOLDER_ID,
  THEMES,
} from './constants/themes';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { AgentAction } from './services/agentApi';
import {
  downloadPublicDriveAudioBlob,
  fetchPublicDriveSongs,
  prefetchPublicDriveSong,
} from './services/driveApi';
import {
  AppUserStats,
  detectDeviceUsageMode,
  syncAndFetchUserStats,
} from './services/statsApi';
import {
  deleteOfflineAudioBlob,
  deletePlaylistRecord,
  deleteSongRecord,
  getAllPlaylists,
  getAllSongs,
  getOfflineBlobStats,
  putPlaylist,
  putSong,
  putSongsBatch,
  saveOfflineAudioBlob,
} from './services/offlineDb';
import { EqPresetId, Playlist, Song, ThemeId } from './types/music';
import { parseMp3Id3Tags } from './utils/id3Parser';
import { formatSongTitle, inferTamilMetadata } from './utils/tamilMetadata';

const PLAYBACK_RATES = [1, 1.25, 1.5, 0.75] as const;
const SLEEP_TIMERS = [0, 15, 30, 60] as const;
const LAST_CATEGORY_KEY = 'isaimazhai_last_category';
const LAST_DEVOTIONAL_SUB_KEY = 'isaimazhai_last_devotional_sub';
const LAST_SONG_KEY = 'isaimazhai_last_song_id';
const APK_DOWNLOADED_KEY = 'isaimazhai_apk_downloaded';

function detectInstalledAppContext(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const androidWebView = /;\s*wv\)/i.test(window.navigator.userAgent);
  const fromAndroidApp =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  return standalone || androidWebView || fromAndroidApp;
}

function readApkDownloaded(): boolean {
  try {
    return (
      localStorage.getItem(APK_DOWNLOADED_KEY) === '1' ||
      localStorage.getItem('isaimazhai_pwa_installed') === '1'
    );
  } catch {
    return false;
  }
}

type SongCategoryId =
  | 'new'
  | 'old'
  | 'classic'
  | 'devotional'
  | 'agent'
  | 'ragam'
  | 'capture'
  | 'developer';
type DevotionalSubId = 'hindu' | 'islamic' | 'christian';

const DEVOTIONAL_FOLDER_MAP: Record<DevotionalSubId, string> = {
  hindu: DEVOTIONAL_HINDU_FOLDER_ID,
  islamic: DEVOTIONAL_ISLAMIC_FOLDER_ID,
  christian: DEVOTIONAL_CHRISTIAN_FOLDER_ID,
};

function shuffleSongs(list: Song[]): Song[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function readSavedCategory(): SongCategoryId | null {
  try {
    const saved = localStorage.getItem(LAST_CATEGORY_KEY);
    if (
      saved === 'new' ||
      saved === 'old' ||
      saved === 'classic' ||
      saved === 'devotional'
    ) {
      return saved;
    }
  } catch {
    // ignore storage read error
  }
  return null;
}

function readSavedDevotionalSub(): DevotionalSubId | null {
  try {
    const saved = localStorage.getItem(LAST_DEVOTIONAL_SUB_KEY);
    if (saved === 'hindu' || saved === 'islamic' || saved === 'christian') {
      return saved;
    }
  } catch {
    // ignore storage read error
  }
  return null;
}

export default function App() {
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = localStorage.getItem('isaidrive_theme') as ThemeId | null;
    return saved && THEMES[saved] ? saved : 'obsidian-lime';
  });
  const theme = THEMES[themeId];

  const [songs, setSongs] = useState<Song[]>([]);
  const [new2kSongs, setNew2kSongs] = useState<Song[]>([]);
  const [classicSongs, setClassicSongs] = useState<Song[]>([]);
  const [devotionalCatalogs, setDevotionalCatalogs] = useState<Record<DevotionalSubId, Song[]>>({
    hindu: [],
    islamic: [],
    christian: [],
  });
  const [selectedCategory, setSelectedCategory] = useState<SongCategoryId | null>(readSavedCategory);
  const [devotionalSub, setDevotionalSub] = useState<DevotionalSubId | null>(readSavedDevotionalSub);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState<boolean>(false);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [offlineBytes, setOfflineBytes] = useState<number>(0);
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [isLoadingDrive, setIsLoadingDrive] = useState<boolean>(true);
  const [isLoadingNew2k, setIsLoadingNew2k] = useState<boolean>(false);
  const [isLoadingClassic, setIsLoadingClassic] = useState<boolean>(false);
  const [isLoadingDevotional, setIsLoadingDevotional] = useState<boolean>(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [new2kError, setNew2kError] = useState<string | null>(null);
  const [classicError, setClassicError] = useState<string | null>(null);
  const [devotionalError, setDevotionalError] = useState<string | null>(null);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, number>>({});
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
  const [scrollToPlayingTrigger, setScrollToPlayingTrigger] = useState<number>(0);
  const [isExited, setIsExited] = useState<boolean>(false);
  const restoredLastSongRef = useRef<boolean>(false);

  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [aiAgentModalOpen, setAiAgentModalOpen] = useState(false);
  const [ragamModalOpen, setRagamModalOpen] = useState(false);
  const [captureModalOpen, setCaptureModalOpen] = useState(false);
  const [developerModalOpen, setDeveloperModalOpen] = useState(false);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [deletePlaylistTarget, setDeletePlaylistTarget] = useState<Playlist | null>(null);
  const [isPlaybackZoomed, setIsPlaybackZoomed] = useState(false);
  const [zoomSuppressedUntilMs, setZoomSuppressedUntilMs] = useState(0);
  const [hasDownloadedApk, setHasDownloadedApk] = useState<boolean>(
    () => detectInstalledAppContext() || readApkDownloaded()
  );
  const [userStats, setUserStats] = useState<AppUserStats | null>(null);

  useEffect(() => {
    const mode = detectDeviceUsageMode(hasDownloadedApk);
    let cancelled = false;
    void syncAndFetchUserStats(mode).then((stats) => {
      if (!cancelled && stats) {
        setUserStats(stats);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hasDownloadedApk]);

  useEffect(() => {
    if (detectInstalledAppContext()) {
      setHasDownloadedApk(true);
    }
    const navWithRelated = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ id?: string; url?: string }>>;
    };
    navWithRelated.getInstalledRelatedApps?.()
      .then((apps) => {
        if (Array.isArray(apps) && apps.length > 0) {
          setHasDownloadedApk(true);
        }
      })
      .catch(() => {
        // ignore unsupported browser API errors
      });
    const onAppInstalled = () => setHasDownloadedApk(true);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => window.removeEventListener('appinstalled', onAppInstalled);
  }, []);

  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  // Sync dark/light mode CSS variables & mobile PWA theme-color
  useEffect(() => {
    localStorage.setItem('isaidrive_theme', themeId);
    const root = document.documentElement;
    root.classList.toggle('dark', theme.isDark);
    root.style.setProperty('--app-bg', theme.appBg);
    root.style.setProperty('--app-text', theme.textPrimary);
    root.style.setProperty('--accent-primary', theme.accent);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme.appBg);
    }
  }, [themeId, theme]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const updateAllCatalogLists = useCallback((updater: (list: Song[]) => Song[]) => {
    setSongs(updater);
    setNew2kSongs(updater);
    setClassicSongs(updater);
    setDevotionalCatalogs((prev) => ({
      hindu: updater(prev.hindu),
      islamic: updater(prev.islamic),
      christian: updater(prev.christian),
    }));
  }, []);

  const refreshOfflineStats = useCallback(async () => {
    try {
      const { cachedIds, totalBytes } = await getOfflineBlobStats();
      setOfflineBytes(totalBytes);
      updateAllCatalogLists((prev) =>
        prev.map((s) =>
          s.isOfflineCached === cachedIds.has(s.id)
            ? s
            : { ...s, isOfflineCached: cachedIds.has(s.id) }
        )
      );
    } catch {
      // ignore IndexedDB stat read error
    }
  }, [updateAllCatalogLists]);

  const loadPublicDriveCatalog = useCallback(
    async (forceRefresh = false, initialLocalSongs?: Song[]) => {
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const stats = await getOfflineBlobStats();
        const baseline = initialLocalSongs ?? songs;
        const driveSongs = await fetchPublicDriveSongs(
          DEFAULT_DRIVE_FOLDER_ID,
          baseline,
          stats.cachedIds,
          forceRefresh
        );

        // Preserve any locally imported MP3s alongside the public Google Drive folder tracks, shuffled per refresh
        const localOnly = baseline.filter((s) => s.source === 'local');
        const combined = shuffleSongs([...localOnly, ...driveSongs]);

        await putSongsBatch(driveSongs);
        setSongs(combined);
        setOfflineBytes(stats.totalBytes);

        if (forceRefresh) {
          notify(TA.toasts.loadedDrive(driveSongs.length), 'info');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : TA.toasts.folderError;
        setDriveError(msg);
      } finally {
        setIsLoadingDrive(false);
      }
    },
    [notify, songs]
  );

  const loadNew2kCatalog = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingNew2k(true);
      setNew2kError(null);
      try {
        const [stats, storedSongs] = await Promise.all([
          getOfflineBlobStats(),
          getAllSongs().catch(() => [] as Song[]),
        ]);
        const baseline = new2kSongs.length > 0 ? new2kSongs : storedSongs;
        const fetched = await fetchPublicDriveSongs(
          NEW_2K_DRIVE_FOLDER_ID,
          baseline,
          stats.cachedIds,
          forceRefresh
        );
        const shuffled = shuffleSongs(fetched);
        await putSongsBatch(fetched);
        setNew2kSongs(shuffled);
        setOfflineBytes(stats.totalBytes);

        for (const s of shuffled.slice(0, 2)) {
          if (!s.isOfflineCached && s.driveFileId) {
            prefetchPublicDriveSong(s.driveFileId);
          }
        }

        if (forceRefresh) {
          notify(TA.toasts.loadedDrive(fetched.length), 'info');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : TA.toasts.folderError;
        setNew2kError(msg);
      } finally {
        setIsLoadingNew2k(false);
      }
    },
    [new2kSongs, notify]
  );

  const loadClassicCatalog = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingClassic(true);
      setClassicError(null);
      try {
        const [stats, storedSongs] = await Promise.all([
          getOfflineBlobStats(),
          getAllSongs().catch(() => [] as Song[]),
        ]);
        const baseline = classicSongs.length > 0 ? classicSongs : storedSongs;
        const fetched = await fetchPublicDriveSongs(
          CLASSIC_DRIVE_FOLDER_ID,
          baseline,
          stats.cachedIds,
          forceRefresh
        );
        const shuffled = shuffleSongs(fetched);
        await putSongsBatch(fetched);
        setClassicSongs(shuffled);
        setOfflineBytes(stats.totalBytes);

        for (const s of shuffled.slice(0, 2)) {
          if (!s.isOfflineCached && s.driveFileId) {
            prefetchPublicDriveSong(s.driveFileId);
          }
        }

        if (forceRefresh) {
          notify(TA.toasts.loadedDrive(fetched.length), 'info');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : TA.toasts.folderError;
        setClassicError(msg);
      } finally {
        setIsLoadingClassic(false);
      }
    },
    [classicSongs, notify]
  );

  const loadDevotionalSubCatalog = useCallback(
    async (sub: DevotionalSubId, forceRefresh = false) => {
      setIsLoadingDevotional(true);
      setDevotionalError(null);
      try {
        const [stats, storedSongs] = await Promise.all([
          getOfflineBlobStats(),
          getAllSongs().catch(() => [] as Song[]),
        ]);
        const currentList = devotionalCatalogs[sub];
        const baseline = currentList.length > 0 ? currentList : storedSongs;
        const fetched = await fetchPublicDriveSongs(
          DEVOTIONAL_FOLDER_MAP[sub],
          baseline,
          stats.cachedIds,
          forceRefresh
        );

        const shuffled = shuffleSongs(fetched);
        await putSongsBatch(fetched);
        setDevotionalCatalogs((prev) => ({ ...prev, [sub]: shuffled }));
        setOfflineBytes(stats.totalBytes);

        // Pre-warm first 2 songs for instant playback
        for (const s of shuffled.slice(0, 2)) {
          if (!s.isOfflineCached && s.driveFileId) {
            prefetchPublicDriveSong(s.driveFileId);
          }
        }

        if (forceRefresh) {
          notify(TA.toasts.loadedDrive(fetched.length), 'info');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : TA.toasts.folderError;
        setDevotionalError(msg);
      } finally {
        setIsLoadingDevotional(false);
      }
    },
    [devotionalCatalogs, notify]
  );

  const handleSelectDevotionalSub = useCallback(
    (sub: DevotionalSubId) => {
      setDevotionalSub(sub);
      setShowFavoritesOnly(false);
      try {
        localStorage.setItem(LAST_DEVOTIONAL_SUB_KEY, sub);
      } catch {
        // ignore storage write error
      }
      if (devotionalCatalogs[sub].length === 0) {
        void loadDevotionalSubCatalog(sub, false);
      }
    },
    [devotionalCatalogs, loadDevotionalSubCatalog]
  );

  const handleSelectCategory = useCallback(
    (category: SongCategoryId | null) => {
      if (category === 'agent') {
        setRagamModalOpen(false);
        setCaptureModalOpen(false);
        setDeveloperModalOpen(false);
        setAiAgentModalOpen((prev) => !prev);
        return;
      }
      if (category === 'ragam') {
        setAiAgentModalOpen(false);
        setCaptureModalOpen(false);
        setDeveloperModalOpen(false);
        setRagamModalOpen((prev) => !prev);
        return;
      }
      if (category === 'capture') {
        setAiAgentModalOpen(false);
        setRagamModalOpen(false);
        setDeveloperModalOpen(false);
        setCaptureModalOpen((prev) => !prev);
        return;
      }
      if (category === 'developer') {
        setAiAgentModalOpen(false);
        setRagamModalOpen(false);
        setCaptureModalOpen(false);
        setDeveloperModalOpen((prev) => !prev);
        return;
      }
      if (category) {
        setIsPlaybackZoomed(false);
        setZoomSuppressedUntilMs(Date.now() + 4800);
      }
      setSelectedCategory(category);
      setShowFavoritesOnly(false);
      try {
        if (category) {
          localStorage.setItem(LAST_CATEGORY_KEY, category);
        } else {
          localStorage.removeItem(LAST_CATEGORY_KEY);
        }
      } catch {
        // ignore storage write error
      }
      if (category === 'devotional') {
        // Ask Hindu / Islamic / Christian inside the list when Devotional circle is tapped
        setDevotionalSub(null);
        try {
          localStorage.removeItem(LAST_DEVOTIONAL_SUB_KEY);
        } catch {
          // ignore
        }
      } else if (category === 'new' && new2kSongs.length === 0) {
        void loadNew2kCatalog(false);
      } else if (category === 'old' && songs.length === 0) {
        void loadPublicDriveCatalog(false);
      } else if (category === 'classic' && classicSongs.length === 0) {
        void loadClassicCatalog(false);
      }
    },
    [
      classicSongs.length,
      loadClassicCatalog,
      loadNew2kCatalog,
      loadPublicDriveCatalog,
      new2kSongs.length,
      songs.length,
    ]
  );

  // Instant boot: restore cached songs/playlists from IndexedDB AND pre-fetch Old + Devotional Drive catalogs silently
  useEffect(() => {
    let active = true;
    (async () => {
      let restoredSongs: Song[] = [];
      try {
        const [storedSongs, storedPlaylists, stats] = await Promise.all([
          getAllSongs(),
          getAllPlaylists(),
          getOfflineBlobStats(),
        ]);
        if (!active) return;
        restoredSongs = storedSongs.map((s) => ({
          ...s,
          title: formatSongTitle(s.title),
          isOfflineCached: stats.cachedIds.has(s.id),
        }));
        setPlaylists(storedPlaylists.sort((a, b) => b.updatedAt - a.updatedAt));
        setOfflineBytes(stats.totalBytes);
      } catch {
        // Fresh IndexedDB
      }

      if (!active) return;
      try {
        const stats = await getOfflineBlobStats();
        const [driveSongs, fetchedNew2kSongs, fetchedClassicSongs, hinduSongs, islamicSongs, christianSongs] = await Promise.all([
          fetchPublicDriveSongs(DEFAULT_DRIVE_FOLDER_ID, restoredSongs, stats.cachedIds, false),
          fetchPublicDriveSongs(NEW_2K_DRIVE_FOLDER_ID, restoredSongs, stats.cachedIds, false).catch(
            () => [] as Song[]
          ),
          fetchPublicDriveSongs(CLASSIC_DRIVE_FOLDER_ID, restoredSongs, stats.cachedIds, false).catch(
            () => [] as Song[]
          ),
          fetchPublicDriveSongs(DEVOTIONAL_HINDU_FOLDER_ID, restoredSongs, stats.cachedIds, false).catch(
            () => [] as Song[]
          ),
          fetchPublicDriveSongs(DEVOTIONAL_ISLAMIC_FOLDER_ID, restoredSongs, stats.cachedIds, false).catch(
            () => [] as Song[]
          ),
          fetchPublicDriveSongs(DEVOTIONAL_CHRISTIAN_FOLDER_ID, restoredSongs, stats.cachedIds, false).catch(
            () => [] as Song[]
          ),
        ]);
        if (!active) return;
        const localOnly = restoredSongs.filter((s) => s.source === 'local');
        const combinedOld = shuffleSongs([...localOnly, ...driveSongs]);
        const shuffledNew2k = shuffleSongs(fetchedNew2kSongs);
        const shuffledClassic = shuffleSongs(fetchedClassicSongs);
        const shuffledHindu = shuffleSongs(hinduSongs);
        const shuffledIslamic = shuffleSongs(islamicSongs);
        const shuffledChristian = shuffleSongs(christianSongs);
        await putSongsBatch([
          ...driveSongs,
          ...fetchedNew2kSongs,
          ...fetchedClassicSongs,
          ...hinduSongs,
          ...islamicSongs,
          ...christianSongs,
        ]);
        setSongs(combinedOld);
        setNew2kSongs(shuffledNew2k);
        setClassicSongs(shuffledClassic);
        setDevotionalCatalogs({
          hindu: shuffledHindu,
          islamic: shuffledIslamic,
          christian: shuffledChristian,
        });
        setOfflineBytes(stats.totalBytes);
        // Pre-warm first songs so tapping Play starts instantaneously
        for (const s of [
          ...combinedOld.slice(0, 2),
          ...shuffledNew2k.slice(0, 1),
          ...shuffledClassic.slice(0, 1),
          ...shuffledHindu.slice(0, 1),
        ]) {
          if (!s.isOfflineCached && s.driveFileId) {
            prefetchPublicDriveSong(s.driveFileId);
          }
        }
      } catch (err: unknown) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : TA.toasts.folderError;
        setDriveError(msg);
      } finally {
        if (active) setIsLoadingDrive(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const songsById = useMemo(() => {
    const map = new Map<string, Song>();
    for (const s of songs) map.set(s.id, s);
    for (const s of new2kSongs) map.set(s.id, s);
    for (const s of classicSongs) map.set(s.id, s);
    for (const s of devotionalCatalogs.hindu) map.set(s.id, s);
    for (const s of devotionalCatalogs.islamic) map.set(s.id, s);
    for (const s of devotionalCatalogs.christian) map.set(s.id, s);
    return map;
  }, [songs, new2kSongs, classicSongs, devotionalCatalogs]);

  const allCatalogSongs = useMemo(() => Array.from(songsById.values()), [songsById]);

  const favoriteSongs = useMemo(
    () => allCatalogSongs.filter((s) => s.favorite),
    [allCatalogSongs]
  );

  const activeListSongs = useMemo(() => {
    if (showFavoritesOnly) return favoriteSongs;
    if (selectedCategory === 'new') return new2kSongs;
    if (selectedCategory === 'old') return songs;
    if (selectedCategory === 'classic') return classicSongs;
    if (selectedCategory === 'devotional') {
      return devotionalSub ? devotionalCatalogs[devotionalSub] : [];
    }
    return [];
  }, [
    showFavoritesOnly,
    favoriteSongs,
    selectedCategory,
    new2kSongs,
    songs,
    classicSongs,
    devotionalSub,
    devotionalCatalogs,
  ]);

  const activeIsLoading = showFavoritesOnly
    ? false
    : selectedCategory === 'devotional'
    ? devotionalSub
      ? isLoadingDevotional
      : false
    : selectedCategory === 'new'
    ? isLoadingNew2k
    : selectedCategory === 'classic'
    ? isLoadingClassic
    : selectedCategory === 'old'
    ? isLoadingDrive
    : false;
  const activeDriveError = showFavoritesOnly
    ? null
    : selectedCategory === 'devotional'
    ? devotionalSub
      ? devotionalError
      : null
    : selectedCategory === 'new'
    ? new2kError
    : selectedCategory === 'classic'
    ? classicError
    : selectedCategory === 'old'
    ? driveError
    : null;

  const handleSongUpdated = useCallback(
    (updated: Song) => {
      updateAllCatalogLists((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      void putSong(updated);
    },
    [updateAllCatalogLists]
  );

  const player = useAudioPlayer({
    songsById,
    onSongUpdated: handleSongUpdated,
    onNotify: notify,
    fastAnalysisUpdates: ragamModalOpen,
  });

  // Remember the last played song whenever it changes
  useEffect(() => {
    if (!player.currentSongId) return;
    try {
      localStorage.setItem(LAST_SONG_KEY, player.currentSongId);
    } catch {
      // ignore storage write error
    }
  }, [player.currentSongId]);

  // Restore last played song onto the player screen on app reopen (ready to play in one tap)
  useEffect(() => {
    if (restoredLastSongRef.current || player.currentSongId || songsById.size === 0) return;
    try {
      const savedSongId = localStorage.getItem(LAST_SONG_KEY);
      if (savedSongId && songsById.has(savedSongId)) {
        restoredLastSongRef.current = true;
        const queueSource =
          activeListSongs.length > 0 && activeListSongs.some((s) => s.id === savedSongId)
            ? activeListSongs
            : new2kSongs.some((s) => s.id === savedSongId)
            ? new2kSongs
            : classicSongs.some((s) => s.id === savedSongId)
            ? classicSongs
            : devotionalCatalogs.hindu.some((s) => s.id === savedSongId)
            ? devotionalCatalogs.hindu
            : devotionalCatalogs.islamic.some((s) => s.id === savedSongId)
            ? devotionalCatalogs.islamic
            : devotionalCatalogs.christian.some((s) => s.id === savedSongId)
            ? devotionalCatalogs.christian
            : songs;
        player.restoreSong(
          savedSongId,
          queueSource.map((s) => s.id)
        );
      }
    } catch {
      // ignore storage read error
    }
  }, [activeListSongs, classicSongs, devotionalCatalogs, new2kSongs, player, songs, songsById]);

  // When the user stops exploring the app while a song is playing, automatically return to the playing song's list & scroll to it
  useEffect(() => {
    if (
      !player.isPlaying ||
      !player.currentSongId ||
      aiAgentModalOpen ||
      ragamModalOpen ||
      captureModalOpen ||
      developerModalOpen ||
      isExited ||
      Boolean(editingSong) ||
      createPlaylistOpen ||
      Boolean(deletePlaylistTarget)
    ) {
      return;
    }

    const playingId = player.currentSongId;
    const IDLE_RETURN_MS = 4500;
    let idleTimer: number | null = null;

    const returnToPlayingSongList = () => {
      // Do not interrupt if the user is focused inside a text input (e.g., Search)
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
        (activeEl as HTMLInputElement).type !== 'range'
      ) {
        return;
      }

      const inHindu = devotionalCatalogs.hindu.some((s) => s.id === playingId);
      const inIslamic = devotionalCatalogs.islamic.some((s) => s.id === playingId);
      const inChristian = devotionalCatalogs.christian.some((s) => s.id === playingId);
      const inNew2k = new2kSongs.some((s) => s.id === playingId);
      const inClassic = classicSongs.some((s) => s.id === playingId);
      const inOld = songs.some((s) => s.id === playingId);

      const playingIsInCurrentList = activeListSongs.some((s) => s.id === playingId);

      if (!playingIsInCurrentList) {
        setShowFavoritesOnly(false);
        if (inHindu) {
          setSelectedCategory('devotional');
          setDevotionalSub('hindu');
        } else if (inIslamic) {
          setSelectedCategory('devotional');
          setDevotionalSub('islamic');
        } else if (inChristian) {
          setSelectedCategory('devotional');
          setDevotionalSub('christian');
        } else if (inNew2k) {
          setSelectedCategory('new');
        } else if (inClassic) {
          setSelectedCategory('classic');
        } else if (inOld) {
          setSelectedCategory('old');
        }
      }

      setScrollToPlayingTrigger((n) => n + 1);
    };

    const scheduleIdleReturn = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(returnToPlayingSongList, IDLE_RETURN_MS);
    };

    const onUserExplore = () => {
      scheduleIdleReturn();
    };

    // Start countdown immediately in case user already navigated away or scrolled
    scheduleIdleReturn();

    window.addEventListener('pointerdown', onUserExplore, { passive: true });
    window.addEventListener('touchstart', onUserExplore, { passive: true });
    window.addEventListener('wheel', onUserExplore, { passive: true });
    window.addEventListener('keydown', onUserExplore);
    window.addEventListener('scroll', onUserExplore, { capture: true, passive: true });

    return () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      window.removeEventListener('pointerdown', onUserExplore);
      window.removeEventListener('touchstart', onUserExplore);
      window.removeEventListener('wheel', onUserExplore);
      window.removeEventListener('keydown', onUserExplore);
      window.removeEventListener('scroll', onUserExplore, true);
    };
  }, [
    player.isPlaying,
    player.currentSongId,
    isExited,
    editingSong,
    createPlaylistOpen,
    deletePlaylistTarget,
    activeListSongs,
    new2kSongs,
    classicSongs,
    devotionalCatalogs,
    aiAgentModalOpen,
    ragamModalOpen,
    captureModalOpen,
    developerModalOpen,
    songs,
  ]);

  const handleTransposeChange = useCallback(
    (semitones: number) => {
      const applied = player.setTranspose(semitones);
      const label = applied > 0 ? `+${applied}` : `${applied}`;
      notify(
        applied === 0
          ? 'சுருதி மாற்றம் இயல்பான நிலைக்கு (0) மீட்டமைக்கப்பட்டது.'
          : `பாடல் சுருதி ${label} Transpose ஆக மாற்றப்பட்டது.`,
        'info'
      );
    },
    [notify, player]
  );

  const handleAgentAction = useCallback(
    (action: AgentAction) => {
      switch (action.type) {
        case 'set_transpose': {
          const val = Number(action.value ?? 0);
          if (Number.isFinite(val)) {
            handleTransposeChange(val);
          }
          break;
        }
        case 'play_song': {
          const songId = String(action.value || '');
          if (songId) {
            player.playSong(songId);
            setAiAgentModalOpen(false);
          }
          break;
        }
        case 'toggle_play':
          void player.togglePlayPause();
          break;
        case 'next_song':
          player.playNext();
          break;
        case 'prev_song':
          player.playPrev();
          break;
        case 'open_modal': {
          const target = String(action.value || '');
          setAiAgentModalOpen(false);
          if (target === 'ragam') setRagamModalOpen(true);
          else if (target === 'capture') setCaptureModalOpen(true);
          else if (target === 'developer') setDeveloperModalOpen(true);
          break;
        }
        case 'set_category': {
          const cat = action.value as SongCategoryId;
          if (cat) {
            setAiAgentModalOpen(false);
            handleSelectCategory(cat);
          }
          break;
        }
        case 'set_theme': {
          const id = action.value as ThemeId;
          if (id && THEMES[id]) {
            setThemeId(id);
          }
          break;
        }
        case 'set_eq': {
          const preset = action.value as EqPresetId;
          if (preset) player.applyEqPreset(preset);
          break;
        }
        case 'set_sleep': {
          const min = Number(action.value ?? 0);
          if (Number.isFinite(min)) player.setSleepTimer(min);
          break;
        }
      }
    },
    [handleSelectCategory, handleTransposeChange, player]
  );

  const suppressPlaybackZoom = useCallback((durationMs = 4800, collapseIfZoomed = false) => {
    if (collapseIfZoomed) {
      setIsPlaybackZoomed(false);
    }
    setZoomSuppressedUntilMs(Date.now() + durationMs);
  }, []);

  // Automatically zoom player stage when continuous playback starts; revert smoothly if playback stops
  useEffect(() => {
    const hasBlockingModal =
      aiAgentModalOpen ||
      ragamModalOpen ||
      captureModalOpen ||
      developerModalOpen ||
      isExited ||
      Boolean(editingSong) ||
      createPlaylistOpen ||
      Boolean(deletePlaylistTarget);

    if (hasBlockingModal || !player.currentSongId) {
      setIsPlaybackZoomed(false);
      return;
    }

    if (player.isPlaying) {
      // Do not interrupt if user is typing in Search input
      const activeEl = document.activeElement;
      const isTyping =
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
        (activeEl as HTMLInputElement).type !== 'range';
      if (isTyping) {
        return;
      }

      const now = Date.now();
      const delayMs = Math.max(1200, zoomSuppressedUntilMs - now);
      const zoomInTimer = window.setTimeout(() => {
        const currentFocus = document.activeElement;
        const stillTyping =
          currentFocus &&
          (currentFocus.tagName === 'INPUT' || currentFocus.tagName === 'TEXTAREA') &&
          (currentFocus as HTMLInputElement).type !== 'range';
        if (stillTyping) {
          setZoomSuppressedUntilMs(Date.now() + 4800);
          return;
        }
        setIsPlaybackZoomed(true);
      }, delayMs);
      return () => window.clearTimeout(zoomInTimer);
    }

    // If not playing continuously, wait briefly (longer during track-to-track buffering) then revert
    const revertDelayMs = player.isBuffering ? 4500 : 1500;
    const zoomOutTimer = window.setTimeout(() => {
      setIsPlaybackZoomed(false);
    }, revertDelayMs);
    return () => window.clearTimeout(zoomOutTimer);
  }, [
    player.isPlaying,
    player.isBuffering,
    player.currentSongId,
    aiAgentModalOpen,
    ragamModalOpen,
    captureModalOpen,
    developerModalOpen,
    isExited,
    editingSong,
    createPlaylistOpen,
    deletePlaylistTarget,
    zoomSuppressedUntilMs,
  ]);

  // Allow Escape key to minimize zoomed player back to original size
  useEffect(() => {
    if (!isPlaybackZoomed) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        suppressPlaybackZoom(4800, true);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [isPlaybackZoomed, suppressPlaybackZoom]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        void player.togglePlayPause();
      } else if (e.code === 'ArrowRight' && player.currentSong) {
        player.seekTo(player.currentTime + 5);
      } else if (e.code === 'ArrowLeft' && player.currentSong) {
        player.seekTo(Math.max(0, player.currentTime - 5));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player]);

  // Save a public Drive MP3 into IndexedDB for 100% offline playback
  const handleCacheOffline = useCallback(
    async (song: Song) => {
      if (song.isOfflineCached) {
        notify(TA.toasts.alreadyOffline(formatSongTitle(song.title)), 'info');
        return;
      }
      if (!song.driveFileId) return;

      setDownloadingIds((prev) => ({ ...prev, [song.id]: 1 }));
      try {
        const blob = await downloadPublicDriveAudioBlob(song.driveFileId, (pct) => {
          setDownloadingIds((prev) => ({ ...prev, [song.id]: pct }));
        });
        await saveOfflineAudioBlob(song.id, blob);

        const id3 = await parseMp3Id3Tags(blob);
        const updated: Song = {
          ...song,
          isOfflineCached: true,
          sizeBytes: blob.size || song.sizeBytes,
          singers: song.singers || id3.artist || '',
          movie: song.movie === 'தமிழ் தொகுப்பு' && id3.album ? id3.album : song.movie,
          composer: song.composer === 'தமிழ் இசை' && id3.composer ? id3.composer : song.composer,
          year: song.year || id3.year || '',
          coverArt:
            !song.coverArt.startsWith('data:') && id3.coverArtDataUrl
              ? id3.coverArtDataUrl
              : song.coverArt,
        };
        await putSong(updated);
        updateAllCatalogLists((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        await refreshOfflineStats();
        notify(TA.toasts.savedOffline(formatSongTitle(updated.title)), 'info');
      } catch {
        notify(TA.toasts.streamError, 'error');
      } finally {
        setDownloadingIds((prev) => {
          const next = { ...prev };
          delete next[song.id];
          return next;
        });
      }
    },
    [notify, refreshOfflineStats, updateAllCatalogLists]
  );

  const handleRemoveOfflineCache = useCallback(
    async (song: Song) => {
      if (song.source === 'local') {
        await deleteSongRecord(song.id);
        setSongs((prev) => prev.filter((s) => s.id !== song.id));
        await refreshOfflineStats();
        notify(TA.toasts.clearedOffline(formatSongTitle(song.title)), 'info');
      } else {
        await deleteOfflineAudioBlob(song.id);
        const updated = { ...song, isOfflineCached: false };
        await putSong(updated);
        updateAllCatalogLists((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        await refreshOfflineStats();
        notify(TA.toasts.clearedOffline(formatSongTitle(song.title)), 'info');
      }
    },
    [notify, refreshOfflineStats, updateAllCatalogLists]
  );

  const handleLocalFilesImport = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const imported: Song[] = [];

      for (const file of Array.from(files)) {
        if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(file.name)) {
          continue;
        }
        const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const inferred = inferTamilMetadata(file.name, 'தமிழ் பாடல்கள்');
        const id3 = await parseMp3Id3Tags(file);

        const song: Song = {
          id,
          source: 'local',
          fileName: file.name,
          mimeType: file.type || 'audio/mpeg',
          sizeBytes: file.size,
          durationSec: 0,
          folderPath: 'உள்ளூர் ஆஃப்லைன்',
          addedAt: Date.now(),
          title: formatSongTitle(id3.title || inferred.title),
          movie: id3.album || inferred.movie,
          composer: id3.composer || inferred.composer,
          singers: id3.artist || '',
          year: id3.year || inferred.year,
          era: inferred.era,
          mood: inferred.mood,
          tags: inferred.tags,
          coverArt: id3.coverArtDataUrl || inferred.coverArt,
          favorite: false,
          isOfflineCached: true,
          playCount: 0,
        };

        await saveOfflineAudioBlob(id, file);
        await putSong(song);
        imported.push(song);
      }

      if (imported.length > 0) {
        setSongs((prev) => [...imported, ...prev]);
        await refreshOfflineStats();
        notify(TA.toasts.importedLocal(imported.length), 'info');
      }
    },
    [notify, refreshOfflineStats]
  );

  const handleToggleFavorite = useCallback(
    (songId: string) => {
      const target = songsById.get(songId);
      if (!target) return;
      handleSongUpdated({ ...target, favorite: !target.favorite });
    },
    [handleSongUpdated, songsById]
  );

  const handleCreatePlaylist = useCallback(
    async (name: string, description: string, coverArt: string) => {
      const pl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        description,
        coverArt,
        songIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await putPlaylist(pl);
      setPlaylists((prev) => [pl, ...prev]);
      notify(TA.toasts.playlistCreated(name), 'info');
    },
    [notify]
  );

  const handleDeletePlaylist = useCallback(
    async (id: string) => {
      await deletePlaylistRecord(id);
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      notify(TA.toasts.playlistDeleted, 'info');
    },
    [notify]
  );

  const handleAddSongToPlaylist = useCallback(
    async (playlistId: string, songId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const merged = Array.from(new Set([...target.songIds, songId]));
      const updated: Playlist = { ...target, songIds: merged, updatedAt: Date.now() };
      await putPlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
      notify(TA.toasts.addedToPlaylist(target.name), 'info');
    },
    [notify, playlists]
  );

  const handleSaveSongTags = useCallback(
    async (
      songId: string,
      patch: Partial<
        Pick<Song, 'title' | 'movie' | 'composer' | 'singers' | 'year' | 'era' | 'mood' | 'tags' | 'coverArt'>
      >
    ) => {
      const target = songsById.get(songId);
      if (!target) return;
      const updated: Song = { ...target, ...patch };
      await putSong(updated);
      updateAllCatalogLists((prev) => prev.map((s) => (s.id === songId ? updated : s)));
      notify(TA.toasts.metadataSaved, 'info');
    },
    [notify, songsById, updateAllCatalogLists]
  );

  const handleExitApp = useCallback(() => {
    player.stopPlayback();
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
    try {
      window.close();
    } catch {
      // Browser tab may restrict window.close()
    }
    window.setTimeout(() => {
      if (!window.closed) {
        setIsExited(true);
      }
    }, 180);
  }, [player]);

  if (isExited) {
    return (
      <div
        className="h-dvh w-full flex flex-col items-center justify-center p-6 text-center transition-colors duration-300"
        style={{
          backgroundColor: theme.appBg,
          color: theme.textPrimary,
        }}
      >
        <div
          className="w-full max-w-xs rounded-2xl p-6 border shadow-2xl flex flex-col items-center gap-3"
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
          }}
        >
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center"
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.accent,
            }}
          >
            <LogOut className="w-5 h-5" />
          </div>
          <h1 className="font-display text-base font-bold">{TA.pwa.exitedTitle}</h1>
          <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
            {TA.pwa.exitedSub}
          </p>
          <button
            type="button"
            onClick={() => setIsExited(false)}
            className="mt-1 w-full py-2.5 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentText,
            }}
          >
            {TA.pwa.reopenApp}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="h-[100dvh] w-full overflow-hidden overscroll-none flex flex-col transition-colors duration-200"
      style={{
        backgroundColor: theme.appBg,
        color: theme.textPrimary,
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* Hidden Local MP3 File Input */}
      <input
        ref={localFileInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg"
        className="hidden"
        onChange={(e) => {
          void handleLocalFilesImport(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Minimal Full-Screen Top Bar — Brand + Install/Fullscreen + Theme Switcher */}
      <header
        className={`shrink-0 z-30 backdrop-blur-md transition-all duration-500 ease-out ${
          isPlaybackZoomed
            ? 'max-h-0 opacity-0 border-b-0 pointer-events-none overflow-hidden'
            : 'max-h-20 opacity-100 border-b overflow-visible'
        }`}
        style={{
          backgroundColor: theme.isDark ? `${theme.appBg}EB` : `${theme.surface}EB`,
          borderColor: theme.border,
        }}
      >
        <div className="max-w-[520px] md:max-w-[620px] mx-auto px-2.5 sm:px-3.5 h-[58px] sm:h-[62px] flex items-center justify-between gap-2">
          <div
            className={`flex items-center shrink-0 ${
              theme.isDark ? 'rounded-lg bg-white/95 px-2 py-0.5 shadow-sm' : ''
            }`}
          >
            <img
              src="/assets/brand-logo.png"
              alt={`${TA.brandFirst} ${TA.brandSecond}`}
              className="h-[43px] sm:h-[48px] w-auto max-w-[198px] sm:max-w-[232px] object-contain"
              style={theme.isDark ? undefined : { mixBlendMode: 'multiply' }}
            />
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5">
            <a
              href="/api/app/download"
              download="இசை மழை.apk"
              onClick={(e) => {
                if (detectInstalledAppContext() || hasDownloadedApk) {
                  e.preventDefault();
                  notify('இந்த செயலி ஏற்கனவே உங்கள் சாதனத்தில் நிறுவப்பட்டுள்ளது.', 'info');
                  return;
                }
                try {
                  localStorage.setItem(APK_DOWNLOADED_KEY, '1');
                } catch {
                  // ignore storage error
                }
                window.setTimeout(() => setHasDownloadedApk(true), 200);
                notify('செயலி பதிவிறக்கம் தொடங்கியது...', 'info');
              }}
              className="w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors hover:opacity-90"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              title={
                hasDownloadedApk
                  ? 'இந்த செயலி ஏற்கனவே உங்கள் சாதனத்தில் நிறுவப்பட்டுள்ளது.'
                  : TA.pwa.downloadAppHint
              }
              aria-label={
                hasDownloadedApk
                  ? 'இந்த செயலி ஏற்கனவே உங்கள் சாதனத்தில் நிறுவப்பட்டுள்ளது.'
                  : TA.pwa.downloadAppHint
              }
            >
              <Download className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => {
                setRefreshTrigger((n) => n + 1);
                if ('serviceWorker' in navigator) {
                  navigator.serviceWorker.getRegistrations().then((regs) => {
                    regs.forEach((r) => void r.update());
                  });
                }
                if (selectedCategory === 'devotional' && devotionalSub) {
                  void loadDevotionalSubCatalog(devotionalSub, true);
                } else if (selectedCategory === 'new') {
                  void loadNew2kCatalog(true);
                } else if (selectedCategory === 'classic') {
                  void loadClassicCatalog(true);
                } else {
                  void loadPublicDriveCatalog(true);
                }
              }}
              disabled={activeIsLoading}
              className="w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: activeIsLoading ? theme.accent : theme.textMuted,
              }}
              title={TA.songList.refresh}
              aria-label={TA.songList.refresh}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${activeIsLoading ? 'animate-spin' : ''}`} />
            </button>
            <PWAInstallButton theme={theme} hideDownloadButton />
            <ThemePicker activeTheme={theme} onSelectTheme={setThemeId} />
            <button
              type="button"
              onClick={handleExitApp}
              className="w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors hover:opacity-90"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textMuted,
              }}
              title={TA.pwa.exitApp}
              aria-label={TA.pwa.exitApp}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Sticky Player + Independently Scrolling Song List (Mobile & Tablet Responsive) */}
      <main
        className={`flex-1 min-h-0 w-full mx-auto flex flex-col overflow-hidden transition-all duration-500 ease-out ${
          isPlaybackZoomed
            ? 'max-w-full px-0 pt-0 pb-0 gap-0'
            : 'max-w-[520px] md:max-w-[620px] px-2.5 sm:px-4 pt-2 pb-2 gap-2'
        }`}
      >
        {/* 1. Compact Green-Gradient Mobile Player — Always Pinned on Screen */}
        <AndroidPhonePlayer
          theme={theme}
          songs={allCatalogSongs}
          playlists={playlists}
          currentSong={player.currentSong}
          isPlaying={player.isPlaying}
          isBuffering={player.isBuffering}
          currentTime={player.currentTime}
          duration={player.duration}
          volume={player.volume}
          isMuted={player.isMuted}
          shuffle={player.shuffle}
          repeatMode={player.repeatMode}
          playbackRate={player.playbackRate}
          eqEnabled={player.eqEnabled}
          eqPreset={player.eqPreset}
          eqGains={player.eqGains}
          sleepTimerMin={player.sleepTimerMin}
          spectrumBars={player.spectrumBars}
          offlineBytes={offlineBytes}
          isOnline={isOnline}
          userStats={userStats}
          downloadingIds={downloadingIds}
          selectedCategory={selectedCategory}
          isAgentModalOpen={aiAgentModalOpen}
          isRagamModalOpen={ragamModalOpen}
          isCaptureModalOpen={captureModalOpen}
          isDeveloperModalOpen={developerModalOpen}
          onSelectCategory={handleSelectCategory}
          refreshTrigger={refreshTrigger}
          isFullZoom={isPlaybackZoomed}
          onExitZoom={() => suppressPlaybackZoom(4800, true)}
          onPlaySong={(songId, qIds) => player.playSong(songId, qIds)}
          onTogglePlayPause={() => void player.togglePlayPause()}
          onNext={player.playNext}
          onPrev={player.playPrev}
          onSeek={player.seekTo}
          onVolumeChange={player.setVolume}
          onToggleMute={player.toggleMute}
          onToggleShuffle={() => player.setShuffle((s) => !s)}
          onCycleRepeat={player.cycleRepeat}
          onCycleRate={() => {
            const idx = PLAYBACK_RATES.indexOf(
              player.playbackRate as (typeof PLAYBACK_RATES)[number]
            );
            player.setPlaybackRate(PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length]);
          }}
          transposeSemitones={player.transposeSemitones}
          onSetTranspose={handleTransposeChange}
          onToggleEqEnabled={player.toggleEqEnabled}
          onApplyEqPreset={player.applyEqPreset}
          onSetEqBand={player.setEqBandGain}
          onResetEq={player.resetEq}
          onCycleSleepTimer={() => {
            const idx = SLEEP_TIMERS.indexOf(
              player.sleepTimerMin as (typeof SLEEP_TIMERS)[number]
            );
            player.setSleepTimer(SLEEP_TIMERS[(idx + 1) % SLEEP_TIMERS.length]);
          }}
          onToggleFavorite={handleToggleFavorite}
          onCacheOffline={(song) => void handleCacheOffline(song)}
          onOpenCreatePlaylist={() => setCreatePlaylistOpen(true)}
          onRequestDeletePlaylist={(pl) => setDeletePlaylistTarget(pl)}
        />

        {/* 2. Clean Tamil MP3 Song List — Scrolls Independently Below Pinned Player */}
        <div
          onPointerDownCapture={() => {
            if (!isPlaybackZoomed && player.isPlaying) {
              suppressPlaybackZoom(4800, false);
            }
          }}
          onWheelCapture={() => {
            if (!isPlaybackZoomed && player.isPlaying) {
              suppressPlaybackZoom(4800, false);
            }
          }}
          onTouchStartCapture={() => {
            if (!isPlaybackZoomed && player.isPlaying) {
              suppressPlaybackZoom(4800, false);
            }
          }}
          className={`flex flex-col min-h-0 overflow-hidden transition-all duration-500 ease-out ${
            isPlaybackZoomed
              ? 'flex-[0_0_0px] max-h-0 opacity-0 pointer-events-none'
              : 'flex-1 opacity-100'
          }`}
        >
          <SongListSection
            theme={theme}
            songs={activeListSongs}
            playlists={playlists}
            currentSongId={player.currentSongId}
            isPlaying={player.isPlaying}
            isLoadingDrive={activeIsLoading}
            driveError={activeDriveError}
            downloadingIds={downloadingIds}
            emptyMessage={
              showFavoritesOnly ? TA.songList.noFavoritesYet : TA.songList.noCategorySelected
            }
            showFavoritesOnly={showFavoritesOnly}
            favoritesCount={favoriteSongs.length}
            onToggleFavoritesFilter={() => setShowFavoritesOnly((prev) => !prev)}
            showDevotionalSubMenu={selectedCategory === 'devotional'}
            devotionalSub={devotionalSub}
            onSelectDevotionalSub={handleSelectDevotionalSub}
            scrollToPlayingTrigger={scrollToPlayingTrigger}
            onPlaySong={(songId, qIds) => player.playSong(songId, qIds)}
            onTogglePlayPause={() => void player.togglePlayPause()}
            onToggleFavorite={handleToggleFavorite}
            onCacheOffline={(song) => void handleCacheOffline(song)}
            onRemoveOfflineCache={(song) => void handleRemoveOfflineCache(song)}
            onAddSongToPlaylist={(plId, sId) => void handleAddSongToPlaylist(plId, sId)}
            onOpenCreatePlaylist={() => setCreatePlaylistOpen(true)}
            onOpenTagModal={(song) => setEditingSong(song)}
            onRefreshDrive={() =>
              selectedCategory === 'devotional' && devotionalSub
                ? void loadDevotionalSubCatalog(devotionalSub, true)
                : selectedCategory === 'new'
                ? void loadNew2kCatalog(true)
                : selectedCategory === 'classic'
                ? void loadClassicCatalog(true)
                : void loadPublicDriveCatalog(true)
            }
          />
        </div>
      </main>

      {/* Modals for AI Agent, Metadata Tagging, Ragam Details, Mic Capture & Playlists */}
      <AiAgentModal
        theme={theme}
        open={aiAgentModalOpen}
        currentSong={player.currentSong}
        isPlaying={player.isPlaying}
        musicAnalysis={player.musicAnalysis}
        transposeSemitones={player.transposeSemitones}
        allSongs={allCatalogSongs}
        onSetTranspose={handleTransposeChange}
        onExecuteAction={handleAgentAction}
        onClose={() => setAiAgentModalOpen(false)}
      />

      <RagamInfoModal
        theme={theme}
        open={ragamModalOpen}
        currentSong={player.currentSong}
        isPlaying={player.isPlaying}
        musicAnalysis={player.musicAnalysis}
        onTogglePlayPause={() => void player.togglePlayPause()}
        onClose={() => setRagamModalOpen(false)}
      />

      <CaptureModal
        theme={theme}
        open={captureModalOpen}
        onBeforeStartCapture={() => {
          if (player.isPlaying) {
            void player.togglePlayPause();
          }
        }}
        onClose={() => setCaptureModalOpen(false)}
      />

      <DeveloperModal
        theme={theme}
        open={developerModalOpen}
        onClose={() => setDeveloperModalOpen(false)}
      />

      <SongTagModal
        theme={theme}
        song={editingSong}
        onClose={() => setEditingSong(null)}
        onSave={(songId, patch) => void handleSaveSongTags(songId, patch)}
      />

      <CreatePlaylistModal
        theme={theme}
        open={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
        onCreate={(name, desc, art) => void handleCreatePlaylist(name, desc, art)}
      />

      <DeletePlaylistModal
        theme={theme}
        playlist={deletePlaylistTarget}
        onClose={() => setDeletePlaylistTarget(null)}
        onConfirmDelete={(id) => void handleDeletePlaylist(id)}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl flex items-center justify-between gap-3"
          style={{
            backgroundColor: theme.surfaceElevated,
            borderColor: toast.tone === 'error' ? '#ef4444' : theme.accent,
            color: theme.textPrimary,
          }}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 shrink-0 cursor-pointer"
            style={{ color: theme.textMuted }}
            aria-label="மூடு"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
