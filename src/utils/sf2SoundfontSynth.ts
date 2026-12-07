import { PitchBendPoint, VocalSwaraNote } from '../types/music';

export interface Sf2PresetOption {
  program: number;
  bank: number;
  name: string;
  tamilHint?: string;
}

/**
 * Curated top presets from Masterpiece.sf2 plus full Bank 0 melodic access.
 */
export const MASTERPIECE_SF2_FEATURED_PRESETS: Sf2PresetOption[] = [
  { program: 40, bank: 0, name: 'Solo Violin Room', tamilHint: 'வயலின்' },
  { program: 73, bank: 0, name: 'Unison Flute', tamilHint: 'புல்லாங்குழல்' },
  { program: 0, bank: 0, name: 'Yamaha 9ft Grand', tamilHint: 'பியானோ' },
  { program: 104, bank: 0, name: 'Sitar', tamilHint: 'சித்தார்' },
  { program: 111, bank: 0, name: 'Shenai', tamilHint: 'ஷெனாய் / நாதஸ்வரம்' },
  { program: 24, bank: 0, name: 'Nylon Guitar', tamilHint: 'கிட்டார்' },
  { program: 22, bank: 0, name: 'Harmonica Vibrato', tamilHint: 'ஹார்மோனிகா' },
  { program: 65, bank: 0, name: 'Unison Alto Sax', tamilHint: 'சாக்ஸபோன்' },
  { program: 48, bank: 0, name: 'Strings', tamilHint: 'வயலின் தொகுப்பு' },
  { program: 46, bank: 0, name: 'Harp Room', tamilHint: 'ஹார்ப் / யாழ்' },
  { program: 75, bank: 0, name: 'Pan Flute Room', tamilHint: 'பான் புல்லாங்குழல்' },
  { program: 68, bank: 0, name: 'Unison Oboe', tamilHint: 'ஓபோ' },
  { program: 53, bank: 0, name: 'Voice Oohs', tamilHint: 'குரல் இசை' },
  { program: 20, bank: 0, name: 'Reed Organ', tamilHint: 'ஹார்மோனியம்' },
];

export const SF2_URL = '/assets/soundfonts/Masterpiece.sf2';

interface Sf2SampleHeader {
  name: string;
  start: number;
  end: number;
  startLoop: number;
  endLoop: number;
  sampleRate: number;
  originalPitch: number;
  pitchCorrection: number;
  sampleLink: number;
  sampleType: number;
}

interface Sf2Generator {
  oper: number;
  u16: number;
  i16: number;
  loByte: number;
  hiByte: number;
}

interface Sf2Bag {
  genNdx: number;
}

interface Sf2PresetRecord {
  name: string;
  preset: number;
  bank: number;
  bagNdx: number;
}

interface Sf2InstRecord {
  name: string;
  bagNdx: number;
}

interface ParsedSf2Bank {
  smplOffset: number;
  smplByteLength: number;
  rawBytes: Uint8Array;
  phdr: Sf2PresetRecord[];
  pbag: Sf2Bag[];
  pgen: Sf2Generator[];
  inst: Sf2InstRecord[];
  ibag: Sf2Bag[];
  igen: Sf2Generator[];
  shdr: Sf2SampleHeader[];
}

interface ResolvedSampleZone {
  sample: Sf2SampleHeader;
  sampleIndex: number;
  keyLo: number;
  keyHi: number;
  velLo: number;
  velHi: number;
  rootKey: number;
  coarseTune: number;
  fineTune: number;
  scaleTuning: number;
  sampleModes: number;
  attenuationCb: number;
  attackSec: number;
  releaseSec: number;
  sustainLevel: number;
  startOffset: number;
  endOffset: number;
  startLoopOffset: number;
  endLoopOffset: number;
}

let cachedBankPromise: Promise<ParsedSf2Bank> | null = null;
let cachedParsedBank: ParsedSf2Bank | null = null;

function readAscii(view: DataView, offset: number, maxLen: number): string {
  let out = '';
  for (let i = 0; i < maxLen; i++) {
    const ch = view.getUint8(offset + i);
    if (ch === 0) break;
    out += String.fromCharCode(ch);
  }
  return out.trim();
}

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function parseGenArray(view: DataView, start: number, size: number): Sf2Generator[] {
  const count = Math.floor(size / 4);
  const out: Sf2Generator[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const o = start + i * 4;
    out[i] = {
      oper: view.getUint16(o, true),
      u16: view.getUint16(o + 2, true),
      i16: view.getInt16(o + 2, true),
      loByte: view.getUint8(o + 2),
      hiByte: view.getUint8(o + 3),
    };
  }
  return out;
}

