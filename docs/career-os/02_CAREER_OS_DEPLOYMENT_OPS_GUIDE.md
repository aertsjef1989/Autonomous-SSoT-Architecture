# Career & Job Intelligence OS — Extensive Deployment, Operations & Maintenance Guide

1. Run `supabase/migrations/005_career_os.sql` and `006_seed_active_apps.sql` in Air-Gapped Private Ops Supabase (`FINANCE_SUPABASE_*`).
2. Share `Job Application Tracker` (Editor) with `GOOGLE_SERVICE_ACCOUNT_EMAIL`.
3. Fill `.env.local` from private Google Doc `Master API Keys, OSINT & Live Deployment Setup Guide V3` and bulk-import to Vercel.
4. Register Telegram webhook (`/api/career/telegram-webhook`) with `TELEGRAM_WEBHOOK_SECRET`.
5. Deploy `apps-script/gmail-career-bridge.gs` (hourly) and `apps-script/sheets-career-sync.gs` (onChange + 15m).
