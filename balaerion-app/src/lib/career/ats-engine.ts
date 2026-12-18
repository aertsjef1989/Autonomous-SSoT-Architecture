export type AtsProvider =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'workable'
  | 'smartrecruiters'
  | 'recruitee'
  | 'personio'
  | 'teamtailor';

export type MarketSegment =
  | 'lisbon_hub'
  | 'benelux_dutch'
  | 'remote_emea_gtm'
  | 'remote_emea_ai_ops';

export interface WatchlistSeed {
  company: string;
  ats: AtsProvider;
  slug: string;
  segment: MarketSegment;
  priority: 1 | 2;
}

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export function isValidAtsSlug(slug: string): boolean {
  return SAFE_SLUG_RE.test(slug);
}

export function buildAtsFeedUrl(ats: AtsProvider, rawSlug: string): string {
  const slug = rawSlug.trim().toLowerCase();
  if (!isValidAtsSlug(slug)) {
    throw new Error(`Invalid ATS slug rejected by SSRF guard: ${rawSlug}`);
  }
  switch (ats) {
    case 'greenhouse':
      return `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`;
    case 'lever':
      return `https://api.lever.co/v0/postings/${slug}?mode=json`;
    case 'ashby':
      return `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`;
    case 'workable':
      return `https://apply.workable.com/api/v1/widget/accounts/${slug}`;
    case 'smartrecruiters':
      return `https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100`;
    case 'recruitee':
      return `https://${slug}.recruitee.com/api/offers`;
    case 'personio':
      return `https://${slug}.jobs.personio.de/xml`;
    case 'teamtailor':
      return `https://${slug}.teamtailor.com/jobs.rss`;
  }
}

