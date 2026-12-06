import { Song } from '../types/music';
import { isMedleyOrGenericTrack } from '../utils/ragamKnowledge';

export interface RagamAiInsight {
  raagamTamil?: string;
  raagamEnglish?: string;
  arohanam?: string;
  avarohanam?: string;
  timeSignature?: string;
  taalamTamil?: string;
  sruthiNote?: string;
  sruthiKattai?: string;
  tempoBpm?: number;
  noteTamil?: string;
}

const clientInsightCache = new Map<string, RagamAiInsight | null>();
const inflightLookups = new Map<string, Promise<RagamAiInsight | null>>();

export async function fetchSongRagamInsight(song: Song): Promise<RagamAiInsight | null> {
  if (isMedleyOrGenericTrack(song.title, song.fileName)) {
    return null;
  }

  if (clientInsightCache.has(song.id)) {
    return clientInsightCache.get(song.id) ?? null;
  }

  const inflight = inflightLookups.get(song.id);
  if (inflight) return inflight;

  const task = (async (): Promise<RagamAiInsight | null> => {
    try {
      const res = await fetch('/api/ragam/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          title: song.title,
          movie: song.movie === 'தமிழ் தொகுப்பு' ? '' : song.movie,
          composer: song.composer === 'தமிழ் இசை' ? '' : song.composer,
          singers: song.singers || '',
        }),
      });

      if (!res.ok) {
        clientInsightCache.set(song.id, null);
        return null;
      }

      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        clientInsightCache.set(song.id, null);
        return null;
      }

      const json = (await res.json()) as { available?: boolean; data?: RagamAiInsight };
      const data = json?.available && json.data?.raagamEnglish ? json.data : null;
      clientInsightCache.set(song.id, data);
      return data;
    } catch {
      return null;
    } finally {
      inflightLookups.delete(song.id);
    }
  })();

  inflightLookups.set(song.id, task);
  return task;
}
