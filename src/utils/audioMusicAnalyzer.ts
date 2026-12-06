import { SongRagamAnalysis } from '../types/music';
import {
  getTaalamForTimeSignature,
  getTempoLabelTamil,
  matchRagamFromRelChroma,
  SRUTHI_TABLE,
} from './ragamKnowledge';

interface FluxSample {
  t: number;
  flux: number;
}

const MIN_FLUX_SPAN_MS = 2400;
const FLUX_WINDOW_MS = 9000;
const RESAMPLE_DT_SEC = 0.04; // 25 Hz uniform grid

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function interpolateArray(arr: number[], indexFloat: number): number {
  if (indexFloat < 0 || indexFloat >= arr.length - 1) return 0;
  const lo = Math.floor(indexFloat);
  const frac = indexFloat - lo;
  return arr[lo] * (1 - frac) + arr[lo + 1] * frac;
}

export class LiveAudioMusicAnalyzer {
  private freqDb = new Float32Array(0);
  private timeData = new Float32Array(0);
  private prevMag = new Float32Array(0);
  private chromaAccum = new Float64Array(12);
  private fluxHistory: FluxSample[] = [];
  private bpmHistory: number[] = [];
  private meterScores: Record<'4/4' | '3/4' | '6/8' | '7/8' | '5/8', number> = {
    '4/4': 0.35,
    '3/4': 0.15,
    '6/8': 0.1,
    '7/8': 0,
    '5/8': 0,
  };

  private sampleCount = 0;
  private stableTonicPc: number | null = null;
  private stableBpm: number | null = null;
  private stableTimeSignature: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' = '4/4';
  private tonicHzAccumulator = 0;
  private tonicHzCount = 0;

  reset(): void {
    this.chromaAccum.fill(0);
    this.prevMag.fill(0);
    this.fluxHistory = [];
    this.bpmHistory = [];
    this.meterScores = {
      '4/4': 0.35,
      '3/4': 0.15,
      '6/8': 0.1,
      '7/8': 0,
      '5/8': 0,
    };
    this.sampleCount = 0;
    this.stableTonicPc = null;
    this.stableBpm = null;
    this.stableTimeSignature = '4/4';
    this.tonicHzAccumulator = 0;
    this.tonicHzCount = 0;
  }

  getSampleCount(): number {
    return this.sampleCount;
  }

