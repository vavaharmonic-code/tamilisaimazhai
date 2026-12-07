import {
  CarnaticNotationBar,
  CarnaticNotationToken,
  GamakaType,
  SongRagamAnalysis,
  VocalSwaraNote,
} from '../types/music';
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

export interface AnalyzerReferenceOptions {
  forcedTonicPc?: number | null;
  forcedTonicHz?: number | null;
  forcedBpm?: number | null;
  forcedTimeSignature?: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' | null;
  droneActive?: boolean;
  droneSaHz?: number | null;
  metronomeActive?: boolean;
}

interface VocalSwaraEvent {
  midi: number;
  pc: number;
  startMs: number;
  endMs: number;
  isPassing?: boolean;
  hadInternalDip?: boolean;
  centsTrack: number[];
  rmsTrack: number[];
}

const MIN_FLUX_SPAN_MS = 2600;
const FLUX_WINDOW_MS = 9500;
const RESAMPLE_DT_SEC = 0.04; // 25 Hz uniform grid
const MIN_CHROMA_SAMPLES_FOR_LOCK = 40; // ~2.0s of active non-silent audio
const VOCAL_ACTIVE_HOLD_MS = 450;
const VOCAL_MIN_STREAK_FRAMES = 2; // Require >= 100ms sustained pitch to reject transient hits

function interpolateArray(arr: number[], indexFloat: number): number {
  if (indexFloat < 0 || indexFloat >= arr.length - 1) return 0;
  const lo = Math.floor(indexFloat);
  const frac = indexFloat - lo;
  return arr[lo] * (1 - frac) + arr[lo + 1] * frac;
}

