import { EqPreset, TamilEra, TamilMood, ThemeDefinition, ThemeId } from '../types/music';

export const APP_APK_DRIVE_FILE_ID = '1RyQQ9RD8-wmdOAGJoE_macEeOQj2uBtH';
export const NEW_2K_DRIVE_FOLDER_IDS = [
  '1T6_grVJd9MQKfu-d17UeOxneEjYVBOhp',
  '16nRWsLatGyiaM7lcdbN0pgjNTxP5i1nt',
] as const;
export const NEW_2K_DRIVE_FOLDER_ID = NEW_2K_DRIVE_FOLDER_IDS.join(',');
export const CLASSIC_DRIVE_FOLDER_ID = '1rNa6yt9imW5GziIaCMKwL90udEHnd9Bf';
export const DEFAULT_DRIVE_FOLDER_IDS = [
  '1iqIDiHuplQJillm-OveSo4_KcxFQmuKK',
  '15irKq7_P9-jACpcvV7U7vm-GcoMCGBTV',
] as const;
export const DEFAULT_DRIVE_FOLDER_ID = DEFAULT_DRIVE_FOLDER_IDS.join(',');
export const DEVOTIONAL_HINDU_FOLDER_ID = '1zQMGiFhNmvnd5xHIZtmQCyFHm2Mo_4M5';
export const DEVOTIONAL_ISLAMIC_FOLDER_ID = '1cv9s_02L03YdTSir403ouIbAlXAHiN5I';
export const DEVOTIONAL_CHRISTIAN_FOLDER_ID = '1zObE-mw8Kwcj4fc4iGV_vluHE3hgDAyB';
export const DEVOTIONAL_DRIVE_FOLDER_ID = DEVOTIONAL_HINDU_FOLDER_ID;
export const DEFAULT_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1iqIDiHuplQJillm-OveSo4_KcxFQmuKK?usp=sharing';

export const ARTWORK_ASSETS = {
  melody: '/src/assets/images/cover_melody_evening_1796389812012.jpg',
  classic: '/src/assets/images/cover_classic_vinyl_1796389811358.jpg',
  kuthu: '/src/assets/images/cover_kuthu_rhythm_1796389811764.jpg',
  strings: '/src/assets/images/cover_acoustic_strings_1796389812348.jpg',
} as const;

export const ARTWORK_LIST = [
  { label: 'மழை மாலை', url: ARTWORK_ASSETS.melody },
  { label: 'வினைல் இசை', url: ARTWORK_ASSETS.classic },
  { label: 'தாளம் & மேளம்', url: ARTWORK_ASSETS.kuthu },
  { label: 'வீணை நாதம்', url: ARTWORK_ASSETS.strings },
];

export const TAMIL_COMPOSERS = [
  'இளையராஜா',
  'ஏ. ஆர். ரஹ்மான்',
  'ஹாரிஸ் ஜெயராஜ்',
  'யுவன் சங்கர் ராஜா',
  'அனிருத் ரவிச்சந்தர்',
  'வித்யாசாகர்',
  'ஜி. வி. பிரகாஷ்',
  'சந்தோஷ் நாராயணன்',
  'தேவா',
  'டி. இமான்',
  'எம். எஸ். விஸ்வநாதன்',
  'ஷான் ரோல்டன்',
  'ஜிப்ரான்',
  'ஹிப்ஹாப் தமிழா',
  'எஸ். ஏ. ராஜ்குமார்',
  'பரத்வாஜ்',
  'கார்த்திக் ராஜா',
  'சாம் சி. எஸ்.',
  'ஜஸ்டின் பிரபாகரன்',
  'தமிழ் இசை',
];

export const TAMIL_ERAS: TamilEra[] = [
  '1970s-80s Golden',
  '1990s Evergreen',
  '2000s Classics',
  '2010s Modern',
  '2020s Fresh',
  'Uncategorized',
];

export const TAMIL_ERA_LABELS: Record<TamilEra, string> = {
  '1970s-80s Golden': '70-80கள் பொற்காலம்',
  '1990s Evergreen': '90கள் பசுமை',
  '2000s Classics': '2000கள் காவியம்',
  '2010s Modern': '2010கள் நவீனம்',
  '2020s Fresh': '2020கள் புதியவை',
  Uncategorized: 'வகைப்படுத்தப்படாதவை',
};

