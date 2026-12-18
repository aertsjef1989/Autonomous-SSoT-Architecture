import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest, verifySyncSecretHeader } from '@/lib/auth/owner-guard';
import { generateInterviewBrief, runGmailStatusScan } from '@/lib/career/balerion-career';
import { updateCareerStatusInSheet } from '@/lib/career/sheets-fallback';
import { sendCareerTelegramText } from '@/lib/career/telegram';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const PayloadSchema = z.object({
  source: z.literal('gmail_apps_script_v1'),
  trackedCompanies: z.array(z.string()).max(100),
  events: z
    .array(
      z.object({
        gmailMessageId: z.string().min(4),
        gmailThreadId: z.string().optional(),
        senderDomain: z.string().min(3),
        subject: z.string().max(250),
        plainBody: z.string().max(1500),
        receivedAt: z.string(),
      })
    )
    .max(25),
});

export async function POST(req: NextRequest) {
  if (!verifySyncSecretHeader(req) && !isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = PayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({ error: 'Private Ops DB unconfigured.' }, { status: 503 });
  }

  let processed = 0;
  let briefsGenerated = 0;

  for (const ev of parsed.data.events) {
    const { data: existing } = await db
      .from('career_gmail_events')
      .select('id')
      .eq('gmail_message_id', ev.gmailMessageId)
      .maybeSingle();
    if (existing) continue;

    const scan = await runGmailStatusScan({
      trackedCompanies: parsed.data.trackedCompanies,
      senderDomain: ev.senderDomain,
      subject: ev.subject,
      plainBody: ev.plainBody,
    });

    const { data: appRow } = await db
      .from('career_applications')
      .select('id, job_id, company, title, sheet_row_index, status')
      .ilike('company', `%${scan.data.matchedCompany}%`)
      .in('status', ['applied', 'assessment', 'interviewing'])
      .limit(1)
      .maybeSingle();

    const statusMap: Record<string, string | null> = {
      rejection: 'rejected',
      interview: 'interviewing',
      assessment: 'assessment',
      ack: null,
      ignore: null,
    };
    const nextStatus = scan.data.confidence >= 0.75 ? statusMap[scan.data.classification] : null;

    await db.from('career_gmail_events').insert({
      application_id: appRow?.id ?? null,
      gmail_message_id: ev.gmailMessageId,
      gmail_thread_id: ev.gmailThreadId ?? null,
      sender_domain: ev.senderDomain,
      subject_redacted: ev.subject.slice(0, 120),
      snippet_plain: ev.plainBody.slice(0, 500),
      received_at: ev.receivedAt,
      classification: scan.data.classification,
      confidence: scan.data.confidence,
      llm_model: `${scan.provider}:${scan.model}`,
      status_applied: Boolean(nextStatus && appRow),
      telegram_alerted_at: nextStatus ? new Date().toISOString() : null,
    });

    if (nextStatus && appRow) {
      const nowIso = new Date().toISOString();
      await db
        .from('career_applications')
        .update({ status: nextStatus, last_status_change_at: nowIso, last_gmail_sync_at: nowIso })
        .eq('id', appRow.id);

      if (appRow.sheet_row_index) {
        await updateCareerStatusInSheet(
          appRow.sheet_row_index,
          nextStatus.charAt(0).toUpperCase() + nextStatus.slice(1),
          nowIso
        );
      }

      await sendCareerTelegramText(
        `Gmail Update (${scan.data.classification.toUpperCase()})\n${appRow.company} - ${appRow.title}\n${scan.data.shortSummary}`
      );

      // Auto-generate 1-page Signal Press Interview Brief on Gmail `interview` event
      if (scan.data.classification === 'interview') {
        let jdText = '';
        if (appRow.job_id) {
          const { data: jobRow } = await db
            .from('career_jobs')
            .select('jd_raw')
            .eq('id', appRow.job_id)
            .maybeSingle();
          jdText = jobRow?.jd_raw ?? '';
        }
        const brief = await generateInterviewBrief({
          company: appRow.company,
          title: appRow.title,
          jdText,
          emailSummary: scan.data.shortSummary,
        });
        await sendCareerTelegramText(`Signal Press Interview Brief (${appRow.company}):\n\n${brief}`);
        briefsGenerated++;
      }
    }
    processed++;
  }

  await db.from('career_pipeline_runs').insert({
    run_type: 'gmail_webhook',
    status: 'completed',
    jobs_scored: processed,
    finished_at: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true, processed, briefsGenerated });
}
