import { SongRagamAnalysis } from '../types/music';
import {
  CarnaticRagamProfile,
  CARNATIC_RAGAS,
  getTaalamForTimeSignature,
  getTempoLabelTamil,
  SRUTHI_TABLE,
  SWARA_LABELS_SHORT,
  SWARA_LABELS_TAMIL,
} from './ragamKnowledge';

interface FluxSample {
  t: number;
  flux: number;
}

const MIN_FLUX_SPAN_MS = 2600;
const FLUX_WINDOW_MS = 9500;
const RESAMPLE_DT_SEC = 0.04; // 25 Hz uniform grid
const MIN_CHROMA_SAMPLES_FOR_LOCK = 40; // ~2.0s of active non-silent audio
const VOCAL_ACTIVE_HOLD_MS = 450;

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

  // Reusable vocal-only buffers
  private vocalTime = new Float32Array(0);
  private vocalFreqDb = new Float32Array(0);
  private sideTime = new Float32Array(0);
  private yinDiff = new Float32Array(700);

  // Cumulative chromagram across the song (capped slow decay only after ~50s for medleys)
  private chromaAccum = new Float64Array(12);
  // Vocal-only pitch-class accumulator (absolute C..B, decays gently ~3s so active sung phrase stays crisp)
  private vocalPcAccum = new Float64Array(12);
  private fluxHistory: FluxSample[] = [];

  // Cumulative BPM histogram across rhythmic windows (55..185 BPM)
  private bpmHistogram = new Float64Array(200);
  private meterScores: Record<'4/4' | '3/4' | '6/8' | '7/8' | '5/8', number> = {
    '4/4': 0.4,
    '3/4': 0.12,
    '6/8': 0.08,
    '7/8': 0,
    '5/8': 0,
  };

  private sampleCount = 0;
  private vocalSampleCount = 0;
  private lastVocalPc: number | null = null;
  private lastVocalAtMs = 0;
  private stableTonicPc: number | null = null;
  private stableBpm: number | null = null;
  private stableTimeSignature: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' = '4/4';
  private lockedRagam: CarnaticRagamProfile | null = null;
  private challengerRagam: CarnaticRagamProfile | null = null;
  private challengerStreak = 0;
  private tonicHzAccumulator = 0;
  private tonicHzCount = 0;

  reset(): void {
    this.chromaAccum.fill(0);
    this.vocalPcAccum.fill(0);
    this.prevMag.fill(0);
    this.bpmHistogram.fill(0);
    this.fluxHistory = [];
    this.meterScores = {
      '4/4': 0.4,
      '3/4': 0.12,
      '6/8': 0.08,
      '7/8': 0,
      '5/8': 0,
    };
    this.sampleCount = 0;
    this.vocalSampleCount = 0;
    this.lastVocalPc = null;
    this.lastVocalAtMs = 0;
    this.stableTonicPc = null;
    this.stableBpm = null;
    this.stableTimeSignature = '4/4';
    this.lockedRagam = null;
    this.challengerRagam = null;
    this.challengerStreak = 0;
    this.tonicHzAccumulator = 0;
    this.tonicHzCount = 0;
  }

  getSampleCount(): number {
    return this.sampleCount;
  }

  processFrame(
    analyser: AnalyserNode | null,
    nowMs: number,
    vocalAnalyser?: AnalyserNode | null,
    vocalSideAnalyser?: AnalyserNode | null
  ): boolean {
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
    if (!Number.isFinite(rms) || rms < 0.004) {
      return false;
    }

    analyser.getFloatFrequencyData(this.freqDb);
    const binHz = sampleRate / fftSize;

    // 1. Spectral flux in rhythm band [55 Hz .. 3800 Hz]
    const fluxMinBin = Math.max(1, Math.floor(55 / binHz));
    const fluxMaxBin = Math.min(binCount - 2, Math.ceil(3800 / binHz));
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

    // 2. Spectral peak chromagram [82 Hz .. 2000 Hz]
    const pitchMinBin = Math.max(2, Math.floor(82 / binHz));
    const pitchMaxBin = Math.min(binCount - 3, Math.ceil(2000 / binHz));
    let maxDb = -100;
    for (let b = pitchMinBin; b <= pitchMaxBin; b++) {
      if (this.freqDb[b] > maxDb) maxDb = this.freqDb[b];
    }

    const frameChroma = new Float64Array(12);
    const thresholdDb = Math.max(-74, maxDb - 30);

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
      const bassBoost = freq <= 420 ? 1.35 : 1.0;
      const weight =
        bassBoost * Math.exp(-(dev * dev) / 0.08) * Math.pow(10, cur / 24);
      const pc = ((nearest % 12) + 12) % 12;
      frameChroma[pc] += weight;
    }

    let framePeak = 0;
    for (let i = 0; i < 12; i++) {
      if (frameChroma[i] > framePeak) framePeak = frameChroma[i];
    }

    // 3. Dedicated Vocal-Only Swara Capture (Center Mid-Channel + Bandpass 110..2200 Hz + YIN + Harmonic Check)
    const vocalDetection = this.processVocalFrame(
      vocalAnalyser ?? null,
      vocalSideAnalyser ?? null,
      nowMs
    );

    if (vocalDetection !== null) {
      // Reinforce main chromagram with verified vocal pitch so Sruthi & Raagam follow the singer too
      frameChroma[vocalDetection.pc] +=
        Math.max(framePeak, 0.08) * 0.85 * vocalDetection.confidence;

      if (this.stableTonicPc !== null && vocalDetection.pc === this.stableTonicPc) {
        let folded = vocalDetection.freq;
        while (folded < 190) folded *= 2;
        while (folded > 420) folded /= 2;
        this.tonicHzAccumulator += folded;
        this.tonicHzCount++;
      }
    } else {
      // Fallback fundamental check if vocalAnalyser wasn't attached
      const f0 = this.detectFundamental(this.timeData, sampleRate);
      if (f0 !== null) {
        const midi = 69 + 12 * Math.log2(f0.freq / 440);
        const nearest = Math.round(midi);
        const pc = ((nearest % 12) + 12) % 12;
        frameChroma[pc] += Math.max(framePeak, 0.05) * 0.45 * f0.clarity;
      }
    }

    let frameMax = 0;
    for (let i = 0; i < 12; i++) {
      if (frameChroma[i] > frameMax) frameMax = frameChroma[i];
    }

    if (frameMax > 0) {
      const effectiveN = Math.min(this.sampleCount, 1000);
      const alpha = 1 / (effectiveN + 1);
      for (let i = 0; i < 12; i++) {
        const normVal = frameChroma[i] / frameMax;
        this.chromaAccum[i] = this.chromaAccum[i] * (1 - alpha) + normVal * alpha;
      }
    }

    this.sampleCount++;
    return true;
  }

  /**
   * Extracts strictly monophonic, center-panned vocal pitch using YIN CMNDF
   * and harmonic-formant verification in the 110..2200 Hz vocal band.
   */
  private processVocalFrame(
    vocalAnalyser: AnalyserNode | null,
    vocalSideAnalyser: AnalyserNode | null,
    nowMs: number
  ): { pc: number; freq: number; confidence: number } | null {
    // Gentle decay on vocal phrase accumulator (~3s visual trail)
    for (let i = 0; i < 12; i++) {
      this.vocalPcAccum[i] *= 0.98;
    }

    if (!vocalAnalyser) return null;

    const vFft = vocalAnalyser.fftSize;
    const vBins = vocalAnalyser.frequencyBinCount;
    const sampleRate = vocalAnalyser.context.sampleRate || 48000;

    if (this.vocalTime.length !== vFft) {
      this.vocalTime = new Float32Array(vFft);
    }
    if (this.vocalFreqDb.length !== vBins) {
      this.vocalFreqDb = new Float32Array(vBins);
    }

    vocalAnalyser.getFloatTimeDomainData(this.vocalTime);

    let midSq = 0;
    for (let i = 0; i < vFft; i += 2) {
      const s = this.vocalTime[i];
      midSq += s * s;
    }
    const midRms = Math.sqrt(midSq / (vFft / 2));
    if (!Number.isFinite(midRms) || midRms < 0.007) {
      return null;
    }

    // Center-channel isolation check: suppress wide-panned stereo instruments
    let centerRatio = 1.0;
    if (vocalSideAnalyser) {
      const sFft = vocalSideAnalyser.fftSize;
      if (this.sideTime.length !== sFft) {
        this.sideTime = new Float32Array(sFft);
      }
      vocalSideAnalyser.getFloatTimeDomainData(this.sideTime);
      let sideSq = 0;
      for (let i = 0; i < sFft; i += 2) {
        const s = this.sideTime[i];
        sideSq += s * s;
      }
      const sideRms = Math.sqrt(sideSq / (sFft / 2));
      // Guard: on mono files where R === 0, mid === side; only filter when stereo differs
      if (Math.abs(midRms - sideRms) > 0.03 * midRms) {
        centerRatio = midRms / (midRms + sideRms + 1e-9);
        if (centerRatio < 0.57) {
          return null;
        }
      }
    }

    // YIN CMNDF monophonic vocal pitch detection [105 Hz .. 900 Hz]
    const yin = this.detectVocalYin(this.vocalTime, sampleRate);
    if (!yin) return null;

    // Verify vocal harmonic structure (presence of 2*f0 & 3*f0 formants in vocalFreqDb)
    vocalAnalyser.getFloatFrequencyData(this.vocalFreqDb);
    const binHz = sampleRate / vFft;
    const harmonicScore = this.verifyVocalHarmonics(this.vocalFreqDb, binHz, yin.freq);
    if (harmonicScore < 0.5) {
      return null;
    }

    // Map frequency to pitch class, rejecting wide transitional slides (> 38 cents off)
    const midi = 69 + 12 * Math.log2(yin.freq / 440);
    const nearestMidi = Math.round(midi);
    const centsOff = Math.abs(midi - nearestMidi) * 100;
    if (centsOff > 38) {
      return null;
    }

    const pc = ((nearestMidi % 12) + 12) % 12;
    const confidence = Math.min(
      1.0,
      (1 - yin.aperiodicity) * centerRatio * (0.6 + 0.4 * harmonicScore)
    );

    const tuningWeight = Math.exp(-Math.pow((midi - nearestMidi) / 0.35, 2));
    this.vocalPcAccum[pc] += confidence * tuningWeight;
    this.vocalSampleCount++;
    this.lastVocalPc = pc;
    this.lastVocalAtMs = nowMs;

    return { pc, freq: yin.freq, confidence };
  }

  private detectVocalYin(
    buf: Float32Array,
    sampleRate: number
  ): { freq: number; aperiodicity: number } | null {
    const winLen = Math.min(1024, Math.floor(buf.length / 2));
    const offset = Math.floor((buf.length - winLen * 2) / 2);
    const minLag = Math.max(8, Math.floor(sampleRate / 900));
    const maxLag = Math.min(
      this.yinDiff.length - 2,
      Math.min(winLen - 2, Math.ceil(sampleRate / 105))
    );
    if (maxLag <= minLag) return null;

    // 1. Difference function d(tau)
    this.yinDiff[0] = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let j = 0; j < winLen; j += 2) {
        const diff = buf[offset + j] - buf[offset + j + tau];
        sum += diff * diff;
      }
      this.yinDiff[tau] = sum;
    }

    // 2. Cumulative mean normalized difference d'(tau)
    let runningSum = 0;
    let bestTau = -1;
    let bestVal = 1.0;

    for (let tau = 1; tau <= maxLag; tau++) {
      runningSum += this.yinDiff[tau];
      const cmndf = runningSum > 1e-12 ? (this.yinDiff[tau] * tau) / runningSum : 1.0;
      this.yinDiff[tau] = cmndf;

      if (tau >= minLag) {
        if (cmndf < bestVal) {
          bestVal = cmndf;
          bestTau = tau;
        }
      }
    }

    // 3. First local minimum below strict vocal periodicity threshold (0.16)
    const THRESHOLD = 0.16;
    let chosenTau = -1;
    let chosenVal = 1.0;

    for (let tau = minLag + 1; tau < maxLag; tau++) {
      if (this.yinDiff[tau] < THRESHOLD) {
        while (tau + 1 < maxLag && this.yinDiff[tau + 1] < this.yinDiff[tau]) {
          tau++;
        }
        chosenTau = tau;
        chosenVal = this.yinDiff[tau];
        break;
      }
    }

    if (chosenTau < 0) {
      if (bestTau > 0 && bestVal < 0.2) {
        chosenTau = bestTau;
        chosenVal = bestVal;
      } else {
        return null;
      }
    }

    // Parabolic refinement around chosenTau
    let refinedTau = chosenTau;
    if (chosenTau > minLag && chosenTau < maxLag) {
      const s0 = this.yinDiff[chosenTau - 1];
      const s1 = this.yinDiff[chosenTau];
      const s2 = this.yinDiff[chosenTau + 1];
      const denom = s0 - 2 * s1 + s2;
      if (Math.abs(denom) > 1e-8) {
        refinedTau += Math.max(-0.5, Math.min(0.5, 0.5 * ((s0 - s2) / denom)));
      }
    }

    const freq = sampleRate / refinedTau;
    if (!Number.isFinite(freq) || freq < 105 || freq > 900) return null;
    return { freq, aperiodicity: chosenVal };
  }

  private verifyVocalHarmonics(
    freqDb: Float32Array,
    binHz: number,
    f0: number
  ): number {
    const minB = Math.max(1, Math.floor(110 / binHz));
    const maxB = Math.min(freqDb.length - 2, Math.ceil(2200 / binHz));

    let peakDb = -100;
    for (let b = minB; b <= maxB; b++) {
      if (freqDb[b] > peakDb) peakDb = freqDb[b];
    }
    if (peakDb < -68) return 0;

    const localMaxNear = (targetHz: number): number => {
      if (targetHz > 2150 || targetHz < 95) return -100;
      const center = Math.round(targetHz / binHz);
      const tol = Math.max(1, Math.round((targetHz * 0.04) / binHz));
      const lo = Math.max(1, center - tol);
      const hi = Math.min(freqDb.length - 1, center + tol);
      let best = -100;
      for (let b = lo; b <= hi; b++) {
        if (freqDb[b] > best) best = freqDb[b];
      }
      return best;
    };

    const db1 = localMaxNear(f0);
    const db2 = localMaxNear(f0 * 2);
    const db3 = localMaxNear(f0 * 3);

    // Must have strong energy at f0 itself
    if (db1 < peakDb - 24) return 0;

    // Singing vowels contain overtones at 2*f0 and 3*f0 (unlike pure sine/flute or sub-bass)
    let score = 0.25;
    if (f0 * 2 <= 2150 && db2 >= peakDb - 26) score += 0.4;
    if (f0 * 3 <= 2150 && db3 >= peakDb - 30) score += 0.35;
    if (f0 * 2 > 2150 && db1 >= peakDb - 10) score += 0.5; // High soprano where 2*f0 exceeds 2.2k

    return Math.min(1.0, score);
  }

  private detectFundamental(
    buf: Float32Array,
    sampleRate: number
  ): { freq: number; clarity: number } | null {
    const len = Math.min(2048, buf.length);
    const offset = Math.floor((buf.length - len) / 2);
    const minLag = Math.floor(sampleRate / 440);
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

    if (bestLag > 0 && bestCorr >= 0.64) {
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

      const score = sa * 1.0 + pa * 0.68 + ma * 0.3 + (ga3 + ga2) * 0.18 - r1 * 0.14;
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
      this.sampleCount >= MIN_CHROMA_SAMPLES_FOR_LOCK &&
      bestPc !== this.stableTonicPc &&
      bestScore < currentScore * 1.22
    ) {
      return this.stableTonicPc;
    }

    this.stableTonicPc = bestPc;
    return bestPc;
  }

  private selectStableRagam(relChroma: number[]): {
    ragam: CarnaticRagamProfile;
    activeSwaras: string[];
  } {
    const maxVal = Math.max(...relChroma, 1e-6);
    const norm = relChroma.map((v) => v / maxVal);

    const activeSwaras = SWARA_LABELS_SHORT.filter((_, idx) => norm[idx] >= 0.3);
    if (activeSwaras.length === 0) activeSwaras.push('S');

    let bestRagam = CARNATIC_RAGAS[0];
    let bestScore = -Infinity;
    let lockedScore = -Infinity;

    for (const ragam of CARNATIC_RAGAS) {
      const inSet = new Set(ragam.intervals);
      let inEnergy = 0;
      let outEnergy = 0;
      let activeCount = 0;

      for (let i = 0; i < 12; i++) {
        const val = norm[i] ?? 0;
        if (inSet.has(i)) {
          inEnergy += val;
          if (val >= 0.28) activeCount++;
        } else {
          outEnergy += val;
        }
      }

      const coverage = activeCount / ragam.intervals.length;
      const score =
        inEnergy / Math.sqrt(ragam.intervals.length) +
        coverage * 0.45 -
        outEnergy * 0.92;

      if (score > bestScore) {
        bestScore = score;
        bestRagam = ragam;
      }
      if (this.lockedRagam && this.lockedRagam.english === ragam.english) {
        lockedScore = score;
      }
    }

    if (this.sampleCount < MIN_CHROMA_SAMPLES_FOR_LOCK) {
      return { ragam: bestRagam, activeSwaras };
    }

    if (!this.lockedRagam) {
      this.lockedRagam = bestRagam;
      return { ragam: bestRagam, activeSwaras };
    }

    if (bestRagam.english !== this.lockedRagam.english && bestScore > lockedScore * 1.18) {
      if (this.challengerRagam?.english === bestRagam.english) {
        this.challengerStreak++;
      } else {
        this.challengerRagam = bestRagam;
        this.challengerStreak = 1;
      }

      if (this.challengerStreak >= 4) {
        this.lockedRagam = bestRagam;
        this.challengerRagam = null;
        this.challengerStreak = 0;
      }
    } else {
      this.challengerRagam = null;
      this.challengerStreak = 0;
    }

    return { ragam: this.lockedRagam, activeSwaras };
  }

  private estimateTempoAndMeter(): {
    bpm: number;
    timeSignature: '4/4' | '3/4' | '6/8' | '7/8' | '5/8';
  } {
    if (this.fluxHistory.length < 36) {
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

    const gridLen = Math.min(238, Math.floor(spanMs / (RESAMPLE_DT_SEC * 1000)));
    if (gridLen < 60) {
      return {
        bpm: this.stableBpm ?? 0,
        timeSignature: this.stableTimeSignature,
      };
    }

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

    const onset = new Array<number>(gridLen);
    const halfWin = 6;
    for (let i = 0; i < gridLen; i++) {
      const lo = Math.max(0, i - halfWin);
      const hi = Math.min(gridLen - 1, i + halfWin);
      let mean = 0;
      for (let j = lo; j <= hi; j++) mean += uniform[j];
      mean /= hi - lo + 1;
      onset[i] = Math.max(0, uniform[i] - mean * 1.06);
    }

    const minLag = 8;
    const maxLag = Math.min(27, Math.floor(gridLen / 2.2));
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
    let bestRawAcf = 0;
    let bestWeightedAcf = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      const bpmCand = 60 / (lag * RESAMPLE_DT_SEC);
      const prior = Math.exp(-0.5 * Math.pow((bpmCand - 102) / 42, 2));
      const weighted = acf[lag] * (0.7 + 0.3 * prior);
      if (weighted > bestWeightedAcf) {
        bestWeightedAcf = weighted;
        bestRawAcf = acf[lag];
        bestLag = lag;
      }
    }

    if (bestRawAcf >= 0.22) {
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

      const candBpm = Math.round(60 / (refinedLag * RESAMPLE_DT_SEC));
      if (candBpm >= 55 && candBpm <= 185) {
        this.bpmHistogram[candBpm - 1] += bestRawAcf * 0.5;
        this.bpmHistogram[candBpm] += bestRawAcf * 1.0;
        this.bpmHistogram[candBpm + 1] += bestRawAcf * 0.5;
      }
    }

    let histPeakBpm = 0;
    let histPeakVal = 0;
    for (let b = 55; b <= 185; b++) {
      if (this.bpmHistogram[b] > histPeakVal) {
        histPeakVal = this.bpmHistogram[b];
        histPeakBpm = b;
      }
    }

    if (histPeakBpm > 0) {
      if (this.stableBpm === null) {
        this.stableBpm = histPeakBpm;
      } else {
        const curVal = this.bpmHistogram[this.stableBpm] || 0;
        if (histPeakVal > curVal * 1.2) {
          this.stableBpm = histPeakBpm;
        }
      }
    }

    const activeBpm = this.stableBpm ?? 0;

    if (activeBpm > 0 && bestRawAcf >= 0.22) {
      const beatLag = 60 / (activeBpm * RESAMPLE_DT_SEC);
      if (gridLen >= beatLag * 4.5) {
        const s2 = interpolateArray(acf, beatLag * 2);
        const s3 = interpolateArray(acf, beatLag * 3);
        const s4 = interpolateArray(acf, beatLag * 4);
        const s15 = interpolateArray(acf, beatLag * 1.5);
        const s25 = interpolateArray(acf, beatLag * 2.5);
        const s35 = interpolateArray(acf, beatLag * 3.5);

        const c44 = (s2 + s4) * 0.56 + 0.05;
        const c34 = s3 * 0.96;
        const c68 = (s15 + s3) * 0.52;
        const c58 = s25 * 0.86;
        const c78 = s35 * 0.86;

        const decay = 0.92;
        this.meterScores['4/4'] = this.meterScores['4/4'] * decay + c44 * (1 - decay);
        this.meterScores['3/4'] = this.meterScores['3/4'] * decay + c34 * (1 - decay);
        this.meterScores['6/8'] = this.meterScores['6/8'] * decay + c68 * (1 - decay);
        this.meterScores['5/8'] = this.meterScores['5/8'] * decay + c58 * (1 - decay);
        this.meterScores['7/8'] = this.meterScores['7/8'] * decay + c78 * (1 - decay);

        let topMeter: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' = this.stableTimeSignature;
        let topVal = -Infinity;
        for (const m of ['4/4', '3/4', '6/8', '7/8', '5/8'] as const) {
          if (this.meterScores[m] > topVal) {
            topVal = this.meterScores[m];
            topMeter = m;
          }
        }
        const curMeterVal = this.meterScores[this.stableTimeSignature];
        if (topMeter !== this.stableTimeSignature && topVal > curMeterVal * 1.15) {
          this.stableTimeSignature = topMeter;
        }
      }
    }

    return {
      bpm: activeBpm,
      timeSignature: this.stableTimeSignature,
    };
  }

  getSnapshot(songId: string, isAnalyzing: boolean, nowMs: number = performance.now()): SongRagamAnalysis {
    const tonicPc = this.estimateTonicPc();
    const sruthi = SRUTHI_TABLE[tonicPc] ?? SRUTHI_TABLE[0];

    const relChroma = new Array<number>(12);
    for (let i = 0; i < 12; i++) {
      relChroma[i] = this.chromaAccum[(tonicPc + i) % 12];
    }
    const maxRel = Math.max(...relChroma, 1e-6);
    const swaraWeights = relChroma.map((v) => Math.round((v / maxRel) * 100));

    // Vocal-only swara weights relative to Sruthi
    const vocalRel = new Array<number>(12);
    for (let i = 0; i < 12; i++) {
      vocalRel[i] = this.vocalPcAccum[(tonicPc + i) % 12];
    }
    const maxVocalRel = Math.max(...vocalRel, 0);
    const vocalSwaraWeights =
      maxVocalRel > 0.08
        ? vocalRel.map((v) => Math.round((v / maxVocalRel) * 100))
        : new Array<number>(12).fill(0);

    const vocalActiveSwaras = SWARA_LABELS_SHORT.filter(
      (_, idx) => vocalSwaraWeights[idx] >= 22
    );

    const isVocalActive =
      isAnalyzing &&
      this.lastVocalPc !== null &&
      nowMs - this.lastVocalAtMs <= VOCAL_ACTIVE_HOLD_MS;

    let currentVocalSwara: string | null = null;
    let currentVocalSwaraTamil: string | null = null;
    if (isVocalActive && this.lastVocalPc !== null) {
      const relIdx = (this.lastVocalPc - tonicPc + 12) % 12;
      currentVocalSwara = SWARA_LABELS_SHORT[relIdx];
      currentVocalSwaraTamil = SWARA_LABELS_TAMIL[relIdx];
    }

    const { ragam, activeSwaras } = this.selectStableRagam(relChroma);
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
      vocalSwaraWeights,
      vocalActiveSwaras,
      currentVocalSwara,
      currentVocalSwaraTamil,
      isVocalActive,
      source: 'live',
      isAnalyzing,
      sampleCount: this.sampleCount,
      updatedAt: Date.now(),
    };
  }
}