export const TAMIL_MOODS: TamilMood[] = [
  'Melody',
  'Romantic',
  'Kuthu & Dance',
  'Soulful',
  'Devotional',
  'Folk & Gaana',
  'Rain & Night',
  'BGM & Theme',
  'General',
];

export const TAMIL_MOOD_LABELS: Record<TamilMood, string> = {
  Melody: 'மெல்லிசை',
  Romantic: 'காதல் இசை',
  'Kuthu & Dance': 'குத்து & ஆட்டம்',
  Soulful: 'உணர்வுப்பூர்வம்',
  Devotional: 'பக்தி இசை',
  'Folk & Gaana': 'நாட்டுப்புறம் & கானா',
  'Rain & Night': 'மழை & இரவு',
  'BGM & Theme': 'பின்னணி இசை',
  General: 'பொதுவானவை',
};

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_LABELS = ['60Hz', '230Hz', '910Hz', '3.6k', '14k'] as const;

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', label: 'சமம்', gains: [0, 0, 0, 0, 0] },
  { id: 'bass', label: 'பாஸ்', gains: [8, 5, -1, 1, 3] },
  { id: 'vocal', label: 'தமிழ் குரல்', gains: [-2, 3, 6, 4, 1] },
  { id: 'acoustic', label: 'இசைக்கருவி', gains: [3, 1, 3, 5, 6] },
  { id: 'night', label: 'இரவு', gains: [4, 2, -2, -1, -4] },
  { id: 'studio', label: 'ஸ்டுடியோ', gains: [4, 1, 2, 4, 5] },
];

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  'obsidian-lime': {
    id: 'obsidian-lime',
    name: 'கருப்பு பச்சை',
    description: 'ஆழமான கருப்பு பின்னணி & எலுமிச்சை பச்சை நிறம்',
    isDark: true,
    appBg: '#090D0A',
    surface: '#111813',
    surfaceElevated: '#17211A',
    border: '#223126',
    textPrimary: '#F2F7F2',
    textMuted: '#92A897',
    accent: '#8CE835',
    accentHover: '#A3F352',
    accentText: '#091206',
    stageGradient: 'linear-gradient(180deg, #C4F63D 0%, #86E135 50%, #37B93A 100%)',
    stageHeadingColor: '#0A1A08',
    stageSubtextColor: '#173314',
    phoneBg: '#0C120E',
    phoneSurface: '#151F18',
    phoneBorder: '#243529',
    phoneText: '#F3F8F3',
    phoneMuted: '#95AC9B',
    swatch: ['#090D0A', '#C4F63D', '#37B93A'],
  },
  'emerald-midnight': {
    id: 'emerald-midnight',
    name: 'மரகத இரவு',
    description: 'இருள் மரகத வனப் பின்னணி & பச்சை ஒளி',
    isDark: true,
    appBg: '#06110D',
    surface: '#0C1D16',
    surfaceElevated: '#122920',
    border: '#1D3C30',
    textPrimary: '#ECFDF5',
    textMuted: '#86B8A4',
    accent: '#34D399',
    accentHover: '#6EE7B7',
    accentText: '#042117',
    stageGradient: 'linear-gradient(180deg, #5EEAD4 0%, #10B981 52%, #047857 100%)',
    stageHeadingColor: '#04241B',
    stageSubtextColor: '#0B3A2C',
    phoneBg: '#081510',
    phoneSurface: '#10241C',
    phoneBorder: '#1E3F32',
    phoneText: '#ECFDF5',
    phoneMuted: '#84B4A0',
    swatch: ['#06110D', '#34D399', '#047857'],
  },
  'amoled-mint': {
    id: 'amoled-mint',
    name: 'ஆமோலெட் புதினா',
    description: 'முழுமையான கருப்பு OLED திரை & புதினா பச்சை',
    isDark: true,
    appBg: '#000000',
    surface: '#0B0F0C',
    surfaceElevated: '#121814',
    border: '#1F2B23',
    textPrimary: '#F7FBF8',
    textMuted: '#8FA394',
    accent: '#4ADE80',
    accentHover: '#86EFAC',
    accentText: '#04170B',
    stageGradient: 'linear-gradient(180deg, #86EFAC 0%, #22C55E 52%, #15803D 100%)',
    stageHeadingColor: '#052310',
    stageSubtextColor: '#0E3A1E',
    phoneBg: '#000000',
    phoneSurface: '#0F1511',
    phoneBorder: '#202E24',
    phoneText: '#F8FCF9',
    phoneMuted: '#8DA392',
    swatch: ['#000000', '#4ADE80', '#15803D'],
  },
  'moss-graphite': {
    id: 'moss-graphite',
    name: 'பாசி கிராஃபைட்',
    description: 'சாம்பல்-கருப்பு பின்னணி & ஆலிவ் பச்சை நிறம்',
    isDark: true,
    appBg: '#121411',
    surface: '#1A1D18',
    surfaceElevated: '#232820',
    border: '#31382C',
    textPrimary: '#F4F6F1',
    textMuted: '#A1AB9A',
    accent: '#A3E635',
    accentHover: '#BEF264',
    accentText: '#141E05',
    stageGradient: 'linear-gradient(180deg, #D9F99D 0%, #84CC16 52%, #3F6212 100%)',
    stageHeadingColor: '#162405',
    stageSubtextColor: '#273D0B',
    phoneBg: '#141712',
    phoneSurface: '#1E221B',
    phoneBorder: '#323A2D',
    phoneText: '#F4F6F1',
    phoneMuted: '#9EA897',
    swatch: ['#121411', '#A3E635', '#3F6212'],
  },
  'daylight-lime': {
    id: 'daylight-lime',
    name: 'பகல் எலுமிச்சை',
    description: 'தெளிவான வெள்ளை பின்னணி & எலுமிச்சை பச்சை',
    isDark: false,
    appBg: '#F6F9F4',
    surface: '#FFFFFF',
    surfaceElevated: '#EFF5EC',
    border: '#DCE6D8',
    textPrimary: '#111B11',
    textMuted: '#536854',
    accent: '#2DB836',
    accentHover: '#239D2B',
    accentText: '#FFFFFF',
    stageGradient: 'linear-gradient(180deg, #C7F841 0%, #8CE335 50%, #44C634 100%)',
    stageHeadingColor: '#0E1F0B',
    stageSubtextColor: '#1E3C19',
    phoneBg: '#FFFFFF',
    phoneSurface: '#F3F7F1',
    phoneBorder: '#E0EAE0',
    phoneText: '#111B11',
    phoneMuted: '#596E5A',
    swatch: ['#F6F9F4', '#C7F841', '#44C634'],
  },
  'sunset-orange': {
    id: 'sunset-orange',
    name: 'செம்மஞ்சள் ஒளி',
    description: 'வெள்ளை பின்னணி & இளம் ஆரஞ்சு நிற ஒளி',
    isDark: false,
    appBg: '#FFF8F3',
    surface: '#FFFFFF',
    surfaceElevated: '#FFF1E6',
    border: '#F7D9C4',
    textPrimary: '#1F130B',
    textMuted: '#7C5A43',
    accent: '#F97316',
    accentHover: '#EA580C',
    accentText: '#FFFFFF',
    stageGradient: 'linear-gradient(180deg, #FFC266 0%, #FF8A2B 50%, #EA580C 100%)',
    stageHeadingColor: '#2A1205',
    stageSubtextColor: '#4A200B',
    phoneBg: '#FFFFFF',
    phoneSurface: '#FFF4EB',
    phoneBorder: '#F5D6BE',
    phoneText: '#1F130B',
    phoneMuted: '#7C5A43',
    swatch: ['#FFF8F3', '#FF8A2B', '#EA580C'],
  },
};

export const THEME_LIST: ThemeDefinition[] = [
  THEMES['obsidian-lime'],
  THEMES['emerald-midnight'],
  THEMES['amoled-mint'],
  THEMES['moss-graphite'],
  THEMES['daylight-lime'],
  THEMES['sunset-orange'],
];