  processFrame(analyser: AnalyserNode | null, nowMs: number): boolean {
    if (!analyser) return false;
    const binCount = analyser.frequencyBinCount;
    const fftSize = analyser.fftSize;
    const sampleRate = analyser.context.sampleRate || 48000;

    if (this.freqDb.length !== binCount) {
      this.freqDb = new Float32Array(binCount);
      this.prevMag = new Float32Array(binCount);
    }
    if (this.timeData.length !== fftSize) {
      this.timeData = new Float32Array(fftSize);
    }

    analyser.getFloatTimeDomainData(this.timeData);

    // Silence gate
    let sumSq = 0;
    for (let i = 0; i < fftSize; i += 2) {
      const s = this.timeData[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / (fftSize / 2));
    if (!Number.isFinite(rms) || rms < 0.0035) {
      return false;
    }

    analyser.getFloatFrequencyData(this.freqDb);
    const binHz = sampleRate / fftSize;

    // 1. Spectral flux in rhythm band [60 Hz .. 4000 Hz]
    const fluxMinBin = Math.max(1, Math.floor(60 / binHz));
    const fluxMaxBin = Math.min(binCount - 2, Math.ceil(4000 / binHz));
    let flux = 0;
    for (let b = fluxMinBin; b <= fluxMaxBin; b++) {
      const db = Math.max(-100, this.freqDb[b]);
      const mag = Math.pow(10, db / 20);
      const diff = mag - this.prevMag[b];
      if (diff > 0) flux += diff;
      this.prevMag[b] = mag;
    }

    this.fluxHistory.push({ t: nowMs, flux });
    const cutoff = nowMs - FLUX_WINDOW_MS;
    while (this.fluxHistory.length > 0 && this.fluxHistory[0].t < cutoff) {
      this.fluxHistory.shift();
    }

    // 2. Spectral peak chromagram [85 Hz .. 2200 Hz]
    const pitchMinBin = Math.max(2, Math.floor(85 / binHz));
    const pitchMaxBin = Math.min(binCount - 3, Math.ceil(2200 / binHz));
    let maxDb = -100;
    for (let b = pitchMinBin; b <= pitchMaxBin; b++) {
      if (this.freqDb[b] > maxDb) maxDb = this.freqDb[b];
    }

    const frameChroma = new Float64Array(12);
    const thresholdDb = Math.max(-76, maxDb - 34);

    for (let b = pitchMinBin; b <= pitchMaxBin; b++) {
      const cur = this.freqDb[b];
      if (cur <= thresholdDb) continue;
      const prev = this.freqDb[b - 1];
      const next = this.freqDb[b + 1];
      if (cur < prev || cur < next) continue;

      const denom = prev - 2 * cur + next;
      const delta = Math.abs(denom) > 1e-6 ? 0.5 * ((prev - next) / denom) : 0;
      const clampedDelta = Math.max(-0.5, Math.min(0.5, delta));
      const freq = (b + clampedDelta) * binHz;
      if (freq < 75) continue;

      const midi = 69 + 12 * Math.log2(freq / 440);
      const nearest = Math.round(midi);
      const dev = midi - nearest;
      const weight = Math.exp(-(dev * dev) / 0.09) * Math.pow(10, cur / 24);
      const pc = ((nearest % 12) + 12) % 12;
      frameChroma[pc] += weight;
    }

    let framePeak = 0;
    for (let i = 0; i < 12; i++) {
      if (frameChroma[i] > framePeak) framePeak = frameChroma[i];
    }

    // 3. Time-domain autocorrelation pitch fundamental [82 Hz .. 460 Hz]
    const f0 = this.detectFundamental(this.timeData, sampleRate);
    if (f0 !== null) {
      const midi = 69 + 12 * Math.log2(f0.freq / 440);
      const nearest = Math.round(midi);
      const pc = ((nearest % 12) + 12) % 12;
      frameChroma[pc] += Math.max(framePeak, 0.05) * 0.45 * f0.clarity;

      if (this.stableTonicPc !== null && pc === this.stableTonicPc) {
        // Fold f0 into octave 3-4 (130..520 Hz) around reference
        let folded = f0.freq;
        while (folded < 190) folded *= 2;
        while (folded > 420) folded /= 2;
        this.tonicHzAccumulator += folded;
        this.tonicHzCount++;
      }
    }

    let frameMax = 0;
    for (let i = 0; i < 12; i++) {
      if (frameChroma[i] > frameMax) frameMax = frameChroma[i];
    }

    if (frameMax > 0) {
      const alpha = this.sampleCount < 30 ? 1 / (this.sampleCount + 1) : 0.03;
      for (let i = 0; i < 12; i++) {
        const normVal = frameChroma[i] / frameMax;
        this.chromaAccum[i] = this.chromaAccum[i] * (1 - alpha) + normVal * alpha;
      }
    }

    this.sampleCount++;
    return true;
  }

  private detectFundamental(
    buf: Float32Array,
    sampleRate: number
  ): { freq: number; clarity: number } | null {
    // Use middle 2048 samples for fast autocorrelation
    const len = Math.min(2048, buf.length);
    const offset = Math.floor((buf.length - len) / 2);
    const minLag = Math.floor(sampleRate / 460);
    const maxLag = Math.min(Math.floor(len * 0.6), Math.ceil(sampleRate / 82));
    if (maxLag <= minLag) return null;

    let bestLag = -1;
    let bestCorr = 0;

    for (let lag = minLag; lag <= maxLag; lag += 1) {
      let num = 0;
      let denA = 0;
      let denB = 0;
      const limit = len - lag;
      for (let i = 0; i < limit; i += 2) {
        const a = buf[offset + i];
        const b = buf[offset + i + lag];
        num += a * b;
        denA += a * a;
        denB += b * b;
      }
      const denom = Math.sqrt(denA * denB);
      if (denom < 1e-8) continue;
      const corr = num / denom;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }

    if (bestLag > 0 && bestCorr >= 0.62) {
      return { freq: sampleRate / bestLag, clarity: bestCorr };
    }
    return null;
  }

  private estimateTonicPc(): number {
    let bestPc = 0;
    let bestScore = -Infinity;
    let currentScore = -Infinity;

    for (let t = 0; t < 12; t++) {
      const sa = this.chromaAccum[t];
      const pa = this.chromaAccum[(t + 7) % 12];
      const ma = this.chromaAccum[(t + 5) % 12];
      const ga3 = this.chromaAccum[(t + 4) % 12];
      const ga2 = this.chromaAccum[(t + 3) % 12];
      const r1 = this.chromaAccum[(t + 1) % 12];

      const score = sa * 1.0 + pa * 0.68 + ma * 0.32 + (ga3 + ga2) * 0.2 - r1 * 0.12;
      if (score > bestScore) {
        bestScore = score;
        bestPc = t;
      }
      if (this.stableTonicPc === t) {
        currentScore = score;
      }
    }

    if (
      this.stableTonicPc !== null &&
      this.sampleCount >= 18 &&
      bestPc !== this.stableTonicPc &&
      bestScore < currentScore * 1.12
    ) {
      return this.stableTonicPc;
    }

    this.stableTonicPc = bestPc;
    return bestPc;
  }

  private estimateTempoAndMeter(): {
    bpm: number;
    timeSignature: '4/4' | '3/4' | '6/8' | '7/8' | '5/8';
  } {
    if (this.fluxHistory.length < 30) {
      return {
        bpm: this.stableBpm ?? 0,
        timeSignature: this.stableTimeSignature,
      };
    }

    const tStart = this.fluxHistory[0].t;
    const tEnd = this.fluxHistory[this.fluxHistory.length - 1].t;
    const spanMs = tEnd - tStart;
    if (spanMs < MIN_FLUX_SPAN_MS) {
      return {
        bpm: this.stableBpm ?? 0,
        timeSignature: this.stableTimeSignature,
      };
    }

    const gridLen = Math.min(225, Math.floor(spanMs / (RESAMPLE_DT_SEC * 1000)));
    if (gridLen < 55) {
      return {
        bpm: this.stableBpm ?? 0,
        timeSignature: this.stableTimeSignature,
      };
    }

    // Resample flux onto uniform 40ms grid
    const uniform = new Array<number>(gridLen);
    let ptr = 0;
    for (let i = 0; i < gridLen; i++) {
      const targetT = tStart + i * RESAMPLE_DT_SEC * 1000;
      while (ptr < this.fluxHistory.length - 2 && this.fluxHistory[ptr + 1].t < targetT) {
        ptr++;
      }
      const a = this.fluxHistory[ptr];
      const b = this.fluxHistory[Math.min(ptr + 1, this.fluxHistory.length - 1)];
      const dt = b.t - a.t;
      const frac = dt > 0 ? Math.max(0, Math.min(1, (targetT - a.t) / dt)) : 0;
      uniform[i] = a.flux * (1 - frac) + b.flux * frac;
    }

    // Half-wave rectified onset envelope relative to local moving average
    const onset = new Array<number>(gridLen);
    const halfWin = 6;
    for (let i = 0; i < gridLen; i++) {
      const lo = Math.max(0, i - halfWin);
      const hi = Math.min(gridLen - 1, i + halfWin);
      let mean = 0;
      for (let j = lo; j <= hi; j++) mean += uniform[j];
      mean /= hi - lo + 1;
      onset[i] = Math.max(0, uniform[i] - mean * 1.05);
    }

    // Normalized autocorrelation across [58 BPM .. 176 BPM]
    const minLag = 8; // 187.5 BPM
    const maxLag = Math.min(27, Math.floor(gridLen / 2.2)); // ~55.5 BPM
    if (maxLag <= minLag) {
      return {
        bpm: this.stableBpm ?? 0,
        timeSignature: this.stableTimeSignature,
      };
    }

    const acf = new Array<number>(Math.floor(gridLen * 0.78)).fill(0);
    for (let lag = 4; lag < acf.length; lag++) {
      let num = 0;
      let denA = 0;
      let denB = 0;
      const n = gridLen - lag;
      for (let i = 0; i < n; i++) {
        num += onset[i] * onset[i + lag];
        denA += onset[i] * onset[i];
        denB += onset[i + lag] * onset[i + lag];
      }
      const denom = Math.sqrt(denA * denB);
      acf[lag] = denom > 1e-9 ? num / denom : 0;
    }

    let bestLag = minLag;
    let bestWeightedAcf = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      const bpmCand = 60 / (lag * RESAMPLE_DT_SEC);
      // Mild perceptual prior around 102 BPM to resolve half/double octave ambiguity
      const prior = Math.exp(-0.5 * Math.pow((bpmCand - 102) / 44, 2));
      const weighted = acf[lag] * (0.72 + 0.28 * prior);
      if (weighted > bestWeightedAcf) {
        bestWeightedAcf = weighted;
        bestLag = lag;
      }
    }

    // Parabolic refinement
    let refinedLag = bestLag;
    if (bestLag > minLag && bestLag < maxLag) {
      const y0 = acf[bestLag - 1];
      const y1 = acf[bestLag];
      const y2 = acf[bestLag + 1];
      const denom = y0 - 2 * y1 + y2;
      if (Math.abs(denom) > 1e-6) {
        refinedLag += Math.max(-0.5, Math.min(0.5, 0.5 * ((y0 - y2) / denom)));
      }
    }

    const rawBpm = Math.round(60 / (refinedLag * RESAMPLE_DT_SEC));
    if (rawBpm >= 52 && rawBpm <= 190) {
      this.bpmHistory.push(rawBpm);
      if (this.bpmHistory.length > 13) this.bpmHistory.shift();
    }

    const smoothBpm =
      this.bpmHistory.length > 0
        ? Math.round(median(this.bpmHistory))
        : this.stableBpm ?? 96;
    this.stableBpm = smoothBpm;

    // Time Signature estimation from multi-beat accent periodicity
    const beatLag = 60 / (smoothBpm * RESAMPLE_DT_SEC);
    if (gridLen >= beatLag * 4.5) {
      const s2 = interpolateArray(acf, beatLag * 2);
      const s3 = interpolateArray(acf, beatLag * 3);
      const s4 = interpolateArray(acf, beatLag * 4);
      const s15 = interpolateArray(acf, beatLag * 1.5);
      const s25 = interpolateArray(acf, beatLag * 2.5);
      const s35 = interpolateArray(acf, beatLag * 3.5);

      const c44 = (s2 + s4) * 0.55 + 0.04;
      const c34 = s3 * 0.96;
      const c68 = (s15 + s3) * 0.52;
      const c58 = s25 * 0.88;
      const c78 = s35 * 0.88;

      const decay = 0.88;
      this.meterScores['4/4'] = this.meterScores['4/4'] * decay + c44 * (1 - decay);
      this.meterScores['3/4'] = this.meterScores['3/4'] * decay + c34 * (1 - decay);
      this.meterScores['6/8'] = this.meterScores['6/8'] * decay + c68 * (1 - decay);
      this.meterScores['5/8'] = this.meterScores['5/8'] * decay + c58 * (1 - decay);
      this.meterScores['7/8'] = this.meterScores['7/8'] * decay + c78 * (1 - decay);

      let topMeter: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' = '4/4';
      let topVal = -Infinity;
      for (const m of ['4/4', '3/4', '6/8', '7/8', '5/8'] as const) {
        if (this.meterScores[m] > topVal) {
          topVal = this.meterScores[m];
          topMeter = m;
        }
      }
      this.stableTimeSignature = topMeter;
    }

    return {
      bpm: smoothBpm,
      timeSignature: this.stableTimeSignature,
    };
  }

  getSnapshot(songId: string, isAnalyzing: boolean): SongRagamAnalysis {
    const tonicPc = this.estimateTonicPc();
    const sruthi = SRUTHI_TABLE[tonicPc] ?? SRUTHI_TABLE[0];

    const relChroma = new Array<number>(12);
    for (let i = 0; i < 12; i++) {
      relChroma[i] = this.chromaAccum[(tonicPc + i) % 12];
    }
    const maxRel = Math.max(...relChroma, 1e-6);
    const swaraWeights = relChroma.map((v) => Math.round((v / maxRel) * 100));

    const { ragam, activeSwaras } = matchRagamFromRelChroma(relChroma);
    const { bpm, timeSignature } = this.estimateTempoAndMeter();

    const measuredHz =
      this.tonicHzCount >= 3
        ? Math.round(this.tonicHzAccumulator / this.tonicHzCount)
        : Math.round(sruthi.baseHz);

    return {
      songId,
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
      source: 'live',
      isAnalyzing,
      sampleCount: this.sampleCount,
      updatedAt: Date.now(),
    };
  }
}
