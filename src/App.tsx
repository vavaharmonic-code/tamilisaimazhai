import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { AndroidPhonePlayer } from './components/AndroidPhonePlayer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SongListSection } from './components/SongListSection';
import {
  CreatePlaylistModal,
  DeletePlaylistModal,
  SongTagModal,
} from './components/SongTagModal';
import { ThemePicker } from './components/ThemePicker';
import { TA } from './constants/i18n';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEVOTIONAL_DRIVE_FOLDER_ID,
  THEMES,
} from './constants/themes';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import {
  downloadPublicDriveAudioBlob,
  fetchPublicDriveSongs,
  prefetchPublicDriveSong,
} from './services/driveApi';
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
import { Playlist, Song, ThemeId } from './types/music';
import { parseMp3Id3Tags } from './utils/id3Parser';
import { formatSongTitle, inferTamilMetadata } from './utils/tamilMetadata';

const PLAYBACK_RATES = [1, 1.25, 1.5, 0.75] as const;
const SLEEP_TIMERS = [0, 15, 30, 60] as const;

export default function App() {
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = localStorage.getItem('isaidrive_theme') as ThemeId | null;
    return saved && THEMES[saved] ? saved : 'obsidian-lime';
  });
  const theme = THEMES[themeId];

  const [songs, setSongs] = useState<Song[]>([]);
  const [devotionalSongs, setDevotionalSongs] = useState<Song[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<
    'new' | 'old' | 'classic' | 'devotional' | null
  >(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [offlineBytes, setOfflineBytes] = useState<number>(0);
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [isLoadingDrive, setIsLoadingDrive] = useState<boolean>(true);
  const [isLoadingDevotional, setIsLoadingDevotional] = useState<boolean>(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [devotionalError, setDevotionalError] = useState<string | null>(null);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, number>>({});

  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [deletePlaylistTarget, setDeletePlaylistTarget] = useState<Playlist | null>(null);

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

  const refreshOfflineStats = useCallback(async () => {
    try {
      const { cachedIds, totalBytes } = await getOfflineBlobStats();
      setOfflineBytes(totalBytes);
      const syncCached = (prev: Song[]) =>
        prev.map((s) =>
          s.isOfflineCached === cachedIds.has(s.id)
            ? s
            : { ...s, isOfflineCached: cachedIds.has(s.id) }
        );
      setSongs(syncCached);
      setDevotionalSongs(syncCached);
    } catch {
      // ignore IndexedDB stat read error
    }
  }, []);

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

        // Preserve any locally imported MP3s alongside the public Google Drive folder tracks
        const localOnly = baseline.filter((s) => s.source === 'local');
        const combined = [...localOnly, ...driveSongs];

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

  const loadDevotionalCatalog = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingDevotional(true);
      setDevotionalError(null);
      try {
        const [stats, storedSongs] = await Promise.all([
          getOfflineBlobStats(),
          getAllSongs().catch(() => [] as Song[]),
        ]);
        const baseline = devotionalSongs.length > 0 ? devotionalSongs : storedSongs;
        const fetched = await fetchPublicDriveSongs(
          DEVOTIONAL_DRIVE_FOLDER_ID,
          baseline,
          stats.cachedIds,
          forceRefresh
        );

        await putSongsBatch(fetched);
        setDevotionalSongs(fetched);
        setOfflineBytes(stats.totalBytes);

        // Pre-warm first 2 Devotional songs for instant playback
        for (const s of fetched.slice(0, 2)) {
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
    [devotionalSongs, notify]
  );

  const handleSelectCategory = useCallback(
    (category: 'new' | 'old' | 'classic' | 'devotional' | null) => {
      setSelectedCategory(category);
      if (category === 'devotional' && devotionalSongs.length === 0) {
        void loadDevotionalCatalog(false);
      } else if (category === 'old' && songs.length === 0) {
        void loadPublicDriveCatalog(false);
      }
    },
    [devotionalSongs.length, loadDevotionalCatalog, loadPublicDriveCatalog, songs.length]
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
        const [driveSongs, devSongs] = await Promise.all([
          fetchPublicDriveSongs(DEFAULT_DRIVE_FOLDER_ID, restoredSongs, stats.cachedIds, false),
          fetchPublicDriveSongs(DEVOTIONAL_DRIVE_FOLDER_ID, restoredSongs, stats.cachedIds, false).catch(
            () => [] as Song[]
          ),
        ]);
        if (!active) return;
        const localOnly = restoredSongs.filter((s) => s.source === 'local');
        const combinedOld = [...localOnly, ...driveSongs];
        await putSongsBatch([...driveSongs, ...devSongs]);
        setSongs(combinedOld);
        if (devSongs.length > 0) {
          setDevotionalSongs(devSongs);
        }
        setOfflineBytes(stats.totalBytes);
        // Pre-warm first 2 Old songs & 1 Devotional song so tapping Play starts instantaneously
        for (const s of [...driveSongs.slice(0, 2), ...devSongs.slice(0, 1)]) {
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
    for (const s of devotionalSongs) map.set(s.id, s);
    return map;
  }, [songs, devotionalSongs]);

  const activeListSongs = useMemo(() => {
    if (selectedCategory === 'old') return songs;
    if (selectedCategory === 'devotional') return devotionalSongs;
    return [];
  }, [selectedCategory, songs, devotionalSongs]);

  const activeIsLoading =
    selectedCategory === 'devotional'
      ? isLoadingDevotional
      : selectedCategory === 'old'
      ? isLoadingDrive
      : false;
  const activeDriveError =
    selectedCategory === 'devotional'
      ? devotionalError
      : selectedCategory === 'old'
      ? driveError
      : null;

  const handleSongUpdated = useCallback((updated: Song) => {
    setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setDevotionalSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    void putSong(updated);
  }, []);

  const player = useAudioPlayer({
    songsById,
    onSongUpdated: handleSongUpdated,
    onNotify: notify,
  });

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
        notify(TA.toasts.alreadyOffline(song.title), 'info');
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
        setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setDevotionalSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        await refreshOfflineStats();
        notify(TA.toasts.savedOffline(updated.title), 'info');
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
    [notify, refreshOfflineStats]
  );

  const handleRemoveOfflineCache = useCallback(
    async (song: Song) => {
      if (song.source === 'local') {
        await deleteSongRecord(song.id);
        setSongs((prev) => prev.filter((s) => s.id !== song.id));
        await refreshOfflineStats();
        notify(TA.toasts.clearedOffline(song.title), 'info');
      } else {
        await deleteOfflineAudioBlob(song.id);
        const updated = { ...song, isOfflineCached: false };
        await putSong(updated);
        setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setDevotionalSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        await refreshOfflineStats();
        notify(TA.toasts.clearedOffline(song.title), 'info');
      }
    },
    [notify, refreshOfflineStats]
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
          title: id3.title || inferred.title,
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
      setSongs((prev) => prev.map((s) => (s.id === songId ? updated : s)));
      setDevotionalSongs((prev) => prev.map((s) => (s.id === songId ? updated : s)));
      notify(TA.toasts.metadataSaved, 'info');
    },
    [notify, songsById]
  );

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
        className="shrink-0 z-30 border-b backdrop-blur-md"
        style={{
          backgroundColor: theme.isDark ? `${theme.appBg}EB` : `${theme.surface}EB`,
          borderColor: theme.border,
        }}
      >
        <div className="max-w-[520px] md:max-w-[620px] mx-auto px-3.5 h-12 flex items-center justify-between gap-2">
          <span
            className="font-display text-[17px] font-bold tracking-tight whitespace-nowrap shrink-0"
            style={{ color: theme.textPrimary }}
          >
            {TA.brandFirst}
            <span style={{ color: theme.accent }}>{TA.brandSecond}</span>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if ('serviceWorker' in navigator) {
                  navigator.serviceWorker.getRegistrations().then((regs) => {
                    regs.forEach((r) => void r.update());
                  });
                }
                if (selectedCategory === 'devotional') {
                  void loadDevotionalCatalog(true);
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
            <PWAInstallButton theme={theme} />
            <ThemePicker activeTheme={theme} onSelectTheme={setThemeId} />
          </div>
        </div>
      </header>

      {/* Full-Screen Sticky Player + Independently Scrolling Song List (Mobile & Tablet Responsive) */}
      <main className="flex-1 min-h-0 w-full max-w-[520px] md:max-w-[620px] mx-auto px-2.5 sm:px-4 pt-2 pb-2 flex flex-col gap-2 overflow-hidden">
        {/* 1. Compact Green-Gradient Mobile Player — Always Pinned on Screen */}
        <AndroidPhonePlayer
          theme={theme}
          songs={activeListSongs}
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
          downloadingIds={downloadingIds}
          selectedCategory={selectedCategory}
          onSelectCategory={handleSelectCategory}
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
        <SongListSection
          theme={theme}
          songs={activeListSongs}
          playlists={playlists}
          currentSongId={player.currentSongId}
          isPlaying={player.isPlaying}
          isLoadingDrive={activeIsLoading}
          driveError={activeDriveError}
          downloadingIds={downloadingIds}
          emptyMessage={TA.songList.noCategorySelected}
          onPlaySong={(songId, qIds) => player.playSong(songId, qIds)}
          onTogglePlayPause={() => void player.togglePlayPause()}
          onToggleFavorite={handleToggleFavorite}
          onCacheOffline={(song) => void handleCacheOffline(song)}
          onRemoveOfflineCache={(song) => void handleRemoveOfflineCache(song)}
          onAddSongToPlaylist={(plId, sId) => void handleAddSongToPlaylist(plId, sId)}
          onOpenCreatePlaylist={() => setCreatePlaylistOpen(true)}
          onOpenTagModal={(song) => setEditingSong(song)}
          onRefreshDrive={() =>
            selectedCategory === 'devotional'
              ? void loadDevotionalCatalog(true)
              : void loadPublicDriveCatalog(true)
          }
        />
      </main>

      {/* Modals for Metadata Tagging & Playlists */}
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
