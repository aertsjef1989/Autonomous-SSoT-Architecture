# balaerion-app — Project Rules
- **Stack:** Next.js 14 (App Router, TypeScript), Supabase EU (PostgreSQL + pgvector), Vercel (Root Directory: `balaerion-app`).
- **Security:** Never expose API keys, `TELEGRAM_BOT_TOKEN`, `OWNER_ACCESS_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` to the client. Client responses may only include boolean configured flags (`Boolean(process.env[KEY])`) and sanitized telemetry.
- **Database:** Every Supabase table must have `ENABLE ROW LEVEL SECURITY` with zero public policies (server-side service role access only).
- **Resilience:** Any unset external API key, Supabase credential, or Telegram variable must silently no-op or degrade cleanly to Replay/Fallback mode without crashing any route or UI.
- **No Polling:** Never add background intervals that burn free-tier API quotas; trigger external probes only on manual click or initial `/admin` load.
