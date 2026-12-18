-- ============================================================================
-- CAREER & JOB INTELLIGENCE OS v1 - SUPABASE SCHEMA, COMPUTED VIEWS & RLS
-- Pattern B: Google Sheets Fallback Backbone <-> Air-Gapped Private Ops DB
-- Target DB: FINANCE_SUPABASE_* (EU Frankfurt/Ireland) - NEVER Public DB
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.career_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.career_watchlist (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company           TEXT NOT NULL,
  ats_provider      TEXT NOT NULL CHECK (ats_provider IN ('greenhouse','lever','ashby','workable','smartrecruiters','recruitee','personio','teamtailor')),
  ats_slug          TEXT NOT NULL CHECK (ats_slug ~ '^[a-z0-9][a-z0-9_-]{0,62}$'),
  segment           TEXT NOT NULL CHECK (segment IN ('lisbon_hub','benelux_dutch','remote_emea_gtm','remote_emea_ai_ops','auto_discovered')),
  priority          SMALLINT NOT NULL DEFAULT 1 CHECK (priority IN (1, 2)),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','needs_reverify')),
  discovered_via    TEXT NOT NULL DEFAULT 'seed',
  consecutive_404s  SMALLINT NOT NULL DEFAULT 0 CHECK (consecutive_404s >= 0),
  last_polled_at    TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_career_watchlist_provider_slug UNIQUE (ats_provider, ats_slug)
);

CREATE INDEX IF NOT EXISTS idx_career_watchlist_poll
  ON public.career_watchlist (status, priority, last_polled_at ASC NULLS FIRST);

DROP TRIGGER IF EXISTS trg_career_watchlist_updated_at ON public.career_watchlist;
CREATE TRIGGER trg_career_watchlist_updated_at
  BEFORE UPDATE ON public.career_watchlist
  FOR EACH ROW EXECUTE FUNCTION public.career_set_updated_at();

CREATE TABLE IF NOT EXISTS public.career_jobs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  watchlist_id          UUID REFERENCES public.career_watchlist(id) ON DELETE SET NULL,
  dedupe_hash           TEXT NOT NULL UNIQUE,
  external_job_id       TEXT,
  company               TEXT NOT NULL,
  title                 TEXT NOT NULL,
  normalized_title      TEXT NOT NULL,
  location              TEXT NOT NULL,
  work_mode             TEXT NOT NULL DEFAULT 'unknown' CHECK (work_mode IN ('remote_emea','lisbon_hybrid','lisbon_onsite','remote_global','unknown')),
  source_type           TEXT NOT NULL CHECK (source_type IN ('ats_direct','jsearch','adzuna','jooble','arbeitnow','remotive','jobicy','himalayas','serper_dork','themuse','manual','bookmarklet_clip')),
  source_ats            TEXT,
  apply_url             TEXT NOT NULL CHECK (apply_url ~ '^https://'),
  jd_raw                TEXT,
  jd_extraction_tier    TEXT CHECK (jd_extraction_tier IN ('ats_json','jina','crawl4ai','firecrawl','tavily','snippet_only')),
  published_at          TIMESTAMPTZ,
  track                 TEXT NOT NULL CHECK (track IN ('Track A','Track B')),
  has_benelux_bonus     BOOLEAN NOT NULL DEFAULT false,
  fit_score             SMALLINT CHECK (fit_score BETWEEN 0 AND 100),
  triage_status         TEXT NOT NULL DEFAULT 'pending' CHECK (triage_status IN ('pending','scored','cv_ready','skipped','archived')),
  triage_model          TEXT,
  triage_json           JSONB NOT NULL DEFAULT '{}'::jsonb,
  telegram_notified_at  TIMESTAMPTZ,
  telegram_message_id   BIGINT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_career_jobs_watchlist_id ON public.career_jobs (watchlist_id);
