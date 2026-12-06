import type { IncomingMessage, ServerResponse } from 'http';

interface RagamAiPayload {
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

const ragamResultCache = new Map<string, RagamAiPayload | null>();

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8');
      if (raw.length > 16384) raw = raw.slice(0, 16384);
    });
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ available: false, error: 'Method not allowed.' }));
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.statusCode = 200;
    res.end(JSON.stringify({ available: false }));
    return;
  }

  try {
    const body = await readJsonBody(req);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const movie = typeof body.movie === 'string' ? body.movie.trim() : '';
    const composer = typeof body.composer === 'string' ? body.composer.trim() : '';
    const singers = typeof body.singers === 'string' ? body.singers.trim() : '';

    if (!title) {
      res.statusCode = 400;
      res.end(JSON.stringify({ available: false, error: 'Missing song title.' }));
      return;
    }

    const cacheKey = `${title}|${movie}|${composer}`.toLowerCase();
    if (ragamResultCache.has(cacheKey)) {
      const cached = ragamResultCache.get(cacheKey);
      res.statusCode = 200;
      res.end(JSON.stringify({ available: Boolean(cached), data: cached }));
      return;
    }

    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

    const prompt = [
      'You are an expert in Tamil film music, Carnatic musicology, and Indian rhythm/taalam.',
      'Identify the musical details of this Tamil song ONLY if you are reasonably confident. If unknown or ambiguous, set raagamEnglish to null.',
      `Song Title: ${title}`,
      movie ? `Movie/Album: ${movie}` : '',
      composer ? `Composer: ${composer}` : '',
      singers ? `Singers: ${singers}` : '',
      'Return a single JSON object with keys:',
      '- raagamTamil (string or null, Tamil script name e.g. "ஹம்சத்வனி")',
      '- raagamEnglish (string or null, e.g. "Hamsadhwani")',
      '- arohanam (string or null, e.g. "S R2 G3 P N3 S")',
      '- avarohanam (string or null, e.g. "S N3 P G3 R2 S")',
      '- timeSignature (string or null, one of "4/4", "3/4", "6/8", "7/8", "5/8", "2/4")',
      '- taalamTamil (string or null, e.g. "ஆதி தாளம் (Adi Taalam)")',
      '- sruthiNote (string or null, e.g. "C", "D#", "G")',
      '- sruthiKattai (string or null, e.g. "1 கட்டை", "5 கட்டை")',
      '- tempoBpm (number or null, integer BPM)',
      '- noteTamil (string or null, brief 1-sentence Tamil note about the song raga/mood)',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      ragamResultCache.set(cacheKey, null);
      res.statusCode = 200;
      res.end(JSON.stringify({ available: false }));
      return;
    }

    const parsed = JSON.parse(text) as RagamAiPayload;
    if (!parsed || !parsed.raagamEnglish) {
      ragamResultCache.set(cacheKey, null);
      res.statusCode = 200;
      res.end(JSON.stringify({ available: false }));
      return;
    }

    ragamResultCache.set(cacheKey, parsed);
    res.statusCode = 200;
    res.end(JSON.stringify({ available: true, data: parsed }));
  } catch {
    res.statusCode = 200;
    res.end(JSON.stringify({ available: false }));
  }
}
