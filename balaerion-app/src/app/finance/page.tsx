import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { DEMO_FINANCE_DASHBOARD } from '@/lib/finance/demo-data';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import FinanceDashboardClient from '@/components/finance/DashboardClient';

export const dynamic = 'force-dynamic';

export default async function FinanceCockpitPage() {
  const isOwnerLive = await isOwnerServerSession();
  if (!isOwnerLive) {
    return (
      <FinanceDashboardClient
        isOwnerLive={false}
        dbConfigured={false}
        initialData={DEMO_FINANCE_DASHBOARD}
      />
    );
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return (
      <FinanceDashboardClient
        isOwnerLive={true}
        dbConfigured={false}
        initialData={DEMO_FINANCE_DASHBOARD}
      />
    );
  }

  const activeTaxYear = 2027;
  const [reconRes, irsRes, syncRes, txRes] = await Promise.all([
    supabase.from('v_bank_reconciliation').select('*').maybeSingle(),
    supabase.from('v_irs_credit_tracker').select('*').eq('tax_year', activeTaxYear).maybeSingle(),
    supabase.from('sync_audit_log').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('v_bi_fact_ledger').select('*').order('transaction_date', { ascending: false }).limit(25),
  ]);

  return (
    <FinanceDashboardClient
      isOwnerLive={true}
      dbConfigured={true}
      initialData={{
        reconciliation: reconRes.data ?? null,
        irs: irsRes.data ?? null,
        lastSync: syncRes.data ?? null,
        recentTransactions: txRes.data ?? [],
      }}
    />
  );
}
