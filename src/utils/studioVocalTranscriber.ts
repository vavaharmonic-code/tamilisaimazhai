import {
  CarnaticNotationBar,
  CarnaticNotationToken,
  GamakaType,
  PitchBendPoint,
  SongRagamAnalysis,
  VocalSwaraNote,
} from '../types/music';
import { AnalyzerReferenceOptions } from './audioMusicAnalyzer';
import {
  getTaalamForTimeSignature,
  getTempoLabelTamil,
  matchRagamFromRelChroma,
  SRUTHI_TABLE,
  SWARA_LABELS_SHORT,
  SWARA_LABELS_TAMIL,
} from './ragamKnowledge';

interface FrameFeature {
  tMs: number;
  rms: number;
  f0Hz: number;
  aperiodicity: number;
  voiced: boolean;
  midiRaw: number;
}

interface StudioNoteSegment {
  midi: number;
  pc: number;
  startMs: number;
  endMs: number;
  isPassing?: boolean;
  hadInternalDip?: boolean;
  centsTrack: number[]; // relative to 0 (i.e. raw calibrated midi * 100)
  rmsTrack: number[];
  pitchBends: PitchBendPoint[];
  gamaka?: GamakaType;
  pitchBendDir?: 'up' | 'down';
}

const HOP_SEC = 0.01; // 10ms hop resolution (100 Hz)
const MIN_VOICED_HZ = 78;
const MAX_VOICED_HZ = 880;

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function goertzelPower(
  pcm: Float32Array,
  startIdx: number,
  winLen: number,
  sampleRate: number,
  targetHz: number,
  hann: Float32Array
): number {
  if (targetHz >= sampleRate * 0.45 || targetHz < 60) return 0;
  const omega = (2 * Math.PI * targetHz) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let q1 = 0;
  let q2 = 0;
  for (let i = 0; i < winLen; i++) {
    const q0 = coeff * q1 - q2 + pcm[startIdx + i] * hann[i];
    q2 = q1;
    q1 = q0;
  }
  const real = q1 - q2 * Math.cos(omega);
  const imag = q2 * Math.sin(omega);
  return (2 * (real * real + imag * imag)) / winLen;
}

/**
 * Rejects pure whistles, metronome clicks, fan hum, broadband noise,
 * simultaneous 1.5*f0 Sruthi drone / chord leaks, and non-vocal instruments.
 */
function isHumanVocalHarmonicFrame(
  pcm: Float32Array,
  startIdx: number,
  winLen: number,
  sampleRate: number,
  f0: number,
  hann: Float32Array,
  refOpts: AnalyzerReferenceOptions
): boolean {
  let totalWinE = 0;
  for (let i = 0; i < winLen; i++) {
    const s = pcm[startIdx + i] * hann[i];
    totalWinE += s * s;
  }
  if (totalWinE <= 1e-8) return false;

  const e1 = goertzelPower(pcm, startIdx, winLen, sampleRate, f0, hann);
  const e15 = goertzelPower(pcm, startIdx, winLen, sampleRate, f0 * 1.5, hann);
  const e2 = goertzelPower(pcm, startIdx, winLen, sampleRate, f0 * 2, hann);
  const e3 = goertzelPower(pcm, startIdx, winLen, sampleRate, f0 * 3, hann);
  const e4 = goertzelPower(pcm, startIdx, winLen, sampleRate, f0 * 4, hann);
  const e5 = goertzelPower(pcm, startIdx, winLen, sampleRate, f0 * 5, hann);

  const upperE = e2 + e3 + e4 + e5;
  const harmonicSum = e1 + upperE;

  // Reject broadband noise, room fans, claps, and unvoiced consonants
  if (harmonicSum / totalWinE < 0.22) return false;

  // Reject pure whistles / sine generators / AC hum lacking vocal overtones
  if (e1 <= 0 || upperE < e1 * 0.022) return false;

  // Reject simultaneous fifth-chord / Tanpura Sa+Pa drone leaks
  if (e15 > (e1 + e2) * 0.22 && e3 < e15 * 0.72) return false;

  // If user enabled Sruthi speaker drone, require stronger upper vocal formants near drone pitches
  if (refOpts.droneActive && refOpts.droneSaHz) {
    const sa = refOpts.droneSaHz;
    const matchesDrone =
      Math.abs(1200 * Math.log2(f0 / sa)) <= 16 ||
      Math.abs(1200 * Math.log2(f0 / (sa * 1.4983))) <= 16 ||
      Math.abs(1200 * Math.log2(f0 / (sa * 2))) <= 16;
    if (matchesDrone && (e3 + e4 + e5) < e1 * 0.06) {
      return false;
    }
  }

  return true;
}

