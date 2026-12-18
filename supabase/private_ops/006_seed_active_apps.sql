-- ============================================================================
-- CAREER & JOB INTELLIGENCE OS v1 - SEED 7 ACTIVE APPLIED ROLES
-- Run ONLY in Air-Gapped Private Ops Supabase (FINANCE_SUPABASE_*)
-- ============================================================================
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_career_apps_manual_seed
  ON public.career_applications (lower(company), lower(title))
  WHERE job_id IS NULL;

INSERT INTO public.career_applications (company, company_domain, title, track, status, applied_at, sheet_row_index, notes)
VALUES
  ('Talkdesk', 'talkdesk.com', 'Senior Solution Consultant', 'Track A', 'applied', '2026-11-23T12:00:00Z', 15, 'Lisbon (Hybrid) | Fit 90% | Greenhouse 8193682'),
  ('Kardex', 'kardex.com', 'Business Development Manager (m/f/d) AutoStore EMEA', 'Track A', 'applied', '2026-11-23T12:00:00Z', 16, 'Remote EMEA (Home-Office) | Fit 85% | Contact: Bonnie Mo'),
  ('Pleo', 'pleo.io', 'Digital Onboarding Solutions Specialist', 'Track B', 'applied', '2026-11-17T12:00:00Z', 17, 'Lisbon / Remote | Fit 85% | Omnichannel onboarding'),
  ('RoomRaccoon', 'roomraccoon.com', 'Customer Support Consultant', 'Track B', 'applied', '2026-11-16T12:00:00Z', 18, 'Lisbon | Fit 90% | Hospitality SaaS B2B support'),
  ('Pleo', 'pleo.io', 'Digital Onboarding Specialist I', 'Track B', 'applied', '2026-11-16T12:00:00Z', 19, 'Lisbon / Madrid | Fit 80% | Self-onboarding'),
  ('Pebl', 'hellopebl.com', 'Senior Specialist, Customer Onboarding', 'Track B', 'applied', '2026-11-15T12:00:00Z', 20, 'Lisbon / Remote | Fit 85% | Global work platform onboarding'),
  ('Deel', 'deel.com', 'Onboarding Specialist (Benelux)', 'Track B', 'applied', '2026-11-15T12:00:00Z', 21, 'Remote EMEA | Fit 90% | Benelux digital activation')
ON CONFLICT (lower(company), lower(title)) WHERE job_id IS NULL
DO UPDATE SET
  company_domain  = EXCLUDED.company_domain,
  sheet_row_index = EXCLUDED.sheet_row_index,
  notes           = EXCLUDED.notes;

COMMIT;
