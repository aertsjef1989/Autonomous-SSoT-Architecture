import 'server-only';
import { dispatchLlmRequest } from '@/lib/llm/router';

export const MAX_VOICE_BYTES = 4 * 1024 * 1024; // 4 MB hard cap
export const MAX_VOICE_DURATION_SEC = 120; // 120s hard cap

export const VOICE_DOMAIN_PROMPT =
  process.env.VOICE_DOMAIN_PROMPT ||
  'Balerion, SSoT, Supabase, Vercel, RevOps, GTM, Signal Press, Lisbon, Almada, Benelux';

const ALLOWED_AUDIO_MIME_PREFIXES = [
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/aac',
  'audio/opus',
];

export function isAllowedAudioMime(rawMime: string): boolean {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (!base.startsWith('audio/')) return false;
  return ALLOWED_AUDIO_MIME_PREFIXES.includes(base);
}

export function sanitizeNoEmEnDashes(text: string): string {
  return text.replace(/[\u2014\u2013]/g, '-').replace(/\s{2,}/g, ' ').trim();
}

export interface VoiceTranscribeResult {
  ok: boolean;
  rawText: string;
  polishedText: string;
  sttProvider: string | null;
  sttModel: string | null;
  polishProvider: string | null;
  polishModel: string | null;
  error?: string;
}

async function callGroqWhisper(
  audioBytes: Buffer,
  mimeType: string,
  filename: string,
  model: 'whisper-large-v3-turbo' | 'whisper-large-v3',
  apiKey: string
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  try {
    const form = new FormData();
    const blob = new Blob([new Uint8Array(audioBytes)], { type: mimeType.split(';')[0] || 'audio/webm' });
    form.append('file', blob, filename);
    form.append('model', model);
    form.append('prompt', VOICE_DOMAIN_PROMPT);
    form.append('response_format', 'json');
    form.append('temperature', '0');

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });

    if (!res.ok) {
      return { ok: false, reason: `groq_${model}_http_${res.status}` };
    }
    const json = (await res.json()) as { text?: string };
    const text = (json.text ?? '').trim();
    if (!text) return { ok: false, reason: `groq_${model}_empty` };
    return { ok: true, text };
  } catch (err) {
    return { ok: false, reason: `groq_${model}_err:${err instanceof Error ? err.message : 'unknown'}` };
  }
}

