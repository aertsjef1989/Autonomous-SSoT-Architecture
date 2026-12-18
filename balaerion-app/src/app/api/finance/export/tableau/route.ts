import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export async function GET(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  const [factRes, budgetRes, nwRes, reconRes] = await Promise.all([
    supabase.from('v_bi_fact_ledger').select('*').order('transaction_date', { ascending: true }),
    supabase.from('v_bi_dim_budget_plan').select('*').order('year_month', { ascending: true }),
    supabase.from('net_worth_snapshots').select('*').order('year_month', { ascending: true }),
    supabase.from('v_bank_reconciliation').select('*').maybeSingle(),
  ]);

  if (factRes.error || budgetRes.error || nwRes.error) {
    return NextResponse.json({ error: 'Failed to export Tableau bundle.' }, { status: 500 });
  }

  const zip = new JSZip();
  zip.file('bi_fact_ledger.csv', toCsv((factRes.data ?? []) as Record<string, unknown>[]));
  zip.file('bi_dim_budget_plan.csv', toCsv((budgetRes.data ?? []) as Record<string, unknown>[]));
  zip.file('bi_net_worth_snapshots.csv', toCsv((nwRes.data ?? []) as Record<string, unknown>[]));
  zip.file(
    'export_manifest.json',
    JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        fact_ledger_rows: factRes.data?.length ?? 0,
        budget_plan_rows: budgetRes.data?.length ?? 0,
        net_worth_rows: nwRes.data?.length ?? 0,
        reconciliation: reconRes.data ?? null,
      },
      null,
      2
    )
  );

  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const dateTag = new Date().toISOString().slice(0, 10);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="lisbon_finance_tableau_${dateTag}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
