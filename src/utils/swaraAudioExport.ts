import { Mp3Encoder } from '@breezystack/lamejs';
import {
  InstrumentSoundId,
  PitchBendPoint,
  VocalSwaraNote,
} from '../types/music';
import { formatSongTitle } from './tamilMetadata';

const MIDI_PROGRAM_MAP: Record<InstrumentSoundId, number> = {
  violin: 40, // General MIDI: Violin
  piano: 0,   // General MIDI: Acoustic Grand Piano
  flute: 73,  // General MIDI: Flute
};

function sanitizeFileBase(title: string): string {
  return (
    formatSongTitle(title)
      .toLowerCase()
      .replace(/[^a-z0-9\u0B80-\u0BFF]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'tamil-song'
  );
}

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSwarasMidi(params: {
  songTitle: string;
  notes: VocalSwaraNote[];
  instrument: InstrumentSoundId;
  tempoBpm: number;
  timeSignature: string;
}): void {
  const { songTitle, notes, instrument, tempoBpm, timeSignature } = params;
  if (notes.length === 0) return;

  const bpm = Math.max(55, Math.min(185, Math.round(tempoBpm || 96)));
  const ppq = 480;
  const program = MIDI_PROGRAM_MAP[instrument] ?? 40;

  // Build track events
  const trackBytes: number[] = [];

  // Time Signature Meta Event (FF 58 04 nn dd cc bb)
  let num = 4;
  let denPow = 2; // 2^2 = 4
  if (timeSignature === '3/4') {
    num = 3;
    denPow = 2;
  } else if (timeSignature === '6/8') {
    num = 6;
    denPow = 3;
  } else if (timeSignature === '7/8') {
    num = 7;
    denPow = 3;
  } else if (timeSignature === '5/8') {
    num = 5;
    denPow = 3;
  }
  trackBytes.push(0x00, 0xff, 0x58, 0x04, num, denPow, 24, 8);

  // Tempo Meta Event (FF 51 03 tt tt tt)
  const usPerBeat = Math.round(60_000_000 / bpm);
  trackBytes.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerBeat >> 16) & 0xff,
    (usPerBeat >> 8) & 0xff,
    usPerBeat & 0xff
  );

  // Program Change on channel 0 (C0 program)
  trackBytes.push(0x00, 0xc0, program & 0x7f);

  // Set Pitch Bend Sensitivity RPN = +-2 semitones (CC 101=0, 100=0, 6=2, 38=0)
  trackBytes.push(0x00, 0xb0, 101, 0);
  trackBytes.push(0x00, 0xb0, 100, 0);
  trackBytes.push(0x00, 0xb0, 6, 2);
  trackBytes.push(0x00, 0xb0, 38, 0);

  // Convert note timestamps & pitch-bend contours to MIDI ticks
  interface MidiRawEvent {
    tick: number;
    status: number;
    data1: number;
    data2: number;
  }

  const msToTicks = (ms: number) => Math.round((ms / 1000) * (bpm / 60) * ppq);
  const events: MidiRawEvent[] = [];

  const statusOrder = (st: number) =>
    st === 0x80 ? 0 : st === 0xb0 ? 1 : st === 0xe0 ? 2 : 3;

  for (const n of notes) {
    const startTick = Math.max(0, msToTicks(n.startMs));
    const minDurTicks = 55;
    const endTick = Math.max(startTick + minDurTicks, msToTicks(n.endMs));
    const midiNote = Math.max(36, Math.min(96, Math.round(n.midi)));

    // Center bend at note start
    events.push({ tick: startTick, status: 0xe0, data1: 0, data2: 64 });
    events.push({ tick: startTick, status: 0x90, data1: midiNote, data2: 96 });

    if (n.pitchBends && n.pitchBends.length > 0) {
      for (const pt of n.pitchBends) {
        const ptTick = Math.min(
          endTick - 1,
          startTick + Math.max(0, msToTicks(pt.offsetMs))
        );
        const val14 = Math.max(
          0,
          Math.min(16383, 8192 + Math.round((pt.cents / 200) * 8191))
        );
        events.push({
          tick: ptTick,
          status: 0xe0,
          data1: val14 & 0x7f,
          data2: (val14 >> 7) & 0x7f,
        });
      }
    }

    events.push({ tick: endTick, status: 0x80, data1: midiNote, data2: 0 });
  }

  // Sort by tick (NoteOff -> CC -> PitchBend -> NoteOn on identical ticks)
  events.sort(
    (a, b) => a.tick - b.tick || statusOrder(a.status) - statusOrder(b.status)
  );

  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    trackBytes.push(...encodeVlq(delta), ev.status, ev.data1, ev.data2);
  }

  // End of Track
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);

  const trackLen = trackBytes.length;
  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // header length 6
    0x00, 0x00,             // format 0
    0x00, 0x01,             // 1 track
    (ppq >> 8) & 0xff,
    ppq & 0xff,
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ];

  const out = new Uint8Array(new ArrayBuffer(header.length + trackBytes.length));
  out.set(header, 0);
  out.set(trackBytes, header.length);

  const blob = new Blob([out], { type: 'audio/midi' });
  const base = sanitizeFileBase(songTitle);
  triggerBlobDownload(blob, `${base}-${instrument}-swaras.mid`);
}

