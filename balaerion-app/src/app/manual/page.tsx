'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { savePressDocHandoffToLocalStorage } from '@/lib/signal-handoff';
import { buildWorkspaceUserManualDoc } from '@/lib/user-manual-doc';

const cardStyle: React.CSSProperties = {
  background: '#11141B',
  border: '1px solid #232836',
  borderRadius: 10,
  padding: 18,
  marginBottom: 18,
  maxWidth: '100%',
  boxSizing: 'border-box',
};

const btnStyle: React.CSSProperties = {
  minHeight: 44,
  padding: '10px 16px',
  borderRadius: 8,
  border: '1px solid #232836',
  background: '#171B24',
  color: '#F2F5F9',
  fontWeight: 600,
  fontSize: 13.5,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  textDecoration: 'none',
  maxWidth: '100%',
  boxSizing: 'border-box',
};

const pillLinkStyle: React.CSSProperties = {
  padding: '8px 12px',
  minHeight: 40,
  borderRadius: 8,
  border: '1px solid #232836',
  background: '#08090D',
  color: '#21E0DC',
  textDecoration: 'none',
  fontSize: 12.5,
  fontWeight: 600,
  display: 'inline-flex',
  alignItems: 'center',
  boxSizing: 'border-box',
};

const tableWrapStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '100%',
  overflowX: 'auto',
  border: '1px solid #232836',
  borderRadius: 8,
};

const tableStyle: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 13,
  background: '#08090D',
};

const thStyle: React.CSSProperties = {
  padding: '9px 11px',
  background: '#171B24',
  color: '#B9C0CE',
  textAlign: 'left',
  borderBottom: '1px solid #232836',
  fontSize: 12,
};

const tdStyle: React.CSSProperties = {
  padding: '9px 11px',
  borderBottom: '1px solid #171B24',
  color: '#D5DCE6',
  verticalAlign: 'top',
  lineHeight: 1.45,
};

const EXACT_SSOT_COMMANDS: Array<[string, string, string]> = [
  ['/find <query>', 'Core (1/7)', 'Top 3 grounded playbooks + [DOC_ID] citations & REVIEW_DUE warnings.'],
  ['/find-faceted <facets>', 'Core (2/7)', 'Multi-facet filter by market (GLOBAL/NL/BE/FR), category, and vertical.'],
  ['/my-pages', 'Core (3/7)', 'List documents in your active market container with verification timestamps.'],
  ['/health <DOC_ID>', 'Core (4/7)', 'Inspect stepped Health Score v2 (Healthy >= 80; Needs Review < 80, Day 15-30 = 72).'],
  ['/gap <topic>', 'Core (5/7)', 'Detect missing coverage or stale playbooks for Gap Tracker (T3).'],
  ['/review <DOC_ID>', 'Core (6/7)', 'Guide a view-only agent (AGT) self-review write through the Bot proxy.'],
  ['/admin-faults', 'Core (7/7)', 'Summarize governance faults (F-001..F-029) & 10 controls + HB-001.'],
  ['/admin-users', 'Domain (1/7)', 'Summarize permissions across 6 operating roles (AGT..ADM) & tiers (I-0..I-4).'],
  ['/ask <question>', 'Domain (2/7)', 'Synthesize grounded playbooks with inline [DOC_ID] badges & executive summary.'],
  ['/check <scenario>', 'Domain (3/7)', 'Audit a scenario for PASS vs. FAIL gating requirements before execution.'],
  ['/policy <topic>', 'Domain (4/7)', 'Return Open, Gated, or Prohibited regulatory verdict citing [DOC_ID].'],
  ['/market <CC>', 'Domain (5/7)', 'Localized market rules (NL province scope, BE bilingual split, FR CNIL symmetry).'],
  ['/vertical <industry>', 'Domain (6/7)', 'Industry vertical playbook rules, feed specs & creative constraints.'],
  ['/reconcile', 'Domain (7/7)', 'Audit async state divergence and container ACL parity (SC-003 / SC-004).'],
];

