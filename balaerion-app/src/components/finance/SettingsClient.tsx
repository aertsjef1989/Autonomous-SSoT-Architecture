'use client';

import { useState } from 'react';
import { Save, Download } from 'lucide-react';
import FinanceNavBar from './FinanceNavBar';

interface PhaseConfig {
  phase_1_start: string;
  phase_2_start: string;
  phase_3a_start: string;
  phase_3b_start: string;
  target_buffer_eur: number;
  eoy_apple_trio_eur: number;
  opening_bank_balance_eur: number;
}

interface YearlyParam {
  tax_year: number;
  gross_annual_salary: number;
  monthly_net_bank_cash: number;
  monthly_meal_card: number;
  solo_t2_rent_monthly: number;
  phase_2_3_savings_monthly: number;
  phase_3b_ppr_monthly: number;
  phase_3b_etf_monthly: number;
  phase_3b_flexible_goals_monthly: number;
}

export default function FinanceSettingsClient({
  isOwnerLive,
  dbConfigured,
  phaseConfig,
  yearlyParams,
}: {
  isOwnerLive: boolean;
  dbConfigured: boolean;
  phaseConfig: PhaseConfig;
  yearlyParams: YearlyParam[];
}) {
  const canMutate = isOwnerLive && dbConfigured;
  const [pc, setPc] = useState<PhaseConfig>(phaseConfig);
  const [selectedYear, setSelectedYear] = useState<number>(yearlyParams[0]?.tax_year ?? 2027);
  const activeParam = yearlyParams.find((y) => y.tax_year === selectedYear) ?? yearlyParams[0];
  const [yp, setYp] = useState<YearlyParam>(activeParam);

  const [nwMonth, setNwMonth] = useState(new Date().toISOString().slice(0, 7));
  const [nw, setNw] = useState({
    activobank_eur: 0,
    revolut_eur: 0,
    liquid_buffer_eur: 0,
    meal_card_eur: 0,
    equity_ppr_eur: 0,
    core_etf_eur: 0,
    pending_flexperks_eur: 0,
    credit_float_eur: 0,
  });

  const [toast, setToast] = useState<string | null>(null);

  async function postSetting(payload: Record<string, unknown>, label: string) {
    if (!canMutate) return;
    setToast(null);
    const res = await fetch('/api/finance/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setToast(res.ok ? `${label} saved.` : `Error: ${data.error}`);
  }

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg text-[#F4F6F5]">
      <FinanceNavBar isOwnerLive={isOwnerLive} dbConfigured={dbConfigured} />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-carbon-border pb-4">
          <div>
            <h1 className="m-0 text-xl font-semibold">Control Panel &amp; Net Worth Snapshots</h1>
            <p className="mt-1 mb-0 text-xs text-carbon-muted">
              Update dynamic phase dates, annual parameters, and month-end balances.
            </p>
          </div>
          {canMutate && (
            <a
              href="/api/finance/export/tableau"
              className="inline-flex items-center gap-1.5 rounded-lg border border-mint/40 bg-mint/10 px-3.5 py-2 text-xs font-semibold text-mint no-underline"
            >
              <Download className="h-3.5 w-3.5" />
              Export for Tableau (.zip)
            </a>
          )}
        </header>

        {toast && (
          <div className="rounded-lg border border-mint/30 bg-mint/10 px-4 py-2 text-xs text-mint">
            {toast}
          </div>
        )}

        <section className="rounded-xl border border-carbon-border bg-carbon-surface p-5">
          <h2 className="mt-0 mb-4 text-sm font-semibold">Dynamic Phase Dates &amp; Global Targets</h2>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="text-carbon-muted">Phase 1 Start</span>
              <input
                type="date"
                value={pc.phase_1_start}
                onChange={(e) => setPc({ ...pc, phase_1_start: e.target.value })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Phase 2 Start (Solo T2)</span>
              <input
                type="date"
                value={pc.phase_2_start}
                onChange={(e) => setPc({ ...pc, phase_2_start: e.target.value })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono text-mint"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Phase 3A Start (Buffer)</span>
              <input
                type="date"
                value={pc.phase_3a_start}
                onChange={(e) => setPc({ ...pc, phase_3a_start: e.target.value })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Phase 3B Start (Flexible)</span>
              <input
                type="date"
                value={pc.phase_3b_start}
                onChange={(e) => setPc({ ...pc, phase_3b_start: e.target.value })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Target Cash Buffer (EUR)</span>
              <input
                type="number"
                step="0.01"
                value={pc.target_buffer_eur}
                onChange={(e) => setPc({ ...pc, target_buffer_eur: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">EOY Hardware Target (EUR)</span>
              <input
                type="number"
                step="0.01"
                value={pc.eoy_apple_trio_eur}
                onChange={(e) => setPc({ ...pc, eoy_apple_trio_eur: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-carbon-muted">Opening Bank Cash Balance (Pre-Jan 2027, EUR)</span>
              <input
                type="number"
                step="0.01"
                value={pc.opening_bank_balance_eur}
                onChange={(e) => setPc({ ...pc, opening_bank_balance_eur: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono text-mint"
              />
            </label>
          </div>
          <button
            disabled={!canMutate}
            onClick={() => postSetting({ type: 'phase_config', ...pc }, 'Phase configuration')}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border-0 bg-mint px-4 py-2 text-xs font-semibold text-carbon-bg disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            Save Phase Config
          </button>
        </section>

        {yp && (
          <section className="rounded-xl border border-carbon-border bg-carbon-surface p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="m-0 text-sm font-semibold">Yearly Parameters (Salary, Rent &amp; Phase 3B Split)</h2>
              <select
                value={selectedYear}
                onChange={(e) => {
                  const yr = Number(e.target.value);
                  setSelectedYear(yr);
                  const found = yearlyParams.find((item) => item.tax_year === yr);
                  if (found) setYp(found);
                }}
                className="rounded-lg border border-carbon-border bg-carbon-bg px-3 py-1.5 font-mono text-xs text-mint"
              >
                {yearlyParams.map((item) => (
                  <option key={item.tax_year} value={item.tax_year}>
                    {item.tax_year}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="text-carbon-muted">Gross Annual Salary (EUR)</span>
                <input
                  type="number"
                  value={yp.gross_annual_salary}
                  onChange={(e) => setYp({ ...yp, gross_annual_salary: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-carbon-muted">Monthly Net Bank Cash (EUR)</span>
                <input
                  type="number"
                  step="0.01"
                  value={yp.monthly_net_bank_cash}
                  onChange={(e) => setYp({ ...yp, monthly_net_bank_cash: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-carbon-muted">Monthly Meal Card (EUR)</span>
                <input
                  type="number"
                  step="0.01"
                  value={yp.monthly_meal_card}
                  onChange={(e) => setYp({ ...yp, monthly_meal_card: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-carbon-muted">Solo T2 Rent (EUR/mo)</span>
                <input
                  type="number"
                  step="0.01"
                  value={yp.solo_t2_rent_monthly}
                  onChange={(e) => setYp({ ...yp, solo_t2_rent_monthly: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-carbon-muted">Phase 2/3 Total Savings (EUR/mo)</span>
                <input
                  type="number"
                  step="0.01"
                  value={yp.phase_2_3_savings_monthly}
                  onChange={(e) => setYp({ ...yp, phase_2_3_savings_monthly: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-carbon-muted">Phase 3B Equity PPR (EUR/mo)</span>
                <input
                  type="number"
                  step="0.01"
                  value={yp.phase_3b_ppr_monthly}
                  onChange={(e) => setYp({ ...yp, phase_3b_ppr_monthly: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-carbon-muted">Phase 3B Core ETF (EUR/mo)</span>
                <input
                  type="number"
                  step="0.01"
                  value={yp.phase_3b_etf_monthly}
                  onChange={(e) => setYp({ ...yp, phase_3b_etf_monthly: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
              <div className="rounded-lg border border-mint/30 bg-mint/10 px-3 py-2">
                <span className="text-[11px] text-mint">Auto Flexible Goals (EUR/mo)</span>
                <p className="mt-1 mb-0 font-mono text-sm font-bold text-mint">
                  EUR {Math.max(0, yp.phase_2_3_savings_monthly - yp.phase_3b_ppr_monthly - yp.phase_3b_etf_monthly).toFixed(2)}
                </p>
              </div>
            </div>

            <button
              disabled={!canMutate}
              onClick={() =>
                postSetting(
                  {
                    type: 'yearly_parameters',
                    tax_year: yp.tax_year,
                    gross_annual_salary: yp.gross_annual_salary,
                    monthly_net_bank_cash: yp.monthly_net_bank_cash,
                    monthly_meal_card: yp.monthly_meal_card,
                    solo_t2_rent_monthly: yp.solo_t2_rent_monthly,
                    phase_2_3_savings_monthly: yp.phase_2_3_savings_monthly,
                    phase_3b_ppr_monthly: yp.phase_3b_ppr_monthly,
                    phase_3b_etf_monthly: yp.phase_3b_etf_monthly,
                  },
                  `${yp.tax_year} parameters`
                )
              }
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border-0 bg-mint px-4 py-2 text-xs font-semibold text-carbon-bg disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              Save {yp.tax_year} Parameters
            </button>
          </section>
        )}

        <section className="rounded-xl border border-carbon-border bg-carbon-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="m-0 text-sm font-semibold">Log Month-End Account Balances (Reconciliation)</h2>
            <input
              type="month"
              value={nwMonth}
              onChange={(e) => setNwMonth(e.target.value)}
              className="rounded-lg border border-carbon-border bg-carbon-bg px-3 py-1.5 font-mono text-xs text-mint"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            {(
              [
                ['activobank_eur', 'ActivoBank (EUR)'],
                ['revolut_eur', 'Revolut (EUR)'],
                ['liquid_buffer_eur', 'Liquid Buffer / Aforro (EUR)'],
                ['meal_card_eur', 'Meal Card (EUR)'],
                ['equity_ppr_eur', 'Equity PPR (EUR)'],
                ['core_etf_eur', 'Core ETF (EUR)'],
                ['pending_flexperks_eur', 'Pending FlexPerks (+)'],
                ['credit_float_eur', 'Credit Card Float (-)'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block">
                <span className="text-carbon-muted">{label}</span>
                <input
                  type="number"
                  step="0.01"
                  value={nw[key]}
                  onChange={(e) => setNw({ ...nw, [key]: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                />
              </label>
            ))}
          </div>

          <button
            disabled={!canMutate}
            onClick={() =>
              postSetting({ type: 'net_worth_snapshot', year_month: nwMonth, ...nw }, `Snapshot ${nwMonth}`)
            }
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border-0 bg-mint px-4 py-2 text-xs font-semibold text-carbon-bg disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            Save {nwMonth} Balances
          </button>
        </section>
      </div>
    </div>
  );
}
