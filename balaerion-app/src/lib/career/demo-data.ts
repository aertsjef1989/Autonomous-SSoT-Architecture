export const DEMO_CAREER_SUMMARY = {
  to_apply_count: 14,
  applied_count: 8,
  assessment_count: 2,
  interviewing_count: 3,
  offer_count: 1,
  rejected_count: 6,
  track_a_count: 19,
  track_b_count: 15,
  last_gmail_sync_at: '2026-12-18T08:00:00Z',
  last_sheet_sync_at: '2026-12-18T08:15:00Z',
};

export const DEMO_FRESH_QUEUE = [
  {
    id: 'demo-1',
    company: 'Acme Cloud EMEA (Demo)',
    title: 'GTM Systems & RevOps Specialist',
    location: 'Remote EMEA',
    work_mode: 'remote_emea',
    track: 'Track A',
    has_benelux_bonus: true,
    fit_score: 96,
    source_ats: 'ashby',
    freshness_rag: 'HOT_48H',
    apply_url: 'https://example.com/jobs/demo-1',
    honest_gaps_note: 'Mentions Salesforce Apex; highlight SQL + 10-table SSoT relational schema.',
  },
  {
    id: 'demo-2',
    company: 'NordicPay SaaS (Demo)',
    title: 'Technical Customer Success Manager (Benelux)',
    location: 'Lisbon (Hybrid)',
    work_mode: 'lisbon_hybrid',
    track: 'Track B',
    has_benelux_bonus: true,
    fit_score: 92,
    source_ats: 'greenhouse',
    freshness_rag: 'GREEN_FRESH',
    apply_url: 'https://example.com/jobs/demo-2',
    honest_gaps_note: 'Direct match on Dutch/English + API onboarding.',
  },
];

export const DEMO_APPLICATIONS = [
  {
    id: 'demo-app-1',
    job_id: 'demo-1',
    company: 'Acme Cloud EMEA (Demo)',
    title: 'GTM Systems & RevOps Specialist',
    track: 'Track A',
    status: 'offer',
    applied_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 'demo-app-2',
    job_id: 'demo-2',
    company: 'NordicPay SaaS (Demo)',
    title: 'Technical Customer Success Manager (Benelux)',
    track: 'Track B',
    status: 'interviewing',
    applied_at: '2026-12-05T10:00:00Z',
  },
];
