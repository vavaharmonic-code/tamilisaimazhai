import { Mp3Encoder } from '@breezystack/lamejs';
import {
  InstrumentSoundId,
  PitchBendPoint,
  VocalSwaraNote,
} from '../types/music';
import { renderSf2NotesToBuffer } from './sf2SoundfontSynth';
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
  sf2Program?: number;
  sf2PresetName?: string;
}): void {
  const {
    songTitle,
    notes,
    instrument,
    tempoBpm,
    timeSignature,
    sf2Program,
    sf2PresetName,
  } = params;
  if (notes.length === 0) return;

  const bpm = Math.max(55, Math.min(185, Math.round(tempoBpm || 96)));
  const ppq = 480;
  const program =
    typeof sf2Program === 'number'
      ? Math.max(0, Math.min(127, Math.round(sf2Program)))
      : MIDI_PROGRAM_MAP[instrument] ?? 40;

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

  let legatoActive = false;

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const next = i + 1 < notes.length ? notes[i + 1] : null;
    const prev = i > 0 ? notes[i - 1] : null;

    const gapBeforeMs = prev ? Math.max(0, n.startMs - prev.endMs) : 9999;
    const gapAfterMs = next ? Math.max(0, next.startMs - n.endMs) : 9999;
    const slurredIntoThis = gapBeforeMs <= 115;
    const slurredToNext = Boolean(next && gapAfterMs <= 115);

    const startTick = Math.max(0, msToTicks(n.startMs));
    const minDurTicks = 55;
    let endTick = Math.max(startTick + minDurTicks, msToTicks(n.endMs));
    const midiNote = Math.max(36, Math.min(96, Math.round(n.midi)));

    // Enable MIDI Legato Footswitch (CC 68 = 127) inside connected phrases
    if (slurredToNext && !legatoActive) {
      events.push({ tick: startTick, status: 0xb0, data1: 68, data2: 127 });
      legatoActive = true;
    }

    // Center bend only at fresh phrase start; stay smooth inside slurred phrases
    if (!slurredIntoThis) {
      events.push({ tick: startTick, status: 0xe0, data1: 0, data2: 64 });
    }

    // Softer velocity on connected inner syllables to avoid "dadadada" staccato hammer
    const velocity = slurredIntoThis ? 76 : 96;
    events.push({ tick: startTick, status: 0x90, data1: midiNote, data2: velocity });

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

    // Slight legato overlap (+18 ticks) into next note when pitch moves smoothly in a slur
    if (next && slurredToNext && Math.round(next.midi) !== midiNote) {
      const nextStartTick = Math.max(startTick + minDurTicks, msToTicks(next.startMs));
      endTick = Math.max(endTick, nextStartTick + 18);
    }

    events.push({ tick: endTick, status: 0x80, data1: midiNote, data2: 0 });

    if (!slurredToNext && legatoActive) {
      events.push({ tick: endTick, status: 0xb0, data1: 68, data2: 0 });
      legatoActive = false;
    }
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
  const instSlug = sf2PresetName
    ? sf2PresetName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    : instrument;
  triggerBlobDownload(blob, `${base}-${instSlug}-swaras.mid`);
}

function groupLegatoPhrases(
  notes: VocalSwaraNote[],
  maxSlurGapMs = 115
): VocalSwaraNote[][] {
  if (notes.length === 0) return [];
  const phrases: VocalSwaraNote[][] = [[notes[0]]];
  for (let i = 1; i < notes.length; i++) {
    const prev = notes[i - 1];
    const cur = notes[i];
    const gapMs = Math.max(0, cur.startMs - prev.endMs);
    if (gapMs <= maxSlurGapMs) {
      phrases[phrases.length - 1].push(cur);
    } else {
      phrases.push([cur]);
    }
  }
  return phrases;
}

function schedulePhrasePitchContour(
  param: AudioParam,
  phrase: VocalSwaraNote[],
  multiplier: number
): void {
  const first = phrase[0];
  const firstStartSec = Math.max(0.02, first.startMs / 1000);
  const firstMidi = Math.max(36, Math.min(88, first.midi));
  const initCents = first.pitchBends?.[0]?.cents ?? 0;

  let lastT = firstStartSec;
  param.setValueAtTime(midiToHz(firstMidi + initCents / 100) * multiplier, lastT);

  for (let i = 0; i < phrase.length; i++) {
    const n = phrase[i];
    const safeMidi = Math.max(36, Math.min(88, n.midi));
    const nStartSec = Math.max(lastT + (i === 0 ? 0 : 0.012), n.startMs / 1000);
    const nEndSec = Math.max(nStartSec + 0.04, n.endMs / 1000);

    if (i > 0) {
      // Smooth legato portamento ramp across slurred note boundary (no hard step jump)
      const entryCents = n.pitchBends?.[0]?.cents ?? 0;
      const entryHz = midiToHz(safeMidi + entryCents / 100) * multiplier;
      const glideEndSec = Math.min(nEndSec, Math.max(lastT + 0.018, nStartSec + 0.016));
      param.linearRampToValueAtTime(entryHz, glideEndSec);
      lastT = glideEndSec;
    }

    if (n.pitchBends && n.pitchBends.length > 0) {
      for (const pt of n.pitchBends) {
        const ptSec = Math.min(nEndSec, nStartSec + Math.max(0, pt.offsetMs / 1000));
        if (ptSec > lastT + 0.003) {
          const targetHz = midiToHz(safeMidi + pt.cents / 100) * multiplier;
          param.linearRampToValueAtTime(targetHz, ptSec);
          lastT = ptSec;
        }
      }
    } else if (nEndSec > lastT + 0.005) {
      param.linearRampToValueAtTime(midiToHz(safeMidi) * multiplier, nEndSec);
      lastT = nEndSec;
    }
  }
}

