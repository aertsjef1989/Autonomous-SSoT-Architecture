import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isOwnerRequest, verifyCronSecretHeader } from '@/lib/auth/owner-guard';
import {
  DAILY_ATS_DISCOVERY_DORKS,
  extractAtsTargetFromUrl,
  INITIAL_WATCHLIST_SEED,
  prefilterJobListing,
} from '@/lib/career/ats-engine';
import {
  pollAtsWatchlistBoards,
  pollOptionalKeyedAggregators,
  pollZeroKeyRemoteFeeds,
} from '@/lib/career/ats-parsers';
import { runCareerCvTailor, runCareerTriage } from '@/lib/career/balerion-career';
import { extractFullJd } from '@/lib/career/jd-extractor';
import { appendCareerMatchToSheet } from '@/lib/career/sheets-fallback';
import { sendDay7GhostingNudge, sendTelegramJobCard } from '@/lib/career/telegram';
import { exportCvToPdfBuffer } from '@/lib/press/cv-exporters/pdf';
import { getPrivateOpsClient } from '@/lib/supabase/private-ops';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!verifyCronSecretHeader(req) && !isOwnerRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getPrivateOpsClient();
  if (!db) {
    return NextResponse.json(
      { ok: false, error: 'Private Ops DB unconfigured (FINANCE_SUPABASE_* unset).' },
      { status: 503 }
    );
  }

  const { data: runRow } = await db
    .from('career_pipeline_runs')
    .insert({ run_type: 'daily_cron', status: 'running' })
    .select('id')
    .single();

  // Seed initial watchlist if empty
  const { count } = await db.from('career_watchlist').select('*', { count: 'exact', head: true });
  if (!count || count === 0) {
    await db.from('career_watchlist').upsert(
      INITIAL_WATCHLIST_SEED.map((s) => ({
        company: s.company,
        ats_provider: s.ats,
        ats_slug: s.slug,
        segment: s.segment,
        priority: s.priority,
        discovered_via: 'seed',
      })),
      { onConflict: 'ats_provider,ats_slug' }
    );
  }

  // 1. Run 3 daily Serper discovery dorks
  let discoveredCount = 0;
  const serperKey = (process.env.SERPER_API_KEY ?? '').trim();
  if (serperKey) {
    const dayIdx = Math.floor(Date.now() / 86_400_000) % DAILY_ATS_DISCOVERY_DORKS.length;
    const todaysDorks = [0, 1, 2].map(
      (o) => DAILY_ATS_DISCOVERY_DORKS[(dayIdx + o) % DAILY_ATS_DISCOVERY_DORKS.length]
    );
    for (const dork of todaysDorks) {
      try {
        const res = await fetch('https://google.serper.dev/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-API-KEY': serperKey },
          body: JSON.stringify({ q: dork.query, tbs: dork.tbs, num: 20 }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as { organic?: Array<{ link?: string }> };
        for (const item of json.organic ?? []) {
          if (!item.link) continue;
          const target = extractAtsTargetFromUrl(item.link);
          if (!target) continue;
          const { error } = await db.from('career_watchlist').insert({
            company: target.slug.replace(/[-_]/g, ' '),
            ats_provider: target.ats,
            ats_slug: target.slug,
            segment: 'auto_discovered',
            priority: 1,
            discovered_via: dork.id,
          });
          if (!error) discoveredCount++;
        }
      } catch {
        /* non-fatal */
      }
    }
  }

  // 2. Poll up to 25 active ATS boards (all 8 zero-key ATS parsers) + 5 zero-key remote feeds + optional aggregators
  const { data: boards } = await db
    .from('career_watchlist')
    .select('id, company, ats_provider, ats_slug, consecutive_404s')
    .eq('status', 'active')
    .order('last_polled_at', { ascending: true, nullsFirst: true })
    .limit(25);

  const [atsCandidates, remoteCandidates, aggCandidates] = await Promise.all([
    pollAtsWatchlistBoards(boards ?? [], async (boardId, st) => {
      await db
        .from('career_watchlist')
        .update({
          consecutive_404s: st.next404Count,
          status: st.is404 && st.next404Count >= 3 ? 'needs_reverify' : 'active',
          last_polled_at: new Date().toISOString(),
        })
        .eq('id', boardId);
    }),
    pollZeroKeyRemoteFeeds(),
    pollOptionalKeyedAggregators(),
  ]);

  const rawCandidates = [...atsCandidates, ...remoteCandidates, ...aggCandidates];

  // 3. Prefilter, extract full JD, triage, generate Signal Press CV PDF (>=85%), mirror to Sheets & Telegram
  let prefilteredCount = 0;
  let scoredCount = 0;
  let cvsGenerated = 0;

  for (const cand of rawCandidates) {
    const pre = prefilterJobListing({
      title: cand.title,
      location: cand.location,
      descriptionSnippet: cand.inlineJd?.slice(0, 600),
      publishedAt: cand.publishedAt,
    });
    if (!pre.pass) continue;
    prefilteredCount++;

    const dedupeHash = crypto
      .createHash('sha256')
      .update(`${cand.company.toLowerCase()}|${cand.title.toLowerCase()}|${cand.applyUrl}`)
      .digest('hex');

    const { data: exists } = await db
      .from('career_jobs')
      .select('id')
      .eq('dedupe_hash', dedupeHash)
      .maybeSingle();
    if (exists) continue;
    if (scoredCount >= 20) break;

    const extracted = await extractFullJd(cand.applyUrl, cand.inlineJd);
    const triage = await runCareerTriage({
      company: cand.company,
      title: cand.title,
      location: cand.location,
      jdText: extracted.text,
    });
    scoredCount++;

    const { data: insertedJob } = await db
      .from('career_jobs')
      .insert({
        watchlist_id: cand.watchlistId ?? null,
        dedupe_hash: dedupeHash,
        external_job_id: cand.externalJobId ?? null,
        company: cand.company,
        title: cand.title,
        normalized_title: cand.title.toLowerCase(),
        location: cand.location,
        work_mode: triage.data.workMode,
        source_type: cand.sourceType,
        source_ats: cand.sourceAts,
        apply_url: cand.applyUrl,
        jd_raw: extracted.text.slice(0, 12_000),
        jd_extraction_tier: extracted.tier,
        published_at: cand.publishedAt?.toISOString() ?? new Date().toISOString(),
        track: triage.data.track,
        has_benelux_bonus: triage.data.beneluxDutchMatch,
        fit_score: triage.finalScore,
        triage_status: triage.finalScore >= 85 ? 'cv_ready' : 'scored',
        triage_model: `${triage.provider}:${triage.model}`,
        triage_json: triage.data,
      })
      .select('id')
      .single();

    if (insertedJob && triage.finalScore >= 85) {
      const tailored = await runCareerCvTailor({
        archetypeId: triage.data.recommendedArchetype,
        company: cand.company,
        title: cand.title,
        jdText: extracted.text,
      });
      const pdfBuf = await exportCvToPdfBuffer(tailored.data);
      const storagePath = `${new Date().toISOString().slice(0, 7)}/${insertedJob.id}_v1.pdf`;
      await db.storage
        .from('career-cvs')
        .upload(storagePath, pdfBuf, { contentType: 'application/pdf', upsert: true });
      const { data: signed } = await db.storage
        .from('career-cvs')
        .createSignedUrl(storagePath, 60 * 60 * 24);

      await db.from('career_cv_versions').insert({
        job_id: insertedJob.id,
        version_number: 1,
        archetype_id: tailored.data.archetypeId,
        tailored_json: tailored.data,
        honest_gaps_note: tailored.data.honestGapsNote,
        storage_path: storagePath,
        sha256_pdf: crypto.createHash('sha256').update(pdfBuf).digest('hex'),
        llm_provider: tailored.provider,
        llm_model: tailored.model,
      });
      cvsGenerated++;

      await appendCareerMatchToSheet({
        company: cand.company,
        title: cand.title,
        location: cand.location,
        fitScore: triage.finalScore,
        summary: triage.data.topReasons.join(' | '),
        applyUrl: cand.applyUrl,
        status: 'To Apply',
        cvPdfUrl: signed?.signedUrl ?? '',
        pubDateIso: (cand.publishedAt ?? new Date()).toISOString(),
        track: triage.data.track,
        sourceAts: cand.sourceAts,
      });

      await sendTelegramJobCard({
        jobId: insertedJob.id,
        company: cand.company,
        title: cand.title,
        location: cand.location,
        fitScore: triage.finalScore,
        track: triage.data.track,
        hasBeneluxBonus: triage.data.beneluxDutchMatch,
        applyUrl: cand.applyUrl,
        cvSignedUrl: signed?.signedUrl,
        honestGapsNote: tailored.data.honestGapsNote,
      });
      await db
        .from('career_jobs')
        .update({ telegram_notified_at: new Date().toISOString() })
        .eq('id', insertedJob.id);
    }
  }

  // 4. Day-7 Applied Ghosting Nudge (roles stuck in `applied` for 7-10 days)
  let ghostingNudgesSent = 0;
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
  const { data: staleApps } = await db
    .from('career_applications')
    .select('id, company, title, applied_at')
    .eq('status', 'applied')
    .lte('applied_at', sevenDaysAgo)
    .gte('applied_at', tenDaysAgo)
    .limit(3);

  for (const app of staleApps ?? []) {
    if (!app.applied_at) continue;
    await sendDay7GhostingNudge({
      applicationId: app.id,
      company: app.company,
      title: app.title,
      appliedAtIso: app.applied_at,
    });
    ghostingNudgesSent++;
  }

  if (runRow?.id) {
    await db
      .from('career_pipeline_runs')
      .update({
        status: 'completed',
        companies_polled: boards?.length ?? 0,
        jobs_fetched: rawCandidates.length,
        jobs_prefiltered: prefilteredCount,
        jobs_scored: scoredCount,
        cvs_generated: cvsGenerated,
        new_watchlist_discovered: discoveredCount,
        finished_at: new Date().toISOString(),
      })
      .eq('id', runRow.id);
  }

  return NextResponse.json({
    ok: true,
    discoveredCount,
    jobsFetched: rawCandidates.length,
    prefilteredCount,
    scoredCount,
    cvsGenerated,
    ghostingNudgesSent,
  });
}
