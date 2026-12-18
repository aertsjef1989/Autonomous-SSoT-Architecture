import { NextRequest, NextResponse } from 'next/server';
import { isOwnerRequest, verifyCronSecretHeader } from '@/lib/auth/owner-guard';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!verifyCronSecretHeader(req) && !isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: 'Private Ops DB unconfigured (FINANCE_SUPABASE_* unset).' },
      { status: 503 }
    );
  }

  const currentYear = new Date().getUTCFullYear();
  const digestMonth = new Date().toISOString().slice(0, 7);

  const [reconRes, irsRes] = await Promise.all([
    supabase.from('v_bank_reconciliation').select('*').maybeSingle(),
    supabase.from('v_irs_credit_tracker').select('*').eq('tax_year', currentYear).maybeSingle(),
  ]);

  const recon = reconRes.data;
  const irs = irsRes.data;

  const { error } = await supabase.from('monthly_digest_log').insert({
    digest_month: digestMonth,
    reconciliation_status: recon?.status ?? 'UNKNOWN',
    variance_eur: recon?.variance_eur ?? 0,
    pending_flexperks_eur: recon?.pending_flex_float ?? 0,
    irs_inside_cap_used_eur: irs?.inside_cap_total_credit ?? 0,
    irs_headroom_eur: irs?.inside_cap_headroom_eur ?? 0,
  });

  if (error) {
    return NextResponse.json({ error: 'Failed to record monthly digest.' }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    digest_month: digestMonth,
    reconciliation: recon?.status ?? 'UNKNOWN',
    irs_headroom_eur: irs?.inside_cap_headroom_eur ?? 0,
  });
}
