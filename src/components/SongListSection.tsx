import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Tag,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { prefetchPublicDriveSong } from '../services/driveApi';
import { Playlist, Song, SongRagamAnalysis, ThemeDefinition } from '../types/music';
import { formatSongTitle } from '../utils/tamilMetadata';
import { RagamInfoPanel } from './RagamInfoPanel';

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
  emptyMessage?: string;
  showFavoritesOnly: boolean;
  favoritesCount: number;
  onToggleFavoritesFilter: () => void;
  showDevotionalSubMenu: boolean;
  devotionalSub: 'hindu' | 'islamic' | 'christian' | null;
  onSelectDevotionalSub: (sub: 'hindu' | 'islamic' | 'christian') => void;
  scrollToPlayingTrigger?: number;
  isRagamView?: boolean;
  currentSong?: Song | null;
  musicAnalysis?: SongRagamAnalysis | null;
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
  emptyMessage,
  showFavoritesOnly,
  favoritesCount,
  onToggleFavoritesFilter,
  showDevotionalSubMenu,
  devotionalSub,
  onSelectDevotionalSub,
  scrollToPlayingTrigger = 0,
  isRagamView = false,
  currentSong = null,
  musicAnalysis = null,
}) => {
  const [menuSongId, setMenuSongId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLDivElement>(null);
  const showingRagam = isRagamView && !showFavoritesOnly;

  const queueIds = useMemo(() => songs.map((s) => s.id), [songs]);

  useEffect(() => {
    if (!scrollToPlayingTrigger || !currentSongId) return;
    const rafId = window.requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      const row = activeRowRef.current;
      if (!container || !row) return;
      const containerRect = container.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      const relativeTop = rowRect.top - containerRect.top + container.scrollTop;
      const targetTop = Math.max(
        0,
        relativeTop - container.clientHeight / 2 + row.clientHeight / 2
      );
      if (Math.abs(container.scrollTop - targetTop) < 4) return;
      container.scrollTo({ top: targetTop, behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [scrollToPlayingTrigger, currentSongId, songs.length]);

  return (
    <section
      aria-label={TA.songList.heading}
      className="flex-1 min-h-0 flex flex-col rounded-[22px] border overflow-hidden shadow-xl"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
    >
      {/* Minimal Header — Live Total Song Count Left + Quick Favorites Filter Right */}
      <div
        className="px-3.5 sm:px-4 py-2 border-b shrink-0 flex items-center justify-between gap-2"
        style={{ borderColor: theme.border }}
      >
        <h2
          className="font-display text-[13.5px] sm:text-[14.5px] font-bold font-mono-num tracking-tight whitespace-nowrap inline-flex items-center gap-1.5"
          style={{ color: theme.accent }}
          aria-live="polite"
        >
          {showingRagam ? (
            <>
              <Music2 className="w-4 h-4 shrink-0" />
              <span>{TA.ragam.headerTitle}</span>
            </>
          ) : (
            <>
              {songs.length} {TA.songList.countUnit}
            </>
          )}
        </h2>

        <button
          type="button"
          onClick={onToggleFavoritesFilter}
          aria-pressed={showFavoritesOnly}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold cursor-pointer touch-manipulation transition-colors shrink-0"
          style={{
            backgroundColor: showFavoritesOnly ? theme.accent : theme.surfaceElevated,
            borderColor: showFavoritesOnly ? theme.accent : theme.border,
            color: showFavoritesOnly ? theme.accentText : theme.textPrimary,
          }}
        >
          <Heart
            className="w-3.5 h-3.5"
            style={{
              color: showFavoritesOnly ? theme.accentText : theme.accent,
              fill: showFavoritesOnly || favoritesCount > 0 ? 'currentColor' : 'none',
            }}
          />
          <span>{TA.filters.favorites}</span>
          {favoritesCount > 0 && (
            <span className="font-mono-num text-[11px] opacity-90">({favoritesCount})</span>
          )}
        </button>
      </div>

      {/* Devotional Sub-Category Switcher (இந்து / இஸ்லாமியம் / கிறிஸ்தவம்) */}
      {showDevotionalSubMenu && !showFavoritesOnly && (
        <div
          className="px-2.5 sm:px-4 py-2 border-b shrink-0 grid grid-cols-3 gap-1.5 [container-type:inline-size]"
          style={{ borderColor: theme.border }}
          role="tablist"
          aria-label={TA.songList.devotionalPrompt}
        >
          {(
            [
              { id: 'hindu', label: TA.songList.devotionalHindu },
              { id: 'islamic', label: TA.songList.devotionalIslamic },
              { id: 'christian', label: TA.songList.devotionalChristian },
            ] as const
          ).map((item) => {
            const active = devotionalSub === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectDevotionalSub(item.id)}
                className="py-1.5 px-1.5 sm:px-2 rounded-xl text-[clamp(9.5px,3.2cqi,12.5px)] font-semibold border cursor-pointer touch-manipulation transition-all whitespace-nowrap leading-tight"
                style={{
                  backgroundColor: active ? theme.accent : theme.surfaceElevated,
                  borderColor: active ? theme.accent : theme.border,
                  color: active ? theme.accentText : theme.textPrimary,
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Independently Scrolling Song List / Ragam Info Area (Player Above Stays Fixed/Sticky) */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto isai-scroll overscroll-contain"
      >
        {showingRagam ? (
          <RagamInfoPanel
            theme={theme}
            currentSong={currentSong}
            isPlaying={isPlaying}
            musicAnalysis={musicAnalysis}
            onTogglePlayPause={onTogglePlayPause}
          />
        ) : showDevotionalSubMenu && !showFavoritesOnly && !devotionalSub ? (
          <div className="h-full min-h-[120px] py-10 px-5 flex items-center justify-center text-center">
            <p className="text-xs sm:text-[13px] font-medium" style={{ color: theme.textMuted }}>
              {TA.songList.devotionalPrompt}
            </p>
          </div>
        ) : isLoadingDrive && songs.length === 0 ? (
          <div
            className="h-full min-h-[120px] py-12 px-5 flex items-center justify-center"
            role="status"
            aria-label={TA.player.loading}
          >
            <Loader2 className="w-6 h-6 animate-spin" style={{ color: theme.accent }} />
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
          <div className="h-full min-h-[120px] py-10 px-5 flex items-center justify-center text-center">
            <p className="text-xs sm:text-[13px] font-medium" style={{ color: theme.textMuted }}>
              {emptyMessage || TA.songList.noCategorySelected}
            </p>
          </div>
        ) : (
          <div className="divide-y pb-4" style={{ borderColor: theme.border }}>
            {songs.map((song, idx) => {
              const isCurrent = currentSongId === song.id;
              const dlPct = downloadingIds[song.id];
              const isDownloading = dlPct !== undefined;
              const trackNum = idx + 1;
              const displayTitle = formatSongTitle(song.title);

              return (
                <div
                  key={song.id}
                  ref={isCurrent ? activeRowRef : undefined}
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
                  {/* Play / Cover Button — Stays Fixed in Place */}
                  <button
                    type="button"
                    onClick={() =>
                      isCurrent ? onTogglePlayPause() : onPlaySong(song.id, queueIds)
                    }
                    className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 cursor-pointer group"
                    aria-label={displayTitle}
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

                  {/* Song Title Only — Smooth Marquee when Currently Playing (Thumbnail & Number Stay Fixed) */}
                  <button
                    type="button"
                    onClick={() => onPlaySong(song.id, queueIds)}
                    className="min-w-0 flex-1 flex items-center gap-1.5 text-left cursor-pointer py-1 overflow-hidden"
                  >
                    <span
                      className="font-mono-num text-[11px] shrink-0"
                      style={{ color: theme.textMuted }}
                    >
                      {trackNum}.
                    </span>
                    {isCurrent && isPlaying ? (
                      <span className="min-w-0 flex-1 isai-marquee-viewport">
                        <span
                          className="isai-marquee-track text-[13px] font-semibold"
                          style={{ color: theme.accent }}
                        >
                          <span className="pr-10">{displayTitle}</span>
                          <span className="pr-10" aria-hidden="true">
                            {displayTitle}
                          </span>
                        </span>
                      </span>
                    ) : (
                      <span
                        className="min-w-0 flex-1 text-[13px] font-semibold truncate"
                        style={{ color: isCurrent ? theme.accent : theme.textPrimary }}
                      >
                        {displayTitle}
                      </span>
                    )}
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
