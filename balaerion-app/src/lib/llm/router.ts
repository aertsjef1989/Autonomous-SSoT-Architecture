import { enforcePreDispatchGate, normalizeLane, type Lane, type LaneInput } from '../lane-guard';
import { captureProviderRateLimits } from '../telemetry/rateLimits';
import {
  assertModelPermitted,
  assertProviderPermitted,
  buildEffectiveRegistry,
  isProviderConfiguredAndEnabled,
  resolveProviderApiKey,
  type ProviderConfig,
} from './registry';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmDispatchOptions {
  lane?: LaneInput;
  preferredProviderId?: string;
  modelOverride?: string;
  mode?: string;
  messages: LlmMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  privateZdrOnly?: boolean;
  responseFormatJson?: boolean;
  registryOverride?: readonly ProviderConfig[];
  envOverride?: NodeJS.ProcessEnv;
}

export interface LlmDispatchResult {
  ok: boolean;
  replay: boolean;
  lane: Lane;
  providerId: string | null;
  pinnedModelId: string | null;
  content: string;
  usedTokensWeighted: number;
  fallbackReason?: string;
  attemptedProviders: string[];
  attemptedBuckets?: string[];
}

export interface BucketRuntimeMetrics {
  bucketKey: string;
  providerId: string;
  modelId: string;
  minuteWindowStartMs: number;
  minuteHits: number;
  utcDay: string;
  dayHits: number;
  utcMonth: string;
  monthHits: number;
  errors429Today: number;
  lastHttpStatus: number | null;
  lastErrorSnippet: string | null;
  consecutiveErrors: number;
  circuitOpenUntilMs: number;
}

const globalRouterMetrics = globalThis as unknown as {
  __balaerionBucketMetrics?: Map<string, BucketRuntimeMetrics>;
};

function getBucketMap(): Map<string, BucketRuntimeMetrics> {
  if (!globalRouterMetrics.__balaerionBucketMetrics) {
    globalRouterMetrics.__balaerionBucketMetrics = new Map();
  }
  return globalRouterMetrics.__balaerionBucketMetrics;
}

export function resetRouterMetricsForTests(): void {
  getBucketMap().clear();
}

export function getBucketUsageSnapshot(nowMs = Date.now()): Array<{
  bucketKey: string;
  providerId: string;
  modelId: string;
  callsToday: number;
  callsMonth: number;
  errors429Today: number;
  lastHttpStatus: number | null;
  lastErrorSnippet: string | null;
  circuitOpen: boolean;
  circuitOpenUntilIso: string | null;
}> {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const rows: Array<{
    bucketKey: string;
    providerId: string;
    modelId: string;
    callsToday: number;
    callsMonth: number;
    errors429Today: number;
    lastHttpStatus: number | null;
    lastErrorSnippet: string | null;
    circuitOpen: boolean;
    circuitOpenUntilIso: string | null;
  }> = [];

  for (const m of Array.from(getBucketMap().values())) {
    const isToday = m.utcDay === today;
    const isMonth = m.utcMonth === month;
    const circuitOpen = m.circuitOpenUntilMs > nowMs;
    rows.push({
      bucketKey: m.bucketKey,
      providerId: m.providerId,
      modelId: m.modelId,
      callsToday: isToday ? m.dayHits : 0,
      callsMonth: isMonth ? m.monthHits : 0,
      errors429Today: isToday ? m.errors429Today : 0,
      lastHttpStatus: m.lastHttpStatus,
      lastErrorSnippet: m.lastErrorSnippet,
      circuitOpen,
      circuitOpenUntilIso: circuitOpen ? new Date(m.circuitOpenUntilMs).toISOString() : null,
    });
  }
  return rows.sort((a, b) => b.callsToday - a.callsToday || a.bucketKey.localeCompare(b.bucketKey));
}

function getOrCreateBucket(providerId: string, modelId: string, nowMs: number): BucketRuntimeMetrics {
  const map = getBucketMap();
  const bucketKey = `${providerId}::${modelId}`;
  const utcDay = new Date(nowMs).toISOString().slice(0, 10);
  const utcMonth = utcDay.slice(0, 7);
  let m = map.get(bucketKey);
  if (!m) {
    m = {
      bucketKey,
      providerId,
      modelId,
      minuteWindowStartMs: nowMs,
      minuteHits: 0,
      utcDay,
      dayHits: 0,
      utcMonth,
      monthHits: 0,
      errors429Today: 0,
      lastHttpStatus: null,
      lastErrorSnippet: null,
      consecutiveErrors: 0,
      circuitOpenUntilMs: 0,
    };
    map.set(bucketKey, m);
  }
  return m;
}

