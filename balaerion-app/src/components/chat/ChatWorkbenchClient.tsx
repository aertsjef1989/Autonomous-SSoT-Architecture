'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Copy, Check, Plus, Send, Sparkles, Layers } from 'lucide-react';
import { VoiceDictateButton } from '@/components/voice/VoiceDictateButton';

type ChatLane = 'auto' | 'fast' | 'reasoning' | 'eu_sovereign' | 'ssot_rag' | 'career' | 'panel';

interface ThreadSummary {
  id: string;
  channel: string;
  title: string;
  active_lane: string;
  voice_reply_mode: string;
  updated_at: string;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string | null;
  model?: string | null;
  lane?: string | null;
  replay?: boolean;
}

const LANE_OPTIONS: Array<{ id: ChatLane; label: string; ownerOnly?: boolean }> = [
  { id: 'auto', label: 'Auto (Tier A-D)' },
  { id: 'fast', label: 'Fast (Cerebras/Groq)' },
  { id: 'reasoning', label: 'Reasoning (NIM/Qwen)' },
  { id: 'eu_sovereign', label: 'EU Sovereign' },
  { id: 'ssot_rag', label: 'SSoT RAG (265 Docs)' },
  { id: 'career', label: 'Career OS', ownerOnly: true },
  { id: 'panel', label: 'Panel (3x AI Merge)', ownerOnly: true },
];

