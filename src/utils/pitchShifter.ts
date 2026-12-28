const WINDOW_SEC = 0.082;
const DELAY_FLOOR_SEC = 0.006;
const BUFFER_SAMPLES = 2048;

/**
 * Dual-tap Hanning-crossfaded Web Audio pitch shifter.
 * Shifts musical pitch in real time (-6 to +6 semitones) without changing song tempo.
 * At 0 semitones, switches cleanly to a zero-latency unity bypass path.
 */
export class WebAudioPitchShifter {
  public readonly input: GainNode;
  public readonly output: GainNode;

  private readonly ctx: AudioContext;
  private readonly bypassGain: GainNode;
  private readonly wetGain: GainNode;
  private readonly delayA: DelayNode;
  private readonly delayB: DelayNode;
  private readonly fadeGainA: GainNode;
  private readonly fadeGainB: GainNode;

  private readonly delayDownBuf: AudioBuffer;
  private readonly delayUpBuf: AudioBuffer;
  private readonly hannBuf: AudioBuffer;

  private activeSources: AudioBufferSourceNode[] = [];
  private activeDirection: -1 | 0 | 1 = 0;
  private currentSemitones = 0;
  private disposed = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();

    this.bypassGain = ctx.createGain();
    this.bypassGain.gain.value = 1;

    this.wetGain = ctx.createGain();
    this.wetGain.gain.value = 0;

    this.delayA = ctx.createDelay(0.25);
    this.delayB = ctx.createDelay(0.25);
    this.delayA.delayTime.value = DELAY_FLOOR_SEC;
    this.delayB.delayTime.value = DELAY_FLOOR_SEC;

    this.fadeGainA = ctx.createGain();
    this.fadeGainB = ctx.createGain();
    this.fadeGainA.gain.value = 0;
    this.fadeGainB.gain.value = 0;

    // Clean bypass path
    this.input.connect(this.bypassGain);
    this.bypassGain.connect(this.output);

    // Parallel pitch-shifted taps
    this.input.connect(this.delayA);
    this.input.connect(this.delayB);
    this.delayA.connect(this.fadeGainA);
    this.delayB.connect(this.fadeGainB);
    this.fadeGainA.connect(this.wetGain);
    this.fadeGainB.connect(this.wetGain);
    this.wetGain.connect(this.output);

    const sr = ctx.sampleRate || 44100;
    this.delayDownBuf = ctx.createBuffer(1, BUFFER_SAMPLES, sr);
    this.delayUpBuf = ctx.createBuffer(1, BUFFER_SAMPLES, sr);
    this.hannBuf = ctx.createBuffer(1, BUFFER_SAMPLES, sr);

    const downData = this.delayDownBuf.getChannelData(0);
    const upData = this.delayUpBuf.getChannelData(0);
    const hannData = this.hannBuf.getChannelData(0);

    for (let i = 0; i < BUFFER_SAMPLES; i++) {
      const phi = i / BUFFER_SAMPLES;
      downData[i] = DELAY_FLOOR_SEC + WINDOW_SEC * (1 - phi);
      upData[i] = DELAY_FLOOR_SEC + WINDOW_SEC * phi;
      const s = Math.sin(Math.PI * phi);
      hannData[i] = s * s; // sin²(πφ) sums cleanly to 1.0 with half-cycle offset
    }
  }

  private stopActiveModulators() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already-stopped nodes
      }
    }
    this.activeSources = [];
    this.activeDirection = 0;
  }

  private computePlaybackRate(semitones: number): number {
    const ratio = Math.pow(2, semitones / 12);
    const delta = Math.abs(ratio - 1);
    const baseDur = this.hannBuf.duration;
    return Math.max(0.01, (baseDur * delta) / WINDOW_SEC);
  }

  private startModulators(direction: -1 | 1, playbackRate: number) {
    this.stopActiveModulators();

    const delayBuf = direction > 0 ? this.delayDownBuf : this.delayUpBuf;
    const baseDur = this.hannBuf.duration;
    const halfOffset = baseDur * 0.5;
    const startAt = this.ctx.currentTime + 0.005;

    const makeLoop = (buf: AudioBuffer, offsetSec: number, target: AudioParam) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.setValueAtTime(playbackRate, startAt);
      // Zero target base value so modulation sets exact delay/gain directly
      target.setValueAtTime(0, startAt);
      src.connect(target);
      src.start(startAt, offsetSec);
      return src;
    };

    const delaySrcA = makeLoop(delayBuf, 0, this.delayA.delayTime);
    const delaySrcB = makeLoop(delayBuf, halfOffset, this.delayB.delayTime);
    const fadeSrcA = makeLoop(this.hannBuf, 0, this.fadeGainA.gain);
    const fadeSrcB = makeLoop(this.hannBuf, halfOffset, this.fadeGainB.gain);

    this.activeSources = [delaySrcA, delaySrcB, fadeSrcA, fadeSrcB];
    this.activeDirection = direction;
  }

  public setTranspose(semitones: number) {
    const clamped = Math.max(-6, Math.min(6, Math.round(semitones)));
    this.currentSemitones = clamped;
    if (this.disposed) return;

    const now = this.ctx.currentTime;

    if (clamped === 0) {
      this.bypassGain.gain.cancelScheduledValues(now);
      this.bypassGain.gain.setTargetAtTime(1, now, 0.015);
      this.wetGain.gain.cancelScheduledValues(now);
      this.wetGain.gain.setTargetAtTime(0, now, 0.015);
      this.stopActiveModulators();
      return;
    }

    const dir: -1 | 1 = clamped > 0 ? 1 : -1;
    const rate = this.computePlaybackRate(clamped);

    if (this.activeDirection === dir && this.activeSources.length === 4) {
      for (const src of this.activeSources) {
        src.playbackRate.cancelScheduledValues(now);
        src.playbackRate.setValueAtTime(rate, now);
      }
    } else {
      this.startModulators(dir, rate);
    }

    this.bypassGain.gain.cancelScheduledValues(now);
    this.bypassGain.gain.setTargetAtTime(0, now, 0.015);
    this.wetGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.setTargetAtTime(1, now, 0.015);
  }

  public getTranspose(): number {
    return this.currentSemitones;
  }

  public dispose() {
    this.disposed = true;
    this.stopActiveModulators();
    try {
      this.input.disconnect();
      this.output.disconnect();
    } catch {
      // ignore disconnect errors
    }
  }
}
