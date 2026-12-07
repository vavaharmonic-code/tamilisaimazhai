import { useCallback, useEffect, useRef, useState } from 'react';
import { TA } from '../constants/i18n';
import { SongRagamAnalysis } from '../types/music';
import {
  AnalyzerReferenceOptions,
  LiveAudioMusicAnalyzer,
} from '../utils/audioMusicAnalyzer';
import { transcribeStudioVocal } from '../utils/studioVocalTranscriber';

export interface MicCaptureState {
  isCapturing: boolean;
  isTranscribing: boolean;
  micLevel: number;
  error: string | null;
  captureAnalysis: SongRagamAnalysis | null;
  startCapture: () => Promise<void>;
  stopCapture: () => void;
  resetCapture: () => void;
  setReferenceOptions: (opts: AnalyzerReferenceOptions) => void;
}

function mergePcmChunks(chunks: Float32Array[]): Float32Array {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

export function useMicCapture(): MicCaptureState {
  const [isCapturing, setIsCapturing] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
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
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const levelBufRef = useRef(new Float32Array(0));
  const captureStartPerfRef = useRef<number>(0);
  const lastSnapshotAtRef = useRef<number>(0);
  const referenceOptsRef = useRef<AnalyzerReferenceOptions>({});

  // Full lossless vocal PCM storage for offline Suno-style studio transcription
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const pcmSampleCountRef = useRef<number>(0);
  const pcmSampleRateRef = useRef<number>(48000);
  const finalizedPcmRef = useRef<{ pcm: Float32Array; sampleRate: number } | null>(
    null
  );

  const setReferenceOptions = useCallback((opts: AnalyzerReferenceOptions) => {
    referenceOptsRef.current = opts;
    analyzerRef.current.setReferenceOptions(opts);

    // If not actively recording and we already captured studio PCM, re-align swaras instantaneously
    if (timerRef.current === null && finalizedPcmRef.current) {
      const studioResult = transcribeStudioVocal(
        finalizedPcmRef.current.pcm,
        finalizedPcmRef.current.sampleRate,
        opts
      );
      if (studioResult) {
        setCaptureAnalysis(studioResult);
        return;
      }
    }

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

    if (processorNodeRef.current) {
      processorNodeRef.current.onaudioprocess = null;
      try {
        processorNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      processorNodeRef.current = null;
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
    const capturedChunks = pcmChunksRef.current;
    const sampleRate = pcmSampleRateRef.current;
    teardownAudio();
    setIsCapturing(false);
    setMicLevel(0);

    if (capturedChunks.length > 0) {
      setIsTranscribing(true);
      const merged = mergePcmChunks(capturedChunks);
      finalizedPcmRef.current = { pcm: merged, sampleRate };
      pcmChunksRef.current = [];
      pcmSampleCountRef.current = 0;

      // Micro-yield so UI renders processing state cleanly before running full 10ms studio pass
      window.setTimeout(() => {
        try {
          const studioAnalysis = transcribeStudioVocal(
            merged,
            sampleRate,
            referenceOptsRef.current
          );
          if (studioAnalysis) {
            setCaptureAnalysis(studioAnalysis);
          } else if (analyzerRef.current.getSampleCount() > 0) {
            setCaptureAnalysis(
              analyzerRef.current.getSnapshot(
                'mic-capture',
                false,
                performance.now(),
                true
              )
            );
          }
        } finally {
          setIsTranscribing(false);
        }
      }, 20);
      return;
    }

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
    pcmChunksRef.current = [];
    pcmSampleCountRef.current = 0;
    finalizedPcmRef.current = null;
    captureStartPerfRef.current = performance.now();
    lastSnapshotAtRef.current = 0;
    setIsTranscribing(false);
    setError(null);
    setCaptureAnalysis(null);
  }, []);

  const startCapture = useCallback(async () => {
    setError(null);
    finalizedPcmRef.current = null;
    pcmChunksRef.current = [];
    pcmSampleCountRef.current = 0;
    setIsTranscribing(false);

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

      pcmSampleRateRef.current = ctx.sampleRate || 48000;
      const maxSamples = pcmSampleRateRef.current * 120; // cap 2 mins max

      const source = ctx.createMediaStreamSource(stream);

      // Focus strictly on human singing band (68 Hz .. 2600 Hz)
      const highPass = ctx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 68;
      highPass.Q.value = 0.7;

      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 2600;
      lowPass.Q.value = 0.7;

      // Capture clean pre-compressor voice PCM for exact dynamics, rests & gamaka contours
      const recorderNode = ctx.createScriptProcessor(2048, 1, 1);
      recorderNode.onaudioprocess = (ev) => {
        if (pcmSampleCountRef.current >= maxSamples) return;
        const input = ev.inputBuffer.getChannelData(0);
        pcmChunksRef.current.push(new Float32Array(input));
        pcmSampleCountRef.current += input.length;
      };

      // Boost & compress low-volume singing for real-time preview meter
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

      lowPass.connect(recorderNode);
      recorderNode.connect(silentSink);

      lowPass.connect(preGain);
      preGain.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(silentSink);

      silentSink.connect(ctx.destination);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserNodeRef.current = analyser;
      processorNodeRef.current = recorderNode;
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
    isTranscribing,
    micLevel,
    error,
    captureAnalysis,
    startCapture,
    stopCapture,
    resetCapture,
    setReferenceOptions,
  };
}
