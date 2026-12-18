'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Calculator } from 'lucide-react';

interface AppRow {
  id: string;
  job_id?: string | null;
  company: string;
  title: string;
  track: string;
  status: string;
  applied_at: string | null;
}

interface SimResult {
  baselineSource: string;
  grossAnnualTotalEur: number;
  employeeTsuAnnualEur: number;
  estimatedIrsAnnualEur: number;
  effectiveTaxAndTsuRatePct: number;
  netMonthlyCash14xEur: number;
  netMonthlyCash12xEur: number;
  monthlyMealCardTaxFreeEur: number;
  totalMonthlyNetEquivalent12xEur: number;
  monthlyExpenseBaselineSoloT2Eur: number;
  projectedMonthlySavingsSoloT2Eur: number;
  savingsDeltaVsBaselineMonthlyEur: number;
  relocation2027TargetBufferEur: number;
  monthsTo2027Buffer: number | null;
  runwayVerdict: string;
}

const STATUSES = [
  'to_apply',
  'applied',
  'assessment',
  'interviewing',
  'offer',
  'rejected',
  'withdrawn',
  'unavailable',
] as const;

export function ApplicationsClient({
  isOwnerLive,
  dbConfigured,
  initialApps,
}: {
  isOwnerLive: boolean;
  dbConfigured: boolean;
  initialApps: AppRow[];
}) {
  const [apps, setApps] = useState<AppRow[]>(initialApps);
  const [simTarget, setSimTarget] = useState<AppRow | null>(null);
  const [grossAnnualEur, setGrossAnnualEur] = useState(65000);
  const [bonusEur, setBonusEur] = useState(3000);
  const [mealAllowanceDailyEur, setMealAllowanceDailyEur] = useState(10.2);
  const [equityAnnualEur, setEquityAnnualEur] = useState(0);
  const [workMode, setWorkMode] = useState<'remote_emea' | 'lisbon_hybrid' | 'lisbon_onsite' | 'remote_global'>('remote_emea');
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simNote, setSimNote] = useState<string | null>(null);

  async function handleStatusChange(app: AppRow, nextStatus: string) {
    if (!isOwnerLive || !dbConfigured) return;
    const res = await fetch('/api/career/applications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId: app.id, status: nextStatus }),
    });
    if (res.ok) {
      setApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, status: nextStatus } : a)));
      if (nextStatus === 'offer') {
        setSimTarget({ ...app, status: nextStatus });
        setSimResult(null);
        setSimNote(null);
      }
    }
  }

  async function runOfferSim(applyToFinanceBaseline = false) {
    if (!isOwnerLive) return;
    setSimBusy(true);
    setSimNote(null);
    try {
      const res = await fetch('/api/career/offer-simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grossAnnualEur,
          bonusEur,
          mealAllowanceDailyEur,
          equityAnnualEur,
          workMode,
          taxYear: 2027,
          applyToFinanceBaseline,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSimNote(data.error || 'Simulation failed.');
        return;
      }
      setSimResult(data.simulation);
      if (applyToFinanceBaseline) {
        setSimNote(
          data.appliedToFinanceBaseline
            ? 'Applied offer parameters to Private Ops Finance OS 2027 baseline.'
            : 'Simulation completed (Private Ops DB unset - read-only).'
        );
      }
    } finally {
      setSimBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-6 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-lg font-semibold">Application Pipeline &amp; Offer-to-Finance Simulator</h1>
        {isOwnerLive && (
          <button
            onClick={() => {
              setSimTarget({
                id: 'custom',
                company: 'Custom Offer',
                title: 'Portugal / Remote EMEA Offer',
                track: 'Track A',
                status: 'offer',
                applied_at: null,
              });
              setSimResult(null);
              setSimNote(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-mint/40 bg-mint/10 px-3 py-2 text-xs font-semibold text-mint"
          >
            <Calculator className="h-3.5 w-3.5" />
            Simulate Offer in Finance OS
          </button>
        )}
      </div>

      {!isOwnerLive && (
        <p className="rounded-lg border border-amber-warn/30 bg-amber-warn/10 px-4 py-2.5 text-xs text-amber-warn">
          Public Demo Mode active. Unlock with OWNER_ACCESS_SECRET via /admin to manage live applications and run Offer-to-Finance simulations.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-carbon-border bg-carbon-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-carbon-border bg-carbon-elevated font-mono uppercase text-carbon-muted">
            <tr>
              <th className="px-4 py-3">Company</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Track</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Applied</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {apps.map((a) => (
              <tr key={a.id} className="border-b border-carbon-border/60">
                <td className="px-4 py-3 font-medium text-white">{a.company}</td>
                <td className="px-4 py-3 text-zinc-300">{a.title}</td>
                <td className="px-4 py-3 font-mono text-mint">{a.track}</td>
                <td className="px-4 py-3">
                  {isOwnerLive && dbConfigured ? (
                    <select
                      value={a.status}
                      onChange={(e) => handleStatusChange(a, e.target.value)}
                      className="rounded border border-carbon-border bg-carbon-bg px-2 py-1 text-xs uppercase text-zinc-200"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="uppercase">{a.status}</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-carbon-muted">{a.applied_at?.slice(0, 10) ?? '-'}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    {a.job_id && (
                      <Link
                        href={`/career/press/${encodeURIComponent(a.job_id)}`}
                        className="rounded border border-carbon-border bg-carbon-bg px-2.5 py-1 text-[11px] text-zinc-200 no-underline hover:border-mint/50"
                      >
                        CV Studio
                      </Link>
                    )}
                    {isOwnerLive && (
                      <button
                        onClick={() => {
                          setSimTarget(a);
                          setSimResult(null);
                          setSimNote(null);
                        }}
                        className="rounded border border-mint/40 bg-mint/10 px-2.5 py-1 text-[11px] font-medium text-mint"
                      >
                        Simulate in Finance OS
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {simTarget && isOwnerLive && (
        <section className="rounded-xl border border-mint/40 bg-carbon-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="m-0 text-sm font-semibold text-white">
                Offer-to-Finance Simulator Bridge: {simTarget.company} - {simTarget.title}
              </h2>
              <p className="mt-1 mb-0 text-xs text-carbon-muted">
                Read-only Portugal IRS + 11% TSU + Lisbon/Almada July/Aug 2027 2BR runway simulation.
              </p>
            </div>
            <button
              onClick={() => setSimTarget(null)}
              className="border-0 bg-transparent text-xs text-carbon-muted hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs md:grid-cols-5">
            <label className="block">
              <span className="text-carbon-muted">Gross Annual (EUR)</span>
              <input
                type="number"
                value={grossAnnualEur}
                onChange={(e) => setGrossAnnualEur(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Annual Bonus (EUR)</span>
              <input
                type="number"
                value={bonusEur}
                onChange={(e) => setBonusEur(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Meal Card (EUR/day)</span>
              <input
                type="number"
                step="0.1"
                value={mealAllowanceDailyEur}
                onChange={(e) => setMealAllowanceDailyEur(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Annual Equity (EUR)</span>
              <input
                type="number"
                value={equityAnnualEur}
                onChange={(e) => setEquityAnnualEur(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Work Mode</span>
              <select
                value={workMode}
                onChange={(e) => setWorkMode(e.target.value as typeof workMode)}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
              >
                <option value="remote_emea">Remote EMEA</option>
                <option value="lisbon_hybrid">Lisbon Hybrid</option>
                <option value="lisbon_onsite">Lisbon Onsite</option>
                <option value="remote_global">Remote Global</option>
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              disabled={simBusy}
              onClick={() => runOfferSim(false)}
              className="rounded-lg border-0 bg-mint px-4 py-2 text-xs font-semibold text-carbon-bg"
            >
              {simBusy ? 'Simulating...' : 'Run Read-Only Simulation'}
            </button>
            {simResult && dbConfigured && (
              <button
                disabled={simBusy}
                onClick={() => runOfferSim(true)}
                className="rounded-lg border border-amber-warn/50 bg-amber-warn/10 px-4 py-2 text-xs font-semibold text-amber-warn"
              >
                Apply to Finance Baseline (2027)
              </button>
            )}
          </div>

          {simNote && <p className="mt-3 text-xs text-mint">{simNote}</p>}

          {simResult && (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-carbon-border bg-carbon-bg p-4 text-xs md:grid-cols-4">
              <div>
                <div className="text-carbon-muted">Net Monthly (12x eq + Meal)</div>
                <div className="mt-1 font-mono text-lg font-bold text-mint">
                  EUR {simResult.totalMonthlyNetEquivalent12xEur.toFixed(2)}
                </div>
                <div className="font-mono text-[11px] text-carbon-muted">
                  14x Cash: EUR {simResult.netMonthlyCash14xEur.toFixed(2)} | Meal: EUR {simResult.monthlyMealCardTaxFreeEur.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-carbon-muted">PT IRS + 11% TSU</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {simResult.effectiveTaxAndTsuRatePct}%
                </div>
                <div className="font-mono text-[11px] text-carbon-muted">
                  TSU: EUR {simResult.employeeTsuAnnualEur.toFixed(0)} | IRS: EUR {simResult.estimatedIrsAnnualEur.toFixed(0)}
                </div>
              </div>
              <div>
                <div className="text-carbon-muted">Solo T2 Savings / Mo</div>
                <div className="mt-1 font-mono text-lg font-bold text-mint">
                  EUR {simResult.projectedMonthlySavingsSoloT2Eur.toFixed(2)}
                </div>
                <div className="font-mono text-[11px] text-carbon-muted">
                  Delta vs baseline: {simResult.savingsDeltaVsBaselineMonthlyEur >= 0 ? '+' : ''}
                  EUR {simResult.savingsDeltaVsBaselineMonthlyEur.toFixed(2)}/mo
                </div>
              </div>
              <div>
                <div className="text-carbon-muted">2027 2BR Runway Verdict</div>
                <div className="mt-1 text-zinc-200">{simResult.runwayVerdict}</div>
                <div className="mt-1 font-mono text-[11px] text-carbon-muted">
                  Baseline: {simResult.baselineSource} | Buffer: {simResult.monthsTo2027Buffer ?? 'n/a'} mos
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