/**
 * Computes exact YIN CMNDF fundamental pitch + subharmonic check on a single PCM window.
 */
function yinFramePitch(
  pcm: Float32Array,
  startIdx: number,
  winLen: number,
  sampleRate: number,
  diffBuf: Float32Array
): { hz: number; aperiodicity: number } | null {
  const halfWin = Math.min(1024, Math.floor(winLen / 2));
  const minLag = Math.max(8, Math.floor(sampleRate / MAX_VOICED_HZ));
  const maxLag = Math.min(
    diffBuf.length - 2,
    halfWin - 2,
    pcm.length - startIdx - halfWin - 1,
    Math.ceil(sampleRate / MIN_VOICED_HZ)
  );
  if (maxLag <= minLag) return null;

  diffBuf[0] = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let j = 0; j < halfWin; j += 2) {
      const d = pcm[startIdx + j] - pcm[startIdx + j + tau];
      sum += d * d;
    }
    diffBuf[tau] = sum;
  }

  let runningSum = 0;
  let bestTau = -1;
  let bestVal = 1.0;
  for (let tau = 1; tau <= maxLag; tau++) {
    runningSum += diffBuf[tau];
    const cmndf = runningSum > 1e-12 ? (diffBuf[tau] * tau) / runningSum : 1.0;
    diffBuf[tau] = cmndf;
    if (tau >= minLag && cmndf < bestVal) {
      bestVal = cmndf;
      bestTau = tau;
    }
  }

  const THRESH = 0.25;
  let chosenTau = -1;
  let chosenVal = 1.0;
  for (let tau = minLag + 1; tau < maxLag; tau++) {
    if (diffBuf[tau] < THRESH) {
      while (tau + 1 < maxLag && diffBuf[tau + 1] < diffBuf[tau]) {
        tau++;
      }
      chosenTau = tau;
      chosenVal = diffBuf[tau];
      break;
    }
  }

  if (chosenTau < 0) {
    if (bestTau > 0 && bestVal < 0.31) {
      chosenTau = bestTau;
      chosenVal = bestVal;
    } else {
      return null;
    }
  }

  // Subharmonic check: avoid octave-up overtone lock on strong harmonics
  const sub2 = Math.round(chosenTau * 2);
  if (sub2 <= maxLag && diffBuf[sub2] <= Math.min(0.26, chosenVal + 0.06)) {
    chosenTau = sub2;
    chosenVal = diffBuf[sub2];
  } else if (bestTau > chosenTau && bestVal <= chosenVal * 0.88) {
    chosenTau = bestTau;
    chosenVal = bestVal;
  }

  let refinedTau = chosenTau;
  if (chosenTau > minLag && chosenTau < maxLag) {
    const s0 = diffBuf[chosenTau - 1];
    const s1 = diffBuf[chosenTau];
    const s2 = diffBuf[chosenTau + 1];
    const denom = s0 - 2 * s1 + s2;
    if (Math.abs(denom) > 1e-8) {
      refinedTau += Math.max(-0.5, Math.min(0.5, 0.5 * ((s0 - s2) / denom)));
    }
  }

  const hz = sampleRate / refinedTau;
  if (!Number.isFinite(hz) || hz < MIN_VOICED_HZ || hz > MAX_VOICED_HZ) {
    return null;
  }
  return { hz, aperiodicity: chosenVal };
}

/**
 * Runs Viterbi dynamic programming over voiced islands to eliminate accidental +-12 octave flips.
 */
