import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import { BookmarkletCard } from '@/components/career/BookmarkletCard';
import { CareerNavBar } from '@/components/career/CareerNavBar';

export const dynamic = 'force-dynamic';

export default async function CareerSettingsPage() {
  const isOwnerLive = await isOwnerServerSession();
  const db = isOwnerLive ? getPrivateOpsClient() : null;

  let health: Record<string, unknown> | null = null;
  if (isOwnerLive && db) {
    const { data } = await db.from('v_career_sync_health').select('*').maybeSingle();
    health = data;
  }

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg text-zinc-100">
      <CareerNavBar isOwnerLive={isOwnerLive} dbConfigured={Boolean(db)} />
      <div className="mx-auto max-w-6xl space-y-6 px-5 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="m-0 text-lg font-semibold">Watchlist Health, Chrome Clipper &amp; Export</h1>
          {isOwnerLive && db && (
            <a
              href="/api/career/export"
              className="rounded-lg bg-mint px-4 py-2 text-xs font-semibold text-carbon-bg no-underline"
            >
              Export Career CSV
            </a>
          )}
        </div>

        {isOwnerLive && <BookmarkletCard />}

        <div className="rounded-xl border border-carbon-border bg-carbon-surface p-5 font-mono text-xs text-zinc-300">
          {!isOwnerLive
            ? 'Unlock Owner Live Mode via /admin to inspect watchlist health and copy the CSP-safe Chrome Bookmarklet.'
            : db
              ? JSON.stringify(health ?? { status: 'connected', note: 'Run daily-hunt cron to seed watchlist' }, null, 2)
              : 'Owner Live Mode active (FINANCE_SUPABASE_* unset - Private Ops DB in Demo fallback).'}
        </div>
      </div>
    </div>
  );
}
