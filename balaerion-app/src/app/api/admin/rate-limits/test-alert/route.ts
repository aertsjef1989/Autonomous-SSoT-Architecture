import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { dispatchQuotaAlert } from '@/lib/alerts/telegram';
import { isOwnerAuthenticated } from '@/lib/session-access';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isOwnerAuthenticated(request)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const res = await dispatchQuotaAlert({
    alertKey: 'test_quota_alert:manual',
    severity: 'WARN',
    title: 'Owner Test Quota Alert',
    details: [
      'Manual test alert triggered from /admin Rate Limits, Quotas & Alerts.',
      'Delivery verified via TELEGRAM_BOT_TOKEN -> TELEGRAM_OWNER_ID and alert_dispatch_log.',
    ],
    bypassCooldown: true,
  });

  const httpStatus = res.ok ? 200 : res.telegramConfigured ? (res.status === 429 ? 429 : 502) : 503;

  return NextResponse.json(
    {
      ok: res.ok,
      telegramConfigured: res.telegramConfigured,
      status: res.status,
      message: res.message,
    },
    { status: httpStatus, headers: { 'Cache-Control': 'no-store' } }
  );
}
