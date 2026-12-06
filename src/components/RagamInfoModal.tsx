import React, { useEffect, useState } from 'react';
import { Loader2, Music2, Pause, Play, X } from 'lucide-react';
import { TA } from '../constants/i18n';
import { fetchSongRagamInsight, RagamAiInsight } from '../services/ragamApi';
import { Song, SongRagamAnalysis, ThemeDefinition } from '../types/music';
import {
  findCuratedSongRagam,
  formatSwarasInTamil,
  isMedleyOrGenericTrack,
} from '../utils/ragamKnowledge';
import { formatSongTitle } from '../utils/tamilMetadata';

interface RagamInfoModalProps {
  theme: ThemeDefinition;
  open: boolean;
  currentSong: Song | null;
  isPlaying: boolean;
  musicAnalysis: SongRagamAnalysis | null;
  onTogglePlayPause: () => void;
  onClose: () => void;
}

export const RagamInfoModal: React.FC<RagamInfoModalProps> = ({
  theme,
  open,
  currentSong,
  isPlaying,
  musicAnalysis,
  onTogglePlayPause,
  onClose,
}) => {
  const [aiInsight, setAiInsight] = useState<RagamAiInsight | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !currentSong) {
      setAiInsight(null);
      setIsLoadingAi(false);
      return;
    }

    let cancelled = false;
    setAiInsight(null);

    if (
      isMedleyOrGenericTrack(currentSong.title, currentSong.fileName) ||
      findCuratedSongRagam(currentSong.title, currentSong.fileName)
    ) {
      setIsLoadingAi(false);
      return;
    }

    setIsLoadingAi(true);
    void fetchSongRagamInsight(currentSong)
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
  }, [open, currentSong]);

  if (!open) return null;

  const displayTitle = currentSong ? formatSongTitle(currentSong.title) : '';
  const curatedRagam = currentSong
    ? findCuratedSongRagam(currentSong.title, currentSong.fileName)
    : null;
  const hasLiveSamples = Boolean(
    musicAnalysis && (musicAnalysis.sampleCount >= 40 || musicAnalysis.isCompleted)
  );
  const hasLiveTempo = Boolean(musicAnalysis && musicAnalysis.tempoBpm > 0);

  const raagamTamil =
    curatedRagam?.raagamTamil ||
    aiInsight?.raagamTamil ||
    (hasLiveSamples
      ? musicAnalysis!.raagamTamil
      : isPlaying || isLoadingAi
      ? TA.ragam.detecting
      : '—');
  const arohanamRaw =
    curatedRagam?.arohanam ||
    aiInsight?.arohanam ||
    (hasLiveSamples ? musicAnalysis!.arohanam : undefined);
  const avarohanamRaw =
    curatedRagam?.avarohanam ||
    aiInsight?.avarohanam ||
    (hasLiveSamples ? musicAnalysis!.avarohanam : undefined);

  const arohanamTamil = arohanamRaw ? formatSwarasInTamil(arohanamRaw) : undefined;
  const avarohanamTamil = avarohanamRaw ? formatSwarasInTamil(avarohanamRaw) : undefined;

  const timeSignature = hasLiveTempo
    ? musicAnalysis!.timeSignature
    : aiInsight?.timeSignature || (isPlaying ? TA.ragam.detecting : '—');
  const taalamTamil = hasLiveTempo
    ? musicAnalysis!.taalamTamil
    : aiInsight?.taalamTamil || '';

  const sruthiKattai = hasLiveSamples
    ? musicAnalysis!.sruthiKattai
    : aiInsight?.sruthiKattai || (isPlaying ? TA.ragam.detecting : '—');
  const sruthiHz = hasLiveSamples ? musicAnalysis!.sruthiHz : undefined;

  const tempoBpm = hasLiveTempo ? musicAnalysis!.tempoBpm : aiInsight?.tempoBpm || 0;
  const tempoLabelTamil = hasLiveTempo
    ? musicAnalysis!.tempoLabelTamil
    : isPlaying
    ? TA.ragam.detecting
    : '';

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

        {!currentSong ? (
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
                  src={currentSong.coverArt}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" style={{ color: theme.accent }} />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5 text-white" />
                  )}
                </div>
              </button>

              <div className="min-w-0 flex-1">
                <h4 className="text-[13.5px] font-bold truncate">{displayTitle}</h4>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px]">
                  <span style={{ color: isPlaying ? theme.accent : theme.textMuted }}>
                    {isPlaying ? TA.ragam.playingNow : TA.ragam.pausedNow}
                  </span>
                </div>
              </div>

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
                  {(isLoadingAi || (isPlaying && !hasLiveSamples)) && (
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
                    : isPlaying
                    ? TA.ragam.detecting
                    : '—'}
                </span>
              </div>
            </div>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-85 mt-0.5"
              style={{
                backgroundColor: theme.surfaceElevated,
                color: theme.textPrimary,
              }}
            >
              {TA.pwa.close}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
