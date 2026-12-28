import { useCallback, useEffect, useRef, useState } from 'react';
import { TA } from '../constants/i18n';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../constants/themes';
import {
  getDirectDriveStreamUrl,
  getPublicStreamUrl,
  isDriveProxyAvailable,
  prefetchPublicDriveSong,
} from '../services/driveApi';
import { getOfflineAudioBlob } from '../services/offlineDb';
import { EqPresetId, RepeatMode, Song, SongRagamAnalysis } from '../types/music';
import { LiveAudioMusicAnalyzer } from '../utils/audioMusicAnalyzer';
import { WebAudioPitchShifter } from '../utils/pitchShifter';
import { formatSongTitle } from '../utils/tamilMetadata';

interface UseAudioPlayerOptions {
  songsById: Map<string, Song>;
  onSongUpdated: (updated: Song) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
  fastAnalysisUpdates?: boolean;
}

export function useAudioPlayer({
  songsById,
  onSongUpdated,
  onNotify,
  fastAnalysisUpdates = false,
}: UseAudioPlayerOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const gainNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const analysisAnalyserRef = useRef<AnalyserNode | null>(null);
  const vocalAnalyserRef = useRef<AnalyserNode | null>(null);
  const vocalSideAnalyserRef = useRef<AnalyserNode | null>(null);
  const pitchShifterRef = useRef<WebAudioPitchShifter | null>(null);
  const musicAnalyzerRef = useRef<LiveAudioMusicAnalyzer>(new LiveAudioMusicAnalyzer());
  const musicAnalysisCacheRef = useRef<Map<string, SongRagamAnalysis>>(new Map());
  const objectUrlRef = useRef<string | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const playRequestIdRef = useRef<number>(0);

  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(0.88);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [playbackRate, setPlaybackRateState] = useState<number>(1);
  const [eqEnabled, setEqEnabledState] = useState<boolean>(true);
  const [eqPreset, setEqPresetState] = useState<EqPresetId | 'custom'>('flat');
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>([0, 0, 0, 0, 0]);
  const [sleepTimerMin, setSleepTimerMinState] = useState<number>(0);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [transposeSemitones, setTransposeSemitonesState] = useState<number>(0);
  const [spectrumBars, setSpectrumBars] = useState<number[]>(Array(16).fill(10));
  const [musicAnalysis, setMusicAnalysis] = useState<SongRagamAnalysis | null>(null);
  const [completedSongAnalysis, setCompletedSongAnalysis] = useState<{
    song: Song;
    analysis: SongRagamAnalysis;
  } | null>(null);

  const currentSong = currentSongId ? songsById.get(currentSongId) ?? null : null;

  const queueIdsRef = useRef(queueIds);
  const currentIndexRef = useRef(currentIndex);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeatMode);
  const songsByIdRef = useRef(songsById);
  const eqGainsRef = useRef(eqGains);
  const eqEnabledRef = useRef(eqEnabled);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const playbackRateRef = useRef(playbackRate);
  const transposeRef = useRef(transposeSemitones);
  const onSongUpdatedRef = useRef(onSongUpdated);
  const onNotifyRef = useRef(onNotify);
  const playNextRef = useRef<() => void>(() => {});

  queueIdsRef.current = queueIds;
  currentIndexRef.current = currentIndex;
  shuffleRef.current = shuffle;
  repeatRef.current = repeatMode;
  songsByIdRef.current = songsById;
  eqGainsRef.current = eqGains;
  eqEnabledRef.current = eqEnabled;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  playbackRateRef.current = playbackRate;
  transposeRef.current = transposeSemitones;
  onSongUpdatedRef.current = onSongUpdated;
  onNotifyRef.current = onNotify;

  const syncVolumeToAudio = useCallback((vol: number, muted: boolean) => {
    const effective = muted ? 0 : Math.max(0, Math.min(1, vol));
    const audio = audioRef.current;
    const ctx = audioCtxRef.current;
    const gainNode = gainNodeRef.current;

    if (ctx && gainNode) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (audio) {
        if (audio.muted) audio.muted = false;
        if (audio.volume !== 1) audio.volume = 1;
      }
      const now = ctx.currentTime;
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(effective, now);
      gainNode.gain.value = effective;
    } else if (audio) {
      audio.muted = muted;
      audio.volume = effective;
    }
  }, []);

  const syncFiltersToAudioGraph = useCallback(
    (gains: [number, number, number, number, number], enabled: boolean) => {
      const ctx = audioCtxRef.current;
      const filters = filtersRef.current;
      if (!ctx || filters.length === 0) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      filters.forEach((filter, i) => {
        const targetGain = enabled ? gains[i] ?? 0 : 0;
        filter.gain.cancelScheduledValues(now);
        filter.gain.setValueAtTime(targetGain, now);
        filter.gain.value = targetGain;
      });
    },
    []
  );

  const ensureAudioGraph = useCallback(() => {
    if (!audioRef.current) return;
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      syncFiltersToAudioGraph(eqGainsRef.current, eqEnabledRef.current);
      syncVolumeToAudio(volumeRef.current, isMutedRef.current);
      pitchShifterRef.current?.setTranspose(transposeRef.current);
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioRef.current);
      const pitchShifter = new WebAudioPitchShifter(ctx);
      pitchShifter.setTranspose(transposeRef.current);

      const filters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type =
          idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.8 : 1.1;
        filter.gain.value = eqEnabledRef.current ? eqGainsRef.current[idx] ?? 0 : 0;
        return filter;
      });

      // Gentle master limiter prevents distortion when boosting bass/treble in EQ
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -8;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;

      // Dedicated GainNode ensures smooth volume & mute on Desktop, Android, AND iOS Safari
      const gainNode = ctx.createGain();
      gainNode.gain.value = isMutedRef.current ? 0 : volumeRef.current;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;

      // High-resolution parallel tap directly from source (before EQ) for accurate Sruthi, Tempo & Swara analysis
      const analysisAnalyser = ctx.createAnalyser();
      analysisAnalyser.fftSize = 8192;
      analysisAnalyser.smoothingTimeConstant = 0.55;
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      source.connect(pitchShifter.input);
      let node: AudioNode = pitchShifter.output;
      for (const f of filters) {
        node.connect(f);
        node = f;
      }
      node.connect(compressor);
      compressor.connect(gainNode);
      gainNode.connect(analyser);
      analyser.connect(ctx.destination);

      source.connect(analysisAnalyser);
      analysisAnalyser.connect(silentGain);

      // Center-channel (Mid vs Side) + vocal band-pass [145..1900 Hz] + 450Hz presence boost
      const splitter = ctx.createChannelSplitter(2);
      const midGainL = ctx.createGain();
      const midGainR = ctx.createGain();
      midGainL.gain.value = 0.707;
      midGainR.gain.value = 0.707;

      const sideGainL = ctx.createGain();
      const sideGainR = ctx.createGain();
      sideGainL.gain.value = 0.707;
      sideGainR.gain.value = -0.707;

      const vocalHp = ctx.createBiquadFilter();
      vocalHp.type = 'highpass';
      vocalHp.frequency.value = 145;
      vocalHp.Q.value = 0.707;

      const vocalPeak = ctx.createBiquadFilter();
      vocalPeak.type = 'peaking';
      vocalPeak.frequency.value = 450;
      vocalPeak.Q.value = 0.7;
      vocalPeak.gain.value = 4;

      const vocalLp = ctx.createBiquadFilter();
      vocalLp.type = 'lowpass';
      vocalLp.frequency.value = 1900;
      vocalLp.Q.value = 0.707;

      const sideHp = ctx.createBiquadFilter();
      sideHp.type = 'highpass';
      sideHp.frequency.value = 145;
      sideHp.Q.value = 0.707;

      const sideLp = ctx.createBiquadFilter();
      sideLp.type = 'lowpass';
      sideLp.frequency.value = 1900;
      sideLp.Q.value = 0.707;

      const vocalAnalyser = ctx.createAnalyser();
      vocalAnalyser.fftSize = 4096;
      vocalAnalyser.smoothingTimeConstant = 0.25;

      const vocalSideAnalyser = ctx.createAnalyser();
      vocalSideAnalyser.fftSize = 2048;
      vocalSideAnalyser.smoothingTimeConstant = 0.25;

      source.connect(splitter);
      splitter.connect(midGainL, 0);
      splitter.connect(midGainR, 1);
      midGainL.connect(vocalHp);
      midGainR.connect(vocalHp);
      vocalHp.connect(vocalPeak);
      vocalPeak.connect(vocalLp);
      vocalLp.connect(vocalAnalyser);
      vocalAnalyser.connect(silentGain);

      splitter.connect(sideGainL, 0);
      splitter.connect(sideGainR, 1);
      sideGainL.connect(sideHp);
      sideGainR.connect(sideHp);
      sideHp.connect(sideLp);
      sideLp.connect(vocalSideAnalyser);
      vocalSideAnalyser.connect(silentGain);

      silentGain.connect(ctx.destination);

      audioRef.current.volume = 1;
      audioCtxRef.current = ctx;
      pitchShifterRef.current = pitchShifter;
      filtersRef.current = filters;
      gainNodeRef.current = gainNode;
      analyserRef.current = analyser;
      analysisAnalyserRef.current = analysisAnalyser;
      vocalAnalyserRef.current = vocalAnalyser;
      vocalSideAnalyserRef.current = vocalSideAnalyser;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch {
      // Fallback: direct HTMLAudioElement playback
    }
  }, [syncFiltersToAudioGraph, syncVolumeToAudio]);

  const prefetchNextInQueue = useCallback((queue: string[], idx: number) => {
    if (queue.length <= 1) return;
    const nextIdx = (idx + 1) % queue.length;
    const nextSong = songsByIdRef.current.get(queue[nextIdx]);
    if (nextSong && !nextSong.isOfflineCached && nextSong.driveFileId) {
      prefetchPublicDriveSong(nextSong.driveFileId);
    }
  }, []);

  const loadAndPlaySongById = useCallback(
    async (songId: string, activeQueue?: string[], activeIdx?: number) => {
      const song = songsByIdRef.current.get(songId);
      const audio = audioRef.current;
      if (!song || !audio) return;

      const requestId = ++playRequestIdRef.current;

      setCurrentSongId(songId);
      setIsBuffering(true);
      setCurrentTime(0);
      setDuration(song.durationSec || 0);

      try {
        // 1. Offline-first check (instant local Blob if cached)
        const cachedBlob = song.isOfflineCached ? await getOfflineAudioBlob(songId) : null;
        if (requestId !== playRequestIdRef.current) return;

        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }

        audio.crossOrigin = 'anonymous';
        let usedProxy = false;
        if (cachedBlob) {
          const blobUrl = URL.createObjectURL(cachedBlob);
          objectUrlRef.current = blobUrl;
          audio.src = blobUrl;
        } else if (song.source === 'drive' && song.driveFileId) {
          // 2. Instant public Google Drive stream (server head-chunk cache, or direct CORS-enabled Drive URL)
          const streamUrl = getPublicStreamUrl(song.driveFileId);
          usedProxy = streamUrl.startsWith('/');
          audio.src = streamUrl;
        } else {
          setIsBuffering(false);
          setIsPlaying(false);
          onNotifyRef.current(TA.toasts.streamError, 'error');
          return;
        }

        audio.playbackRate = playbackRateRef.current;
        ensureAudioGraph();
        syncVolumeToAudio(volumeRef.current, isMutedRef.current);
        if (audioCtxRef.current?.state === 'suspended') {
          await audioCtxRef.current.resume().catch(() => {});
        }

        try {
          await audio.play();
        } catch (playErr: unknown) {
          if (requestId !== playRequestIdRef.current) return;
          if (playErr instanceof DOMException && playErr.name === 'AbortError') return;
          // If same-origin /api/drive/stream failed, retry once directly from Google Drive (CORS ACAO: *)
          if (song.source === 'drive' && song.driveFileId && usedProxy && !cachedBlob) {
            audio.crossOrigin = 'anonymous';
            audio.src = getDirectDriveStreamUrl(song.driveFileId);
            ensureAudioGraph();
            syncVolumeToAudio(volumeRef.current, isMutedRef.current);
            if (audioCtxRef.current?.state === 'suspended') {
              await audioCtxRef.current.resume().catch(() => {});
            }
            await audio.play();
          } else {
            throw playErr;
          }
        }
        if (requestId !== playRequestIdRef.current) return;

        setIsPlaying(true);
        setIsBuffering(false);

        // Pre-warm the next song in queue for zero-wait skipping
        if (isDriveProxyAvailable()) {
          prefetchNextInQueue(
            activeQueue ?? queueIdsRef.current,
            activeIdx ?? currentIndexRef.current
          );
        }

        onSongUpdatedRef.current({
          ...song,
          playCount: song.playCount + 1,
          lastPlayedAt: Date.now(),
        });
      } catch (err: unknown) {
        if (requestId !== playRequestIdRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setIsBuffering(false);
        setIsPlaying(false);
        onNotifyRef.current(TA.toasts.streamError, 'error');
      }
    },
    [ensureAudioGraph, prefetchNextInQueue, syncVolumeToAudio]
  );

  const playSong = useCallback(
    (songId: string, contextQueueIds?: string[]) => {
      // Unlock/create Web Audio graph synchronously inside the user tap gesture
      ensureAudioGraph();
      const nextQueue =
        contextQueueIds && contextQueueIds.length > 0
          ? contextQueueIds
          : queueIdsRef.current.length > 0
          ? queueIdsRef.current
          : [songId];

      const idx = nextQueue.indexOf(songId);
      const resolvedQueue = idx >= 0 ? nextQueue : [songId, ...nextQueue];
      const resolvedIdx = idx >= 0 ? idx : 0;

      setQueueIds(resolvedQueue);
      setCurrentIndex(resolvedIdx);
      void loadAndPlaySongById(songId, resolvedQueue, resolvedIdx);
    },
    [ensureAudioGraph, loadAndPlaySongById]
  );

  const restoreSong = useCallback((songId: string, contextQueueIds?: string[]) => {
    const song = songsByIdRef.current.get(songId);
    if (!song) return;
    const nextQueue =
      contextQueueIds && contextQueueIds.length > 0 ? contextQueueIds : [songId];
    const idx = nextQueue.indexOf(songId);
    const resolvedQueue = idx >= 0 ? nextQueue : [songId, ...nextQueue];
    const resolvedIdx = idx >= 0 ? idx : 0;

    setQueueIds(resolvedQueue);
    setCurrentIndex(resolvedIdx);
    setCurrentSongId(songId);
    setDuration(song.durationSec || 0);
    setCurrentTime(0);
  }, []);

  const togglePlayPause = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    ensureAudioGraph();

    if (!currentSongId) {
      if (queueIdsRef.current.length > 0) {
        setCurrentIndex(0);
        void loadAndPlaySongById(queueIdsRef.current[0], queueIdsRef.current, 0);
      } else {
        const firstSong = songsByIdRef.current.values().next().value as Song | undefined;
        if (firstSong) {
          const allIds = Array.from(songsByIdRef.current.keys());
          setQueueIds(allIds);
          setCurrentIndex(0);
          void loadAndPlaySongById(firstSong.id, allIds, 0);
        }
      }
      return;
    }

    if (!audio.src) {
      void loadAndPlaySongById(currentSongId);
      return;
    }

    if (audio.paused) {
      syncVolumeToAudio(volumeRef.current, isMutedRef.current);
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        void loadAndPlaySongById(currentSongId);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentSongId, ensureAudioGraph, loadAndPlaySongById, syncVolumeToAudio]);

  const playNext = useCallback(() => {
    const q = queueIdsRef.current;
    if (q.length === 0) return;

    if (shuffleRef.current && q.length > 1) {
      let randomIdx = Math.floor(Math.random() * q.length);
      if (randomIdx === currentIndexRef.current) {
        randomIdx = (randomIdx + 1) % q.length;
      }
      setCurrentIndex(randomIdx);
      void loadAndPlaySongById(q[randomIdx], q, randomIdx);
      return;
    }

    const nextIdx = currentIndexRef.current + 1;
    if (nextIdx < q.length) {
      setCurrentIndex(nextIdx);
      void loadAndPlaySongById(q[nextIdx], q, nextIdx);
    } else if (repeatRef.current === 'all') {
      setCurrentIndex(0);
      void loadAndPlaySongById(q[0], q, 0);
    } else {
      setIsPlaying(false);
    }
  }, [loadAndPlaySongById]);

  const playPrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const q = queueIdsRef.current;
    if (q.length === 0) return;
    const prevIdx =
      currentIndexRef.current > 0 ? currentIndexRef.current - 1 : q.length - 1;
    setCurrentIndex(prevIdx);
    void loadAndPlaySongById(q[prevIdx], q, prevIdx);
  }, [loadAndPlaySongById]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || seconds));
    setCurrentTime(audio.currentTime);
  }, []);

  playNextRef.current = playNext;

  const setVolume = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(1, val));
      volumeRef.current = clamped;
      isMutedRef.current = clamped === 0;
      setVolumeState(clamped);
      setIsMuted(clamped === 0);
      syncVolumeToAudio(clamped, clamped === 0);
    },
    [syncVolumeToAudio]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    let nextVol = volumeRef.current;
    if (!nextMuted && nextVol === 0) {
      nextVol = 0.85;
      volumeRef.current = nextVol;
      setVolumeState(nextVol);
    }
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    syncVolumeToAudio(nextVol, nextMuted);
  }, [syncVolumeToAudio]);

  const setPlaybackRate = useCallback((rate: number) => {
    playbackRateRef.current = rate;
    setPlaybackRateState(rate);
    if (audioRef.current) {
      if (audioCtxRef.current || transposeRef.current === 0) {
        audioRef.current.playbackRate = rate;
      } else {
        audioRef.current.playbackRate = rate * Math.pow(2, transposeRef.current / 12);
      }
    }
  }, []);

  const setTranspose = useCallback(
    (semitones: number) => {
      const clamped = Math.max(-6, Math.min(6, Math.round(semitones)));
      transposeRef.current = clamped;
      setTransposeSemitonesState(clamped);
      ensureAudioGraph();
      if (audioCtxRef.current && pitchShifterRef.current) {
        pitchShifterRef.current.setTranspose(clamped);
        if (audioRef.current) {
          audioRef.current.playbackRate = playbackRateRef.current;
        }
      } else if (audioRef.current) {
        const media = audioRef.current as HTMLAudioElement & {
          preservesPitch?: boolean;
          mozPreservesPitch?: boolean;
          webkitPreservesPitch?: boolean;
        };
        media.preservesPitch = clamped === 0;
        media.mozPreservesPitch = clamped === 0;
        media.webkitPreservesPitch = clamped === 0;
        audioRef.current.playbackRate =
          clamped === 0 ? playbackRateRef.current : playbackRateRef.current * Math.pow(2, clamped / 12);
      }
      return clamped;
    },
    [ensureAudioGraph]
  );

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const toggleEqEnabled = useCallback(() => {
    setEqEnabledState((prev) => {
      const next = !prev;
      eqEnabledRef.current = next;
      ensureAudioGraph();
      syncFiltersToAudioGraph(eqGainsRef.current, next);
      return next;
    });
  }, [ensureAudioGraph, syncFiltersToAudioGraph]);

  const applyEqPreset = useCallback(
    (presetId: EqPresetId) => {
      const preset = EQ_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const nextGains = [...preset.gains] as [number, number, number, number, number];
      setEqEnabledState(true);
      eqEnabledRef.current = true;
      setEqPresetState(presetId);
      setEqGains(nextGains);
      eqGainsRef.current = nextGains;
      ensureAudioGraph();
      syncFiltersToAudioGraph(nextGains, true);
    },
    [ensureAudioGraph, syncFiltersToAudioGraph]
  );

  const setEqBandGain = useCallback(
    (bandIndex: number, gainDb: number) => {
      const nextGains = [...eqGainsRef.current] as [number, number, number, number, number];
      nextGains[bandIndex] = gainDb;
      setEqEnabledState(true);
      eqEnabledRef.current = true;
      setEqPresetState('custom');
      setEqGains(nextGains);
      eqGainsRef.current = nextGains;
      ensureAudioGraph();
      syncFiltersToAudioGraph(nextGains, true);
    },
    [ensureAudioGraph, syncFiltersToAudioGraph]
  );

  const resetEq = useCallback(() => {
    applyEqPreset('flat');
  }, [applyEqPreset]);

  const setSleepTimer = useCallback((minutes: number) => {
    setSleepTimerMinState(minutes);
    if (minutes > 0) {
      setSleepEndsAt(Date.now() + minutes * 60 * 1000);
      onNotifyRef.current(TA.toasts.sleepSet(minutes), 'info');
    } else {
      setSleepEndsAt(null);
    }
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const handleWaiting = () => setIsBuffering(true);
    const handleCanPlay = () => setIsBuffering(false);
    const handleLoadedMetadata = () => {
      const dur = audio.duration;
      if (Number.isFinite(dur) && dur > 0) {
        setDuration(dur);
        const activeId = queueIdsRef.current[currentIndexRef.current];
        const activeSong = activeId ? songsByIdRef.current.get(activeId) : undefined;
        if (activeSong && Math.abs((activeSong.durationSec || 0) - dur) > 2) {
          onSongUpdatedRef.current({ ...activeSong, durationSec: Math.round(dur) });
        }
      }
    };
    const handleEnded = () => {
      const activeId = queueIdsRef.current[currentIndexRef.current];
      const endedSong = activeId ? songsByIdRef.current.get(activeId) : undefined;
      if (endedSong && musicAnalyzerRef.current.getSampleCount() >= 20) {
        const finalSnap = musicAnalyzerRef.current.getSnapshot(
          endedSong.id,
          false,
          performance.now(),
          true
        );
        musicAnalysisCacheRef.current.set(endedSong.id, finalSnap);
        setMusicAnalysis(finalSnap);
        setCompletedSongAnalysis({ song: endedSong, analysis: finalSnap });
        if (finalSnap.vocalNoteCount > 0) {
          onNotifyRef.current(TA.ragam.songCompletedReady, 'info');
        }
      }

      if (repeatRef.current === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        playNextRef.current();
      }
    };
    const handlePause = () => setIsPlaying(false);
    const handlePlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('play', handlePlay);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('play', handlePlay);
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      pitchShifterRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      setSpectrumBars(Array(16).fill(10));
      return;
    }

    const dataArray = new Uint8Array(analyserRef.current?.frequencyBinCount || 32);
    const renderLoop = () => {
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        for (let i = 0; i < 16; i++) {
          const val = dataArray[i] ?? 24;
          bars.push(Math.max(10, Math.round((val / 255) * 100)));
        }
        setSpectrumBars(bars);
      } else {
        const t = Date.now() / 220;
        setSpectrumBars(
          Array.from({ length: 16 }, (_, i) =>
            Math.max(12, Math.round(28 + Math.sin(t + i * 0.7) * 22 + Math.cos(t * 1.4 + i) * 14))
          )
        );
      }
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying]);

  // Reset live analyzer when song changes, restoring any cached analysis for that song
  useEffect(() => {
    musicAnalyzerRef.current.reset();
    if (!currentSongId) {
      setMusicAnalysis(null);
      return;
    }
    setMusicAnalysis(musicAnalysisCacheRef.current.get(currentSongId) ?? null);
  }, [currentSongId]);

  // Live Web Audio DSP analysis for Sruthi, Tempo (BPM), Time Signature, and Swaras
  useEffect(() => {
    if (!isPlaying || !currentSongId) {
      if (currentSongId && musicAnalyzerRef.current.getSampleCount() >= 40) {
        const finalSnap = musicAnalyzerRef.current.getSnapshot(
          currentSongId,
          false,
          performance.now()
        );
        musicAnalysisCacheRef.current.set(currentSongId, finalSnap);
        setMusicAnalysis(finalSnap);
      }
      return;
    }

    let ticks = 0;
    const emitEveryTicks = fastAnalysisUpdates ? 4 : 20;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const mediaMs =
        audioRef.current && Number.isFinite(audioRef.current.currentTime)
          ? audioRef.current.currentTime * 1000
          : now;
      const updated = musicAnalyzerRef.current.processFrame(
        analysisAnalyserRef.current,
        now,
        vocalAnalyserRef.current,
        vocalSideAnalyserRef.current,
        mediaMs
      );
      if (!updated) return;
      ticks++;
      const count = musicAnalyzerRef.current.getSampleCount();
      if (count === 40 || (count >= 12 && ticks % emitEveryTicks === 0)) {
        const snap = musicAnalyzerRef.current.getSnapshot(currentSongId, true, now);
        musicAnalysisCacheRef.current.set(currentSongId, snap);
        setMusicAnalysis(snap);
      }
    }, 50);

    return () => {
      window.clearInterval(timer);
    };
  }, [isPlaying, currentSongId, fastAnalysisUpdates]);

  useEffect(() => {
    if (!sleepEndsAt) return;
    const interval = window.setInterval(() => {
      if (Date.now() >= sleepEndsAt) {
        audioRef.current?.pause();
        setIsPlaying(false);
        setSleepTimerMinState(0);
        setSleepEndsAt(null);
        onNotifyRef.current(TA.toasts.sleepDone, 'info');
      }
    }, 5000);
    return () => window.clearInterval(interval);
  }, [sleepEndsAt]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentSong) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: formatSongTitle(currentSong.title),
      artist: 'இசை மழை',
      album: '',
      artwork: currentSong.coverArt ? [{ src: currentSong.coverArt, sizes: '512x512' }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => void togglePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => void togglePlayPause());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
  }, [currentSong, playNext, playPrev, togglePlayPause]);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setIsPlaying(false);
    setIsBuffering(false);
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // ignore unsupported mediaSession playbackState
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
      void audioCtxRef.current.suspend().catch(() => {});
    }
  }, []);

  return {
    currentSong,
    currentSongId,
    queueIds,
    currentIndex,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeatMode,
    playbackRate,
    transposeSemitones,
    eqEnabled,
    eqPreset,
    eqGains,
    sleepTimerMin,
    spectrumBars,
    musicAnalysis,
    completedSongAnalysis,
    playSong,
    restoreSong,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    setShuffle,
    cycleRepeat,
    setPlaybackRate,
    setTranspose,
    toggleEqEnabled,
    applyEqPreset,
    setEqBandGain,
    resetEq,
    setSleepTimer,
    stopPlayback,
  };
}
