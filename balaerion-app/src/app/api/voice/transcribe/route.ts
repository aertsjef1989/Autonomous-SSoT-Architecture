import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import {
  isAllowedAudioMime,
  MAX_VOICE_BYTES,
  MAX_VOICE_DURATION_SEC,
  transcribeAndPolishAudio,
} from '@/lib/voice/transcribe';

export const dynamic = 'force-dynamic';

/**
 * POST /api/voice/transcribe (Owner-Only, RAM-Only):
 * Accepts multipart audio upload (`file`), hard-capped at <= 4MB, <= 120s, and `audio/*` MIME allowlist.
 * Never persists audio to disk or Supabase Storage.
 */
export async function POST(request: NextRequest) {
  if (!isOwnerRequest(request)) {
    return NextResponse.json(
      { error: 'Unauthorized: Owner session required for Voice Input.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Expected multipart/form-data payload.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Missing audio file field.' }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'Audio recording is empty.' }, { status: 400 });
  }
  if (file.size > MAX_VOICE_BYTES) {
    return NextResponse.json({ error: 'Audio exceeds 4 MB hard limit.' }, { status: 413 });
  }

  const mimeType = file.type || 'audio/webm';
  if (!isAllowedAudioMime(mimeType)) {
    return NextResponse.json({ error: `Unsupported audio MIME type: ${mimeType}` }, { status: 415 });
  }

  const rawDuration = formData.get('durationSec');
  const durationSec = rawDuration ? Number(rawDuration) : undefined;
  if (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > MAX_VOICE_DURATION_SEC) {
    return NextResponse.json({ error: 'Audio exceeds 120 second hard limit.' }, { status: 413 });
  }

  const audioBytes = Buffer.from(await file.arrayBuffer());
  const result = await transcribeAndPolishAudio({
    audioBytes,
    mimeType,
    filename: file.name || 'dictation.webm',
    durationSec: typeof durationSec === 'number' && Number.isFinite(durationSec) ? durationSec : undefined,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || 'Voice transcription failed.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      rawText: result.rawText,
      polishedText: result.polishedText,
      sttProvider: result.sttProvider,
      sttModel: result.sttModel,
      polishProvider: result.polishProvider,
      polishModel: result.polishModel,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
