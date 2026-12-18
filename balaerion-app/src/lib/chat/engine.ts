import 'server-only';
import { retrieveWorkspaceContext, type GroundedCitation } from '@/lib/llm/hybrid-retrieval';
import { runThreeModelPanelMerge, type PanelMemberResult } from '@/lib/llm/panel';
import { dispatchLlmRequest, type LlmMessage } from '@/lib/llm/router';
import { stripEmEnDashes } from '@/lib/press/cv-schema';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export type ChatLane =
  | 'auto'
  | 'fast'
  | 'reasoning'
  | 'eu_sovereign'
  | 'ssot_rag'
  | 'career'
  | 'panel';

export type VoiceReplyMode = 'off' | 'auto' | 'on';

export const VALID_CHAT_LANES: readonly ChatLane[] = [
  'auto',
  'fast',
  'reasoning',
  'eu_sovereign',
  'ssot_rag',
  'career',
  'panel',
];

export function normalizeChatLane(raw: unknown): ChatLane {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if ((VALID_CHAT_LANES as readonly string[]).includes(s)) return s as ChatLane;
  if (s === 'eu' || s === 'safe') return 'eu_sovereign';
  if (s === 'general') return 'auto';
  return 'auto';
}

export interface ChatTurnResult {
  ok: boolean;
  replay: boolean;
  threadId: string | null;
  lane: ChatLane;
  providerId: string | null;
  modelId: string | null;
  reply: string;
  citations: GroundedCitation[];
  panelMembers?: PanelMemberResult[];
  fallbackReason?: string | null;
}

export async function getOrCreateThread(opts: {
  threadId?: string | null;
  channel: 'web' | 'telegram' | 'unified';
  externalChatId?: string | null;
  titleHint?: string;
  forceNew?: boolean;
}): Promise<{
  id: string;
  title: string;
  active_lane: ChatLane;
  voice_reply_mode: VoiceReplyMode;
} | null> {
  const db = getPrivateOpsClient();
  if (!db) return null;

  if (opts.threadId && !opts.forceNew) {
    const { data } = await db
      .from('chat_threads')
      .select('id, title, active_lane, voice_reply_mode')
      .eq('id', opts.threadId)
      .maybeSingle();
    if (data) {
      return {
        id: data.id,
        title: data.title,
        active_lane: normalizeChatLane(data.active_lane),
        voice_reply_mode: (data.voice_reply_mode as VoiceReplyMode) || 'auto',
      };
    }
  }

  if (opts.externalChatId && !opts.forceNew) {
    const { data } = await db
      .from('chat_threads')
      .select('id, title, active_lane, voice_reply_mode')
      .eq('external_chat_id', opts.externalChatId)
      .eq('archived', false)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) {
      return {
        id: data.id,
        title: data.title,
        active_lane: normalizeChatLane(data.active_lane),
        voice_reply_mode: (data.voice_reply_mode as VoiceReplyMode) || 'auto',
      };
    }
  }

  if (opts.externalChatId && opts.forceNew) {
    await db
      .from('chat_threads')
      .update({ archived: true })
      .eq('external_chat_id', opts.externalChatId)
      .eq('archived', false);
  }

  const title = (opts.titleHint || 'Balerion Session').slice(0, 80);
  const { data: created } = await db
    .from('chat_threads')
    .insert({
      channel: opts.channel,
      external_chat_id: opts.externalChatId ?? null,
      title,
      active_lane: 'auto',
      voice_reply_mode: 'auto',
    })
    .select('id, title, active_lane, voice_reply_mode')
    .single();

  if (!created) return null;
  return {
    id: created.id,
    title: created.title,
    active_lane: normalizeChatLane(created.active_lane),
    voice_reply_mode: (created.voice_reply_mode as VoiceReplyMode) || 'auto',
  };
}

export async function loadRecentThreadHistory(threadId: string, limit = 16): Promise<LlmMessage[]> {
  const db = getPrivateOpsClient();
  if (!db) return [];
  const { data } = await db
    .from('chat_messages')
    .select('role, content')
    .eq('thread_id', threadId)
    .in('role', ['user', 'assistant'])
    .order('created_at', { ascending: false })
    .limit(limit);

  if (!Array.isArray(data)) return [];
  return [...data]
    .reverse()
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: String(m.content || '').slice(0, 4000),
    }));
}

/**
 * Shared multi-turn chat engine for Web (`/chat`) and unified Telegram (`/api/telegram/webhook`).
 * Maintains last-16 turn window in Air-Gapped Private Ops DB (Owner-only).
 */
