# Security & EU Regulatory Alignment

**Posture:** `NIS2-Aligned (Art. 21 Baseline) / Enterprise Readiness` · **Scope:** Cross-Pillar Compliance-as-Code Baseline

> **Engineering Scope Notice (Not Legal Advice):** This page maps technical controls implemented in this repository and documented architectural reference patterns against applicable EU and Portuguese security, privacy, AI transparency, and data portability frameworks. It represents an **NIS2-Aligned (Art. 21 Baseline) / Enterprise Readiness** engineering baseline and never constitutes formal certification, statutory entity registration, or legal advice. Every control is tagged below as **Implemented** or **Reference Pattern**.

---

## 1. Pillar-by-Pillar EU Regulatory Mapping

### 1.1 Pillar I (`Autonomous-SSoT-Architecture` / HonKit & Governance Architecture)

**Primary Anchor:** **NIS2 Directive Art. 21(2)(a) & (f)** (Risk analysis, information-system security policies, and policies/procedures to assess cybersecurity risk-management effectiveness).

* **Git Change Control & Auditability (`Implemented`):** All architecture specifications, ADRs, scripts, and runtime source files live under signed Git version control with pull-request review workflows and `.github/CODEOWNERS` enforcement covering `.github/`, `SECURITY.md`, and this alignment baseline.
* **Automated Pre- & Post-Build Assurance (`Implemented`):** Every push to `main` and every pull request runs deterministic repository gates via SHA-pinned GitHub Actions: `scripts/leak_gate.py` (salted denylist and secret-pattern scanner across source, OOXML files, and compiled `_book/` output), `scripts/facts_check.py` (cross-file canonical integrity), `scripts/link_check.py`, `scripts/head_meta_check.py`, and Trivy filesystem scanning (`vuln,secret,misconfig` at `HIGH,CRITICAL` with `exit-code: '1'`) paired with 90-day CycloneDX SBOM retention and weekly 7-day-cooldown Dependabot updates.
* **Standardized SSoT Governance Model (`Reference Pattern`):** The `100-seat`, `40-market` operational governance specification models `6` operating roles (`AGT`..`ADM`), `5` internal container tiers (`I-0` to `I-4`), `10 automated controls` (`SC-001`..`SC-005`, `DT-001`..`DT-005`) plus `HB-001` external heartbeat monitoring, `29` taxonomy fault classes (`F-001`..`F-029`), and an append-only `T10` audit log ([05-Self-Healing-Loop-and-Fault-Taxonomy.md](05-Self-Healing-Loop-and-Fault-Taxonomy.md), [07-Role-Based-Access-Matrix.md](07-Role-Based-Access-Matrix.md), [08-Security-and-Compliance.md](08-Security-and-Compliance.md)).

### 1.2 Pillar II (`Balaerion & ProspectHub` / Stateless AI Gateway & EU VPS Reference Topology)

**Primary Anchors:** **NIS2 Art. 21(2)(c), (e), (h)** (Business continuity, secure acquisition/development and vulnerability handling, and cryptography), **GDPR** (`Regulation (EU) 2016/679`), **EU AI Act Art. 50** (`Regulation (EU) 2024/1689`), and **EU Data Act** (`Regulation (EU) 2023/2854`).

