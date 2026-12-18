import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { waitUntil } from '@vercel/functions';
import {
  isTelegramOwnerUserId,
  verifyTelegramSecretHeader,
} from '@/lib/auth/owner-guard';
import { draftFollowUpNote, runCareerCvTailor } from '@/lib/career/balerion-career';
import { findHiringManagerAndDraftDm } from '@/lib/career/hiring-manager';
import { type CareerArchetypeId } from '@/lib/career/master-cvs';
import {
  getOrCreateThread,
  normalizeChatLane,
  runOwnerChatTurn,
  type VoiceReplyMode,
} from '@/lib/chat/engine';
import { issueSingleUseGrant } from '@/lib/grants-store';
import { getBucketUsageSnapshot } from '@/lib/llm/router';
import { exportCvToPdfBuffer } from '@/lib/press/cv-exporters/pdf';
import { stripEmEnDashes } from '@/lib/press/cv-schema';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import { synthesizeVoiceReply } from '@/lib/voice/speak';
import {
  MAX_VOICE_BYTES,
  MAX_VOICE_DURATION_SEC,
  transcribeAndPolishAudio,
} from '@/lib/voice/transcribe';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TELEGRAM_MAX_MSG = 4096;

const globalDedupe = globalThis as unknown as {
  __balaerionTgUpdateIds?: Set<number>;
};

function markUpdateSeenInMemory(updateId: number): boolean {
  if (!globalDedupe.__balaerionTgUpdateIds) {
    globalDedupe.__balaerionTgUpdateIds = new Set();
  }
  const set = globalDedupe.__balaerionTgUpdateIds;
  if (set.has(updateId)) return false;
  if (set.size > 500) set.clear();
  set.add(updateId);
  return true;
}

function splitTelegramParagraphs(text: string, maxLen = TELEGRAM_MAX_MSG): string[] {
  const clean = stripEmEnDashes(text).trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const paragraphs = clean.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      for (let i = 0; i < para.length; i += maxLen - 50) {
        chunks.push(para.slice(i, i + maxLen - 50).trim());
      }
      continue;
    }
    const next = current ? `${current}\n\n${para}` : para;
    if (next.length > maxLen) {
      chunks.push(current.trim());
      current = para;
    } else {
      current = next;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

async function tgApiPost(method: string, body: Record<string, unknown>): Promise<Response | null> {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  if (!token) return null;

  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });

  if (res.status === 429) {
    const json = (await res.json().catch(() => ({}))) as { parameters?: { retry_after?: number } };
    const waitSec = Math.min(5, Number(json.parameters?.retry_after ?? 1));
    await new Promise((r) => setTimeout(r, waitSec * 1000));
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
  }
  return res;
}

async function sendChatAction(chatId: number | string, action: 'typing' | 'record_voice'): Promise<void> {
  try {
    await tgApiPost('sendChatAction', { chat_id: chatId, action });
  } catch {
    /* non-fatal */
  }
}

async function sendChunkedTelegramText(chatId: number | string, text: string): Promise<void> {
  const chunks = splitTelegramParagraphs(text, TELEGRAM_MAX_MSG);
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 1000)); // 1 msg/sec rate limit compliance
    }
    // Plain-text fallback guarantees delivery even with arbitrary markdown/code characters
    const res = await tgApiPost('sendMessage', {
      chat_id: chatId,
      text: chunks[i],
      disable_web_page_preview: true,
    });
    if (res && !res.ok) {
      await tgApiPost('sendMessage', {
        chat_id: chatId,
        text: chunks[i].slice(0, 3900),
        disable_web_page_preview: true,
      });
    }
  }
}