export async function runOwnerChatTurn(input: {
  prompt: string;
  lane: ChatLane;
  channel: 'web' | 'telegram' | 'unified';
  threadId?: string | null;
  externalChatId?: string | null;
  inputModality?: 'text' | 'voice';
  telegramUpdateId?: number | null;
  inlineHistory?: LlmMessage[];
  preferredProviderId?: string;
}): Promise<ChatTurnResult> {
  const cleanPrompt = input.prompt.trim().slice(0, 12_000);
  const thread = await getOrCreateThread({
    threadId: input.threadId,
    channel: input.channel,
    externalChatId: input.externalChatId,
    titleHint: cleanPrompt.slice(0, 60),
  });

  const db = getPrivateOpsClient();
  const dbHistory = thread ? await loadRecentThreadHistory(thread.id, 16) : [];
  const history = dbHistory.length > 0 ? dbHistory : (input.inlineHistory ?? []).slice(-16);

  if (db && thread) {
    await db.from('chat_messages').insert({
      thread_id: thread.id,
      role: 'user',
      content: cleanPrompt,
      lane: input.lane,
      input_modality: input.inputModality ?? 'text',
      telegram_update_id: input.telegramUpdateId ?? null,
    });
  }

  let citations: GroundedCitation[] = [];
  let extraContext = '';

  if (input.lane === 'ssot_rag') {
    const retrieved = await retrieveWorkspaceContext({
      query: cleanPrompt,
      pillar: 'ssot',
      market: 'ALL',
      topK: 5,
      authorizedForLiveCorpus: true,
    });
    citations = retrieved.citations;
    if (citations.length > 0) {
      extraContext = `\n\n[SSoT GROUNDED CONTEXT]\n${citations
        .map((c) => `[${c.docId}] (${c.market}) ${c.title}: ${c.snippet}`)
        .join('\n\n')}\n[END CONTEXT]\nCite sources inline as [DOC_ID].`;
    }
  } else if (input.lane === 'career' && db) {
    const [summaryRes, queueRes] = await Promise.all([
      db.from('v_career_pipeline_summary').select('*').maybeSingle(),
      db.from('v_career_fresh_queue').select('company, title, fit_score, track').order('fit_score', { ascending: false }).limit(5),
    ]);
    extraContext = `\n\n[CAREER OS CONTEXT]\nSummary: ${JSON.stringify(summaryRes.data ?? {})}\nTop Queue: ${JSON.stringify(queueRes.data ?? [])}\n[END CONTEXT]`;
  }

  const systemPrompt = `You are Balerion, Jef Aerts's personal systems engineering, GTM/RevOps, SSoT, Career OS, and Lisbon Finance OS copilot. Be sharp, concise, accurate, and actionable. NEVER use em dashes or en dashes.${extraContext}`;

  // 3-Model Panel Merge lane (Owner-only)
  if (input.lane === 'panel') {
    const panel = await runThreeModelPanelMerge({
      prompt: cleanPrompt,
      systemPrompt,
      history,
    });
    const cleanReply = stripEmEnDashes(panel.mergedAnswer);
    if (db && thread) {
      await db.from('chat_messages').insert({
        thread_id: thread.id,
        role: 'assistant',
        content: cleanReply,
        lane: 'panel',
        provider_id: panel.synthesizerProvider,
        model_id: panel.synthesizerModel,
        panel_meta: { members: panel.members, succeededCount: panel.succeededCount },
      });
    }
    return {
      ok: panel.ok,
      replay: !panel.ok,
      threadId: thread?.id ?? null,
      lane: 'panel',
      providerId: panel.synthesizerProvider,
      modelId: panel.synthesizerModel,
      reply: cleanReply,
      citations,
      panelMembers: panel.members,
    };
  }

  // Standard single-lane dispatch with per-(provider,model) bucket failover
  const routerLane = input.lane === 'eu_sovereign' ? 'eu' : 'general';
  const preferredProviderId =
    input.preferredProviderId ||
    (input.lane === 'eu_sovereign'
      ? 'mistral'
      : input.lane === 'fast'
        ? 'cerebras'
        : input.lane === 'reasoning'
          ? 'nvidia-nim'
          : 'groq');

  const modelOverride =
    input.lane === 'fast'
      ? 'qwen-3.8-27b'
      : input.lane === 'reasoning'
        ? 'qwen/qwen4-35b-a3b'
        : undefined;

  const messages: LlmMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-16),
    { role: 'user', content: cleanPrompt },
  ];

  const dispatched = await dispatchLlmRequest({
    lane: routerLane,
    preferredProviderId,
    modelOverride,
    mode: `chat_${input.lane}`,
    messages,
    maxOutputTokens: 1200,
    temperature: input.lane === 'reasoning' ? 0.15 : 0.25,
    privateZdrOnly: true,
  });

  const cleanReply = stripEmEnDashes(dispatched.content);
  if (db && thread) {
    await db.from('chat_messages').insert({
      thread_id: thread.id,
      role: 'assistant',
      content: cleanReply,
      lane: input.lane,
      provider_id: dispatched.providerId,
      model_id: dispatched.pinnedModelId,
    });
  }

  return {
    ok: dispatched.ok,
    replay: dispatched.replay,
    threadId: thread?.id ?? null,
    lane: input.lane,
    providerId: dispatched.providerId,
    modelId: dispatched.pinnedModelId,
    reply: cleanReply,
    citations,
    fallbackReason: dispatched.fallbackReason ?? null,
  };
}
