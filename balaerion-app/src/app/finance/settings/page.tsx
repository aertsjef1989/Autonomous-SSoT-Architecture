import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { DEFAULT_PHASE_CONFIG, DEFAULT_YEARLY_PARAMS } from '@/lib/finance/demo-data';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import FinanceSettingsClient from '@/components/finance/SettingsClient';

export const dynamic = 'force-dynamic';

export default async function FinanceSettingsPage() {
  const isOwnerLive = await isOwnerServerSession();
  if (!isOwnerLive) {
    return (
      <FinanceSettingsClient
        isOwnerLive={false}
        dbConfigured={false}
        phaseConfig={DEFAULT_PHASE_CONFIG}
        yearlyParams={DEFAULT_YEARLY_PARAMS}
      />
    );
  }

  const supabase = getPrivateOpsClient();
  if (!supabase) {
    return (
      <FinanceSettingsClient
        isOwnerLive={true}
        dbConfigured={false}
        phaseConfig={DEFAULT_PHASE_CONFIG}
        yearlyParams={DEFAULT_YEARLY_PARAMS}
      />
    );
  }

  const [pcRes, ypRes] = await Promise.all([
    supabase.from('phase_config').select('*').eq('id', 1).maybeSingle(),
    supabase.from('yearly_parameters').select('*').order('tax_year', { ascending: true }),
  ]);

  return (
    <FinanceSettingsClient
      isOwnerLive={true}
      dbConfigured={true}
      phaseConfig={pcRes.data ?? DEFAULT_PHASE_CONFIG}
      yearlyParams={ypRes.data?.length ? ypRes.data : DEFAULT_YEARLY_PARAMS}
    />
  );
}
