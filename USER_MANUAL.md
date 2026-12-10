# Operator & Reviewer User Manual

This manual is the field guide for reviewers, interviewers, and workspace operators exploring the **Systems Design Portfolio Architecture** across both the static documentation book and the live interactive Next.js workspace (`/manual`). It explains how access tiers protect shared free-tier quotas, how to operate every module end to end, and how content flows cleanly from grounded knowledge or intelligence into Signal Studio slides and Signal Press A4 documents.

---

## 1. Two Documentation & Runtime Surfaces

| Surface | Best For | Where to Start |
| :--- | :--- | :--- |
| **Static Portfolio Book** | Deep architecture reference, fault taxonomy, schema design, ADRs, and offline interactive sandboxes | [README.md](README.md) · [ARCHITECTURE_FLOW.md](ARCHITECTURE_FLOW.md) · [12-Architecture-Decision-Records.md](12-Architecture-Decision-Records.md) |
| **Offline Browser Demos** | Zero-setup walkthrough of SSoT, Balaerion, Syndicate, and Signal Press offline A4 exporter | [demo/index.html](demo/index.html) · [balaerion/demo/index.html](balaerion/demo/index.html) · [syndicate/demo/index.html](syndicate/demo/index.html) · [signal/press/index.html](signal/press/index.html) |
| **Live Interactive Workspace** | Real database queries (pgvector), 23 live AI personas, passive OSINT enrichment, Syndicate EV lab, and `/manual` in-app guide | Open the unlisted workspace `/manual` route or redeem a single-use grant at `/redeem` |

---

## 2. Workspace Access Tiers: Replay Mode, Single-Use Grants & Owner Controls

Every external API and LLM provider runs under strict quota protection without background polling timers. Three access modes govern what a session can run:

| Mode | Who Uses It | How to Enter | Capabilities & Guardrails |
| :--- | :--- | :--- | :--- |
| **Replay Mode** | Public visitors & unauthenticated browsers | Automatic on visit (zero login, zero pre-redeem cookies) | Full navigation across `/`, `/manual`, `/ssot`, `/balaerion`, `/syndicate`, `/studio`, `/press`, and `/privacy`. Deterministic fixture responses, offline A4/slide export, zero burn on shared LLM quotas. |
| **Single-Use Grant** | Hiring managers, architecture reviewers & interviewers | Open `/redeem#code=...` or enter the manual code on `/redeem` | Exchanges a single-use code (stored only in URL fragment prior to submit) for a signed `HttpOnly` session cookie scoped to live AI, grounded vector search, OSINT enrichment, and Syndicate runs within an explicit call and weighted token budget (`250,000` weighted tokens/day global circuit; `3`/hr per-IP grant throttle; `20`/day `GRANT_DAILY_EMAIL_CAP`). |
| **Owner Mode** | Portfolio maintainer | Unlock `/admin` with `OWNER_ACCESS_SECRET` | Unlocks full SSoT corpus upload (`265` Drive playbooks), Google Drive sync triggers, single-use grant minting ("Copy Invite + User Manual Packet"), and the **Rate Limits, Quotas & Alerts** console with manual probes and Telegram alerting. |

> **Confidentiality rule:** During Reviewer or Replay testing, submit only synthetic or anonymized prompts. Never paste real employer data, personal data, or proprietary customer records into live AI fields.

---

## 3. 5-Minute Guided Tour (Recommended Interview Walkthrough)

1. **Read the Ground Rules (`/manual` or this page):** Confirm whether the top badge shows `REPLAY MODE` or `GRANT ACTIVE`. If you received an invite email or packet, click the `/redeem#code=...` fragment link once.
2. **Test the Autonomous SSoT Wiki (`/ssot`):** Run `/ask cross-border verification gates` or `/policy GDPR retention`. Inspect inline `[DOC_ID]` citations, `REVIEW_DUE` (> 90-day staleness) flags, and Health Score v2 (`Healthy >= 80`, `Needs Review < 80`, Day 15-30 stepped score `72`). Click **Send to Signal Press** or **Open in Signal Studio** to carry the answer directly into an artifact.
3. **Run Balaerion AI + OSINT (`/balaerion`):** Toggle **Mode A (7 Utility Personas)** for everyday synthesis or **Mode B (16 ProspectHub Specialists)** for account strategy, compliance review, and localization briefs. Run a domain target through the **8 Passive OSINT Collectors** to inspect real DNS/RDAP/TLS/header signals (or clean replay fixtures when unconfigured).
4. **Model Probability in Syndicate (`/syndicate`):** Compare Poisson / Dixon-Coles win-draw-loss fair odds against bookmaker lines, review Brier calibration & Kelly / EV fractions, and invoke standalone LLM critique before handing the scenario summary over to Signal Studio or Signal Press.
5. **Compile & Preflight Deliverables (`/studio` & `/press`):** Switch freely between **Signal Studio** (16:9 deck builder) and **Signal Press** (A4 document designer), drop in any of the **70 hero vector devices**, run blocking pre-export lint, and export crisp A4 PDF, `.docx`, Google Docs markup, or Email HTML.

