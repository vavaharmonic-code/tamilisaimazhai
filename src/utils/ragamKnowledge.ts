import { CarnaticNotationToken } from '../types/music';

export interface SruthiInfo {
  pc: number;
  note: string;
  kattai: string;
  baseHz: number;
}

export const SRUTHI_TABLE: SruthiInfo[] = [
  { pc: 0, note: 'C', kattai: '1 கட்டை', baseHz: 261.63 },
  { pc: 1, note: 'C#', kattai: '1½ கட்டை', baseHz: 277.18 },
  { pc: 2, note: 'D', kattai: '2 கட்டை', baseHz: 293.66 },
  { pc: 3, note: 'D#', kattai: '2½ கட்டை', baseHz: 311.13 },
  { pc: 4, note: 'E', kattai: '3 கட்டை', baseHz: 329.63 },
  { pc: 5, note: 'F', kattai: '4 கட்டை', baseHz: 349.23 },
  { pc: 6, note: 'F#', kattai: '4½ கட்டை', baseHz: 369.99 },
  { pc: 7, note: 'G', kattai: '5 கட்டை', baseHz: 392.0 },
  { pc: 8, note: 'G#', kattai: '5½ கட்டை', baseHz: 415.3 },
  { pc: 9, note: 'A', kattai: '6 கட்டை', baseHz: 440.0 },
  { pc: 10, note: 'A#', kattai: '6½ கட்டை', baseHz: 466.16 },
  { pc: 11, note: 'B', kattai: '7 கட்டை', baseHz: 493.88 },
];

export const SWARA_LABELS_TAMIL = [
  'ச',
  'ரி1',
  'ரி2',
  'க2',
  'க3',
  'ம1',
  'ம2',
  'ப',
  'த1',
  'த2',
  'நி2',
  'நி3',
] as const;

export const SWARA_LABELS_SHORT = [
  'S',
  'R1',
  'R2',
  'G2',
  'G3',
  'M1',
  'M2',
  'P',
  'D1',
  'D2',
  'N2',
  'N3',
] as const;

export interface CarnaticRagamProfile {
  tamil: string;
  english: string;
  intervals: number[];
  arohanam: string;
  avarohanam: string;
}