function medianInt(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function classifyEventGamaka(ev: VocalSwaraEvent): GamakaType | undefined {
  const track = ev.centsTrack;
  const dur = ev.endMs - ev.startMs;

  if (ev.hadInternalDip && dur >= 150) {
    return 'jandai';
  }
  if (track.length < 3) return undefined;

  let minC = track[0];
  let maxC = track[0];
  for (let i = 1; i < track.length; i++) {
    if (track[i] < minC) minC = track[i];
    if (track[i] > maxC) maxC = track[i];
  }
  const span = maxC - minC;

  // 1. Jaru (/ or \): sustained monotonic slide >= 145 cents across the swara contour
  const thirdLen = Math.max(1, Math.floor(track.length / 3));
  let startSum = 0;
  for (let i = 0; i < thirdLen; i++) startSum += track[i];
  let endSum = 0;
  const tailStart = Math.max(thirdLen, Math.floor((track.length * 2) / 3));
  for (let i = tailStart; i < track.length; i++) endSum += track[i];
  const firstAvg = startSum / thirdLen;
  const lastAvg = endSum / Math.max(1, track.length - tailStart);
  const netSlide = lastAvg - firstAvg;

  if (netSlide >= 145) return 'jaru-up';
  if (netSlide <= -145) return 'jaru-down';

  // 2. Kampita (~): sustained note oscillating >= 2 reversals with 42..320 cents span
  if (dur >= 190 && track.length >= 6 && span >= 42 && span <= 320) {
    let turns = 0;
    let dir = 0;
    let lastAnchor = track[0];
    for (let i = 1; i < track.length; i++) {
      const diff = track[i] - lastAnchor;
      if (Math.abs(diff) >= 22) {
        const nextDir = diff > 0 ? 1 : -1;
        if (dir !== 0 && nextDir !== dir) turns++;
        dir = nextDir;
        lastAnchor = track[i];
      }
    }
    if (turns >= 2) return 'kampita';
  }

  // 3. Nokku (^) / Odukkal (v): sharp deflection above/below settled pitch median
  const sorted = [...track].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  const upExcursion = maxC - med;
  const downExcursion = med - minC;
  if (upExcursion >= 42 && upExcursion >= downExcursion * 1.35) {
    return 'nokku';
  }
  if (downExcursion >= 42 && downExcursion >= upExcursion * 1.35) {
    return 'odukkal';
  }

  // 4. Jandai (( )): internal intensity dip & rebound re-articulation on same swara
  if (ev.rmsTrack.length >= 6 && dur >= 190) {
    let minR = Infinity;
    let minIdx = -1;
    for (let i = 1; i < ev.rmsTrack.length - 1; i++) {
      if (ev.rmsTrack[i] < minR) {
        minR = ev.rmsTrack[i];
        minIdx = i;
      }
    }
    if (minIdx > 0) {
      const leftPeak = Math.max(...ev.rmsTrack.slice(0, minIdx));
      const rightPeak = Math.max(...ev.rmsTrack.slice(minIdx + 1));
      if (minR <= leftPeak * 0.56 && rightPeak >= minR * 1.48) {
        return 'jandai';
      }
    }
  }

  return undefined;
}

export class LiveAudioMusicAnalyzer {
  private readonly plainVocalMode: boolean;

  private freqDb = new Float32Array(0);
  private timeData = new Float32Array(0);
  private prevMag = new Float32Array(0);

  // Reusable vocal-only buffers
  private vocalTime = new Float32Array(0);
  private vocalFreqDb = new Float32Array(0);
  private sideTime = new Float32Array(0);
  private yinDiff = new Float32Array(700);

  constructor(options?: { plainVocalMode?: boolean }) {
    this.plainVocalMode = Boolean(options?.plainVocalMode);
    if (this.plainVocalMode) {
      this.yinDiff = new Float32Array(800);
    }
  }

  // Cumulative chromagram across the song
  private chromaAccum = new Float64Array(12);
  // Cumulative vocal-only pitch-class histogram across the entire song (ignores instruments)
  private vocalPcAccum = new Float64Array(12);
  private vocalEvents: VocalSwaraEvent[] = [];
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
  private vocalCandidateMidi: number | null = null;
  private vocalCandidateStreak = 0;
  private vocalStreakStartMediaMs = 0;
  private skippedTransitionMidi: number | null = null;
  private skippedTransitionMs = 0;
  private recentVocalMidis: number[] = [];
  private lastVoicedMediaMs = 0;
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

  private forcedTonicPc: number | null = null;
  private forcedTonicHz: number | null = null;
  private forcedBpm: number | null = null;
  private forcedTimeSignature: '4/4' | '3/4' | '6/8' | '7/8' | '5/8' | null = null;
  private droneActive = false;
  private droneSaHz: number | null = null;

  setReferenceOptions(opts: AnalyzerReferenceOptions): void {
    this.forcedTonicPc =
      typeof opts.forcedTonicPc === 'number' &&
      opts.forcedTonicPc >= 0 &&
      opts.forcedTonicPc < 12
        ? opts.forcedTonicPc
        : null;
    this.forcedTonicHz =
      typeof opts.forcedTonicHz === 'number' && opts.forcedTonicHz > 0
        ? opts.forcedTonicHz
        : null;
    this.forcedBpm =
      typeof opts.forcedBpm === 'number' && opts.forcedBpm > 0
        ? opts.forcedBpm
        : null;
    this.forcedTimeSignature = opts.forcedTimeSignature ?? null;
    this.droneActive = Boolean(opts.droneActive);
    this.droneSaHz =
      typeof opts.droneSaHz === 'number' && opts.droneSaHz > 0
        ? opts.droneSaHz
        : null;
  }

  reset(): void {
    this.chromaAccum.fill(0);
    this.vocalPcAccum.fill(0);
    this.prevMag.fill(0);
    this.bpmHistogram.fill(0);
    this.vocalEvents = [];
    this.fluxHistory = [];
    this.meterScores = {
      '4/4': 0.4,
      '3/4': 0.12,
      '6/8': 0.08,
      '7/8': 0,
      '5/8': 0,
    };
    this.sampleCount = 0;
    this.vocalCandidateMidi = null;
    this.vocalCandidateStreak = 0;
    this.vocalStreakStartMediaMs = 0;
    this.skippedTransitionMidi = null;
    this.skippedTransitionMs = 0;
    this.recentVocalMidis = [];
    this.lastVoicedMediaMs = 0;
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
    vocalSideAnalyser?: AnalyserNode | null,
    mediaMs?: number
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
    const minRms = this.plainVocalMode ? 0.0008 : 0.004;
    if (!Number.isFinite(rms) || rms < minRms) {
      this.vocalCandidateMidi = null;
      this.vocalCandidateStreak = 0;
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

    // 3. Strict Vocal-Only Swara Capture (Mid-Side isolation + 130..2400Hz + YIN + Harmonic Comb + 3-frame continuity)
    const activeMediaMs =
      typeof mediaMs === 'number' && Number.isFinite(mediaMs) && mediaMs > 0
        ? mediaMs
        : nowMs;
    const vocalDetection = this.processVocalFrame(
      vocalAnalyser ?? null,
      vocalSideAnalyser ?? null,
      nowMs,
      activeMediaMs,
      rms
    );

    if (vocalDetection !== null) {
      const vocalBoost = this.plainVocalMode
        ? Math.max(framePeak, 0.25) * 2.4 * vocalDetection.confidence
        : Math.max(framePeak, 0.08) * 0.9 * vocalDetection.confidence;
      frameChroma[vocalDetection.pc] += vocalBoost;

      const activeTonicPc =
        this.forcedTonicPc !== null ? this.forcedTonicPc : this.stableTonicPc;
      if (activeTonicPc !== null && vocalDetection.pc === activeTonicPc) {
        let folded = vocalDetection.freq;
        while (folded < 190) folded *= 2;
        while (folded > 420) folded /= 2;
        this.tonicHzAccumulator += folded;
        this.tonicHzCount++;
      }
    } else if (!this.plainVocalMode) {
      const f0 = this.detectFundamental(this.timeData, sampleRate);
      if (f0 !== null) {
        const midi = 69 + 12 * Math.log2(f0.freq / 440);
        const nearest = Math.round(midi);
        const pc = ((nearest % 12) + 12) % 12;
        frameChroma[pc] += Math.max(framePeak, 0.05) * 0.4 * f0.clarity;
      }
    }

    let frameMax = 0;
    for (let i = 0; i < 12; i++) {
      if (frameChroma[i] > frameMax) frameMax = frameChroma[i];
    }

    const shouldUpdateChroma =
      frameMax > 0 && (!this.plainVocalMode || vocalDetection !== null);
    if (shouldUpdateChroma) {
      const effectiveN = Math.min(this.sampleCount, 1000);
      const alpha = 1 / (effectiveN + 1);
      for (let i = 0; i < 12; i++) {
        const normVal = frameChroma[i] / frameMax;
        this.chromaAccum[i] = this.chromaAccum[i] * (1 - alpha) + normVal * alpha;
      }
    }

    if (!this.plainVocalMode || vocalDetection !== null) {
      this.sampleCount++;
    }
    return true;
  }

  /**
   * Strict monophonic center-channel vocal extractor.
   * Ignores drums, bass, wide-panned guitars/synths, pure flutes, and transient spikes.
   */
  private processVocalFrame(
    vocalAnalyser: AnalyserNode | null,
    vocalSideAnalyser: AnalyserNode | null,
    nowMs: number,
    mediaMs: number,
    frameRms: number = 0.02
  ): { pc: number; freq: number; confidence: number } | null {
    let activeTime = this.timeData;
    let activeFreq = this.freqDb;
    let activeFft = this.timeData.length;
    let activeSampleRate = vocalAnalyser?.context.sampleRate || 48000;
    let centerRatio = 1.0;

    if (vocalAnalyser) {
      const vFft = vocalAnalyser.fftSize;
      const vBins = vocalAnalyser.frequencyBinCount;
      activeSampleRate = vocalAnalyser.context.sampleRate || 48000;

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

      if (Number.isFinite(midRms) && midRms >= 0.0035) {
        vocalAnalyser.getFloatFrequencyData(this.vocalFreqDb);
        activeTime = this.vocalTime;
        activeFreq = this.vocalFreqDb;
        activeFft = vFft;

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
          if (Math.abs(midRms - sideRms) > 0.03 * midRms) {
            centerRatio = midRms / (midRms + sideRms + 1e-9);
            if (centerRatio < 0.52) {
              this.vocalCandidateMidi = null;
              this.vocalCandidateStreak = 0;
              return null;
            }
          }
        }
      } else {
        // Fallback only when vocalAnalyser yields completely zero signal (mobile splitter quirk)
        if (midRms > 0.0002) {
          this.vocalCandidateMidi = null;
          this.vocalCandidateStreak = 0;
          return null;
        }
        let rawSq = 0;
        for (let i = 0; i < this.timeData.length; i += 2) {
          const s = this.timeData[i];
          rawSq += s * s;
        }
        const rawRms = Math.sqrt(rawSq / (this.timeData.length / 2));
        if (!Number.isFinite(rawRms) || rawRms < 0.006) {
          this.vocalCandidateMidi = null;
          this.vocalCandidateStreak = 0;
          return null;
        }
      }
    }

    if (activeFft === 0) {
      this.vocalCandidateMidi = null;
      this.vocalCandidateStreak = 0;
      return null;
    }

    const binHz = activeSampleRate / activeFft;

    // Octave-corrected YIN CMNDF monophonic vocal pitch (male+female 75..950Hz in plainVocalMode)
    const yin = this.detectVocalYin(activeTime, activeSampleRate, activeFreq, binHz);
    if (!yin) {
      this.vocalCandidateMidi = null;
      this.vocalCandidateStreak = 0;
      return null;
    }

    // Verify strict human-vocal-only harmonics (blocks clicks, drone chords, whistles & noise)
    const harmonicScore = this.verifyVocalHarmonics(activeFreq, binHz, yin.freq);
    if (harmonicScore < (this.plainVocalMode ? 0.36 : 0.4)) {
      this.vocalCandidateMidi = null;
      this.vocalCandidateStreak = 0;
      return null;
    }

    // If Sruthi speaker drone is active, ignore machine-locked drone leakage unless strong close-mic voice
    if (this.plainVocalMode && this.droneActive && this.droneSaHz) {
      const sa = this.droneSaHz;
      const matchesDrone =
        Math.abs(1200 * Math.log2(yin.freq / sa)) <= 15 ||
        Math.abs(1200 * Math.log2(yin.freq / (sa * 1.4983))) <= 15 ||
        Math.abs(1200 * Math.log2(yin.freq / (sa * 2))) <= 15;
      if (matchesDrone && harmonicScore < 0.62) {
        this.vocalCandidateMidi = null;
        this.vocalCandidateStreak = 0;
        return null;
      }
    }

    const midi = 69 + 12 * Math.log2(yin.freq / 440);
    let nearestMidi = Math.round(midi);
    const centsOff = Math.abs(midi - nearestMidi) * 100;
    if (!this.plainVocalMode && centsOff > 38) {
      return null;
    }

    const minOctMidi = this.plainVocalMode ? 38 : 48;
    const maxOctMidi = this.plainVocalMode ? 82 : 79;

    // Unwrap sudden +-12 octave jumps within an active vocal phrase
    if (mediaMs - this.lastVoicedMediaMs > 480) {
      this.recentVocalMidis = [];
    } else if (this.recentVocalMidis.length >= 2) {
      const phraseMed = medianInt(this.recentVocalMidis);
      if (Math.abs(nearestMidi - 12 - phraseMed) <= 5 && nearestMidi - 12 >= minOctMidi) {
        nearestMidi -= 12;
      } else if (Math.abs(nearestMidi + 12 - phraseMed) <= 5 && nearestMidi + 12 <= maxOctMidi) {
        nearestMidi += 12;
      }
    }

    // Require rapid crisp confirmation in plainVocalMode (25-50ms for speed notes)
    if (
      this.vocalCandidateMidi !== null &&
      Math.abs(this.vocalCandidateMidi - nearestMidi) <= (this.plainVocalMode ? 0 : 1)
    ) {
      this.vocalCandidateStreak++;
      this.vocalCandidateMidi = nearestMidi;
    } else {
      this.vocalCandidateMidi = nearestMidi;
      this.vocalCandidateStreak = 1;
      this.vocalStreakStartMediaMs = mediaMs;
    }

    // Require >= 3 consecutive frames (~75ms) in plainVocalMode to reject clicks/taps/ticks
    const reqStreak = this.plainVocalMode ? 3 : VOCAL_MIN_STREAK_FRAMES;

    if (this.vocalCandidateStreak < reqStreak) {
      if (yin.aperiodicity <= 0.16 && harmonicScore >= 0.45) {
        this.skippedTransitionMidi = nearestMidi;
        this.skippedTransitionMs = mediaMs;
      }
      return null;
    }

    // In plainVocalMode, preserve clean >= 2 semitone jumps immediately for speed singing
    if (
      this.plainVocalMode &&
      this.recentVocalMidis.length > 0 &&
      Math.abs(nearestMidi - this.recentVocalMidis[this.recentVocalMidis.length - 1]) >= 2
    ) {
      this.recentVocalMidis = [nearestMidi];
    } else {
      this.recentVocalMidis.push(nearestMidi);
      if (this.recentVocalMidis.length > 3) {
        this.recentVocalMidis.shift();
      }
    }
    this.lastVoicedMediaMs = mediaMs;
    const smoothedMidi =
      !this.plainVocalMode && this.recentVocalMidis.length >= 3
        ? medianInt(this.recentVocalMidis)
        : this.plainVocalMode &&
          this.recentVocalMidis.length >= 3 &&
          Math.max(...this.recentVocalMidis) - Math.min(...this.recentVocalMidis) <= 1
        ? medianInt(this.recentVocalMidis)
        : nearestMidi;

    const pc = ((smoothedMidi % 12) + 12) % 12;
    const confidence = Math.min(
      1.0,
      (1 - yin.aperiodicity) * centerRatio * (0.55 + 0.45 * harmonicScore)
    );
    const tuningWeight = Math.exp(-Math.pow((midi - nearestMidi) / 0.32, 2));

    this.vocalPcAccum[pc] += confidence * tuningWeight;
    this.lastVocalPc = pc;
    this.lastVocalAtMs = nowMs;

    const rawCents = Math.round(midi * 100);

    // Record sustained vocal note with contour & RMS tracking for gamaka detection
    const lastEv = this.vocalEvents[this.vocalEvents.length - 1];
    const mergeGapMs = this.plainVocalMode ? 120 : 160;
    if (lastEv && lastEv.midi === smoothedMidi && mediaMs - lastEv.endMs <= mergeGapMs) {
      if (mediaMs - lastEv.endMs >= 50) {
        lastEv.hadInternalDip = true;
      }
      lastEv.endMs = Math.max(lastEv.endMs, mediaMs);
      lastEv.centsTrack.push(rawCents);
      lastEv.rmsTrack.push(frameRms);
    } else {
      let safeStart = lastEv
        ? Math.max(lastEv.endMs, Math.min(this.vocalStreakStartMediaMs, mediaMs))
        : Math.max(0, this.vocalStreakStartMediaMs);

      // Preserve passing vocal transition note across >= 3 semitone jumps
      if (
        lastEv &&
        this.skippedTransitionMidi !== null &&
        Math.abs(smoothedMidi - lastEv.midi) >= 3 &&
        mediaMs - this.skippedTransitionMs <= 220
      ) {
        const lo = Math.min(lastEv.midi, smoothedMidi);
        const hi = Math.max(lastEv.midi, smoothedMidi);
        if (this.skippedTransitionMidi > lo && this.skippedTransitionMidi < hi) {
          const transStart = lastEv.endMs;
          const transEnd = Math.max(transStart + 50, safeStart);
          this.vocalEvents.push({
            midi: this.skippedTransitionMidi,
            pc: ((this.skippedTransitionMidi % 12) + 12) % 12,
            startMs: transStart,
            endMs: transEnd,
            isPassing: true,
            centsTrack: [this.skippedTransitionMidi * 100],
            rmsTrack: [frameRms],
          });
          safeStart = Math.max(transEnd, safeStart);
        }
      }
      this.skippedTransitionMidi = null;

      this.vocalEvents.push({
        midi: smoothedMidi,
        pc,
        startMs: safeStart,
        endMs: Math.max(safeStart + 45, mediaMs),
        centsTrack: [rawCents],
        rmsTrack: [frameRms],
      });
    }

    return { pc, freq: yin.freq, confidence };
  }

  private detectVocalYin(
    buf: Float32Array,
    sampleRate: number,
    freqDb: Float32Array,
    binHz: number
  ): { freq: number; aperiodicity: number } | null {
    const minHz = this.plainVocalMode ? 78 : 135;
    const maxHz = this.plainVocalMode ? 880 : 740;
    const winLen = Math.min(1024, Math.floor(buf.length / 2));
    const offset = Math.floor((buf.length - winLen * 2) / 2);
    const minLag = Math.max(8, Math.floor(sampleRate / maxHz));
    const maxLag = Math.min(
      this.yinDiff.length - 2,
      Math.min(
        winLen - 2,
        buf.length - offset - winLen - 1,
        Math.ceil(sampleRate / minHz)
      )
    );
    if (maxLag <= minLag) return null;

    this.yinDiff[0] = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let j = 0; j < winLen; j += 2) {
        const diff = buf[offset + j] - buf[offset + j + tau];
        sum += diff * diff;
      }
      this.yinDiff[tau] = sum;
    }

    let runningSum = 0;
    let bestTau = -1;
    let bestVal = 1.0;
    for (let tau = 1; tau <= maxLag; tau++) {
      runningSum += this.yinDiff[tau];
      const cmndf =
        runningSum > 1e-12 ? (this.yinDiff[tau] * tau) / runningSum : 1.0;
      this.yinDiff[tau] = cmndf;
      if (tau >= minLag && cmndf < bestVal) {
        bestVal = cmndf;
        bestTau = tau;
      }
    }

    const THRESHOLD = this.plainVocalMode ? 0.24 : 0.20;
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
      if (bestTau > 0 && bestVal < (this.plainVocalMode ? 0.30 : 0.25)) {
        chosenTau = bestTau;
        chosenVal = bestVal;
      } else {
        return null;
      }
    }

    // Subharmonic / fundamental correction: avoid locking onto 2*f0 or 3*f0 harmonic overtone
    if (bestTau > chosenTau && bestVal <= chosenVal * 0.85) {
      chosenTau = bestTau;
      chosenVal = bestVal;
    } else {
      const sub2 = Math.round(chosenTau * 2);
      if (sub2 <= maxLag && this.yinDiff[sub2] <= Math.min(0.22, chosenVal + 0.05)) {
        const fSub = sampleRate / sub2;
        const fCur = sampleRate / chosenTau;
        const binSub = Math.round(fSub / binHz);
        const binCur = Math.round(fCur / binHz);
        const dbSub = freqDb[Math.max(1, Math.min(freqDb.length - 1, binSub))] ?? -100;
        const dbCur = freqDb[Math.max(1, Math.min(freqDb.length - 1, binCur))] ?? -100;
        if (dbSub >= dbCur - 4) {
          chosenTau = sub2;
          chosenVal = this.yinDiff[sub2];
        }
      }
    }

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
    if (!Number.isFinite(freq) || freq < minHz || freq > maxHz) return null;
    return { freq, aperiodicity: chosenVal };
  }

  private verifyVocalHarmonics(
    freqDb: Float32Array,
    binHz: number,
    f0: number
  ): number {
    const floorHz = this.plainVocalMode ? 70 : 130;
    const minB = Math.max(1, Math.floor(floorHz / binHz));
    const maxB = Math.min(freqDb.length - 2, Math.ceil(2400 / binHz));

    let peakDb = -100;
    let totalBandEnergy = 0;
    for (let b = minB; b <= maxB; b++) {
      const db = freqDb[b];
      if (db > peakDb) peakDb = db;
      if (db > -86) totalBandEnergy += Math.pow(10, db / 10);
    }
    if (peakDb < (this.plainVocalMode ? -76 : -64) || totalBandEnergy <= 0) return 0;

    const harmonicEnergyNear = (targetHz: number): { maxDb: number; energy: number } => {
      if (targetHz > 2350 || targetHz < floorHz) return { maxDb: -100, energy: 0 };
      const center = Math.round(targetHz / binHz);
      const tol = Math.max(1, Math.round((targetHz * 0.035) / binHz));
      const lo = Math.max(minB, center - tol);
      const hi = Math.min(maxB, center + tol);
      let best = -100;
      let energy = 0;
      for (let b = lo; b <= hi; b++) {
        const db = freqDb[b];
        if (db > best) best = db;
        if (db > -86) energy += Math.pow(10, db / 10);
      }
      return { maxDb: best, energy };
    };

    const h1 = harmonicEnergyNear(f0);
    const h15 = harmonicEnergyNear(f0 * 1.5);
    const h2 = harmonicEnergyNear(f0 * 2);
    const h3 = harmonicEnergyNear(f0 * 3);
    const h4 = harmonicEnergyNear(f0 * 4);

    // Reject instruments whose fundamental is buried below upper partials
    if (h1.maxDb < peakDb - (this.plainVocalMode ? 22 : 18)) return 0;

    // Require harmonic-comb prominence over background noise/fans
    const harmonicSum = h1.energy + h2.energy + h3.energy + h4.energy;
    const combRatio = harmonicSum / totalBandEnergy;
    if (combRatio < (this.plainVocalMode ? 0.18 : 0.14)) return 0;

    if (this.plainVocalMode) {
      // Reject pure whistles / sine tones lacking vocal overtones
      const upperEnergy = h2.energy + h3.energy + h4.energy;
      if (upperEnergy < h1.energy * 0.025) return 0;

      // Reject simultaneous 1.5*f0 fifth-chord / Sruthi drone speaker leakage
      if (
        h15.energy > (h1.energy + h2.energy) * 0.22 &&
        h3.energy < h15.energy * 0.75
      ) {
        return 0;
      }
    }

    let score = Math.min(0.45, combRatio * 0.9);
    if (f0 * 2 <= 2350 && h2.maxDb >= peakDb - 26) score += 0.35;
    if (f0 * 3 <= 2350 && h3.maxDb >= peakDb - 30) score += 0.3;
    if (f0 * 2 > 2350 && h1.maxDb >= peakDb - 8) score += 0.45;
    if (this.plainVocalMode && h1.maxDb >= peakDb - 10) score += 0.25;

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
    if (this.forcedTonicPc !== null) {
      this.stableTonicPc = this.forcedTonicPc;
      return this.forcedTonicPc;
    }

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

    const lockSamples = this.plainVocalMode ? 24 : MIN_CHROMA_SAMPLES_FOR_LOCK;
    if (
      this.stableTonicPc !== null &&
      this.sampleCount >= lockSamples &&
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

    const lockSamples = this.plainVocalMode ? 24 : MIN_CHROMA_SAMPLES_FOR_LOCK;
    if (this.sampleCount < lockSamples) {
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
    if (this.forcedBpm !== null || this.forcedTimeSignature !== null) {
      if (this.forcedBpm && this.forcedBpm > 0) {
        this.stableBpm = this.forcedBpm;
      }
      if (this.forcedTimeSignature) {
        this.stableTimeSignature = this.forcedTimeSignature;
      }
      return {
        bpm: this.stableBpm ?? 84,
        timeSignature: this.stableTimeSignature,
      };
    }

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

    const acfGate = this.plainVocalMode ? 0.14 : 0.22;
    if (bestRawAcf >= acfGate) {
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

    if (activeBpm > 0 && bestRawAcf >= acfGate) {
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

  private getCleanedVocalEvents(): VocalSwaraEvent[] {
    if (this.vocalEvents.length === 0) return [];
    const minDur = this.plainVocalMode ? 45 : 85;
    const minPassDur = this.plainVocalMode ? 35 : 50;
    const mergeGap = this.plainVocalMode ? 95 : 120;
    const cleaned: VocalSwaraEvent[] = [];
    for (const ev of this.vocalEvents) {
      const dur = ev.endMs - ev.startMs;
      if (!ev.isPassing && dur < minDur && this.vocalEvents.length > 3) continue;
      if (ev.isPassing && dur < minPassDur) continue;
      const prev = cleaned[cleaned.length - 1];
      if (prev && prev.midi === ev.midi && ev.startMs - prev.endMs <= mergeGap) {
        if (ev.startMs - prev.endMs >= 45 || ev.hadInternalDip) {
          prev.hadInternalDip = true;
        }
        prev.endMs = Math.max(prev.endMs, ev.endMs);
        prev.centsTrack = prev.centsTrack.concat(ev.centsTrack);
        prev.rmsTrack = prev.rmsTrack.concat(ev.rmsTrack);
      } else {
        cleaned.push({
          ...ev,
          centsTrack: [...ev.centsTrack],
          rmsTrack: [...ev.rmsTrack],
        });
      }
    }
    return cleaned;
  }

  private buildVocalNotationBars(
    tonicPc: number,
    bpm: number,
    timeSignature: string,
    allowedIntervals: Set<number> | null
  ): CarnaticNotationBar[] {
    const cleaned = this.getCleanedVocalEvents();
    if (cleaned.length === 0) return [];

    // Estimate median vocal octave for Anu-mandra / Mandra / Madhya / Tara / Ati-tara
    const sortedMidi = cleaned.map((e) => e.midi).sort((a, b) => a - b);
    const medianMidi = sortedMidi[Math.floor(sortedMidi.length / 2)];

    const beatMs = 60000 / Math.max(55, bpm || 84);
    const beatUnits: CarnaticNotationToken[][] = [];

    const buildNoteToken = (
      ev: VocalSwaraEvent,
      prevMidi?: number
    ): CarnaticNotationToken => {
      const relIdx = (ev.pc - tonicPc + 12) % 12;
      const diffFromMed = ev.midi - medianMidi;
      const octave: -2 | -1 | 0 | 1 | 2 =
        diffFromMed <= -19
          ? -2
          : diffFromMed <= -7
          ? -1
          : diffFromMed >= 19
          ? 2
          : diffFromMed >= 7
          ? 1
          : 0;

      let gamaka = classifyEventGamaka(ev);
      if (
        !gamaka &&
        ev.isPassing &&
        typeof prevMidi === 'number' &&
        Math.abs(ev.midi - prevMidi) >= 3
      ) {
        gamaka = ev.midi > prevMidi ? 'jaru-up' : 'jaru-down';
      }

      const isAnnya = Boolean(
        allowedIntervals && !allowedIntervals.has(relIdx) && this.sampleCount >= 24
      );

      return {
        swaraShort: SWARA_LABELS_SHORT[relIdx],
        swaraTamil: SWARA_LABELS_TAMIL[relIdx],
        octave,
        gamaka,
        isAnnya,
      };
    };

    let i = 0;
    while (i < cleaned.length) {
      const ev = cleaned[i];
      if (i > 0) {
        const gapMs = Math.max(0, ev.startMs - cleaned[i - 1].endMs);
        if (gapMs >= beatMs * 1.55) {
          beatUnits.push([{ swaraShort: '-', swaraTamil: '–', octave: 0 }]);
          beatUnits.push([{ swaraShort: '-', swaraTamil: '–', octave: 0 }]);
        } else if (gapMs >= beatMs * 0.65) {
          beatUnits.push([{ swaraShort: '-', swaraTamil: '–', octave: 0 }]);
        }
      }

      const dur = ev.endMs - ev.startMs;

      // Group rapid 2nd / 3rd speed notes inside [...] per beat (PDF Page 2: [சரி] [கம])
      if (this.plainVocalMode && dur < beatMs * 0.64) {
        const speedGroup: CarnaticNotationToken[] = [];
        let groupSpanMs = dur;
        let j = i;
        while (j < cleaned.length && speedGroup.length < 4) {
          const cur = cleaned[j];
          const curDur = cur.endMs - cur.startMs;
          const curGap = j > i ? Math.max(0, cur.startMs - cleaned[j - 1].endMs) : 0;
          if (j > i && (curGap >= beatMs * 0.42 || curDur >= beatMs * 0.68)) {
            break;
          }
          if (j > i && groupSpanMs + curDur + curGap > beatMs * 1.2) {
            break;
          }
          const prevM = j > 0 ? cleaned[j - 1].midi : undefined;
          speedGroup.push(buildNoteToken(cur, prevM));
          if (j > i) groupSpanMs += curGap + curDur;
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

      const prevM = i > 0 ? cleaned[i - 1].midi : undefined;
      beatUnits.push([buildNoteToken(ev, prevM)]);

      if (!ev.isPassing) {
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
      const flatTokens = beatUnits.slice(b, b + barSize).flat();
      bars.push({ tokens: flatTokens });
    }
    return bars;
  }

  private buildNormalizedVocalNotes(bpm: number): VocalSwaraNote[] {
    const cleaned = this.getCleanedVocalEvents();
    if (cleaned.length === 0) return [];

    const barPauseMs = Math.round(4 * (60000 / Math.max(60, bpm || 96)));
    const notes: VocalSwaraNote[] = [];
    let cursorMs = 0;

    for (let i = 0; i < cleaned.length; i++) {
      const ev = cleaned[i];
      if (i > 0) {
        const rawGap = Math.max(0, ev.startMs - cleaned[i - 1].endMs);
        // Preserve exact lyric intervals up to 2.8s; compress long instrumental interludes to 1 bar
        cursorMs += rawGap > 2800 ? barPauseMs : rawGap;
      }
      const minNoteMs = this.plainVocalMode ? (ev.isPassing ? 40 : 50) : ev.isPassing ? 60 : 100;
      const durMs = Math.max(minNoteMs, ev.endMs - ev.startMs);
      notes.push({
        midi: ev.midi,
        pc: ev.pc,
        startMs: Math.round(cursorMs),
        endMs: Math.round(cursorMs + durMs),
        gamaka: classifyEventGamaka(ev),
      });
      cursorMs += durMs;
    }

    return notes;
  }

  getSnapshot(
    songId: string,
    isAnalyzing: boolean,
    nowMs: number = performance.now(),
    isCompleted: boolean = false
  ): SongRagamAnalysis {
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
      (_, idx) => vocalSwaraWeights[idx] >= 18
    );
    const vocalActiveSwarasTamil = SWARA_LABELS_TAMIL.filter(
      (_, idx) => vocalSwaraWeights[idx] >= 18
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
    const allowedIntervals = new Set(ragam.intervals);
    const vocalNotationBars = this.buildVocalNotationBars(
      tonicPc,
      bpm,
      timeSignature,
      allowedIntervals
    );
    const vocalNotes = this.buildNormalizedVocalNotes(bpm);

    const measuredHz =
      this.forcedTonicHz !== null && this.forcedTonicHz > 0
        ? Math.round(this.forcedTonicHz)
        : this.tonicHzCount >= 3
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
      vocalActiveSwarasTamil,
      vocalNotationBars,
      vocalNotes,
      vocalNoteCount: this.vocalEvents.length,
      currentVocalSwara,
      currentVocalSwaraTamil,
      isVocalActive,
      isCompleted,
      source: 'live',
      isAnalyzing,
      sampleCount: this.sampleCount,
      updatedAt: Date.now(),
    };
  }
}
