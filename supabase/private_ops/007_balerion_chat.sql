-- ============================================================================
-- BALERION OWNER CHAT & VOICE PREFERENCES - AIR-GAPPED PRIVATE OPS DB ONLY
-- Target DB: FINANCE_SUPABASE_* (NEVER Public Portfolio DB)
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'voice_reply_mode_enum') THEN
    CREATE TYPE public.voice_reply_mode_enum AS ENUM ('off', 'auto', 'on');
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.chat_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.chat_threads (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel           TEXT NOT NULL DEFAULT 'web' CHECK (channel IN ('web', 'telegram', 'unified')),
  external_chat_id  TEXT,
  title             TEXT NOT NULL DEFAULT 'New Thread',
  active_lane       TEXT NOT NULL DEFAULT 'auto' CHECK (active_lane IN ('auto', 'fast', 'reasoning', 'eu_sovereign', 'ssot_rag', 'career', 'panel')),
  voice_reply_mode  public.voice_reply_mode_enum NOT NULL DEFAULT 'auto',
  archived          BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_channel_updated
  ON public.chat_threads (channel, archived, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_threads_external_chat_id
  ON public.chat_threads (external_chat_id)
  WHERE external_chat_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_chat_threads_updated_at ON public.chat_threads;
CREATE TRIGGER trg_chat_threads_updated_at
  BEFORE UPDATE ON public.chat_threads
  FOR EACH ROW EXECUTE FUNCTION public.chat_set_updated_at();

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id           UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  role                TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant')),
  content             TEXT NOT NULL,
  lane                TEXT,
  provider_id         TEXT,
  model_id            TEXT,
  input_modality      TEXT NOT NULL DEFAULT 'text' CHECK (input_modality IN ('text', 'voice')),
  telegram_update_id  BIGINT UNIQUE,
  panel_meta          JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_created
  ON public.chat_messages (thread_id, created_at ASC);

ALTER TABLE public.chat_threads  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.chat_threads,
  public.chat_messages
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
  public.chat_threads,
  public.chat_messages
TO service_role;

COMMIT;
