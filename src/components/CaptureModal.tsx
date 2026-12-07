import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Download,
  Loader2,
  Mic,
  Minus,
  Music,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { useMicCapture } from '../hooks/useMicCapture';
import { InstrumentSoundId, Song, ThemeDefinition } from '../types/music';
import {
  CaptureGuidanceAudio,
  getBeatsForMeter,
  MeterSignature,
} from '../utils/captureGuidanceAudio';
import { downloadCarnaticSwaraSheetPng } from '../utils/carnaticPngExport';
import {
  formatCarnaticTokenText,
  formatSwarasInTamil,
  SRUTHI_TABLE,
} from '../utils/ragamKnowledge';
import {
  listBank0Presets,
  loadMasterpieceSf2,
  MASTERPIECE_SF2_FEATURED_PRESETS,
  Sf2PresetOption,
} from '../utils/sf2SoundfontSynth';
import {
  downloadSwarasMidi,
  downloadSwarasRingtoneMp3,
} from '../utils/swaraAudioExport';

interface CaptureModalProps {
  theme: ThemeDefinition;
  open: boolean;
  onBeforeStartCapture?: () => void;
  onClose: () => void;
}

const MIC_VIRTUAL_SONG: Song = {
  id: 'mic-capture',
  source: 'local',
  fileName: 'live-voice-capture.wav',
  mimeType: 'audio/wav',
  sizeBytes: 0,
  durationSec: 0,
  folderPath: 'Capture',
  addedAt: 0,
  title: TA.capture.captureTitle,
  movie: TA.capture.captureAlbum,
  composer: TA.capture.captureArtist,
  singers: TA.capture.captureArtist,
  year: '',
  era: 'Uncategorized',
  mood: 'Melody',
  tags: [],
  coverArt: '',
  favorite: false,
  isOfflineCached: false,
  playCount: 0,
};

const METER_OPTIONS: Array<{ id: MeterSignature; label: string }> = [
  { id: '4/4', label: TA.capture.meter44 },
  { id: '3/4', label: TA.capture.meter34 },
  { id: '6/8', label: TA.capture.meter68 },
  { id: '7/8', label: TA.capture.meter78 },
  { id: '5/8', label: TA.capture.meter58 },
];

