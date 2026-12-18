'use client';

import React, { useEffect, useState } from 'react';

interface ProviderQuotaEntry {
  providerId: string;
  displayName: string;
  lane: string;
  group: 'EU Sovereign' | 'General / Embeddings' | 'OSINT' | 'Sports & Mailer';
  configured: boolean;
  status: 'LIVE' | '429 COOLDOWN' | 'AUTH ERROR' | 'UNCONFIGURED';
  quotaDisplay: string;
  callsToday: number;
  errors429Today: number;
  resetAt: string | null;
  retryAfterSec: number | null;
  lastHttpStatus: number | null;
  probeNote: string | null;
  consoleUrl: string;
}

interface AlertLogEntry {
  alert_key: string;
  severity: 'WARN' | 'CRITICAL' | string;
  last_sent_at: string;
  hit_count: number;
  last_message: string | null;
}

interface RateLimitsPayload {
  ok: boolean;
  generatedAt: string;
  supabaseConfigured: boolean;
  telegramConfigured: boolean;
  tokenCircuit: { used: number; cap: number; circuitOpen: boolean };
  emailCircuit: { used: number; cap: number };
  activeIpThrottles: number;
  throttles429Today: number;
  recentAlertsCount: number;
  providers: ProviderQuotaEntry[];
  recentAlerts: AlertLogEntry[];
}

const LANE_GROUPS: Array<ProviderQuotaEntry['group']> = [
  'EU Sovereign',
  'General / Embeddings',
  'OSINT',
  'Sports & Mailer',
];

const btnStyle: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 16px',
  borderRadius: 8,
  border: '1px solid #232836',
  background: '#171B24',
  color: '#F2F5F9',
  fontWeight: 600,
  fontSize: 14,
  cursor: 'pointer',
  maxWidth: '100%',
  boxSizing: 'border-box',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '100%',
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid #232836',
  background: '#08090D',
  color: '#F2F5F9',
  fontSize: 15,
  boxSizing: 'border-box',
};

