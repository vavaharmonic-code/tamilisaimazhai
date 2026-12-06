import React, { useEffect, useState } from 'react';
import {
  Activity,
  Clock,
  Disc3,
  Gauge,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import { fetchSongRagamInsight, RagamAiInsight } from '../services/ragamApi';
import { Song, SongRagamAnalysis, ThemeDefinition } from '../types/music';
import {
  findCuratedSongRagam,
  isMedleyOrGenericTrack,
  SWARA_LABELS_SHORT,
  SWARA_LABELS_TAMIL,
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
  const isMedley = currentSong
    ? isMedleyOrGenericTrack(currentSong.title, currentSong.fileName)
    : false;
  const curatedRagam = currentSong
    ? findCuratedSongRagam(currentSong.title, currentSong.fileName)
    : null;
  const hasLiveSamples = Boolean(musicAnalysis && musicAnalysis.sampleCount >= 40);
  const hasLiveTempo = Boolean(musicAnalysis && musicAnalysis.tempoBpm > 0);

  const raagamTamil =
    curatedRagam?.raagamTamil ||
    aiInsight?.raagamTamil ||
    (hasLiveSamples ? musicAnalysis!.raagamTamil : isPlaying || isLoadingAi ? TA.ragam.detecting : '—');
  const raagamEnglish =
    curatedRagam?.raagamEnglish ||
    aiInsight?.raagamEnglish ||
    (hasLiveSamples ? musicAnalysis!.raagamEnglish : '');
  const arohanam =
    curatedRagam?.arohanam ||
    aiInsight?.arohanam ||
    (hasLiveSamples ? musicAnalysis!.arohanam : undefined);
  const avarohanam =
    curatedRagam?.avarohanam ||
    aiInsight?.avarohanam ||
    (hasLiveSamples ? musicAnalysis!.avarohanam : undefined);

  const timeSignature = hasLiveTempo
    ? musicAnalysis!.timeSignature
    : aiInsight?.timeSignature || (isPlaying ? TA.ragam.detecting : '—');
  const taalamTamil = hasLiveTempo
    ? musicAnalysis!.taalamTamil
    : aiInsight?.taalamTamil || '';

  const sruthiKattai = hasLiveSamples
    ? musicAnalysis!.sruthiKattai
    : aiInsight?.sruthiKattai || (isPlaying ? TA.ragam.detecting : '—');
  const sruthiNote = hasLiveSamples
    ? musicAnalysis!.sruthiNote
    : aiInsight?.sruthiNote || '';
  const sruthiHz = hasLiveSamples ? musicAnalysis!.sruthiHz : undefined;

  const tempoBpm = hasLiveTempo ? musicAnalysis!.tempoBpm : aiInsight?.tempoBpm || 0;
  const tempoLabelTamil = hasLiveTempo
    ? musicAnalysis!.tempoLabelTamil
    : tempoBpm > 0
    ? `${tempoBpm} ${TA.ragam.bpmUnit}`
    : isPlaying
    ? TA.ragam.detecting
    : '';

  const vocalSwaraWeights = musicAnalysis?.vocalSwaraWeights ?? Array(12).fill(0);
  const vocalActiveSwaras = musicAnalysis?.vocalActiveSwaras ?? [];
  const isVocalActive = Boolean(musicAnalysis?.isVocalActive);
  const currentVocalSwara = musicAnalysis?.currentVocalSwara ?? null;
  const currentVocalSwaraTamil = musicAnalysis?.currentVocalSwaraTamil ?? null;
  const hasVocalActivity = vocalActiveSwaras.length > 0;
  const subtitleParts = currentSong
    ? [
        currentSong.movie && currentSong.movie !== 'தமிழ் தொகுப்பு' ? currentSong.movie : '',
        currentSong.composer && currentSong.composer !== 'தமிழ் இசை' ? currentSong.composer : '',
      ].filter(Boolean)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={TA.ragam.headerTitle}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto isai-scroll rounded-3xl border shadow-2xl flex flex-col"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div
          className="sticky top-0 z-10 px-4 py-3 border-b flex items-center justify-between gap-2 backdrop-blur-md"
          style={{
            backgroundColor: `${theme.surface}F2`,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${theme.accent}20`,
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
            className="w-8 h-8 rounded-xl inline-flex items-center justify-center cursor-pointer border transition-opacity hover:opacity-80 shrink-0"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              color: theme.textMuted,
            }}
            aria-label={TA.pwa.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        {!currentSong ? (
          <div className="py-10 px-5 flex flex-col items-center justify-center text-center gap-3">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center border"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.accent,
              }}
            >
              <Music2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
              {TA.ragam.noSongTitle}
            </p>
            <p
              className="text-xs max-w-xs leading-relaxed"
              style={{ color: theme.textMuted }}
            >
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
          <div className="p-4 flex flex-col gap-3">
            {/* Now Playing Song Banner */}
            <div
              className="flex items-center gap-3 rounded-2xl p-3 border"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              }}
            >
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 cursor-pointer"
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
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: isPlaying ? `${theme.accent}22` : theme.surface,
                      color: isPlaying ? theme.accent : theme.textMuted,
                    }}
                  >
                    {isPlaying ? (
                      <Radio className="w-2.5 h-2.5 animate-pulse" />
                    ) : (
                      <Disc3 className="w-2.5 h-2.5" />
                    )}
                    <span>{isPlaying ? TA.ragam.playingNow : TA.ragam.pausedNow}</span>
                  </span>

                  {(curatedRagam || aiInsight || hasLiveSamples) && (
                    <span className="text-[10px] truncate" style={{ color: theme.textMuted }}>
                      {curatedRagam || aiInsight ? TA.ragam.aiPlusLive : TA.ragam.liveAnalyzed}
                    </span>
                  )}
                </div>

                <h4
                  className="mt-1 text-sm font-bold truncate"
                  style={{ color: theme.textPrimary }}
                >
                  {displayTitle}
                </h4>
                {subtitleParts.length > 0 && (
                  <p className="text-[11px] truncate" style={{ color: theme.textMuted }}>
                    {subtitleParts.join(' • ')}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onTogglePlayPause}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer inline-flex items-center gap-1"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentText,
                }}
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>{isPlaying ? 'நிறுத்து' : 'Play'}</span>
              </button>
            </div>

            {/* Prompt if song hasn't been played yet and no analysis exists */}
            {!isPlaying && !hasLiveSamples && !aiInsight && (
              <button
                type="button"
                onClick={onTogglePlayPause}
                className="w-full py-2.5 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: `${theme.accent}14`,
                  borderColor: `${theme.accent}45`,
                  color: theme.accent,
                }}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{TA.ragam.pressPlayToAnalyze}</span>
              </button>
            )}

            {/* 4 Core Musical Attributes Grid: Raagam, Time Signature, Sruthi, Tempo */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* 1. Raagam */}
              <div
                className="rounded-2xl p-3 border flex flex-col justify-between gap-1.5"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                    {TA.ragam.raagamLabel}
                  </span>
                  {isLoadingAi || (isPlaying && !hasLiveSamples) ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: theme.accent }} />
                  ) : (
                    <Music2 className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                  )}
                </div>
                <div>
                  <div
                    className="text-base font-bold leading-snug break-words"
                    style={{ color: theme.textPrimary }}
                  >
                    {raagamTamil}
                  </div>
                  {raagamEnglish && (
                    <div className="text-xs font-medium break-words" style={{ color: theme.accent }}>
                      {raagamEnglish}
                    </div>
                  )}
                </div>
                {arohanam && (
                  <div
                    className="text-[10px] font-mono-num leading-tight pt-0.5"
                    style={{ color: theme.textMuted }}
                  >
                    <div>↑ {arohanam}</div>
                    {avarohanam && <div>↓ {avarohanam}</div>}
                  </div>
                )}
              </div>

              {/* 2. Time Signature */}
              <div
                className="rounded-2xl p-3 border flex flex-col justify-between gap-1.5"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                    {TA.ragam.timeSignatureLabel}
                  </span>
                  <Clock className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                </div>
                <div>
                  <div
                    className="text-lg font-bold font-mono-num leading-snug"
                    style={{ color: theme.textPrimary }}
                  >
                    {timeSignature}
                  </div>
                  {taalamTamil && (
                    <div className="text-xs font-medium break-words" style={{ color: theme.accent }}>
                      {taalamTamil}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 pt-0.5" aria-hidden="true">
                  {Array.from({
                    length:
                      timeSignature === '3/4'
                        ? 3
                        : timeSignature === '5/8'
                        ? 5
                        : timeSignature === '6/8'
                        ? 6
                        : timeSignature === '7/8'
                        ? 7
                        : 4,
                  }).map((_, idx) => (
                    <span
                      key={idx}
                      className="h-1.5 flex-1 rounded-full"
                      style={{
                        backgroundColor:
                          idx === 0
                            ? theme.accent
                            : hasLiveTempo
                            ? `${theme.accent}55`
                            : theme.border,
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* 3. Sruthi */}
              <div
                className="rounded-2xl p-3 border flex flex-col justify-between gap-1.5"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                    {TA.ragam.sruthiLabel}
                  </span>
                  <Activity className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                </div>
                <div>
                  <div
                    className="text-base font-bold leading-snug"
                    style={{ color: theme.textPrimary }}
                  >
                    {sruthiKattai}
                  </div>
                  {sruthiNote && (
                    <div
                      className="text-xs font-semibold font-mono-num"
                      style={{ color: theme.accent }}
                    >
                      {sruthiNote}
                      {sruthiHz ? ` • ~${sruthiHz} Hz` : ''}
                    </div>
                  )}
                </div>
                <div className="text-[10px]" style={{ color: theme.textMuted }}>
                  {hasLiveSamples ? 'ஆடியோ சுர அளவீடு' : 'Pitch / Kattai'}
                </div>
              </div>

              {/* 4. Tempo */}
              <div
                className="rounded-2xl p-3 border flex flex-col justify-between gap-1.5"
                style={{
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                    {TA.ragam.tempoLabel}
                  </span>
                  <Gauge className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                </div>
                <div>
                  <div
                    className="text-lg font-bold font-mono-num leading-snug"
                    style={{ color: theme.textPrimary }}
                  >
                    {tempoBpm > 0
                      ? `${tempoBpm} ${TA.ragam.bpmUnit}`
                      : isPlaying
                      ? TA.ragam.detecting
                      : '—'}
                  </div>
                  {tempoLabelTamil && (
                    <div className="text-xs font-medium break-words" style={{ color: theme.accent }}>
                      {tempoLabelTamil}
                    </div>
                  )}
                </div>
                <div className="text-[10px]" style={{ color: theme.textMuted }}>
                  {hasLiveTempo ? 'நேரலை தாள வேகம்' : 'Beats Per Minute'}
                </div>
              </div>
            </div>

            {/* 12-Swara Vocal-Only Live Capture Strip */}
            <div
              className="rounded-2xl px-3 py-2.5 border"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-semibold truncate" style={{ color: theme.textMuted }}>
                    {TA.ragam.swarasLabel}
                  </span>
                  {isVocalActive && currentVocalSwaraTamil && currentVocalSwara && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: `${theme.accent}24`,
                        color: theme.accent,
                      }}
                    >
                      {TA.ragam.vocalNow}: {currentVocalSwaraTamil} ({currentVocalSwara})
                    </span>
                  )}
                </div>

                {hasVocalActivity ? (
                  <span className="text-[10.5px] font-mono-num shrink-0" style={{ color: theme.accent }}>
                    {vocalActiveSwaras.join(' ')}
                  </span>
                ) : isPlaying ? (
                  <span className="text-[10px] truncate" style={{ color: theme.textMuted }}>
                    {TA.ragam.waitingForVocal}
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-12 gap-1 items-end">
                {SWARA_LABELS_TAMIL.map((label, idx) => {
                  const weight = vocalSwaraWeights[idx] ?? 0;
                  const isCurrentSung = Boolean(
                    isVocalActive && currentVocalSwara === SWARA_LABELS_SHORT[idx]
                  );
                  const isActive = isCurrentSung || weight >= 24;
                  return (
                    <div key={label} className="flex flex-col items-center gap-1">
                      <div
                        className="w-full h-6 rounded-md flex items-end overflow-hidden p-[1px] transition-shadow duration-150"
                        style={{
                          backgroundColor: theme.surface,
                          boxShadow: isCurrentSung ? `0 0 0 1.5px ${theme.accent}` : 'none',
                        }}
                      >
                        <div
                          className="w-full rounded-sm transition-all duration-150"
                          style={{
                            height: `${isCurrentSung ? 100 : Math.max(8, weight)}%`,
                            backgroundColor: isCurrentSung
                              ? theme.accent
                              : isActive
                              ? `${theme.accent}CC`
                              : `${theme.textMuted}40`,
                          }}
                        />
                      </div>
                      <span
                        className={`text-[9px] sm:text-[10px] leading-none ${
                          isCurrentSung ? 'font-bold' : 'font-semibold'
                        }`}
                        style={{ color: isActive ? theme.accent : theme.textMuted }}
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {(curatedRagam?.noteTamil || aiInsight?.noteTamil || isMedley) && (
              <p className="text-[11.5px] px-1 leading-relaxed" style={{ color: theme.textMuted }}>
                {curatedRagam?.noteTamil || aiInsight?.noteTamil || TA.ragam.medleyNote}
              </p>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl text-xs font-semibold border cursor-pointer transition-opacity hover:opacity-90"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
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