function applyFrequencyContour(
  param: AudioParam,
  baseMidi: number,
  multiplier: number,
  startSec: number,
  durSec: number,
  pitchBends?: PitchBendPoint[]
): void {
  if (!pitchBends || pitchBends.length === 0) {
    param.setValueAtTime(midiToHz(baseMidi) * multiplier, startSec);
    return;
  }
  const initialCents = pitchBends[0].cents || 0;
  param.setValueAtTime(midiToHz(baseMidi + initialCents / 100) * multiplier, startSec);
  for (const pt of pitchBends) {
    const t = Math.min(startSec + durSec, startSec + Math.max(0, pt.offsetMs / 1000));
    const targetHz = midiToHz(baseMidi + pt.cents / 100) * multiplier;
    param.linearRampToValueAtTime(targetHz, t);
  }
}

function scheduleInstrumentNote(
  ctx: OfflineAudioContext,
  destination: AudioNode,
  baseMidi: number,
  startSec: number,
  durSec: number,
  instrument: InstrumentSoundId,
  pitchBends?: PitchBendPoint[]
): void {
  const freq = midiToHz(baseMidi);
  const noteGain = ctx.createGain();
  noteGain.connect(destination);

  if (instrument === 'violin') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const vibLfo = ctx.createOscillator();
    const vibGain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    applyFrequencyContour(osc1.frequency, baseMidi, 1, startSec, durSec, pitchBends);
    applyFrequencyContour(osc2.frequency, baseMidi, 1.0025, startSec, durSec, pitchBends);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3200, freq * 4.2), startSec);
    filter.Q.setValueAtTime(1.4, startSec);

    vibLfo.type = 'sine';
    vibLfo.frequency.setValueAtTime(5.4, startSec);
    vibGain.gain.setValueAtTime(0, startSec);
    vibGain.gain.linearRampToValueAtTime(freq * 0.008, startSec + Math.min(0.14, durSec * 0.4));

    vibLfo.connect(vibGain);
    vibGain.connect(osc1.frequency);
    vibGain.connect(osc2.frequency);

    const mix1 = ctx.createGain();
    const mix2 = ctx.createGain();
    mix1.gain.value = 0.55;
    mix2.gain.value = 0.45;

    osc1.connect(mix1);
    osc2.connect(mix2);
    mix1.connect(filter);
    mix2.connect(filter);
    filter.connect(noteGain);

    const attack = Math.min(0.065, durSec * 0.3);
    const release = Math.min(0.09, durSec * 0.35);
    noteGain.gain.setValueAtTime(0.0001, startSec);
    noteGain.gain.linearRampToValueAtTime(0.42, startSec + attack);
    noteGain.gain.setValueAtTime(0.38, Math.max(startSec + attack, startSec + durSec - release));
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec + 0.04);

    osc1.start(startSec);
    osc2.start(startSec);
    vibLfo.start(startSec);
    osc1.stop(startSec + durSec + 0.05);
    osc2.stop(startSec + durSec + 0.05);
    vibLfo.stop(startSec + durSec + 0.05);
  } else if (instrument === 'piano') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc3.type = 'sine';
    applyFrequencyContour(osc1.frequency, baseMidi, 1, startSec, durSec, pitchBends);
    applyFrequencyContour(osc2.frequency, baseMidi, 2, startSec, durSec, pitchBends);
    applyFrequencyContour(osc3.frequency, baseMidi, 3, startSec, durSec, pitchBends);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const g3 = ctx.createGain();
    g1.gain.value = 0.65;
    g2.gain.value = 0.25;
    g3.gain.value = 0.1;

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);
    g1.connect(noteGain);
    g2.connect(noteGain);
    g3.connect(noteGain);

    const totalDur = Math.max(durSec, 0.32);
    noteGain.gain.setValueAtTime(0.0001, startSec);
    noteGain.gain.linearRampToValueAtTime(0.62, startSec + 0.008);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, startSec + totalDur + 0.22);

    osc1.start(startSec);
    osc2.start(startSec);
    osc3.start(startSec);
    osc1.stop(startSec + totalDur + 0.24);
    osc2.stop(startSec + totalDur + 0.24);
    osc3.stop(startSec + totalDur + 0.24);
  } else {
    // Flute
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const vibLfo = ctx.createOscillator();
    const vibGain = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'sine';
    applyFrequencyContour(osc1.frequency, baseMidi, 1, startSec, durSec, pitchBends);
    applyFrequencyContour(osc2.frequency, baseMidi, 2, startSec, durSec, pitchBends);

    vibLfo.type = 'sine';
    vibLfo.frequency.setValueAtTime(4.8, startSec);
    vibGain.gain.setValueAtTime(0, startSec);
    vibGain.gain.linearRampToValueAtTime(freq * 0.005, startSec + Math.min(0.12, durSec * 0.35));

    vibLfo.connect(vibGain);
    vibGain.connect(osc1.frequency);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    g1.gain.value = 0.82;
    g2.gain.value = 0.18;

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(noteGain);
    g2.connect(noteGain);

    const attack = Math.min(0.05, durSec * 0.28);
    const release = Math.min(0.08, durSec * 0.32);
    noteGain.gain.setValueAtTime(0.0001, startSec);
    noteGain.gain.linearRampToValueAtTime(0.5, startSec + attack);
    noteGain.gain.setValueAtTime(0.45, Math.max(startSec + attack, startSec + durSec - release));
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startSec + durSec + 0.04);

    osc1.start(startSec);
    osc2.start(startSec);
    vibLfo.start(startSec);
    osc1.stop(startSec + durSec + 0.05);
    osc2.stop(startSec + durSec + 0.05);
    vibLfo.stop(startSec + durSec + 0.05);
  }
}