function viterbiStabilizeIslands(frames: FrameFeature[]): void {
  const MIN_MIDI = 36;
  const MAX_MIDI = 84;
  let i = 0;

  while (i < frames.length) {
    if (!frames[i].voiced) {
      i++;
      continue;
    }

    // Collect contiguous voiced island (allowing tiny <= 40ms inner dips)
    const islandIndices: number[] = [];
    let j = i;
    let gap = 0;
    while (j < frames.length) {
      if (frames[j].voiced) {
        gap = 0;
        islandIndices.push(j);
      } else {
        gap++;
        if (gap > 4) break;
      }
      j++;
    }

    if (islandIndices.length >= 2) {
      const statesPerFrame: number[][] = islandIndices.map((idx) => {
        const m = frames[idx].midiRaw;
        const cands: number[] = [];
        for (const shift of [-12, 0, 12]) {
          const val = m + shift;
          if (val >= MIN_MIDI && val <= MAX_MIDI) cands.push(val);
        }
        return cands.length > 0 ? cands : [m];
      });

      const dp: number[][] = statesPerFrame.map((s) => new Array(s.length).fill(Infinity));
      const back: number[][] = statesPerFrame.map((s) => new Array(s.length).fill(0));

      for (let s = 0; s < statesPerFrame[0].length; s++) {
        const raw = frames[islandIndices[0]].midiRaw;
        dp[0][s] = Math.abs(statesPerFrame[0][s] - raw) > 1 ? 0.6 : 0;
      }

      for (let t = 1; t < islandIndices.length; t++) {
        const raw = frames[islandIndices[t]].midiRaw;
        const dtFrames = Math.max(1, islandIndices[t] - islandIndices[t - 1]);
        for (let s = 0; s < statesPerFrame[t].length; s++) {
          const cur = statesPerFrame[t][s];
          const emitCost = Math.abs(cur - raw) > 1 ? 0.55 : 0;
          let bestPrevCost = Infinity;
          let bestPrevIdx = 0;
          for (let p = 0; p < statesPerFrame[t - 1].length; p++) {
            const prev = statesPerFrame[t - 1][p];
            const diff = Math.abs(cur - prev);
            const jumpPenalty = diff >= 10 ? 1.85 : diff * (0.18 / dtFrames);
            const cost = dp[t - 1][p] + jumpPenalty + emitCost;
            if (cost < bestPrevCost) {
              bestPrevCost = cost;
              bestPrevIdx = p;
            }
          }
          dp[t][s] = bestPrevCost;
          back[t][s] = bestPrevIdx;
        }
      }

      let bestFinal = 0;
      const lastT = islandIndices.length - 1;
      for (let s = 1; s < dp[lastT].length; s++) {
        if (dp[lastT][s] < dp[lastT][bestFinal]) bestFinal = s;
      }

      let curState = bestFinal;
      for (let t = lastT; t >= 0; t--) {
        frames[islandIndices[t]].midiRaw = statesPerFrame[t][curState];
        curState = back[t][curState];
      }
    }

    i = j;
  }
}

function buildPitchBendsAndClassify(
  seg: StudioNoteSegment
): void {
  const track = seg.centsTrack;
  const dur = seg.endMs - seg.startMs;

  // Build dense-to-clean microtonal pitch-bend contour relative to quantized seg.midi
  const rawOffsets: PitchBendPoint[] = [];
  const baseCents = seg.midi * 100;
  for (let k = 0; k < track.length; k++) {
    const offsetMs = Math.round((k * dur) / Math.max(1, track.length - 1));
    const rel = Math.max(-200, Math.min(200, Math.round(track[k] - baseCents)));
    rawOffsets.push({ offsetMs, cents: rel });
  }

  // Thin keyframes: keep start, local extrema / >= 8-cent moves every 20ms, and end
  const bends: PitchBendPoint[] = [];
  if (rawOffsets.length > 0) {
    bends.push(rawOffsets[0]);
    for (let k = 1; k < rawOffsets.length - 1; k++) {
      const last = bends[bends.length - 1];
      if (
        rawOffsets[k].offsetMs - last.offsetMs >= 20 &&
        Math.abs(rawOffsets[k].cents - last.cents) >= 8
      ) {
        bends.push(rawOffsets[k]);
      }
    }
    const tail = rawOffsets[rawOffsets.length - 1];
    if (bends[bends.length - 1].offsetMs !== tail.offsetMs) {
      bends.push(tail);
    }
  }
  seg.pitchBends = bends;

  if (seg.hadInternalDip && dur >= 150) {
    seg.gamaka = 'jandai';
  }

  if (track.length < 3) return;

  let minC = track[0];
  let maxC = track[0];
  for (let i = 1; i < track.length; i++) {
    if (track[i] < minC) minC = track[i];
    if (track[i] > maxC) maxC = track[i];
  }
  const span = maxC - minC;

  // Jaru (/ or \): monotonic slide >= 140 cents across first third to last third
  const third = Math.max(1, Math.floor(track.length / 3));
  let startAvg = 0;
  for (let i = 0; i < third; i++) startAvg += track[i];
  startAvg /= third;
  const tailStart = Math.max(third, Math.floor((track.length * 2) / 3));
  let endAvg = 0;
  for (let i = tailStart; i < track.length; i++) endAvg += track[i];
  endAvg /= Math.max(1, track.length - tailStart);
  const netSlide = endAvg - startAvg;

  if (!seg.gamaka && netSlide >= 140) {
    seg.gamaka = 'jaru-up';
    return;
  }
  if (!seg.gamaka && netSlide <= -140) {
    seg.gamaka = 'jaru-down';
    return;
  }

  // Kampita (~): sustained periodic oscillation >= 2 reversals & 38..320 cents span
  if (!seg.gamaka && dur >= 170 && track.length >= 8 && span >= 38 && span <= 320) {
    let turns = 0;
    let dir = 0;
    let lastAnchor = track[0];
    for (let i = 1; i < track.length; i++) {
      const diff = track[i] - lastAnchor;
      if (Math.abs(diff) >= 20) {
        const nextDir = diff > 0 ? 1 : -1;
        if (dir !== 0 && nextDir !== dir) turns++;
        dir = nextDir;
        lastAnchor = track[i];
      }
    }
    if (turns >= 2) {
      seg.gamaka = 'kampita';
      return;
    }
  }

  // Gentle Pitch Bend indicator (↗ / ↘) when sliding smoothly 30..139 cents within note
  if (netSlide >= 32 && netSlide < 140) {
    seg.pitchBendDir = 'up';
  } else if (netSlide <= -32 && netSlide > -140) {
    seg.pitchBendDir = 'down';
  }

  // Nokku (^) / Odukkal (v): sharp deflection above/below settled median pitch
  const med = medianNumber(track);
  const upEx = maxC - med;
  const downEx = med - minC;
  if (!seg.gamaka) {
    if (upEx >= 40 && upEx >= downEx * 1.35) {
      seg.gamaka = 'nokku';
    } else if (downEx >= 40 && downEx >= upEx * 1.35) {
      seg.gamaka = 'odukkal';
    }
  }

  // Internal RMS dip & rebound -> Jandai (( ))
  if (!seg.gamaka && seg.rmsTrack.length >= 8 && dur >= 180) {
    let minR = Infinity;
    let minIdx = -1;
    for (let i = 2; i < seg.rmsTrack.length - 2; i++) {
      if (seg.rmsTrack[i] < minR) {
        minR = seg.rmsTrack[i];
        minIdx = i;
      }
    }
    if (minIdx > 1) {
      const leftPeak = Math.max(...seg.rmsTrack.slice(0, minIdx));
      const rightPeak = Math.max(...seg.rmsTrack.slice(minIdx + 1));
      if (minR <= leftPeak * 0.54 && rightPeak >= minR * 1.48) {
        seg.gamaka = 'jandai';
      }
    }
  }
}

