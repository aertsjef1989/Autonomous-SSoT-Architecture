import 'server-only';
import { buildEffectiveRegistry, isProviderConfiguredAndEnabled } from './registry';
import { dispatchLlmRequest, type LlmMessage } from './router';

export interface PanelMemberResult {
  providerId: string;
  modelId: string;
  ok: boolean;
  content: string;
  latencyMs: number;
  error?: string;
}

export interface PanelMergeResult {
  ok: boolean;
  mergedAnswer: string;
  synthesizerProvider: string | null;
  synthesizerModel: string | null;
  members: PanelMemberResult[];
  succeededCount: number;
}

const PREFERRED_PANEL_SEATS: Array<{ providerId: string; modelId: string }> = [
  { providerId: 'groq', modelId: 'openai/gpt-oss-120b' },
  { providerId: 'cerebras', modelId: 'qwen-3.8-27b' },
  { providerId: 'gemini', modelId: 'gemini-3.5-flash-lite' },
  { providerId: 'nvidia-nim', modelId: 'qwen/qwen4-35b-a3b' },
  { providerId: 'cohere', modelId: 'command-a-03-2025' },
];

function stripEmEnDashes(text: string): string {
  return text.replace(/[\u2014\u2013]/g, '-');
}

function selectThreeDistinctBuckets(env: NodeJS.ProcessEnv = process.env): Array<{ providerId: string; modelId: string }> {
  const registry = buildEffectiveRegistry(undefined, env);
  const configuredMap = new Map(
    registry
      .filter((p) => p.lane === 'general' && isProviderConfiguredAndEnabled(p, env))
      .map((p) => [p.id, p])
  );

  const selected: Array<{ providerId: string; modelId: string }> = [];
  for (const seat of PREFERRED_PANEL_SEATS) {
    if (selected.length >= 3) break;
    const cfg = configuredMap.get(seat.providerId);
    if (!cfg) continue;
    if (selected.some((s) => s.providerId === seat.providerId)) continue;
    selected.push({
      providerId: cfg.id,
      modelId: cfg.supportedModels?.includes(seat.modelId) ? seat.modelId : cfg.pinnedModelId,
    });
  }

  // If fewer than 3 distinct providers configured, fill remaining seats with distinct model buckets
  if (selected.length < 3) {
    for (const cfg of Array.from(configuredMap.values())) {
      const models = cfg.supportedModels ?? [cfg.pinnedModelId];
      for (const m of models) {
        if (selected.length >= 3) break;
        if (!selected.some((s) => s.providerId === cfg.id && s.modelId === m)) {
          selected.push({ providerId: cfg.id, modelId: m });
        }
      }
    }
  }
  return selected.slice(0, 3);
}

async function runSingleSeatWithTimeout(
  seat: { providerId: string; modelId: string },
  messages: LlmMessage[],
  timeoutMs = 20_000
): Promise<PanelMemberResult> {
  const started = Date.now();
  const timeoutPromise = new Promise<PanelMemberResult>((resolve) =>
    setTimeout(
      () =>
        resolve({
          providerId: seat.providerId,
          modelId: seat.modelId,
          ok: false,
          content: '',
          latencyMs: Date.now() - started,
          error: 'Panel seat timeout (20s)',
        }),
      timeoutMs
    )
  );

  const workPromise = dispatchLlmRequest({
    lane: 'general',
    preferredProviderId: seat.providerId,
    modelOverride: seat.modelId,
    mode: 'panel_member',
    messages,
    maxOutputTokens: 700,
    temperature: 0.25,
    privateZdrOnly: true,
  }).then((res) => ({
    providerId: res.providerId ?? seat.providerId,
    modelId: res.pinnedModelId ?? seat.modelId,
    ok: res.ok && !res.replay && Boolean(res.content),
    content: stripEmEnDashes(res.content),
    latencyMs: Date.now() - started,
    error: res.replay ? res.fallbackReason : undefined,
  }));

  return Promise.race([workPromise, timeoutPromise]);
}

