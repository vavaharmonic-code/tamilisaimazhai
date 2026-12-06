export type MeterSignature = '4/4' | '3/4' | '6/8' | '7/8' | '5/8';

export function getBeatsForMeter(meter: MeterSignature): number {
  switch (meter) {
    case '3/4':
      return 3;
    case '5/8':
      return 5;
    case '6/8':
      return 6;
    case '7/8':
      return 7;
    case '4/4':
    default:
      return 4;
  }
}

function getAudioContextCtor(): typeof AudioContext {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  );
}

/**
 * Generates an accurate Carnatic base Sruthi (Sa - Pa - Sa˙) drone
 * and an ultra-crisp percussive metronome click on shared Web Audio clock.
 */
export class CaptureGuidanceAudio {
  private ctx: AudioContext | null = null;

  // Sruthi drone nodes
  private droneMasterGain: GainNode | null = null;
  private droneOscSaLow: OscillatorNode | null = null;
  private droneOscPa: OscillatorNode | null = null;
  private droneOscSaHigh: OscillatorNode | null = null;
  private isDronePlaying = false;

  // Metronome scheduler state
  private metroTimer: number | null = null;
  private metroRunning = false;
  private metroBpm = 84;
  private metroMeter: MeterSignature = '4/4';
  private metroBeatIdx = 0;
  private onBeatCb: ((beatIndex: number, totalBeats: number) => void) | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor = getAudioContextCtor();
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  startDrone(saHz: number): void {
    const ctx = this.ensureContext();
    const safeSa = Math.max(65, Math.min(600, saHz));

    if (
      this.isDronePlaying &&
      this.droneOscSaLow &&
      this.droneOscPa &&
      this.droneOscSaHigh
    ) {
      const t = ctx.currentTime;
      this.droneOscSaLow.frequency.setTargetAtTime(safeSa, t, 0.04);
      this.droneOscPa.frequency.setTargetAtTime(safeSa * 1.4983, t, 0.04);
      this.droneOscSaHigh.frequency.setTargetAtTime(safeSa * 2, t, 0.04);
      return;
    }

    this.stopDroneImmediate();

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.14);

    // Warm tanpura-like filter so the drone sits cleanly behind human singing
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(1400, safeSa * 4.2);
    filter.Q.value = 0.9;

    filter.connect(master);
    master.connect(ctx.destination);

    const oscSaLow = ctx.createOscillator();
    oscSaLow.type = 'triangle';
    oscSaLow.frequency.value = safeSa;
    const gSaLow = ctx.createGain();
    gSaLow.gain.value = 0.55;
    oscSaLow.connect(gSaLow);
    gSaLow.connect(filter);

    const oscPa = ctx.createOscillator();
    oscPa.type = 'sine';
    oscPa.frequency.value = safeSa * 1.4983; // Just-intonation fifth (Pa)
    const gPa = ctx.createGain();
    gPa.gain.value = 0.28;
    oscPa.connect(gPa);
    gPa.connect(filter);

    const oscSaHigh = ctx.createOscillator();
    oscSaHigh.type = 'sine';
    oscSaHigh.frequency.value = safeSa * 2;
    const gSaHigh = ctx.createGain();
    gSaHigh.gain.value = 0.22;
    oscSaHigh.connect(gSaHigh);
    gSaHigh.connect(filter);

    const now = ctx.currentTime;
    oscSaLow.start(now);
    oscPa.start(now);
    oscSaHigh.start(now);

    this.droneMasterGain = master;
    this.droneOscSaLow = oscSaLow;
    this.droneOscPa = oscPa;
    this.droneOscSaHigh = oscSaHigh;
    this.isDronePlaying = true;
  }

  private stopDroneImmediate(): void {
    [this.droneOscSaLow, this.droneOscPa, this.droneOscSaHigh].forEach((osc) => {
      if (osc) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
    });
    this.droneOscSaLow = null;
    this.droneOscPa = null;
    this.droneOscSaHigh = null;
    if (this.droneMasterGain) {
      try {
        this.droneMasterGain.disconnect();
      } catch {
        // ignore
      }
      this.droneMasterGain = null;
    }
    this.isDronePlaying = false;
  }

  stopDrone(): void {
    if (!this.ctx || !this.droneMasterGain || !this.isDronePlaying) {
      this.stopDroneImmediate();
      return;
    }
    const master = this.droneMasterGain;
    const now = this.ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      if (!this.isDronePlaying) return;
      this.stopDroneImmediate();
    }, 95);
    this.isDronePlaying = false;
  }

  private triggerClick(beatIdx: number, totalBeats: number): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const isSama = beatIdx === 0;
    const isSubAccent =
      (totalBeats === 4 && beatIdx === 2) ||
      (totalBeats === 6 && beatIdx === 3) ||
      (totalBeats === 7 && (beatIdx === 3 || beatIdx === 5)) ||
      (totalBeats === 5 && beatIdx === 3);

    // High, ultra-short 18ms percussive woodblock tick (stays outside vocal pitch band)
    osc.type = isSama ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(
      isSama ? 1480 : isSubAccent ? 1140 : 920,
      now
    );

    const peak = isSama ? 0.32 : isSubAccent ? 0.22 : 0.16;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.026);
  }

  startMetronome(
    bpm: number,
    meter: MeterSignature,
    onBeat?: (beatIndex: number, totalBeats: number) => void
  ): void {
    this.stopMetronome();
    this.metroBpm = Math.max(55, Math.min(180, bpm));
    this.metroMeter = meter;
    this.metroBeatIdx = 0;
    this.onBeatCb = onBeat ?? null;
    this.metroRunning = true;

    const stepTick = () => {
      if (!this.metroRunning) return;
      const total = getBeatsForMeter(this.metroMeter);
      const current = this.metroBeatIdx % total;
      this.triggerClick(current, total);
      this.onBeatCb?.(current, total);
      this.metroBeatIdx = (current + 1) % total;
    };

    stepTick();
    const intervalMs = Math.round(60000 / this.metroBpm);
    this.metroTimer = window.setInterval(stepTick, intervalMs);
  }

  updateMetronome(
    bpm: number,
    meter: MeterSignature,
    onBeat?: (beatIndex: number, totalBeats: number) => void
  ): void {
    if (!this.metroRunning) {
      this.metroBpm = Math.max(55, Math.min(180, bpm));
      this.metroMeter = meter;
      return;
    }
    if (this.metroBpm !== bpm || this.metroMeter !== meter) {
      this.startMetronome(bpm, meter, onBeat ?? this.onBeatCb ?? undefined);
    } else if (onBeat) {
      this.onBeatCb = onBeat;
    }
  }

  stopMetronome(): void {
    this.metroRunning = false;
    if (this.metroTimer !== null) {
      window.clearInterval(this.metroTimer);
      this.metroTimer = null;
    }
    this.metroBeatIdx = 0;
  }

  dispose(): void {
    this.stopMetronome();
    this.stopDroneImmediate();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