function parseBagArray(view: DataView, start: number, size: number): Sf2Bag[] {
  const count = Math.floor(size / 4);
  const out: Sf2Bag[] = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = { genNdx: view.getUint16(start + i * 4, true) };
  }
  return out;
}

function parseSf2Buffer(buffer: ArrayBuffer): ParsedSf2Bank {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (readFourCC(view, 0) !== 'RIFF' || readFourCC(view, 8) !== 'sfbk') {
    throw new Error('Invalid SF2 SoundFont header.');
  }

  let smplOffset = 0;
  let smplByteLength = 0;
  let phdr: Sf2PresetRecord[] = [];
  let pbag: Sf2Bag[] = [];
  let pgen: Sf2Generator[] = [];
  let inst: Sf2InstRecord[] = [];
  let ibag: Sf2Bag[] = [];
  let igen: Sf2Generator[] = [];
  let shdr: Sf2SampleHeader[] = [];

  let pos = 12;
  const totalLen = buffer.byteLength;

  while (pos + 8 <= totalLen) {
    const cid = readFourCC(view, pos);
    const csize = view.getUint32(pos + 4, true);
    const bodyStart = pos + 8;
    const endPos = Math.min(totalLen, bodyStart + csize);

    if (cid === 'LIST' && bodyStart + 4 <= endPos) {
      const listType = readFourCC(view, bodyStart);
      let subPos = bodyStart + 4;
      while (subPos + 8 <= endPos) {
        const subId = readFourCC(view, subPos);
        const subSize = view.getUint32(subPos + 4, true);
        const subBody = subPos + 8;
        const subEnd = Math.min(endPos, subBody + subSize);

        if (listType === 'sdta' && subId === 'smpl') {
          smplOffset = subBody;
          smplByteLength = subEnd - subBody;
        } else if (listType === 'pdta') {
          if (subId === 'phdr') {
            const count = Math.floor(subSize / 38);
            phdr = [];
            for (let i = 0; i < count; i++) {
              const o = subBody + i * 38;
              phdr.push({
                name: readAscii(view, o, 20),
                preset: view.getUint16(o + 20, true),
                bank: view.getUint16(o + 22, true),
                bagNdx: view.getUint16(o + 24, true),
              });
            }
          } else if (subId === 'pbag') {
            pbag = parseBagArray(view, subBody, subSize);
          } else if (subId === 'pgen') {
            pgen = parseGenArray(view, subBody, subSize);
          } else if (subId === 'inst') {
            const count = Math.floor(subSize / 22);
            inst = [];
            for (let i = 0; i < count; i++) {
              const o = subBody + i * 22;
              inst.push({
                name: readAscii(view, o, 20),
                bagNdx: view.getUint16(o + 20, true),
              });
            }
          } else if (subId === 'ibag') {
            ibag = parseBagArray(view, subBody, subSize);
          } else if (subId === 'igen') {
            igen = parseGenArray(view, subBody, subSize);
          } else if (subId === 'shdr') {
            const count = Math.floor(subSize / 46);
            shdr = [];
            for (let i = 0; i < count; i++) {
              const o = subBody + i * 46;
              shdr.push({
                name: readAscii(view, o, 20),
                start: view.getUint32(o + 20, true),
                end: view.getUint32(o + 24, true),
                startLoop: view.getUint32(o + 28, true),
                endLoop: view.getUint32(o + 32, true),
                sampleRate: view.getUint32(o + 36, true),
                originalPitch: view.getUint8(o + 40),
                pitchCorrection: view.getInt8(o + 41),
                sampleLink: view.getUint16(o + 42, true),
                sampleType: view.getUint16(o + 44, true),
              });
            }
          }
        }
        subPos = subEnd + (subSize % 2);
      }
    }
    pos = endPos + (csize % 2);
  }

  return {
    smplOffset,
    smplByteLength,
    rawBytes: bytes,
    phdr,
    pbag,
    pgen,
    inst,
    ibag,
    igen,
    shdr,
  };
}