/**
 * 3-Model Panel Merge (Owner-Only):
 * Runs the user prompt concurrently across 3 distinct (provider, model) buckets (20s timeout each),
 * then executes a 4th synthesizer pass to produce a single merged answer plus consensus/dissent bullets.
 * Degrades cleanly if 1-2 buckets fail.
 */
export async function runThreeModelPanelMerge(input: {
  prompt: string;
  systemPrompt?: string;
  history?: LlmMessage[];
}): Promise<PanelMergeResult> {
  const seats = selectThreeDistinctBuckets();
  const baseSystem =
    input.systemPrompt ||
    'You are a senior systems architect and strategist. Give a clear, rigorous, concise answer. Never use em dashes or en dashes.';

  const memberMessages: LlmMessage[] = [
    { role: 'system', content: `${baseSystem} Never use em dashes or en dashes.` },
    ...(input.history ?? []).slice(-6),
    { role: 'user', content: input.prompt },
  ];

  const settled = await Promise.allSettled(
    seats.map((seat) => runSingleSeatWithTimeout(seat, memberMessages, 20_000))
  );

  const members: PanelMemberResult[] = settled.map((s, idx) =>
    s.status === 'fulfilled'
      ? s.value
      : {
          providerId: seats[idx]?.providerId ?? 'unknown',
          modelId: seats[idx]?.modelId ?? 'unknown',
          ok: false,
          content: '',
          latencyMs: 0,
          error: String(s.reason),
        }
  );

  const winners = members.filter((m) => m.ok);

  if (winners.length === 0) {
    return {
      ok: false,
      mergedAnswer:
        'All 3 panel buckets were unavailable or throttled. Retry shortly or switch to a single lane.',
      synthesizerProvider: null,
      synthesizerModel: null,
      members,
      succeededCount: 0,
    };
  }

  if (winners.length === 1) {
    const only = winners[0];
    return {
      ok: true,
      mergedAnswer: `${only.content}\n\n**Panel Note:** 1 of ${members.length} panel buckets responded (${only.providerId}:${only.modelId}).`,
      synthesizerProvider: only.providerId,
      synthesizerModel: only.modelId,
      members,
      succeededCount: 1,
    };
  }

  const synthMessages: LlmMessage[] = [
    {
      role: 'system',
      content:
        'You are the Balerion Panel Synthesizer. Merge the independent model answers into one authoritative, actionable response. Follow with two short sections: "Consensus" (2-3 bullets) and "Dissent / Caveats" (1-2 bullets). Never use em dashes or en dashes.',
    },
    {
      role: 'user',
      content: `Original Question:\n${input.prompt}\n\n${winners
        .map(
          (w, i) =>
            `--- Panelist ${i + 1} (${w.providerId} / ${w.modelId}) ---\n${w.content.slice(0, 2400)}`
        )
        .join('\n\n')}`,
    },
  ];

  const synth = await dispatchLlmRequest({
    lane: 'general',
    preferredProviderId: 'groq',
    modelOverride: 'qwen/qwen3.8-27b',
    mode: 'panel_synthesizer',
    messages: synthMessages,
    maxOutputTokens: 1100,
    temperature: 0.15,
    privateZdrOnly: true,
  });

  if (synth.ok && !synth.replay && synth.content) {
    return {
      ok: true,
      mergedAnswer: stripEmEnDashes(synth.content),
      synthesizerProvider: synth.providerId,
      synthesizerModel: synth.pinnedModelId,
      members,
      succeededCount: winners.length,
    };
  }

  // Fallback if 4th synthesizer pass fails: return structured merge of winning answers
  const fallbackMerged = winners
    .map((w, i) => `### Perspective ${i + 1} (${w.providerId} / ${w.modelId})\n${w.content}`)
    .join('\n\n');

  return {
    ok: true,
    mergedAnswer: fallbackMerged,
    synthesizerProvider: null,
    synthesizerModel: null,
    members,
    succeededCount: winners.length,
  };
}
