import 'server-only';
import { dispatchLlmRequest } from '@/lib/llm/router';

export const MAX_SPOKEN_CHARS = 900;
const CF_DAILY_CHAR_BUDGET = 3600;
const GROQ_ORPHEUS_CHUNK_LIMIT = 200;

const globalTtsState = globalThis as unknown as {
  __balaerionCfTtsBudget?: { utcDay: string; charsUsed: number };
};

function getCfBudgetState(): { utcDay: string; charsUsed: number } {
  const today = new Date().toISOString().slice(0, 10);
  if (!globalTtsState.__balaerionCfTtsBudget || globalTtsState.__balaerionCfTtsBudget.utcDay !== today) {
    globalTtsState.__balaerionCfTtsBudget = { utcDay: today, charsUsed: 0 };
  }
  return globalTtsState.__balaerionCfTtsBudget;
}

export function prepareTextForSpeech(rawMarkdown: string): string {
  const stripped = rawMarkdown
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>|]/g, ' ')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped;
}

async function capSpokenDigest(cleanText: string): Promise<string> {
  if (cleanText.length <= MAX_SPOKEN_CHARS) return cleanText;

  // Summarize longer replies into a crisp <=850 char spoken brief
  const res = await dispatchLlmRequest({
    lane: 'general',
    preferredProviderId: 'groq',
    modelOverride: 'openai/gpt-oss-20b',
    mode: 'tts_digest',
    messages: [
      {
        role: 'system',
        content:
          'Summarize this reply into a natural, concise spoken audio digest under 750 characters. Plain sentences only. No markdown, no URLs, no bullet symbols, and zero em dashes or en dashes.',
      },
      { role: 'user', content: cleanText.slice(0, 4000) },
    ],
    maxOutputTokens: 260,
    temperature: 0.1,
    privateZdrOnly: true,
  });

  if (res.ok && !res.replay && res.content) {
    return prepareTextForSpeech(res.content).slice(0, MAX_SPOKEN_CHARS);
  }

  // Deterministic sentence truncation fallback
  const cut = cleanText.slice(0, MAX_SPOKEN_CHARS);
  const lastPeriod = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return lastPeriod > 250 ? cut.slice(0, lastPeriod + 1).trim() : `${cut.trim()}...`;
}

function splitIntoChunks(text: string, maxLen: number): string[] {
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  const chunks: string[] = [];
  let current = '';

  for (const rawSentence of sentences) {
    const s = rawSentence.trim();
    if (!s) continue;
    if (s.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      for (let i = 0; i < s.length; i += maxLen) {
        chunks.push(s.slice(i, i + maxLen).trim());
      }
      continue;
    }
    if ((current + ' ' + s).trim().length > maxLen) {
      if (current) chunks.push(current.trim());
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/**
 * Concatenates multiple PCM WAV buffers (same sample rate/channels) cleanly into one valid WAV buffer.
 */
function concatWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 1) return buffers[0];
  const header = Buffer.from(buffers[0].subarray(0, 44));
  const pcmChunks = buffers.map((b) => (b.length > 44 && b.toString('ascii', 0, 4) === 'RIFF' ? b.subarray(44) : b));
  const totalPcmLen = pcmChunks.reduce((acc, c) => acc + c.length, 0);
  if (header.length === 44 && header.toString('ascii', 0, 4) === 'RIFF') {
    header.writeUInt32LE(36 + totalPcmLen, 4);
    header.writeUInt32LE(totalPcmLen, 40);
    return Buffer.concat([header, ...pcmChunks]);
  }
  return Buffer.concat(buffers);
}

export interface VoiceSynthesisResult {
  ok: boolean;
  audioBuffer?: Buffer;
  mimeType?: 'audio/ogg' | 'audio/wav';
  filename?: string;
  telegramMethod?: 'sendVoice' | 'sendAudio';
  provider?: string;
  spokenChars?: number;
  error?: string;
}

/**
 * Optional Telegram Voice-Note Reply TTS (Zero Extra Keys):
 * 1) Primary: Cloudflare Workers AI `@cf/deepgram/aura-2-en` (ZDR, OGG/Opus, speaker "orion") -> Telegram `sendVoice` waveform.
 * 2) Failover: Groq `canopylabs/orpheus-v1-english` (chunked <=200 chars/req, WAV) -> Telegram `sendAudio`.
 * Degrades silently to `{ ok: false }` on any error/429 so text reply always succeeds.
 */
export async function synthesizeVoiceReply(rawReplyText: string): Promise<VoiceSynthesisResult> {
  const clean = prepareTextForSpeech(rawReplyText);
  if (!clean || clean.length < 3) {
    return { ok: false, error: 'Nothing speakable after stripping markdown.' };
  }

  const spoken = await capSpokenDigest(clean);
  const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const cfToken = (process.env.CLOUDFLARE_AI_API_TOKEN ?? '').trim();
  const groqKey = (process.env.GROQ_API_KEY ?? '').trim();

  // 1. Primary: Cloudflare Workers AI @cf/deepgram/aura-2-en (OGG/Opus)
  const cfBudget = getCfBudgetState();
  if (cfAccount && cfToken && cfBudget.charsUsed + spoken.length <= CF_DAILY_CHAR_BUDGET) {
    try {
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount)}/ai/run/@cf/deepgram/aura-2-en`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: spoken,
          speaker: 'orion',
          encoding: 'opus',
          container: 'ogg',
        }),
        signal: AbortSignal.timeout(18_000),
      });

      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 256) {
          cfBudget.charsUsed += spoken.length;
          return {
            ok: true,
            audioBuffer: buf,
            mimeType: 'audio/ogg',
            filename: 'balerion_reply.ogg',
            telegramMethod: 'sendVoice',
            provider: 'cloudflare:@cf/deepgram/aura-2-en',
            spokenChars: spoken.length,
          };
        }
      }
    } catch {
      /* fall through to Groq Orpheus */
    }
  }

  // 2. Failover: Groq canopylabs/orpheus-v1-english (<=200 chars/chunk, WAV)
  if (groqKey) {
    try {
      const chunks = splitIntoChunks(spoken, GROQ_ORPHEUS_CHUNK_LIMIT).slice(0, 5);
      const wavParts: Buffer[] = [];

      for (const chunk of chunks) {
        const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'canopylabs/orpheus-v1-english',
            voice: 'troy',
            input: chunk,
            response_format: 'wav',
          }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) {
          return { ok: false, error: `groq_orpheus_http_${res.status}` };
        }
        const part = Buffer.from(await res.arrayBuffer());
        if (part.length > 44) wavParts.push(part);
      }

      if (wavParts.length > 0) {
        return {
          ok: true,
          audioBuffer: concatWavBuffers(wavParts),
          mimeType: 'audio/wav',
          filename: 'balerion_reply.wav',
          telegramMethod: 'sendAudio',
          provider: 'groq:canopylabs/orpheus-v1-english',
          spokenChars: spoken.length,
        };
      }
    } catch (err) {
      return { ok: false, error: `groq_orpheus_err:${err instanceof Error ? err.message : 'unknown'}` };
    }
  }

  return { ok: false, error: 'No TTS provider succeeded; degrading to text-only.' };
}
