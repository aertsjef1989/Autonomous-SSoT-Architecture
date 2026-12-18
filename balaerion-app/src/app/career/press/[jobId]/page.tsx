import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { buildDefaultTailoredCv, TailoredCvOutputSchema } from '@/lib/career/master-cvs';
import { sanitizeTailoredCv } from '@/lib/press/cv-schema';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';
import { CareerNavBar } from '@/components/career/CareerNavBar';
import { CvStudioClient } from '@/components/signal-press/CvStudioClient';

export const dynamic = 'force-dynamic';

export default async function CareerPressStudioPage({
  params,
}: {
  params: { jobId: string };
}) {
  const isOwnerLive = await isOwnerServerSession();
  const db = isOwnerLive ? getPrivateOpsClient() : null;

  let company = 'Target Company (Manual Studio)';
  let roleTitle = 'GTM Systems & RevOps Specialist';
  let jdText = '';
  let tailored = buildDefaultTailoredCv('track_a_revops_gtm');

  if (isOwnerLive && db && !params.jobId.startsWith('demo-') && !params.jobId.startsWith('manual') && !params.jobId.startsWith('clip-')) {
    const [jobRes, cvRes] = await Promise.all([
      db.from('career_jobs').select('company, title, jd_raw').eq('id', params.jobId).maybeSingle(),
      db
        .from('career_cv_versions')
        .select('tailored_json')
        .eq('job_id', params.jobId)
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (jobRes.data) {
      company = jobRes.data.company;
      roleTitle = jobRes.data.title;
      jdText = jobRes.data.jd_raw ?? '';
    }
    if (cvRes.data?.tailored_json) {
      const parsed = TailoredCvOutputSchema.safeParse(cvRes.data.tailored_json);
      if (parsed.success) {
        tailored = sanitizeTailoredCv(parsed.data);
      }
    }
  }

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg">
      <CareerNavBar isOwnerLive={isOwnerLive} dbConfigured={Boolean(db)} />
      <CvStudioClient
        isOwnerLive={isOwnerLive}
        dbConfigured={Boolean(db)}
        jobId={params.jobId}
        initialCompany={company}
        initialRoleTitle={roleTitle}
        initialJdText={jdText}
        initialTailored={tailored}
      />
    </div>
  );
}