function checkBucketQuotaAndCircuit(
  cfg: ProviderConfig,
  modelId: string,
  nowMs = Date.now()
): { ok: boolean; reason?: string } {
  const utcDay = new Date(nowMs).toISOString().slice(0, 10);
  const utcMonth = utcDay.slice(0, 7);
  const m = getOrCreateBucket(cfg.id, modelId, nowMs);

  if (m.circuitOpenUntilMs > nowMs) {
    return { ok: false, reason: `CIRCUIT_OPEN(${cfg.id}:${modelId})` };
  }
  if (nowMs - m.minuteWindowStartMs >= 60_000) {
    m.minuteWindowStartMs = nowMs;
    m.minuteHits = 0;
  }
  if (m.utcDay !== utcDay) {
    m.utcDay = utcDay;
    m.dayHits = 0;
    m.errors429Today = 0;
  }
  if (m.utcMonth !== utcMonth) {
    m.utcMonth = utcMonth;
    m.monthHits = 0;
  }
  if (m.minuteHits + 1 > cfg.maxRpm) {
    return { ok: false, reason: `LOCAL_RPM_CAP(${cfg.id}:${modelId})` };
  }
  if (m.dayHits + 1 > cfg.maxRpd) {
    return { ok: false, reason: `LOCAL_RPD_CAP(${cfg.id}:${modelId})` };
  }
  m.minuteHits += 1;
  m.dayHits += 1;
  m.monthHits += 1;
  return { ok: true };
}

function recordBucketOutcome(
  cfg: ProviderConfig,
  modelId: string,
  status: number,
  ok: boolean,
  errorSnippet?: string,
  nowMs = Date.now()
): void {
  const m = getOrCreateBucket(cfg.id, modelId, nowMs);
  m.lastHttpStatus = status;
  if (ok) {
    m.consecutiveErrors = 0;
    m.circuitOpenUntilMs = 0;
    m.lastErrorSnippet = null;
    return;
  }
  m.consecutiveErrors += 1;
  m.lastErrorSnippet = errorSnippet ? errorSnippet.slice(0, 180) : `HTTP ${status}`;
  if (status === 429) {
    m.errors429Today += 1;
  }
  // Open per-(provider,model) circuit on 429/402/404/401 or 2 consecutive errors
  if (status === 429) {
    m.circuitOpenUntilMs = nowMs + 60_000;
  } else if (status === 401 || status === 402 || status === 404) {
    m.circuitOpenUntilMs = nowMs + 5 * 60_000;
  } else if (m.consecutiveErrors >= 2) {
    m.circuitOpenUntilMs = nowMs + 60_000;
  }
}

export function buildDeterministicReplayContent(mode: string, lane: Lane, userText: string): string {
  const lower = userText.toLowerCase();
  if (lower.includes('dmadv') || lower.includes('ssot')) {
    return `[REPLAY | mode=${mode} | lane=${lane}] SSoT governance enforces owner assignment (BR-02), explicit human approval before publish (FR-C01), and a 14-day escalation / 30-day auto-archive verification cadence across 3,000+ nodes and 40+ markets.`;
  }
  if (lower.includes('readiness') || lower.includes('balaerion') || lower.includes('prospect')) {
    return `[REPLAY | mode=${mode} | lane=${lane}] Balaerion evaluates synthetic entity readiness on a 0-10 rubric and holds lifecycle transitions behind a mandatory human-in-the-loop gate.`;
  }
  if (lower.includes('syndicate') || lower.includes('xg') || lower.includes('kelly')) {
    return `[REPLAY | mode=${mode} | lane=${lane}] Syndicate compares Poisson xG fair probabilities against market implied odds and caps fractional Kelly sizing inside pool NAV drawdown rules.`;
  }
  return `[REPLAY | mode=${mode} | lane=${lane}] Live free-tier providers on lane "${lane}" are unconfigured or throttled. Serving deterministic synthetic Replay response at zero token cost.`;
}

