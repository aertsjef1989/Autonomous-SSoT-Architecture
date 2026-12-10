import { dispatchQuotaAlert, sanitizeSecretFragments } from '../alerts/telegram';
import { getSupabaseServer } from '../supabase-server';

export type TelemetryLane =
  | 'eu_sovereign'
  | 'general'
  | 'embeddings'
  | 'osint'
  | 'sports'
  | 'mailer'
  | 'alerts';

export function parseHeaderInt(headers: Headers, ...names: string[]): number | null {
  for (const name of names) {
    const raw = headers.get(name);
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const num = Number(trimmed);
    if (Number.isFinite(num) && num >= 0) {
      return Math.floor(num);
    }
  }
  return null;
}

export function parseDurationMs(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (!Number.isFinite(num)) return null;
    // Large values (> 1e12) are epoch ms; > 1e9 are epoch sec; smaller are relative seconds
    if (num >= 1_000_000_000_000) return num - Date.now();
    if (num >= 1_000_000_000) return num * 1000 - Date.now();
    return Math.round(num * 1000);
  }

  let totalMs = 0;
  let matched = false;
  const re = /(\d+(?:\.\d+)?)(ms|s|m|h|d)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (!Number.isFinite(val)) continue;
    if (unit === 'ms') totalMs += val;
    else if (unit === 's') totalMs += val * 1000;
    else if (unit === 'm') totalMs += val * 60_000;
    else if (unit === 'h') totalMs += val * 3_600_000;
    else if (unit === 'd') totalMs += val * 86_400_000;
  }
  if (matched) return Math.round(totalMs);

  const dateMs = Date.parse(s);
  if (Number.isFinite(dateMs)) {
    return dateMs - Date.now();
  }
  return null;
}

export function parseRetryAfterSeconds(headers: Headers): number | null {
  const raw = headers.get('retry-after') ?? headers.get('x-requestcounter-reset');
  if (!raw) return null;
  const deltaMs = parseDurationMs(raw);
  if (deltaMs === null) return null;
  return Math.max(0, Math.ceil(deltaMs / 1000));
}

export function parseResetHeaderToIso(headers: Headers, fallbackRetryAfterSec: number | null): string | null {
  const candidates = [
    headers.get('x-ratelimit-reset-requests'),
    headers.get('x-ratelimit-reset-tokens'),
    headers.get('x-ratelimit-reset'),
    headers.get('ratelimit-reset'),
  ];
  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    const trimmed = raw.trim();
    const numeric = Number(trimmed);
    if (/^\d+(?:\.\d+)?$/.test(trimmed) && Number.isFinite(numeric)) {
      if (numeric >= 1_000_000_000_000) {
        return new Date(numeric).toISOString();
      }
      if (numeric >= 1_000_000_000) {
        return new Date(numeric * 1000).toISOString();
      }
      return new Date(Date.now() + Math.max(0, numeric) * 1000).toISOString();
    }
    const deltaMs = parseDurationMs(trimmed);
    if (deltaMs !== null) {
      return new Date(Date.now() + Math.max(0, deltaMs)).toISOString();
    }
  }
  if (fallbackRetryAfterSec !== null) {
    return new Date(Date.now() + fallbackRetryAfterSec * 1000).toISOString();
  }
  return null;
}

export async function captureProviderRateLimits(
  providerId: string,
  lane: TelemetryLane,
  response: Response,
  errorText?: string
): Promise<void> {
  try {
    const headers = response.headers;
    const status = response.status;

    let requestsLimit = parseHeaderInt(
      headers,
      'x-ratelimit-limit-requests',
      'ratelimit-limit',
      'x-ratelimit-limit'
    );
    const requestsRemaining = parseHeaderInt(
      headers,
      'x-ratelimit-remaining-requests',
      'x-requests-remaining',
      'ratelimit-remaining',
      'x-ratelimit-remaining',
      'x-requests-available-minute'
    );
    const requestsUsed = parseHeaderInt(headers, 'x-requests-used');
    if (requestsLimit === null && requestsRemaining !== null && requestsUsed !== null) {
      requestsLimit = requestsRemaining + requestsUsed;
    }

    const tokensLimit = parseHeaderInt(headers, 'x-ratelimit-limit-tokens');
    const tokensRemaining = parseHeaderInt(headers, 'x-ratelimit-remaining-tokens');
    const retryAfterSec = parseRetryAfterSeconds(headers);
    const resetAt = parseResetHeaderToIso(headers, retryAfterSec);

    const sanitizedError = errorText
      ? sanitizeSecretFragments(errorText).replace(/\s+/g, ' ').trim().slice(0, 260)
      : !response.ok
        ? `HTTP ${status}`
        : null;

    const sb = getSupabaseServer();
    if (sb) {
      await sb.rpc('record_provider_telemetry', {
        p_provider_id: providerId,
        p_lane: lane,
        p_last_http_status: status,
        p_requests_limit: requestsLimit,
        p_requests_remaining: requestsRemaining,
        p_tokens_limit: tokensLimit,
        p_tokens_remaining: tokensRemaining,
        p_reset_at: resetAt,
        p_retry_after_sec: retryAfterSec,
        p_last_error_snippet: sanitizedError,
      });
    }

    if (providerId !== 'telegram') {
      if (status === 429) {
        await dispatchQuotaAlert({
          alertKey: `provider_429:${providerId}`,
          severity: 'WARN',
          title: `Provider Throttled HTTP 429 (${providerId})`,
          details: [
            `Lane: ${lane}`,
            requestsRemaining !== null && requestsLimit !== null
              ? `Requests: ${requestsRemaining}/${requestsLimit} remaining`
              : 'Requests header: n/a',
            retryAfterSec !== null ? `Retry-After: ${retryAfterSec}s` : 'Retry-After: n/a',
            sanitizedError ? `Detail: ${sanitizedError}` : '',
          ].filter(Boolean),
          cooldownMinutes: 30,
        });
      } else if (status === 401 || status === 402 || status === 403) {
        await dispatchQuotaAlert({
          alertKey: `provider_auth:${providerId}`,
          severity: 'CRITICAL',
          title: `Provider Auth/Credit Error HTTP ${status} (${providerId})`,
          details: [
            `Lane: ${lane}`,
            `Status: HTTP ${status}`,
            sanitizedError ? `Detail: ${sanitizedError}` : 'Verify API key, billing guard, or account scope.',
          ],
          cooldownMinutes: 60,
        });
      }
    }
  } catch {
    /* telemetry must never crash caller paths */
  }
}