export async function loadMasterpieceSf2(): Promise<ParsedSf2Bank> {
  if (cachedParsedBank) return cachedParsedBank;
  if (cachedBankPromise) return cachedBankPromise;

  cachedBankPromise = (async () => {
    let buffer: ArrayBuffer | null = null;
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open('isaimazhai-sf2-v1');
        const hit = await cache.match(SF2_URL);
        if (hit && hit.ok) {
          buffer = await hit.arrayBuffer();
        } else {
          const res = await fetch(SF2_URL);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const clone = res.clone();
          await cache.put(SF2_URL, clone);
          buffer = await res.arrayBuffer();
        }
      } catch {
        buffer = null;
      }
    }

    if (!buffer) {
      const res = await fetch(SF2_URL);
      if (!res.ok) throw new Error(`Unable to fetch SoundFont (${res.status})`);
      buffer = await res.arrayBuffer();
    }

    const parsed = parseSf2Buffer(buffer);
    cachedParsedBank = parsed;
    return parsed;
  })().catch((err) => {
    cachedBankPromise = null;
    throw err;
  });

  return cachedBankPromise;
}

export function listBank0Presets(bank: ParsedSf2Bank): Sf2PresetOption[] {
  return bank.phdr
    .filter((p) => p.bank === 0 && p.name !== 'EOP')
    .sort((a, b) => a.preset - b.preset)
    .map((p) => {
      const featured = MASTERPIECE_SF2_FEATURED_PRESETS.find(
        (f) => f.program === p.preset && f.bank === p.bank
      );
      return {
        program: p.preset,
        bank: p.bank,
        name: p.name,
        tamilHint: featured?.tamilHint,
      };
    });
}

function getZoneGenMap(
  bags: Sf2Bag[],
  gens: Sf2Generator[],
  bagIdx: number
): Map<number, Sf2Generator> {
  const map = new Map<number, Sf2Generator>();
  const startGen = bags[bagIdx]?.genNdx ?? 0;
  const endGen = bags[bagIdx + 1]?.genNdx ?? gens.length;
  for (let g = startGen; g < endGen && g < gens.length; g++) {
    map.set(gens[g].oper, gens[g]);
  }
  return map;
}

function timecentsToSec(tc: number, fallback: number): number {
  if (!Number.isFinite(tc)) return fallback;
  return Math.max(0.002, Math.min(8.0, Math.pow(2, tc / 1200)));
}

