import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { isOwnerRequest } from '@/lib/auth/owner-guard';
import { buildDefaultTailoredCv, TailoredCvOutputSchema } from '@/lib/career/master-cvs';
import { exportCvToDocxBuffer } from '@/lib/press/cv-exporters/docx';
import { exportCvToGoogleDocsPayload } from '@/lib/press/cv-exporters/gdocs';
import { exportCvToMarkdown } from '@/lib/press/cv-exporters/markdown';
import { exportCvToPdfBuffer } from '@/lib/press/cv-exporters/pdf';
import { sanitizeTailoredCv } from '@/lib/press/cv-schema';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';

const ExportPayloadSchema = z.object({
  format: z.enum(['pdf', 'docx', 'gdocs', 'markdown', 'save']),
  company: z.string().max(120).optional(),
  roleTitle: z.string().max(160).optional(),
  tailored: TailoredCvOutputSchema,
});

export async function GET(
  req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json({
      ok: true,
      dbConfigured: false,
      job: {
        id: params.jobId,
        company: 'Manual Studio Draft',
        title: 'GTM Systems & RevOps Specialist',
        jd_raw: '',
      },
      tailored: buildDefaultTailoredCv('track_a_revops_gtm'),
    });
  }

  const [jobRes, cvRes] = await Promise.all([
    db.from('career_jobs').select('*').eq('id', params.jobId).maybeSingle(),
    db
      .from('career_cv_versions')
      .select('*')
      .eq('job_id', params.jobId)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const tailored = cvRes.data?.tailored_json
    ? sanitizeTailoredCv(TailoredCvOutputSchema.parse(cvRes.data.tailored_json))
    : buildDefaultTailoredCv('track_a_revops_gtm');

  return NextResponse.json({
    ok: true,
    dbConfigured: true,
    job: jobRes.data ?? null,
    cvVersion: cvRes.data ?? null,
    tailored,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { jobId: string } }
) {
  if (!isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner session required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = ExportPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'CV schema validation failed.', details: parsed.error.issues.slice(0, 5) },
      { status: 400 }
    );
  }

  const clean = sanitizeTailoredCv(parsed.data.tailored);
  const safeSlug = (parsed.data.company || params.jobId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 48);

  if (parsed.data.format === 'save') {
    const db = getPrivateOpsClient();
    if (!db) {
      return NextResponse.json({ ok: true, savedToDb: false, tailored: clean });
    }
    const pdfBuf = await exportCvToPdfBuffer(clean);
    const sha256 = crypto.createHash('sha256').update(pdfBuf).digest('hex');
    const { data: latest } = await db
      .from('career_cv_versions')
      .select('version_number')
      .eq('job_id', params.jobId)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextVersion = (latest?.version_number ?? 0) + 1;
    const storagePath = `${new Date().toISOString().slice(0, 7)}/${params.jobId}_v${nextVersion}.pdf`;
    await db.storage
      .from('career-cvs')
      .upload(storagePath, pdfBuf, { contentType: 'application/pdf', upsert: true });

    await db.from('career_cv_versions').insert({
      job_id: params.jobId,
      version_number: nextVersion,
      archetype_id: clean.archetypeId,
      tailored_json: clean,
      honest_gaps_note: clean.honestGapsNote,
      storage_path: storagePath,
      sha256_pdf: sha256,
      llm_provider: 'signal-press-manual',
      llm_model: 'cv_ats_v1',
    });

    return NextResponse.json({
      ok: true,
      savedToDb: true,
      versionNumber: nextVersion,
      storagePath,
      sha256Pdf: sha256,
    });
  }

  if (parsed.data.format === 'pdf') {
    const pdfBuf = await exportCvToPdfBuffer(clean);
    const sha256 = crypto.createHash('sha256').update(pdfBuf).digest('hex');
    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Jef_Aerts_CV_${safeSlug}.pdf"`,
        'X-Content-SHA256': sha256,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (parsed.data.format === 'docx') {
    const docxBuf = await exportCvToDocxBuffer(clean);
    return new NextResponse(new Uint8Array(docxBuf), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="Jef_Aerts_CV_${safeSlug}.docx"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (parsed.data.format === 'gdocs') {
    const payload = exportCvToGoogleDocsPayload(clean, {
      company: parsed.data.company,
      roleTitle: parsed.data.roleTitle,
    });
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="Jef_Aerts_CV_${safeSlug}_gdocs.json"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const md = exportCvToMarkdown(clean);
  return new NextResponse(md, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="Jef_Aerts_CV_${safeSlug}.md"`,
      'Cache-Control': 'no-store',
    },
  });
}
