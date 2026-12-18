import { NextRequest, NextResponse } from 'next/server';
import { isOwnerRequest, verifySyncSecretHeader } from '@/lib/auth/owner-guard';
import { pullFullLedgerFromSheet } from '@/lib/finance/sheets';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const isOwner = isOwnerRequest(req);
  const hasSecret = verifySyncSecretHeader(req);
  if (!isOwner && !hasSecret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  const isManual = req.headers.get('x-sync-mode') === 'manual' && isOwner;

  try {
    let transactions: Array<Record<string, unknown>>;
    let source = 'google_sheets_webhook';

    if (isManual) {
      source = 'manual_force_sync';
      transactions = await pullFullLedgerFromSheet();
    } else {
      const body = (await req.json()) as { transactions?: Array<Record<string, unknown>> };
      transactions = Array.isArray(body.transactions) ? body.transactions : [];
    }

    const rowNums = transactions
      .map((t) => Number(t.sheets_row_num))
      .filter((n) => Number.isInteger(n) && n > 0);

    if (transactions.length > 0) {
      const { error: upsertErr } = await supabase
        .from('fact_ledger')
        .upsert(
          transactions.map((t) => ({
            ...t,
            synced_at: new Date().toISOString(),
          })),
          { onConflict: 'sheets_row_num' }
        );
      if (upsertErr) throw upsertErr;
    }

    if (rowNums.length > 0) {
      const { error: pruneErr } = await supabase
        .from('fact_ledger')
        .delete()
        .not('sheets_row_num', 'in', `(${rowNums.join(',')})`);
      if (pruneErr) throw pruneErr;
    }

    await supabase.from('sync_audit_log').insert({
      source,
      rows_synced: transactions.length,
      status: 'SUCCESS',
    });

    return NextResponse.json({ ok: true, rows_synced: transactions.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown sync error';
    await supabase.from('sync_audit_log').insert({
      source: isManual ? 'manual_force_sync' : 'google_sheets_webhook',
      rows_synced: 0,
      status: 'ERROR',
      error_message: message.slice(0, 240),
    });
    return NextResponse.json({ error: 'Sheets sync failed.' }, { status: 500 });
  }
}