* **Failover Continuity & Graceful Degradation (`Implemented`):** Router failover isolates `lane: eu` (`mistral`, `codestral`, `ovhcloud-eu`) from `lane: general` with zero cross-lane spillover (`HTTP 403` on lane mismatches). Upstream `HTTP 429`, `5xx`, or `12,000 ms` timeouts degrade cleanly to remaining same-lane providers or deterministic Replay Mode without crashing UI or API routes ([balaerion/02-Hosting-and-Failover-Topology.md](balaerion/02-Hosting-and-Failover-Topology.md)).
* **Cryptography & Pre-Dispatch PII Firewall (`Implemented`):** Single-use reviewer grants (`BLR-...`) store `16-byte` random salts and `HMAC-SHA256` digests (`GRANT_CODE_PEPPER`), travel strictly via URL hash fragments (`#code=`), issue signed `HttpOnly` cookies, enforce `SELECT ... FOR UPDATE` atomic weighted-token budgets, and run `enforcePreDispatchGate` before any upstream socket opens to block raw EU VAT/KBO numbers, IBANs, phone numbers, and non-`.example` emails (`HTTP 403` at `0` tokens) ([balaerion/03-Security-and-GDPR-Routing-Lane.md](balaerion/03-Security-and-GDPR-Routing-Lane.md)).
* **GDPR EU-Sovereign Routing & Data Minimization (`Implemented`):** Default classification locks inference to EU endpoints, `scrubPersonalIdentifiers()` strips personal emails and phones before OSINT snippets enter prompt context, zero raw prompts or visitor emails persist in PostgreSQL tables, and hourly `pg_cron` jobs purge expired rate-limit hashes (`HMAC-SHA256(pepper || UTC_DATE, ip)`), ALTCHA replay nonces, and stale grant rows.
* **Dedicated EU Bare-Metal / VPS Lift-and-Shift (`Reference Pattern`):** For production enterprise workloads processing real customer records, deploy the stateless Next.js gateway alongside self-hosted PostgreSQL 16 + `pgvector` on EU-based dedicated infrastructure (such as Hetzner EU Falkenstein/Nuremberg, OVHcloud, or customer EU VPC) bound by executed GDPR Art. 28 Data Processing Agreements and zero-data-retention (`ZDR`) inference contracts ([balaerion/02-Hosting-and-Failover-Topology.md](balaerion/02-Hosting-and-Failover-Topology.md)).
* **EU AI Act Art. 50 Transparency (`Implemented`):** API and UI responses carry explicit machine-generated provenance metadata (`providerId`, `model`, `lane`, `[REPLAY]` markers, grounded `[DOC_ID]` citations, and deterministic `unconfirmable` outputs for missing OSINT signals), alongside mandatory human review and blocking pre-export lint before generating Signal Studio or Signal Press outputs.
* **EU Data Act Portability & Zero-Egress Readiness (`Implemented`):** Relational and vector schemas use open standard PostgreSQL 16 + `pgvector` DDL (`supabase/schema.sql`) without proprietary ORM lock-in, isolate model routing in a single typed file (`registry.ts`) for rapid switching, and compile deliverables locally into open offline `.docx`, Markdown, JSON, CSV, and standalone HTML formats.

### 1.3 Pillar III (`Syndicate Matchday AI` / Next.js 14 Serverless Edge Compute & Supabase EU)

**Primary Anchors:** **NIS2 Art. 21(2)(b), (i), (j)** (Incident handling, access control and asset hygiene, and strong authentication), **GDPR** (`Regulation (EU) 2016/679`), and **Portuguese National Law (`Lei n.º 58/2019` & `Lei n.º 41/2004`)**.

* **Database RLS, Access Control & Strong Authentication (`Implemented`):** Every PostgreSQL table across Syndicate (`syndicate_fixtures`, `syndicate_slips`, `syndicate_votes`, `syndicate_pool_ledger`), grants, SSoT vectors, and telemetry enables `ENABLE ROW LEVEL SECURITY` with zero public `anon` or `authenticated` policies. Only server-side route handlers hold `SUPABASE_SERVICE_ROLE_KEY`, guarded by cryptographic Owner (`OWNER_ACCESS_SECRET`) and Single-Use Grant authentication, strict TLS session cookies (`HttpOnly`, `SameSite`), and `5%` position-size check constraints ([syndicate/01-Mandate-and-System-Architecture.md](syndicate/01-Mandate-and-System-Architecture.md)).
* **Incident Handling & Ledger Auditability (`Implemented`):** Quota throttling (`429`), authentication failures (`401`/`402`/`403`), and daily token/email circuit thresholds write structured telemetry (`provider_rate_limit_telemetry`) and deduplicated Telegram operational alerts (`alert_dispatch_log`). Financial-style virtual unit accounting uses an append-only `NUMERIC(18,6)` hash-chained ledger (`syndicate_pool_ledger` with `row_hash CHAR(64)` and `REVOKE UPDATE, DELETE` trigger enforcement) alongside `T-15m` pre-kickoff mutation locks ([syndicate/04-Unit-Share-NAV-Ledger-and-Operations.md](syndicate/04-Unit-Share-NAV-Ledger-and-Operations.md)).
* **GDPR, EU Pinning & Portuguese ePrivacy Alignment (`Implemented` + `Reference Pattern`):**
  * `Implemented`: Supabase EU region pinning, daily-rotating salted IP rate-limit hashes (`Lei n.º 58/2019` / GDPR data minimization), and zero passive cookies or third-party tracking scripts on browse, Replay Mode, or offline Signal editors (strictly necessary `HttpOnly` grant cookie issued solely upon explicit redemption click under `Lei n.º 41/2004` / ePrivacy Art. 5(3)).
  * `Reference Pattern`: Prior explicit opt-in consent gate blocking any future optional telemetry or analytics cookies before user authorization.
