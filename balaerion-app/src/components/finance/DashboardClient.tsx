'use client';

import { useState } from 'react';
import {
  RefreshCw,
  Download,
  Plus,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Camera,
  FileUp,
  Sparkles,
} from 'lucide-react';
import FinanceNavBar from './FinanceNavBar';
import { parseBankStatementCsv } from '@/lib/finance/bankCsvParser';
import type { LedgerWriteRow } from '@/lib/finance/sheets';

interface Props {
  isOwnerLive: boolean;
  dbConfigured: boolean;
  initialData: {
    reconciliation: {
      expected_bank_cash: number;
      actual_bank_cash: number;
      variance_eur: number;
      status: string;
      pending_flex_float: number;
    } | null;
    irs: {
      tax_year: number;
      outside_cap_despesas_credit: number;
      inside_cap_total_credit: number;
      irs_global_cap: number;
      inside_cap_headroom_eur: number;
    } | null;
    lastSync: {
      created_at: string;
      status: string;
      rows_synced: number;
      source: string;
    } | null;
    recentTransactions: Array<{
      id: string;
      transaction_date: string;
      phase: string;
      description: string;
      category: string;
      amount_eur: number;
      signed_amount_eur: number;
      irs_tag: string;
      receipt_path?: string | null;
    }>;
  };
}

const fmt = (n: number) =>
  new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(n);

