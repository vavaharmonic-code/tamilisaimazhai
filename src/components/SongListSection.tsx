import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { prefetchPublicDriveSong } from '../services/driveApi';
import { Playlist, Song, ThemeDefinition } from '../types/music';
import { formatTime } from '../utils/tamilMetadata';

interface SongListSectionProps {
  theme: ThemeDefinition;
  songs: Song[];
  playlists: Playlist[];
  currentSongId: string | null;
  isPlaying: boolean;
  isLoadingDrive: boolean;
  driveError: string | null;
  downloadingIds: Record<string, number>;
  onPlaySong: (songId: string, queueIds: string[]) => void;
  onTogglePlayPause: () => void;
  onToggleFavorite: (songId: string) => void;
  onCacheOffline: (song: Song) => void;
  onRemoveOfflineCache: (song: Song) => void;
  onAddSongToPlaylist: (playlistId: string, songId: string) => void;
  onOpenCreatePlaylist: () => void;
  onOpenTagModal: (song: Song) => void;
  onRefreshDrive: () => void;
  onTriggerLocalUpload: () => void;
}

const PAGE_SIZE = 40;

export const SongListSection: React.FC<SongListSectionProps> = ({
  theme,
  songs,
  playlists,
  currentSongId,
  isPlaying,
  isLoadingDrive,
  driveError,
  downloadingIds,
  onPlaySong,
  onTogglePlayPause,
  onToggleFavorite,
  onCacheOffline,
  onRemoveOfflineCache,
  onAddSongToPlaylist,
  onOpenCreatePlaylist,
  onOpenTagModal,
  onRefreshDrive,
  onTriggerLocalUpload,
}) => {
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'offline' | 'favorites'>('all');
  const [selectedComposer, setSelectedComposer] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [menuSongId, setMenuSongId] = useState<string | null>(null);

  const composerOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of songs) {
      const c = s.composer || 'தமிழ் இசை';
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
  }, [songs]);

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = songs;

    if (filterTab === 'offline') list = list.filter((s) => s.isOfflineCached);
    else if (filterTab === 'favorites') list = list.filter((s) => s.favorite);

    if (selectedComposer !== 'all') {
      list = list.filter((s) => (s.composer || 'தமிழ் இசை') === selectedComposer);
    }

    if (q) {
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.movie.toLowerCase().includes(q) ||
          s.composer.toLowerCase().includes(q) ||
          s.singers.toLowerCase().includes(q) ||
          s.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return list;
  }, [songs, search, filterTab, selectedComposer]);

  const totalPages = Math.max(1, Math.ceil(filteredSongs.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [search, filterTab, selectedComposer, songs.length]);

  const pageSongs = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredSongs.slice(start, start + PAGE_SIZE);
  }, [filteredSongs, page]);

  const queueIds = useMemo(() => filteredSongs.map((s) => s.id), [filteredSongs]);

  return (
    <section
      aria-label={TA.songList.heading}
      className="rounded-[26px] border overflow-hidden shadow-xl"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
    >
      {/* Header & Primary Quick Actions */}
      <div className="p-4 sm:p-5 border-b flex flex-col gap-3.5" style={{ borderColor: theme.border }}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2
              className="font-display text-base sm:text-lg font-bold tracking-tight"
              style={{ color: theme.textPrimary }}
            >
              {TA.songList.heading}
            </h2>
            <p className="text-xs font-mono-num mt-0.5" style={{ color: theme.textMuted }}>
              {filteredSongs.length.toLocaleString('ta-IN')} {TA.player.tracksUnit}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={filteredSongs.length === 0}
              onClick={() =>
                filteredSongs.length > 0 && onPlaySong(filteredSongs[0].id, queueIds)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentText,
              }}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{TA.songList.playAll}</span>
            </button>

            <button
              type="button"
              onClick={onTriggerLocalUpload}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium border cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              title={TA.songList.addLocalMp3}
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{TA.songList.addLocalMp3}</span>
            </button>

            <button
              type="button"
              disabled={isLoadingDrive}
              onClick={onRefreshDrive}
              className="w-9 h-9 rounded-xl border inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              title={TA.songList.refresh}
              aria-label={TA.songList.refresh}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border"
          style={{
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.border,
          }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: theme.textMuted }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={TA.player.searchPlaceholder}
            className="w-full bg-transparent text-xs sm:text-sm focus:outline-none"
            style={{ color: theme.textPrimary }}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="p-0.5 cursor-pointer"
              style={{ color: theme.textMuted }}
              aria-label="தேடலை அழி"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Segmented Tabs & Composer Dropdown */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex items-center p-0.5 rounded-xl border"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
            }}
          >
            {(
              [
                { id: 'all', label: TA.filters.all },
                { id: 'offline', label: TA.filters.offline },
                { id: 'favorites', label: TA.filters.favorites },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: filterTab === tab.id ? theme.accent : 'transparent',
                  color: filterTab === tab.id ? theme.accentText : theme.textMuted,
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {composerOptions.length > 1 && (
            <select
              value={selectedComposer}
              onChange={(e) => setSelectedComposer(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border text-[11.5px] font-medium max-w-[190px] truncate cursor-pointer focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
              aria-label={TA.filters.composers}
            >
              <option value="all" style={{ color: '#111' }}>
                {TA.filters.allComposers}
              </option>
              {composerOptions.map((c) => (
                <option key={c.name} value={c.name} style={{ color: '#111' }}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Loading / Error / Empty / Populated Song Rows */}
      {isLoadingDrive && songs.length === 0 ? (
        <div className="py-12 px-5 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: theme.accent }} />
          <p className="text-xs font-medium" style={{ color: theme.textMuted }}>
            {TA.songList.loadingFromDrive}
          </p>
        </div>
      ) : driveError && songs.length === 0 ? (
        <div className="py-10 px-5 text-center flex flex-col items-center gap-3">
          <p className="text-xs font-medium text-red-400">{driveError}</p>
          <button
            type="button"
            onClick={onRefreshDrive}
            className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentText,
            }}
          >
            {TA.songList.retry}
          </button>
        </div>
      ) : pageSongs.length === 0 ? (
        <div className="py-12 px-5 text-center">
          <p className="text-xs font-medium" style={{ color: theme.textMuted }}>
            {songs.length === 0 ? TA.songList.emptyDrive : TA.player.noSearchMatch}
          </p>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: theme.border }}>
          {pageSongs.map((song, idx) => {
            const isCurrent = currentSongId === song.id;
            const dlPct = downloadingIds[song.id];
            const isDownloading = dlPct !== undefined;
            const trackNum = (page - 1) * PAGE_SIZE + idx + 1;

            return (
              <div
                key={song.id}
                onMouseEnter={() => {
                  if (!song.isOfflineCached && song.driveFileId) {
                    prefetchPublicDriveSong(song.driveFileId);
                  }
                }}
                onPointerDown={() => {
                  if (!song.isOfflineCached && song.driveFileId) {
                    prefetchPublicDriveSong(song.driveFileId);
                  }
                }}
                className="flex items-center gap-2.5 px-3.5 sm:px-4 py-2.5 transition-colors relative"
                style={{
                  backgroundColor: isCurrent ? theme.surfaceElevated : 'transparent',
                  borderColor: theme.border,
                }}
              >
                {/* Play / Cover Button */}
                <button
                  type="button"
                  onClick={() =>
                    isCurrent ? onTogglePlayPause() : onPlaySong(song.id, queueIds)
                  }
                  className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer group"
                  aria-label={song.title}
                >
                  <img
                    src={song.coverArt}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div
                    className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                      isCurrent
                        ? 'opacity-100 bg-black/55'
                        : 'opacity-0 group-hover:opacity-100 bg-black/45'
                    }`}
                  >
                    {isCurrent && isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" style={{ color: theme.accent }} />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5 text-white" />
                    )}
                  </div>
                </button>

                {/* Song Title & Clean Unboxed Tamil Metadata */}
                <button
                  type="button"
                  onClick={() => onPlaySong(song.id, queueIds)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p
                    className="text-[13px] font-semibold truncate"
                    style={{ color: isCurrent ? theme.accent : theme.textPrimary }}
                  >
                    <span
                      className="font-mono-num text-[11px] mr-1.5"
                      style={{ color: theme.textMuted }}
                    >
                      {trackNum}.
                    </span>
                    {song.title}
                  </p>
                  <p className="text-[11px] truncate mt-0.5" style={{ color: theme.textMuted }}>
                    {[
                      song.movie,
                      song.composer,
                      song.durationSec > 0 ? formatTime(song.durationSec) : '',
                      song.isOfflineCached ? TA.songList.offlineReady : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </button>

                {/* Row Quick Actions */}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(song.id)}
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer"
                    aria-label={TA.filters.favorites}
                  >
                    <Heart
                      className="w-4 h-4"
                      style={{
                        color: song.favorite ? theme.accent : theme.textMuted,
                        fill: song.favorite ? theme.accent : 'none',
                      }}
                    />
                  </button>

                  {song.isOfflineCached ? (
                    <button
                      type="button"
                      onClick={() => onRemoveOfflineCache(song)}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer"
                      style={{ color: theme.accent }}
                      title={TA.player.offlineSaved}
                      aria-label={TA.player.offlineSaved}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => onCacheOffline(song)}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer"
                      style={{ color: theme.textMuted }}
                      title={TA.player.saveOffline}
                      aria-label={TA.player.saveOffline}
                    >
                      {isDownloading ? (
                        <span className="text-[10px] font-mono-num" style={{ color: theme.accent }}>
                          {dlPct > 0 ? `${dlPct}%` : <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        </span>
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenTagModal(song)}
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer"
                    style={{ color: theme.textMuted }}
                    title={TA.tagModal.title}
                    aria-label={TA.tagModal.title}
                  >
                    <Tag className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setMenuSongId((prev) => (prev === song.id ? null : song.id))}
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer"
                    style={{ color: theme.textMuted }}
                    title={TA.playlistModal.addToPlaylist}
                    aria-label={TA.playlistModal.addToPlaylist}
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>
                </div>

                {/* Add to Playlist Popover */}
                {menuSongId === song.id && (
                  <div
                    className="absolute right-4 top-12 w-52 rounded-xl p-1.5 shadow-2xl z-40 border"
                    style={{
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    }}
                  >
                    <div className="flex items-center justify-between px-2 py-1">
                      <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                        {TA.playlistModal.addToPlaylist}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMenuSongId(null)}
                        className="p-0.5 cursor-pointer"
                        style={{ color: theme.textMuted }}
                        aria-label="மூடு"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>

                    {playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddSongToPlaylist(pl.id, song.id);
                          setMenuSongId(null);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium truncate hover:opacity-80 cursor-pointer"
                        style={{ color: theme.textPrimary }}
                      >
                        {pl.name}
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => {
                        setMenuSongId(null);
                        onOpenCreatePlaylist();
                      }}
                      className="w-full flex items-center gap-1.5 px-2.5 py-2 mt-1 rounded-lg text-xs font-semibold border-t cursor-pointer"
                      style={{
                        borderColor: theme.border,
                        color: theme.accent,
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{TA.playlistModal.newPlaylist}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Footer */}
      {filteredSongs.length > PAGE_SIZE && (
        <div
          className="flex items-center justify-between px-4 py-3 border-t text-xs"
          style={{
            borderColor: theme.border,
            backgroundColor: theme.surfaceElevated,
            color: theme.textMuted,
          }}
        >
          <span className="font-mono-num">
            {TA.songList.showingRange(
              (page - 1) * PAGE_SIZE + 1,
              Math.min(page * PAGE_SIZE, filteredSongs.length),
              filteredSongs.length
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer"
              style={{
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{TA.songList.prevPage}</span>
            </button>
            <span className="font-mono-num px-1" style={{ color: theme.textPrimary }}>
              {page}/{totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border disabled:opacity-40 cursor-pointer"
              style={{
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              <span>{TA.songList.nextPage}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