function resolveZonesForPreset(
  bank: ParsedSf2Bank,
  presetProgram: number,
  presetBank = 0
): ResolvedSampleZone[] {
  const pIdx = bank.phdr.findIndex(
    (p) => p.preset === presetProgram && p.bank === presetBank && p.name !== 'EOP'
  );
  if (pIdx < 0) return [];

  const startPBag = bank.phdr[pIdx].bagNdx;
  const endPBag = bank.phdr[pIdx + 1]?.bagNdx ?? bank.pbag.length;
  if (endPBag <= startPBag) return [];

  // Optional preset global zone (first bag without instrument oper 41)
  let pGlobal = new Map<number, Sf2Generator>();
  let firstLocalPBag = startPBag;
  const firstPMap = getZoneGenMap(bank.pbag, bank.pgen, startPBag);
  if (!firstPMap.has(41)) {
    pGlobal = firstPMap;
    firstLocalPBag++;
  }

  const resolved: ResolvedSampleZone[] = [];

  for (let pb = firstLocalPBag; pb < endPBag; pb++) {
    const pMap = new Map(pGlobal);
    const localP = getZoneGenMap(bank.pbag, bank.pgen, pb);
    localP.forEach((v, k) => pMap.set(k, v));

    const instGen = localP.get(41) ?? pMap.get(41);
    if (!instGen) continue;
    const instIdx = instGen.u16;
    if (instIdx >= bank.inst.length - 1) continue;

    const pKeyRange = pMap.get(43);
    const pKeyLo = pKeyRange ? pKeyRange.loByte : 0;
    const pKeyHi = pKeyRange ? pKeyRange.hiByte : 127;
    const pVelRange = pMap.get(44);
    const pVelLo = pVelRange ? pVelRange.loByte : 0;
    const pVelHi = pVelRange ? pVelRange.hiByte : 127;

    const startIBag = bank.inst[instIdx].bagNdx;
    const endIBag = bank.inst[instIdx + 1]?.bagNdx ?? bank.ibag.length;
    if (endIBag <= startIBag) continue;

    let iGlobal = new Map<number, Sf2Generator>();
    let firstLocalIBag = startIBag;
    const firstIMap = getZoneGenMap(bank.ibag, bank.igen, startIBag);
    if (!firstIMap.has(53)) {
      iGlobal = firstIMap;
      firstLocalIBag++;
    }

    for (let ib = firstLocalIBag; ib < endIBag; ib++) {
      const iMap = new Map(iGlobal);
      const localI = getZoneGenMap(bank.ibag, bank.igen, ib);
      localI.forEach((v, k) => iMap.set(k, v));

      const sampleGen = localI.get(53);
      if (!sampleGen) continue;
      const sampleIndex = sampleGen.u16;
      const sample = bank.shdr[sampleIndex];
      if (!sample || sample.name === 'EOS' || sample.end <= sample.start) continue;

      const iKeyRange = iMap.get(43);
      const keyLo = Math.max(pKeyLo, iKeyRange ? iKeyRange.loByte : 0);
      const keyHi = Math.min(pKeyHi, iKeyRange ? iKeyRange.hiByte : 127);
      if (keyLo > keyHi) continue;

      const iVelRange = iMap.get(44);
      const velLo = Math.max(pVelLo, iVelRange ? iVelRange.loByte : 0);
      const velHi = Math.min(pVelHi, iVelRange ? iVelRange.hiByte : 127);
      if (velLo > velHi) continue;

      const sumI16 = (oper: number, def = 0) =>
        (iMap.get(oper)?.i16 ?? def) + (pMap.get(oper)?.i16 ?? 0);

      const overridingRoot = iMap.get(58)?.i16 ?? -1;
      const rootKey =
        overridingRoot >= 0 && overridingRoot <= 127
          ? overridingRoot
          : sample.originalPitch;

      const startOffset =
        (iMap.get(0)?.i16 ?? 0) + (iMap.get(4)?.i16 ?? 0) * 32768;
      const endOffset =
        (iMap.get(1)?.i16 ?? 0) + (iMap.get(12)?.i16 ?? 0) * 32768;
      const startLoopOffset =
        (iMap.get(2)?.i16 ?? 0) + (iMap.get(45)?.i16 ?? 0) * 32768;
      const endLoopOffset =
        (iMap.get(3)?.i16 ?? 0) + (iMap.get(50)?.i16 ?? 0) * 32768;

      const sustainAtten = Math.max(0, Math.min(1000, sumI16(37, 0)));
      const sustainLevel = Math.pow(10, -(sustainAtten / 200));

      resolved.push({
        sample,
        sampleIndex,
        keyLo,
        keyHi,
        velLo,
        velHi,
        rootKey,
        coarseTune: sumI16(51, 0),
        fineTune: sumI16(52, 0),
        scaleTuning: iMap.get(56)?.i16 ?? 100,
        sampleModes: iMap.get(54)?.u16 ?? 0,
        attenuationCb: Math.max(0, sumI16(48, 0)),
        attackSec: timecentsToSec(sumI16(34, -12000), 0.008),
        releaseSec: timecentsToSec(sumI16(38, -7200), 0.16),
        sustainLevel: Math.max(0.05, Math.min(1, sustainLevel)),
        startOffset,
        endOffset,
        startLoopOffset,
        endLoopOffset,
      });
    }
  }

  return resolved;
}

function buildAudioBufferForZone(
  ctx: OfflineAudioContext,
  bank: ParsedSf2Bank,
  zone: ResolvedSampleZone
): {
  buffer: AudioBuffer;
  loop: boolean;
  loopStartSec: number;
  loopEndSec: number;
} | null {
  const s = zone.sample;
  const startSamp = Math.max(0, s.start + zone.startOffset);
  const endSamp = Math.max(startSamp + 1, s.end + zone.endOffset);
  const maxAvailableSamp = Math.floor(bank.smplByteLength / 2);
  const clampedStart = Math.min(maxAvailableSamp - 1, startSamp);
  const clampedEnd = Math.min(maxAvailableSamp, endSamp);
  const frameLen = clampedEnd - clampedStart;
  if (frameLen < 16) return null;

  const sr = Math.max(8000, Math.min(96000, s.sampleRate || 44100));
  const audioBuf = ctx.createBuffer(1, frameLen, sr);
  const chan = audioBuf.getChannelData(0);

  const view = new DataView(
    bank.rawBytes.buffer,
    bank.rawBytes.byteOffset + bank.smplOffset,
    bank.smplByteLength
  );
  for (let i = 0; i < frameLen; i++) {
    chan[i] = view.getInt16((clampedStart + i) * 2, true) / 32768;
  }

  const loopFlag = zone.sampleModes === 1 || zone.sampleModes === 3;
  const relLoopStart = s.startLoop + zone.startLoopOffset - clampedStart;
  const relLoopEnd = s.endLoop + zone.endLoopOffset - clampedStart;
  const validLoop =
    loopFlag && relLoopStart >= 0 && relLoopEnd > relLoopStart + 8 && relLoopEnd <= frameLen;

  return {
    buffer: audioBuf,
    loop: validLoop,
    loopStartSec: validLoop ? relLoopStart / sr : 0,
    loopEndSec: validLoop ? relLoopEnd / sr : frameLen / sr,
  };
}

