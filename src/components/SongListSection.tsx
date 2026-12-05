import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Tag,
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
}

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
}) => {
  const [menuSongId, setMenuSongId] = useState<string | null>(null);

  const queueIds = useMemo(() => songs.map((s) => s.id), [songs]);

  return (
    <section
      aria-label={TA.songList.heading}
      className="flex-1 min-h-0 flex flex-col rounded-[22px] border overflow-hidden shadow-xl"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
    >
      {/* Minimal Header — Only "தமிழ் MP3 பாடல் பட்டியல்" */}
      <div
        className="px-4 py-3 border-b shrink-0 flex items-center justify-between"
        style={{ borderColor: theme.border }}
      >
        <h2
          className="font-display text-[15px] sm:text-base font-bold tracking-tight"
          style={{ color: theme.textPrimary }}
        >
          {TA.songList.heading}
        </h2>
      </div>

      {/* Independently Scrolling Song List Area (Player Above Stays Fixed/Sticky) */}
      <div className="flex-1 min-h-0 overflow-y-auto isai-scroll overscroll-contain">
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
        ) : songs.length === 0 ? (
          <div className="py-12 px-5 text-center">
            <p className="text-xs font-medium" style={{ color: theme.textMuted }}>
              {TA.songList.emptyDrive}
            </p>
          </div>
        ) : (
          <div className="divide-y pb-4" style={{ borderColor: theme.border }}>
            {songs.map((song, idx) => {
              const isCurrent = currentSongId === song.id;
              const dlPct = downloadingIds[song.id];
              const isDownloading = dlPct !== undefined;
              const trackNum = idx + 1;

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
                    className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 cursor-pointer group"
                    aria-label={song.title}
                  >
                    <img
                      src={song.coverArt}
                      alt=""
                      loading="lazy"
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
                        song.isOfflineCached ? TA.phoneTabs.offline : '',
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
                      className="absolute right-4 top-11 w-52 rounded-xl p-1.5 shadow-2xl z-40 border"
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
      </div>
    </section>
  );
};