async function callSingleBucket(
  cfg: ProviderConfig,
  messages: LlmMessage[],
  maxOutputTokens: number,
  temperature: number,
  env: NodeJS.ProcessEnv,
  activeModelId: string,
  responseFormatJson = false
): Promise<{ ok: true; text: string; totalTokens: number } | { ok: false; status: number; reason: string }> {
  assertProviderPermitted(cfg);
  assertModelPermitted(cfg.id, activeModelId, Boolean(cfg.requiresFreeModelSuffix));

  const telemetryLane = cfg.lane === 'safe' ? 'eu_sovereign' : 'general';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

  try {
    if (cfg.protocol === 'cloudflare_workers_ai') {
      const token = cfg.apiKeyEnvVar ? env[cfg.apiKeyEnvVar] || '' : '';
      const accountId = cfg.accountIdEnvVar ? env[cfg.accountIdEnvVar] || '' : '';
      const url = cfg.endpointUrl
        .replace('{ACCOUNT_ID}', encodeURIComponent(accountId))
        .replace(cfg.pinnedModelId, activeModelId);
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages,
          max_tokens: maxOutputTokens,
          temperature,
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        void captureProviderRateLimits(cfg.id, telemetryLane, resp, errText);
        return { ok: false, status: resp.status, reason: `HTTP_${resp.status}(${cfg.id}:${activeModelId})` };
      }
      void captureProviderRateLimits(cfg.id, telemetryLane, resp);
      const data = (await resp.json()) as {
        result?: { response?: string; usage?: { total_tokens?: number } };
      };
      const text = (data?.result?.response ?? '').trim();
      if (!text) return { ok: false, status: 502, reason: `EMPTY_OUTPUT(${cfg.id}:${activeModelId})` };
      const estTokens =
        data?.result?.usage?.total_tokens ?? Math.ceil((JSON.stringify(messages).length + text.length) / 3.5);
      return { ok: true, text, totalTokens: estTokens };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const keyVal = resolveProviderApiKey(cfg, env);
    if (keyVal) {
      headers.Authorization = `Bearer ${keyVal}`;
    }
    if (cfg.id === 'openrouter-free') {
      headers['HTTP-Referer'] = 'https://balaerion.app';
      headers['X-Title'] = 'Balaerion Workspace';
    }

    const bodyPayload: Record<string, unknown> = {
      model: activeModelId,
      messages,
      max_tokens: maxOutputTokens,
      temperature,
    };
    if (responseFormatJson && cfg.id !== 'cohere') {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const resp = await fetch(cfg.endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      void captureProviderRateLimits(cfg.id, telemetryLane, resp, errText);
      return { ok: false, status: resp.status, reason: `HTTP_${resp.status}(${cfg.id}:${activeModelId})` };
    }
    void captureProviderRateLimits(cfg.id, telemetryLane, resp);

    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string; reasoning?: string } }>;
      usage?: { total_tokens?: number };
    };
    const text = (json?.choices?.[0]?.message?.content ?? '').trim();
    if (!text) {
      return { ok: false, status: 502, reason: `EMPTY_OUTPUT(${cfg.id}:${activeModelId})` };
    }
    const estTokens =
      json?.usage?.total_tokens ?? Math.ceil((JSON.stringify(messages).length + text.length) / 3.5);
    return { ok: true, text, totalTokens: estTokens };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 504,
      reason: isAbort ? `TIMEOUT(${cfg.id}:${activeModelId})` : `NETWORK_ERROR(${cfg.id}:${activeModelId})`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dispatches an LLM request with per-(provider, model) bucket fan-out strictly within a single lane.
 * Invariants:
 *  - Runs assertProviderPermitted() on every candidate before filtering.
 *  - Runs enforcePreDispatchGate() before touching any provider.
 *  - NEVER crosses from safe (eu) to general, or from general to safe.
 *  - Tracks cooldowns/429s per (provider, model) bucket, NOT whole provider, maximizing free token pool.
 */