export async function downloadSwarasRingtoneMp3(params: {
  songTitle: string;
  notes: VocalSwaraNote[];
  instrument: InstrumentSoundId;
}): Promise<void> {
  const { songTitle, notes, instrument } = params;
  if (notes.length === 0) return;

  const MAX_RINGTONE_MS = 30_000;
  const trimmedNotes = notes.filter((n) => n.startMs < MAX_RINGTONE_MS);
  if (trimmedNotes.length === 0) return;

  const lastEndMs = Math.min(
    MAX_RINGTONE_MS,
    trimmedNotes[trimmedNotes.length - 1].endMs + 450
  );
  const sampleRate = 44100;
  const totalSamples = Math.max(sampleRate, Math.ceil((lastEndMs / 1000) * sampleRate));

  const offlineCtx = new OfflineAudioContext(1, totalSamples, sampleRate);
  const masterCompressor = offlineCtx.createDynamicsCompressor();
  masterCompressor.threshold.value = -10;
  masterCompressor.ratio.value = 3;
  masterCompressor.connect(offlineCtx.destination);

  for (const n of trimmedNotes) {
    const startSec = Math.max(0.02, n.startMs / 1000);
    const durSec = Math.max(0.06, Math.min(2.5, (n.endMs - n.startMs) / 1000));
    const safeMidi = Math.max(36, Math.min(88, n.midi));
    scheduleInstrumentNote(
      offlineCtx,
      masterCompressor,
      safeMidi,
      startSec,
      durSec,
      instrument,
      n.pitchBends
    );
  }

  const rendered = await offlineCtx.startRendering();
  const floatSamples = rendered.getChannelData(0);

  // Peak normalize cleanly to 0.9
  let peak = 0;
  for (let i = 0; i < floatSamples.length; i++) {
    const abs = Math.abs(floatSamples[i]);
    if (abs > peak) peak = abs;
  }
  const scale = peak > 0.001 ? 0.9 / peak : 1;

  const pcm16 = new Int16Array(floatSamples.length);
  for (let i = 0; i < floatSamples.length; i++) {
    const s = Math.max(-1, Math.min(1, floatSamples[i] * scale));
    pcm16[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
  }

  const encoder = new Mp3Encoder(1, sampleRate, 128);
  const BLOCK = 1152;
  const mp3Parts: Uint8Array<ArrayBuffer>[] = [];

  for (let i = 0; i < pcm16.length; i += BLOCK) {
    const slice = pcm16.subarray(i, Math.min(i + BLOCK, pcm16.length));
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      const copy = new Uint8Array(new ArrayBuffer(encoded.length));
      copy.set(encoded);
      mp3Parts.push(copy);
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    const copy = new Uint8Array(new ArrayBuffer(flushed.length));
    copy.set(flushed);
    mp3Parts.push(copy);
  }

  const mp3Blob = new Blob(mp3Parts, { type: 'audio/mpeg' });
  const base = sanitizeFileBase(songTitle);
  triggerBlobDownload(mp3Blob, `${base}-${instrument}-ringtone.mp3`);
}
