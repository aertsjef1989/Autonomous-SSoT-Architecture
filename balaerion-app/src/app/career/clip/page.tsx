import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { isPrivateOpsConfigured } from '@/lib/supabase/private-ops';
import { CareerNavBar } from '@/components/career/CareerNavBar';
import { ClipperClient } from '@/components/career/ClipperClient';

export const dynamic = 'force-dynamic';

export default async function CareerClipPage({
  searchParams,
}: {
  searchParams?: { url?: string; title?: string };
}) {
  const isOwnerLive = await isOwnerServerSession();
  const initialUrl = typeof searchParams?.url === 'string' ? searchParams.url : '';
  const initialTitle = typeof searchParams?.title === 'string' ? searchParams.title : '';

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
      <CareerNavBar isOwnerLive={isOwnerLive} dbConfigured={isOwnerLive && isPrivateOpsConfigured()} />
      <ClipperClient
        isOwnerLive={isOwnerLive}
        initialUrl={isOwnerLive ? initialUrl : ''}
        initialTitle={isOwnerLive ? initialTitle : ''}
      />
    </div>
  );
}
