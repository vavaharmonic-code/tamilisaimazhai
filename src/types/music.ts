export type SongSource = 'drive' | 'local';

export type TamilEra =
  | '1970s-80s Golden'
  | '1990s Evergreen'
  | '2000s Classics'
  | '2010s Modern'
  | '2020s Fresh'
  | 'Uncategorized';

export type TamilMood =
  | 'Melody'
  | 'Romantic'
  | 'Kuthu & Dance'
  | 'Soulful'
  | 'Devotional'
  | 'Folk & Gaana'
  | 'Rain & Night'
  | 'BGM & Theme'
  | 'General';

export interface Song {
  id: string;
  source: SongSource;
  driveFileId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  folderPath: string;
  addedAt: number;
  // Editable Metadata Tags
  title: string;
  movie: string;
  composer: string;
  singers: string;
  year: string;
  era: TamilEra;
  mood: TamilMood;
  tags: string[];
  coverArt: string; // URL path or data URL from ID3 APIC
  favorite: boolean;
  isOfflineCached: boolean;
  playCount: number;
  lastPlayedAt?: number;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  coverArt: string;
  songIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId = 'flat' | 'bass' | 'vocal' | 'acoustic' | 'night' | 'studio';

export interface EqPreset {
  id: EqPresetId;
  label: string;
  gains: [number, number, number, number, number]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz
}

export type ThemeId =
  | 'obsidian-lime'
  | 'emerald-midnight'
  | 'amoled-mint'
  | 'moss-graphite'
  | 'daylight-lime'
  | 'sunset-orange';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  appBg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentText: string;
  // Iconic green gradient card behind the Android phone (from sample image)
  stageGradient: string;
  stageHeadingColor: string;
  stageSubtextColor: string;
  // Phone inner screen surface
  phoneBg: string;
  phoneSurface: string;
  phoneBorder: string;
  phoneText: string;
  phoneMuted: string;
  swatch: [string, string, string];
}

export type WorkspaceTab = 'library' | 'categories' | 'playlists' | 'tagger';
export type PhoneTab = 'player' | 'browse' | 'playlists' | 'offline';
export type CategoryDimension = 'composer' | 'era' | 'mood' | 'folder';

export interface DriveScanProgress {
  scanning: boolean;
  scannedFolders: number;
  foundSongs: number;
  currentFolder: string;
}

export type GamakaType =
  | 'kampita'
  | 'jaru-up'
  | 'jaru-down'
  | 'nokku'
  | 'odukkal'
  | 'jandai';

export interface CarnaticNotationToken {
  swaraShort: string; // e.g. 'S', 'R2', 'G3', ',', ';', '[', ']'
  swaraTamil: string; // e.g. 'ச', 'ரி2', 'க3', ',', ';', '[', ']'
  octave: -2 | -1 | 0 | 1 | 2; // -2 Anu-mandra, -1 Mandra, 0 Madhya, 1 Tara, 2 Ati-tara
  gamaka?: GamakaType;
  pitchBend?: 'up' | 'down';
  isAnnya?: boolean;
}

export interface CarnaticNotationBar {
  tokens: CarnaticNotationToken[];
}

export interface PitchBendPoint {
  offsetMs: number;
  cents: number; // +/- cents relative to base `midi` (-400..+400)
}

export interface VocalSwaraNote {
  midi: number;
  pc: number;
  startMs: number;
  endMs: number;
  gamaka?: GamakaType;
  pitchBends?: PitchBendPoint[];
}

export type InstrumentSoundId = 'violin' | 'piano' | 'flute';

export interface SongRagamAnalysis {
  songId: string;
  raagamTamil: string;
  raagamEnglish: string;
  arohanam?: string;
  avarohanam?: string;
  timeSignature: string;
  taalamTamil: string;
  sruthiNote: string;
  sruthiKattai: string;
  sruthiHz?: number;
  tempoBpm: number;
  tempoLabelTamil: string;
  swaraWeights: number[];
  activeSwaras: string[];
  vocalSwaraWeights: number[];
  vocalActiveSwaras: string[];
  vocalActiveSwarasTamil: string[];
  vocalNotationBars: CarnaticNotationBar[];
  vocalNotes: VocalSwaraNote[];
  vocalNoteCount: number;
  currentVocalSwara: string | null;
  currentVocalSwaraTamil: string | null;
  isVocalActive: boolean;
  isCompleted?: boolean;
  source: 'live' | 'ai+live' | 'ai';
  isAnalyzing: boolean;
  sampleCount: number;
  noteTamil?: string;
  updatedAt: number;
}
