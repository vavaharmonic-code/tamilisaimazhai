import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Loader2,
  Minus,
  Music2,
  Play,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { TA } from '../constants/i18n';
import {
  AgentAction,
  AgentRagamCard,
  askMusicAgent,
} from '../services/agentApi';
import { Song, SongRagamAnalysis, ThemeDefinition } from '../types/music';
import { formatSwarasInTamil } from '../utils/ragamKnowledge';
import { formatSongTitle } from '../utils/tamilMetadata';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ragamCard?: AgentRagamCard;
  actions?: AgentAction[];
}

interface AiAgentModalProps {
  theme: ThemeDefinition;
  open: boolean;
  currentSong: Song | null;
  isPlaying: boolean;
  musicAnalysis: SongRagamAnalysis | null;
  transposeSemitones: number;
  allSongs: Song[];
  onSetTranspose: (semitones: number) => void;
  onExecuteAction: (action: AgentAction) => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'இந்தப் பாடலின் ராகம் என்ன?',
  'Sundari Kannal Oru Sethi ragam?',
  'Munbe Vaa ragam?',
  '+2 Transpose',
  'இந்த செயலியின் அம்சங்கள் என்ன?',
] as const;

export const AiAgentModal: React.FC<AiAgentModalProps> = ({
  theme,
  open,
  currentSong,
  isPlaying,
  musicAnalysis,
  transposeSemitones,
  allSongs,
  onSetTranspose,
  onExecuteAction,
  onClose,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'வணக்கம்! நான் இசை மழை AI. தற்போது இசைக்கும் பாடல் அல்லது உலகின் எந்தப் பாடலின் ராகம், சுருதி (+1 / +2 / -1 / -2 Transpose), மற்றும் இந்த செயலி பற்றிய எந்தக் கேள்வியையும் என்னிடம் கேட்கலாம்.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  if (!open) return null;

  const sendMessageText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const resp = await askMusicAgent({
        message: trimmed,
        history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        currentSong,
        liveAnalysis: musicAnalysis,
        transposeSemitones,
        isPlaying,
        themeName: theme.name,
        allSongs,
      });

      if (resp.actions) {
        for (const act of resp.actions) {
          if (act.autoExecute) {
            onExecuteAction(act);
          }
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: resp.reply,
          ragamCard: resp.ragamCard,
          actions: resp.actions,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const transposeLabel =
    transposeSemitones > 0 ? `+${transposeSemitones}` : `${transposeSemitones}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="இசை மழை AI Agent"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-[86dvh] max-h-[680px] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: theme.surface,
          color: theme.textPrimary,
          border: `1px solid ${theme.border}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-4 py-3 flex items-center justify-between gap-2 border-b shrink-0"
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${theme.accent}22`,
                color: theme.accent,
              }}
            >
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold truncate flex items-center gap-1.5">
                <span>இசை மழை AI Agent</span>
                <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
              </h3>
              <p className="text-[10.5px] truncate" style={{ color: theme.textMuted }}>
                ராகம், சுருதி மாற்றம் (+1/+2/-1/-2) & செயலி உதவி
              </p>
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

        {/* Live Song & Transpose Strip */}
        <div
          className="px-3.5 py-2.5 border-b flex flex-col gap-2 shrink-0"
          style={{
            backgroundColor: theme.surfaceElevated,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Music2 className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
              <span className="text-[11px] font-semibold truncate">
                {currentSong ? formatSongTitle(currentSong.title) : TA.player.selectSong}
              </span>
            </div>
            <span
              className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
              style={{
                backgroundColor: isPlaying ? `${theme.accent}22` : theme.surface,
                color: isPlaying ? theme.accent : theme.textMuted,
              }}
            >
              {isPlaying ? 'இசைகிறது' : 'நிறுத்தம்'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10.5px] font-semibold shrink-0" style={{ color: theme.textMuted }}>
              சுருதி (Transpose):
            </span>
            <div className="flex items-center gap-1 flex-wrap justify-end">
              <button
                type="button"
                onClick={() => onSetTranspose(transposeSemitones - 1)}
                disabled={transposeSemitones <= -6}
                className="w-6 h-6 rounded-lg inline-flex items-center justify-center border cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
                aria-label="Transpose குறை"
              >
                <Minus className="w-3 h-3" />
              </button>
              {([-2, -1, 0, 1, 2] as const).map((step) => {
                const active = transposeSemitones === step;
                const txt = step > 0 ? `+${step}` : `${step}`;
                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => onSetTranspose(step)}
                    className="px-2 py-0.5 rounded-lg text-[10.5px] font-mono-num font-semibold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? theme.accent : theme.surface,
                      color: active ? theme.accentText : theme.textPrimary,
                      border: `1px solid ${active ? theme.accent : theme.border}`,
                    }}
                  >
                    {txt}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onSetTranspose(transposeSemitones + 1)}
                disabled={transposeSemitones >= 6}
                className="w-6 h-6 rounded-lg inline-flex items-center justify-center border cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
                aria-label="Transpose கூட்டு"
              >
                <Plus className="w-3 h-3" />
              </button>
              {Math.abs(transposeSemitones) > 2 && (
                <span
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold"
                  style={{ backgroundColor: theme.accent, color: theme.accentText }}
                >
                  {transposeLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Quick Question Pills */}
        <div
          className="px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
          style={{ borderColor: theme.border }}
        >
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void sendMessageText(q)}
              disabled={isSending}
              className="px-2.5 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap border cursor-pointer transition-opacity hover:opacity-85 shrink-0"
              style={{
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                color: theme.textPrimary,
              }}
            >
              {q}
            </button>
          ))}
        </div>

        {/* Chat Thread */}
        <div className="flex-1 min-h-0 overflow-y-auto isai-scroll px-3.5 py-3 space-y-3">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className="max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line shadow-xs"
                  style={{
                    backgroundColor: isUser ? theme.accent : theme.surfaceElevated,
                    color: isUser ? theme.accentText : theme.textPrimary,
                    border: isUser ? 'none' : `1px solid ${theme.border}`,
                  }}
                >
                  {msg.text}

                  {msg.ragamCard && (
                    <div
                      className="mt-2.5 rounded-xl p-2.5 space-y-1.5"
                      style={{
                        backgroundColor: theme.surface,
                        border: `1px solid ${theme.border}`,
                        color: theme.textPrimary,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {msg.ragamCard.songTitle && (
                            <p className="text-[11px] font-bold truncate">
                              {msg.ragamCard.songTitle}
                            </p>
                          )}
                          {msg.ragamCard.movieOrArtist && (
                            <p
                              className="text-[10px] truncate"
                              style={{ color: theme.textMuted }}
                            >
                              {msg.ragamCard.movieOrArtist}
                            </p>
                          )}
                        </div>
                        <span
                          className="text-[9px] px-1.5 py-0.5 rounded-md font-semibold shrink-0"
                          style={{
                            backgroundColor: `${theme.accent}22`,
                            color: theme.accent,
                          }}
                        >
                          {msg.ragamCard.sourceLabel}
                        </span>
                      </div>

                      <div className="pt-1 border-t" style={{ borderColor: theme.border }}>
                        <p className="text-xs font-bold" style={{ color: theme.accent }}>
                          ராகம்: {msg.ragamCard.raagamTamil} ({msg.ragamCard.raagamEnglish})
                        </p>
                        {msg.ragamCard.arohanam && (
                          <p className="text-[10.5px] mt-1">
                            <span style={{ color: theme.textMuted }}>ஆரோகணம்: </span>
                            {formatSwarasInTamil(msg.ragamCard.arohanam)} ({msg.ragamCard.arohanam})
                          </p>
                        )}
                        {msg.ragamCard.avarohanam && (
                          <p className="text-[10.5px] mt-0.5">
                            <span style={{ color: theme.textMuted }}>அவரோகணம்: </span>
                            {formatSwarasInTamil(msg.ragamCard.avarohanam)} ({msg.ragamCard.avarohanam})
                          </p>
                        )}
                        {(msg.ragamCard.sruthi || msg.ragamCard.tempo) && (
                          <p className="text-[10px] mt-1" style={{ color: theme.textMuted }}>
                            {[msg.ragamCard.sruthi && `சுருதி: ${msg.ragamCard.sruthi}`, msg.ragamCard.tempo && `வேகம்: ${msg.ragamCard.tempo}`]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {msg.actions.map((act, idx) => (
                        <button
                          key={`${msg.id}_act_${idx}`}
                          type="button"
                          onClick={() => onExecuteAction(act)}
                          className="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-90"
                          style={{
                            backgroundColor:
                              act.type === 'set_transpose' &&
                              Number(act.value) === transposeSemitones
                                ? theme.accent
                                : theme.surface,
                            color:
                              act.type === 'set_transpose' &&
                              Number(act.value) === transposeSemitones
                                ? theme.accentText
                                : theme.accent,
                            border: `1px solid ${theme.accent}55`,
                          }}
                        >
                          {act.type === 'play_song' && <Play className="w-2.5 h-2.5 fill-current" />}
                          <span>{act.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-center gap-2 text-xs px-2 py-1" style={{ color: theme.textMuted }}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: theme.accent }} />
              <span>பதில் தயாராகிறது...</span>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessageText(input);
          }}
          className="px-3 py-2.5 border-t flex items-center gap-2 shrink-0"
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="ராகம், +2 transpose அல்லது கேள்வி கேட்கவும்..."
            className="flex-1 min-w-0 rounded-xl px-3 py-2 text-xs border focus:outline-none"
            style={{
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
            aria-label="AI கேள்வி உள்ளீடு"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 transition-opacity"
            style={{
              backgroundColor: theme.accent,
              color: theme.accentText,
            }}
            aria-label="அனுப்பு"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
