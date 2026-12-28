import { Song, SongRagamAnalysis } from '../types/music';
import { formatSongTitle } from '../utils/tamilMetadata';

export interface AgentAction {
  type:
    | 'set_transpose'
    | 'play_song'
    | 'toggle_play'
    | 'next_song'
    | 'prev_song'
    | 'open_modal'
    | 'set_category'
    | 'set_theme'
    | 'set_eq'
    | 'set_sleep';
  label: string;
  value?: string | number;
  autoExecute?: boolean;
}

export interface AgentRagamCard {
  songTitle?: string;
  movieOrArtist?: string;
  raagamTamil: string;
  raagamEnglish: string;
  arohanam?: string;
  avarohanam?: string;
  sruthi?: string;
  tempo?: string;
  sourceLabel: string;
}

export interface AgentChatResponse {
  reply: string;
  ragamCard?: AgentRagamCard;
  actions?: AgentAction[];
  mode: 'gemini' | 'web+kb' | 'kb';
}

export interface AskAgentParams {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  currentSong: Song | null;
  liveAnalysis: SongRagamAnalysis | null;
  transposeSemitones: number;
  isPlaying: boolean;
  themeName: string;
  allSongs: Song[];
}

function findMatchingSongs(query: string, allSongs: Song[]) {
  const stop = new Set([
    'play',
    'song',
    'find',
    'search',
    'what',
    'ragam',
    'raga',
    'this',
    'the',
    'is',
    'in',
    'of',
    'for',
    'பாடல்',
    'ராகம்',
    'இசை',
  ]);
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  if (tokens.length === 0) return [];

  const matches: Array<{ id: string; title: string; movie?: string; composer?: string; score: number }> = [];
  for (const s of allSongs) {
    const cleanTitle = formatSongTitle(s.title);
    const hay = `${cleanTitle} ${s.movie} ${s.composer} ${s.singers}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) score++;
    }
    if (score > 0) {
      matches.push({
        id: s.id,
        title: cleanTitle,
        movie: s.movie,
        composer: s.composer,
        score,
      });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, 6);
}

export async function askMusicAgent(params: AskAgentParams): Promise<AgentChatResponse> {
  const matchedLibrarySongs = findMatchingSongs(params.message, params.allSongs);
  const payload = {
    message: params.message,
    history: params.history.slice(-6),
    context: {
      currentSong: params.currentSong
        ? {
            title: formatSongTitle(params.currentSong.title),
            movie: params.currentSong.movie,
            composer: params.currentSong.composer,
            singers: params.currentSong.singers,
            year: params.currentSong.year,
          }
        : null,
      liveAnalysis: params.liveAnalysis
        ? {
            raagamTamil: params.liveAnalysis.raagamTamil,
            raagamEnglish: params.liveAnalysis.raagamEnglish,
            arohanam: params.liveAnalysis.arohanam,
            avarohanam: params.liveAnalysis.avarohanam,
            sruthiNote: params.liveAnalysis.sruthiNote,
            sruthiKattai: params.liveAnalysis.sruthiKattai,
            sruthiHz: params.liveAnalysis.sruthiHz,
            tempoBpm: params.liveAnalysis.tempoBpm,
            timeSignature: params.liveAnalysis.timeSignature,
            taalamTamil: params.liveAnalysis.taalamTamil,
            vocalActiveSwarasTamil: params.liveAnalysis.vocalActiveSwarasTamil,
          }
        : null,
      transposeSemitones: params.transposeSemitones,
      isPlaying: params.isPlaying,
      themeName: params.themeName,
      totalSongs: params.allSongs.length,
      matchedLibrarySongs,
    },
  };

  try {
    const res = await fetch('/api/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return (await res.json()) as AgentChatResponse;
    }
  } catch {
    // Offline fallback below
  }

  return {
    reply:
      'இணைய இணைப்பு இல்லாததால் ஆஃப்லைன் நிலையில் பதிலளிக்கிறேன். Transpose (-6 முதல் +6 வரை) மாற்ற பிளேயரின் ♫ பொத்தானை அழுத்தலாம் அல்லது உங்கள் சாதனத்தில் சேமித்த பாடல்களைக் கேட்கலாம்.',
    mode: 'kb',
  };
}