function computeZonePlaybackRate(
  zone: ResolvedSampleZone,
  targetMidi: number,
  centsBend: number
): number {
  const semitoneDiff =
    ((targetMidi + centsBend / 100 - zone.rootKey) * zone.scaleTuning) / 100 +
    zone.coarseTune +
    (zone.fineTune + zone.sample.pitchCorrection) / 100;
  return Math.max(0.125, Math.min(8.0, Math.pow(2, semitoneDiff / 12)));
}

function applyZonePitchContour(
  rateParam: AudioParam,
  zone: ResolvedSampleZone,
  note: VocalSwaraNote,
  startSec: number,
  durSec: number,
  prevGlideMidi?: number
): void {
  const safeMidi = Math.max(36, Math.min(92, note.midi));
  const initCents = note.pitchBends?.[0]?.cents ?? 0;

  if (typeof prevGlideMidi === 'number' && prevGlideMidi !== safeMidi) {
    // Soft slurred legato portamento entry from previous connected note
    const entryFromRate = computeZonePlaybackRate(zone, prevGlideMidi, 0);
    const targetEntryRate = computeZonePlaybackRate(zone, safeMidi, initCents);
    rateParam.setValueAtTime(entryFromRate, startSec);
    rateParam.linearRampToValueAtTime(
      targetEntryRate,
      Math.min(startSec + durSec, startSec + 0.028)
    );
  } else {
    rateParam.setValueAtTime(
      computeZonePlaybackRate(zone, safeMidi, initCents),
      startSec
    );
  }

  if (note.pitchBends && note.pitchBends.length > 0) {
    let lastT = startSec + 0.028;
    for (const pt of note.pitchBends) {
      const ptSec = Math.min(startSec + durSec, startSec + Math.max(0, pt.offsetMs / 1000));
      if (ptSec > lastT + 0.004) {
        rateParam.linearRampToValueAtTime(
          computeZonePlaybackRate(zone, safeMidi, pt.cents),
          ptSec
        );
        lastT = ptSec;
      }
    }
  }
}

/**
 * Renders an array of captured VocalSwaraNote objects through OfflineAudioContext
 * using authentic sampled SF2 instruments from Masterpiece.sf2 with legato crossfades & pitch bends.
 */