function scheduleContinuousLegatoPhrase(
  ctx: OfflineAudioContext,
  destination: AudioNode,
  phrase: VocalSwaraNote[],
  instrument: 'violin' | 'flute'
): void {
  const firstStartSec = Math.max(0.02, phrase[0].startMs / 1000);
  const lastNote = phrase[phrase.length - 1];
  const lastEndSec = Math.max(firstStartSec + 0.08, lastNote.endMs / 1000);
  const phraseDurSec = lastEndSec - firstStartSec;
  const firstFreq = midiToHz(Math.max(36, Math.min(88, phrase[0].midi)));

  const phraseGain = ctx.createGain();
  phraseGain.connect(destination);

  // Single breath/bow envelope per slurred phrase — zero "dadadada" staccato cuts
  const attack = Math.min(0.06, phraseDurSec * 0.25);
  const release = Math.min(0.095, phraseDurSec * 0.3);
  phraseGain.gain.setValueAtTime(0.0001, firstStartSec);
  phraseGain.gain.linearRampToValueAtTime(instrument === 'violin' ? 0.44 : 0.48, firstStartSec + attack);

  // Gentle breath emphasis at long phrase midpoint transitions without interrupting sustain
  for (let i = 1; i < phrase.length; i++) {
    const t = Math.max(firstStartSec + attack + 0.01, phrase[i].startMs / 1000);
    if (t < lastEndSec - release - 0.02) {
      phraseGain.gain.setTargetAtTime(instrument === 'violin' ? 0.42 : 0.45, t, 0.04);
    }
  }

  phraseGain.gain.setValueAtTime(
    instrument === 'violin' ? 0.40 : 0.44,
    Math.max(firstStartSec + attack, lastEndSec - release)
  );
  phraseGain.gain.exponentialRampToValueAtTime(0.0001, lastEndSec + 0.045);

  if (instrument === 'violin') {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const vibLfo = ctx.createOscillator();
    const vibGain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    schedulePhrasePitchContour(osc1.frequency, phrase, 1);
    schedulePhrasePitchContour(osc2.frequency, phrase, 1.0022);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2800, firstFreq * 3.8), firstStartSec);
    filter.Q.setValueAtTime(1.2, firstStartSec);

    vibLfo.type = 'sine';
    vibLfo.frequency.setValueAtTime(5.2, firstStartSec);
    vibGain.gain.setValueAtTime(0, firstStartSec);
    vibGain.gain.linearRampToValueAtTime(firstFreq * 0.0045, firstStartSec + Math.min(0.18, phraseDurSec * 0.4));

    vibLfo.connect(vibGain);
    vibGain.connect(osc1.frequency);
    vibGain.connect(osc2.frequency);

    const mix1 = ctx.createGain();
    const mix2 = ctx.createGain();
    mix1.gain.value = 0.56;
    mix2.gain.value = 0.44;

    osc1.connect(mix1);
    osc2.connect(mix2);
    mix1.connect(filter);
    mix2.connect(filter);
    filter.connect(phraseGain);

    osc1.start(firstStartSec);
    osc2.start(firstStartSec);
    vibLfo.start(firstStartSec);
    osc1.stop(lastEndSec + 0.055);
    osc2.stop(lastEndSec + 0.055);
    vibLfo.stop(lastEndSec + 0.055);
  } else {
    // Flute legato breath
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const vibLfo = ctx.createOscillator();
    const vibGain = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'sine';
    schedulePhrasePitchContour(osc1.frequency, phrase, 1);
    schedulePhrasePitchContour(osc2.frequency, phrase, 2);

    vibLfo.type = 'sine';
    vibLfo.frequency.setValueAtTime(4.6, firstStartSec);
    vibGain.gain.setValueAtTime(0, firstStartSec);
    vibGain.gain.linearRampToValueAtTime(firstFreq * 0.0035, firstStartSec + Math.min(0.16, phraseDurSec * 0.35));

    vibLfo.connect(vibGain);
    vibGain.connect(osc1.frequency);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    g1.gain.value = 0.84;
    g2.gain.value = 0.16;

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(phraseGain);
    g2.connect(phraseGain);

    osc1.start(firstStartSec);
    osc2.start(firstStartSec);
    vibLfo.start(firstStartSec);
    osc1.stop(lastEndSec + 0.055);
    osc2.stop(lastEndSec + 0.055);
    vibLfo.stop(lastEndSec + 0.055);
  }
}

