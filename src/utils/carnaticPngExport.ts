import { CarnaticNotationBar, Song, SongRagamAnalysis, ThemeDefinition } from '../types/music';
import { formatCarnaticTokenText } from './ragamKnowledge';
import { formatSongTitle } from './tamilMetadata';

export interface CarnaticSheetExportData {
  theme: ThemeDefinition;
  song: Song;
  raagamTamil: string;
  raagamEnglish: string;
  arohanam?: string;
  avarohanam?: string;
  timeSignature: string;
  taalamTamil: string;
  sruthiKattai: string;
  sruthiNote: string;
  sruthiHz?: number;
  tempoBpm: number;
  tempoLabelTamil: string;
  analysis: SongRagamAnalysis | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let curY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = word;
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function formatBarString(bar: CarnaticNotationBar, lang: 'en' | 'ta'): string {
  let out = '';
  for (let i = 0; i < bar.tokens.length; i++) {
    const tok = bar.tokens[i];
    const formatted = formatCarnaticTokenText(tok, lang);
    const prev = i > 0 ? bar.tokens[i - 1] : null;
    if (i === 0) {
      out += formatted;
    } else if (prev && (prev.swaraShort === '[' || formatted === ']')) {
      out += formatted;
    } else {
      out += ` ${formatted}`;
    }
  }
  return out;
}

export async function downloadCarnaticSwaraSheetPng(
  data: CarnaticSheetExportData
): Promise<void> {
  const { theme } = data;
  const WIDTH = 1400;
  const PAD = 56;
  const CONTENT_W = WIDTH - PAD * 2;
  const bars = data.analysis?.vocalNotationBars ?? [];
  const barsPerRow = 4;
  const rowCount = Math.max(1, Math.ceil(bars.length / barsPerRow));

  const headerH = 145;
  const metaGridH = 260;
  const swaraSummaryH = 96;
  const rowH = 92;
  const notationBoxH = 96 + rowCount * rowH + 40;
  const footerH = 74;
  const TOTAL_H = PAD + headerH + 24 + metaGridH + 20 + swaraSummaryH + 20 + notationBoxH + 20 + footerH + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = TOTAL_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // User-selected theme colors
  ctx.fillStyle = theme.appBg;
  ctx.fillRect(0, 0, WIDTH, TOTAL_H);

  // Outer card surface (borderless rounded container)
  drawRoundedRect(ctx, 24, 24, WIDTH - 48, TOTAL_H - 48, 34, theme.surface);

  let y = PAD + 14;
  const title = formatSongTitle(data.song.title);
  const subParts = [
    data.song.movie && data.song.movie !== 'தமிழ் தொகுப்பு' ? data.song.movie : '',
    data.song.composer && data.song.composer !== 'தமிழ் இசை' ? data.song.composer : '',
  ].filter(Boolean);

  // Header
  ctx.fillStyle = theme.accent;
  ctx.font = '700 22px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
  ctx.fillText('இசை மழை  •  CARNATIC VOCAL SWARA NOTATION SHEET', PAD, y);
  y += 42;

  ctx.fillStyle = theme.textPrimary;
  ctx.font = '700 34px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
  ctx.fillText(title.slice(0, 58), PAD, y);
  y += 34;

  ctx.fillStyle = theme.textMuted;
  ctx.font = '500 20px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
  const metaLine = subParts.length > 0
    ? `${subParts.join('  •  ')}  •  ${new Date().toLocaleDateString()}`
    : `Generated on ${new Date().toLocaleDateString()}`;
  ctx.fillText(metaLine, PAD, y);
  y += 44;

  // 2x2 Musical Metadata Boxes (borderless rounded rectangles)
  const cardGap = 20;
  const cardW = (CONTENT_W - cardGap) / 2;
  const cardH = 118;

  const cards = [
    {
      label: 'ராகம் (RAAGAM)',
      main: `${data.raagamTamil}${data.raagamEnglish ? ` (${data.raagamEnglish})` : ''}`,
      sub: data.arohanam
        ? `↑ ${data.arohanam}${data.avarohanam ? `   ↓ ${data.avarohanam}` : ''}`
        : 'Scale estimated from audio',
    },
    {
      label: 'நேரக் குறிப்பு (TIME SIGNATURE / TAALAM)',
      main: `${data.timeSignature}   •   ${data.taalamTamil || 'ஆதி தாளம்'}`,
      sub: 'Beat cycle aligned per Avartanam bar',
    },
    {
      label: 'சுருதி (SRUTHI / PITCH)',
      main: `${data.sruthiKattai}${data.sruthiNote ? ` (${data.sruthiNote})` : ''}`,
      sub: data.sruthiHz ? `Tonic Reference: ~${data.sruthiHz} Hz` : 'Tonic Pitch Reference',
    },
    {
      label: 'வேகம் (TEMPO)',
      main: data.tempoBpm > 0 ? `${data.tempoBpm} BPM` : '—',
      sub: data.tempoLabelTamil || 'Beats Per Minute',
    },
  ];

  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = PAD + col * (cardW + cardGap);
    const cy = y + row * (cardH + cardGap);

    drawRoundedRect(ctx, cx, cy, cardW, cardH, 22, theme.surfaceElevated);

    ctx.fillStyle = theme.textMuted;
    ctx.font = '600 17px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
    ctx.fillText(c.label, cx + 24, cy + 34);

    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 26px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
    ctx.fillText(c.main, cx + 24, cy + 72);

    ctx.fillStyle = theme.accent;
    ctx.font = '500 16px "JetBrains Mono", "Noto Sans Tamil", monospace';
    ctx.fillText(c.sub.slice(0, 62), cx + 24, cy + 100);
  });

  y += cardH * 2 + cardGap + 24;

  // Vocal Swaras Summary Box (borderless rounded rectangle)
  drawRoundedRect(ctx, PAD, y, CONTENT_W, swaraSummaryH, 22, theme.surfaceElevated);
  ctx.fillStyle = theme.textMuted;
  ctx.font = '600 17px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
  ctx.fillText('குரல் சுரங்கள் (CAPTURED VOCAL SWARAS)', PAD + 24, y + 34);

  const activeVocal = data.analysis?.vocalActiveSwaras ?? [];
  ctx.fillStyle = theme.accent;
  ctx.font = '700 23px "JetBrains Mono", "Noto Sans Tamil", monospace';
  ctx.fillText(
    activeVocal.length > 0 ? activeVocal.join('   ') : 'S   R2   G3   P   D2',
    PAD + 24,
    y + 72
  );

  y += swaraSummaryH + 24;

  // Carnatic Vocal Swara Notation Bars Box
  drawRoundedRect(ctx, PAD, y, CONTENT_W, notationBoxH, 24, theme.surfaceElevated);
  ctx.fillStyle = theme.textMuted;
  ctx.font = '600 18px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
  ctx.fillText(
    'CARNATIC VOCAL NOTATIONS (SUNG LYRIC SWARA SEQUENCE)',
    PAD + 24,
    y + 38
  );

  let ny = y + 76;
  if (bars.length === 0) {
    ctx.fillStyle = theme.textMuted;
    ctx.font = '500 20px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
    drawWrappedText(
      ctx,
      'Play the vocal portion of the song to capture exact sung swaras into notation bars.',
      PAD + 24,
      ny + 16,
      CONTENT_W - 48,
      30
    );
  } else {
    for (let r = 0; r < rowCount; r++) {
      const rowBars = bars.slice(r * barsPerRow, (r + 1) * barsPerRow);
      const enRow =
        '|  ' +
        rowBars.map((b) => formatBarString(b, 'en')).join('  |  ') +
        (r === rowCount - 1 ? '  ||' : '  |');
      const taRow =
        '|  ' +
        rowBars.map((b) => formatBarString(b, 'ta')).join('  |  ') +
        (r === rowCount - 1 ? '  ||' : '  |');

      // Subtle alternating row tint (no outline)
      if (r % 2 === 0) {
        drawRoundedRect(ctx, PAD + 16, ny - 26, CONTENT_W - 32, 74, 14, theme.surface);
      }

      ctx.fillStyle = theme.textPrimary;
      ctx.font = '700 22px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(enRow, PAD + 28, ny + 2);

      ctx.fillStyle = theme.accent;
      ctx.font = '600 18px "Noto Sans Tamil", system-ui, sans-serif';
      ctx.fillText(taRow, PAD + 28, ny + 32);

      ny += rowH;
    }
  }

  y += notationBoxH + 22;

  // Footer Legend
  ctx.fillStyle = theme.textMuted;
  ctx.font = '500 16px "Noto Sans Tamil", "Outfit", system-ui, sans-serif';
  ctx.fillText(
    'Guide: , = +1 Beat   ; = +2 Beats   – = Rest   [சரி] = Speed   ~ = Kampitam   /\\ = Jaru   ↗↘ = Pitch Bend   ^v = Nokku   () = Jandai   * = Annya',
    PAD,
    y + 24
  );

  // Trigger download
  const safeBase = title
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF]+/gi, '-')
    .replace(/^-+|-+$/g, '') || 'tamil-song';

  await new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve();
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeBase}-carnatic-swaras.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, 'image/png');
  });
}
