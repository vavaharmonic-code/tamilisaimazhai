import { useCallback, useEffect, useRef, useState } from 'react';
import { TA } from '../constants/i18n';
import { SongRagamAnalysis } from '../types/music';
import {
  AnalyzerReferenceOptions,
  LiveAudioMusicAnalyzer,
} from '../utils/audioMusicAnalyzer';

export interface MicCaptureState {
  isCapturing: boolean;
  micLevel: number;
  error: string | null;
  captureAnalysis: SongRagamAnalysis | null;
  startCapture: () => Promise<void>;
  stopCapture: () => void;
  resetCapture: () => void;
  setReferenceOptions: (opts: AnalyzerReferenceOptions) => void;
}

export function useMicCapture(): MicCaptureState {
  const [isCapturing, setIsCapturing] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [captureAnalysis, setCaptureAnalysis] = useState<SongRagamAnalysis | null>(
    null
  );

  const analyzerRef = useRef<LiveAudioMusicAnalyzer>(
    new LiveAudioMusicAnalyzer({ plainVocalMode: true })
  );
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserNodeRef = useRef<AnalyserNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const levelBufRef = useRef(new Float32Array(0));
  const captureStartPerfRef = useRef<number>(0);
  const lastSnapshotAtRef = useRef<number>(0);
  const referenceOptsRef = useRef<AnalyzerReferenceOptions>({});

  const setReferenceOptions = useCallback((opts: AnalyzerReferenceOptions) => {
    referenceOptsRef.current = opts;
    analyzerRef.current.setReferenceOptions(opts);
    if (analyzerRef.current.getSampleCount() > 0) {
      setCaptureAnalysis(
        analyzerRef.current.getSnapshot(
          'mic-capture',
          timerRef.current !== null,
          performance.now(),
          timerRef.current === null
        )
      );
    }
  }, []);

  const teardownAudio = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    analyserNodeRef.current = null;

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const stopCapture = useCallback(() => {
    teardownAudio();
    setIsCapturing(false);
    setMicLevel(0);

    const hasNotes = analyzerRef.current.getSampleCount() > 0;
    if (hasNotes) {
      setCaptureAnalysis(
        analyzerRef.current.getSnapshot(
          'mic-capture',
          false,
          performance.now(),
          true
        )
      );
    }
  }, [teardownAudio]);

  const resetCapture = useCallback(() => {
    analyzerRef.current.reset();
    captureStartPerfRef.current = performance.now();
    lastSnapshotAtRef.current = 0;
    setError(null);
    setCaptureAnalysis(null);
  }, []);

  const startCapture = useCallback(async () => {
    setError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError(TA.capture.micUnsupported);
      return;
    }

    teardownAudio();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      const ctx = new AudioCtxCtor();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);

      // Focus strictly on human singing band (70 Hz .. 2600 Hz)
      const highPass = ctx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 68;
      highPass.Q.value = 0.7;

      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 2600;
      lowPass.Q.value = 0.7;

      // Boost & softly compress low-volume singing for mobile & desktop mics
      const preGain = ctx.createGain();
      preGain.gain.value = 2.4;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -36;
      compressor.knee.value = 24;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.14;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.12;

      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;

      source.connect(highPass);
      highPass.connect(lowPass);
      lowPass.connect(preGain);
      preGain.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(silentSink);
      silentSink.connect(ctx.destination);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserNodeRef.current = analyser;
      analyzerRef.current.reset();
      analyzerRef.current.setReferenceOptions(referenceOptsRef.current);
      captureStartPerfRef.current = performance.now();
      lastSnapshotAtRef.current = 0;

      setCaptureAnalysis(
        analyzerRef.current.getSnapshot(
          'mic-capture',
          true,
          captureStartPerfRef.current,
          false
        )
      );
      setIsCapturing(true);

      timerRef.current = window.setInterval(() => {
        const node = analyserNodeRef.current;
        if (!node) return;

        const now = performance.now();
        const elapsedMs = Math.max(0, now - captureStartPerfRef.current);

        analyzerRef.current.processFrame(node, now, null, null, elapsedMs);

        if (levelBufRef.current.length !== node.fftSize) {
          levelBufRef.current = new Float32Array(node.fftSize);
        }
        node.getFloatTimeDomainData(levelBufRef.current);
        let sq = 0;
        for (let i = 0; i < node.fftSize; i += 4) {
          const s = levelBufRef.current[i];
          sq += s * s;
        }
        const rms = Math.sqrt(sq / (node.fftSize / 4));
        const lvl = Math.min(100, Math.round(rms * 340));
        setMicLevel(lvl);

        if (now - lastSnapshotAtRef.current >= 120) {
          lastSnapshotAtRef.current = now;
          setCaptureAnalysis(
            analyzerRef.current.getSnapshot('mic-capture', true, now, false)
          );
        }
      }, 25);
    } catch {
      teardownAudio();
      setIsCapturing(false);
      setError(TA.capture.permissionDenied);
    }
  }, [teardownAudio]);

  useEffect(() => {
    return () => {
      teardownAudio();
    };
  }, [teardownAudio]);

  return {
    isCapturing,
    micLevel,
    error,
    captureAnalysis,
    startCapture,
    stopCapture,
    resetCapture,
    setReferenceOptions,
  };
}