CREATE INDEX IF NOT EXISTS idx_career_jobs_triage_queue ON public.career_jobs (triage_status, fit_score DESC NULLS LAST, published_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_career_jobs_unnotified_high_fit ON public.career_jobs (fit_score DESC, published_at DESC) WHERE telegram_notified_at IS NULL AND triage_status IN ('scored','cv_ready');
CREATE INDEX IF NOT EXISTS idx_career_jobs_triage_json_gin ON public.career_jobs USING GIN (triage_json jsonb_path_ops);

DROP TRIGGER IF EXISTS trg_career_jobs_updated_at ON public.career_jobs;
CREATE TRIGGER trg_career_jobs_updated_at
  BEFORE UPDATE ON public.career_jobs
  FOR EACH ROW EXECUTE FUNCTION public.career_set_updated_at();

CREATE TABLE IF NOT EXISTS public.career_cv_versions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id            UUID NOT NULL REFERENCES public.career_jobs(id) ON DELETE CASCADE,
  version_number    SMALLINT NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  archetype_id      TEXT NOT NULL CHECK (archetype_id IN ('track_a_revops_gtm','track_b1_technical_csm','track_b2_onboarding_support')),
  tailored_json     JSONB NOT NULL,
  honest_gaps_note  TEXT,
  storage_path      TEXT NOT NULL,
  sha256_pdf        TEXT,
  llm_provider      TEXT,
  llm_model         TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_career_cv_job_version UNIQUE (job_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_career_cv_versions_job_id ON public.career_cv_versions (job_id, version_number DESC);

CREATE TABLE IF NOT EXISTS public.career_applications (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id                   UUID UNIQUE REFERENCES public.career_jobs(id) ON DELETE SET NULL,
  active_cv_id             UUID REFERENCES public.career_cv_versions(id) ON DELETE SET NULL,
  company                  TEXT NOT NULL,
  company_domain           TEXT,
  title                    TEXT NOT NULL,
  track                    TEXT NOT NULL CHECK (track IN ('Track A','Track B')),
  status                   TEXT NOT NULL DEFAULT 'to_apply' CHECK (status IN ('to_apply','applied','assessment','interviewing','offer','rejected','withdrawn','unavailable')),
  applied_at               TIMESTAMPTZ,
  last_status_change_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  hiring_manager_name      TEXT,
  hiring_manager_linkedin  TEXT,
  hiring_manager_dm_draft  TEXT,
  sheet_row_index          INTEGER CHECK (sheet_row_index IS NULL OR sheet_row_index > 0),
  last_sheet_sync_at       TIMESTAMPTZ,
  last_gmail_sync_at       TIMESTAMPTZ,
  notes                    TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_career_apps_status ON public.career_applications (status, last_status_change_at DESC);
CREATE INDEX IF NOT EXISTS idx_career_apps_active_cv_id ON public.career_applications (active_cv_id);
CREATE INDEX IF NOT EXISTS idx_career_apps_company_domain ON public.career_applications (lower(company_domain)) WHERE status IN ('applied','assessment','interviewing');

DROP TRIGGER IF EXISTS trg_career_apps_updated_at ON public.career_applications;
CREATE TRIGGER trg_career_apps_updated_at
  BEFORE UPDATE ON public.career_applications
  FOR EACH ROW EXECUTE FUNCTION public.career_set_updated_at();

CREATE TABLE IF NOT EXISTS public.career_gmail_events (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id       UUID REFERENCES public.career_applications(id) ON DELETE SET NULL,
  gmail_message_id     TEXT NOT NULL UNIQUE,
  gmail_thread_id      TEXT,
  sender_domain        TEXT NOT NULL,
  subject_redacted     TEXT NOT NULL,
  snippet_plain        TEXT NOT NULL,
  received_at          TIMESTAMPTZ NOT NULL,
  classification       TEXT NOT NULL CHECK (classification IN ('rejection','interview','assessment','ack','ignore')),
  confidence           NUMERIC(4, 3) CHECK (confidence BETWEEN 0 AND 1),
  llm_model            TEXT,
  status_applied       BOOLEAN NOT NULL DEFAULT false,
  telegram_alerted_at  TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_career_gmail_app_id ON public.career_gmail_events (application_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_career_gmail_received_at ON public.career_gmail_events (received_at DESC);

CREATE TABLE IF NOT EXISTS public.career_pipeline_runs (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_type                  TEXT NOT NULL CHECK (run_type IN ('daily_cron','manual_sync','gmail_webhook','sheet_fallback_sync')),
  status                    TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','partial','failed')),
  companies_polled          INTEGER NOT NULL DEFAULT 0,
  jobs_fetched              INTEGER NOT NULL DEFAULT 0,
  jobs_prefiltered          INTEGER NOT NULL DEFAULT 0,
  jobs_scored               INTEGER NOT NULL DEFAULT 0,
  cvs_generated             INTEGER NOT NULL DEFAULT 0,
  new_watchlist_discovered  INTEGER NOT NULL DEFAULT 0,
  error_summary             TEXT,
  started_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at               TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_career_runs_started_at ON public.career_pipeline_runs (started_at DESC);

CREATE OR REPLACE VIEW public.v_career_pipeline_summary
WITH (security_invoker = true) AS
SELECT
  COUNT(*) FILTER (WHERE status = 'to_apply')      AS to_apply_count,
  COUNT(*) FILTER (WHERE status = 'applied')       AS applied_count,
  COUNT(*) FILTER (WHERE status = 'assessment')    AS assessment_count,
  COUNT(*) FILTER (WHERE status = 'interviewing')  AS interviewing_count,
  COUNT(*) FILTER (WHERE status = 'offer')         AS offer_count,
  COUNT(*) FILTER (WHERE status = 'rejected')      AS rejected_count,
  COUNT(*) FILTER (WHERE track = 'Track A')        AS track_a_count,
  COUNT(*) FILTER (WHERE track = 'Track B')        AS track_b_count,
  MAX(last_gmail_sync_at)                          AS last_gmail_sync_at,
  MAX(last_sheet_sync_at)                          AS last_sheet_sync_at
FROM public.career_applications;

CREATE OR REPLACE VIEW public.v_career_fresh_queue
WITH (security_invoker = true) AS
SELECT
  j.id, j.company, j.title, j.location, j.work_mode, j.track, j.has_benelux_bonus,
  j.fit_score, j.source_type, j.source_ats, j.apply_url, j.published_at,
  CASE
    WHEN j.published_at >= now() - interval '48 hours' THEN 'HOT_48H'
    WHEN j.published_at >= now() - interval '7 days'   THEN 'GREEN_FRESH'
    WHEN j.published_at >= now() - interval '21 days'  THEN 'AMBER_ACTIVE'
    ELSE 'RED_STALE'
  END AS freshness_rag,
  j.triage_status,
  cv.id AS latest_cv_id,
  cv.storage_path AS latest_cv_path,
  cv.honest_gaps_note
FROM public.career_jobs j
LEFT JOIN LATERAL (
  SELECT id, storage_path, honest_gaps_note
  FROM public.career_cv_versions c
  WHERE c.job_id = j.id
  ORDER BY c.version_number DESC
  LIMIT 1
) cv ON true
WHERE j.triage_status IN ('scored', 'cv_ready')
  AND j.fit_score >= 80;

CREATE OR REPLACE VIEW public.v_career_track_funnel
WITH (security_invoker = true) AS
SELECT
  track,
  COUNT(*) AS total_apps,
  COUNT(*) FILTER (WHERE status = 'applied') AS waiting_reply,
  COUNT(*) FILTER (WHERE status IN ('assessment', 'interviewing', 'offer')) AS active_traction,
  COUNT(*) FILTER (WHERE status = 'rejected') AS rejected_count,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE status IN ('assessment', 'interviewing', 'offer'))
    / NULLIF(COUNT(*) FILTER (WHERE status <> 'to_apply'), 0),
    1
  ) AS response_rate_pct
FROM public.career_applications
GROUP BY track;

CREATE OR REPLACE VIEW public.v_career_sync_health
WITH (security_invoker = true) AS
SELECT
  (SELECT count(*) FROM public.career_watchlist WHERE status = 'active') AS active_watchlist_count,
  (SELECT count(*) FROM public.career_watchlist WHERE status = 'needs_reverify') AS broken_watchlist_count,
  (SELECT max(finished_at) FROM public.career_pipeline_runs WHERE run_type = 'daily_cron' AND status = 'completed') AS last_daily_hunt_at,
  (SELECT max(finished_at) FROM public.career_pipeline_runs WHERE run_type = 'gmail_webhook' AND status = 'completed') AS last_gmail_webhook_at,
  (SELECT max(finished_at) FROM public.career_pipeline_runs WHERE run_type = 'sheet_fallback_sync' AND status = 'completed') AS last_sheet_sync_at;

ALTER TABLE public.career_watchlist     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_jobs          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_cv_versions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_applications  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_gmail_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.career_pipeline_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.career_watchlist, public.career_jobs, public.career_cv_versions,
  public.career_applications, public.career_gmail_events, public.career_pipeline_runs,
  public.v_career_pipeline_summary, public.v_career_fresh_queue,
  public.v_career_track_funnel, public.v_career_sync_health
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
  public.career_watchlist, public.career_jobs, public.career_cv_versions,
  public.career_applications, public.career_gmail_events, public.career_pipeline_runs
TO service_role;

GRANT SELECT ON TABLE
  public.v_career_pipeline_summary, public.v_career_fresh_queue,
  public.v_career_track_funnel, public.v_career_sync_health
TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('career-cvs', 'career-cvs', false, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

COMMIT;