async function callCloudflareWhisper(
  audioBytes: Buffer,
  accountId: string,
  apiToken: string
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/openai/whisper-large-v3-turbo`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        audio: audioBytes.toString('base64'),
        initial_prompt: VOICE_DOMAIN_PROMPT,
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      return { ok: false, reason: `cf_whisper_http_${res.status}` };
    }
    const json = (await res.json()) as { result?: { text?: string } };
    const text = (json.result?.text ?? '').trim();
    if (!text) return { ok: false, reason: 'cf_whisper_empty' };
    return { ok: true, text };
  } catch (err) {
    return { ok: false, reason: `cf_whisper_err:${err instanceof Error ? err.message : 'unknown'}` };
  }
}

async function runWisprPolishPass(rawText: string): Promise<{
  text: string;
  provider: string | null;
  model: string | null;
}> {
  const cleanRaw = sanitizeNoEmEnDashes(rawText);
  if (cleanRaw.length < 4) {
    return { text: cleanRaw, provider: null, model: null };
  }

  const messages = [
    {
      role: 'system' as const,
      content:
        `You are a voice-to-text polish filter (Wispr Flow style). Clean the dictated transcript: remove filler words (uh, um, like, you know, eh), resolve mid-sentence self-corrections cleanly to what the speaker intended, fix capitalization and punctuation, preserve English and Dutch/Flemish technical terms (${VOICE_DOMAIN_PROMPT}). NEVER invent content, NEVER answer the prompt, and NEVER output em dashes or en dashes. Return ONLY the polished text.`,
    },
    {
      role: 'user' as const,
      content: cleanRaw.slice(0, 6000),
    },
  ];

  // Primary: Groq openai/gpt-oss-20b (verified 200 OK, ZDR)
  const groqPolish = await dispatchLlmRequest({
    lane: 'general',
    preferredProviderId: 'groq',
    modelOverride: 'openai/gpt-oss-20b',
    mode: 'voice_polish',
    messages,
    maxOutputTokens: 600,
    temperature: 0.05,
    privateZdrOnly: true,
  });

  if (groqPolish.ok && !groqPolish.replay && groqPolish.content) {
    return {
      text: sanitizeNoEmEnDashes(groqPolish.content),
      provider: groqPolish.providerId,
      model: groqPolish.pinnedModelId,
    };
  }

  // EU Failover: Scaleway / Mistral safe lane
  const euPolish = await dispatchLlmRequest({
    lane: 'safe',
    preferredProviderId: 'scaleway-paris',
    mode: 'voice_polish',
    messages,
    maxOutputTokens: 600,
    temperature: 0.05,
    privateZdrOnly: true,
  });

  if (euPolish.ok && !euPolish.replay && euPolish.content) {
    return {
      text: sanitizeNoEmEnDashes(euPolish.content),
      provider: euPolish.providerId,
      model: euPolish.pinnedModelId,
    };
  }

  return { text: cleanRaw, provider: null, model: null };
}

/**
 * RAM-only Voice STT + Wispr Polish Pass.
 * Audio bytes are never persisted to disk or Supabase Storage.
 */
export async function transcribeAndPolishAudio(input: {
  audioBytes: Buffer;
  mimeType: string;
  filename?: string;
  durationSec?: number;
  skipPolish?: boolean;
}): Promise<VoiceTranscribeResult> {
  if (!input.audioBytes || input.audioBytes.length === 0) {
    return {
      ok: false,
      rawText: '',
      polishedText: '',
      sttProvider: null,
      sttModel: null,
      polishProvider: null,
      polishModel: null,
      error: 'Empty audio buffer.',
    };
  }
  if (input.audioBytes.length > MAX_VOICE_BYTES) {
    return {
      ok: false,
      rawText: '',
      polishedText: '',
      sttProvider: null,
      sttModel: null,
      polishProvider: null,
      polishModel: null,
      error: 'Audio exceeds 4 MB hard limit.',
    };
  }
  if (typeof input.durationSec === 'number' && input.durationSec > MAX_VOICE_DURATION_SEC) {
    return {
      ok: false,
      rawText: '',
      polishedText: '',
      sttProvider: null,
      sttModel: null,
      polishProvider: null,
      polishModel: null,
      error: 'Audio exceeds 120 second hard limit.',
    };
  }
  if (!isAllowedAudioMime(input.mimeType)) {
    return {
      ok: false,
      rawText: '',
      polishedText: '',
      sttProvider: null,
      sttModel: null,
      polishProvider: null,
      polishModel: null,
      error: `Unsupported audio MIME type: ${input.mimeType}`,
    };
  }

  const groqKey = (process.env.GROQ_API_KEY ?? '').trim();
  const cfAccount = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const cfToken = (process.env.CLOUDFLARE_AI_API_TOKEN ?? '').trim();
  const ext = input.mimeType.includes('ogg') ? 'ogg' : input.mimeType.includes('mp4') ? 'm4a' : 'webm';
  const safeName = input.filename || `voice.${ext}`;

  const errors: string[] = [];
  let rawText = '';
  let sttProvider: string | null = null;
  let sttModel: string | null = null;

  if (groqKey) {
    const p1 = await callGroqWhisper(input.audioBytes, input.mimeType, safeName, 'whisper-large-v3-turbo', groqKey);
    if (p1.ok) {
      rawText = p1.text;
      sttProvider = 'groq';
      sttModel = 'whisper-large-v3-turbo';
    } else {
      errors.push(p1.reason);
      const p2 = await callGroqWhisper(input.audioBytes, input.mimeType, safeName, 'whisper-large-v3', groqKey);
      if (p2.ok) {
        rawText = p2.text;
        sttProvider = 'groq';
        sttModel = 'whisper-large-v3';
      } else {
        errors.push(p2.reason);
      }
    }
  }

  if (!rawText && cfAccount && cfToken) {
    const cf = await callCloudflareWhisper(input.audioBytes, cfAccount, cfToken);
    if (cf.ok) {
      rawText = cf.text;
      sttProvider = 'cloudflare-workers-ai';
      sttModel = '@cf/openai/whisper-large-v3-turbo';
    } else {
      errors.push(cf.reason);
    }
  }

  if (!rawText) {
    return {
      ok: false,
      rawText: '',
      polishedText: '',
      sttProvider: null,
      sttModel: null,
      polishProvider: null,
      polishModel: null,
      error: errors.length > 0 ? `STT failed: ${errors.join(', ')}` : 'No STT provider configured (GROQ_API_KEY or Cloudflare AI).',
    };
  }

  const sanitizedRaw = sanitizeNoEmEnDashes(rawText);
  if (input.skipPolish) {
    return {
      ok: true,
      rawText: sanitizedRaw,
      polishedText: sanitizedRaw,
      sttProvider,
      sttModel,
      polishProvider: null,
      polishModel: null,
    };
  }

  const polished = await runWisprPolishPass(sanitizedRaw);
  return {
    ok: true,
    rawText: sanitizedRaw,
    polishedText: polished.text,
    sttProvider,
    sttModel,
    polishProvider: polished.provider,
    polishModel: polished.model,
  };
}
