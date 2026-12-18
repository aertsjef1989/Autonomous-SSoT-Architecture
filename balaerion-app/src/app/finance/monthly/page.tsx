import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { DEMO_FINANCE_BUDGET_ROWS, DEMO_FINANCE_DASHBOARD } from '@/lib/finance/demo-data';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import FinanceMonthlyViewClient from '@/components/finance/MonthlyViewClient';

export const dynamic = 'force-dynamic';

export default async function FinanceMonthlyPage() {
  const isOwnerLive = await isOwnerServerSession();
  if (!isOwnerLive) {
    return (
      <FinanceMonthlyViewClient
        isOwnerLive={false}
        dbConfigured={false}
        budgetRows={DEMO_FINANCE_BUDGET_ROWS}
        transactions={DEMO_FINANCE_DASHBOARD.recentTransactions}
      />
    );
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return (
      <FinanceMonthlyViewClient
        isOwnerLive={true}
        dbConfigured={false}
        budgetRows={DEMO_FINANCE_BUDGET_ROWS}
        transactions={DEMO_FINANCE_DASHBOARD.recentTransactions}
      />
    );
  }

  const [budgetRes, txRes] = await Promise.all([
    supabase.from('v_bi_dim_budget_plan').select('*').order('year_month', { ascending: true }),
    supabase.from('v_bi_fact_ledger').select('*').order('transaction_date', { ascending: false }),
  ]);

  return (
    <FinanceMonthlyViewClient
      isOwnerLive={true}
      dbConfigured={true}
      budgetRows={budgetRes.data ?? []}
      transactions={txRes.data ?? []}
    />
  );
}
