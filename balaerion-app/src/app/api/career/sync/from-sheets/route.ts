import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest, verifySyncSecretHeader } from '@/lib/auth/owner-guard';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const SyncSchema = z.object({
  source: z.literal('google_sheets_career'),
  applications: z.array(
    z.object({
      sheet_row_index: z.number().int().min(15),
      company: z.string().min(1),
      title: z.string().min(1),
      status: z.string(),
      track: z.enum(['Track A', 'Track B']),
    })
  ),
});

export async function POST(req: NextRequest) {
  if (!verifySyncSecretHeader(req) && !isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = SyncSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  const validStatuses = new Set([
    'to_apply',
    'applied',
    'assessment',
    'interviewing',
    'offer',
    'rejected',
    'withdrawn',
    'unavailable',
  ]);

  let synced = 0;
  for (const row of parsed.data.applications) {
    const status = validStatuses.has(row.status) ? row.status : 'to_apply';
    const { data: existing } = await db
      .from('career_applications')
      .select('id')
      .eq('sheet_row_index', row.sheet_row_index)
      .maybeSingle();
    if (existing) {
      await db
        .from('career_applications')
        .update({ status, track: row.track, last_sheet_sync_at: new Date().toISOString() })
        .eq('id', existing.id);
      synced++;
    }
  }

  await db.from('career_pipeline_runs').insert({
    run_type: 'sheet_fallback_sync',
    status: 'completed',
    jobs_fetched: synced,
    finished_at: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, synced });
}