function estimateStudioTempoFromNotes(
  notes: StudioNoteSegment[],
  forcedBpm?: number | null,
  forcedMeter?: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' | null
): { bpm: number; timeSignature: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' } {
  const meter = forcedMeter ?? '4/4';
  if (forcedBpm && forcedBpm > 0) {
    return { bpm: Math.round(forcedBpm), timeSignature: meter };
  }

  if (notes.length < 3) {
    return { bpm: 84, timeSignature: meter };
  }

  // Use Inter-Onset Intervals (IOIs) across all syllables
  const hist = new Float64Array(190);
  for (let i = 0; i < notes.length - 1; i++) {
    for (let k = 1; k <= Math.min(3, notes.length - 1 - i); k++) {
      const ioiMs = notes[i + k].startMs - notes[i].startMs;
      if (ioiMs < 240 || ioiMs > 2400) continue;
      let candBpm = 60000 / ioiMs;
      while (candBpm < 58) candBpm *= 2;
      while (candBpm > 168) candBpm /= 2;
      const b = Math.round(candBpm);
      if (b >= 58 && b <= 168) {
        const w = k === 1 ? 1.0 : 0.45;
        hist[b - 1] += w * 0.5;
        hist[b] += w;
        hist[b + 1] += w * 0.5;
      }
    }
  }

  let bestBpm = 84;
  let bestVal = 0;
  for (let b = 58; b <= 168; b++) {
    const prior = Math.exp(-0.5 * Math.pow((b - 92) / 38, 2));
    const score = hist[b] * (0.75 + 0.25 * prior);
    if (score > bestVal) {
      bestVal = score;
      bestBpm = b;
    }
  }

  return { bpm: bestBpm, timeSignature: meter };
}

