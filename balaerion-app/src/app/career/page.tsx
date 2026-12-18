import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { DEMO_CAREER_SUMMARY, DEMO_FRESH_QUEUE } from '@/lib/career/demo-data';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import { CareerCockpitClient } from '@/components/career/CareerCockpitClient';
import { CareerNavBar } from '@/components/career/CareerNavBar';

export const dynamic = 'force-dynamic';

export default async function CareerCockpitPage() {
  const isOwnerLive = (await isOwnerServerSession()) && process.env.CAREER_DEMO_MODE !== 'true';

  if (!isOwnerLive) {
    return (
      <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
        <CareerNavBar isOwnerLive={false} dbConfigured={false} />
        <CareerCockpitClient
          isOwnerLive={false}
          summary={DEMO_CAREER_SUMMARY}
          queue={DEMO_FRESH_QUEUE}
        />
      </div>
    );
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return (
      <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
        <CareerNavBar isOwnerLive={true} dbConfigured={false} />
        <CareerCockpitClient
          isOwnerLive={true}
          summary={DEMO_CAREER_SUMMARY}
          queue={DEMO_FRESH_QUEUE}
        />
      </div>
    );
  }

  const [summaryRes, queueRes] = await Promise.all([
    db.from('v_career_pipeline_summary').select('*').maybeSingle(),
    db.from('v_career_fresh_queue').select('*').order('fit_score', { ascending: false }).limit(50),
  ]);

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
      <CareerNavBar isOwnerLive={true} dbConfigured={true} />
      <CareerCockpitClient
        isOwnerLive={true}
        summary={(summaryRes.data ?? DEMO_CAREER_SUMMARY) as Record<string, number | string | null>}
        queue={(queueRes.data ?? []) as typeof DEMO_FRESH_QUEUE}
      />
    </div>
  );
}
