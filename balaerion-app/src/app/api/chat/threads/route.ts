import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { getOrCreateThread, normalizeChatLane } from '@/lib/chat/engine';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const CreateThreadSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  channel: z.enum(['web', 'telegram', 'unified']).optional(),
});

const PatchThreadSchema = z.object({
  threadId: z.string().uuid(),
  active_lane: z.enum(['auto', 'fast', 'reasoning', 'eu_sovereign', 'ssot_rag', 'career', 'panel']).optional(),
  voice_reply_mode: z.enum(['off', 'auto', 'on']).optional(),
  archived: z.boolean().optional(),
  title: z.string().min(1).max(100).optional(),
});

export async function GET(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json(
      { ok: true, dbConfigured: false, threads: [], messages: [] },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const threadId = req.nextUrl.searchParams.get('threadId');
  const { data: threads } = await db
    .from('chat_threads')
    .select('id, channel, title, active_lane, voice_reply_mode, archived, updated_at')
    .eq('archived', false)
    .order('updated_at', { ascending: false })
    .limit(30);

  let messages: Array<Record<string, unknown>> = [];
  if (threadId) {
    const { data: msgs } = await db
      .from('chat_messages')
      .select('id, role, content, lane, provider_id, model_id, input_modality, panel_meta, created_at')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true })
      .limit(50);
    messages = msgs ?? [];
  }

  return NextResponse.json(
    { ok: true, dbConfigured: true, threads: threads ?? [], messages },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = CreateThreadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid thread creation payload.' }, { status: 400 });
  }

  const created = await getOrCreateThread({
    channel: parsed.data.channel ?? 'web',
    titleHint: parsed.data.title ?? 'New Balerion Thread',
    forceNew: true,
  });

  if (!created) {
    return NextResponse.json({ ok: false, dbConfigured: false, thread: null }, { status: 200 });
  }

  return NextResponse.json({ ok: true, dbConfigured: true, thread: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = PatchThreadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid patch payload' }, { status: 400 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  const updateFields: Record<string, unknown> = {};
  if (parsed.data.active_lane) updateFields.active_lane = normalizeChatLane(parsed.data.active_lane);
  if (parsed.data.voice_reply_mode) updateFields.voice_reply_mode = parsed.data.voice_reply_mode;
  if (typeof parsed.data.archived === 'boolean') updateFields.archived = parsed.data.archived;
  if (parsed.data.title) updateFields.title = parsed.data.title;

  const { data, error } = await db
    .from('chat_threads')
    .update(updateFields)
    .eq('id', parsed.data.threadId)
    .select('id, title, active_lane, voice_reply_mode, archived')
    .single();

  if (error) {
    return NextResponse.json({ error: 'Failed to update thread.' }, { status: 400 });
  }

  return NextResponse.json({ ok: true, thread: data }, { status: 200 });
}