function buildStudioNotationBars(
  segments: StudioNoteSegment[],
  tonicPc: number,
  bpm: number,
  timeSignature: string,
  allowedIntervals: Set<number>
): CarnaticNotationBar[] {
  if (segments.length === 0) return [];

  const sortedMidis = segments.map((s) => s.midi).sort((a, b) => a - b);
  const medianMidi = sortedMidis[Math.floor(sortedMidis.length / 2)];
  const beatMs = 60000 / Math.max(55, bpm || 84);

  const beatUnits: CarnaticNotationToken[][] = [];

  const toToken = (seg: StudioNoteSegment): CarnaticNotationToken => {
    const relIdx = (seg.pc - tonicPc + 12) % 12;
    const diff = seg.midi - medianMidi;
    const octave: -2 | -1 | 0 | 1 | 2 =
      diff <= -19 ? -2 : diff <= -7 ? -1 : diff >= 19 ? 2 : diff >= 7 ? 1 : 0;

    return {
      swaraShort: SWARA_LABELS_SHORT[relIdx],
      swaraTamil: SWARA_LABELS_TAMIL[relIdx],
      octave,
      gamaka: seg.gamaka,
      pitchBend: seg.pitchBendDir,
      isAnnya: !allowedIntervals.has(relIdx),
    };
  };

  let i = 0;
  while (i < segments.length) {
    const seg = segments[i];

    // Insert exact Rest markers (`–`) proportional to musical silence gap
    if (i > 0) {
      const gapMs = Math.max(0, seg.startMs - segments[i - 1].endMs);
      if (gapMs >= beatMs * 1.45) {
        const restCount = Math.min(4, Math.max(2, Math.round(gapMs / beatMs)));
        for (let r = 0; r < restCount; r++) {
          beatUnits.push([{ swaraShort: '-', swaraTamil: '–', octave: 0 }]);
        }
      } else if (gapMs >= beatMs * 0.55) {
        beatUnits.push([{ swaraShort: '-', swaraTamil: '–', octave: 0 }]);
      }
    }

    const dur = seg.endMs - seg.startMs;

    // Group fast speed notes (2nd / 3rd speed) inside [...] per beat
    if (dur < beatMs * 0.64) {
      const speedGroup: CarnaticNotationToken[] = [];
      let spanMs = dur;
      let j = i;
      while (j < segments.length && speedGroup.length < 4) {
        const cur = segments[j];
        const curDur = cur.endMs - cur.startMs;
        const curGap = j > i ? Math.max(0, cur.startMs - segments[j - 1].endMs) : 0;
        if (j > i && (curGap >= beatMs * 0.42 || curDur >= beatMs * 0.68)) break;
        if (j > i && spanMs + curGap + curDur > beatMs * 1.2) break;
        speedGroup.push(toToken(cur));
        if (j > i) spanMs += curGap + curDur;
        j++;
      }

      if (speedGroup.length >= 2) {
        beatUnits.push([
          { swaraShort: '[', swaraTamil: '[', octave: 0 },
          ...speedGroup,
          { swaraShort: ']', swaraTamil: ']', octave: 0 },
        ]);
        i = j;
        if (beatUnits.length >= 1200) break;
        continue;
      }
    }

    beatUnits.push([toToken(seg)]);

    if (!seg.isPassing) {
      if (dur >= beatMs * 1.8) {
        beatUnits.push([{ swaraShort: ';', swaraTamil: ';', octave: 0 }]);
      } else if (dur >= beatMs * 0.9) {
        beatUnits.push([{ swaraShort: ',', swaraTamil: ',', octave: 0 }]);
      }
    }

    i++;
    if (beatUnits.length >= 1200) break;
  }

  const barSize =
    timeSignature === '3/4'
      ? 3
      : timeSignature === '5/8'
      ? 5
      : timeSignature === '6/8'
      ? 6
      : timeSignature === '7/8'
      ? 7
      : 4;

  const bars: CarnaticNotationBar[] = [];
  for (let b = 0; b < beatUnits.length; b += barSize) {
    bars.push({ tokens: beatUnits.slice(b, b + barSize).flat() });
  }
  return bars;
}

/**
 * Sample-exact Suno-style studio offline vocal transcriber.
 * Analyzes full recorded PCM at 10ms hop resolution with Viterbi octave stabilization,
 * adaptive noise gating, microtonal Sruthi calibration, rests, speed groups,
 * Carnatic gamakas, and true pitch-bend contours.
 */
