import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { dispatchQuotaAlert } from '@/lib/alerts/telegram';
import { getDailyEmailCap, getDailyWeightedTokenCap } from '@/lib/grants-store';
import { buildEffectiveRegistry, isProviderConfiguredAndEnabled, resolveProviderApiKey } from '@/lib/llm/registry';
import { getBucketUsageSnapshot } from '@/lib/llm/router';
import { OSINT_COLLECTOR_REGISTRY } from '@/lib/osint/engine';
import { isOwnerAuthenticated } from '@/lib/session-access';
import { getSupabaseServer } from '@/lib/supabase-server';
import { isTelegramConfigured } from '@/lib/telegram-notify';

export const dynamic = 'force-dynamic';

export type ProviderQuotaGroup =
  | 'EU Sovereign'
  | 'General / Embeddings'
  | 'OSINT'
  | 'Sports & Mailer';

export type ProviderHealthStatus = 'LIVE' | '429 COOLDOWN' | 'AUTH ERROR' | 'UNCONFIGURED';

interface TelemetryDbRow {
  provider_id: string;
  lane: string;
  last_http_status: number | null;
  requests_limit: number | null;
  requests_remaining: number | null;
  tokens_limit: number | null;
  tokens_remaining: number | null;
  reset_at: string | null;
  retry_after_sec: number | null;
  calls_today: number | null;
  errors_429_today: number | null;
  last_error_snippet: string | null;
  usage_date: string | null;
  updated_at: string | null;
}

interface AlertLogDbRow {
  alert_key: string;
  severity: string;
  last_sent_at: string;
  hit_count: number;
  last_message: string | null;
}

interface ProviderMatrixEntry {
  providerId: string;
  displayName: string;
  lane: string;
  group: ProviderQuotaGroup;
  configured: boolean;
  status: ProviderHealthStatus;
  quotaDisplay: string;
  callsToday: number;
  errors429Today: number;
  resetAt: string | null;
  retryAfterSec: number | null;
  lastHttpStatus: number | null;
  probeNote: string | null;
  consoleUrl: string;
}

const PROVIDER_CONSOLE_URLS: Record<string, string> = {
  mistral: 'https://console.mistral.ai/limits/',
  codestral: 'https://console.mistral.ai/codestral',
  'ovhcloud-eu': 'https://endpoints.ai.cloud.ovh.net/',
  'scaleway-paris': 'https://console.scaleway.com/generative-apis/overview',
  'nvidia-nim': 'https://build.nvidia.com/',
  groq: 'https://console.groq.com/settings/limits',
  cerebras: 'https://cloud.cerebras.ai/',
  gemini: 'https://aistudio.google.com/usage',
  'openrouter-free': 'https://openrouter.ai/settings/keys',
  'cloudflare-workers-ai': 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai',
  'cloudflare-bge-m3': 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai',
  cohere: 'https://dashboard.cohere.com/api-keys',
  'cohere-embed': 'https://dashboard.cohere.com/api-keys',
  fireworks: 'https://fireworks.ai/account/billing',
  together: 'https://api.together.ai/settings/limits',
  tavily: 'https://app.tavily.com/home',
  serper: 'https://serper.dev/dashboard',
  urlscan: 'https://urlscan.io/user/profile/',
  exa: 'https://dashboard.exa.ai/usage',
  'cbeapi-be': 'https://cbeapi.be/en/dashboard',
  football_data: 'https://www.football-data.org/client/home',
  the_odds_api: 'https://the-odds-api.com/account/',
  resend: 'https://resend.com/overview',
  telegram: 'https://core.telegram.org/bots/faq',
};