export function ChatWorkbenchClient({
  role,
  dbConfigured,
}: {
  role: 'owner' | 'grant' | 'visitor';
  dbConfigured: boolean;
}) {
  const isOwner = role === 'owner';
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [lane, setLane] = useState<ChatLane>('auto');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: isOwner
        ? 'Balerion Owner Live Chat ready. Pick a lane, toggle Panel (3x AI Merge), or press Alt+Space to dictate via Wispr Flow voice input.'
        : role === 'grant'
          ? 'Live Visitor Grant active (ephemeral quota-capped chat). Panel 3x AI, Voice, and Private Ops threads remain Owner-only.'
          : 'Public Demo Replay Mode active (zero LLM, Voice, or Private Ops DB calls). Unlock Owner Console on /admin or redeem a grant on /redeem.',
      provider: isOwner ? 'balerion-router' : 'replay',
      model: isOwner ? 'per-bucket-fanout' : 'synthetic',
    },
  ]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = useCallback(async () => {
    if (!isOwner || !dbConfigured) return;
    const res = await fetch('/api/chat/threads', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.threads)) {
      setThreads(data.threads);
    }
  }, [dbConfigured, isOwner]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function selectThread(thread: ThreadSummary) {
    setActiveThreadId(thread.id);
    setLane((thread.active_lane as ChatLane) || 'auto');
    const res = await fetch(`/api/chat/threads?threadId=${encodeURIComponent(thread.id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.messages)) {
      setMessages(
        data.messages.map((m: Record<string, unknown>) => ({
          id: String(m.id),
          role: m.role === 'user' ? 'user' : 'assistant',
          content: String(m.content || ''),
          provider: m.provider_id ? String(m.provider_id) : null,
          model: m.model_id ? String(m.model_id) : null,
          lane: m.lane ? String(m.lane) : null,
        }))
      );
    }
  }

  async function handleNewThread() {
    setActiveThreadId(null);
    setMessages([]);
    if (isOwner && dbConfigured) {
      const res = await fetch('/api/chat/threads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New Balerion Session', channel: 'web' }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.thread?.id) {
          setActiveThreadId(data.thread.id);
          void loadThreads();
        }
      }
    }
  }

  async function sendPrompt(promptText: string, modality: 'text' | 'voice' = 'text') {
    const clean = promptText.trim();
    if (!clean || streaming) return;

    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', content: clean };
    const assistantId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', lane },
    ]);
    setInput('');
    setStreaming(true);

    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          prompt: clean,
          chatLane: lane,
          lane: lane === 'eu_sovereign' ? 'eu' : 'general',
          threadId: isOwner ? activeThreadId : undefined,
          inputModality: modality,
          stream: true,
          history: historyPayload,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const eventLine = frame.split('\n').find((l) => l.startsWith('event: '));
            const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            const eventType = eventLine ? eventLine.slice(7).trim() : 'message';
            const parsed = JSON.parse(dataLine.slice(6));

            if (eventType === 'meta') {
              if (parsed.threadId && !activeThreadId) {
                setActiveThreadId(parsed.threadId);
                void loadThreads();
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        provider: parsed.provider ?? null,
                        model: parsed.model ?? null,
                        lane: parsed.lane ?? lane,
                        replay: Boolean(parsed.replay),
                      }
                    : m
                )
              );
            } else if (eventType === 'delta' && typeof parsed.text === 'string') {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + parsed.text } : m))
              );
            } else if (eventType === 'done' && typeof parsed.reply === 'string') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: parsed.reply,
                        provider: parsed.provider ?? m.provider,
                        model: parsed.model ?? m.model,
                      }
                    : m
                )
              );
            }
          }
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: data.reply || data.error || `HTTP ${res.status}`,
                  provider: data.provider ?? null,
                  model: data.model ?? null,
                  replay: Boolean(data.replay),
                }
              : m
          )
        );
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: 'Network error communicating with Balerion chat.' } : m
        )
      );
    } finally {
      setStreaming(false);
    }
  }

  async function copyContent(msg: ChatMsg) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="tw-pillar grid min-h-[72vh] grid-cols-1 overflow-hidden rounded-xl border border-[#232836] bg-[#0B0C10] text-[#F2F5F9] md:grid-cols-[240px_1fr]">
      {/* Thread Sidebar (Owner Live + Private Ops DB) */}
      <aside className="flex flex-col border-b border-[#232836] bg-[#11141B] p-3 md:border-r md:border-b-0">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-mono text-xs font-semibold text-[#21E0DC]">BALERION CHAT</span>
          {isOwner && (
            <button
              type="button"
              onClick={handleNewThread}
              className="inline-flex items-center gap-1 rounded-md border border-[#232836] bg-[#171B24] px-2 py-1 text-[11px] text-white hover:border-[#21E0DC]/60"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          )}
        </div>

        <div className="mb-3 rounded-lg border border-[#232836] bg-[#0B0C10] p-2 font-mono text-[11px] text-[#8C9690]">
          Role: <span className="text-[#21E0DC]">{role.toUpperCase()}</span>
          <br />
          Threads DB: {isOwner && dbConfigured ? 'Private Ops Live' : 'Ephemeral'}
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {threads.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectThread(t)}
              className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                activeThreadId === t.id
                  ? 'border-[#21E0DC]/60 bg-[#21E0DC]/10 text-white'
                  : 'border-transparent bg-transparent text-[#B9C0CE] hover:bg-[#171B24]'
              }`}
            >
              <div className="truncate font-medium">{t.title}</div>
              <div className="mt-0.5 font-mono text-[10px] text-[#7A828F]">
                {t.channel} | {t.active_lane}
              </div>
            </button>
          ))}
          {threads.length === 0 && (
            <p className="m-0 px-1 text-[11px] text-[#7A828F]">
              {isOwner
                ? dbConfigured
                  ? 'No saved threads yet. Telegram and Web threads appear here.'
                  : 'Set FINANCE_SUPABASE_* to persist Web + Telegram threads.'
                : 'Persistent threads require Owner session.'}
            </p>
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section className="flex flex-col">
        {/* Lane Switcher + Panel Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232836] bg-[#15171F] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {LANE_OPTIONS.filter((opt) => isOwner || !opt.ownerOnly).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLane(opt.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  lane === opt.id
                    ? opt.id === 'panel'
                      ? 'border-0 bg-[#F0245C] text-white'
                      : 'border-0 bg-[#21E0DC] text-[#0B0C10]'
                    : 'border border-[#232836] bg-[#0B0C10] text-[#B9C0CE] hover:border-[#21E0DC]/50'
                }`}
              >
                {opt.id === 'panel' ? <Layers className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Message Stream (XSS-Safe react-markdown, zero dangerouslySetInnerHTML) */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'border-[#21E0DC]/40 bg-[#21E0DC]/10 text-white'
                    : 'border-[#232836] bg-[#15171F] text-[#E9ECF2]'
                }`}
              >
                <div className="prose prose-invert max-w-none text-sm">
                  <ReactMarkdown>{m.content || (streaming ? '...' : '')}</ReactMarkdown>
                </div>
                {m.role === 'assistant' && m.content && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#232836] pt-2 font-mono text-[10px] text-[#7A828F]">
                    <span>
                      {m.replay ? 'REPLAY' : `${m.provider || 'router'} / ${m.model || 'bucket'}`}
                      {m.lane ? ` | lane=${m.lane}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyContent(m)}
                      className="inline-flex items-center gap-1 border-0 bg-transparent text-[10px] text-[#21E0DC]"
                    >
                      {copiedId === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedId === m.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        {/* Composer + VoiceDictateButton (Alt+Space) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input, 'text');
          }}
          className="border-t border-[#232836] bg-[#11141B] p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            {isOwner && (
              <VoiceDictateButton
                disabled={streaming}
                onTranscript={(polished) => {
                  setInput((prev) => (prev ? `${prev} ${polished}` : polished));
                }}
              />
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isOwner
                  ? 'Ask Balerion (or press Alt+Space to dictate)...'
                  : 'Try Demo Replay or unlock Owner Console on /admin...'
              }
              className="min-w-[200px] flex-1 rounded-lg border border-[#232836] bg-[#0B0C10] px-3 py-2.5 text-sm text-white"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-[#21E0DC] px-4 py-2.5 text-xs font-bold text-[#0B0C10] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {streaming ? 'Streaming...' : lane === 'panel' ? 'Run 3x Panel' : 'Send'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
