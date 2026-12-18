'use client';

import { useMemo, useState } from 'react';
import FinanceNavBar from './FinanceNavBar';

interface BudgetRow {
  year_month: string;
  phase: string;
  flow_type: string;
  category: string;
  budget_eur: number;
}

interface TxRow {
  id: string;
  transaction_date: string;
  year_month: string;
  phase: string;
  description: string;
  flow_type: string;
  category: string;
  amount_eur: number;
  signed_amount_eur: number;
  irs_tag: string;
}

const fmt = (n: number) =>
  new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(n);

export default function FinanceMonthlyViewClient({
  isOwnerLive,
  dbConfigured,
  budgetRows,
  transactions,
}: {
  isOwnerLive: boolean;
  dbConfigured: boolean;
  budgetRows: BudgetRow[];
  transactions: TxRow[];
}) {
  const months = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => set.add(t.year_month));
    budgetRows.slice(0, 24).forEach((b) => set.add(b.year_month));
    return Array.from(set).sort().reverse();
  }, [budgetRows, transactions]);

  const [selectedMonth, setSelectedMonth] = useState(months[0] ?? '2027-01');
  const [windowFilter, setWindowFilter] = useState<'1M' | '3M' | '6M' | '1Y' | 'ALL'>('1M');

  const activeBudget = useMemo(
    () => budgetRows.filter((b) => b.year_month === selectedMonth && b.budget_eur > 0),
    [budgetRows, selectedMonth]
  );

  const activePhase = activeBudget[0]?.phase ?? 'Phase 1';

  const monthTx = useMemo(
    () => transactions.filter((t) => t.year_month === selectedMonth),
    [transactions, selectedMonth]
  );

  const actualByCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of monthTx) {
      m.set(t.category, (m.get(t.category) ?? 0) + Number(t.amount_eur));
    }
    return m;
  }, [monthTx]);

  const actualIncome = monthTx
    .filter((t) => t.flow_type === 'Income')
    .reduce((s, t) => s + Number(t.amount_eur), 0);
  const actualOutflow = monthTx
    .filter((t) => t.flow_type !== 'Income')
    .reduce((s, t) => s + Number(t.amount_eur), 0);
  const unallocatedThisMonth = actualIncome - actualOutflow;

  const windowedTx = useMemo(() => {
    if (windowFilter === 'ALL') return transactions;
    const [y, m] = selectedMonth.split('-').map(Number);
    const monthsBack =
      windowFilter === '1M' ? 0 : windowFilter === '3M' ? 2 : windowFilter === '6M' ? 5 : 11;
    const start = new Date(Date.UTC(y, m - 1 - monthsBack, 1)).toISOString().slice(0, 7);
    return transactions.filter((t) => t.year_month >= start && t.year_month <= selectedMonth);
  }, [transactions, selectedMonth, windowFilter]);

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg text-[#F4F6F5]">
      <FinanceNavBar isOwnerLive={isOwnerLive} dbConfigured={dbConfigured} />
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-carbon-border pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="m-0 text-xl font-semibold tracking-tight">Monthly Budget vs. Actual</h1>
              <span className="rounded-md border border-mint/40 bg-mint/10 px-2 py-0.5 font-mono text-xs text-mint">
                {activePhase}
              </span>
            </div>
            <p className="mt-1 mb-0 text-xs text-carbon-muted">
              Targets auto-generated from Yearly Parameters &amp; dynamic phase dates.
            </p>
          </div>

          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-lg border border-carbon-border bg-carbon-surface px-3 py-2 font-mono text-sm text-mint"
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </header>

        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase text-carbon-muted">Actual Income ({selectedMonth})</p>
            <p className="mt-1 mb-0 font-mono text-xl font-bold text-mint">{fmt(actualIncome)}</p>
          </div>
          <div className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase text-carbon-muted">Actual Outflows &amp; Savings</p>
            <p className="mt-1 mb-0 font-mono text-xl font-bold">{fmt(actualOutflow)}</p>
          </div>
          <div className="rounded-xl border border-mint/30 bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase text-carbon-muted">Unallocated Cash This Month</p>
            <p
              className={`mt-1 mb-0 font-mono text-xl font-bold ${
                unallocatedThisMonth >= 0 ? 'text-mint' : 'text-crimson-alert'
              }`}
            >
              {fmt(unallocatedThisMonth)}
            </p>
          </div>
        </section>

        <section className="mb-6 rounded-xl border border-carbon-border bg-carbon-surface">
          <div className="border-b border-carbon-border px-4 py-3 text-sm font-semibold">
            Category Breakdown ({selectedMonth})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-carbon-elevated font-mono text-[11px] uppercase text-carbon-muted">
                <tr>
                  <th className="px-4 py-2.5">Flow</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5 text-right">Budget</th>
                  <th className="px-4 py-2.5 text-right">Actual</th>
                  <th className="px-4 py-2.5 text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-border">
                {activeBudget.map((b) => {
                  const actual = actualByCat.get(b.category) ?? 0;
                  const variance =
                    b.flow_type === 'Income' ? actual - b.budget_eur : b.budget_eur - actual;
                  return (
                    <tr key={`${b.flow_type}-${b.category}`} className="hover:bg-carbon-elevated/60">
                      <td className="px-4 py-2.5 text-carbon-muted">{b.flow_type}</td>
                      <td className="px-4 py-2.5 font-medium">{b.category}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{fmt(b.budget_eur)}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{fmt(actual)}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold ${
                          variance >= 0 ? 'text-mint' : 'text-amber-warn'
                        }`}
                      >
                        {variance >= 0 ? `+${fmt(variance)}` : fmt(variance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-carbon-border bg-carbon-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-carbon-border px-4 py-3">
            <h2 className="m-0 text-sm font-semibold">Transaction Window Viewer ({windowedTx.length})</h2>
            <div className="flex gap-1">
              {(['1M', '3M', '6M', '1Y', 'ALL'] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setWindowFilter(w)}
                  className={`rounded-md border-0 px-2.5 py-1 font-mono text-xs ${
                    windowFilter === w
                      ? 'bg-mint font-semibold text-carbon-bg'
                      : 'bg-carbon-elevated text-carbon-muted hover:text-white'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-carbon-elevated font-mono text-[11px] uppercase text-carbon-muted">
                <tr>
                  <th className="px-4 py-2">Date</th>
                  <th className="px-4 py-2">Description</th>
                  <th className="px-4 py-2">Category</th>
                  <th className="px-4 py-2">IRS Tag</th>
                  <th className="px-4 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-border">
                {windowedTx.map((t) => (
                  <tr key={t.id} className="hover:bg-carbon-elevated/60">
                    <td className="px-4 py-2 font-mono text-carbon-muted">{t.transaction_date}</td>
                    <td className="px-4 py-2 font-medium">{t.description}</td>
                    <td className="px-4 py-2 text-carbon-muted">{t.category}</td>
                    <td className="px-4 py-2 font-mono text-[11px] text-mint">{t.irs_tag}</td>
                    <td className="px-4 py-2 text-right font-mono">{fmt(t.signed_amount_eur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
