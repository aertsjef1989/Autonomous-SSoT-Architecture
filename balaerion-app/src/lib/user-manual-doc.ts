import type { PressDocument } from './press/schema';

export function buildWorkspaceUserManualDoc(): PressDocument {
  return {
    schemaVersion: 'signal-press-doc-v1',
    meta: {
      title: 'Systems Portfolio: Operator & Reviewer User Manual',
      subtitle: '60-Second Quick-Start, 14 SSoT Commands, 23 AI Personas, OSINT, Syndicate & Signal Compilers',
      author: 'Jef Aerts · EMEA Remote (CET / UTC+1) · aertsjef1989@gmail.com · linkedin.com/in/jefaerts · github.com/aertsjef1989',
      language: 'en-GB',
      market: 'PORTFOLIO WORKSPACE · RTFM FIELD MANUAL · GLOBAL / NL / BE / FR',
      docType: 'playbook_page',
      audience: 'internal',
      templateId: 'custom-user-manual',
      themeId: 'lightscreen',
      updatedAt: '2026-12-10',
    },
    sources: [
      {
        id: 'M-SUM',
        label: '30-Page HonKit Book & Zero-Cookie Replay Posture (README.md, SUMMARY.md)',
        reference: 'SUMMARY.md',
        classification: 'verified',
      },
      {
        id: 'M-BOT',
        label: '14 Conversational SSoT Commands & Inheritance Model (Chapter 06)',
        reference: '06-Bot-Command-Reference.md',
        classification: 'verified',
      },
      {
        id: 'M-BAL',
        label: 'Balaerion 23 Personas, 12+1 Providers, 8 OSINT Collectors & Grant Security',
        reference: 'balaerion/03-Security-and-GDPR-Routing-Lane.md',
        classification: 'verified',
      },
      {
        id: 'M-SYN',
        label: 'Syndicate Dixon-Coles, Shin De-Vig, T-15m Lock & VU Ledger',
        reference: 'syndicate/01-Mandate-and-System-Architecture.md',
        classification: 'verified',
      },
      {
        id: 'M-PRS',
        label: 'Signal Studio (70 Devices / 104 Templates) & Signal Press Compilers (Chapter 16)',
        reference: '16-Signal-Press-Document-Designer.md',
        classification: 'verified',
      },
    ],
    blocks: [
      {
        id: 'man-kpi',
        type: 'kpi_row',
        sourceId: 'M-BAL',
        kpis: [
          {
            label: 'PUBLIC REPLAY MODE',
            value: '0 Login / 0 Cookies',
            note: 'Every page & offline editor works immediately [M-SUM]',
            sourceId: 'M-SUM',
          },
          {
            label: 'SINGLE-USE LIVE GRANT',
            value: '25 Calls · 48h TTL',
            note: '12,000 weighted tokens via #code=BLR-... [M-BAL]',
            sourceId: 'M-BAL',
          },
          {
            label: 'WORKSPACE TOOLKIT',
            value: '5 Tools · 23 Personas',
            note: '14 SSoT commands + 8 OSINT collectors [M-BOT,M-BAL]',
            sourceId: 'M-BOT',
          },
        ],
      },
      {
        id: 'man-h1',
        type: 'heading',
        level: 2,
        eyebrow: '01 · QUICK-START & ACCESS MODES',
        text: 'How to Use Replay Mode vs. Single-Use Reviewer Grants',
        sourceId: 'M-BAL',
      },
      {
        id: 'man-access-tbl',
        type: 'comparison_matrix',
        sourceId: 'M-BAL',
        highlightCol: 2,
        headers: ['Access Surface', 'How to Enter', 'Active Capabilities & Limits'],
        rows: [
          [
            'Public Replay & Static Docs',
            'Visit any workspace route or open the 30-page book directly',
            'Zero cookies, synthetic *.example data, 14 command previews, 6-tab Syndicate lab & offline Studio/Press export.',
          ],
          [
            'Reviewer Grant (BLR-...)',
            'Open invite #code=BLR-... link on /redeem & click Redeem',
            'Scrubs URL hash cleanly; sets 1 HttpOnly session cookie; unlocks 25 live LLM calls (12,000 weighted tokens, 48h issue / 24h session TTL).',
          ],
          [
            'Owner Console (/admin)',
            'Authenticate via OWNER_ACCESS_SECRET in Section 1',
            'Unlimited live AI calls, zero-commit 265-doc SSoT bundle sync, manual grant minting, Telegram pings & 3s quota probes.',
          ],
        ],
      },
      {
        id: 'man-h2',
        type: 'heading',
        level: 2,
        eyebrow: '02 · PILLARS I TO III OPERATING GUIDE',
        text: 'SSoT Wiki, Balaerion + ProspectHub, and Syndicate Lab',
        sourceId: 'M-SUM',
      },
      {
        id: 'man-pillars-tbl',
        type: 'comparison_matrix',
        sourceId: 'M-BOT',
        highlightCol: 2,
        headers: ['Surface & Route', 'Primary Workflow', 'Commands, Guardrails & Provenance'],
        rows: [
          [
            'SSoT Wiki (/ssot)',
            'Select market (GLOBAL, NL, BE, FR) and search or chat with grounded playbooks',
            '14 commands (/find, /find-faceted, /my-pages, /health, /gap, /review, /admin-faults, /admin-users, /ask, /check, /policy, /market, /vertical, /reconcile) + [DOC_ID] & REVIEW_DUE flags [M-BOT].',
          ],
          [
            'Balaerion (/balaerion)',
            'Run Mode A (7 daily utilities) or Mode B ProspectHub (16 GTM specialists)',
            '12 default free-tier LLMs + 8-collector OSINT domain readiness score (0..10) + HTTP 403 pre-dispatch PII & EU lane firewall [M-BAL].',
          ],
          [
            'Syndicate (/syndicate)',
            'Inspect fixtures, adjust Dixon-Coles rho correlation & run 1,000-path stress tests',
            'Shin de-vigged fair odds, T-15m pre-kickoff slip lock, Quarter-Kelly bounds, and NUMERIC(18,6) VU NAV accounting [M-SYN].',
          ],
        ],
      },
      {
        id: 'man-pb-1',
        type: 'page_break',
      },
      {
        id: 'man-h3',
        type: 'heading',
        level: 2,
        eyebrow: '03 · DESIGN COMPILERS & HANDOFFS',
        text: 'Signal Studio (16:9 Slide Decks) & Signal Press (A4 Print / DOCX / Email)',
        sourceId: 'M-PRS',
      },
      {
        id: 'man-design-split',
        type: 'two_column_split',
        sourceId: 'M-PRS',
        leftTitle: 'Signal Studio (/studio · 16:9 Decks)',
        leftItems: [
          '70 geometric vector devices (H01..H70) + 104 slide templates across 10 artifact modules.',
          '1-click handoff receives outputs directly from /ssot, /balaerion, or /syndicate.',
          'Edit deck copy live, switch Light/Console/Blueprint surfaces, export .pptx, or hand straight to /press.',
        ],
        rightTitle: 'Signal Press (/press · A4 Documents)',
        rightItems: [
          '12 theme-free A4 blocks & 7 presets compiling offline to DOCX, Google Docs, Dark/Light PDF, Email HTML & Markdown.',
          'Blocking pre-export lint rejects em/en dashes, unsourced numbers, or forbidden PII/employer tokens.',
          'Click Open & Export Manual in Signal Press on /manual to download this manual in any format.',
        ],
      },
      {
        id: 'man-h4',
        type: 'heading',
        level: 2,
        eyebrow: '04 · FAQ, SAFETY RULES & OWNER APPENDIX',
        text: 'Before You Ask: Troubleshooting & Sanitized Owner Operations',
        sourceId: 'M-BAL',
      },
      {
        id: 'man-faq-checks',
        type: 'checklist_gate',
        sourceId: 'M-BAL',
        title: 'REVIEWER TROUBLESHOOTING & SANITIZED OWNER RUNBOOK [M-BAL]',
        checklist: [
          {
            state: 'pass',
            item: 'HTTP 403 PII GATE BLOCKED? Remove real VAT/KBO, IBAN, phone, or emails; test with *.example fixtures (Kapsalon Vuurtoren BV, KBO 0123.456.789).',
            owner: 'Security',
          },
          {
            state: 'pass',
            item: 'Why did #code=BLR-... vanish from the URL bar? Client JS scrubs the hash immediately and waits for an explicit click so preview bots never burn your grant.',
            owner: 'Grants',
          },
          {
            state: 'pass',
            item: 'Why does a client template block PDF export? Signal Press enforces inline 600px Email HTML or .docx when audience = client; switch to internal for A4 PDF.',
            owner: 'Signal Press',
          },
          {
            state: 'pass',
            item: 'Reply shows [REPLAY]? Expected when no grant is active, a grant reaches 25 calls / 12,000 tokens, or a free-tier LLM hits 429 cooldown.',
            owner: 'Router',
          },
          {
            state: 'pass',
            item: 'Owner Appendix (/admin Sections 1..5): Unlock -> upload ssot_corpus_bundle.json (265 docs) -> mint grants -> Telegram ping -> inspect rate limits & 3s probes.',
            owner: 'Admin',
          },
        ],
      },
      {
        id: 'man-call-rtfm',
        type: 'callout',
        variant: 'tip',
        sourceId: 'M-SUM',
        title: 'THE RTFM GOLDEN WORKFLOW',
        text: 'Start on /manual or the 30-page book, test safely in Replay Mode using synthetic *.example companies, redeem your #code=BLR-... grant on /redeem when ready for live LLM/OSINT runs, and export any brief cleanly via Signal Studio or Signal Press.',
      },
      {
        id: 'man-sources',
        type: 'source_note',
        sourceId: 'M-SUM',
        text: '**Verified Sources:** **[M-SUM]** `SUMMARY.md` & `README.md` (30 book pages: 3 overviews + 27 chapters). **[M-BOT]** `06-Bot-Command-Reference.md` (14 SSoT commands, 7 core + 7 domain). **[M-BAL]** `balaerion/03-06`, `src/lib/lane-guard.ts`, `src/lib/llm/registry.ts`, `src/lib/osint/engine.ts` (23 personas, 12+1 LLMs, 8 OSINT collectors, HTTP 403 gate, 25-call / 12k-token / 48h grant contract). **[M-SYN]** `syndicate/01-05`. **[M-PRS]** `16-Signal-Press-Document-Designer.md` & `src/lib/press/lint.ts`.',
      },
    ],
  };
}