export default function UserManualPage() {
  const router = useRouter();
  const [statusMsg, setStatusMsg] = useState('');

  const handleOpenInPress = () => {
    const res = savePressDocHandoffToLocalStorage(buildWorkspaceUserManualDoc());
    if (!res.ok) {
      setStatusMsg(res.error || 'Could not stage User Manual for Signal Press.');
      return;
    }
    router.push('/press');
  };

  const handleCopyLink = async () => {
    try {
      const url = `${window.location.origin}/manual`;
      await navigator.clipboard.writeText(url);
      setStatusMsg(`Copied direct User Manual link (${url}) to clipboard.`);
    } catch {
      setStatusMsg('Copy blocked by browser permissions. Share the /manual URL from your address bar.');
    }
  };

  return (
    <div style={{ maxWidth: 960, width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
      <div style={{ marginBottom: 18 }}>
        <span
          style={{
            display: 'inline-block',
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.12em',
            color: '#08090D',
            backgroundColor: '#21E0DC',
            padding: '4px 10px',
            borderRadius: 999,
            marginBottom: 8,
          }}
        >
          OPERATOR &amp; REVIEWER FIELD MANUAL (RTFM EDITION)
        </span>
        <h1 style={{ margin: '0 0 8px', fontSize: 25, color: '#FFFFFF' }}>
          Systems Design Workspace: Complete User Manual
        </h1>
        <p style={{ margin: 0, color: '#B9C0CE', fontSize: 14, lineHeight: 1.6 }}>
          Everything a reviewer, hiring manager, or operator needs in 60 seconds: how Replay Mode vs.{' '}
          <code>BLR-...</code> grants work, how to drive SSoT Wiki, Balaerion + ProspectHub OSINT, Syndicate Lab,
          Signal Studio, and Signal Press, plus what triggers security blocks and how to export your own copy.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          <button
            type="button"
            onClick={handleOpenInPress}
            style={{ ...btnStyle, background: '#21E0DC', color: '#08090D', borderColor: '#21E0DC' }}
          >
            Open &amp; Export Manual in Signal Press (PDF / DOCX)
          </button>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            style={{ ...btnStyle, borderColor: '#21E0DC', color: '#21E0DC' }}
          >
            Copy /manual Link
          </button>
          <Link href="/redeem" style={btnStyle}>
            Redeem a BLR-... Grant
          </Link>
        </div>

        {statusMsg ? (
          <div
            role="status"
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 8,
              background: '#171B24',
              border: '1px solid #21E0DC',
              fontSize: 13,
              color: '#F2F5F9',
              overflowWrap: 'anywhere',
            }}
          >
            {statusMsg}
          </div>
        ) : null}

        <nav
          aria-label="Manual sections"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}
        >
          <a href="#quickstart" style={pillLinkStyle}>1. Quick-Start &amp; Grants</a>
          <a href="#ssot" style={pillLinkStyle}>2. SSoT (14 Commands)</a>
          <a href="#balaerion" style={pillLinkStyle}>3. Balaerion &amp; OSINT</a>
          <a href="#syndicate" style={pillLinkStyle}>4. Syndicate Lab</a>
          <a href="#signal" style={pillLinkStyle}>5. Studio &amp; Press</a>
          <a href="#faq" style={pillLinkStyle}>6. FAQ &amp; Guardrails</a>
          <a href="#owner" style={pillLinkStyle}>7. Owner Appendix</a>
        </nav>
      </div>

      <section id="quickstart" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>1. 60-Second Quick-Start &amp; Access Modes</h2>
        <p style={{ color: '#B9C0CE', fontSize: 13.5, lineHeight: 1.6, marginTop: 0 }}>
          This workspace operates in three isolated modes to protect free-tier AI and data quotas while keeping every
          architecture proof inspectable on first load.
        </p>
        <div style={tableWrapStyle}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Mode</th>
                <th style={thStyle}>Who It Is For</th>
                <th style={thStyle}>How to Enter</th>
                <th style={thStyle}>What Runs Live</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ ...tdStyle, color: '#21E0DC', fontWeight: 700 }}>Public Replay</td>
                <td style={tdStyle}>Any casual visitor</td>
                <td style={tdStyle}>Browse any route immediately (0 login, 0 cookies)</td>
                <td style={tdStyle}>Deterministic Replay chat, synthetic *.example OSINT, 6-tab Syndicate lab, full offline Signal Studio &amp; Signal Press exports.</td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, color: '#F5A524', fontWeight: 700 }}>Reviewer Grant</td>
                <td style={tdStyle}>Interviewers &amp; technical reviewers</td>
                <td style={tdStyle}>
                  Open your <code>#code=BLR-...</code> link on <Link href="/redeem" style={{ color: '#21E0DC' }}>/redeem</Link> and click{' '}
                  <strong>Redeem</strong>
                </td>
                <td style={tdStyle}>Sets 1 strictly necessary <code>HttpOnly; SameSite=Lax</code> cookie; unlocks 25 live LLM calls (12,000 weighted tokens, 48h issue / 24h session TTL), live OSINT, and live SSoT RAG.</td>
              </tr>
              <tr>
                <td style={{ ...tdStyle, color: '#F0245C', fontWeight: 700 }}>Owner Console</td>
                <td style={tdStyle}>Workspace administrator</td>
                <td style={tdStyle}>
                  Authenticate on <Link href="/admin" style={{ color: '#21E0DC' }}>/admin</Link> with <code>OWNER_ACCESS_SECRET</code>
                </td>
                <td style={tdStyle}>Unlimited live calls, 265-doc <code>ssot_corpus_bundle.json</code> sync, manual grant minting, Telegram pings, and 3s quota probes.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="ssot" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>
          2. Pillar I: SSoT Wiki &amp; 14 Conversational Bot Commands
        </h2>
        <p style={{ color: '#B9C0CE', fontSize: 13.5, lineHeight: 1.6, marginTop: 0 }}>
          Open <Link href="/ssot" style={{ color: '#21E0DC' }}>/ssot</Link>, select a jurisdiction scope (<code>GLOBAL</code>,{' '}
          <code>NL</code>, <code>BE</code>, <code>FR</code>), or type any of the 14 commands below in the conversational drawer.
          Responses include clickable <code>[DOC_ID]</code> badges, <code>REVIEW_DUE</code> staleness alerts for playbooks older than 90 days,
          and a 1-click handoff button to compile the answer into <Link href="/studio" style={{ color: '#21E0DC' }}>Signal Studio</Link> or{' '}
          <Link href="/press" style={{ color: '#21E0DC' }}>Signal Press</Link>.
        </p>
        <div style={tableWrapStyle}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Command</th>
                <th style={thStyle}>Group</th>
                <th style={thStyle}>What It Returns</th>
              </tr>
            </thead>
            <tbody>
              {EXACT_SSOT_COMMANDS.map(([cmd, grp, desc]) => (
                <tr key={cmd}>
                  <td style={{ ...tdStyle, whiteSpace: 'nowrap', color: '#21E0DC', fontWeight: 700 }}>
                    <code>{cmd}</code>
                  </td>
                  <td style={{ ...tdStyle, whiteSpace: 'nowrap', color: '#8E98AA' }}>{grp}</td>
                  <td style={tdStyle}>{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="balaerion" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>
          3. Pillar II: Balaerion Multi-LLM Workbench &amp; ProspectHub GTM Suite
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#21E0DC', textTransform: 'uppercase' }}>
              Mode A · Standalone Workbench (7 Personas)
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#B9C0CE', lineHeight: 1.55 }}>
              Switch between <code>general-architect</code>, <code>code-debugger</code>, <code>sql-architect</code>,{' '}
              <code>exec-writer</code>, <code>json-repair</code>, <code>doc-summarizer</code>, and <code>qa-auditor</code>{' '}
              across 12 card-free providers with zero billing creep.
            </p>
          </div>
          <div style={{ background: '#08090D', border: '1px solid #232836', borderRadius: 8, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#21E0DC', textTransform: 'uppercase' }}>
              Mode B · ProspectHub (16 Personas · 7 States)
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#B9C0CE', lineHeight: 1.55 }}>
              Inspect domains with 8 OSINT collectors (3 keyless DNS/HTML/FR-SIREN + 5 optional keys), score readiness from{' '}
              <code>0.0</code> to <code>9.9</code>, route <code>BE</code> vs. <code>NL</code> by legal entity rather than UI language,
              and advance lifecycle states manually.
            </p>
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: '#08090D',
            borderLeft: '3px solid #F0245C',
            fontSize: 13,
            color: '#D5DCE6',
            lineHeight: 1.55,
            overflowWrap: 'anywhere',
          }}
        >
          <strong style={{ color: '#FF5C86' }}>PII &amp; Lane Firewall (HTTP 403):</strong> Prompts containing EU VAT/KBO numbers,
          IBANs, phone numbers, or real emails are hard-blocked before any upstream socket opens, and <code>eu</code>/<code>safe</code>{' '}
          prompts never fall back to non-EU endpoints. Try these safe synthetic inputs on{' '}
          <Link href="/balaerion" style={{ color: '#21E0DC' }}>/balaerion</Link>:
          <ul style={{ margin: '6px 0 0 18px', color: '#B9C0CE' }}>
            <li>
              <strong>Pass:</strong> <code>Analyze vuurtoren-atelier.example (Kapsalon Vuurtoren BV, BE) for Consent Mode v2 readiness</code>
            </li>
            <li>
              <strong>Pass (OSINT Calibration):</strong> <code>vuurtoren-atelier.example</code> or <code>noordzee-fietsen.example</code>
            </li>
            <li>
              <strong>Intentional 403 Firewall Test:</strong> Any prompt containing <code>BE0123.456.789</code> or a real email triggers an immediate pre-socket block at 0 token cost.
            </li>
          </ul>
        </div>
      </section>

      <section id="syndicate" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>
          4. Pillar III: Syndicate Quantitative Lab
        </h2>
        <p style={{ color: '#B9C0CE', fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>
          Open <Link href="/syndicate" style={{ color: '#21E0DC' }}>/syndicate</Link> to inspect live{' '}
          <code>football-data.org</code> / <code>the-odds-api</code> feeds (falling back cleanly to deterministic fixtures
          when keys are unset), tune the Dixon-Coles low-score correlation parameter (<code>rho</code>), compare model
          probabilities against Shin de-vigged market prices, check pre-kickoff <code>T-15m</code> lock gates, and stress-test
          drawdowns via the <code>1,000-path</code> Monte Carlo Quarter-Kelly simulator and <code>NUMERIC(18,6)</code>{' '}
          virtual-unit (<code>VU</code>) NAV ledger.
        </p>
      </section>

      <section id="signal" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>
          5. Signal Studio (16:9 Decks) &amp; Signal Press (A4 Documents)
        </h2>
        <ul style={{ margin: 0, paddingLeft: 18, color: '#B9C0CE', fontSize: 13.5, lineHeight: 1.65 }}>
          <li>
            <strong>Signal Studio (<Link href="/studio" style={{ color: '#21E0DC' }}>/studio</Link>):</strong> Compose 16:9 executive decks
            with <code>70</code> geometric SVG devices (<code>H01..H70</code>), <code>104</code> templates, and <code>10</code> artifact modules,
            then export decks or click <strong>Send to Signal Press</strong>.
          </li>
          <li>
            <strong>Signal Press (<Link href="/press" style={{ color: '#21E0DC' }}>/press</Link>):</strong> Compile 12 typed A4 blocks and
            7 templates into editable <code>.docx</code> (Google Docs compatible), Dark/Light PDF, 600px inline Email HTML, or Markdown.
            Every export runs blocking lint (zero em/en dashes, mandatory <code>source_id</code> on numbers, 30-min discovery rule, and PDF lock when <code>audience=client</code>).
          </li>
        </ul>
      </section>

      <section id="faq" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>6. Troubleshooting &amp; FAQ</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5, color: '#B9C0CE', lineHeight: 1.55 }}>
          <div>
            <strong style={{ color: '#FFFFFF' }}>Q: Why did I get HTTP 403 PII GATE BLOCKED?</strong>
            <br />A: Your prompt included an identifier matching an EU VAT/KBO, IBAN, phone number, or non-<code>.example</code> email. Replace it with synthetic placeholders (<code>*.example</code>) and re-run.
          </div>
          <div>
            <strong style={{ color: '#FFFFFF' }}>Q: Why did the #code=BLR-... disappear from my URL bar when I opened my invite link?</strong>
            <br />A: By design. Client JS moves the secret out of <code>window.location.hash</code> via <code>history.replaceState</code> and waits for your explicit button click so email/chat link-preview bots cannot burn your single-use code.
          </div>
          <div>
            <strong style={{ color: '#FFFFFF' }}>Q: Why is a response prefixed with [REPLAY] even after redeeming a grant?</strong>
            <br />A: Either your grant reached its 25-call / 12,000-weighted-token cap, the global daily token circuit tripped, or the selected free-tier provider hit a 429 cooldown and failed over cleanly without throwing an error.
          </div>
          <div>
            <strong style={{ color: '#FFFFFF' }}>Q: Why is PDF disabled on Activation Plan and Technical Integration Guide templates?</strong>
            <br />A: Client-facing templates set <code>audience=client</code>; Signal Press blocks PDF attachments by policy and exports inline Email HTML or <code>.docx</code> instead.
          </div>
        </div>
      </section>

      <section id="owner" style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 18, color: '#FFFFFF' }}>
          7. Appendix: Sanitized Owner Console Reference (<Link href="/admin" style={{ color: '#21E0DC' }}>/admin</Link>)
        </h2>
        <ol style={{ margin: 0, paddingLeft: 20, color: '#B9C0CE', fontSize: 13.5, lineHeight: 1.65 }}>
          <li><strong>Section 1 (Unlock Session):</strong> Authenticate via <code>OWNER_ACCESS_SECRET</code> (sets 8h strict HttpOnly cookie; IP-throttled at 5 attempts/hr).</li>
          <li><strong>Section 2 (Zero-Commit SSoT Sync):</strong> Upload <code>ssot_corpus_bundle.json</code> (265 docs auto-chunked in batches of 20) or trigger Service Account sync directly into Supabase <code>pgvector</code>.</li>
          <li><strong>Section 3 (Mint Single-Use Grant):</strong> Mint <code>BLR-...</code> codes (customizable token budget, call limit, TTL, optional Resend email dispatch) and use <strong>Copy Invite + User Manual Packet</strong> when sharing manually.</li>
          <li><strong>Section 4 (Telegram Diagnostics):</strong> Verify <code>TELEGRAM_BOT_TOKEN</code> + <code>TELEGRAM_OWNER_ID</code> receive grant alerts.</li>
          <li><strong>Section 5 (Rate Limits, Quotas &amp; Alerts):</strong> Inspect weighted daily token/email circuits, passive header telemetry across all providers, deduplicated alert logs, and manual 3-second active probes (OpenRouter, urlscan.io, Cloudflare Neurons).</li>
        </ol>
      </section>
    </div>
  );
}
