import { NextRequest, NextResponse } from 'next/server';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '\uFEFF' + [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

export async function GET(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  const [apps, queue, funnel] = await Promise.all([
    db.from('career_applications').select('*').order('updated_at', { ascending: false }),
    db.from('v_career_fresh_queue').select('*').order('fit_score', { ascending: false }),
    db.from('v_career_track_funnel').select('*'),
  ]);

  const csv = toCsv((apps.data ?? []) as Record<string, unknown>[]);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="career_os_export_${new Date().toISOString().slice(0, 10)}.csv"`,
      'X-Career-Queue-Count': String(queue.data?.length ?? 0),
      'X-Career-Tracks': String(funnel.data?.length ?? 0),
      'Cache-Control': 'no-store',
    },
  });
}