export function transcribeStudioVocal(
  pcm: Float32Array,
  sampleRate: number,
  refOpts: AnalyzerReferenceOptions = {}
): SongRagamAnalysis | null {
  if (!pcm || pcm.length < sampleRate * 0.25) return null;

  const hop = Math.max(160, Math.round(sampleRate * HOP_SEC));
  const winLen = Math.min(2048, Math.max(1024, Math.floor(sampleRate * 0.042)));
  const maxLagNeeded = Math.ceil(sampleRate / MIN_VOICED_HZ) + 4;
  const diffBuf = new Float32Array(maxLagNeeded);
  const hann = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winLen - 1)));
  }

  const frames: FrameFeature[] = [];
  const allRms: number[] = [];

  for (let pos = 0; pos + winLen < pcm.length; pos += hop) {
    let sq = 0;
    for (let k = 0; k < hop; k++) {
      const s = pcm[pos + k];
      sq += s * s;
    }
    const rms = Math.sqrt(sq / hop);
    allRms.push(rms);

    const yin = rms >= 0.0014 ? yinFramePitch(pcm, pos, winLen, sampleRate, diffBuf) : null;
    const isHuman =
      yin !== null &&
      yin.aperiodicity <= 0.24 &&
      isHumanVocalHarmonicFrame(pcm, pos, winLen, sampleRate, yin.hz, hann, refOpts);

    const midiRaw = isHuman && yin ? 69 + 12 * Math.log2(yin.hz / 440) : 0;

    frames.push({
      tMs: Math.round((pos / sampleRate) * 1000),
      rms,
      f0Hz: isHuman && yin ? yin.hz : 0,
      aperiodicity: yin ? yin.aperiodicity : 1.0,
      voiced: false,
      midiRaw,
    });
  }

  if (frames.length < 7) return null;

  // Adaptive noise floor from quietest 15% of recording
  const sortedRms = [...allRms].sort((a, b) => a - b);
  const noiseFloor = Math.max(0.0009, sortedRms[Math.floor(sortedRms.length * 0.15)] || 0.001);
  const voiceRmsThresh = Math.max(noiseFloor * 2.1, 0.0022);

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const prevRms = i > 0 ? frames[i - 1].rms : 0.002;
    const nextRms = i + 1 < frames.length ? frames[i + 1].rms : 0.002;
    const isTransientSpike =
      f.rms > 3.6 * Math.max(prevRms, 0.002) && nextRms < 0.45 * f.rms;
    f.voiced =
      !isTransientSpike && f.rms >= voiceRmsThresh && f.f0Hz > 0 && f.aperiodicity <= 0.24;
  }

  // Bridge brief 10-30ms pitch dropouts inside continuous syllables
  for (let i = 1; i < frames.length - 1; i++) {
    if (!frames[i].voiced && frames[i - 1].voiced) {
      let nextV = -1;
      for (let g = 1; g <= 3 && i + g < frames.length; g++) {
        if (frames[i + g].voiced) {
          nextV = i + g;
          break;
        }
      }
      if (nextV > i && Math.abs(frames[nextV].midiRaw - frames[i - 1].midiRaw) <= 2.5) {
        const span = nextV - (i - 1);
        for (let k = i; k < nextV; k++) {
          const frac = (k - (i - 1)) / span;
          frames[k].voiced = true;
          frames[k].midiRaw =
            frames[i - 1].midiRaw * (1 - frac) + frames[nextV].midiRaw * frac;
          frames[k].f0Hz = 440 * Math.pow(2, (frames[k].midiRaw - 69) / 12);
        }
      }
    }
  }

  // Kill isolated <= 50ms clicks, metronome ticks, or brief ambient bursts
  for (let i = 0; i < frames.length; i++) {
    if (!frames[i].voiced) continue;
    let run = 1;
    while (i + run < frames.length && frames[i + run].voiced) run++;
    if (run <= 5) {
      for (let k = i; k < i + run; k++) {
        frames[k].voiced = false;
      }
    }
    i += run - 1;
  }

  const voicedIndices = frames
    .map((f, idx) => (f.voiced ? idx : -1))
    .filter((idx) => idx >= 0);

  if (voicedIndices.length < 4) return null;

  // Stabilize octaves cleanly across the full recording via Viterbi DP
  viterbiStabilizeIslands(frames);

  // Adaptive microtonal Sruthi cents calibration (centers natural flat/sharp drift)
  const steadyDeviations: number[] = [];
  for (let idx = 1; idx < frames.length - 1; idx++) {
    if (!frames[idx].voiced || !frames[idx - 1].voiced || !frames[idx + 1].voiced) continue;
    const slope = Math.abs(frames[idx + 1].midiRaw - frames[idx - 1].midiRaw);
    if (slope <= 0.22) {
      const m = frames[idx].midiRaw;
      steadyDeviations.push((m - Math.round(m)) * 100);
    }
  }
  const hasForcedTonic =
    typeof refOpts.forcedTonicPc === 'number' &&
    refOpts.forcedTonicPc >= 0 &&
    refOpts.forcedTonicPc < 12;

  const rawMedianCents =
    steadyDeviations.length >= 6 ? medianNumber(steadyDeviations) : 0;
  // When using drone, permit gentler micro-calibration; in Auto adjust up to +-42 cents
  const fineCentsOffset = Math.max(
    hasForcedTonic ? -18 : -42,
    Math.min(hasForcedTonic ? 18 : 42, Math.round(rawMedianCents))
  );

  for (const idx of voicedIndices) {
    frames[idx].midiRaw = frames[idx].midiRaw - fineCentsOffset / 100;
  }

  // Segment voiced frames into musical Swara events preserving rests, slides & vibrato
  const segments: StudioNoteSegment[] = [];
  const firstStartMs = frames[voicedIndices[0]].tMs;

  let curStartIdx = -1;
  let curMidis: number[] = [];
  let curRms: number[] = [];

  const flushSegment = (endIdx: number) => {
    if (curStartIdx < 0 || curMidis.length === 0) return;
    const startMs = Math.max(0, frames[curStartIdx].tMs - firstStartMs);
    const endMs = Math.max(startMs + 40, frames[endIdx].tMs - firstStartMs + 10);
    const dur = endMs - startMs;

    const settledMidi = Math.round(medianNumber(curMidis));
    const pc = ((settledMidi % 12) + 12) % 12;

    if (dur < 50 && segments.length > 0) {
      curStartIdx = -1;
      curMidis = [];
      curRms = [];
      return;
    }

    // Merge identical-pitch fragments within <= 85ms smoothly instead of chopping into staccato stutter
    const prev = segments[segments.length - 1];
    if (prev && prev.midi === settledMidi && startMs - prev.endMs <= 85) {
      const gapMs = startMs - prev.endMs;
      if (gapMs >= 55 && gapMs <= 85) {
        prev.hadInternalDip = true;
      }
      prev.endMs = endMs;
      prev.centsTrack.push(...curMidis.map((m) => m * 100));
      prev.rmsTrack.push(...curRms);
    } else {
      segments.push({
        midi: settledMidi,
        pc,
        startMs,
        endMs,
        centsTrack: curMidis.map((m) => m * 100),
        rmsTrack: [...curRms],
        pitchBends: [],
      });
    }
    curStartIdx = -1;
    curMidis = [];
    curRms = [];
  };

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!f.voiced) {
      if (curStartIdx >= 0) {
        flushSegment(i - 1);
      }
      continue;
    }

    if (curStartIdx < 0) {
      curStartIdx = i;
      curMidis = [f.midiRaw];
      curRms = [f.rms];
      continue;
    }

    // Lookahead 50ms median to ignore brief vocal shimmer / vibrato inflection
    const settledCenter = medianNumber(curMidis.slice(-Math.min(10, curMidis.length)));
    const lookVals: number[] = [];
    for (let k = 0; k < 5 && i + k < frames.length && frames[i + k].voiced; k++) {
      lookVals.push(frames[i + k].midiRaw);
    }
    const lookMedian = lookVals.length > 0 ? medianNumber(lookVals) : f.midiRaw;

    // Wide Vibrato/Kampita guard: if excursion <= 2.3 semitones returns within 280ms, hold as 1 continuous note
    const stepDiff = Math.abs(lookMedian - settledCenter);
    let returnsToCenter = false;
    if (stepDiff >= 0.78 && stepDiff <= 2.3) {
      for (let k = 4; k <= 28 && i + k < frames.length && frames[i + k].voiced; k++) {
        if (Math.abs(frames[i + k].midiRaw - settledCenter) <= 0.5) {
          returnsToCenter = true;
          break;
        }
      }
    }

    const minHoldFrames = stepDiff >= 1.8 ? 4 : 6;
    if (stepDiff >= 0.82 && !returnsToCenter && curMidis.length >= minHoldFrames) {
      flushSegment(i - 1);
      curStartIdx = i;
      curMidis = [f.midiRaw];
      curRms = [f.rms];
    } else {
      curMidis.push(f.midiRaw);
      curRms.push(f.rms);
    }
  }
  if (curStartIdx >= 0) {
    flushSegment(frames.length - 1);
  }

  // Filter out crystal-flat electronic oscillators / speaker drone tones (zero human vocal micro-variation)
  for (let sIdx = segments.length - 1; sIdx >= 0; sIdx--) {
    const seg = segments[sIdx];
    const dur = seg.endMs - seg.startMs;
    if (dur >= 180 && seg.centsTrack.length >= 12) {
      const meanC =
        seg.centsTrack.reduce((a, b) => a + b, 0) / seg.centsTrack.length;
      let varSum = 0;
      for (const c of seg.centsTrack) {
        const d = c - meanC;
        varSum += d * d;
      }
      const stdDevCents = Math.sqrt(varSum / seg.centsTrack.length);
      if (stdDevCents < 1.35) {
        segments.splice(sIdx, 1);
      }
    }
  }

  if (segments.length === 0) return null;

  // Build pitch bends + gamaka annotations on every finalized segment
  for (const seg of segments) {
    buildPitchBendsAndClassify(seg);
  }

  // Global Vocal Pitch-Class Histogram (weighted by note duration & cadence resolution)
  const vocalPcAccum = new Float64Array(12);
  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    const dur = Math.max(40, seg.endMs - seg.startMs);
    const isCadence = idx >= segments.length - 2 || idx === 0;
    vocalPcAccum[seg.pc] += (dur / 100) * (isCadence ? 1.4 : 1.0);
  }

  // Determine global Tonic (Sruthi)
  let tonicPc = 0;
  if (hasForcedTonic) {
    tonicPc = refOpts.forcedTonicPc!;
  } else {
    let bestScore = -Infinity;
    for (let t = 0; t < 12; t++) {
      const sa = vocalPcAccum[t];
      const pa = vocalPcAccum[(t + 7) % 12];
      const ma = vocalPcAccum[(t + 5) % 12];
      const ga3 = vocalPcAccum[(t + 4) % 12];
      const ga2 = vocalPcAccum[(t + 3) % 12];
      const r1 = vocalPcAccum[(t + 1) % 12];
      const score = sa * 1.0 + pa * 0.68 + ma * 0.3 + (ga3 + ga2) * 0.18 - r1 * 0.14;
      if (score > bestScore) {
        bestScore = score;
        tonicPc = t;
      }
    }
  }

  const sruthi = SRUTHI_TABLE[tonicPc] ?? SRUTHI_TABLE[0];

  // Estimate average measured tonic Hz from segments matching tonicPc
  let hzSum = 0;
  let hzCount = 0;
  for (const seg of segments) {
    if (seg.pc === tonicPc) {
      let hz = 440 * Math.pow(2, (seg.midi - 69) / 12);
      while (hz < 190) hz *= 2;
      while (hz > 420) hz /= 2;
      hzSum += hz;
      hzCount++;
    }
  }
  const measuredHz =
    typeof refOpts.forcedTonicHz === 'number' && refOpts.forcedTonicHz > 0
      ? Math.round(refOpts.forcedTonicHz)
      : hzCount > 0
      ? Math.round(hzSum / hzCount)
      : Math.round(sruthi.baseHz);

  // Relative Chroma & Ragam matching
  const relChroma = new Array<number>(12);
  for (let i = 0; i < 12; i++) {
    relChroma[i] = vocalPcAccum[(tonicPc + i) % 12];
  }
  const maxRel = Math.max(...relChroma, 1e-6);
  const swaraWeights = relChroma.map((v) => Math.round((v / maxRel) * 100));
  const { ragam, activeSwaras } = matchRagamFromRelChroma(relChroma);

  const vocalActiveSwaras = SWARA_LABELS_SHORT.filter((_, i) => swaraWeights[i] >= 16);
  const vocalActiveSwarasTamil = SWARA_LABELS_TAMIL.filter((_, i) => swaraWeights[i] >= 16);

  const { bpm, timeSignature } = estimateStudioTempoFromNotes(
    segments,
    refOpts.forcedBpm,
    refOpts.forcedTimeSignature
  );

  const allowedIntervals = new Set(ragam.intervals);
  const vocalNotationBars = buildStudioNotationBars(
    segments,
    tonicPc,
    bpm,
    timeSignature,
    allowedIntervals
  );

  // Preserve real vocal intervals and rests (compress only unusually long >5.5s silence)
  const vocalNotes: VocalSwaraNote[] = [];
  let cursorMs = 0;
  for (let idx = 0; idx < segments.length; idx++) {
    const s = segments[idx];
    if (idx > 0) {
      const gap = Math.max(0, s.startMs - segments[idx - 1].endMs);
      cursorMs += gap > 5500 ? 1500 : gap;
    }
    const dur = Math.max(45, s.endMs - s.startMs);
    vocalNotes.push({
      midi: s.midi,
      pc: s.pc,
      startMs: Math.round(cursorMs),
      endMs: Math.round(cursorMs + dur),
      gamaka: s.gamaka,
      pitchBends: s.pitchBends,
    });
    cursorMs += dur;
  }

  return {
    songId: 'mic-capture',
    raagamTamil: ragam.tamil,
    raagamEnglish: ragam.english,
    arohanam: ragam.arohanam,
    avarohanam: ragam.avarohanam,
    timeSignature,
    taalamTamil: getTaalamForTimeSignature(timeSignature),
    sruthiNote: sruthi.note,
    sruthiKattai: sruthi.kattai,
    sruthiHz: measuredHz,
    tempoBpm: bpm,
    tempoLabelTamil: getTempoLabelTamil(bpm),
    swaraWeights,
    activeSwaras,
    vocalSwaraWeights: swaraWeights,
    vocalActiveSwaras,
    vocalActiveSwarasTamil,
    vocalNotationBars,
    vocalNotes,
    vocalNoteCount: vocalNotes.length,
    currentVocalSwara: null,
    currentVocalSwaraTamil: null,
    isVocalActive: false,
    isCompleted: true,
    source: 'live',
    isAnalyzing: false,
    sampleCount: voicedIndices.length,
    updatedAt: Date.now(),
  };
}