async function sendTelegramAudioBubble(
  chatId: number | string,
  replyText: string
): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  if (!token) return;

  await sendChatAction(chatId, 'record_voice');
  const tts = await synthesizeVoiceReply(replyText);
  if (!tts.ok || !tts.audioBuffer || !tts.telegramMethod || !tts.mimeType) {
    return; // Silent text-only degradation on TTS failure/429
  }

  const form = new FormData();
  form.append('chat_id', String(chatId));
  const fieldName = tts.telegramMethod === 'sendVoice' ? 'voice' : 'audio';
  const blob = new Blob([new Uint8Array(tts.audioBuffer)], { type: tts.mimeType });
  form.append(fieldName, blob, tts.filename || 'reply.ogg');

  try {
    await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/${tts.telegramMethod}`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    /* degrade silently to already-sent text reply */
  }
}

async function handleCareerCallback(chatId: number | string, action: string, targetId: string): Promise<void> {
  const db = getPrivateOpsClient();
  if (!db) {
    await sendChunkedTelegramText(chatId, 'Private Ops DB unconfigured (FINANCE_SUPABASE_* unset).');
    return;
  }

  if (action === 'followup') {
    const { data: app } = await db
      .from('career_applications')
      .select('id, company, title, applied_at, hiring_manager_name')
      .eq('id', targetId)
      .maybeSingle();
    if (!app) return;
    const note = await draftFollowUpNote({
      company: app.company,
      title: app.title,
      appliedDate: app.applied_at?.slice(0, 10) ?? 'last week',
      hiringManagerName: app.hiring_manager_name,
    });
    await sendChunkedTelegramText(chatId, `Follow-Up Draft (${app.company} - ${app.title}):\n\n${note}`);
    return;
  }

  const { data: job } = await db.from('career_jobs').select('*').eq('id', targetId).maybeSingle();
  if (!job) {
    await sendChunkedTelegramText(chatId, `Job ${targetId} not found.`);
    return;
  }

  if (action === 'skip') {
    await db.from('career_jobs').update({ triage_status: 'skipped' }).eq('id', targetId);
    await sendChunkedTelegramText(chatId, `Skipped: ${job.company} - ${job.title}`);
    return;
  }

  if (action === 'apply') {
    await db.from('career_applications').upsert(
      {
        job_id: job.id,
        company: job.company,
        title: job.title,
        track: job.track,
        status: 'applied',
        applied_at: new Date().toISOString(),
        last_status_change_at: new Date().toISOString(),
      },
      { onConflict: 'job_id' }
    );
    await sendChunkedTelegramText(
      chatId,
      `Marked Applied: ${job.company} - ${job.title}. Tap Draft HM DM for a 3-line outreach note.`
    );
    return;
  }

  if (action === 'dm') {
    await sendChatAction(chatId, 'typing');
    const triageJson = (job.triage_json ?? {}) as {
      hiringManagerSearchHint?: string;
      topReasons?: string[];
    };
    const hm = await findHiringManagerAndDraftDm({
      company: job.company,
      title: job.title,
      searchHint: triageJson.hiringManagerSearchHint,
      topReasons: triageJson.topReasons,
    });
    await db
      .from('career_applications')
      .update({
        hiring_manager_name: hm.hiringManagerName,
        hiring_manager_linkedin: hm.hiringManagerLinkedin,
        hiring_manager_dm_draft: hm.dmDraft,
      })
      .eq('job_id', job.id);

    const header = hm.hiringManagerName
      ? `HM Match: ${hm.hiringManagerName}${hm.hiringManagerLinkedin ? ` (${hm.hiringManagerLinkedin})` : ''}`
      : `HM Outreach Draft (${job.company})`;
    await sendChunkedTelegramText(chatId, `${header}\n\n${hm.dmDraft}`);
    return;
  }

  if (action === 'regen') {
    await sendChatAction(chatId, 'typing');
    const triageJson = (job.triage_json ?? {}) as { recommendedArchetype?: CareerArchetypeId };
    const archetypeId: CareerArchetypeId = triageJson.recommendedArchetype || 'track_a_revops_gtm';
    const tailored = await runCareerCvTailor({
      archetypeId,
      company: job.company,
      title: job.title,
      jdText: job.jd_raw || `${job.title} at ${job.company}`,
    });
    const pdfBuf = await exportCvToPdfBuffer(tailored.data);
    const { data: latest } = await db
      .from('career_cv_versions')
      .select('version_number')
      .eq('job_id', job.id)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextVer = (latest?.version_number ?? 0) + 1;
    const storagePath = `${new Date().toISOString().slice(0, 7)}/${job.id}_v${nextVer}.pdf`;
    await db.storage
      .from('career-cvs')
      .upload(storagePath, pdfBuf, { contentType: 'application/pdf', upsert: true });
    const { data: signed } = await db.storage
      .from('career-cvs')
      .createSignedUrl(storagePath, 60 * 60 * 24);

    await db.from('career_cv_versions').insert({
      job_id: job.id,
      version_number: nextVer,
      archetype_id: tailored.data.archetypeId,
      tailored_json: tailored.data,
      honest_gaps_note: tailored.data.honestGapsNote,
      storage_path: storagePath,
      sha256_pdf: crypto.createHash('sha256').update(pdfBuf).digest('hex'),
      llm_provider: tailored.provider,
      llm_model: tailored.model,
    });

    await sendChunkedTelegramText(
      chatId,
      `Regenerated CV v${nextVer} for ${job.company} - ${job.title}.\n${signed?.signedUrl ? `Signed PDF (24h): ${signed.signedUrl}` : 'Saved to career-cvs bucket.'}`
    );
  }
}

async function handleGrantCallback(chatId: number | string, action: string, refId: string): Promise<void> {
  if (action === 'approve') {
    const issued = await issueSingleUseGrant({ tokenBudgetWeighted: 12000, callsBudget: 25, ttlHours: 48 });
    if (!issued.ok) {
      await sendChunkedTelegramText(chatId, `Grant mint failed: ${issued.error}`);
      return;
    }
    await sendChunkedTelegramText(
      chatId,
      `Grant Approved (ref ${refId || 'manual'}):\nCode: ${issued.code}\nExpires: ${issued.expiresAt}`
    );
    return;
  }
  await sendChunkedTelegramText(chatId, `Grant request ${refId || ''} denied.`);
}

async function handleStatusCommand(chatId: number | string): Promise<void> {
  const buckets = getBucketUsageSnapshot();
  const topBuckets = buckets
    .slice(0, 8)
    .map(
      (b) =>
        `- ${b.providerId}:${b.modelId} | today=${b.callsToday} month=${b.callsMonth} 429=${b.errors429Today} http=${b.lastHttpStatus ?? '-'}${b.circuitOpen ? ' [COOLDOWN]' : ''}`
    )
    .join('\n');

  const db = getPrivateOpsClient();
  let opsSummary = 'Private Ops DB: Unconfigured (FINANCE_SUPABASE_* unset)';
  if (db) {
    const [reconRes, careerRes] = await Promise.all([
      db.from('v_bank_reconciliation').select('status, expected_bank_cash, variance_eur').maybeSingle(),
      db.from('v_career_pipeline_summary').select('applied_count, interviewing_count, offer_count').maybeSingle(),
    ]);
    const r = reconRes.data;
    const c = careerRes.data;
    opsSummary = [
      `Finance OS: ${r?.status ?? 'NO_SNAPSHOT'} | Expected Cash: EUR ${Number(r?.expected_bank_cash ?? 0).toFixed(2)} | Var: EUR ${Number(r?.variance_eur ?? 0).toFixed(2)}`,
      `Career OS: Applied=${c?.applied_count ?? 0} | Interviewing=${c?.interviewing_count ?? 0} | Offers=${c?.offer_count ?? 0}`,
    ].join('\n');
  }

  await sendChunkedTelegramText(
    chatId,
    `Balerion Operational Status\n\n${opsSummary}\n\nActive LLM Buckets:\n${topBuckets || '- No bucket calls recorded in current instance yet.'}`
  );
}

interface TelegramUpdate {
  update_id?: number;
  callback_query?: {
    id?: string;
    data?: string;
    from?: { id?: number };
    message?: { chat?: { id?: number } };
  };
  message?: {
    chat?: { id?: number };
    from?: { id?: number };
    text?: string;
    voice?: {
      file_id?: string;
      file_size?: number;
      duration?: number;
      mime_type?: string;
    };
  };
}

async function processOwnerTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const updateId = typeof update.update_id === 'number' ? update.update_id : null;

  // Dedupe via in-memory set AND Private Ops DB unique `telegram_update_id`
  if (updateId !== null) {
    if (!markUpdateSeenInMemory(updateId)) return;
    const db = getPrivateOpsClient();
    if (db) {
      const { data: existing } = await db
        .from('chat_messages')
        .select('id')
        .eq('telegram_update_id', updateId)
        .maybeSingle();
      if (existing) return;
    }
  }

  // 1. Callback buttons (`career:*` and `grant:*`)
  if (update.callback_query) {
    const cb = update.callback_query;
    const chatId = cb.message?.chat?.id ?? (process.env.TELEGRAM_OWNER_ID ?? '');
    if (cb.id) {
      await tgApiPost('answerCallbackQuery', { callback_query_id: cb.id });
    }
    const [ns, action, targetId = ''] = (cb.data || '').split(':');
    if (ns === 'career' && action && targetId) {
      await handleCareerCallback(chatId, action, targetId);
    } else if (ns === 'grant' && action) {
      await handleGrantCallback(chatId, action, targetId);
    }
    return;
  }

  const msg = update.message;
  if (!msg || !msg.chat?.id) return;
  const chatId = msg.chat.id;
  const externalChatId = String(chatId);

  // 2. Voice notes (`message.voice`) - owner already verified BEFORE any `getFile` call!
  if (msg.voice?.file_id) {
    const fileSize = msg.voice.file_size ?? 0;
    const duration = msg.voice.duration ?? 0;
    if (fileSize > MAX_VOICE_BYTES) {
      await sendChunkedTelegramText(chatId, 'Voice note rejected: exceeds 4 MB limit.');
      return;
    }
    if (duration > MAX_VOICE_DURATION_SEC) {
      await sendChunkedTelegramText(chatId, 'Voice note rejected: exceeds 120 second limit.');
      return;
    }

    await sendChatAction(chatId, 'typing');
    const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
    const getFileRes = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/getFile?file_id=${encodeURIComponent(msg.voice.file_id)}`,
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!getFileRes.ok) {
      await sendChunkedTelegramText(chatId, 'Failed to fetch voice note metadata from Telegram.');
      return;
    }
    const fileMeta = (await getFileRes.json()) as { result?: { file_path?: string } };
    const filePath = fileMeta.result?.file_path;
    if (!filePath) return;

    const audioResp = await fetch(
      `https://api.telegram.org/file/bot${encodeURIComponent(token)}/${filePath}`,
      { signal: AbortSignal.timeout(15_000) }
    );
    if (!audioResp.ok) {
      await sendChunkedTelegramText(chatId, 'Failed to download voice note audio.');
      return;
    }

    const audioBytes = Buffer.from(await audioResp.arrayBuffer());
    const stt = await transcribeAndPolishAudio({
      audioBytes,
      mimeType: msg.voice.mime_type || 'audio/ogg',
      filename: 'telegram_voice.ogg',
      durationSec: duration || undefined,
    });

    if (!stt.ok || !stt.polishedText) {
      await sendChunkedTelegramText(chatId, `Voice transcription unavailable: ${stt.error ?? 'STT failed'}`);
      return;
    }

    // Echo 1-line transcript so Owner can verify what was heard
    await sendChunkedTelegramText(chatId, `Heard: "${stt.polishedText}"`);

    const thread = await getOrCreateThread({
      channel: 'telegram',
      externalChatId,
      titleHint: stt.polishedText.slice(0, 60),
    });
    const activeLane = thread?.active_lane ?? 'auto';
    const voiceMode: VoiceReplyMode = thread?.voice_reply_mode ?? 'auto';

    await sendChatAction(chatId, 'typing');
    const turn = await runOwnerChatTurn({
      prompt: stt.polishedText,
      lane: activeLane,
      channel: 'telegram',
      threadId: thread?.id ?? null,
      externalChatId,
      inputModality: 'voice',
      telegramUpdateId: updateId,
    });

    await sendChunkedTelegramText(chatId, turn.reply);
    if (voiceMode === 'auto' || voiceMode === 'on') {
      await sendTelegramAudioBubble(chatId, turn.reply);
    }
    return;
  }

  // 3. Slash commands & free-text multi-turn chat
  const text = (msg.text ?? '').trim();
  if (!text) return;

  if (text === '/new') {
    await getOrCreateThread({
      channel: 'telegram',
      externalChatId,
      titleHint: 'Telegram Session',
      forceNew: true,
    });
    await sendChunkedTelegramText(chatId, 'Started a fresh Balerion chat thread (lane=auto, voice=auto).');
    return;
  }

  if (text === '/status') {
    await handleStatusCommand(chatId);
    return;
  }

  if (text.startsWith('/lane')) {
    const arg = text.replace(/^\/lane\s*/i, '').trim();
    if (!arg) {
      await sendChunkedTelegramText(
        chatId,
        'Usage: /lane <auto|fast|reasoning|eu_sovereign|ssot_rag|career|panel>'
      );
      return;
    }
    const nextLane = normalizeChatLane(arg);
    const thread = await getOrCreateThread({ channel: 'telegram', externalChatId });
    const db = getPrivateOpsClient();
    if (db && thread) {
      await db.from('chat_threads').update({ active_lane: nextLane }).eq('id', thread.id);
    }
    await sendChunkedTelegramText(chatId, `Active lane set to: ${nextLane}`);
    return;
  }

  if (text.startsWith('/voice')) {
    const arg = text.replace(/^\/voice\s*/i, '').trim().toLowerCase();
    if (arg !== 'off' && arg !== 'auto' && arg !== 'on') {
      await sendChunkedTelegramText(
        chatId,
        'Usage: /voice off | auto | on (default auto = attach voice reply only to voice notes).'
      );
      return;
    }
    const thread = await getOrCreateThread({ channel: 'telegram', externalChatId });
    const db = getPrivateOpsClient();
    if (db && thread) {
      await db.from('chat_threads').update({ voice_reply_mode: arg }).eq('id', thread.id);
    }
    await sendChunkedTelegramText(chatId, `Voice reply mode set to: ${arg}`);
    return;
  }

  if (text.startsWith('/panel')) {
    const question = text.replace(/^\/panel\s*/i, '').trim();
    if (!question) {
      await sendChunkedTelegramText(chatId, 'Usage: /panel <your question>');
      return;
    }
    await sendChatAction(chatId, 'typing');
    const thread = await getOrCreateThread({
      channel: 'telegram',
      externalChatId,
      titleHint: question.slice(0, 60),
    });
    const turn = await runOwnerChatTurn({
      prompt: question,
      lane: 'panel',
      channel: 'telegram',
      threadId: thread?.id ?? null,
      externalChatId,
      inputModality: 'text',
      telegramUpdateId: updateId,
    });
    await sendChunkedTelegramText(chatId, turn.reply);
    if (thread?.voice_reply_mode === 'on') {
      await sendTelegramAudioBubble(chatId, turn.reply);
    }
    return;
  }

  // Free-text multi-turn chat
  await sendChatAction(chatId, 'typing');
  const thread = await getOrCreateThread({
    channel: 'telegram',
    externalChatId,
    titleHint: text.slice(0, 60),
  });
  const activeLane = thread?.active_lane ?? 'auto';
  const turn = await runOwnerChatTurn({
    prompt: text,
    lane: activeLane,
    channel: 'telegram',
    threadId: thread?.id ?? null,
    externalChatId,
    inputModality: 'text',
    telegramUpdateId: updateId,
  });

  await sendChunkedTelegramText(chatId, turn.reply);
  if (thread?.voice_reply_mode === 'on') {
    await sendTelegramAudioBubble(chatId, turn.reply);
  }
}

/**
 * Single Unified Telegram Webhook (`/api/telegram/webhook`):
 * Security invariants:
 * 1) Timing-safe `x-telegram-bot-api-secret-token` check (HTTP 401 on mismatch).
 * 2) Strict `from.id === Number(TELEGRAM_OWNER_ID)` check BEFORE any `getFile`, STT, TTS, LLM, or DB call.
 * 3) Async background processing via `waitUntil` from `@vercel/functions`.
 */
export async function POST(req: NextRequest) {
  if (!verifyTelegramSecretHeader(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const fromId = update.callback_query?.from?.id ?? update.message?.from?.id;
  if (!isTelegramOwnerUserId(fromId)) {
    // Silently drop non-owner messages/callbacks/voice notes BEFORE any getFile, STT, TTS, LLM, or DB call
    return NextResponse.json({ ok: true, ignored: true }, { status: 200 });
  }

  waitUntil(
    processOwnerTelegramUpdate(update).catch(() => {
      /* background error isolated from Telegram 200 ACK */
    })
  );

  return NextResponse.json({ ok: true }, { status: 200 });
}
