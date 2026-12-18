# Career & Job Intelligence OS — Sheets, Supabase, Vercel & Balerion Blueprint

**Architecture Pattern:** Pattern B Parity (Air-Gapped Private Ops Supabase + Google Sheets Two-Way Fallback -> Single Vercel Next.js App inside `balaerion-app` + Balerion Multi-LLM Omniroute + Telegram Copilot + Zero-Expiry Gmail Bridge)
**Theme Parity:** Carbon & Acid Mint (`#0D0F0E` / `#171A18` / `#34D399` / `#F59E0B`) — identical to `financw_application/lisbon-finance-os-v2`.

- **Fallback Backbone:** Google Sheets (`Job Application Tracker` Sheet1 + `Archive_Nov2026`)
- **Bridges:** `apps-script/gmail-career-bridge.gs` (1h zero-expiry Gmail scanner) + `apps-script/sheets-career-sync.gs` (onChange + 15m sync)
- **Private Ops DB:** Supabase EU (`FINANCE_SUPABASE_*` shared with Pillar 4) — 6 `career_*` tables, 4 `SECURITY INVOKER` views, zero public/anon RLS, private PDF-only `career-cvs` bucket
- **Sourcing & Balerion:** 8 zero-key ATS APIs (115+ seed -> 500+ via Serper dorks), 9 job APIs, 5-tier JD waterfall, 3 Zod-enforced LLM lanes (`career:triage`, `career:cv_tailor`, `career:gmail_scan`)