export default function FinanceDashboardClient({ isOwnerLive, dbConfigured, initialData }: Props) {
  const canMutate = isOwnerLive && dbConfigured;
  const [syncing, setSyncing] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [bank, setBank] = useState<'ActivoBank' | 'Revolut'>('ActivoBank');
  const [batchRows, setBatchRows] = useState<LedgerWriteRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [desc, setDesc] = useState('');
  const [flowType, setFlowType] = useState('Variable Living');
  const [category, setCategory] = useState('Groceries');
  const [source, setSource] = useState('Bank Cash');
  const [amount, setAmount] = useState('');
  const [irsTag, setIrsTag] = useState('Despesas Gerais');
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractNote, setExtractNote] = useState<string | null>(null);

  const recon = initialData.reconciliation;
  const irs = initialData.irs;
  const lastSync = initialData.lastSync;

  async function handleForceSync() {
    if (!canMutate) return;
    setSyncing(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/finance/sync/from-sheets', {
        method: 'POST',
        headers: { 'x-sync-mode': 'manual' },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setStatusMsg(`Synced ${data.rows_synced} rows from Google Sheets.`);
      window.location.reload();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }

  async function handleReceiptFile(file: File) {
    if (!canMutate) return;
    setExtracting(true);
    setExtractNote('Uploading to Receipt Vault & extracting fields...');
    try {
      const uploadForm = new FormData();
      uploadForm.append('file', file);

      const extractForm = new FormData();
      extractForm.append('file', file);

      const [uploadRes, extractRes] = await Promise.all([
        fetch('/api/finance/receipts/upload', { method: 'POST', body: uploadForm }),
        fetch('/api/finance/extract-receipt', { method: 'POST', body: extractForm }),
      ]);

      const uploadData = await uploadRes.json();
      if (uploadRes.ok && uploadData.path) {
        setReceiptPath(uploadData.path);
      }

      const extractData = await extractRes.json();
      if (!extractRes.ok) {
        throw new Error(extractData.error || 'Extraction failed');
      }

      if (extractData.mode === 'multi' && extractData.rows?.length > 1) {
        setBatchRows(
          extractData.rows.map((r: LedgerWriteRow) => ({
            ...r,
            flex_status: 'N/A',
            receipt_path: uploadData.path ?? null,
          }))
        );
        setDrawerOpen(false);
        setBatchOpen(true);
        setStatusMsg(`Extracted ${extractData.rows.length} rows from PDF statement. Review and approve below.`);
      } else if (extractData.rows?.[0]) {
        const r = extractData.rows[0];
        setTxDate(r.transaction_date);
        setDesc(r.description);
        setFlowType(r.flow_type);
        setCategory(r.category);
        setSource(r.payment_source);
        setAmount(String(r.amount_eur));
        setIrsTag(r.irs_tag);
        setExtractNote(
          `Auto-filled via ${extractData.tier} (${Math.round((r.confidence ?? 0.9) * 100)}% confidence). Verify & submit.`
        );
      }
    } catch (err) {
      setExtractNote(err instanceof Error ? err.message : 'Could not extract receipt.');
    } finally {
      setExtracting(false);
    }
  }

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canMutate) return;
    const num = Number(amount.replace(',', '.'));
    if (!desc || !num) return;

    const res = await fetch('/api/finance/ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rows: [
          {
            transaction_date: txDate,
            description: desc,
            flow_type: flowType,
            category,
            payment_source: source,
            amount_eur: num,
            flex_status: 'N/A',
            irs_tag: irsTag,
            receipt_path: receiptPath,
          },
        ],
      }),
    });

    if (res.ok) {
      setDrawerOpen(false);
      setDesc('');
      setAmount('');
      setReceiptPath(null);
      setExtractNote(null);
      window.location.reload();
    }
  }

  async function handleCsvFile(file: File) {
    const text = await file.text();
    setBatchRows(parseBankStatementCsv(text, bank));
  }

  async function handleImportBatchRows() {
    if (!canMutate || !batchRows.length) return;
    const res = await fetch('/api/finance/ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: batchRows }),
    });
    if (res.ok) {
      setBatchRows([]);
      setBatchOpen(false);
      window.location.reload();
    }
  }

  const irsPct = irs
    ? Math.min(100, Math.round((irs.inside_cap_total_credit / irs.irs_global_cap) * 100))
    : 0;

  return (
    <div className="tw-pillar rounded-xl border border-carbon-border bg-carbon-bg text-[#F4F6F5]">
      <FinanceNavBar isOwnerLive={isOwnerLive} dbConfigured={dbConfigured} />

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-carbon-border pb-4">
          <div>
            <h1 className="m-0 text-xl font-semibold tracking-tight">Executive Cockpit</h1>
            <p className="mt-1 font-mono text-xs text-carbon-muted">
              Sheets Backbone -&gt; Air-Gapped Private Ops Sync |{' '}
              {lastSync
                ? `Last sync: ${new Date(lastSync.created_at).toLocaleString('pt-PT')} (${lastSync.rows_synced} rows)`
                : 'Awaiting first sync'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleForceSync}
              disabled={syncing || !canMutate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-carbon-border bg-carbon-surface px-3 py-2 text-xs font-medium text-[#F4F6F5] transition hover:border-mint/60 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-mint ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Force Sync'}
            </button>

            <button
              onClick={() => setBatchOpen((v) => !v)}
              disabled={!canMutate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-carbon-border bg-carbon-surface px-3 py-2 text-xs font-medium text-[#F4F6F5] transition hover:border-mint/60 disabled:opacity-40"
            >
              <Upload className="h-3.5 w-3.5 text-mint" />
              Import Bank CSV
            </button>

            {canMutate && (
              <a
                href="/api/finance/export/tableau"
                className="inline-flex items-center gap-1.5 rounded-lg border border-mint/40 bg-mint/10 px-3 py-2 text-xs font-semibold text-mint no-underline transition hover:bg-mint/20"
              >
                <Download className="h-3.5 w-3.5" />
                Export for Tableau (.zip)
              </a>
            )}

            <button
              onClick={() => setDrawerOpen(true)}
              disabled={!canMutate}
              className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-mint px-3.5 py-2 text-xs font-semibold text-carbon-bg transition hover:bg-mint-dim disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              Quick Entry / Scan
            </button>
          </div>
        </header>

        {!isOwnerLive && (
          <div className="mb-4 rounded-lg border border-amber-warn/30 bg-amber-warn/10 px-4 py-2.5 text-xs text-amber-warn">
            Synthetic Demo Mode active (zero Private Ops DB calls). Unlock Owner Console on /admin to access live Finance OS data.
          </div>
        )}

        {statusMsg && (
          <div className="mb-4 rounded-lg border border-mint/30 bg-mint/10 px-4 py-2 text-xs text-mint">
            {statusMsg}
          </div>
        )}

        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase tracking-wider text-carbon-muted">Unallocated Bank Cash</p>
            <p className="mt-2 mb-0 font-mono text-2xl font-bold text-mint">
              {fmt(recon?.expected_bank_cash ?? 0)}
            </p>
            <p className="mt-1 mb-0 text-xs text-carbon-muted">Opening + Ledger net bank cash</p>
          </div>

          <div className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase tracking-wider text-carbon-muted">Bank Reconciliation</p>
            <div className="mt-2 flex items-center gap-2">
              {recon?.status === 'RECONCILED' ? (
                <CheckCircle2 className="h-5 w-5 text-mint" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-amber-warn" />
              )}
              <span
                className={`font-mono text-lg font-bold ${
                  recon?.status === 'RECONCILED' ? 'text-mint' : 'text-amber-warn'
                }`}
              >
                {recon?.status ?? 'NO SNAPSHOT'}
              </span>
            </div>
            <p className="mt-1 mb-0 font-mono text-xs text-carbon-muted">
              Variance: {fmt(recon?.variance_eur ?? 0)}
            </p>
          </div>

          <div className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase tracking-wider text-carbon-muted">FlexPerks Pending Float</p>
            <p className="mt-2 mb-0 font-mono text-2xl font-bold text-amber-warn">
              {fmt(recon?.pending_flex_float ?? 0)}
            </p>
            <p className="mt-1 mb-0 text-xs text-carbon-muted">Awaiting reimbursement</p>
          </div>

          <div className="rounded-xl border border-carbon-border bg-carbon-surface p-4">
            <p className="m-0 text-xs uppercase tracking-wider text-carbon-muted">
              IRS Global Cap ({irs?.tax_year ?? 2027})
            </p>
            <p className="mt-2 mb-0 font-mono text-2xl font-bold text-[#F4F6F5]">
              {fmt(irs?.inside_cap_total_credit ?? 0)}{' '}
              <span className="text-xs font-normal text-carbon-muted">
                / {fmt(irs?.irs_global_cap ?? 1560)}
              </span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-carbon-elevated">
              <div className="h-full rounded-full bg-mint" style={{ width: `${irsPct}%` }} />
            </div>
            <p className="mt-1 mb-0 font-mono text-[11px] text-carbon-muted">
              + {fmt(irs?.outside_cap_despesas_credit ?? 0)} Despesas Gerais (outside cap)
            </p>
          </div>
        </section>

        {batchOpen && canMutate && (
          <section className="mb-6 rounded-xl border border-mint/30 bg-carbon-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-sm font-semibold">Batch Statement Importer (CSV &amp; Multi-Row PDF)</h2>
                <p className="mt-1 mb-0 text-xs text-carbon-muted">
                  Auto-tags Continente, Pingo Doce, Vodafone, Navegante, EDP, pharmacies &amp; restaurants before pushing to Sheets.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={bank}
                  onChange={(e) => setBank(e.target.value as 'ActivoBank' | 'Revolut')}
                  className="rounded-lg border border-carbon-border bg-carbon-bg px-3 py-1.5 text-xs"
                >
                  <option value="ActivoBank">ActivoBank CSV</option>
                  <option value="Revolut">Revolut CSV</option>
                </select>
                <label className="cursor-pointer rounded-lg border border-mint/40 bg-mint/10 px-3 py-1.5 text-xs font-medium text-mint">
                  Choose CSV
                  <input
                    type="file"
                    accept=".csv"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handleCsvFile(e.target.files[0])}
                  />
                </label>
              </div>
            </div>

            {batchRows.length > 0 && (
              <div className="mt-4">
                <div className="max-h-56 overflow-y-auto rounded-lg border border-carbon-border">
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="bg-carbon-elevated text-carbon-muted">
                      <tr>
                        <th className="p-2">Date</th>
                        <th className="p-2">Description</th>
                        <th className="p-2">Category</th>
                        <th className="p-2">IRS Tag</th>
                        <th className="p-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batchRows.slice(0, 30).map((r, i) => (
                        <tr key={i} className="border-t border-carbon-border">
                          <td className="p-2">{r.transaction_date}</td>
                          <td className="p-2">{r.description}</td>
                          <td className="p-2 text-mint">{r.category}</td>
                          <td className="p-2 text-carbon-muted">{r.irs_tag}</td>
                          <td className="p-2 text-right">{fmt(r.amount_eur)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    onClick={handleImportBatchRows}
                    className="rounded-lg border-0 bg-mint px-4 py-2 text-xs font-semibold text-carbon-bg"
                  >
                    Approve &amp; Push {batchRows.length} Rows to Sheets
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        <section className="rounded-xl border border-carbon-border bg-carbon-surface">
          <div className="flex items-center justify-between border-b border-carbon-border px-4 py-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-mint" />
              <h2 className="m-0 text-sm font-semibold">
                Recent Ledger Activity ({canMutate ? 'Live Private Ops' : 'Synthetic Demo'})
              </h2>
            </div>
            <span className="font-mono text-xs text-carbon-muted">
              {initialData.recentTransactions.length} shown
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-carbon-elevated font-mono text-[11px] uppercase text-carbon-muted">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Phase</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">IRS Tag</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-border">
                {initialData.recentTransactions.map((t) => (
                  <tr key={t.id} className="hover:bg-carbon-elevated/60">
                    <td className="px-4 py-2.5 font-mono text-carbon-muted">{t.transaction_date}</td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-carbon-elevated px-2 py-0.5 font-mono text-[11px]">
                        {t.phase}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium">
                      {t.description}
                      {t.receipt_path && (
                        <span className="ml-2 rounded bg-mint/10 px-1.5 py-0.5 font-mono text-[10px] text-mint">
                          VAULT
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-carbon-muted">{t.category}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-mint">{t.irs_tag}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold ${
                        t.signed_amount_eur >= 0 ? 'text-mint' : 'text-[#F4F6F5]'
                      }`}
                    >
                      {fmt(t.signed_amount_eur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {drawerOpen && canMutate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 sm:items-center">
          <form
            onSubmit={handleQuickSubmit}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-carbon-border bg-carbon-surface p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="m-0 text-base font-semibold">5-Second Quick Entry</h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="border-0 bg-transparent text-xs text-carbon-muted hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2.5">
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-mint/40 bg-mint/10 px-3 py-2.5 text-xs font-medium text-mint transition hover:bg-mint/20">
                <Camera className="h-4 w-4" />
                <span>Scan Receipt</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleReceiptFile(e.target.files[0])}
                />
              </label>

              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-carbon-border bg-carbon-bg px-3 py-2.5 text-xs font-medium text-[#F4F6F5] transition hover:border-mint/50">
                <FileUp className="h-4 w-4 text-mint" />
                <span>Upload PDF</span>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleReceiptFile(e.target.files[0])}
                />
              </label>
            </div>

            {(extracting || extractNote) && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-mint/30 bg-mint/10 px-3 py-2 text-[11px] text-mint">
                <Sparkles className={`h-3.5 w-3.5 shrink-0 ${extracting ? 'animate-pulse' : ''}`} />
                <span>{extractNote}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-carbon-muted">Date</span>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-carbon-muted">Amount (EUR)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="48.50"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono text-mint"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-carbon-muted">Description</span>
                <input
                  type="text"
                  placeholder="Continente groceries / Recibo de renda"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-carbon-muted">Flow Type</span>
                  <select
                    value={flowType}
                    onChange={(e) => setFlowType(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
                  >
                    <option>Income</option>
                    <option>Fixed Essential</option>
                    <option>Variable Living</option>
                    <option>Savings &amp; Buffer</option>
                    <option>High-Yield Investing</option>
                    <option>One-Off / Move-In</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-carbon-muted">Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
                  >
                    <option>Groceries</option>
                    <option>Eating Out &amp; Social</option>
                    <option>Rent</option>
                    <option>Electricity &amp; Gas</option>
                    <option>Water &amp; Waste</option>
                    <option>Vodafone fibra2 Infinity</option>
                    <option>Navegante Pass</option>
                    <option>Bi-Weekly Cleaning</option>
                    <option>Subscriptions &amp; Personal</option>
                    <option>Misc / Buffer</option>
                    <option>Move-In Fund Savings</option>
                    <option>EOY Tech Upgrade Savings</option>
                    <option>Liquid Cash Buffer</option>
                    <option>Flexible Goals / Sinking Fund</option>
                    <option>Equity PPR</option>
                    <option>Core ETF</option>
                    <option>Salary</option>
                    <option>Meal Card</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-carbon-muted">Payment Source</span>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
                  >
                    <option>Bank Cash</option>
                    <option>Meal Card</option>
                    <option>FlexPerks Direct</option>
                    <option>13th/14th Allowance</option>
                    <option>IRS Refund</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-carbon-muted">IRS Tag</span>
                  <select
                    value={irsTag}
                    onChange={(e) => setIrsTag(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
                  >
                    <option>Despesas Gerais</option>
                    <option>Rent (Code 05)</option>
                    <option>VAT / Exigência</option>
                    <option>Health (Code 651)</option>
                    <option>Education (Code 653)</option>
                    <option>PPR (Code 601)</option>
                    <option>Non-Deductible</option>
                  </select>
                </label>
              </div>

              {receiptPath && (
                <p className="font-mono text-[11px] text-mint">Stored in Vault: {receiptPath}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={extracting}
              className="mt-5 w-full rounded-lg border-0 bg-mint py-2.5 text-sm font-semibold text-carbon-bg transition hover:bg-mint-dim disabled:opacity-50"
            >
              Write to Sheets &amp; Sync Private Ops
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
