import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { runCareerCvTailor, runCareerTriage } from '@/lib/career/balerion-career';
import { assertSafeHttpsJobUrl, extractFullJd } from '@/lib/career/jd-extractor';
import { exportCvToPdfBuffer } from '@/lib/press/cv-exporters/pdf';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ClipSchema = z.object({
  url: z.string().url().max(1500),
  title: z.string().max(200).optional(),
  company: z.string().max(120).optional(),
  location: z.string().max(120).optional(),
  pastedJd: z.string().max(12_000).optional(),
});

function inferCompanyFromUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const parts = u.hostname.replace(/^www\./, '').split('.');
    const base = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return 'Clipped Role';
  }
}

/**
 * POST /api/career/clip (Owner-Only Chrome Bookmarklet Clipper Backend):
 * 1) Strict HTTPS + SSRF IP-block validation on URL.
 * 2) Runs 5-tier JD waterfall -> career:triage -> career:cv_tailor -> Signal Press PDF.
 * 3) Persists to Private Ops DB when configured and returns redirect target `/career/press/[jobId]`.
 */
export async function POST(req: NextRequest) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = ClipSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid clip request.' }, { status: 400 });
  }

  let safeUrl: string;
  try {
    safeUrl = assertSafeHttpsJobUrl(parsed.data.url);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Blocked URL' },
      { status: 400 }
    );
  }

  const company = (parsed.data.company || '').trim() || inferCompanyFromUrl(safeUrl);
  const title = (parsed.data.title || '').trim() || 'Clipped Opportunity';
  const location = (parsed.data.location || '').trim() || 'Remote EMEA / Lisbon';

  const extracted = await extractFullJd(safeUrl, parsed.data.pastedJd);
  const jdText = extracted.text || `${title} at ${company} (${location})`;

  const triage = await runCareerTriage({ company, title, location, jdText });
  const tailored = await runCareerCvTailor({
    archetypeId: triage.data.recommendedArchetype,
    company,
    title,
    jdText,
  });

  const pdfBuf = await exportCvToPdfBuffer(tailored.data);
  const sha256Pdf = crypto.createHash('sha256').update(pdfBuf).digest('hex');

  const db = getPrivateOpsClient();
  let jobId = `clip-${crypto.randomBytes(6).toString('hex')}`;
  let persisted = false;

  if (db) {
    const dedupeHash = crypto
      .createHash('sha256')
      .update(`${company.toLowerCase()}|${title.toLowerCase()}|${safeUrl}`)
      .digest('hex');

    const { data: existing } = await db
      .from('career_jobs')
      .select('id')
      .eq('dedupe_hash', dedupeHash)
      .maybeSingle();

    if (existing?.id) {
      jobId = existing.id;
    } else {
      const { data: inserted } = await db
        .from('career_jobs')
        .insert({
          dedupe_hash: dedupeHash,
          company,
          title,
          normalized_title: title.toLowerCase(),
          location,
          work_mode: triage.data.workMode,
          source_type: 'bookmarklet_clip',
          source_ats: 'bookmarklet',
          apply_url: safeUrl,
          jd_raw: jdText.slice(0, 12_000),
          jd_extraction_tier: extracted.tier,
          published_at: new Date().toISOString(),
          track: triage.data.track,
          has_benelux_bonus: triage.data.beneluxDutchMatch,
          fit_score: triage.finalScore,
          triage_status: 'cv_ready',
          triage_model: `${triage.provider}:${triage.model}`,
          triage_json: triage.data,
        })
        .select('id')
        .single();
      if (inserted?.id) jobId = inserted.id;
    }

    const storagePath = `${new Date().toISOString().slice(0, 7)}/${jobId}_v1.pdf`;
    await db.storage
      .from('career-cvs')
      .upload(storagePath, pdfBuf, { contentType: 'application/pdf', upsert: true });

    await db.from('career_cv_versions').upsert(
      {
        job_id: jobId,
        version_number: 1,
        archetype_id: tailored.data.archetypeId,
        tailored_json: tailored.data,
        honest_gaps_note: tailored.data.honestGapsNote,
        storage_path: storagePath,
        sha256_pdf: sha256Pdf,
        llm_provider: tailored.provider,
        llm_model: tailored.model,
      },
      { onConflict: 'job_id,version_number' }
    );
    persisted = true;
  }

  return NextResponse.json(
    {
      ok: true,
      jobId,
      persisted,
      redirectUrl: `/career/press/${encodeURIComponent(jobId)}`,
      extractionTier: extracted.tier,
      fitScore: triage.finalScore,
      triage: triage.data,
      tailored: tailored.data,
      sha256Pdf,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