export const CARNATIC_RAGAS: CarnaticRagamProfile[] = [
  {
    tamil: 'மோகனம்',
    english: 'Mohanam',
    intervals: [0, 2, 4, 7, 9],
    arohanam: 'S R2 G3 P D2 S',
    avarohanam: 'S D2 P G3 R2 S',
  },
  {
    tamil: 'கல்யாணி',
    english: 'Kalyani',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    arohanam: 'S R2 G3 M2 P D2 N3 S',
    avarohanam: 'S N3 D2 P M2 G3 R2 S',
  },
  {
    tamil: 'சங்கராபரணம்',
    english: 'Shankarabharanam',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    arohanam: 'S R2 G3 M1 P D2 N3 S',
    avarohanam: 'S N3 D2 P M1 G3 R2 S',
  },
  {
    tamil: 'கரஹரப்பரியா',
    english: 'Kharaharapriya',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    arohanam: 'S R2 G2 M1 P D2 N2 S',
    avarohanam: 'S N2 D2 P M1 G2 R2 S',
  },
  {
    tamil: 'ஹம்சத்வனி',
    english: 'Hamsadhwani',
    intervals: [0, 2, 4, 7, 11],
    arohanam: 'S R2 G3 P N3 S',
    avarohanam: 'S N3 P G3 R2 S',
  },
  {
    tamil: 'ஹிந்தோளம்',
    english: 'Hindolam',
    intervals: [0, 3, 5, 8, 10],
    arohanam: 'S G2 M1 D1 N2 S',
    avarohanam: 'S N2 D1 M1 G2 S',
  },
  {
    tamil: 'சுத்த தன்யாசி',
    english: 'Suddha Dhanyasi',
    intervals: [0, 3, 5, 7, 10],
    arohanam: 'S G2 M1 P N2 S',
    avarohanam: 'S N2 P M1 G2 S',
  },
  {
    tamil: 'கீரவாணி',
    english: 'Keeravani',
    intervals: [0, 2, 3, 5, 7, 8, 11],
    arohanam: 'S R2 G2 M1 P D1 N3 S',
    avarohanam: 'S N3 D1 P M1 G2 R2 S',
  },
  {
    tamil: 'சிந்துபைரவி',
    english: 'Sindhubhairavi',
    intervals: [0, 1, 2, 3, 5, 7, 8, 10],
    arohanam: 'S R2 G2 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 P M1 G2 R1 S',
  },
  {
    tamil: 'மாயாமாளவகௌளை',
    english: 'Mayamalavagowla',
    intervals: [0, 1, 4, 5, 7, 8, 11],
    arohanam: 'S R1 G3 M1 P D1 N3 S',
    avarohanam: 'S N3 D1 P M1 G3 R1 S',
  },
  {
    tamil: 'ஹரிகாம்போஜி',
    english: 'Harikambhoji',
    intervals: [0, 2, 4, 5, 7, 9, 10],
    arohanam: 'S R2 G3 M1 P D2 N2 S',
    avarohanam: 'S N2 D2 P M1 G3 R2 S',
  },
  {
    tamil: 'நடபைரவி',
    english: 'Natabhairavi',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    arohanam: 'S R2 G2 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 P M1 G2 R2 S',
  },
  {
    tamil: 'ஹனுமத்தோடி',
    english: 'Hanumatodi',
    intervals: [0, 1, 3, 5, 7, 8, 10],
    arohanam: 'S R1 G2 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 P M1 G2 R1 S',
  },
  {
    tamil: 'ஆபேரி',
    english: 'Abheri',
    intervals: [0, 3, 5, 7, 9, 10],
    arohanam: 'S G2 M1 P N2 S',
    avarohanam: 'S N2 D2 P M1 G2 R2 S',
  },
  {
    tamil: 'சிவரஞ்சனி',
    english: 'Shivaranjani',
    intervals: [0, 2, 3, 7, 9],
    arohanam: 'S R2 G2 P D2 S',
    avarohanam: 'S D2 P G2 R2 S',
  },
  {
    tamil: 'பூபாளம்',
    english: 'Bhoopalam',
    intervals: [0, 1, 3, 7, 8],
    arohanam: 'S R1 G2 P D1 S',
    avarohanam: 'S D1 P G2 R1 S',
  },
  {
    tamil: 'சாருகேசி',
    english: 'Charukesi',
    intervals: [0, 2, 4, 5, 7, 8, 10],
    arohanam: 'S R2 G3 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 P M1 G3 R2 S',
  },
  {
    tamil: 'சண்முகப்பிரியா',
    english: 'Shanmukhapriya',
    intervals: [0, 2, 3, 6, 7, 8, 10],
    arohanam: 'S R2 G2 M2 P D1 N2 S',
    avarohanam: 'S N2 D1 P M2 G2 R2 S',
  },
  {
    tamil: 'கல்யாணவசந்தம்',
    english: 'Kalyanavasantham',
    intervals: [0, 3, 5, 8, 11],
    arohanam: 'S G2 M1 D1 N3 S',
    avarohanam: 'S N3 D1 P M1 G2 R2 S',
  },
  {
    tamil: 'மதுவந்தி',
    english: 'Madhuvanti',
    intervals: [0, 2, 3, 6, 7, 9, 11],
    arohanam: 'S G2 M2 P N3 S',
    avarohanam: 'S N3 D2 P M2 G2 R2 S',
  },
  {
    tamil: 'வாசஸ்பதி',
    english: 'Vachaspati',
    intervals: [0, 2, 4, 6, 7, 9, 10],
    arohanam: 'S R2 G3 M2 P D2 N2 S',
    avarohanam: 'S N2 D2 P M2 G3 R2 S',
  },
  {
    tamil: 'சாரமதி',
    english: 'Saramati',
    intervals: [0, 2, 3, 5, 7, 8],
    arohanam: 'S R2 G2 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 M1 G2 S',
  },
  {
    tamil: 'மத்யமாவதி',
    english: 'Madhyamavati',
    intervals: [0, 2, 5, 7, 10],
    arohanam: 'S R2 M1 P N2 S',
    avarohanam: 'S N2 P M1 R2 S',
  },
  {
    tamil: 'ஆரபி',
    english: 'Arabhi',
    intervals: [0, 2, 5, 7, 9],
    arohanam: 'S R2 M1 P D2 S',
    avarohanam: 'S N3 D2 P M1 G3 R2 S',
  },
  {
    tamil: 'நாட்டை',
    english: 'Nattai',
    intervals: [0, 3, 4, 5, 7, 11],
    arohanam: 'S R3 G3 M1 P D3 N3 S',
    avarohanam: 'S N3 P M1 R3 S',
  },
  {
    tamil: 'ரீதிகௌளை',
    english: 'Reethigowlai',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    arohanam: 'S G2 R2 G2 M1 N2 D2 M1 N2 N2 S',
    avarohanam: 'S N2 D2 M1 G2 M1 P M1 G2 R2 S',
  },
];

