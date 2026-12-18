import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { updateCareerStatusInSheet } from '@/lib/career/sheets-fallback';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const UpdateStatusSchema = z.object({
  applicationId: z.string().uuid(),
  status: z.enum([
    'to_apply',
    'applied',
    'assessment',
    'interviewing',
    'offer',
    'rejected',
    'withdrawn',
    'unavailable',
  ]),
  notes: z.string().max(1000).optional(),
});

export async function GET(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }
  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({ ok: true, applications: [], dbConfigured: false });
  }
  const { data } = await db
    .from('career_applications')
    .select('*')
    .order('last_status_change_at', { ascending: false });
  return NextResponse.json({ ok: true, applications: data ?? [], dbConfigured: true });
}

export async function PATCH(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = UpdateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await db
    .from('career_applications')
    .update({
      status: parsed.data.status,
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
      last_status_change_at: nowIso,
      ...(parsed.data.status === 'applied' ? { applied_at: nowIso } : {}),
    })
    .eq('id', parsed.data.applicationId)
    .select('id, sheet_row_index, status')
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: 'Application not found' }, { status: 404 });
  }

  if (updated.sheet_row_index) {
    const label = parsed.data.status
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    await updateCareerStatusInSheet(updated.sheet_row_index, label);
    await db
      .from('career_applications')
      .update({ last_sheet_sync_at: nowIso })
      .eq('id', updated.id);
  }

  revalidatePath('/career');
  revalidatePath('/career/applications');
  return NextResponse.json({
    ok: true,
    updated,
    offerSimulatorHint: updated.status === 'offer',
  });
}
