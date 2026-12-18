'use client';

import Link from 'next/link';
import { useState } from 'react';

interface QueueItem {
  id: string;
  company: string;
  title: string;
  location: string;
  track: string;
  has_benelux_bonus: boolean;
  fit_score: number;
  source_ats: string | null;
  freshness_rag: string;
  apply_url?: string;
  honest_gaps_note?: string | null;
}

export function CareerCockpitClient({
  isOwnerLive,
  summary,
  queue,
}: {
  isOwnerLive: boolean;
  summary: Record<string, number | string | null>;
  queue: QueueItem[];
}) {
  const [trackFilter, setTrackFilter] = useState<'ALL' | 'Track A' | 'Track B'>('ALL');
  const visible = queue.filter((q) => trackFilter === 'ALL' || q.track === trackFilter);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-6 text-zinc-100">
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { label: 'Active Applied', value: summary.applied_count ?? 0 },
          {
            label: 'Interviews / Assessments',
            value: Number(summary.interviewing_count ?? 0) + Number(summary.assessment_count ?? 0),
          },
          { label: 'Track A (GTM / RevOps)', value: summary.track_a_count ?? 0 },
          { label: 'Track B (CSM / Onboarding)', value: summary.track_b_count ?? 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <div className="text-xs uppercase tracking-wider text-carbon-muted">{kpi.label}</div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-mint">
              {String(kpi.value)}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-carbon-border bg-carbon-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-semibold text-white">Fresh High-Fit Queue (&gt;=80%)</h2>
            <p className="mt-1 mb-0 text-xs text-carbon-muted">
              {isOwnerLive
                ? 'Live Air-Gapped Private Ops Supabase | Synced with Job Application Tracker'
                : 'Synthetic Replay Demo Data - Unlock with OWNER_ACCESS_SECRET in /admin for live pipeline'}
            </p>
          </div>
          <div className="flex gap-2">
            {(['ALL', 'Track A', 'Track B'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTrackFilter(t)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                  trackFilter === t
                    ? 'border-0 bg-mint text-carbon-bg'
                    : 'border border-carbon-border bg-carbon-bg text-zinc-300 hover:border-mint/50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {visible.map((job) => (
            <div
              key={job.id}
              className="flex flex-col justify-between gap-3 rounded-lg border border-carbon-border bg-carbon-bg p-4 md:flex-row md:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-mint">{job.fit_score}%</span>
                  <span className="font-semibold text-white">{job.company}</span>
                  <span className="text-zinc-300">- {job.title}</span>
                  {job.has_benelux_bonus && (
                    <span className="rounded bg-mint/15 px-2 py-0.5 font-mono text-[11px] text-mint">
                      BENELUX +15
                    </span>
                  )}
                  <span className="rounded bg-carbon-elevated px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                    {job.freshness_rag}
                  </span>
                </div>
                <div className="mt-1 text-xs text-carbon-muted">
                  {job.location} | {job.track} | Source: {job.source_ats || 'aggregator'}
                </div>
                {job.honest_gaps_note && (
                  <div className="mt-1 text-xs text-amber-warn">Gap note: {job.honest_gaps_note}</div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  href={`/career/press/${encodeURIComponent(job.id)}`}
                  className="rounded-lg border border-mint/40 bg-mint/10 px-3 py-1.5 text-xs font-semibold text-mint no-underline hover:bg-mint/20"
                >
                  Open CV Studio
                </Link>
                {job.apply_url && job.apply_url.startsWith('https://') && (
                  <a
                    href={job.apply_url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-carbon-border bg-carbon-surface px-3 py-1.5 text-xs text-zinc-200 no-underline hover:border-mint/50"
                  >
                    Apply URL
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