---

## 4. Pillar 1: SSoT Conversational Bot & Command Reference (`/ssot`)

The SSoT engine grounds answers across **265 deduplicated playbooks** partitioned into `GLOBAL`, `NL`, `BE`, and `FR` market containers over three core Supabase tables (`T1`, `T2`, `T3`), six operating roles (`AGT`..`ADM`) across five internal tiers (`I-0`..`I-4`), **29 failure modes** (`F-001`..`F-029`), and **10 self-healing controls** (`SC-001`..`SC-005` scheduled scanners, `DT-001`..`DT-005` event detectors) plus the `HB-001` heartbeat watchdog.

### Core Workspace Utilities (7 Commands)

| Command | Group | Action & Output |
| :--- | :--- | :--- |
| `/find <query>` | Core 1/7 | Top 3 grounded playbooks with inline `[DOC_ID]` citations and `REVIEW_DUE` staleness alerts. |
| `/find-faceted <facets>` | Core 2/7 | Multi-facet filtering across market (`GLOBAL`/`NL`/`BE`/`FR`), category, and vertical. |
| `/my-pages` | Core 3/7 | Lists documents in your active market container with verification timestamps. |
| `/health <DOC_ID>` | Core 4/7 | Returns stepped Health Score v2 (`Healthy >= 80`, Day 15-30 = `72`, `Needs Review < 80`). |
| `/gap <topic>` | Core 5/7 | Surfaces missing coverage or stale sections for Gap Tracker (`T3`). |
| `/review <DOC_ID>` | Core 6/7 | Guides a view-only agent (`AGT`) self-review write safely through the Bot proxy. |
| `/admin-faults` | Core 7/7 | Summarizes governance faults `F-001`..`F-029`, self-healing controls, and `HB-001`. |

### Domain SSoT Extensions (7 Commands)

| Command | Group | Action & Output |
| :--- | :--- | :--- |
| `/admin-users` | Domain 1/7 | Audits permissions across the 6 operating roles (`AGT`..`ADM`) and 5 internal tiers (`I-0`..`I-4`). |
| `/ask <question>` | Domain 2/7 | Synthesizes grounded playbooks with inline `[DOC_ID]` badges and an executive summary. |
| `/check <scenario>` | Domain 3/7 | Audits a workflow or compliance scenario for `PASS` vs. `FAIL` gating rules before execution. |
| `/policy <topic>` | Domain 4/7 | Returns `Open`, `Gated`, or `Prohibited` regulatory verdict citing grounded `[DOC_ID]` sources. |
| `/market <CC>` | Domain 5/7 | Explains localized market rules (NL province scope, BE bilingual split, FR CNIL symmetry). |
| `/vertical <industry>` | Domain 6/7 | Summarizes industry vertical playbook rules, feed specifications, and creative limits. |
| `/reconcile` | Domain 7/7 | Inspects async publish divergence and container ACL parity (`SC-003` / `SC-004`). |

---

## 5. Pillar 2: Balaerion AI Engine & OSINT Intelligence Hub (`/balaerion`)

Balaerion separates everyday drafting from domain-specialized commercial execution across **23 personas** and routes inference across **12 free-tier LLM providers** (**5 EU Sovereign lanes** plus **7 General & Embeddings lanes**):