interface ProbeResult {
  quotaDisplay?: string;
  probeNote?: string | null;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 3000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function probeOpenRouter(apiKey: string, todayUtc: string): Promise<ProbeResult> {
  try {
    const resp = await fetchWithTimeout('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!resp.ok) {
      return { probeNote: `probe HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as {
      data?: {
        usage?: number;
        usage_daily?: number;
        limit?: number | null;
        limit_remaining?: number | null;
        is_free_tier?: boolean;
      };
      usage?: number;
      usage_daily?: number;
      limit?: number | null;
      limit_remaining?: number | null;
      is_free_tier?: boolean;
    };
    const payload = json.data ?? json;
    const usage = typeof payload.usage === 'number' ? payload.usage : null;
    const usageDaily = typeof payload.usage_daily === 'number' ? payload.usage_daily : null;
    const limit = typeof payload.limit === 'number' ? payload.limit : null;
    const limitRemaining = typeof payload.limit_remaining === 'number' ? payload.limit_remaining : null;
    const isFree = Boolean(payload.is_free_tier);

    if (limit !== null && limit > 0) {
      const used = limitRemaining !== null ? Math.max(0, limit - limitRemaining) : usage ?? 0;
      const ratio = used / limit;
      if (ratio >= 0.8) {
        void dispatchQuotaAlert({
          alertKey: `probe_openrouter_80:${todayUtc}`,
          severity: 'WARN',
          title: 'OpenRouter :free Probe >= 80% Quota',
          details: [
            `Remaining: ${limitRemaining ?? 'n/a'} / ${limit}`,
            `Usage today: ${usageDaily ?? 'n/a'}`,
          ],
          cooldownMinutes: 720,
        });
      }
      return {
        quotaDisplay: `${limitRemaining ?? '?'} / ${limit} credits left (${usageDaily ?? 0} today)`,
        probeNote: isFree ? 'Free tier live probe' : 'Live key probe',
      };
    }

    if (usageDaily !== null && isFree && usageDaily >= 36) {
      // OpenRouter free accounts allow 50 requests/day; 45 app ceiling -> alert >= 36 (80% of 45)
      void dispatchQuotaAlert({
        alertKey: `probe_openrouter_80:${todayUtc}`,
        severity: 'WARN',
        title: 'OpenRouter :free Daily Usage >= 80%',
        details: [`Usage daily: ${usageDaily} (free account ceiling ~45-50/day)`],
        cooldownMinutes: 720,
      });
    }

    return {
      quotaDisplay: `Daily usage: ${usageDaily ?? usage ?? 0} (${isFree ? 'free 50 req/day tier' : 'live'})`,
      probeNote: 'Live OpenRouter key probe',
    };
  } catch {
    return { probeNote: 'probe timeout/network' };
  }
}

async function probeUrlscan(apiKey: string): Promise<ProbeResult> {
  try {
    const resp = await fetchWithTimeout('https://urlscan.io/user/quotas/', {
      headers: { 'API-Key': apiKey, Accept: 'application/json' },
    });
    if (!resp.ok) {
      return { probeNote: `probe HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as {
      limits?: Record<string, Record<string, { limit?: number; remaining?: number; used?: number }>>;
    };
    const searchDay = json.limits?.search?.day ?? json.limits?.public?.day ?? json.limits?.retrieve?.day;
    const searchHour = json.limits?.search?.hour ?? json.limits?.public?.hour;
    const parts: string[] = [];
    if (searchDay && typeof searchDay.remaining === 'number' && typeof searchDay.limit === 'number') {
      parts.push(`${searchDay.remaining}/${searchDay.limit} day`);
    }
    if (searchHour && typeof searchHour.remaining === 'number' && typeof searchHour.limit === 'number') {
      parts.push(`${searchHour.remaining}/${searchHour.limit} hr`);
    }
    return {
      quotaDisplay: parts.length > 0 ? `${parts.join(' · ')} (live)` : 'Live urlscan quota OK',
      probeNote: 'Live urlscan quota probe',
    };
  } catch {
    return { probeNote: 'probe timeout/network' };
  }
}

async function probeCloudflareNeurons(
  accountId: string,
  token: string,
  todayUtc: string
): Promise<ProbeResult> {
  const query = `
    query($accountTag: string!, $date: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          aiInferenceAdaptiveGroups(limit: 1, filter: { date: $date }) {
            sum { totalNeurons }
          }
        }
      }
    }
  `;
  try {
    const resp = await fetchWithTimeout('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: { accountTag: accountId, date: todayUtc },
      }),
    });
    if (resp.status === 401 || resp.status === 403) {
      return { probeNote: 'token_missing_analytics_scope' };
    }
    if (!resp.ok) {
      return { probeNote: `probe HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as {
      errors?: Array<{ message?: string }>;
      data?: {
        viewer?: {
          accounts?: Array<{
            aiInferenceAdaptiveGroups?: Array<{ sum?: { totalNeurons?: number } }>;
          }>;
        };
      };
    };
    if (Array.isArray(json.errors) && json.errors.length > 0) {
      const msg = (json.errors[0]?.message ?? '').toLowerCase();
      if (msg.includes('auth') || msg.includes('permission') || msg.includes('scope')) {
        return { probeNote: 'token_missing_analytics_scope' };
      }
      return { probeNote: 'analytics_query_unavailable' };
    }
    const groups = json.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups ?? [];
    const neuronsUsed = Number(groups[0]?.sum?.totalNeurons ?? 0);
    const neuronsCap = 10_000;
    const remaining = Math.max(0, neuronsCap - neuronsUsed);
    if (neuronsUsed >= neuronsCap * 0.8) {
      void dispatchQuotaAlert({
        alertKey: `probe_cloudflare_neurons_80:${todayUtc}`,
        severity: 'WARN',
        title: 'Cloudflare Workers AI Neurons >= 80%',
        details: [`Neurons today: ${Math.round(neuronsUsed).toLocaleString()} / 10,000`],
        cooldownMinutes: 720,
      });
    }
    return {
      quotaDisplay: `${Math.round(remaining).toLocaleString()} / 10,000 Neurons left today`,
      probeNote: 'Live GraphQL Neurons probe',
    };
  } catch {
    return { probeNote: 'probe timeout/network' };
  }
}

function resolveStatus(
  configured: boolean,
  row: TelemetryDbRow | undefined,
  nowMs: number
): ProviderHealthStatus {
  if (!configured) return 'UNCONFIGURED';
  if (!row || row.last_http_status === null) return 'LIVE';
  if (row.last_http_status === 401 || row.last_http_status === 402 || row.last_http_status === 403) {
    return 'AUTH ERROR';
  }
  if (row.last_http_status === 429) {
    const resetMs = row.reset_at ? Date.parse(row.reset_at) : NaN;
    const updatedMs = row.updated_at ? Date.parse(row.updated_at) : NaN;
    const retryActive =
      (Number.isFinite(resetMs) && resetMs > nowMs) ||
      (typeof row.retry_after_sec === 'number' &&
        row.retry_after_sec > 0 &&
        Number.isFinite(updatedMs) &&
        updatedMs + row.retry_after_sec * 1000 > nowMs) ||
      (Number.isFinite(updatedMs) && nowMs - updatedMs < 15 * 60_000);
    if (retryActive) return '429 COOLDOWN';
  }
  return 'LIVE';
}

function formatTelemetryQuota(row: TelemetryDbRow | undefined, fallbackText: string): string {
  if (!row) return fallbackText;
  const parts: string[] = [];
  if (row.requests_remaining !== null && row.requests_limit !== null) {
    parts.push(`${row.requests_remaining}/${row.requests_limit} req`);
  } else if (row.requests_remaining !== null) {
    parts.push(`${row.requests_remaining} req left`);
  }
  if (row.tokens_remaining !== null && row.tokens_limit !== null) {
    parts.push(`${row.tokens_remaining.toLocaleString()}/${row.tokens_limit.toLocaleString()} tok`);
  }
  return parts.length > 0 ? parts.join(' · ') : fallbackText;
}

export async function GET(request: NextRequest) {
  if (!isOwnerAuthenticated(request)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const todayUtc = nowIso.slice(0, 10);
  const env = process.env;
  const sb = getSupabaseServer();

  let dailyCircuitRow: {
    used_weighted?: number;
    cap_weighted?: number;
    emails_sent?: number;
    emails_cap?: number;
    circuit_open?: boolean;
  } | null = null;
  let activeIpThrottles = 0;
  let telemetryRows: TelemetryDbRow[] = [];
  let recentAlerts: AlertLogDbRow[] = [];

  if (sb) {
    const [circuitRes, countersRes, telemetryRes, alertsRes] = await Promise.allSettled([
      sb
        .from('daily_usage_circuit')
        .select('used_weighted, cap_weighted, emails_sent, emails_cap, circuit_open')
        .eq('usage_date', todayUtc)
        .maybeSingle(),
      sb
        .from('rate_limit_counters')
        .select('bucket_key', { count: 'exact', head: true })
        .gt('expires_at', nowIso),
      sb.from('provider_rate_limit_telemetry').select('*'),
      sb
        .from('alert_dispatch_log')
        .select('alert_key, severity, last_sent_at, hit_count, last_message')
        .order('last_sent_at', { ascending: false })
        .limit(10),
    ]);

    if (circuitRes.status === 'fulfilled' && !circuitRes.value.error && circuitRes.value.data) {
      dailyCircuitRow = circuitRes.value.data;
    }
    if (countersRes.status === 'fulfilled' && !countersRes.value.error) {
      activeIpThrottles = countersRes.value.count ?? 0;
    }
    if (telemetryRes.status === 'fulfilled' && !telemetryRes.value.error && Array.isArray(telemetryRes.value.data)) {
      telemetryRows = telemetryRes.value.data as TelemetryDbRow[];
    }
    if (alertsRes.status === 'fulfilled' && !alertsRes.value.error && Array.isArray(alertsRes.value.data)) {
      recentAlerts = alertsRes.value.data as AlertLogDbRow[];
    }
  }

  const telemetryByProvider = new Map<string, TelemetryDbRow>();
  for (const row of telemetryRows) {
    telemetryByProvider.set(row.provider_id, row);
  }

  const openRouterKey = (env.OPENROUTER_API_KEY || env.OPENROUTER_FREE_API_KEY || '').trim();
  const urlscanKey = (env.URLSCAN_API_KEY ?? '').trim();
  const cfAccount = (env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  const cfToken = (env.CLOUDFLARE_AI_API_TOKEN ?? '').trim();

  const [orProbeRes, usProbeRes, cfProbeRes] = await Promise.allSettled([
    openRouterKey ? probeOpenRouter(openRouterKey, todayUtc) : Promise.resolve(null),
    urlscanKey ? probeUrlscan(urlscanKey) : Promise.resolve(null),
    cfAccount && cfToken ? probeCloudflareNeurons(cfAccount, cfToken, todayUtc) : Promise.resolve(null),
  ]);

  const probeMap = new Map<string, ProbeResult>();
  if (orProbeRes.status === 'fulfilled' && orProbeRes.value) {
    probeMap.set('openrouter-free', orProbeRes.value);
  }
  if (usProbeRes.status === 'fulfilled' && usProbeRes.value) {
    probeMap.set('urlscan', usProbeRes.value);
  }
  if (cfProbeRes.status === 'fulfilled' && cfProbeRes.value) {
    probeMap.set('cloudflare-workers-ai', cfProbeRes.value);
  }

  const providers: ProviderMatrixEntry[] = [];
  const effectiveRegistry = buildEffectiveRegistry(undefined, env);
  const bucketSnapshot = getBucketUsageSnapshot(nowMs);

  // Lightweight zero-token GET /models probe for configured OpenAI-compat providers (triggered on manual load/click only)
  const modelProbeTargets = effectiveRegistry.filter(
    (c) =>
      c.protocol === 'openai_compat' &&
      isProviderConfiguredAndEnabled(c, env) &&
      c.endpointUrl.endsWith('/chat/completions')
  );

  const modelProbeMap = new Map<string, { status: number; note: string }>();
  await Promise.allSettled(
    modelProbeTargets.map(async (cfg) => {
      const modelsUrl = cfg.endpointUrl.replace(/\/chat\/completions$/, '/models');
      const headers: Record<string, string> = { Accept: 'application/json' };
      const apiKey = resolveProviderApiKey(cfg, env);
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      try {
        const resp = await fetchWithTimeout(modelsUrl, { method: 'GET', headers }, 2500);
        modelProbeMap.set(cfg.id, {
          status: resp.status,
          note: `GET /models HTTP ${resp.status}`,
        });
      } catch {
        modelProbeMap.set(cfg.id, { status: 504, note: 'GET /models timeout' });
      }
    })
  );

  for (const cfg of effectiveRegistry) {
    if (!cfg.enabledByDefault && env[cfg.enableFlagEnvVar ?? ''] !== '1') {
      continue;
    }
    const configured = isProviderConfiguredAndEnabled(cfg, env);
    const row = telemetryByProvider.get(cfg.id);
    const probe = probeMap.get(cfg.id);
    const modelProbe = modelProbeMap.get(cfg.id);
    const providerBuckets = bucketSnapshot.filter((b) => b.providerId === cfg.id);
    const bucketCallsToday = providerBuckets.reduce((sum, b) => sum + b.callsToday, 0);
    const bucket429sToday = providerBuckets.reduce((sum, b) => sum + b.errors429Today, 0);
    const latestBucketStatus = providerBuckets.find((b) => b.lastHttpStatus !== null)?.lastHttpStatus ?? null;
    const effectiveHttpStatus = row?.last_http_status ?? latestBucketStatus ?? modelProbe?.status ?? null;
    const isToday = row?.usage_date === todayUtc;
    const defaultCap = `${cfg.maxRpm} RPM / ${cfg.maxRpd} RPD (${(cfg.supportedModels?.length ?? 1)} buckets)`;
    const mergedRow: TelemetryDbRow | undefined =
      effectiveHttpStatus !== null
        ? {
            provider_id: cfg.id,
            lane: cfg.lane,
            last_http_status: effectiveHttpStatus,
            requests_limit: row?.requests_limit ?? null,
            requests_remaining: row?.requests_remaining ?? null,
            tokens_limit: row?.tokens_limit ?? null,
            tokens_remaining: row?.tokens_remaining ?? null,
            reset_at: row?.reset_at ?? null,
            retry_after_sec: row?.retry_after_sec ?? null,
            calls_today: row?.calls_today ?? null,
            errors_429_today: row?.errors_429_today ?? null,
            last_error_snippet: row?.last_error_snippet ?? null,
            usage_date: row?.usage_date ?? todayUtc,
            updated_at: row?.updated_at ?? nowIso,
          }
        : row;

    providers.push({
      providerId: cfg.id,
      displayName: cfg.displayName,
      lane: cfg.lane === 'safe' ? 'eu_sovereign' : 'general',
      group: cfg.lane === 'safe' ? 'EU Sovereign' : 'General / Embeddings',
      configured,
      status: resolveStatus(configured, mergedRow, nowMs),
      quotaDisplay: probe?.quotaDisplay ?? formatTelemetryQuota(row, configured ? defaultCap : 'Not configured'),
      callsToday: Math.max(isToday ? Number(row?.calls_today ?? 0) : 0, bucketCallsToday),
      errors429Today: Math.max(isToday ? Number(row?.errors_429_today ?? 0) : 0, bucket429sToday),
      resetAt: row?.reset_at ?? null,
      retryAfterSec: row?.retry_after_sec ?? null,
      lastHttpStatus: effectiveHttpStatus,
      probeNote: probe?.probeNote ?? row?.last_error_snippet ?? modelProbe?.note ?? null,
      consoleUrl: PROVIDER_CONSOLE_URLS[cfg.id] ?? '#',
    });
  }

  // Embeddings endpoints
  const embeddingEntries: Array<{ id: string; name: string; configured: boolean; fallback: string }> = [
    {
      id: 'cloudflare-bge-m3',
      name: 'Cloudflare Workers AI (@cf/baai/bge-m3 Embeddings)',
      configured: Boolean(cfAccount && cfToken),
      fallback: 'Shared 10,000 Neurons/day cap',
    },
    {
      id: 'cohere-embed',
      name: 'Cohere Embed v3 (embed-multilingual-v3.0)',
      configured: Boolean((env.COHERE_API_KEY ?? '').trim()),
      fallback: 'Cohere Trial rate limit',
    },
  ];
  for (const emb of embeddingEntries) {
    const row = telemetryByProvider.get(emb.id);
    const isToday = row?.usage_date === todayUtc;
    providers.push({
      providerId: emb.id,
      displayName: emb.name,
      lane: 'embeddings',
      group: 'General / Embeddings',
      configured: emb.configured,
      status: resolveStatus(emb.configured, row, nowMs),
      quotaDisplay: formatTelemetryQuota(row, emb.configured ? emb.fallback : 'Not configured'),
      callsToday: isToday ? Number(row?.calls_today ?? 0) : 0,
      errors429Today: isToday ? Number(row?.errors_429_today ?? 0) : 0,
      resetAt: row?.reset_at ?? null,
      retryAfterSec: row?.retry_after_sec ?? null,
      lastHttpStatus: row?.last_http_status ?? null,
      probeNote: row?.last_error_snippet ?? null,
      consoleUrl: PROVIDER_CONSOLE_URLS[emb.id] ?? '#',
    });
  }

  // Keyed OSINT collectors (5 card-free keys)
  for (const col of OSINT_COLLECTOR_REGISTRY.filter((c) => c.requiresKey)) {
    const configured = Boolean((env[col.envVar] ?? '').trim());
    const row = telemetryByProvider.get(col.id);
    const probe = probeMap.get(col.id);
    const isToday = row?.usage_date === todayUtc;
    providers.push({
      providerId: col.id,
      displayName: col.displayName,
      lane: 'osint',
      group: 'OSINT',
      configured,
      status: resolveStatus(configured, row, nowMs),
      quotaDisplay: probe?.quotaDisplay ?? formatTelemetryQuota(row, configured ? col.freeTierSummary : 'Not configured'),
      callsToday: isToday ? Number(row?.calls_today ?? 0) : 0,
      errors429Today: isToday ? Number(row?.errors_429_today ?? 0) : 0,
      resetAt: row?.reset_at ?? null,
      retryAfterSec: row?.retry_after_sec ?? null,
      lastHttpStatus: row?.last_http_status ?? null,
      probeNote: probe?.probeNote ?? row?.last_error_snippet ?? null,
      consoleUrl: PROVIDER_CONSOLE_URLS[col.id] ?? col.signupUrl,
    });
  }

  // Sports, Mailer & Alerts
  const opsEntries: Array<{
    id: string;
    name: string;
    lane: string;
    configured: boolean;
    fallback: string;
  }> = [
    {
      id: 'football_data',
      name: 'football-data.org (v4 Live Fixtures)',
      lane: 'sports',
      configured: Boolean((env.FOOTBALL_DATA_API_KEY ?? '').trim()),
      fallback: '10 req/min free tier',
    },
    {
      id: 'the_odds_api',
      name: 'The Odds API (EU H2H Odds)',
      lane: 'sports',
      configured: Boolean((env.THE_ODDS_API_KEY ?? '').trim()),
      fallback: '500 req/month starter',
    },
    {
      id: 'resend',
      name: 'Resend (Approved Grant Dispatch)',
      lane: 'mailer',
      configured: Boolean((env.RESEND_API_KEY ?? '').trim()),
      fallback: `${getDailyEmailCap()} app cap / 100 UTC-day`,
    },
    {
      id: 'telegram',
      name: 'Telegram Bot API (Owner Alerts)',
      lane: 'alerts',
      configured: isTelegramConfigured(env),
      fallback: '~1 msg/sec chat limit',
    },
  ];
  for (const op of opsEntries) {
    const row = telemetryByProvider.get(op.id);
    const isToday = row?.usage_date === todayUtc;
    providers.push({
      providerId: op.id,
      displayName: op.name,
      lane: op.lane,
      group: 'Sports & Mailer',
      configured: op.configured,
      status: resolveStatus(op.configured, row, nowMs),
      quotaDisplay: formatTelemetryQuota(row, op.configured ? op.fallback : 'Not configured'),
      callsToday: isToday ? Number(row?.calls_today ?? 0) : 0,
      errors429Today: isToday ? Number(row?.errors_429_today ?? 0) : 0,
      resetAt: row?.reset_at ?? null,
      retryAfterSec: row?.retry_after_sec ?? null,
      lastHttpStatus: row?.last_http_status ?? null,
      probeNote: row?.last_error_snippet ?? null,
      consoleUrl: PROVIDER_CONSOLE_URLS[op.id] ?? '#',
    });
  }

  const throttles429Today = providers.reduce((acc, p) => acc + p.errors429Today, 0);
  const tokenCap = Number(dailyCircuitRow?.cap_weighted ?? getDailyWeightedTokenCap());
  const tokensUsed = Number(dailyCircuitRow?.used_weighted ?? 0);
  const emailCap = Math.min(Number(dailyCircuitRow?.emails_cap ?? getDailyEmailCap()), getDailyEmailCap());
  const emailsUsed = Number(dailyCircuitRow?.emails_sent ?? 0);

  return NextResponse.json(
    {
      ok: true,
      generatedAt: nowIso,
      supabaseConfigured: Boolean(sb),
      telegramConfigured: isTelegramConfigured(env),
      tokenCircuit: {
        used: tokensUsed,
        cap: tokenCap,
        circuitOpen: Boolean(dailyCircuitRow?.circuit_open),
      },
      emailCircuit: {
        used: emailsUsed,
        cap: emailCap,
      },
      activeIpThrottles,
      throttles429Today,
      recentAlertsCount: recentAlerts.length,
      providers,
      buckets: bucketSnapshot,
      recentAlerts,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
