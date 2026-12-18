import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { DEMO_APPLICATIONS } from '@/lib/career/demo-data';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import { ApplicationsClient } from '@/components/career/ApplicationsClient';
import { CareerNavBar } from '@/components/career/CareerNavBar';

export const dynamic = 'force-dynamic';

export default async function CareerApplicationsPage() {
  const isOwnerLive = await isOwnerServerSession();
  if (!isOwnerLive) {
    return (
      <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
        <CareerNavBar isOwnerLive={false} dbConfigured={false} />
        <ApplicationsClient isOwnerLive={false} dbConfigured={false} initialApps={DEMO_APPLICATIONS} />
      </div>
    );
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return (
      <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
        <CareerNavBar isOwnerLive={true} dbConfigured={false} />
        <ApplicationsClient isOwnerLive={true} dbConfigured={false} initialApps={DEMO_APPLICATIONS} />
      </div>
    );
  }

  const { data } = await db
    .from('career_applications')
    .select('id, job_id, company, title, track, status, applied_at')
    .order('last_status_change_at', { ascending: false });

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
      <CareerNavBar isOwnerLive={true} dbConfigured={true} />
      <ApplicationsClient isOwnerLive={true} dbConfigured={true} initialApps={data ?? []} />
    </div>
  );
}