export async function dispatchLlmRequest(opts: LlmDispatchOptions): Promise<LlmDispatchResult> {
  const env = opts.envOverride ?? process.env;
  const registry = opts.registryOverride ?? buildEffectiveRegistry(undefined, env);
  for (const entry of registry) {
    assertProviderPermitted(entry);
  }

  const laneInput: LaneInput = opts.lane ?? 'eu';
  const lane: Lane = normalizeLane(laneInput, 'safe');
  const mode = opts.mode ?? 'general';
  const maxOutputTokens = Math.max(64, Math.min(opts.maxOutputTokens ?? 800, 3072));
  const temperature = typeof opts.temperature === 'number' ? opts.temperature : 0.2;

  const combinedText = opts.messages.map((m) => m.content).join('\n');
  const defaultProviderForGate =
    opts.preferredProviderId ?? (lane === 'safe' ? 'mistral' : 'groq');
  const preGate = enforcePreDispatchGate(laneInput, defaultProviderForGate, combinedText, {
    privateZdrContext: opts.privateZdrOnly,
  });
  if (!preGate.allowed) {
    return {
      ok: false,
      replay: false,
      lane,
      providerId: null,
      pinnedModelId: null,
      content: '',
      usedTokensWeighted: 0,
      fallbackReason: preGate.reason,
      attemptedProviders: [],
      attemptedBuckets: [],
    };
  }

  const sameLaneCandidates = registry.filter((c) => {
    if (c.lane !== lane) return false;
    if (opts.privateZdrOnly && !c.zdrSafe) return false;
    return isProviderConfiguredAndEnabled(c, env);
  });

  const ordered = opts.preferredProviderId
    ? [
        ...sameLaneCandidates.filter((c) => c.id === opts.preferredProviderId),
        ...sameLaneCandidates.filter((c) => c.id !== opts.preferredProviderId),
      ]
    : sameLaneCandidates;

  const attemptedProviders: string[] = [];
  const attemptedBuckets: string[] = [];
  const failureReasons: string[] = [];

  for (const candidate of ordered) {
    const candidateGate = enforcePreDispatchGate(laneInput, candidate.id, combinedText, {
      privateZdrContext: opts.privateZdrOnly,
    });
    if (!candidateGate.allowed) {
      failureReasons.push(candidateGate.reason || `GATE_SKIP(${candidate.id})`);
      continue;
    }

    const modelsToTry: string[] = [];
    const useOverride =
      opts.modelOverride &&
      opts.preferredProviderId === candidate.id &&
      (!candidate.supportedModels || candidate.supportedModels.includes(opts.modelOverride.trim()));

    if (useOverride && opts.modelOverride) {
      modelsToTry.push(opts.modelOverride.trim());
    } else {
      modelsToTry.push(candidate.pinnedModelId);
      if (candidate.supportedModels) {
        for (const m of candidate.supportedModels) {
          if (!modelsToTry.includes(m)) modelsToTry.push(m);
        }
      }
    }

    for (const activeModelId of modelsToTry) {
      const quota = checkBucketQuotaAndCircuit(candidate, activeModelId);
      if (!quota.ok) {
        failureReasons.push(quota.reason || `QUOTA_SKIP(${candidate.id}:${activeModelId})`);
        continue;
      }

      if (!attemptedProviders.includes(candidate.id)) {
        attemptedProviders.push(candidate.id);
      }
      attemptedBuckets.push(`${candidate.id}:${activeModelId}`);
      const res = await callSingleBucket(
        candidate,
        opts.messages,
        maxOutputTokens,
        temperature,
        env,
        activeModelId,
        Boolean(opts.responseFormatJson)
      );

      if (res.ok) {
        recordBucketOutcome(candidate, activeModelId, 200, true);
        const weighted = Math.max(1, Math.ceil(res.totalTokens * candidate.weightMultiplier));
        return {
          ok: true,
          replay: false,
          lane,
          providerId: candidate.id,
          pinnedModelId: activeModelId,
          content: res.text,
          usedTokensWeighted: weighted,
          attemptedProviders,
          attemptedBuckets,
        };
      }

      recordBucketOutcome(candidate, activeModelId, res.status, false, res.reason);
      failureReasons.push(res.reason);

      // Auth/billing error (401/402) affects the whole provider key; move to next provider immediately
      if (res.status === 401 || res.status === 402) {
        break;
      }
    }
  }

  const lastUserMsg = [...opts.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const reason =
    failureReasons.length > 0
      ? failureReasons.join('; ')
      : `NO_ENABLED_PROVIDER_IN_LANE(${lane})`;

  return {
    ok: true,
    replay: true,
    lane,
    providerId: null,
    pinnedModelId: null,
    content: buildDeterministicReplayContent(mode, lane, lastUserMsg),
    usedTokensWeighted: 0,
    fallbackReason: reason,
    attemptedProviders,
    attemptedBuckets,
  };
}

export function extractJsonSubstring(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Section H6: Structured JSON validation with repair-once semantics.
 */
export async function parseAndRepairJsonOnce<T>(
  initialText: string,
  validate: (parsed: unknown) => { valid: true; value: T } | { valid: false; error: string },
  repairCall: (brokenOutput: string, validationError: string) => Promise<{ ok: boolean; replay?: boolean; content: string }>
): Promise<
  | { ok: true; value: T; repaired: boolean; repairAttempts: number }
  | { ok: false; error: string; repairAttempts: number }
> {
  const tryParseAndValidate = (raw: string): { ok: true; value: T } | { ok: false; error: string } => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(extractJsonSubstring(raw));
    } catch (e) {
      return { ok: false, error: `JSON_PARSE_ERROR: ${e instanceof Error ? e.message : 'invalid JSON'}` };
    }
    const v = validate(parsed);
    if (!v.valid) return { ok: false, error: v.error };
    return { ok: true, value: v.value };
  };

  const first = tryParseAndValidate(initialText);
  if (first.ok) {
    return { ok: true, value: first.value, repaired: false, repairAttempts: 0 };
  }

  const repairRes = await repairCall(initialText.slice(0, 3000), first.error);
  if (!repairRes.ok || repairRes.replay || !repairRes.content) {
    return { ok: false, error: `JSON_REPAIR_UNAVAILABLE (${first.error})`, repairAttempts: 1 };
  }

  const second = tryParseAndValidate(repairRes.content);
  if (second.ok) {
    return { ok: true, value: second.value, repaired: true, repairAttempts: 1 };
  }

  return { ok: false, error: `JSON_REPAIR_EXHAUSTED (${second.error})`, repairAttempts: 1 };
}