- **Mode A (7 Everyday Utility Personas):** Fast Executive Summarizer, Structured Spec Writer, Root-Cause Debugger, Objection Roleplay Coach, Localization Editor, Data Table Architect, and Concise Brief Distiller.
- **Mode B (16 ProspectHub Specialists):** Vertical Account Strategist, Regional Compliance Advisor (`NL`/`BE`/`FR`), Technical Solutions Architect, ROI & Business Case Modeler, Executive Sponsor Brief Writer, Procurement & Legal Navigator, Objection Counter-Playbook Designer, Onboarding Readiness Lead, Expansion & Cross-Sell Analyst, Competitive Battlecard Author, Executive QBR Architect, Renewal Risk Diagnostician, Channel Partner Enabler, Discovery Call Debriefer, Pilot Success Criteria Planner, and Launch Readiness Coordinator.
- **8 Passive OSINT Collectors:**
  1. `RDAP / WHOIS` registration & registrar telemetry
  2. `DNS MX / TXT / SPF / DMARC` mail & verification hygiene
  3. `TLS / Certificate Transparency` issuer & SAN coverage
  4. `HTTP Header & Tech Fingerprint` edge/CSP/framework signals
  5. `robots.txt & sitemap.xml` indexable surface structure
  6. `urlscan.io` sandbox DOM & network snapshot
  7. `Hacker News` Algolia community & release chatter
  8. `SEC EDGAR` public filing & entity metadata lookup

Every external collector degrades silently to deterministic replay fixtures if an API key is unset or unreachable.

---

## 6. Pillar 3 & Signal Suite (`/syndicate`, `/studio`, `/press`)

- **Syndicate Decision-Support Workbench (`/syndicate`):** Uses Poisson and Dixon-Coles goal intensity matrices to estimate true implied probabilities, quantify bookmaker overround, track Brier calibration error, calculate conservative Kelly staking sizes, and run an independent Balaerion LLM sanity check before exporting findings downstream.
- **Signal Studio (`/studio`):** 16:9 presentation composer with live slide outline, theme tokens, **70 vector hardware/diagram devices** across 7 categories, AI Assist blocks, and 1-click **Switch to Signal Press** conversion.
- **Signal Press (`/press`):** A4 document designer supporting Executive Summary, Comparison, Timeline, Checklist, Table, Code, Callout, and Vector Device blocks, removable AI Assist drafts, **blocking pre-export lint**, and export to `.docx`, PDF (Light & Dark), Google Docs markup, and clean Email HTML.

---

## 7. Frequently Asked Questions

- **Why am I in Replay Mode even though the app loaded cleanly?** Because live LLM and OSINT API calls require either a redeemed Single-Use Grant cookie (`/redeem`) or an unlocked Owner session (`/admin`). Replay Mode lets you test every UI flow with zero quota burn.
- **Can a grant code be leaked through server logs?** Grants travel in the URL hash fragment (`/redeem#code=...`), which browsers do not transmit on HTTP GET requests, and are immediately scrubbed from `window.location` after parsing.
- **What happens if an external API returns `429` or `401`?** The passive header telemetry logger records remaining request/token quotas in `provider_rate_limit_telemetry`, deduplicates alerts in `alert_dispatch_log`, fires a Telegram alert if configured, and falls back to the next healthy lane or Replay Mode without crashing.

---

## 8. Owner Console Appendix (Sanitized Summary)

Owners authenticating on `/admin` with `OWNER_ACCESS_SECRET` gain four non-public operational workflows (secrets never leave the server; clients receive boolean configured flags only):

1. **Grant Minter & Invite Packet:** Issue custom single-use grants (`callsBudget`, `tokenBudgetWeighted`, `ttlHours`), optionally dispatch via Resend (`GRANT_DAILY_EMAIL_CAP = 20`), or click **Copy Invite + User Manual Packet** to copy the redeem fragment link, code, `/manual` URL, and expiry in one block.
2. **Corpus Bundle Uploader:** Ingest `.dev/ssot-corpus/ssot_corpus_bundle.json` across `14` auto-chunked batches to populate all `265` SSoT playbooks into pgvector.
3. **Google Drive Incremental Sync:** Pull updated SSoT source files into Supabase containers without exposing Drive credentials client-side.
4. **Rate Limits, Quotas & Alerts:** Inspect the daily weighted token circuit (`250,000` default cap), email grant cap (`20`/day), hashed IP throttle count, provider header telemetry across all `12` LLMs + `5` OSINT keys + `football_data` + `the_odds_api` + `resend` + `telegram`, manual on-click quota probes (OpenRouter, urlscan.io, Cloudflare Workers AI), last `10` Telegram alerts, and a **Send Test Quota Alert** trigger.