export interface CuratedSongRagam {
  pattern: RegExp;
  raagamTamil: string;
  raagamEnglish: string;
  arohanam: string;
  avarohanam: string;
  noteTamil?: string;
}

const CURATED_SONG_RAGAS: CuratedSongRagam[] = [
  {
    pattern: /\bpani\s*vizhum\b/i,
    raagamTamil: 'நாட்டை',
    raagamEnglish: 'Nattai',
    arohanam: 'S R3 G3 M1 P D3 N3 S',
    avarohanam: 'S N3 P M1 R3 S',
    noteTamil: 'இளையராஜாவின் "நினைவெல்லாம் நித்யா" — நாட்டை ராக அமைப்பு.',
  },
  {
    pattern: /\bpadariyae?n\s*padippariyae?n\b/i,
    raagamTamil: 'சாரமதி',
    raagamEnglish: 'Saramati',
    arohanam: 'S R2 G2 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 M1 G2 S',
    noteTamil: '"சிந்து பைரவி" படத்தில் சாரமதி ராகத்தில் அமைந்த பாடல்.',
  },
  {
    pattern: /\bpillai\s*nila\b/i,
    raagamTamil: 'மோகனம்',
    raagamEnglish: 'Mohanam',
    arohanam: 'S R2 G3 P D2 S',
    avarohanam: 'S D2 P G3 R2 S',
    noteTamil: 'மோகன ராகச் சாயலில் அமைந்த மெல்லிசைப் பாடல்.',
  },
  {
    pattern: /\bpoonkadhavae|poongathave\b/i,
    raagamTamil: 'மாயாமாளவகௌளை',
    raagamEnglish: 'Mayamalavagowla',
    arohanam: 'S R1 G3 M1 P D1 N3 S',
    avarohanam: 'S N3 D1 P M1 G3 R1 S',
    noteTamil: '"நிழல்கள்" படத்தில் மாயாமாளவகௌளை ராகத்தில் அமைந்த பாடல்.',
  },
  {
    pattern: /\bvaseegara\b/i,
    raagamTamil: 'நடபைரவி',
    raagamEnglish: 'Natabhairavi',
    arohanam: 'S R2 G2 M1 P D1 N2 S',
    avarohanam: 'S N2 D1 P M1 G2 R2 S',
    noteTamil: '"மின்னலே" படத்தில் நடபைரவி ராகச் சாயலில் அமைந்த பாடல்.',
  },
  {
    pattern: /\buyire\s*uyire\b/i,
    raagamTamil: 'ஹரிகாம்போஜி',
    raagamEnglish: 'Harikambhoji',
    arohanam: 'S R2 G3 M1 P D2 N2 S',
    avarohanam: 'S N2 D2 P M1 G3 R2 S',
    noteTamil: '"பம்பாய்" படத்தில் ஹரிகாம்போஜி ராகச் சாயலில் அமைந்த பாடல்.',
  },
  {
    pattern: /\bvennilave\s*vennilave\b/i,
    raagamTamil: 'கீரவாணி',
    raagamEnglish: 'Keeravani',
    arohanam: 'S R2 G2 M1 P D1 N3 S',
    avarohanam: 'S N3 D1 P M1 G2 R2 S',
    noteTamil: '"மின்சார கனவு" படத்தில் கீரவாணி ராகத்தில் அமைந்த பாடல்.',
  },
  {
    pattern: /\bvenmathiye\b/i,
    raagamTamil: 'ரீதிகௌளை',
    raagamEnglish: 'Reethigowlai',
    arohanam: 'S G2 R2 G2 M1 N2 D2 M1 N2 N2 S',
    avarohanam: 'S N2 D2 M1 G2 M1 P M1 G2 R2 S',
    noteTamil: '"மின்னலே" படத்தில் ரீதிகௌளை ராகச் சாயலில் அமைந்த பாடல்.',
  },
];

export function findCuratedSongRagam(title: string, fileName: string): CuratedSongRagam | null {
  if (isMedleyOrGenericTrack(title, fileName)) return null;
  const hay = `${title} ${fileName}`;
  for (const entry of CURATED_SONG_RAGAS) {
    if (entry.pattern.test(hay)) return entry;
  }
  return null;
}

export function isMedleyOrGenericTrack(title: string, fileName: string): boolean {
  const combined = `${title} ${fileName}`;
  return (
    /\b(vol|volume|part|disc|cd|side|jukebox|nonstop|medley|audio\s*vol)\b/i.test(combined) ||
    /^(\d{1,3}[-_.\s]*)?track\s*\d+$/i.test(title.trim())
  );
}