export const CaptureModal: React.FC<CaptureModalProps> = ({
  theme,
  open,
  onBeforeStartCapture,
  onClose,
}) => {
  const {
    isCapturing,
    isTranscribing,
    micLevel,
    error,
    captureAnalysis,
    startCapture,
    stopCapture,
    resetCapture,
    setReferenceOptions,
  } = useMicCapture();

  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingMp3, setIsExportingMp3] = useState(false);
  const [exportPickerMode, setExportPickerMode] = useState<'midi' | 'mp3' | null>(
    null
  );
  const [selectedSf2Program, setSelectedSf2Program] = useState<number>(40); // Solo Violin Room
  const [sf2AllPresets, setSf2AllPresets] = useState<Sf2PresetOption[]>([]);
  const [isLoadingSf2List, setIsLoadingSf2List] = useState(false);

  // Metronome state
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [metronomeBpm, setMetronomeBpm] = useState(84);
  const [metronomeMeter, setMetronomeMeter] = useState<MeterSignature>('4/4');
  const [activeBeat, setActiveBeat] = useState<number>(-1);

  // Base Sruthi pitch & drone state
  const [selectedSruthiPc, setSelectedSruthiPc] = useState<number | null>(null);
  const [sruthiRegister, setSruthiRegister] = useState<'low' | 'mid'>('low');
  const [droneOn, setDroneOn] = useState(false);

  const guidanceRef = useRef<CaptureGuidanceAudio | null>(null);
  const swaraScrollRef = useRef<HTMLDivElement>(null);
  const onBeforeStartRef = useRef(onBeforeStartCapture);
  onBeforeStartRef.current = onBeforeStartCapture;

  const getGuidance = () => {
    if (!guidanceRef.current) {
      guidanceRef.current = new CaptureGuidanceAudio();
    }
    return guidanceRef.current;
  };

  const activeSruthiInfo =
    selectedSruthiPc !== null
      ? SRUTHI_TABLE.find((s) => s.pc === selectedSruthiPc) ?? SRUTHI_TABLE[0]
      : null;
  const activeSruthiHz = activeSruthiInfo
    ? sruthiRegister === 'low'
      ? Number((activeSruthiInfo.baseHz / 2).toFixed(2))
      : activeSruthiInfo.baseHz
    : null;

  // Push chosen Sruthi, Drone guard & Metronome reference directly into live analyzer
  useEffect(() => {
    setReferenceOptions({
      forcedTonicPc: selectedSruthiPc,
      forcedTonicHz: activeSruthiHz,
      forcedBpm: metronomeOn ? metronomeBpm : null,
      forcedTimeSignature: metronomeOn ? metronomeMeter : null,
      droneActive: droneOn,
      droneSaHz: droneOn ? activeSruthiHz : null,
      metronomeActive: metronomeOn,
    });
  }, [
    selectedSruthiPc,
    activeSruthiHz,
    metronomeOn,
    metronomeBpm,
    metronomeMeter,
    droneOn,
    setReferenceOptions,
  ]);

  // Preload all 128 Masterpiece.sf2 instrument presets cleanly when export picker opens
  useEffect(() => {
    if (!open || !exportPickerMode || sf2AllPresets.length > 0) return;
    let cancelled = false;
    setIsLoadingSf2List(true);
    void loadMasterpieceSf2()
      .then((bank) => {
        if (!cancelled) {
          setSf2AllPresets(listBank0Presets(bank));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSf2List(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, exportPickerMode, sf2AllPresets.length]);

  // Sync Metronome playback when open
  useEffect(() => {
    if (!open || !metronomeOn) {
      guidanceRef.current?.stopMetronome();
      setActiveBeat(-1);
      return;
    }
    onBeforeStartRef.current?.();
    getGuidance().startMetronome(metronomeBpm, metronomeMeter, (beat) => {
      setActiveBeat(beat);
    });
  }, [open, metronomeOn, metronomeBpm, metronomeMeter]);

  // Sync Sruthi drone playback when open
  useEffect(() => {
    if (!open || !droneOn || activeSruthiHz === null) {
      guidanceRef.current?.stopDrone();
      return;
    }
    onBeforeStartRef.current?.();
    getGuidance().startDrone(activeSruthiHz);
  }, [open, droneOn, activeSruthiHz]);

  // Stop mic, metronome & drone cleanly if modal closes
  useEffect(() => {
    if (!open) {
      if (isCapturing) stopCapture();
      if (metronomeOn) setMetronomeOn(false);
      if (droneOn) setDroneOn(false);
    }
  }, [open, isCapturing, metronomeOn, droneOn, stopCapture]);

  // Cleanup audio engine on unmount
  useEffect(() => {
    return () => {
      guidanceRef.current?.dispose();
      guidanceRef.current = null;
    };
  }, []);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const vocalNotationBars = captureAnalysis?.vocalNotationBars ?? [];
  const vocalNoteCount = captureAnalysis?.vocalNoteCount ?? 0;

  // Auto-scroll Swaras box as new sung lines arrive
  useEffect(() => {
    const el = swaraScrollRef.current;
    if (!open || !el) return;
    el.scrollTop = el.scrollHeight;
  }, [open, vocalNoteCount, vocalNotationBars.length]);

  if (!open) return null;

  const hasLiveSamples = Boolean(
    captureAnalysis && (captureAnalysis.sampleCount >= 24 || captureAnalysis.isCompleted)
  );
  const hasLiveTempo = Boolean(
    metronomeOn || (captureAnalysis && captureAnalysis.tempoBpm > 0)
  );

  const raagamTamil = hasLiveSamples
    ? captureAnalysis!.raagamTamil
    : isCapturing
    ? TA.ragam.detecting
    : '—';
  const raagamEnglish = hasLiveSamples ? captureAnalysis!.raagamEnglish : '';
  const arohanamRaw = hasLiveSamples ? captureAnalysis!.arohanam : undefined;
  const avarohanamRaw = hasLiveSamples ? captureAnalysis!.avarohanam : undefined;
  const arohanamTamil = arohanamRaw ? formatSwarasInTamil(arohanamRaw) : undefined;
  const avarohanamTamil = avarohanamRaw ? formatSwarasInTamil(avarohanamRaw) : undefined;

  const timeSignature = metronomeOn
    ? metronomeMeter
    : hasLiveTempo
    ? captureAnalysis!.timeSignature
    : isCapturing
    ? TA.ragam.detecting
    : '—';
  const taalamTamil = captureAnalysis?.taalamTamil || '';

  const sruthiKattai = activeSruthiInfo
    ? activeSruthiInfo.kattai
    : hasLiveSamples
    ? captureAnalysis!.sruthiKattai
    : isCapturing
    ? TA.ragam.detecting
    : '—';
  const sruthiNote = activeSruthiInfo
    ? activeSruthiInfo.note
    : hasLiveSamples
    ? captureAnalysis!.sruthiNote
    : '';
  const sruthiHz = activeSruthiHz
    ? Math.round(activeSruthiHz)
    : hasLiveSamples
    ? captureAnalysis!.sruthiHz
    : undefined;

  const tempoBpm = metronomeOn
    ? metronomeBpm
    : hasLiveTempo && captureAnalysis
    ? captureAnalysis.tempoBpm
    : 0;
  const tempoLabelTamil = captureAnalysis?.tempoLabelTamil || (isCapturing ? TA.ragam.detecting : '');

  const vocalActiveSwarasTamil = captureAnalysis?.vocalActiveSwarasTamil ?? [];
  const vocalNotes = captureAnalysis?.vocalNotes ?? [];
  const isVocalActive = Boolean(isCapturing && captureAnalysis?.isVocalActive);
  const currentVocalSwaraTamil = captureAnalysis?.currentVocalSwaraTamil ?? null;

  const canDownloadPng = Boolean(hasLiveSamples || vocalNotationBars.length > 0);
  const hasExportableVocalSwaras = vocalNotes.length > 0;
  const totalMeterBeats = getBeatsForMeter(metronomeMeter);

  const handleToggleMic = async () => {
    if (isCapturing) {
      stopCapture();
      return;
    }
    onBeforeStartCapture?.();
    await startCapture();
  };

  const handleToggleDrone = () => {
    if (droneOn) {
      setDroneOn(false);
      return;
    }
    if (selectedSruthiPc === null) {
      setSelectedSruthiPc(0); // Default 1 கட்டை (C) when enabling drone from Auto
    }
    setDroneOn(true);
  };

  const handleSelectSruthiChip = (pc: number | null) => {
    setSelectedSruthiPc(pc);
    if (pc === null && droneOn) {
      setDroneOn(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!canDownloadPng || isExportingPng) return;
    setIsExportingPng(true);
    try {
      await downloadCarnaticSwaraSheetPng({
        theme,
        song: MIC_VIRTUAL_SONG,
        raagamTamil,
        raagamEnglish,
        arohanam: arohanamRaw,
        avarohanam: avarohanamRaw,
        timeSignature,
        taalamTamil,
        sruthiKattai,
        sruthiNote,
        sruthiHz,
        tempoBpm,
        tempoLabelTamil,
        analysis: captureAnalysis,
      });
    } finally {
      setIsExportingPng(false);
    }
  };

  const resolveFallbackInstrumentId = (program: number): InstrumentSoundId => {
    if (program <= 7) return 'piano';
    if (program >= 72 && program <= 79) return 'flute';
    return 'violin';
  };

  const activeSf2Preset =
    sf2AllPresets.find((p) => p.program === selectedSf2Program) ??
    MASTERPIECE_SF2_FEATURED_PRESETS.find(
      (p) => p.program === selectedSf2Program
    ) ??
    MASTERPIECE_SF2_FEATURED_PRESETS[0];

  const handleDownloadMidi = () => {
    if (vocalNotes.length === 0) return;
    downloadSwarasMidi({
      songTitle: TA.capture.captureTitle,
      notes: vocalNotes,
      instrument: resolveFallbackInstrumentId(selectedSf2Program),
      tempoBpm,
      timeSignature,
      sf2Program: selectedSf2Program,
      sf2PresetName: activeSf2Preset.name,
    });
  };

  const handleDownloadRingtone = async () => {
    if (vocalNotes.length === 0 || isExportingMp3) return;
    setIsExportingMp3(true);
    try {
      await downloadSwarasRingtoneMp3({
        songTitle: TA.capture.captureTitle,
        notes: vocalNotes,
        instrument: resolveFallbackInstrumentId(selectedSf2Program),
        sf2Program: selectedSf2Program,
        sf2PresetName: activeSf2Preset.name,
      });
    } finally {
      setIsExportingMp3(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={TA.capture.headerTitle}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto isai-scroll rounded-3xl shadow-2xl flex flex-col"
        style={{
          backgroundColor: theme.surface,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (borderless) */}
        <div
          className="sticky top-0 z-10 px-4 pt-4 pb-2.5 flex items-center justify-between gap-2 backdrop-blur-md"
          style={{ backgroundColor: `${theme.surface}F2` }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${theme.accent}22`,
                color: theme.accent,
              }}
            >
              <Mic className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm sm:text-base font-bold truncate">
              {TA.capture.headerTitle}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80 shrink-0"
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.textMuted,
            }}
            aria-label={TA.pwa.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-4 pt-1 flex flex-col gap-2.5">
          {/* 1. Mic Start / Stop & Input Level Box */}
          <div
            className="rounded-2xl p-3 flex flex-col gap-2.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate">{TA.capture.subtitle}</div>
                <div
                  className="text-[11px] mt-0.5 truncate inline-flex items-center gap-1.5"
                  style={{
                    color:
                      isCapturing || isTranscribing
                        ? theme.accent
                        : theme.textMuted,
                  }}
                >
                  {isTranscribing && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                  <span>
                    {isTranscribing
                      ? TA.capture.analyzingStudioStatus
                      : isCapturing
                      ? TA.capture.listeningStatus
                      : vocalNotes.length > 0
                      ? TA.capture.stoppedStatus
                      : TA.capture.readyStatus}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {vocalNotes.length > 0 && !isCapturing && !isTranscribing && (
                  <button
                    type="button"
                    onClick={resetCapture}
                    title={TA.capture.resetBtn}
                    aria-label={TA.capture.resetBtn}
                    className="w-8 h-8 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80"
                    style={{
                      backgroundColor: theme.surface,
                      color: theme.textMuted,
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={isTranscribing}
                  onClick={() => void handleToggleMic()}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{
                    backgroundColor: isCapturing ? '#dc2626' : theme.accent,
                    color: isCapturing ? '#ffffff' : theme.accentText,
                  }}
                >
                  {isCapturing ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>{TA.capture.stopBtn}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      <span>{TA.capture.startBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="text-[10.5px] font-medium shrink-0"
                style={{ color: theme.textMuted }}
              >
                {TA.capture.micLevelLabel}
              </span>
              <div
                className="flex-1 h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: theme.surface }}
              >
                <div
                  className="h-full rounded-full transition-all duration-75"
                  style={{
                    width: `${Math.max(isCapturing ? 4 : 0, micLevel)}%`,
                    backgroundColor: theme.accent,
                  }}
                />
              </div>
            </div>

            {error && (
              <div
                className="rounded-xl px-3 py-2 text-[11px] font-medium"
                style={{
                  backgroundColor: 'rgba(220, 38, 38, 0.14)',
                  color: '#ef4444',
                }}
              >
                {error}
              </div>
            )}
          </div>

          {/* 2. Metronome with Time Signature & Tempo */}
          <div
            className="rounded-2xl p-3 flex flex-col gap-2.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                {TA.capture.metronomeTitle}
              </span>

              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalMeterBeats }).map((_, idx) => {
                  const isCurrent = metronomeOn && activeBeat === idx;
                  return (
                    <span
                      key={idx}
                      className="w-2.5 h-2.5 rounded-full transition-transform duration-75"
                      style={{
                        backgroundColor: isCurrent
                          ? theme.accent
                          : `${theme.textMuted}40`,
                        transform: isCurrent
                          ? idx === 0
                            ? 'scale(1.35)'
                            : 'scale(1.15)'
                          : 'scale(1)',
                      }}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setMetronomeOn((prev) => !prev)}
                className="px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: metronomeOn ? theme.accent : theme.surface,
                  color: metronomeOn ? theme.accentText : theme.textPrimary,
                }}
              >
                {metronomeOn ? TA.capture.metronomeOff : TA.capture.metronomeOn}
              </button>
            </div>

            {/* Meter Signature selector */}
            <div className="flex flex-wrap gap-1.5">
              {METER_OPTIONS.map((m) => {
                const selected = metronomeMeter === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetronomeMeter(m.id)}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: selected ? theme.accent : theme.surface,
                      color: selected ? theme.accentText : theme.textMuted,
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* BPM stepper */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px]" style={{ color: theme.textMuted }}>
                {TA.ragam.tempoLabel}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMetronomeBpm((b) => Math.max(55, b - 4))}
                  className="w-7 h-7 rounded-xl inline-flex items-center justify-center cursor-pointer"
                  style={{ backgroundColor: theme.surface, color: theme.textPrimary }}
                  aria-label="Decrease BPM"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span
                  className="min-w-[82px] text-center text-xs font-bold font-mono-num"
                  style={{ color: theme.accent }}
                >
                  {metronomeBpm} {TA.ragam.bpmUnit}
                </span>
                <button
                  type="button"
                  onClick={() => setMetronomeBpm((b) => Math.min(170, b + 4))}
                  className="w-7 h-7 rounded-xl inline-flex items-center justify-center cursor-pointer"
                  style={{ backgroundColor: theme.surface, color: theme.textPrimary }}
                  aria-label="Increase BPM"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* 3. Base Sruthi Pitch Reference & Drone */}
          <div
            className="rounded-2xl p-3 flex flex-col gap-2"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                {TA.capture.sruthiDroneTitle}
              </span>

              <div className="flex items-center gap-1.5">
                <div
                  className="rounded-xl p-0.5 flex items-center gap-0.5"
                  style={{ backgroundColor: theme.surface }}
                >
                  {(
                    [
                      { id: 'low', label: TA.capture.sruthiLow },
                      { id: 'mid', label: TA.capture.sruthiMid },
                    ] as const
                  ).map((reg) => {
                    const active = sruthiRegister === reg.id;
                    return (
                      <button
                        key={reg.id}
                        type="button"
                        onClick={() => setSruthiRegister(reg.id)}
                        className="px-2 py-0.5 rounded-lg text-[10.5px] font-semibold cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? theme.accent : 'transparent',
                          color: active ? theme.accentText : theme.textMuted,
                        }}
                      >
                        {reg.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleToggleDrone}
                  title={TA.capture.sruthiDroneTitle}
                  aria-label={TA.capture.sruthiDroneTitle}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: droneOn ? theme.accent : theme.surface,
                    color: droneOn ? theme.accentText : theme.textPrimary,
                  }}
                >
                  {droneOn ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>{droneOn ? TA.capture.metronomeOff : TA.capture.metronomeOn}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectSruthiChip(null)}
                className="px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    selectedSruthiPc === null ? theme.accent : theme.surface,
                  color:
                    selectedSruthiPc === null ? theme.accentText : theme.textMuted,
                }}
              >
                {TA.capture.sruthiAuto}
              </button>

              {SRUTHI_TABLE.map((item) => {
                const selected = selectedSruthiPc === item.pc;
                return (
                  <button
                    key={item.pc}
                    type="button"
                    onClick={() => handleSelectSruthiChip(item.pc)}
                    className="px-2 py-1 rounded-xl text-[10.5px] font-semibold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: selected ? theme.accent : theme.surface,
                      color: selected ? theme.accentText : theme.textPrimary,
                    }}
                  >
                    {item.kattai}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Stacked Analysis Result Cards (Pure Tamil, Borderless) */}
          <div className="flex flex-col gap-2.5">
            {/* Raagam */}
            <div
              className="rounded-2xl p-3 flex flex-col gap-1"
              style={{ backgroundColor: theme.surfaceElevated }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {TA.ragam.raagamLabel}
                </span>
                {isCapturing && !hasLiveSamples && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: theme.accent }} />
                )}
              </div>
              <div className="text-base font-bold leading-snug">{raagamTamil}</div>
              {arohanamTamil && (
                <div
                  className="text-[11px] leading-snug pt-0.5 flex flex-col gap-0.5"
                  style={{ color: theme.accent }}
                >
                  <span>↑ {arohanamTamil}</span>
                  {avarohanamTamil && <span>↓ {avarohanamTamil}</span>}
                </div>
              )}
            </div>

            {/* Time Signature */}
            <div
              className="rounded-2xl p-3 flex items-center justify-between gap-3"
              style={{ backgroundColor: theme.surfaceElevated }}
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {TA.ragam.timeSignatureLabel}
                </span>
                {taalamTamil && (
                  <span className="text-sm font-bold">{taalamTamil}</span>
                )}
              </div>
              <span
                className="text-lg font-bold font-mono-num shrink-0"
                style={{ color: theme.accent }}
              >
                {timeSignature}
              </span>
            </div>

            {/* Sruthi */}
            <div
              className="rounded-2xl p-3 flex items-center justify-between gap-3"
              style={{ backgroundColor: theme.surfaceElevated }}
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {TA.ragam.sruthiLabel}
                </span>
                <span className="text-sm font-bold">{sruthiKattai}</span>
              </div>
              {sruthiHz && (
                <span
                  className="text-xs font-semibold font-mono-num shrink-0"
                  style={{ color: theme.accent }}
                >
                  ~{sruthiHz} {TA.ragam.hzUnit}
                </span>
              )}
            </div>

            {/* Tempo */}
            <div
              className="rounded-2xl p-3 flex items-center justify-between gap-3"
              style={{ backgroundColor: theme.surfaceElevated }}
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {TA.ragam.tempoLabel}
                </span>
                {tempoLabelTamil && (
                  <span className="text-sm font-bold">{tempoLabelTamil}</span>
                )}
              </div>
              <span
                className="text-base font-bold font-mono-num shrink-0"
                style={{ color: theme.accent }}
              >
                {tempoBpm > 0
                  ? `${tempoBpm} ${TA.ragam.bpmUnit}`
                  : isCapturing
                  ? TA.ragam.detecting
                  : '—'}
              </span>
            </div>

            {/* 5. Captured Vocal Swaras with Speed Brackets & Gamaka Symbols */}
            <div
              className="rounded-2xl p-3 flex flex-col gap-2"
              style={{ backgroundColor: theme.surfaceElevated }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {TA.ragam.swarasLabel}
                </span>

                {isVocalActive && currentVocalSwaraTamil ? (
                  <span
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                    style={{
                      backgroundColor: `${theme.accent}24`,
                      color: theme.accent,
                    }}
                  >
                    {TA.ragam.vocalNow}: {currentVocalSwaraTamil}
                  </span>
                ) : vocalActiveSwarasTamil.length > 0 ? (
                  <span
                    className="text-[11px] font-semibold truncate"
                    style={{ color: theme.accent }}
                  >
                    {vocalActiveSwarasTamil.join(' ')}
                  </span>
                ) : null}
              </div>

              {vocalNotationBars.length > 0 ? (
                <div
                  ref={swaraScrollRef}
                  className="rounded-xl px-2.5 py-2 max-h-[144px] overflow-y-auto isai-scroll text-xs leading-[22px]"
                  style={{ backgroundColor: theme.surface }}
                >
                  <div className="flex flex-wrap gap-x-2 gap-y-1">
                    {vocalNotationBars.map((bar, barIdx) => (
                      <span key={barIdx} className="inline-flex flex-wrap items-center gap-1">
                        <span style={{ color: theme.textMuted }}>|</span>
                        {bar.tokens.map((tok, tIdx) => {
                          const text = formatCarnaticTokenText(tok, 'ta');
                          const isSep =
                            tok.swaraTamil === ',' ||
                            tok.swaraTamil === ';' ||
                            tok.swaraTamil === '–' ||
                            tok.swaraTamil === '[' ||
                            tok.swaraTamil === ']';
                          return (
                            <span
                              key={tIdx}
                              className="font-semibold"
                              style={{
                                color: isSep
                                  ? tok.swaraTamil === '[' || tok.swaraTamil === ']'
                                    ? theme.accent
                                    : theme.textMuted
                                  : theme.textPrimary,
                              }}
                            >
                              {text}
                            </span>
                          );
                        })}
                      </span>
                    ))}
                    <span style={{ color: theme.accent }}>||</span>
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-xl px-3 py-3 text-[11.5px] text-center"
                  style={{
                    backgroundColor: theme.surface,
                    color: theme.textMuted,
                  }}
                >
                  {isCapturing
                    ? TA.capture.waitingForVoice
                    : TA.capture.noVoiceNotesYet}
                </div>
              )}

              <p
                className="text-[10px] leading-relaxed"
                style={{ color: theme.textMuted }}
              >
                {TA.capture.gamakaLegend}
              </p>
            </div>
          </div>

          {/* 5. Action Buttons: Download PNG, icon-only Instrument MIDI, icon-only Ringtone MP3 & Close */}
          <div className="flex flex-col gap-2 pt-0.5">
            <button
              type="button"
              disabled={!canDownloadPng || isExportingPng}
              onClick={() => void handleDownloadPng()}
              className="w-full py-2.5 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentText,
              }}
            >
              {isExportingPng ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{TA.ragam.downloadPng}</span>
            </button>

            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                disabled={!hasExportableVocalSwaras}
                onClick={() =>
                  setExportPickerMode((prev) => (prev === 'midi' ? null : 'midi'))
                }
                title={TA.ragam.instrumentBtn}
                aria-label={TA.ragam.instrumentBtn}
                className="py-2.5 px-2 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor:
                    exportPickerMode === 'midi'
                      ? `${theme.accent}24`
                      : theme.surfaceElevated,
                  color:
                    exportPickerMode === 'midi' ? theme.accent : theme.textPrimary,
                }}
              >
                <Music className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                disabled={!hasExportableVocalSwaras || isExportingMp3}
                onClick={() =>
                  setExportPickerMode((prev) => (prev === 'mp3' ? null : 'mp3'))
                }
                title={TA.ragam.ringtoneBtn}
                aria-label={TA.ragam.ringtoneBtn}
                className="py-2.5 px-2 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor:
                    exportPickerMode === 'mp3'
                      ? `${theme.accent}24`
                      : theme.surfaceElevated,
                  color:
                    exportPickerMode === 'mp3' ? theme.accent : theme.textPrimary,
                }}
              >
                {isExportingMp3 ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Bell className="w-4 h-4 shrink-0" />
                )}
              </button>

              <button
                type="button"
                disabled={
                  (!hasExportableVocalSwaras && !canDownloadPng) ||
                  isCapturing ||
                  isTranscribing
                }
                onClick={() => {
                  setExportPickerMode(null);
                  resetCapture();
                }}
                title={TA.ragam.clearSwarasBtn}
                aria-label={TA.ragam.clearSwarasBtn}
                className="py-2.5 px-2 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textPrimary,
                }}
              >
                <Trash2 className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-2 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textPrimary,
                }}
              >
                {TA.pwa.close}
              </button>
            </div>

            {exportPickerMode && (
              <div
                className="rounded-2xl p-3 flex flex-col gap-2.5"
                style={{ backgroundColor: theme.surfaceElevated }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                    {TA.ragam.chooseInstrument}
                  </span>
                  {isLoadingSf2List && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: theme.accent }} />
                  )}
                </div>

                {/* Featured Masterpiece.sf2 Instrument Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {MASTERPIECE_SF2_FEATURED_PRESETS.slice(0, 9).map((preset) => {
                    const active = selectedSf2Program === preset.program;
                    return (
                      <button
                        key={preset.program}
                        type="button"
                        onClick={() => setSelectedSf2Program(preset.program)}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? theme.accent : theme.surface,
                          color: active ? theme.accentText : theme.textPrimary,
                        }}
                      >
                        {preset.tamilHint ? `${preset.tamilHint} · ${preset.name}` : preset.name}
                      </button>
                    );
                  })}
                </div>

                {/* Full 128-Instrument Masterpiece.sf2 Dropdown */}
                {sf2AllPresets.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[10.5px]" style={{ color: theme.textMuted }}>
                      {TA.ragam.sf2AllInstruments}
                    </span>
                    <select
                      value={selectedSf2Program}
                      onChange={(e) => setSelectedSf2Program(Number(e.target.value))}
                      className="w-full rounded-xl px-2.5 py-2 text-xs font-medium cursor-pointer outline-none"
                      style={{
                        backgroundColor: theme.surface,
                        color: theme.textPrimary,
                      }}
                    >
                      {sf2AllPresets.map((preset) => (
                        <option key={preset.program} value={preset.program}>
                          {String(preset.program + 1).padStart(3, '0')} · {preset.name}
                          {preset.tamilHint ? ` (${preset.tamilHint})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {exportPickerMode === 'midi' ? (
                  <button
                    type="button"
                    disabled={!hasExportableVocalSwaras}
                    onClick={() => handleDownloadMidi()}
                    className="w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentText,
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{TA.ragam.downloadMidi}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!hasExportableVocalSwaras || isExportingMp3}
                    onClick={() => void handleDownloadRingtone()}
                    className="w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentText,
                    }}
                  >
                    {isExportingMp3 ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isExportingMp3 ? TA.ragam.exportingRingtone : TA.ragam.downloadMp3}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
