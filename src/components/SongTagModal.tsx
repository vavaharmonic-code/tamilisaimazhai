import React, { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import { TA } from '../constants/i18n';
import {
  ARTWORK_LIST,
  TAMIL_COMPOSERS,
  TAMIL_ERAS,
  TAMIL_ERA_LABELS,
  TAMIL_MOODS,
  TAMIL_MOOD_LABELS,
} from '../constants/themes';
import { Playlist, Song, TamilEra, TamilMood, ThemeDefinition } from '../types/music';

interface SongTagModalProps {
  theme: ThemeDefinition;
  song: Song | null;
  onClose: () => void;
  onSave: (
    songId: string,
    patch: Partial<
      Pick<Song, 'title' | 'movie' | 'composer' | 'singers' | 'year' | 'era' | 'mood' | 'tags' | 'coverArt'>
    >
  ) => void;
}

export const SongTagModal: React.FC<SongTagModalProps> = ({ theme, song, onClose, onSave }) => {
  const [title, setTitle] = useState('');
  const [movie, setMovie] = useState('');
  const [composer, setComposer] = useState('');
  const [singers, setSingers] = useState('');
  const [year, setYear] = useState('');
  const [era, setEra] = useState<TamilEra>('Uncategorized');
  const [mood, setMood] = useState<TamilMood>('General');
  const [tagsText, setTagsText] = useState('');
  const [coverArt, setCoverArt] = useState('');

  useEffect(() => {
    if (!song) return;
    setTitle(song.title);
    setMovie(song.movie);
    setComposer(song.composer);
    setSingers(song.singers);
    setYear(song.year);
    setEra(song.era);
    setMood(song.mood);
    setTagsText(song.tags.join(', '));
    setCoverArt(song.coverArt);
  }, [song]);

  if (!song) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(song.id, {
      title: title.trim() || song.title,
      movie: movie.trim() || 'தமிழ் தொகுப்பு',
      composer: composer.trim() || 'தமிழ் இசை',
      singers: singers.trim(),
      year: year.trim(),
      era,
      mood,
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      coverArt: coverArt || song.coverArt,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto isai-scroll rounded-3xl border p-5 shadow-2xl flex flex-col gap-3.5"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: theme.border }}>
          <h3 className="font-display text-base font-bold">{TA.tagModal.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ color: theme.textMuted }}
            aria-label={TA.tagModal.cancelBtn}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
            {TA.tagModal.songTitle}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
              {TA.tagModal.movie}
            </label>
            <input
              type="text"
              value={movie}
              onChange={(e) => setMovie(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
              {TA.tagModal.composer}
            </label>
            <input
              type="text"
              list="tamil-composers-modal"
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
            <datalist id="tamil-composers-modal">
              {TAMIL_COMPOSERS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
              {TA.tagModal.singers}
            </label>
            <input
              type="text"
              value={singers}
              onChange={(e) => setSingers(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
              {TA.tagModal.year}
            </label>
            <input
              type="text"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="1995"
              className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm font-mono-num focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
              {TA.tagModal.era}
            </label>
            <select
              value={era}
              onChange={(e) => setEra(e.target.value as TamilEra)}
              className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              {TAMIL_ERAS.map((item) => (
                <option key={item} value={item} style={{ color: '#111' }}>
                  {TAMIL_ERA_LABELS[item]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
              {TA.tagModal.mood}
            </label>
            <select
              value={mood}
              onChange={(e) => setMood(e.target.value as TamilMood)}
              className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              {TAMIL_MOODS.map((item) => (
                <option key={item} value={item} style={{ color: '#111' }}>
                  {TAMIL_MOOD_LABELS[item]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
            {TA.tagModal.tags}
          </label>
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          />
        </div>

        <div>
          <p className="text-xs font-medium mb-1.5" style={{ color: theme.textMuted }}>
            {TA.tagModal.coverArt}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ARTWORK_LIST.map((art) => (
              <button
                key={art.url}
                type="button"
                onClick={() => setCoverArt(art.url)}
                className="flex items-center gap-2 p-2 rounded-xl border text-left cursor-pointer"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  borderColor: coverArt === art.url ? theme.accent : theme.border,
                }}
              >
                <img
                  src={art.url}
                  alt={art.label}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover shrink-0"
                />
                <span className="text-[11px] font-medium truncate">{art.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
            style={{
              borderColor: theme.border,
              color: theme.textMuted,
            }}
          >
            {TA.tagModal.cancelBtn}
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentText,
            }}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{TA.tagModal.saveBtn}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

interface CreatePlaylistModalProps {
  theme: ThemeDefinition;
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string, coverArt: string) => void;
}

export const CreatePlaylistModal: React.FC<CreatePlaylistModalProps> = ({
  theme,
  open,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverArt, setCoverArt] = useState<string>(ARTWORK_LIST[0].url);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate(name.trim(), description.trim(), coverArt);
    setName('');
    setDescription('');
    setCoverArt(ARTWORK_LIST[0].url);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-3xl border p-5 shadow-2xl flex flex-col gap-3.5"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: theme.border }}>
          <h3 className="font-display text-base font-bold">{TA.playlistModal.createTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ color: theme.textMuted }}
            aria-label={TA.playlistModal.cancelBtn}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
            {TA.playlistModal.nameLabel}
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={TA.playlistModal.namePlaceholder}
            className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: theme.textMuted }}>
            {TA.playlistModal.descLabel}
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={TA.playlistModal.descPlaceholder}
            className="w-full px-3 py-2 rounded-xl border text-xs sm:text-sm focus:outline-none"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          />
        </div>

        <div>
          <p className="text-xs font-medium mb-1.5" style={{ color: theme.textMuted }}>
            {TA.playlistModal.coverLabel}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ARTWORK_LIST.map((art) => (
              <button
                key={art.url}
                type="button"
                onClick={() => setCoverArt(art.url)}
                className="flex items-center gap-2 p-2 rounded-xl border text-left cursor-pointer"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  borderColor: coverArt === art.url ? theme.accent : theme.border,
                }}
              >
                <img
                  src={art.url}
                  alt={art.label}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover shrink-0"
                />
                <span className="text-[11px] font-medium truncate">{art.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
            style={{
              borderColor: theme.border,
              color: theme.textMuted,
            }}
          >
            {TA.playlistModal.cancelBtn}
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentText,
            }}
          >
            {TA.playlistModal.createBtn}
          </button>
        </div>
      </form>
    </div>
  );
};

interface DeletePlaylistModalProps {
  theme: ThemeDefinition;
  playlist: Playlist | null;
  onClose: () => void;
  onConfirmDelete: (playlistId: string) => void;
}

export const DeletePlaylistModal: React.FC<DeletePlaylistModalProps> = ({
  theme,
  playlist,
  onClose,
  onConfirmDelete,
}) => {
  if (!playlist) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div
        className="w-full max-w-sm rounded-3xl border p-5 shadow-2xl"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <h3 className="font-display text-base font-bold">
          {TA.playlistModal.confirmDeleteTitle(playlist.name)}
        </h3>
        <p className="text-xs mt-2 leading-relaxed" style={{ color: theme.textMuted }}>
          {TA.playlistModal.confirmDeleteDesc}
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium border cursor-pointer"
            style={{
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            {TA.playlistModal.cancelBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirmDelete(playlist.id);
              onClose();
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 text-white hover:bg-red-500 cursor-pointer"
          >
            {TA.playlistModal.deleteBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