export function formatSwarasInTamil(notation: string): string {
  const map: Record<string, string> = {
    S: 'ச',
    R1: 'ரி1',
    R2: 'ரி2',
    R3: 'ரி3',
    G1: 'க1',
    G2: 'க2',
    G3: 'க3',
    M1: 'ம1',
    M2: 'ம2',
    P: 'ப',
    D1: 'த1',
    D2: 'த2',
    D3: 'த3',
    N1: 'நி1',
    N2: 'நி2',
    N3: 'நி3',
  };
  return notation.replace(/\b(R[123]|G[123]|M[12]|D[123]|N[123]|S|P)\b/g, (m) => map[m] ?? m);
}

export function getTempoLabelTamil(bpm: number): string {
  if (!bpm || bpm <= 0) return 'கணிக்கிறது...';
  if (bpm < 76) return 'விளம்ப காலம்';
  if (bpm <= 108) return 'மத்திம காலம்';
  if (bpm <= 136) return 'துரித காலம்';
  return 'அதி துரித காலம்';
}

export function getTaalamForTimeSignature(ts: string): string {
  switch (ts) {
    case '3/4':
      return 'ரூபக தாளம்';
    case '6/8':
      return 'திஸ்ர நடை';
    case '7/8':
      return 'மிஸ்ர சாபு தாளம்';
    case '5/8':
      return 'கண்ட சாபு தாளம்';
    case '2/4':
      return 'ஏக தாளம்';
    case '4/4':
    default:
      return 'ஆதி தாளம்';
  }
}

export function matchRagamFromRelChroma(relChroma: number[]): {
  ragam: CarnaticRagamProfile;
  activeSwaras: string[];
} {
  const maxVal = Math.max(...relChroma, 1e-6);
  const norm = relChroma.map((v) => v / maxVal);

  let bestRagam = CARNATIC_RAGAS[0];
  let bestScore = -Infinity;

  for (const ragam of CARNATIC_RAGAS) {
    const inSet = new Set(ragam.intervals);
    let inEnergy = 0;
    let outEnergy = 0;
    let activeCount = 0;

    for (let i = 0; i < 12; i++) {
      const val = norm[i] ?? 0;
      if (inSet.has(i)) {
        inEnergy += val;
        if (val >= 0.25) activeCount++;
      } else {
        outEnergy += val;
      }
    }

    const coverage = activeCount / ragam.intervals.length;
    // Reward in-scale energy and coverage, penalize out-of-scale notes, lightly normalize by scale size
    const score =
      inEnergy / Math.sqrt(ragam.intervals.length) +
      coverage * 0.42 -
      outEnergy * 0.88;

    if (score > bestScore) {
      bestScore = score;
      bestRagam = ragam;
    }
  }

  const activeSwaras = SWARA_LABELS_SHORT.filter((_, idx) => norm[idx] >= 0.3);
  if (activeSwaras.length === 0) {
    activeSwaras.push('S');
  }

  return { ragam: bestRagam, activeSwaras };
}

/**
 * Formats a Carnatic notation token (octave dots, speed brackets, and PDF gamaka symbols).
 */
export function formatCarnaticTokenText(
  tok: CarnaticNotationToken,
  lang: 'en' | 'ta'
): string {
  const sym = lang === 'ta' ? tok.swaraTamil : tok.swaraShort;
  if (sym === ',' || sym === ';' || sym === '-' || sym === '–' || sym === '[' || sym === ']') {
    return sym;
  }

  let out = sym;
  if (tok.octave === 1) out += '\u02D9'; // தார ஸ்தாயி (˙)
  else if (tok.octave === 2) out += '\u00A8'; // அதி தார (¨)
  else if (tok.octave === -1) out += '.'; // மந்திர ஸ்தாயி (.)
  else if (tok.octave === -2) out += '..'; // அனுமந்திர (..)

  if (tok.isAnnya) out += '*';

  switch (tok.gamaka) {
    case 'kampita':
      out += '~';
      break;
    case 'jaru-up':
      out = `/${out}`;
      break;
    case 'jaru-down':
      out = `\\${out}`;
      break;
    case 'nokku':
      out += '^';
      break;
    case 'odukkal':
      out += 'v';
      break;
    case 'jandai':
      out = `(${out}${sym})`;
      break;
    default:
      break;
  }

  if (tok.pitchBend === 'up' && tok.gamaka !== 'jaru-up') {
    out += '↗';
  } else if (tok.pitchBend === 'down' && tok.gamaka !== 'jaru-down') {
    out += '↘';
  }

  return out;
}