export default function AdminGrantsAndSyncPage() {
  const [ownerSecret, setOwnerSecret] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [tokenBudget, setTokenBudget] = useState(12000);
  const [callsBudget, setCallsBudget] = useState(25);
  const [ttlHours, setTtlHours] = useState(48);
  const [statusMsg, setStatusMsg] = useState('');
  const [copyMsg, setCopyMsg] = useState('');
  const [minted, setMinted] = useState<{ code: string; redeemFragmentUrl: string; manualUrl?: string; expiresAt: string } | null>(null);

  const [syncForce, setSyncForce] = useState(false);
  const [syncCategoryHint, setSyncCategoryHint] = useState('Formats_and_Tools');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResult, setSyncResult] = useState<string>('');
  const [tgBusy, setTgBusy] = useState(false);
  const [tgResult, setTgResult] = useState<string>('');

  const [quotaData, setQuotaData] = useState<RateLimitsPayload | null>(null);
  const [quotaBusy, setQuotaBusy] = useState(false);
  const [quotaLocked, setQuotaLocked] = useState(false);
  const [quotaErr, setQuotaErr] = useState('');
  const [testAlertBusy, setTestAlertBusy] = useState(false);
  const [testAlertMsg, setTestAlertMsg] = useState('');

  const loadRateLimits = async () => {
    setQuotaBusy(true);
    setQuotaErr('');
    try {
      const res = await fetch('/api/admin/rate-limits', { cache: 'no-store' });
      if (res.status === 401) {
        setQuotaLocked(true);
        setQuotaData(null);
        return;
      }
      const data = (await res.json().catch(() => null)) as RateLimitsPayload | { error?: string } | null;
      if (!res.ok || !data || !('providers' in data)) {
        setQuotaErr((data && 'error' in data && data.error) || `Failed to load telemetry (HTTP ${res.status}).`);
        return;
      }
      setQuotaLocked(false);
      setUnlocked(true);
      setQuotaData(data);
    } catch {
      setQuotaErr('Network error fetching rate-limit telemetry.');
    } finally {
      setQuotaBusy(false);
    }
  };

  useEffect(() => {
    void loadRateLimits();
  }, []);

  const handleTestQuotaAlert = async () => {
    setTestAlertBusy(true);
    setTestAlertMsg('');
    try {
      const res = await fetch('/api/admin/rate-limits/test-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        telegramConfigured?: boolean;
        status?: number;
        message?: string;
        error?: string;
      };
      setTestAlertMsg(
        `ok=${Boolean(data.ok)}, telegramConfigured=${Boolean(data.telegramConfigured)}, status=${data.status ?? res.status}${
          data.message ? ` (${data.message})` : data.error ? ` (${data.error})` : ''
        }`
      );
      if (data.ok) {
        await loadRateLimits();
      }
    } finally {
      setTestAlertBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    const res = await fetch('/api/auth/owner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: ownerSecret }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatusMsg(data.error || 'Owner authentication failed.');
      return;
    }
    setOwnerSecret('');
    setUnlocked(true);
    window.dispatchEvent(new Event('balaerion:auth-change'));
    setStatusMsg('Owner session active (Unlimited Live LLM, Drive SSoT, Syndicate, Finance OS, Career OS, Chat & Voice unlocked).');
    void loadRateLimits();
  };

  const handleTelegramPing = async () => {
    setTgBusy(true);
    setTgResult('');
    try {
      const res = await fetch('/api/admin/telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: 'Manual ping from Owner Console' }),
      });
      const data = await res.json().catch(() => ({}));
      setTgResult(data.message || data.error || `HTTP ${res.status}`);
    } finally {
      setTgBusy(false);
    }
  };

  const handleServiceAccountSync = async () => {
    setSyncBusy(true);
    setSyncResult('');
    try {
      const res = await fetch('/api/admin/sync-drive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'service_account', force: syncForce }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncResult(json.error || 'Sync failed.');
      } else {
        setSyncResult(
          `Drive API Sync complete: ${json.upserted} upserted, ${json.unchangedSkipped} unchanged skipped, ${json.outOfScopeSkipped} out-of-scope skipped.`
        );
      }
    } finally {
      setSyncBusy(false);
    }
  };

  const handleInMemoryFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setSyncBusy(true);
    setSyncResult('');
    try {
      const batch: Array<{
        docId?: string;
        driveFileId: string;
        title: string;
        parentFolderName?: string;
        contentMd: string;
        driveModifiedAt?: string | null;
      }> = [];

      // Support both 1-click ssot_corpus_bundle.json AND multi-file .md uploads
      if (fileList.length === 1 && fileList[0].name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(await fileList[0].text()) as {
          docs?: Array<{
            docId?: string;
            driveFileId: string;
            title: string;
            parentFolderName?: string;
            contentMd: string;
            driveModifiedAt?: string | null;
          }>;
        };
        if (Array.isArray(parsed.docs)) {
          batch.push(...parsed.docs);
        }
      } else {
        for (let i = 0; i < fileList.length; i++) {
          const f = fileList[i];
          const text = await f.text();
          const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
          const parts = relPath.split('/');
          const folderName = parts.length >= 2 ? parts[parts.length - 2] : syncCategoryHint;
          const baseTitle = f.name.replace(/\.(md|markdown|txt)$/i, '');
          batch.push({
            driveFileId: `mem-${baseTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`,
            title: baseTitle,
            parentFolderName: folderName,
            contentMd: text,
            driveModifiedAt: new Date(f.lastModified || Date.now()).toISOString(),
          });
        }
      }

      if (batch.length === 0) {
        setSyncResult('No valid SSoT documents found in selected file(s).');
        return;
      }

      // Chunk uploads in batches of 20 docs so large corpora (278 docs ~8 MB) stay safely under serverless body limits
      const CHUNK_SIZE = 20;
      let totalUpserted = 0;
      let totalUnchanged = 0;
      let totalSkipped = 0;
      const totalChunks = Math.ceil(batch.length / CHUNK_SIZE);

      for (let c = 0; c < totalChunks; c++) {
        const slice = batch.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
        setSyncResult(`Uploading batch ${c + 1} / ${totalChunks} (${slice.length} docs)...`);
        const res = await fetch('/api/admin/sync-drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'push_batch', force: syncForce, docs: slice }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSyncResult(json.error || `Batch ${c + 1}/${totalChunks} failed.`);
          return;
        }
        totalUpserted += Number(json.upserted || 0);
        totalUnchanged += Number(json.unchangedSkipped || 0);
        totalSkipped += Number(json.outOfScopeSkipped || 0);
      }

      setSyncResult(
        `Corpus sync complete (${batch.length} input docs across ${totalChunks} batch(es)): ${totalUpserted} upserted, ${totalUnchanged} unchanged, ${totalSkipped} skipped.`
      );
    } finally {
      setSyncBusy(false);
      e.target.value = '';
    }
  };

  const [sendToEmail, setSendToEmail] = useState('');

  const handleMint = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setMinted(null);
    const res = await fetch('/api/admin/grants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokenBudgetWeighted: Number(tokenBudget),
        callsBudget: Number(callsBudget),
        ttlHours: Number(ttlHours),
        sendToEmail: sendToEmail.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatusMsg(data.error || 'Failed to mint grant.');
      return;
    }
    setCopyMsg('');
    setMinted({
      code: data.code,
      redeemFragmentUrl: data.redeemFragmentUrl,
      manualUrl: data.manualUrl,
      expiresAt: data.expiresAt,
    });
    setSendToEmail('');
    setStatusMsg(
      data.emailNotice || 'Minted single-use grant. Copy now; only the salted HMAC is stored in the database.'
    );
  };

  return (
    <div style={{ maxWidth: 920, width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
      <h1 style={{ marginTop: 0, fontSize: 24, color: '#FFFFFF' }}>Owner Console: SSoT Sync &amp; Grant Issuer</h1>
      <p style={{ color: '#B9C0CE', fontSize: 14, lineHeight: 1.6 }}>
        Manage the zero-commit SSoT pipeline (<code>Google Drive / RAM -&gt; Supabase -&gt; /ssot</code>, scoped to{' '}
        <code>NL</code>, <code>BE</code>, <code>FR</code>, and <code>GLOBAL</code>), approve incoming Telegram reviewer
        requests, and mint hand-shared single-use <code>BLR-...</code> grants.
      </p>

      {statusMsg ? (
        <div
          role="status"
          style={{
            background: '#171B24',
            border: '1px solid #21E0DC',
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            fontSize: 13.5,
            color: '#F2F5F9',
            overflowWrap: 'anywhere',
          }}
        >
          {statusMsg}
        </div>
      ) : null}

      <section
        style={{
          background: '#11141B',
          border: '1px solid #232836',
          borderRadius: 10,
          padding: 18,
          marginBottom: 18,
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 17, color: '#FFFFFF' }}>1. Unlock Owner Session</h2>
        <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 13, color: '#B9C0CE', display: 'flex', flexDirection: 'column', gap: 6 }}>
            Owner Access Secret
            <input
              type="password"
              value={ownerSecret}
              onChange={(e) => setOwnerSecret(e.target.value)}
              placeholder="Enter OWNER_ACCESS_SECRET"
              autoComplete="off"
              style={inputStyle}
            />
          </label>
          <div>
            <button type="submit" style={{ ...btnStyle, background: '#21E0DC', color: '#08090D', borderColor: '#21E0DC' }}>
              {unlocked ? 'Refresh Owner Session' : 'Unlock Owner Console'}
            </button>
          </div>
        </form>
      </section>

      <section
        style={{
          background: '#11141B',
          border: '1px solid #232836',
          borderRadius: 10,
          padding: 18,
          marginBottom: 18,
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 17, color: '#FFFFFF' }}>
          2. Sync SSoT Corpus to Supabase (Zero-Commit Memory Pipeline)
        </h2>
        <p style={{ color: '#B9C0CE', fontSize: 13, lineHeight: 1.55, marginTop: 0 }}>
          Upload the pre-staged <code>ssot_corpus_bundle.json</code> (265 deduplicated Drive docs, auto-chunked in
          20-doc batches) or individual <code>.md</code> files directly in browser memory below, push via{' '}
          <code>docs/google-apps-script-sync.gs</code>, or trigger Service Account sync.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <label style={{ fontSize: 13, color: '#B9C0CE', display: 'flex', flexDirection: 'column', gap: 4 }}>
            Default Category (when filename has no subfolder)
            <select
              value={syncCategoryHint}
              onChange={(e) => setSyncCategoryHint(e.target.value)}
              style={{ ...inputStyle, width: 'auto' }}
            >
              <option value="Formats_and_Tools">Formats_and_Tools</option>
              <option value="Verticals">Verticals</option>
              <option value="Policies">Policies</option>
              <option value="Templates">Templates</option>
              <option value="Campaigns">Campaigns</option>
              <option value="Lifecycle">Lifecycle</option>
              <option value="Markets">Markets</option>
              <option value="Onboarding">Onboarding</option>
            </select>
          </label>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13, color: '#F2F5F9', marginTop: 14 }}>
            <input
              type="checkbox"
              checked={syncForce}
              onChange={(e) => setSyncForce(e.target.checked)}
              style={{ width: 20, height: 20, accentColor: '#21E0DC' }}
            />
            Force overwrite unchanged timestamps
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <label
            style={{
              ...btnStyle,
              display: 'inline-flex',
              alignItems: 'center',
              borderColor: '#21E0DC',
              color: '#21E0DC',
            }}
          >
            {syncBusy ? 'Syncing Batches...' : 'Upload Corpus Bundle (.json) or Markdown (.md)'}
            <input
              type="file"
              accept=".json,.md,.markdown,.txt"
              multiple
              disabled={syncBusy}
              onChange={handleInMemoryFilesUpload}
              style={{ display: 'none' }}
            />
          </label>

          <button
            type="button"
            disabled={syncBusy}
            onClick={handleServiceAccountSync}
            style={btnStyle}
          >
            Sync from Google Drive (Service Account)
          </button>
        </div>

        {syncResult ? (
          <div
            role="status"
            style={{
              marginTop: 12,
              padding: 10,
              borderRadius: 8,
              background: '#08090D',
              border: '1px solid #21E0DC',
              fontSize: 13,
              color: '#F2F5F9',
              overflowWrap: 'anywhere',
            }}
          >
            {syncResult}
          </div>
        ) : null}
      </section>

      <section
        style={{
          background: '#11141B',
          border: '1px solid #232836',
          borderRadius: 10,
          padding: 18,
          marginBottom: 18,
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 17, color: '#FFFFFF' }}>3. Approve &amp; Mint Single-Use Reviewer Grant</h2>
        <p style={{ color: '#B9C0CE', fontSize: 13, lineHeight: 1.55, marginTop: 0 }}>
          When a recruiter requests access on GitHub or <code>/redeem</code>, review the Telegram alert and mint a
          bounded <code>BLR-...</code> grant below. Leave the email field blank to copy the fragment URL manually, or
          fill it to dispatch via Resend immediately.
        </p>
        <form onSubmit={handleMint} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 12 }}>
            <label style={{ fontSize: 13, color: '#B9C0CE', display: 'flex', flexDirection: 'column', gap: 6 }}>
              Weighted Token Budget
              <input
                type="number"
                min={500}
                max={100000}
                value={tokenBudget}
                onChange={(e) => setTokenBudget(Number(e.target.value))}
                style={inputStyle}
              />
            </label>
            <label style={{ fontSize: 13, color: '#B9C0CE', display: 'flex', flexDirection: 'column', gap: 6 }}>
              Max Live LLM Calls
              <input
                type="number"
                min={1}
                max={200}
                value={callsBudget}
                onChange={(e) => setCallsBudget(Number(e.target.value))}
                style={inputStyle}
              />
            </label>
            <label style={{ fontSize: 13, color: '#B9C0CE', display: 'flex', flexDirection: 'column', gap: 6 }}>
              Expiry Window (Hours)
              <input
                type="number"
                min={1}
                max={168}
                value={ttlHours}
                onChange={(e) => setTtlHours(Number(e.target.value))}
                style={inputStyle}
              />
            </label>
          </div>
          <label style={{ fontSize: 13, color: '#B9C0CE', display: 'flex', flexDirection: 'column', gap: 6 }}>
            Approved Reviewer Email (Optional 1-Click Resend Dispatch)
            <input
              type="email"
              value={sendToEmail}
              onChange={(e) => setSendToEmail(e.target.value)}
              placeholder="Leave blank to copy #code= link manually, or enter reviewer@company.com"
              style={inputStyle}
            />
          </label>
          <div>
            <button type="submit" style={{ ...btnStyle, borderColor: '#F0245C', color: '#FFFFFF', background: '#F0245C' }}>
              {sendToEmail.trim() ? 'Mint & Dispatch Approved Grant' : 'Mint Single-Use Grant Code'}
            </button>
          </div>
        </form>

        {minted ? (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              borderRadius: 8,
              background: '#08090D',
              border: '1px solid #21E0DC',
              overflowWrap: 'anywhere',
            }}
          >
            <div style={{ fontSize: 12, color: '#21E0DC', fontWeight: 700, marginBottom: 6 }}>
              SINGLE-USE GRANT READY (DISPLAYED ONCE)
            </div>
            <p style={{ margin: '4px 0', fontSize: 13.5 }}>
              <strong>Code:</strong> <code>{minted.code}</code>
            </p>
            <p style={{ margin: '4px 0', fontSize: 13.5 }}>
              <strong>Fragment URL:</strong> <code>{minted.redeemFragmentUrl}</code>
            </p>
            <p style={{ margin: '4px 0', fontSize: 13.5 }}>
              <strong>User Manual:</strong>{' '}
              <code>
                {minted.manualUrl ||
                  (typeof window !== 'undefined' ? `${window.location.origin}/manual` : '/manual')}
              </code>
            </p>
            <p style={{ margin: '4px 0', fontSize: 12.5, color: '#B9C0CE' }}>Expires: {minted.expiresAt}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 10 }}>
              <button
                type="button"
                onClick={async () => {
                  const resolvedManualUrl =
                    minted.manualUrl ||
                    (typeof window !== 'undefined' ? `${window.location.origin}/manual` : '/manual');
                  const packet = [
                    'Systems Design Portfolio Workspace - Live Grant & User Manual Packet',
                    `1-Click Redeem URL (fragment keeps code private): ${minted.redeemFragmentUrl}`,
                    `Manual Grant Code: ${minted.code}`,
                    `Operator & Reviewer User Manual: ${resolvedManualUrl}`,
                    `Expires: ${minted.expiresAt}`,
                    'Note: Replay Mode works immediately without a code; redeem the grant only when testing live AI prompts or Signal exports.',
                  ].join('\n');
                  try {
                    await navigator.clipboard.writeText(packet);
                    setCopyMsg('Invite + User Manual packet copied to clipboard.');
                  } catch {
                    setCopyMsg('Clipboard unavailable; copy the URLs above manually.');
                  }
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(33, 224, 220, 0.45)',
                  background: 'rgba(33, 224, 220, 0.14)',
                  color: '#21E0DC',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Copy Invite + User Manual Packet
              </button>
              {copyMsg ? <span style={{ fontSize: 12.5, color: '#34D399' }}>{copyMsg}</span> : null}
            </div>
          </div>
        ) : null}
      </section>

      <section
        style={{
          background: '#11141B',
          border: '1px solid #232836',
          borderRadius: 10,
          padding: 18,
          marginBottom: 18,
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 17, color: '#FFFFFF' }}>4. Telegram Owner Approval Channel &amp; Diagnostics</h2>
        <p style={{ color: '#B9C0CE', fontSize: 13, lineHeight: 1.55, marginTop: 0 }}>
          Verify that <code>TELEGRAM_BOT_TOKEN</code> and <code>TELEGRAM_OWNER_ID</code> receive Reviewer Grant approval
          requests and live provider health summaries.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button type="button" disabled={tgBusy} onClick={handleTelegramPing} style={{ ...btnStyle, borderColor: '#21E0DC', color: '#21E0DC' }}>
            {tgBusy ? 'Sending Ping...' : 'Send Test Alert to Telegram'}
          </button>
        </div>
        {tgResult ? (
          <p role="status" style={{ margin: '10px 0 0', fontSize: 13, color: '#21E0DC', overflowWrap: 'anywhere' }}>
            {tgResult}
          </p>
        ) : null}
      </section>

      <section
        style={{
          background: '#11141B',
          border: '1px solid #232836',
          borderRadius: 10,
          padding: 18,
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 17, color: '#FFFFFF' }}>5. Rate Limits, Quotas &amp; Alerts</h2>
        <p style={{ color: '#B9C0CE', fontSize: 13, lineHeight: 1.55, marginTop: 0 }}>
          Live provider header telemetry, global weighted token and email circuits, 3-second active probes (OpenRouter,
          urlscan.io, Cloudflare Neurons), and deduplicated Telegram alert dispatch history.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 14 }}>
          <button
            type="button"
            disabled={quotaBusy}
            onClick={() => void loadRateLimits()}
            style={{ ...btnStyle, borderColor: '#21E0DC', color: '#21E0DC' }}
          >
            {quotaBusy ? 'Refreshing Quotas...' : 'Refresh Quotas'}
          </button>
          <button
            type="button"
            disabled={testAlertBusy || quotaLocked}
            onClick={() => void handleTestQuotaAlert()}
            style={{ ...btnStyle, borderColor: '#F5A524', color: '#F5A524' }}
          >
            {testAlertBusy ? 'Sending Test Alert...' : 'Send Test Quota Alert'}
          </button>
          {quotaData ? (
            <span style={{ fontSize: 12, color: '#8E98AA' }}>
              Snapshot: {quotaData.generatedAt.replace('T', ' ').slice(0, 19)} UTC · Supabase:{' '}
              {quotaData.supabaseConfigured ? 'Connected' : 'Unconfigured'} · Telegram:{' '}
              {quotaData.telegramConfigured ? 'Configured' : 'Unconfigured'}
            </span>
          ) : null}
        </div>

        {testAlertMsg ? (
          <div
            role="status"
            style={{
              marginBottom: 12,
              padding: 10,
              borderRadius: 8,
              background: '#08090D',
              border: '1px solid #F5A524',
              fontSize: 12.5,
              color: '#F2F5F9',
              overflowWrap: 'anywhere',
            }}
          >
            Test Quota Alert: {testAlertMsg}
          </div>
        ) : null}

        {quotaErr ? (
          <div
            role="status"
            style={{
              marginBottom: 12,
              padding: 10,
              borderRadius: 8,
              background: '#08090D',
              border: '1px solid #F0245C',
              fontSize: 12.5,
              color: '#F2F5F9',
              overflowWrap: 'anywhere',
            }}
          >
            {quotaErr}
          </div>
        ) : null}

        {quotaLocked ? (
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: '#08090D',
              border: '1px solid #232836',
              fontSize: 13,
              color: '#B9C0CE',
            }}
          >
            Unlock Section 1 with <code>OWNER_ACCESS_SECRET</code> to inspect live rate limits, 3-second probes, and alert
            dispatch history.
          </div>
        ) : quotaData ? (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                gap: 10,
                marginBottom: 16,
              }}
            >
              {(() => {
                const tokUsed = quotaData.tokenCircuit.used;
                const tokCap = Math.max(1, quotaData.tokenCircuit.cap);
                const tokPct = Math.min(100, Math.round((tokUsed / tokCap) * 100));
                const tokCol = tokPct >= 100 || quotaData.tokenCircuit.circuitOpen ? '#F0245C' : tokPct >= 80 ? '#F5A524' : '#21E0DC';

                const emailUsed = quotaData.emailCircuit.used;
                const emailCap = Math.max(1, quotaData.emailCircuit.cap);
                const emailPct = Math.min(100, Math.round((emailUsed / emailCap) * 100));
                const emailCol = emailPct >= 100 ? '#F0245C' : emailPct >= 80 ? '#F5A524' : '#21E0DC';

                return (
                  <>
                    <div style={{ background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#8E98AA', textTransform: 'uppercase' }}>
                        Daily Weighted Token Circuit
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: tokCol, marginTop: 4 }}>
                        {tokUsed.toLocaleString()} / {tokCap.toLocaleString()}
                      </div>
                      <div style={{ height: 6, background: '#171B24', borderRadius: 999, marginTop: 8, overflow: 'hidden' }}>
                        <div style={{ width: `${tokPct}%`, height: '100%', background: tokCol }} />
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8E98AA', marginTop: 5 }}>
                        {tokPct}% used{quotaData.tokenCircuit.circuitOpen ? ' · CIRCUIT OPEN' : ''}
                      </div>
                    </div>

                    <div style={{ background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#8E98AA', textTransform: 'uppercase' }}>
                        Daily Grant Email Cap
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: emailCol, marginTop: 4 }}>
                        {emailUsed} / {emailCap}
                      </div>
                      <div style={{ height: 6, background: '#171B24', borderRadius: 999, marginTop: 8, overflow: 'hidden' }}>
                        <div style={{ width: `${emailPct}%`, height: '100%', background: emailCol }} />
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8E98AA', marginTop: 5 }}>
                        {emailPct}% of UTC day limit
                      </div>
                    </div>

                    <div style={{ background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#8E98AA', textTransform: 'uppercase' }}>
                        Active IP Throttle Counters
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: '#FFFFFF', marginTop: 4 }}>
                        {quotaData.activeIpThrottles}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8E98AA', marginTop: 10 }}>
                        Active salted 1h buckets
                      </div>
                    </div>

                    <div style={{ background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#8E98AA', textTransform: 'uppercase' }}>
                        24h Throttles &amp; Alerts
                      </div>
                      <div
                        style={{
                          fontSize: 17,
                          fontWeight: 700,
                          color: quotaData.throttles429Today > 0 ? '#F5A524' : '#21E0DC',
                          marginTop: 4,
                        }}
                      >
                        {quotaData.throttles429Today} 429s · {quotaData.recentAlertsCount} Alerts
                      </div>
                      <div style={{ fontSize: 11.5, color: '#8E98AA', marginTop: 10 }}>
                        HTTP 429s today / logged alerts
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            {LANE_GROUPS.map((groupName) => {
              const groupRows = quotaData.providers.filter((p) => p.group === groupName);
              if (groupRows.length === 0) return null;
              return (
                <div key={groupName} style={{ marginBottom: 16 }}>
                  <h3 style={{ fontSize: 13, color: '#21E0DC', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 6px' }}>
                    {groupName}
                  </h3>
                  <div style={{ width: '100%', maxWidth: '100%', overflowX: 'auto', border: '1px solid #232836', borderRadius: 8 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, background: '#08090D' }}>
                      <thead>
                        <tr style={{ background: '#171B24', color: '#B9C0CE', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px', borderBottom: '1px solid #232836' }}>Provider</th>
                          <th style={{ padding: '8px 10px', borderBottom: '1px solid #232836' }}>Status</th>
                          <th style={{ padding: '8px 10px', borderBottom: '1px solid #232836' }}>Remaining / Quota</th>
                          <th style={{ padding: '8px 10px', borderBottom: '1px solid #232836' }}>Calls / 429s Today</th>
                          <th style={{ padding: '8px 10px', borderBottom: '1px solid #232836' }}>Reset / Retry-After</th>
                          <th style={{ padding: '8px 10px', borderBottom: '1px solid #232836' }}>Console</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupRows.map((p) => {
                          const statusBg =
                            p.status === 'LIVE'
                              ? 'rgba(33,224,220,0.14)'
                              : p.status === '429 COOLDOWN'
                                ? 'rgba(245,165,36,0.16)'
                                : p.status === 'AUTH ERROR'
                                  ? 'rgba(240,36,92,0.18)'
                                  : 'rgba(142,152,170,0.12)';
                          const statusCol =
                            p.status === 'LIVE'
                              ? '#21E0DC'
                              : p.status === '429 COOLDOWN'
                                ? '#F5A524'
                                : p.status === 'AUTH ERROR'
                                  ? '#F0245C'
                                  : '#8E98AA';
                          const resetDisplay = p.retryAfterSec !== null
                            ? `Retry ${p.retryAfterSec}s`
                            : p.resetAt
                              ? `${p.resetAt.replace('T', ' ').slice(11, 19)} UTC`
                              : p.lastHttpStatus !== null
                                ? `HTTP ${p.lastHttpStatus}`
                                : 'n/a';

                          return (
                            <tr key={p.providerId} style={{ borderBottom: '1px solid #171B24' }}>
                              <td style={{ padding: '8px 10px', color: '#F2F5F9', verticalAlign: 'top' }}>
                                <div style={{ fontWeight: 600 }}>{p.displayName}</div>
                                <div style={{ fontSize: 11, color: '#8E98AA' }}>
                                  <code>{p.providerId}</code>
                                  {p.probeNote ? ` · ${p.probeNote}` : ''}
                                </div>
                              </td>
                              <td style={{ padding: '8px 10px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    background: statusBg,
                                    color: statusCol,
                                  }}
                                >
                                  {p.status}
                                </span>
                              </td>
                              <td style={{ padding: '8px 10px', color: '#B9C0CE', verticalAlign: 'top' }}>
                                {p.quotaDisplay}
                              </td>
                              <td style={{ padding: '8px 10px', color: '#F2F5F9', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                                {p.callsToday} /{' '}
                                <span style={{ color: p.errors429Today > 0 ? '#F5A524' : '#8E98AA' }}>
                                  {p.errors429Today}
                                </span>
                              </td>
                              <td style={{ padding: '8px 10px', color: '#B9C0CE', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                                {resetDisplay}
                              </td>
                              <td style={{ padding: '8px 10px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                                <a
                                  href={p.consoleUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: '#21E0DC', textDecoration: 'none', fontWeight: 600 }}
                                >
                                  Console
                                </a>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}

            <div>
              <h3 style={{ fontSize: 13, color: '#F2F5F9', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 8px' }}>
                Recent Telegram Alerts Log (Last 10)
              </h3>
              {quotaData.recentAlerts.length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#8E98AA', background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 10 }}>
                  No alerts dispatched yet in <code>alert_dispatch_log</code>.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {quotaData.recentAlerts.map((al) => (
                    <div
                      key={al.alert_key}
                      style={{
                        background: '#08090D',
                        border: '1px solid #232836',
                        borderRadius: 8,
                        padding: '8px 10px',
                        fontSize: 12,
                        color: '#B9C0CE',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 2 }}>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 11,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: al.severity === 'CRITICAL' ? 'rgba(240,36,92,0.18)' : 'rgba(245,165,36,0.18)',
                            color: al.severity === 'CRITICAL' ? '#F0245C' : '#F5A524',
                          }}
                        >
                          {al.severity}
                        </span>
                        <code style={{ color: '#F2F5F9' }}>{al.alert_key}</code>
                        <span style={{ color: '#8E98AA' }}>hits: {al.hit_count}</span>
                        <span style={{ color: '#8E98AA' }}>
                          {al.last_sent_at ? al.last_sent_at.replace('T', ' ').slice(0, 19) + ' UTC' : ''}
                        </span>
                      </div>
                      {al.last_message ? <div style={{ color: '#B9C0CE' }}>{al.last_message}</div> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}
