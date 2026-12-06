import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  Loader2,
  Music,
  Music2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { fetchSongRagamInsight, RagamAiInsight } from '../services/ragamApi';
import {
  InstrumentSoundId,
  Song,
  SongRagamAnalysis,
  ThemeDefinition,
} from '../types/music';
import { downloadCarnaticSwaraSheetPng } from '../utils/carnaticPngExport';
import {
  findCuratedSongRagam,
  formatSwarasInTamil,
  isMedleyOrGenericTrack,
} from '../utils/ragamKnowledge';
import {
  downloadSwarasMidi,
  downloadSwarasRingtoneMp3,
} from '../utils/swaraAudioExport';
import { formatSongTitle } from '../utils/tamilMetadata';

interface RagamInfoModalProps {
  theme: ThemeDefinition;
  open: boolean;
  currentSong: Song | null;
  isPlaying: boolean;
  musicAnalysis: SongRagamAnalysis | null;
  completedAnalysis: { song: Song; analysis: SongRagamAnalysis } | null;
  onTogglePlayPause: () => void;
  onClose: () => void;
}

export const RagamInfoModal: React.FC<RagamInfoModalProps> = ({
  theme,
  open,
  currentSong,
  isPlaying,
  musicAnalysis,
  completedAnalysis,
  onTogglePlayPause,
  onClose,
}) => {
  const [aiInsight, setAiInsight] = useState<RagamAiInsight | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [viewMode, setViewMode] = useState<'current' | 'completed'>('current');
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingMp3, setIsExportingMp3] = useState(false);
  const [showInstrumentPicker, setShowInstrumentPicker] = useState(false);
  const [selectedInstrument, setSelectedInstrument] =
    useState<InstrumentSoundId>('violin');
  const swaraScrollRef = useRef<HTMLDivElement>(null);

  const hasSeparateCompleted = Boolean(
    completedAnalysis && (!currentSong || completedAnalysis.song.id !== currentSong.id)
  );

  useEffect(() => {
    if (!hasSeparateCompleted) {
      setViewMode('current');
    }
  }, [hasSeparateCompleted]);

  const activeSong =
    viewMode === 'completed' && completedAnalysis ? completedAnalysis.song : currentSong;
  const activeAnalysis =
    viewMode === 'completed' && completedAnalysis
      ? completedAnalysis.analysis
      : musicAnalysis;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !activeSong) {
      setAiInsight(null);
      setIsLoadingAi(false);
      return;
    }

    let cancelled = false;
    setAiInsight(null);

    if (
      isMedleyOrGenericTrack(activeSong.title, activeSong.fileName) ||
      findCuratedSongRagam(activeSong.title, activeSong.fileName)
    ) {
      setIsLoadingAi(false);
      return;
    }

    setIsLoadingAi(true);
    void fetchSongRagamInsight(activeSong)
      .then((res) => {
        if (!cancelled) {
          setAiInsight(res);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingAi(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeSong]);

  const vocalNotationBars = activeAnalysis?.vocalNotationBars ?? [];
  const vocalNoteCount = activeAnalysis?.vocalNoteCount ?? 0;

  // Auto-scroll Swaras box to show newly generated lines at bottom while older lines move up
  useEffect(() => {
    const el = swaraScrollRef.current;
    if (!open || !el || viewMode !== 'current') return;
    el.scrollTop = el.scrollHeight;
  }, [open, viewMode, vocalNoteCount, vocalNotationBars.length]);

  if (!open) return null;

  const displayTitle = activeSong ? formatSongTitle(activeSong.title) : '';
  const curatedRagam = activeSong
    ? findCuratedSongRagam(activeSong.title, activeSong.fileName)
    : null;
  const isCompletedView = Boolean(
    activeAnalysis?.isCompleted || (viewMode === 'completed' && completedAnalysis)
  );
  const hasLiveSamples = Boolean(
    activeAnalysis && (activeAnalysis.sampleCount >= 40 || activeAnalysis.isCompleted)
  );
  const hasLiveTempo = Boolean(activeAnalysis && activeAnalysis.tempoBpm > 0);

  const raagamTamil =
    curatedRagam?.raagamTamil ||
    aiInsight?.raagamTamil ||
    (hasLiveSamples
      ? activeAnalysis!.raagamTamil
      : isPlaying || isLoadingAi
      ? TA.ragam.detecting
      : '—');
  const raagamEnglish =
    curatedRagam?.raagamEnglish ||
    aiInsight?.raagamEnglish ||
    (hasLiveSamples ? activeAnalysis!.raagamEnglish : '');
  const arohanamRaw =
    curatedRagam?.arohanam ||
    aiInsight?.arohanam ||
    (hasLiveSamples ? activeAnalysis!.arohanam : undefined);
  const avarohanamRaw =
    curatedRagam?.avarohanam ||
    aiInsight?.avarohanam ||
    (hasLiveSamples ? activeAnalysis!.avarohanam : undefined);

  const arohanamTamil = arohanamRaw ? formatSwarasInTamil(arohanamRaw) : undefined;
  const avarohanamTamil = avarohanamRaw ? formatSwarasInTamil(avarohanamRaw) : undefined;

  const timeSignature = hasLiveTempo
    ? activeAnalysis!.timeSignature
    : aiInsight?.timeSignature || (isPlaying ? TA.ragam.detecting : '—');
  const taalamTamil = hasLiveTempo
    ? activeAnalysis!.taalamTamil
    : aiInsight?.taalamTamil || '';

  const sruthiKattai = hasLiveSamples
    ? activeAnalysis!.sruthiKattai
    : aiInsight?.sruthiKattai || (isPlaying ? TA.ragam.detecting : '—');
  const sruthiNote = hasLiveSamples
    ? activeAnalysis!.sruthiNote
    : aiInsight?.sruthiNote || '';
  const sruthiHz = hasLiveSamples ? activeAnalysis!.sruthiHz : undefined;

  const tempoBpm = hasLiveTempo ? activeAnalysis!.tempoBpm : aiInsight?.tempoBpm || 0;
  const tempoLabelTamil = hasLiveTempo
    ? activeAnalysis!.tempoLabelTamil
    : isPlaying
    ? TA.ragam.detecting
    : '';

  const vocalActiveSwarasTamil = activeAnalysis?.vocalActiveSwarasTamil ?? [];
  const vocalNotes = activeAnalysis?.vocalNotes ?? [];
  const isVocalActive = Boolean(viewMode === 'current' && activeAnalysis?.isVocalActive);
  const currentVocalSwaraTamil = activeAnalysis?.currentVocalSwaraTamil ?? null;
  const canDownloadPng = Boolean(
    activeSong && (hasLiveSamples || vocalNotationBars.length > 0 || curatedRagam || aiInsight)
  );
  const hasExportableVocalSwaras = Boolean(activeSong && vocalNotes.length > 0);

  const handleDownloadPng = async () => {
    if (!activeSong || isExportingPng) return;
    setIsExportingPng(true);
    try {
      await downloadCarnaticSwaraSheetPng({
        theme,
        song: activeSong,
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
        analysis: activeAnalysis,
      });
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleDownloadMidi = (inst: InstrumentSoundId = selectedInstrument) => {
    if (!activeSong || vocalNotes.length === 0) return;
    downloadSwarasMidi({
      songTitle: activeSong.title,
      notes: vocalNotes,
      instrument: inst,
      tempoBpm,
      timeSignature,
    });
  };

  const handleDownloadRingtone = async () => {
    if (!activeSong || vocalNotes.length === 0 || isExportingMp3) return;
    setIsExportingMp3(true);
    try {
      await downloadSwarasRingtoneMp3({
        songTitle: activeSong.title,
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
      aria-label={TA.ragam.headerTitle}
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
        {/* Simple Header (no outline) */}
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
              <Music2 className="w-4 h-4" />
            </div>
            <h3 className="font-display text-sm sm:text-base font-bold truncate">
              {TA.ragam.headerTitle}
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

        {!activeSong ? (
          <div className="py-10 px-5 flex flex-col items-center justify-center text-center gap-3">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{
                backgroundColor: theme.surfaceElevated,
                color: theme.accent,
              }}
            >
              <Music2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold">{TA.ragam.noSongTitle}</p>
            <p className="text-xs max-w-xs leading-relaxed" style={{ color: theme.textMuted }}>
              {TA.ragam.noSongSub}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-1 px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentText,
              }}
            >
              {TA.pwa.close}
            </button>
          </div>
        ) : (
          <div className="px-4 pb-4 pt-1 flex flex-col gap-2.5">
            {/* Switcher if a previous song just completed while next started */}
            {hasSeparateCompleted && completedAnalysis && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode('current')}
                  className="py-1.5 px-2.5 rounded-xl text-[11px] font-semibold cursor-pointer truncate"
                  style={{
                    backgroundColor:
                      viewMode === 'current' ? theme.accent : theme.surfaceElevated,
                    color: viewMode === 'current' ? theme.accentText : theme.textMuted,
                  }}
                >
                  {TA.ragam.playingNow}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('completed')}
                  className="py-1.5 px-2.5 rounded-xl text-[11px] font-semibold cursor-pointer truncate"
                  style={{
                    backgroundColor:
                      viewMode === 'completed' ? theme.accent : theme.surfaceElevated,
                    color: viewMode === 'completed' ? theme.accentText : theme.textMuted,
                  }}
                >
                  {TA.ragam.viewCompletedSheet}
                </button>
              </div>
            )}

            {/* Song Row (borderless rounded box) */}
            <div
              className="flex items-center gap-3 rounded-2xl p-3"
              style={{ backgroundColor: theme.surfaceElevated }}
            >
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 cursor-pointer"
                aria-label={displayTitle}
              >
                <img
                  src={activeSong.coverArt}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                  {viewMode === 'current' && isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" style={{ color: theme.accent }} />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5 text-white" />
                  )}
                </div>
              </button>

              <div className="min-w-0 flex-1">
                <h4 className="text-[13.5px] font-bold truncate">{displayTitle}</h4>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px]">
                  {isCompletedView ? (
                    <span
                      className="inline-flex items-center gap-1 font-semibold"
                      style={{ color: theme.accent }}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{TA.ragam.songCompletedReady}</span>
                    </span>
                  ) : (
                    <span style={{ color: isPlaying ? theme.accent : theme.textMuted }}>
                      {isPlaying ? TA.ragam.playingNow : TA.ragam.pausedNow}
                    </span>
                  )}
                </div>
              </div>

              {viewMode === 'current' && (
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentText,
                  }}
                >
                  {isPlaying ? TA.ragam.pauseBtn : TA.ragam.playBtn}
                </button>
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
                  {(isLoadingAi || (isPlaying && !hasLiveSamples && viewMode === 'current')) && (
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
                    : isPlaying && viewMode === 'current'
                    ? TA.ragam.detecting
                    : '—'}
                </span>
              </div>

              {/* 5. Vocal-Only Captured Swaras Box (pure Tamil, borderless rounded rectangle) */}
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
                                  tok.swaraTamil === ',' || tok.swaraTamil === ';'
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
                    {isPlaying && viewMode === 'current'
                      ? TA.ragam.waitingForVocal
                      : TA.ragam.noVocalNotesYet}
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons: Download Swaras PNG, Instrument MIDI, Ringtone MP3 & Close */}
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
                  className="py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: showInstrumentPicker
                      ? `${theme.accent}24`
                      : theme.surfaceElevated,
                    color: showInstrumentPicker ? theme.accent : theme.textPrimary,
                  }}
                >
                  <Music className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{TA.ragam.instrumentBtn}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasExportableVocalSwaras || isExportingMp3}
                  onClick={() => void handleDownloadRingtone()}
                  className="py-2.5 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: theme.surfaceElevated,
                    color: theme.textPrimary,
                  }}
                >
                  {isExportingMp3 ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {isExportingMp3 ? TA.ragam.exportingRingtone : TA.ragam.ringtoneBtn}
                  </span>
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
        )}
      </div>
    </div>
  );
};