export function extractAtsTargetFromUrl(
  rawUrl: string
): { ats: AtsProvider; slug: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  const first = parts[0]?.toLowerCase() ?? '';

  if ((host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') && isValidAtsSlug(first)) {
    return { ats: 'greenhouse', slug: first };
  }
  if (host === 'jobs.lever.co' && isValidAtsSlug(first)) {
    return { ats: 'lever', slug: first };
  }
  if (host === 'jobs.ashbyhq.com' && isValidAtsSlug(first)) {
    return { ats: 'ashby', slug: first };
  }
  if (host === 'apply.workable.com' && isValidAtsSlug(first)) {
    return { ats: 'workable', slug: first };
  }
  if (host === 'jobs.smartrecruiters.com' && isValidAtsSlug(first)) {
    return { ats: 'smartrecruiters', slug: first };
  }
  if (host.endsWith('.recruitee.com')) {
    const sub = host.replace(/\.recruitee\.com$/, '');
    if (sub && !sub.includes('.') && isValidAtsSlug(sub)) return { ats: 'recruitee', slug: sub };
  }
  if (host.endsWith('.jobs.personio.de') || host.endsWith('.jobs.personio.com')) {
    const sub = host.replace(/\.jobs\.personio\.(de|com)$/, '');
    if (sub && !sub.includes('.') && isValidAtsSlug(sub)) return { ats: 'personio', slug: sub };
  }
  if (host.endsWith('.teamtailor.com')) {
    const sub = host.replace(/\.teamtailor\.com$/, '');
    if (sub && !sub.includes('.') && isValidAtsSlug(sub)) return { ats: 'teamtailor', slug: sub };
  }
  return null;
}

export const INITIAL_WATCHLIST_SEED: WatchlistSeed[] = [
  // A. Lisbon Tech Hubs
  { company: 'Talkdesk', ats: 'greenhouse', slug: 'talkdesk', segment: 'lisbon_hub', priority: 1 },
  { company: 'Cloudflare', ats: 'greenhouse', slug: 'cloudflare', segment: 'lisbon_hub', priority: 1 },
  { company: 'Pipedrive', ats: 'greenhouse', slug: 'pipedrive', segment: 'lisbon_hub', priority: 1 },
  { company: 'PagerDuty', ats: 'greenhouse', slug: 'pagerduty', segment: 'lisbon_hub', priority: 1 },
  { company: 'OutSystems', ats: 'greenhouse', slug: 'outsystems', segment: 'lisbon_hub', priority: 1 },
  { company: 'Sword Health', ats: 'lever', slug: 'swordhealth', segment: 'lisbon_hub', priority: 1 },
  { company: 'Feedzai', ats: 'greenhouse', slug: 'feedzai', segment: 'lisbon_hub', priority: 1 },
  { company: 'Teya', ats: 'greenhouse', slug: 'teya', segment: 'lisbon_hub', priority: 1 },
  { company: 'Ebury', ats: 'greenhouse', slug: 'ebury', segment: 'lisbon_hub', priority: 1 },
  { company: 'Unbabel', ats: 'workable', slug: 'unbabel', segment: 'lisbon_hub', priority: 1 },
  { company: 'Coverflex', ats: 'workable', slug: 'coverflex', segment: 'lisbon_hub', priority: 1 },
  { company: 'Rows', ats: 'workable', slug: 'rows', segment: 'lisbon_hub', priority: 1 },
  { company: 'Smartex', ats: 'workable', slug: 'smartex', segment: 'lisbon_hub', priority: 2 },
  { company: 'Vortal', ats: 'workable', slug: 'vortal', segment: 'lisbon_hub', priority: 2 },
  { company: 'Mindera', ats: 'workable', slug: 'mindera', segment: 'lisbon_hub', priority: 2 },
  { company: 'Revolut', ats: 'greenhouse', slug: 'revolut', segment: 'lisbon_hub', priority: 1 },
  { company: 'Mollie', ats: 'greenhouse', slug: 'mollie', segment: 'lisbon_hub', priority: 1 },
  { company: 'Pleo', ats: 'ashby', slug: 'pleo', segment: 'lisbon_hub', priority: 1 },
  { company: 'RoomRaccoon', ats: 'recruitee', slug: 'roomraccoon', segment: 'lisbon_hub', priority: 1 },
  { company: 'Cloudbeds', ats: 'greenhouse', slug: 'cloudbeds', segment: 'lisbon_hub', priority: 2 },
  { company: 'Criteo', ats: 'smartrecruiters', slug: 'criteo', segment: 'lisbon_hub', priority: 2 },
  { company: 'Bosch PT', ats: 'smartrecruiters', slug: 'boschgroup', segment: 'lisbon_hub', priority: 2 },
  { company: 'Datadog', ats: 'greenhouse', slug: 'datadog', segment: 'lisbon_hub', priority: 1 },
  { company: 'SumUp', ats: 'greenhouse', slug: 'sumup', segment: 'lisbon_hub', priority: 1 },
  { company: 'Tripadvisor / Viator', ats: 'greenhouse', slug: 'tripadvisor', segment: 'lisbon_hub', priority: 2 },
  // B. Benelux / Dutch Arbitrage (+15 Score Lane)
  { company: 'Channable', ats: 'recruitee', slug: 'channable', segment: 'benelux_dutch', priority: 1 },
  { company: 'Sendcloud', ats: 'greenhouse', slug: 'sendcloud', segment: 'benelux_dutch', priority: 1 },
  { company: 'Adyen', ats: 'greenhouse', slug: 'adyen', segment: 'benelux_dutch', priority: 1 },
  { company: 'Miro', ats: 'greenhouse', slug: 'miro', segment: 'benelux_dutch', priority: 1 },
  { company: 'MessageBird (Bird)', ats: 'greenhouse', slug: 'bird', segment: 'benelux_dutch', priority: 1 },
  { company: 'Teamleader', ats: 'recruitee', slug: 'teamleader', segment: 'benelux_dutch', priority: 1 },
  { company: 'Odoo', ats: 'greenhouse', slug: 'odoo', segment: 'benelux_dutch', priority: 2 },
  { company: 'Collibra', ats: 'greenhouse', slug: 'collibra', segment: 'benelux_dutch', priority: 1 },
  { company: 'Showpad', ats: 'greenhouse', slug: 'showpad', segment: 'benelux_dutch', priority: 1 },
  { company: 'Silverfin', ats: 'recruitee', slug: 'silverfin', segment: 'benelux_dutch', priority: 1 },
  { company: 'Lansweeper', ats: 'greenhouse', slug: 'lansweeper', segment: 'benelux_dutch', priority: 1 },
  { company: 'Deliverect', ats: 'greenhouse', slug: 'deliverect', segment: 'benelux_dutch', priority: 1 },
  { company: 'Intigriti', ats: 'recruitee', slug: 'intigriti', segment: 'benelux_dutch', priority: 1 },
  { company: 'Storyblok', ats: 'ashby', slug: 'storyblok', segment: 'benelux_dutch', priority: 1 },
  { company: 'ChannelEngine', ats: 'recruitee', slug: 'channelengine', segment: 'benelux_dutch', priority: 1 },
  { company: 'Productsup', ats: 'greenhouse', slug: 'productsup', segment: 'benelux_dutch', priority: 1 },
  { company: 'Backbase', ats: 'greenhouse', slug: 'backbase', segment: 'benelux_dutch', priority: 2 },
  { company: 'Mews', ats: 'greenhouse', slug: 'mews', segment: 'benelux_dutch', priority: 1 },
  { company: 'Lightspeed Commerce', ats: 'greenhouse', slug: 'lightspeedhq', segment: 'benelux_dutch', priority: 1 },
  { company: 'Bunq', ats: 'greenhouse', slug: 'bunq', segment: 'benelux_dutch', priority: 2 },
  { company: 'DataCamp', ats: 'greenhouse', slug: 'datacamp', segment: 'benelux_dutch', priority: 1 },
  { company: 'Aikido Security', ats: 'ashby', slug: 'aikido', segment: 'benelux_dutch', priority: 1 },
  { company: 'TechWolf', ats: 'ashby', slug: 'techwolf', segment: 'benelux_dutch', priority: 2 },
  { company: 'Klaviyo', ats: 'greenhouse', slug: 'klaviyo', segment: 'benelux_dutch', priority: 1 },
  { company: 'Shopify', ats: 'ashby', slug: 'shopify', segment: 'benelux_dutch', priority: 1 },
  // C. Remote-First EMEA GTM, RevOps, CS & Onboarding SaaS
  { company: 'Deel', ats: 'ashby', slug: 'deel', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Oyster HR', ats: 'greenhouse', slug: 'oyster', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Papaya Global', ats: 'greenhouse', slug: 'papayaglobal', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Multiplier', ats: 'lever', slug: 'multiplier', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'WorkMotion', ats: 'personio', slug: 'workmotion', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Personio', ats: 'greenhouse', slug: 'personio', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Factorial', ats: 'greenhouse', slug: 'factorial', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'TravelPerk', ats: 'greenhouse', slug: 'travelperk', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Spendesk', ats: 'ashby', slug: 'spendesk', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Qonto', ats: 'lever', slug: 'qonto', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Paddle', ats: 'ashby', slug: 'paddle', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'GoCardless', ats: 'greenhouse', slug: 'gocardless', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Stripe', ats: 'greenhouse', slug: 'stripe', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Wise', ats: 'smartrecruiters', slug: 'wise', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Checkout.com', ats: 'greenhouse', slug: 'checkoutcom', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Klarna', ats: 'ashby', slug: 'klarna', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Gong', ats: 'greenhouse', slug: 'gongio', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Celonis', ats: 'greenhouse', slug: 'celonis', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Airtable', ats: 'greenhouse', slug: 'airtable', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Notion', ats: 'ashby', slug: 'notion', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Intercom', ats: 'greenhouse', slug: 'intercom', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'HubSpot', ats: 'greenhouse', slug: 'hubspot', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Aircall', ats: 'greenhouse', slug: 'aircall', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Planhat', ats: 'teamtailor', slug: 'planhat', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Gainsight', ats: 'greenhouse', slug: 'gainsight', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Clari', ats: 'greenhouse', slug: 'clari', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Clay', ats: 'ashby', slug: 'clay', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Attio', ats: 'ashby', slug: 'attio', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Folk', ats: 'ashby', slug: 'folk', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Typeform', ats: 'greenhouse', slug: 'typeform', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Hotjar / Contentsquare', ats: 'greenhouse', slug: 'contentsquare', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Supermetrics', ats: 'greenhouse', slug: 'supermetrics', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Funnel.io', ats: 'teamtailor', slug: 'funnel', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Braze', ats: 'greenhouse', slug: 'braze', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Amplitude', ats: 'greenhouse', slug: 'amplitude', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Mixpanel', ats: 'greenhouse', slug: 'mixpanel', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Contentful', ats: 'greenhouse', slug: 'contentful', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Trustpilot', ats: 'greenhouse', slug: 'trustpilot', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Semrush', ats: 'greenhouse', slug: 'semrush', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Webflow', ats: 'greenhouse', slug: 'webflow', segment: 'remote_emea_gtm', priority: 1 },
  { company: 'Figma', ats: 'greenhouse', slug: 'figma', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Asana', ats: 'greenhouse', slug: 'asana', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'ClickUp', ats: 'greenhouse', slug: 'clickup', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Monday.com', ats: 'greenhouse', slug: 'mondaydotcom', segment: 'remote_emea_gtm', priority: 2 },
  { company: 'Doist', ats: 'greenhouse', slug: 'doist', segment: 'remote_emea_gtm', priority: 2 },
  // D. Remote EMEA AI, Automation, DevTools & Workflow Ops
  { company: 'n8n', ats: 'ashby', slug: 'n8n', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Make (Celonis)', ats: 'greenhouse', slug: 'make', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Zapier', ats: 'greenhouse', slug: 'zapier', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Workato', ats: 'greenhouse', slug: 'workato', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Vercel', ats: 'greenhouse', slug: 'vercel', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Supabase', ats: 'ashby', slug: 'supabase', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Linear', ats: 'ashby', slug: 'linear', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'PostHog', ats: 'ashby', slug: 'posthog', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Retool', ats: 'greenhouse', slug: 'retool', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'GitLab', ats: 'greenhouse', slug: 'gitlab', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Mistral AI', ats: 'lever', slug: 'mistral', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'ElevenLabs', ats: 'ashby', slug: 'elevenlabs', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Synthesia', ats: 'ashby', slug: 'synthesia', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'LangChain', ats: 'ashby', slug: 'langchain', segment: 'remote_emea_ai_ops', priority: 2 },
  { company: 'Airbyte', ats: 'ashby', slug: 'airbyte', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'dbt Labs', ats: 'greenhouse', slug: 'dbtlabsinc', segment: 'remote_emea_ai_ops', priority: 2 },
  { company: 'Fivetran', ats: 'greenhouse', slug: 'fivetran', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Snyk', ats: 'greenhouse', slug: 'snyk', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Vanta', ats: 'ashby', slug: 'vanta', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Drata', ats: 'ashby', slug: 'drata', segment: 'remote_emea_ai_ops', priority: 2 },
  { company: 'Algolia', ats: 'greenhouse', slug: 'algolia', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Elastic', ats: 'greenhouse', slug: 'elastic', segment: 'remote_emea_ai_ops', priority: 2 },
  { company: 'Grafana Labs', ats: 'greenhouse', slug: 'grafanalabs', segment: 'remote_emea_ai_ops', priority: 1 },
  { company: 'Sentry', ats: 'greenhouse', slug: 'sentry', segment: 'remote_emea_ai_ops', priority: 2 },
  { company: 'Automattic', ats: 'greenhouse', slug: 'automattic', segment: 'remote_emea_ai_ops', priority: 2 },
];

export interface DiscoveryDork {
  id: string;
  track: 'Track A' | 'Track B' | 'Both';
  query: string;
  tbs: 'qdr:d' | 'qdr:w';
}

export const DAILY_ATS_DISCOVERY_DORKS: DiscoveryDork[] = [
  { id: 'ashby_gtm_emea', track: 'Track A', query: 'site:jobs.ashbyhq.com ("GTM Systems" OR "GTM Product" OR "Revenue Operations" OR "RevOps") ("Remote" OR "EMEA" OR "Europe" OR "Portugal")', tbs: 'qdr:w' },
  { id: 'gh_revops_emea', track: 'Track A', query: '(site:boards.greenhouse.io OR site:job-boards.greenhouse.io) ("Revenue Operations" OR "GTM Operations" OR "Solutions Consultant") ("EMEA" OR "Remote Europe" OR "Lisbon")', tbs: 'qdr:w' },
  { id: 'lever_ai_impl_emea', track: 'Track A', query: 'site:jobs.lever.co ("Implementation Specialist" OR "Solutions Consultant" OR "RevOps" OR "AI Operations") ("EMEA" OR "Remote" OR "Lisbon")', tbs: 'qdr:w' },
  { id: 'teamtailor_personio_gtm', track: 'Track A', query: '(site:teamtailor.com OR site:jobs.personio.de) ("Revenue Operations" OR "GTM" OR "Solutions Specialist") ("Remote" OR "EMEA" OR "Europe")', tbs: 'qdr:w' },
  { id: 'recruitee_dutch_cs', track: 'Track B', query: 'site:recruitee.com ("Customer Success" OR "Onboarding" OR "Support" OR "Implementation") ("Dutch" OR "Benelux" OR "Nederlands") ("Remote" OR "EMEA" OR "Lisbon")', tbs: 'qdr:w' },
  { id: 'gh_ashby_dutch_remote', track: 'Track B', query: '(site:boards.greenhouse.io OR site:jobs.ashbyhq.com) ("Customer Success" OR "Onboarding" OR "Technical Support") ("Dutch" OR "Benelux" OR "Flemish") ("Remote" OR "EMEA" OR "Lisbon")', tbs: 'qdr:w' },
  { id: 'workable_lisbon_dutch', track: 'Track B', query: 'site:apply.workable.com ("Customer Success" OR "Onboarding" OR "Support" OR "GTM") ("Lisbon" OR "Remote EMEA" OR "Dutch")', tbs: 'qdr:w' },
  { id: 'ashby_cs_onboarding_emea', track: 'Track B', query: 'site:jobs.ashbyhq.com ("Technical Customer Success" OR "Customer Onboarding" OR "Onboarding Specialist") ("EMEA" OR "Remote Europe" OR "Portugal")', tbs: 'qdr:w' },
  { id: 'gh_cs_support_emea', track: 'Track B', query: '(site:boards.greenhouse.io OR site:job-boards.greenhouse.io) ("Customer Onboarding" OR "Technical Support Specialist" OR "Customer Success Manager") ("Remote EMEA" OR "Lisbon")', tbs: 'qdr:w' },
  { id: 'smartrecruiters_lisbon_emea', track: 'Both', query: 'site:jobs.smartrecruiters.com ("Customer Success" OR "Onboarding" OR "RevOps" OR "Technical Support") ("Lisbon" OR "Portugal" OR "Remote EMEA")', tbs: 'qdr:w' },
  { id: 'adtech_paid_social_emea', track: 'Both', query: '(site:boards.greenhouse.io OR site:jobs.ashbyhq.com OR site:jobs.lever.co) ("Ad Tech" OR "Conversion API" OR "Events API" OR "Paid Social" OR "Catalog") ("Remote" OR "EMEA" OR "Lisbon")', tbs: 'qdr:w' },
  { id: 'knowledge_ssot_ops_emea', track: 'Track A', query: '(site:boards.greenhouse.io OR site:jobs.ashbyhq.com) ("Knowledge Management" OR "Enablement Operations" OR "Workflow Automation" OR "Notion") ("Remote" OR "EMEA")', tbs: 'qdr:w' },
];

export const JSEARCH_DAILY_QUERIES = [
  { query: 'RevOps OR GTM Systems Specialist Remote Europe', date_posted: '3days' },
  { query: 'Technical Customer Success Manager Remote EMEA', date_posted: '3days' },
  { query: 'Customer Onboarding Specialist Dutch OR Benelux Remote', date_posted: 'week' },
  { query: 'Solutions Consultant OR Implementation Specialist Lisbon', date_posted: 'week' },
  { query: 'Customer Success Manager Lisbon SaaS', date_posted: '3days' },
  { query: 'Technical Support Specialist SaaS Remote EMEA', date_posted: '3days' },
] as const;

export const ZERO_KEY_REMOTE_FEEDS = [
  { name: 'arbeitnow', url: 'https://www.arbeitnow.com/api/job-board-api' },
  { name: 'himalayas', url: 'https://himalayas.app/jobs/api?limit=50&languages=nl,en' },
  { name: 'jobicy', url: 'https://jobicy.com/api/v2/remote-jobs?count=50&geo=europe' },
  { name: 'remotive_cs', url: 'https://remotive.com/api/remote-jobs?category=customer-support&limit=50' },
  { name: 'remotive_business', url: 'https://remotive.com/api/remote-jobs?category=business&limit=50' },
  { name: 'themuse', url: 'https://www.themuse.com/api/public/jobs?page=1&category=Customer%20Service&category=Data%20and%20Analytics' },
] as const;

const POSITIVE_TITLE_RE =
  /\b(customer success|csm|onboarding|implementation|solutions?\s+(consultant|specialist|engineer|architect)|revops|revenue operations|gtm|go-to-market|sales operations|enablement|technical support|support\s+(specialist|consultant|engineer)|customer experience|cx\s+manager|merchant success|client success|activation|workflow|knowledge\s+(manager|ops))\b/i;

const NEGATIVE_TITLE_RE =
  /\b(intern|internship|vp\b|vice president|chief\s+|c-level|director|head of|staff engineer|principal engineer|frontend|backend|fullstack|devops|sre|ios|android|rust|golang|c\+\+|nurse|physician|warehouse|driver|accountant|legal counsel|recruiter|talent acquisition|sdr|bdr|cold call)\b/i;

const HARD_EXCLUDE_GEO_RE =
  /\b(us only|usa only|united states only|north america only|canada only|apac only|australia only|latam only|brazil only|india only|must reside in the us|us-based only)\b/i;

const ELIGIBLE_GEO_RE =
  /\b(lisbon|lisboa|portugal|emea|europe|european|remote|worldwide|global|anywhere|benelux|netherlands|belgium|cet|wet|utc|uk\s*\/\s*eu)\b/i;

const BENELUX_SIGNAL_RE =
  /\b(dutch|flemish|nederlands|vlaams|benelux|netherlands|belgium|nl\/be|be\/nl)\b/i;

export interface PrefilterResult {
  pass: boolean;
  reason: string;
  preliminaryTrack: 'Track A' | 'Track B';
  hasBeneluxBonus: boolean;
}

export function prefilterJobListing(input: {
  title: string;
  location: string;
  descriptionSnippet?: string;
  publishedAt?: Date | null;
}): PrefilterResult {
  const title = input.title.trim();
  const location = input.location.trim();
  const combined = `${title} ${location} ${input.descriptionSnippet ?? ''}`;

  if (input.publishedAt) {
    const ageDays = (Date.now() - input.publishedAt.getTime()) / (1000 * 60 * 60 * 24);
    if (ageDays > 14) {
      return { pass: false, reason: 'stale_over_14d', preliminaryTrack: 'Track B', hasBeneluxBonus: false };
    }
  }
  if (NEGATIVE_TITLE_RE.test(title)) {
    return { pass: false, reason: 'excluded_title', preliminaryTrack: 'Track B', hasBeneluxBonus: false };
  }
  if (!POSITIVE_TITLE_RE.test(title)) {
    return { pass: false, reason: 'non_target_title', preliminaryTrack: 'Track B', hasBeneluxBonus: false };
  }
  if (HARD_EXCLUDE_GEO_RE.test(location) || HARD_EXCLUDE_GEO_RE.test(combined)) {
    return { pass: false, reason: 'non_emea_geo', preliminaryTrack: 'Track B', hasBeneluxBonus: false };
  }
  if (location && !ELIGIBLE_GEO_RE.test(location)) {
    return { pass: false, reason: 'non_lisbon_non_emea_location', preliminaryTrack: 'Track B', hasBeneluxBonus: false };
  }

  const isTrackA =
    /\b(revops|revenue operations|gtm|go-to-market|solutions?\s+(consultant|specialist|architect)|sales operations|workflow|knowledge|ai\s+ops)\b/i.test(
      title
    );

  return {
    pass: true,
    reason: 'passed',
    preliminaryTrack: isTrackA ? 'Track A' : 'Track B',
    hasBeneluxBonus: BENELUX_SIGNAL_RE.test(combined),
  };
}
