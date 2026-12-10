import { getSupabaseServer } from '../supabase-server';

export type AlertSeverity = 'WARN' | 'CRITICAL';

export interface DispatchQuotaAlertInput {
  alertKey: string;
  severity: AlertSeverity;
  title: string;
  details: string | string[];
  cooldownMinutes?: number;
  bypassCooldown?: boolean;
}

export interface DispatchQuotaAlertResult {
  ok: boolean;
  telegramConfigured: boolean;
  status: number;
  skippedByCooldown?: boolean;
  retryAfterSec?: number;
  message?: string;
}

const globalAlertState = globalThis as unknown as {
  __balaerionTelegramRetryAfterUntilMs?: number;
};

export function sanitizeSecretFragments(input: string): string {
  return input
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [REDACTED]')
    .replace(/\bbot\d{5,}:[A-Za-z0-9_-]{10,}/gi, 'bot[REDACTED]')
    .replace(/\b(?:nvapi-|gsk_|sk-or-v1-|sk-or-|re_|tvly-|csk-)[A-Za-z0-9._-]{6,}/gi, '[REDACTED_KEY]')
    .replace(/\b(?:apiKey|api_key|key)=[^&\s]+/gi, 'apiKey=[REDACTED]');
}

export function escapeTelegramHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function dispatchQuotaAlert(
  input: DispatchQuotaAlertInput
): Promise<DispatchQuotaAlertResult> {
  try {
    const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
    const ownerId = (process.env.TELEGRAM_OWNER_ID ?? '').trim();
    const sb = getSupabaseServer();

    if (!token || !ownerId || !sb) {
      return {
        ok: false,
        telegramConfigured: false,
        status: 503,
        message: 'Telegram alert dispatcher requires TELEGRAM_BOT_TOKEN, TELEGRAM_OWNER_ID, and Supabase service role.',
      };
    }

    const nowMs = Date.now();
    const blockedUntil = globalAlertState.__balaerionTelegramRetryAfterUntilMs ?? 0;
    if (nowMs < blockedUntil && !input.bypassCooldown) {
      const retryAfterSec = Math.max(1, Math.ceil((blockedUntil - nowMs) / 1000));
      return {
        ok: false,
        telegramConfigured: true,
        status: 429,
        skippedByCooldown: true,
        retryAfterSec,
        message: `Respecting Telegram API retry_after (${retryAfterSec}s remaining).`,
      };
    }

    const cooldownMinutes = input.cooldownMinutes ?? (input.severity === 'CRITICAL' ? 720 : 30);
    const alertKey = sanitizeSecretFragments(input.alertKey).trim().slice(0, 140);

    let existingHitCount = 0;
    try {
      const { data: existing } = await sb
        .from('alert_dispatch_log')
        .select('alert_key, last_sent_at, hit_count')
        .eq('alert_key', alertKey)
        .maybeSingle();

      if (existing) {
        existingHitCount = Number(existing.hit_count ?? 1);
        const lastSentMs = existing.last_sent_at ? new Date(String(existing.last_sent_at)).getTime() : 0;
        if (
          !input.bypassCooldown &&
          Number.isFinite(lastSentMs) &&
          lastSentMs > 0 &&
          nowMs - lastSentMs < cooldownMinutes * 60_000
        ) {
          try {
            await sb
              .from('alert_dispatch_log')
              .update({ hit_count: existingHitCount + 1 })
              .eq('alert_key', alertKey);
          } catch {
            /* best effort counter increment */
          }
          return {
            ok: true,
            telegramConfigured: true,
            skippedByCooldown: true,
            status: 200,
            message: `Skipped duplicate alert "${alertKey}" inside ${cooldownMinutes}m cooldown.`,
          };
        }
      }
    } catch {
      /* proceed if alert_dispatch_log table is unreachable */
    }

    const detailLines = (Array.isArray(input.details) ? input.details : [input.details])
      .map((line) => sanitizeSecretFragments(String(line ?? '')).trim())
      .filter(Boolean)
      .slice(0, 8);

    const nowIso = new Date(nowMs).toISOString();
    const emoji = input.severity === 'CRITICAL' ? '🚨' : '⚠️';
    const cleanTitle = sanitizeSecretFragments(input.title).trim().slice(0, 180);

    const htmlMessage = [
      `${emoji} <b>[${input.severity}] ${escapeTelegramHtml(cleanTitle)}</b>`,
      `<b>Key:</b> <code>${escapeTelegramHtml(alertKey)}</code>`,
      ...detailLines.map((line) => escapeTelegramHtml(line)),
      `<b>UTC:</b> <code>${escapeTelegramHtml(nowIso)}</code>`,
    ]
      .join('\n')
      .slice(0, 3900);

    const plainSummary = `${cleanTitle}: ${detailLines.join(' | ')}`.slice(0, 400);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    let resp: Response;
    let respText = '';
    try {
      resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: ownerId,
          text: htmlMessage,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        respText = await resp.text().catch(() => '');
      }
    } catch (err) {
      try {
        await sb.rpc('record_provider_telemetry', {
          p_provider_id: 'telegram',
          p_lane: 'alerts',
          p_last_http_status: err instanceof Error && err.name === 'AbortError' ? 504 : 502,
          p_last_error_snippet: 'Network/timeout error sending Telegram alert.',
        });
      } catch {
        /* ignore */
      }
      return {
        ok: false,
        telegramConfigured: true,
        status: 502,
        message: 'Network error contacting Telegram Bot API.',
      };
    } finally {
      clearTimeout(timer);
    }

    let parsedRetryAfter: number | null = null;
    if (resp.status === 429) {
      const hdrRetry = Number(resp.headers.get('retry-after') ?? '');
      if (Number.isFinite(hdrRetry) && hdrRetry > 0) {
        parsedRetryAfter = Math.ceil(hdrRetry);
      } else if (respText) {
        try {
          const parsedJson = JSON.parse(respText) as { parameters?: { retry_after?: number } };
          const bodyRetry = Number(parsedJson?.parameters?.retry_after ?? '');
          if (Number.isFinite(bodyRetry) && bodyRetry > 0) {
            parsedRetryAfter = Math.ceil(bodyRetry);
          }
        } catch {
          /* ignore non-JSON body */
        }
      }
      const backoffSec = parsedRetryAfter ?? 5;
      globalAlertState.__balaerionTelegramRetryAfterUntilMs = Date.now() + backoffSec * 1000;
    }

    try {
      await sb.rpc('record_provider_telemetry', {
        p_provider_id: 'telegram',
        p_lane: 'alerts',
        p_last_http_status: resp.status,
        p_retry_after_sec: parsedRetryAfter,
        p_last_error_snippet: resp.ok
          ? null
          : sanitizeSecretFragments(respText || `Telegram HTTP ${resp.status}`).slice(0, 260),
      });
    } catch {
      /* ignore telemetry error */
    }

    if (!resp.ok) {
      return {
        ok: false,
        telegramConfigured: true,
        status: resp.status,
        retryAfterSec: parsedRetryAfter ?? undefined,
        message: `Telegram API returned HTTP ${resp.status}.`,
      };
    }

    try {
      await sb.from('alert_dispatch_log').upsert(
        {
          alert_key: alertKey,
          severity: input.severity,
          last_sent_at: nowIso,
          hit_count: existingHitCount + 1,
          last_message: plainSummary,
        },
        { onConflict: 'alert_key' }
      );
    } catch {
      /* ignore log upsert failure */
    }

    return {
      ok: true,
      telegramConfigured: true,
      status: resp.status,
      message: `Dispatched [${input.severity}] Telegram quota alert (${alertKey}).`,
    };
  } catch {
    return {
      ok: false,
      telegramConfigured: false,
      status: 500,
      message: 'Unexpected error in quota alert dispatcher.',
    };
  }
}