function schedulePianoLegatoPhrase(
  ctx: OfflineAudioContext,
  destination: AudioNode,
  phrase: VocalSwaraNote[]
): void {
  for (let i = 0; i < phrase.length; i++) {
    const n = phrase[i];
    const startSec = Math.max(0.02, n.startMs / 1000);
    const durSec = Math.max(0.08, Math.min(2.5, (n.endMs - n.startMs) / 1000));
    const safeMidi = Math.max(36, Math.min(88, n.midi));
    const hasNextSlur = i < phrase.length - 1;
    // Sustain slurred notes smoothly into next note (pedaled cantabile legato)
    const totalDur = hasNextSlur ? Math.max(durSec + 0.08, 0.34) : Math.max(durSec, 0.36);

    const noteGain = ctx.createGain();
    noteGain.connect(destination);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc3.type = 'sine';

    applyFrequencyContour(osc1.frequency, safeMidi, 1, startSec, durSec, n.pitchBends);
    applyFrequencyContour(osc2.frequency, safeMidi, 2, startSec, durSec, n.pitchBends);
    applyFrequencyContour(osc3.frequency, safeMidi, 3, startSec, durSec, n.pitchBends);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const g3 = ctx.createGain();
    g1.gain.value = 0.68;
    g2.gain.value = 0.22;
    g3.gain.value = 0.1;

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);
    g1.connect(noteGain);
    g2.connect(noteGain);
    g3.connect(noteGain);

    // Softer inner slurred attack avoids harsh repetitive hammering
    const peakGain = i === 0 ? 0.58 : 0.42;
    noteGain.gain.setValueAtTime(0.0001, startSec);
    noteGain.gain.linearRampToValueAtTime(peakGain, startSec + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, startSec + totalDur + 0.24);

    osc1.start(startSec);
    osc2.start(startSec);
    osc3.start(startSec);
    osc1.stop(startSec + totalDur + 0.26);
    osc2.stop(startSec + totalDur + 0.26);
    osc3.stop(startSec + totalDur + 0.26);
  }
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
  let lastT = startSec;
  param.setValueAtTime(midiToHz(baseMidi + initialCents / 100) * multiplier, lastT);
  for (const pt of pitchBends) {
    const t = Math.min(startSec + durSec, startSec + Math.max(0, pt.offsetMs / 1000));
    if (t > lastT + 0.002) {
      const targetHz = midiToHz(baseMidi + pt.cents / 100) * multiplier;
      param.linearRampToValueAtTime(targetHz, t);
      lastT = t;
    }
  }
}

export async function downloadSwarasRingtoneMp3(params: {
  songTitle: string;
  notes: VocalSwaraNote[];
  instrument: InstrumentSoundId;
  sf2Program?: number;
  sf2PresetName?: string;
}): Promise<void> {
  const { songTitle, notes, instrument, sf2Program, sf2PresetName } = params;
  if (notes.length === 0) return;

  const MAX_RINGTONE_MS = 30_000;
  const trimmedNotes = notes.filter((n) => n.startMs < MAX_RINGTONE_MS);
  if (trimmedNotes.length === 0) return;

  let floatSamples: Float32Array | null = null;
  let sampleRate = 44100;

  // Prefer authentic Masterpiece.sf2 SoundFont sampled playback when SF2 program is selected
  if (typeof sf2Program === 'number') {
    try {
      const sf2Result = await renderSf2NotesToBuffer(trimmedNotes, sf2Program, 0);
      floatSamples = sf2Result.samples;
      sampleRate = sf2Result.sampleRate;
    } catch {
      floatSamples = null;
    }
  }

  if (!floatSamples) {
    const lastEndMs = Math.min(
      MAX_RINGTONE_MS,
      trimmedNotes[trimmedNotes.length - 1].endMs + 450
    );
    const totalSamples = Math.max(sampleRate, Math.ceil((lastEndMs / 1000) * sampleRate));

    const offlineCtx = new OfflineAudioContext(1, totalSamples, sampleRate);
    const masterCompressor = offlineCtx.createDynamicsCompressor();
    masterCompressor.threshold.value = -10;
    masterCompressor.ratio.value = 3;
    masterCompressor.connect(offlineCtx.destination);

    const phrases = groupLegatoPhrases(trimmedNotes, 115);
    for (const phrase of phrases) {
      if (instrument === 'piano') {
        schedulePianoLegatoPhrase(offlineCtx, masterCompressor, phrase);
      } else {
        scheduleContinuousLegatoPhrase(offlineCtx, masterCompressor, phrase, instrument);
      }
    }

    const rendered = await offlineCtx.startRendering();
    floatSamples = rendered.getChannelData(0);
  }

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
  const instSlug = sf2PresetName
    ? sf2PresetName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    : instrument;
  triggerBlobDownload(mp3Blob, `${base}-${instSlug}-ringtone.mp3`);
}
