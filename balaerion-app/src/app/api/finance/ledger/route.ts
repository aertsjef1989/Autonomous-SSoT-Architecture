import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { appendRowsToLedgerSheet } from '@/lib/finance/sheets';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const RowSchema = z.object({
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().min(1).max(300),
  flow_type: z.string().min(1).max(80),
  category: z.string().min(1).max(80),
  payment_source: z.string().min(1).max(80),
  amount_eur: z.number().positive(),
  flex_status: z.string().default('N/A'),
  irs_tag: z.string().default('Non-Deductible'),
  receipt_path: z.string().optional().nullable(),
});

const PayloadSchema = z.object({
  rows: z.array(RowSchema).min(1).max(200),
});

export async function POST(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const { rows } = PayloadSchema.parse(body);

    const { startRow } = await appendRowsToLedgerSheet(rows);

    const { error } = await supabase.from('fact_ledger').upsert(
      rows.map((r, idx) => ({
        sheets_row_num: startRow + idx,
        ...r,
        synced_at: new Date().toISOString(),
      })),
      { onConflict: 'sheets_row_num' }
    );
    if (error) throw error;

    await supabase.from('sync_audit_log').insert({
      source: 'vercel_write_through',
      rows_synced: rows.length,
      status: 'SUCCESS',
    });

    return NextResponse.json({ ok: true, inserted: rows.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to log entry';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