* **Explicit Non-Regulated Scope Disclaimer (`Implemented`):** Syndicate Matchday AI is strictly a **private friends' quantitative football analytics tool and recreational tipgame** built on deterministic Poisson / Dixon-Coles / Shin probability models, synthetic club rosters, read-only public fixture feeds, and non-monetary **virtual units (`VU`)**. It accepts, holds, or transfers zero fiat currency, deposits, payments, or real-money wagers, and is **not** a regulated payment institution under **PSD2 / PSD3-PSR** nor a licensed online betting or gaming operator under Portugal's **SRIJ** (*Serviço de Regulação e Inspeção de Jogos*, `Decreto-Lei n.º 66/2015`).

---

## 2. Cross-Pillar Control & CI/CD Summary Matrix

| Control Domain | EU Regulatory Anchor | Status | Repository Artifact / Verification |
| :--- | :--- | :--- | :--- |
| Change governance, leak checks & canonical facts CI | NIS2 Art. 21(2)(a), (f) | **Implemented** | `.github/CODEOWNERS`, `scripts/leak_gate.py`, `scripts/facts_check.py`, `scripts/link_check.py` |
| SHA-pinned CI vulnerability, secret & misconfig gate + SBOM | NIS2 Art. 21(2)(e), (f) | **Implemented** | `.github/workflows/deploy.yml` (`trivy-action` v0.36.0 / Trivy v0.77.0 SARIF + 90d CycloneDX SBOM) |
| Weekly supply-chain dependency updates (7-day cooldown) | NIS2 Art. 21(2)(d), (e) | **Implemented** | `.github/dependabot.yml` (`npm` root + `balaerion-app`, `github-actions`) |
| Coordinated Vulnerability Disclosure (CVD) process | NIS2 Art. 21(2)(e) | **Implemented** | [Root SECURITY.md](https://github.com/aertsjef1989/Autonomous-SSoT-Architecture/blob/main/SECURITY.md) |
| Lane-locked EU failover, pre-dispatch PII gate & salted HMAC grants | NIS2 Art. 21(2)(c), (h), GDPR Art. 5/25/32 | **Implemented** | `lane-guard.ts`, `grants-crypto.ts`, `router.ts`, `scripts/verify_p4_grants.mjs` |
| AI provenance metadata, Replay labeling & human review gates | EU AI Act Art. 50 | **Implemented** | `/api/chat`, `ssot` `[DOC_ID]` citations, Signal Studio/Press blocking pre-export lint |
| Standard PostgreSQL 16 + `pgvector` DDL & offline open exports | EU Data Act (Reg. 2023/2854) | **Implemented** | `supabase/schema.sql`, `registry.ts`, offline `.docx`/Markdown/JSON/HTML compilers |
| RLS zero-policy isolation, quota alerting & append-only ledger | NIS2 Art. 21(2)(b), (i), (j) | **Implemented** | `supabase/schema.sql`, `src/lib/alerts/telegram.ts`, `syndicate_pool_ledger` |
| Dedicated EU VPS (Hetzner/VPC) hosting & prior opt-in cookie banner | GDPR Art. 28 ZDR, PT `Lei 41/2004` | **Reference Pattern** | [balaerion/02-Hosting-and-Failover-Topology.md](balaerion/02-Hosting-and-Failover-Topology.md) & Section 1.3 above |

---

## 3. Explicit Out-of-Scope Items

To keep architectural claims accurate and verifiable, the following statutory regimes and external certifications are **explicitly out of scope** for this portfolio repository:

* **NIS2 Art. 20 & Portuguese `Decreto-Lei n.º 125/2025` Entity Governance:** Management-body statutory training/liability, formal organizational risk sign-off, **CNCS `MyCiber`** portal registration, and statutory 24h/72h/1-month CSIRT incident notifications apply to designated essential/important legal entities and are outside repository scope.
* **EU Cyber Resilience Act (`Regulation (EU) 2024/2847`):** Commercial **CRA CE marking**, formal EU Declarations of Conformity, and Notified Body conformity assessments for products placed on the EU market with digital elements.
* **Third-Party Accredited Security Audits:** Accredited **ISO/IEC 27001**, **ENISA / CCB CyberFundamentals (`CyFun`)**, or **SOC 2 Type II** external audit certificates.
* **Financial & Gaming Regulatory Licensing:** **PSD2 / PSD3-PSR** payment licensing and **SRIJ** (`Decreto-Lei n.º 66/2015`) gambling operator licensing (excluded structurally because Syndicate processes zero fiat money and zero real-money wagers).
