import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Download,
  Loader2,
  Mic,
  Music,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { useMicCapture } from '../hooks/useMicCapture';
import { InstrumentSoundId, Song, ThemeDefinition } from '../types/music';
import { downloadCarnaticSwaraSheetPng } from '../utils/carnaticPngExport';
import { formatSwarasInTamil } from '../utils/ragamKnowledge';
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

export const CaptureModal: React.FC<CaptureModalProps> = ({
  theme,
  open,
  onBeforeStartCapture,
  onClose,
}) => {
  const {
    isCapturing,
    micLevel,
    error,
    captureAnalysis,
    startCapture,
    stopCapture,
    resetCapture,
  } = useMicCapture();

  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingMp3, setIsExportingMp3] = useState(false);
  const [showInstrumentPicker, setShowInstrumentPicker] = useState(false);
  const [selectedInstrument, setSelectedInstrument] =
    useState<InstrumentSoundId>('violin');
  const swaraScrollRef = useRef<HTMLDivElement>(null);

  const vocalNotationBars = captureAnalysis?.vocalNotationBars ?? [];
  const vocalNoteCount = captureAnalysis?.vocalNoteCount ?? 0;

  // Stop active microphone stream if modal closes
  useEffect(() => {
    if (!open && isCapturing) {
      stopCapture();
    }
  }, [open, isCapturing, stopCapture]);

  // Escape key closes the modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
  const hasLiveTempo = Boolean(captureAnalysis && captureAnalysis.tempoBpm > 0);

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

  const timeSignature = hasLiveTempo
    ? captureAnalysis!.timeSignature
    : isCapturing
    ? TA.ragam.detecting
    : '—';
  const taalamTamil = hasLiveTempo ? captureAnalysis!.taalamTamil : '';

  const sruthiKattai = hasLiveSamples
    ? captureAnalysis!.sruthiKattai
    : isCapturing
    ? TA.ragam.detecting
    : '—';
  const sruthiNote = hasLiveSamples ? captureAnalysis!.sruthiNote : '';
  const sruthiHz = hasLiveSamples ? captureAnalysis!.sruthiHz : undefined;

  const tempoBpm = hasLiveTempo ? captureAnalysis!.tempoBpm : 0;
  const tempoLabelTamil = hasLiveTempo
    ? captureAnalysis!.tempoLabelTamil
    : isCapturing
    ? TA.ragam.detecting
    : '';

  const vocalActiveSwarasTamil = captureAnalysis?.vocalActiveSwarasTamil ?? [];
  const vocalNotes = captureAnalysis?.vocalNotes ?? [];
  const isVocalActive = Boolean(isCapturing && captureAnalysis?.isVocalActive);
  const currentVocalSwaraTamil = captureAnalysis?.currentVocalSwaraTamil ?? null;

  const canDownloadPng = Boolean(hasLiveSamples || vocalNotationBars.length > 0);
  const hasExportableVocalSwaras = vocalNotes.length > 0;

  const handleToggleMic = async () => {
    if (isCapturing) {
      stopCapture();
      return;
    }
    onBeforeStartCapture?.();
    await startCapture();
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

  const handleDownloadMidi = (inst: InstrumentSoundId = selectedInstrument) => {
    if (vocalNotes.length === 0) return;
    downloadSwarasMidi({
      songTitle: TA.capture.captureTitle,
      notes: vocalNotes,
      instrument: inst,
      tempoBpm,
      timeSignature,
    });
  };

  const handleDownloadRingtone = async () => {
    if (vocalNotes.length === 0 || isExportingMp3) return;
    setIsExportingMp3(true);
    try {
      await downloadSwarasRingtoneMp3({
        songTitle: TA.capture.captureTitle,
        notes: vocalNotes,
        instrument: selectedInstrument,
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
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold truncate">
                {TA.capture.headerTitle}
              </h3>
            </div>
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
          {/* Mic Start / Stop & Input Level Box */}
          <div
            className="rounded-2xl p-3 flex flex-col gap-2.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold truncate">{TA.capture.subtitle}</div>
                <div
                  className="text-[11px] mt-0.5 truncate"
                  style={{ color: isCapturing ? theme.accent : theme.textMuted }}
                >
                  {isCapturing
                    ? TA.capture.listeningStatus
                    : vocalNotes.length > 0
                    ? TA.capture.stoppedStatus
                    : TA.capture.readyStatus}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {vocalNotes.length > 0 && !isCapturing && (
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
                  onClick={() => void handleToggleMic()}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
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

            {/* Voice input level bar */}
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

          {/* Stacked Top-to-Bottom Borderless Rounded Boxes (Pure Tamil) */}
          <div className="flex flex-col gap-2.5">
            {/* 1. Raagam */}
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

            {/* 2. Time Signature */}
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

            {/* 3. Sruthi */}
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

            {/* 4. Tempo */}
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

            {/* 5. Captured Vocal Swaras (5-line auto-scrolling box) */}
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
                      <span key={barIdx} className="inline-flex items-center gap-1">
                        <span style={{ color: theme.textMuted }}>|</span>
                        {bar.tokens.map((tok, tIdx) => (
                          <span
                            key={tIdx}
                            className="font-semibold"
                            style={{
                              color:
                                tok.swaraTamil === ',' ||
                                tok.swaraTamil === ';' ||
                                tok.swaraTamil === '–'
                                  ? theme.textMuted
                                  : theme.textPrimary,
                            }}
                          >
                            {tok.swaraTamil}
                            {tok.octave === 1 ? '˙' : tok.octave === -1 ? '.' : ''}
                          </span>
                        ))}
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
            </div>
          </div>

          {/* Action Buttons: Download Swaras PNG, icon-only Instrument MIDI, icon-only Ringtone MP3 & Close */}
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

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!hasExportableVocalSwaras}
                onClick={() => setShowInstrumentPicker((prev) => !prev)}
                title={TA.ragam.instrumentBtn}
                aria-label={TA.ragam.instrumentBtn}
                className="py-2.5 px-2 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: showInstrumentPicker
                    ? `${theme.accent}24`
                    : theme.surfaceElevated,
                  color: showInstrumentPicker ? theme.accent : theme.textPrimary,
                }}
              >
                <Music className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                disabled={!hasExportableVocalSwaras || isExportingMp3}
                onClick={() => void handleDownloadRingtone()}
                title={TA.ragam.ringtoneBtn}
                aria-label={TA.ragam.ringtoneBtn}
                className="py-2.5 px-2 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  color: theme.textPrimary,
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

            {showInstrumentPicker && (
              <div
                className="rounded-2xl p-3 flex flex-col gap-2.5"
                style={{ backgroundColor: theme.surfaceElevated }}
              >
                <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                  {TA.ragam.chooseInstrument}
                </span>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'violin', label: TA.ragam.violinLabel },
                      { id: 'piano', label: TA.ragam.pianoLabel },
                      { id: 'flute', label: TA.ragam.fluteLabel },
                    ] as const
                  ).map((inst) => {
                    const active = selectedInstrument === inst.id;
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() => setSelectedInstrument(inst.id)}
                        className="py-2 px-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors truncate"
                        style={{
                          backgroundColor: active ? theme.accent : theme.surface,
                          color: active ? theme.accentText : theme.textPrimary,
                        }}
                      >
                        {inst.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={!hasExportableVocalSwaras}
                  onClick={() => handleDownloadMidi(selectedInstrument)}
                  className="w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentText,
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{TA.ragam.downloadMidi}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