export async function renderSf2NotesToBuffer(
  notes: VocalSwaraNote[],
  presetProgram: number,
  presetBank = 0
): Promise<{ samples: Float32Array; sampleRate: number }> {
  const bank = await loadMasterpieceSf2();
  let zones = resolveZonesForPreset(bank, presetProgram, presetBank);
  if (zones.length === 0) {
    // Fallback to Solo Violin Room (40) or Yamaha 9ft Grand (0)
    zones =
      resolveZonesForPreset(bank, 40, 0).length > 0
        ? resolveZonesForPreset(bank, 40, 0)
        : resolveZonesForPreset(bank, 0, 0);
  }
  if (zones.length === 0) {
    throw new Error('Selected SF2 preset has no playable sample zones.');
  }

  const MAX_MS = 30_000;
  const trimmed = notes.filter((n) => n.startMs < MAX_MS);
  const lastEndMs = Math.min(
    MAX_MS + 600,
    (trimmed[trimmed.length - 1]?.endMs ?? 1000) + 650
  );
  const sampleRate = 44100;
  const totalSamples = Math.max(sampleRate, Math.ceil((lastEndMs / 1000) * sampleRate));

  const ctx = new OfflineAudioContext(1, totalSamples, sampleRate);
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.ratio.value = 3;
  compressor.connect(ctx.destination);

  const zoneAudioCache = new Map<number, ReturnType<typeof buildAudioBufferForZone>>();
  const getZoneAudio = (zIdx: number) => {
    if (!zoneAudioCache.has(zIdx)) {
      zoneAudioCache.set(zIdx, buildAudioBufferForZone(ctx, bank, zones[zIdx]));
    }
    return zoneAudioCache.get(zIdx) ?? null;
  };

  for (let i = 0; i < trimmed.length; i++) {
    const n = trimmed[i];
    const prev = i > 0 ? trimmed[i - 1] : null;
    const next = i + 1 < trimmed.length ? trimmed[i + 1] : null;

    const gapBefore = prev ? Math.max(0, n.startMs - prev.endMs) : 9999;
    const gapAfter = next ? Math.max(0, next.startMs - n.endMs) : 9999;
    const slurredIn = gapBefore <= 115;
    const slurredOut = Boolean(next && gapAfter <= 115);

    const safeMidi = Math.max(36, Math.min(92, Math.round(n.midi)));
    const vel = slurredIn ? 78 : 96;

    // Select matching key/vel zones (avoid stereo-right duplicate double-loudness)
    const matchingIndices: number[] = [];
    for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      if (
        safeMidi >= zn.keyLo &&
        safeMidi <= zn.keyHi &&
        vel >= zn.velLo &&
        vel <= zn.velHi &&
        zn.sample.sampleType !== 2 // skip duplicate right-channel split in mono export
      ) {
        matchingIndices.push(z);
        if (matchingIndices.length >= 2) break;
      }
    }

    if (matchingIndices.length === 0) {
      // Closest zone fallback
      let bestZ = 0;
      let bestDist = Infinity;
      for (let z = 0; z < zones.length; z++) {
        const mid = (zones[z].keyLo + zones[z].keyHi) / 2;
        const d = Math.abs(safeMidi - mid);
        if (d < bestDist) {
          bestDist = d;
          bestZ = z;
        }
      }
      matchingIndices.push(bestZ);
    }

    const startSec = Math.max(0.02, n.startMs / 1000);
    const durSec = Math.max(0.06, Math.min(3.5, (n.endMs - n.startMs) / 1000));
    const endSec = startSec + durSec;

    for (const zIdx of matchingIndices) {
      const zone = zones[zIdx];
      const audioData = getZoneAudio(zIdx);
      if (!audioData) continue;

      const src = ctx.createBufferSource();
      src.buffer = audioData.buffer;
      if (audioData.loop) {
        src.loop = true;
        src.loopStart = audioData.loopStartSec;
        src.loopEnd = audioData.loopEndSec;
      }

      // Skip initial pluck/bow attack transient when slurred into a connected syllable
      const bufferOffset =
        slurredIn && audioData.loop && audioData.loopStartSec > 0.03
          ? Math.min(0.08, audioData.loopStartSec * 0.65)
          : 0;

      applyZonePitchContour(
        src.playbackRate,
        zone,
        n,
        startSec,
        durSec,
        slurredIn && prev ? Math.round(prev.midi) : undefined
      );

      const attGain = Math.pow(10, -(zone.attenuationCb / 200));
      const layerScale = 0.72 / Math.sqrt(matchingIndices.length);
      const peakAmp = Math.max(0.05, Math.min(0.95, attGain * layerScale * (slurredIn ? 0.88 : 1.0)));

      const env = ctx.createGain();
      const attack = slurredIn
        ? Math.min(0.04, durSec * 0.28)
        : Math.max(zone.attackSec, 0.01);
      const release = slurredOut
        ? Math.min(0.07, durSec * 0.3)
        : Math.max(0.14, Math.min(0.55, zone.releaseSec));

      env.gain.setValueAtTime(0.0001, startSec);
      env.gain.linearRampToValueAtTime(peakAmp, Math.min(endSec, startSec + attack));
      env.gain.setValueAtTime(
        peakAmp * zone.sustainLevel,
        Math.max(startSec + attack, endSec - 0.015)
      );
      env.gain.exponentialRampToValueAtTime(0.0001, endSec + release);

      src.connect(env);
      env.connect(compressor);

      const stopSec = endSec + release + 0.03;
      src.start(startSec, bufferOffset);
      if (!audioData.loop) {
        const availPlay = Math.max(0.05, audioData.buffer.duration - bufferOffset);
        src.stop(Math.min(stopSec, startSec + availPlay + 0.02));
      } else {
        src.stop(stopSec);
      }
    }
  }

  const rendered = await ctx.startRendering();
  return {
    samples: rendered.getChannelData(0),
    sampleRate,
  };
}
