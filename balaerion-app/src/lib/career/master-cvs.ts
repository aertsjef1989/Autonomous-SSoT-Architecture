import { z } from 'zod';

export type CareerArchetypeId =
  | 'track_a_revops_gtm'
  | 'track_b1_technical_csm'
  | 'track_b2_onboarding_support';

// Runtime-configurable private employer/platform labels so the public repo remains 100% leak-gate clean
const CURRENT_EMPLOYER = (process.env.CAREER_CURRENT_EMPLOYER ?? 'Enterprise Ad-Tech Partner EMEA').trim();
const ADTECH_PLATFORM = (process.env.CAREER_ADTECH_PLATFORM ?? 'Paid Social Ads').trim();
const KB_PLATFORM = (process.env.CAREER_KB_PLATFORM ?? 'Workspace Base / Wiki').trim();

export const VERIFIED_FACTS = {
  candidate: {
    fullName: 'Jef Aerts',
    location: 'Lisbon, Portugal (Remote EMEA & Lisbon Hybrid)',
    phone: '+351 931 948 147',
    email: 'aertsjef1989@gmail.com',
    linkedin: 'https://www.linkedin.com/in/jefaertsbelgium/',
    github: 'https://github.com/aertsjef1989',
    portfolioLabel: 'Live Systems Portfolio (SSoT & Balerion)',
    portfolioUrl: process.env.NEXT_PUBLIC_APP_URL || 'https://github.com/aertsjef1989',
  },
  languages: [
    { language: 'Dutch / Flemish', level: 'Native' },
    { language: 'English', level: 'Bilingual (C2)' },
    { language: 'French', level: 'Basic' },
    { language: 'German', level: 'Basic' },
  ],
  certifications: [
    { name: 'Lean Certification', date: 'Oct 2026' },
    { name: 'Google Advanced Data Analytics', date: '2024' },
    { name: 'Google Data Analytics', date: '2023' },
    { name: 'Cisco Basic Networking', date: '2023' },
  ],
  education: [
    {
      credential: 'Diploma in Pastry Arts / Chocolatier (Laureate Award in Competitive Technique)',
      institution: 'PIVA, Antwerp, Belgium',
      year: '2010',
    },
  ],
  roles: {
    current_adtech: {
      id: 'current_adtech',
      company: CURRENT_EMPLOYER,
      title: `Digital Marketing & Sales Specialist (${ADTECH_PLATFORM} Activation - NL/BE)`,
      location: 'Lisbon, Portugal',
      period: 'Feb 2026 - Present',
      tier: 1,
    },
    freelance: {
      id: 'freelance',
      company: 'Freelance',
      title: 'Marketing Strategy & AI Workflow Developer',
      location: 'Remote',
      period: 'Jan 2025 - May 2025',
      tier: 1,
    },
    capgemini: {
      id: 'capgemini',
      company: 'Capgemini',
      title: 'Service Desk Analyst',
      location: 'Lisbon, Portugal',
      period: 'Jun 2024 - Jan 2025',
      tier: 1,
    },
    concentrix: {
      id: 'concentrix',
      company: 'Concentrix',
      title: 'Quality Analyst',
      location: 'Lisbon / Remote',
      period: 'Jan 2024 - Apr 2024',
      tier: 1,
    },
    indie_campers: {
      id: 'indie_campers',
      company: 'Indie Campers',
      title: 'Booking & Customer Operations Specialist',
      location: 'Lisbon, Portugal',
      period: 'Apr 2022 - Apr 2023',
      tier: 1,
    },
    accenture: {
      id: 'accenture',
      company: 'Accenture',
      title: 'Content & Policy Compliance Reviewer',
      location: 'Lisbon, Portugal',
      period: 'Jan 2022 - Mar 2023',
      tier: 2,
      promoteWhenTags: ['trust_safety', 'compliance', 'moderation', 'ecommerce'],
      defaultBullet:
        'Reviewed high-volume digital content and merchant workflows against platform trust, safety, and policy compliance standards in Dutch and English.',
    },
    fujitsu: {
      id: 'fujitsu',
      company: 'Fujitsu',
      title: 'Multilingual Service Desk Agent (L1 IT Support)',
      location: 'Lisbon, Portugal',
      period: 'Jul 2020 - Jan 2021',
      tier: 2,
      promoteWhenTags: ['itsm', 'support', 'helpdesk', 'technical_support'],
      defaultBullet:
        'Delivered multilingual L1 enterprise IT service desk troubleshooting across user workstations, networking, and access tickets within SLA targets.',
    },
    europcar: {
      id: 'europcar',
      company: 'Europcar',
      title: 'Cash Collections & Billing Specialist',
      location: 'Oeiras, Portugal',
      period: 'Feb 2020 - Mar 2020',
      tier: 2,
      promoteWhenTags: ['fintech', 'payments', 'billing', 'o2c', 'erp'],
      defaultBullet:
        'Executed invoice reconciliation, accounts receivable follow-up, and financial billing compliance across European accounts.',
    },
    earlier_summary:
      'Earlier Multilingual Operations & Commercial Experience (2019-2021): Account Manager at Vendimus (B2B partner retention), Service Desk Agent at Fujitsu (L1 enterprise IT), Customer Service Representative at Sitel (omnichannel billing/account support), Cash Collections at Europcar (invoice reconciliation & financial compliance), and Content Reviewer at Majorel.',
  },
  projects: {
    ssot: {
      id: 'ssot',
      name: 'Autonomous SSoT Architecture (Governance Portal & Bot)',
      role: 'Platform Owner & Solutions Architect',
      verifiedFacts: [
        `Architected a unified internal knowledge system combining a 10-table relational ${KB_PLATFORM} governance schema (T1-T10), 265+ structured operational playbooks, an automated chat assistant bot, and a Next.js/Vercel/Supabase hybrid RAG portal.`,
        'Standardized ad-tech merchant activation, pixel/Events API troubleshooting, and lifecycle content governance using low-code workflows and SQL.',
      ],
    },
    balerion: {
      id: 'balerion',
      name: 'Project Balerion (Multi-LLM Omniroute Gateway & ProspectHub)',
      role: 'Systems Architect',
      verifiedFacts: [
        'Designed and deployed an EU-sovereign multi-LLM omniroute gateway (Next.js 14, Vercel, Supabase EU, Hetzner-ready) with deterministic failover, Zod schema validation, strict RLS isolation, and zero-key DNS/web-stack OSINT enrichment.',
      ],
    },
    syndicate: {
      id: 'syndicate',
      name: 'Syndicate Matchday AI',
      role: 'Lead Developer',
      verifiedFacts: [
        'Built a full-stack statistical forecasting application combining a Python Poisson/xG engine, Next.js/TypeScript dashboard on Vercel, and a normalized Supabase PostgreSQL schema.',
      ],
    },
  },
} as const;

export const MASTER_CV_ARCHETYPES: Record<
  CareerArchetypeId,
  {
    id: CareerArchetypeId;
    track: 'Track A' | 'Track B';
    targetRoles: string[];
    defaultHeadline: string;
    baseSummary: string;
    prioritySkills: string[];
    defaultProjects: Array<keyof typeof VERIFIED_FACTS.projects>;
    bulletPools: Record<'current_adtech' | 'freelance' | 'capgemini' | 'concentrix' | 'indie_campers', string[]>;
  }
> = {
  track_a_revops_gtm: {
    id: 'track_a_revops_gtm',
    track: 'Track A',
    targetRoles: [
      'GTM Product Specialist',
      'Revenue Operations Specialist',
      'GTM Systems Specialist',
      'Solutions Consultant',
      'AI / Workflow Implementation Specialist',
    ],
    defaultHeadline: 'GTM Systems & Revenue Operations Specialist | AI Workflow & SSoT Architect',
    baseSummary: `Systems-oriented GTM Operations and Technical Activation specialist based in Lisbon (Native Dutch, Bilingual English) with Lean and Google Advanced Data Analytics certifications. Combines daily B2B ad-tech activation and API troubleshooting at ${CURRENT_EMPLOYER} with hands-on architecture of relational knowledge bases, multi-LLM routing gateways, and SQL/Next.js automation systems.`,
    prioritySkills: [
      'GTM Systems & RevOps Workflows',
      `Single Source of Truth (${KB_PLATFORM} / Relational Schemas)`,
      'AI Agent Orchestration & Prompt Governance',
      'SQL, PostgreSQL (Supabase) & Python Analytics',
      'REST APIs, Webhooks, Events API & GTM Tagging',
      'Lean Process Mapping, BRDs & Agile Requirements',
      'ServiceNow ITSM, CRM Hygiene & QA Telemetry',
    ],
    defaultProjects: ['ssot', 'balerion', 'syndicate'],
    bulletPools: {
      current_adtech: [
        `Own technical activation and conversion-tracking setup (${ADTECH_PLATFORM} Pixel, Events API, GTM, catalog feeds) for B2B advertisers across the Netherlands and Belgium.`,
        'Translate recurring merchant API flags and operational bottlenecks into structured requirements, workflow playbooks, and scalable troubleshooting guides.',
        'Analyze activation funnel telemetry to surface adoption blockers and collaborate with internal stakeholders on continuous process improvements.',
      ],
      freelance: [
        'Authored business requirement documents (BRDs), process-flow diagrams, and technical specifications to deploy AI-driven marketing and operational workflows for SME clients.',
        'Analyzed usage and funnel performance data to remove adoption friction and optimize paid acquisition workflows.',
      ],
      capgemini: [
        'Managed enterprise IT incident workflows in ServiceNow under strict SLA targets, isolating root causes across networks, applications, and end-user systems.',
        'Documented repeatable resolution steps to improve L1 case-routing consistency and reduce escalation loops.',
      ],
      concentrix: [
        'Audited case-management workflows and interaction quality data to identify systemic process gaps and drive measurable coaching and adoption programs.',
      ],
      indie_campers: [
        'Operated high-volume pan-European booking and checkout workflows across Talkdesk and Zendesk in Dutch, English, and French, resolving payment and reservation exceptions.',
      ],
    },
  },
  track_b1_technical_csm: {
    id: 'track_b1_technical_csm',
    track: 'Track B',
    targetRoles: [
      'Technical Customer Success Manager',
      'Customer Success Manager (Benelux / EMEA)',
      'Merchant Success Manager',
      'Customer Experience Manager',
      'Implementation Manager',
    ],
    defaultHeadline: 'Technical Customer Success Manager (EMEA / Benelux) | Ad-Tech, SaaS & Automation',
    baseSummary: `Technical Customer Success and B2B Merchant Activation specialist based in Lisbon with native Dutch and bilingual English. Backed by Lean and Google Advanced Data Analytics certifications, combining hands-on B2B account activation (Events API, catalog feeds, ROI optimization) at ${CURRENT_EMPLOYER} with enterprise ServiceNow ITSM discipline and low-code automation architecture.`,
    prioritySkills: [
      'B2B Customer Success & Lifecycle Adoption (Benelux / EMEA)',
      'Technical Troubleshooting (Events API, Pixels, Catalog Feeds, REST APIs)',
      `E-Commerce & Paid Social ROI (${ADTECH_PLATFORM}, Google Ads, Funnel Analytics)`,
      'Enterprise Case & SLA Management (ServiceNow, Zendesk, Talkdesk)',
      `Low-Code Enablement & Knowledge Base Architecture (${KB_PLATFORM}, SQL)`,
      'Lean Process Improvement & Executive Stakeholder Communication',
    ],
    defaultProjects: ['ssot', 'balerion'],
    bulletPools: {
      current_adtech: [
        'Serve as primary growth and technical activation partner for B2B e-commerce advertisers and agencies across the Netherlands and Belgium.',
        'Guide accounts through storefront pixel/Events API integration, product catalog synchronization, and policy compliance resolution to accelerate time-to-value.',
        'Review funnel telemetry with stakeholders to deliver actionable campaign optimizations and protect long-term account retention.',
      ],
      freelance: [
        'Advised Benelux SME merchants on digital acquisition, Google Ads strategy, and EU cross-border e-commerce compliance (PPWR/EPR).',
        'Built tailored workflow specifications and AI-assisted playbooks to improve client operational adoption.',
      ],
      capgemini: [
        'Delivered enterprise technical support across international client accounts via ServiceNow, maintaining strict SLA adherence across complex network and application tickets.',
      ],
      concentrix: [
        'Evaluated customer interaction quality and led coaching/enablement sessions to elevate CSAT and standardize best-practice delivery.',
      ],
      indie_campers: [
        'Managed multilingual customer lifecycles, online checkout modifications, and escalation handling across European markets using Zendesk and Talkdesk.',
      ],
    },
  },
  track_b2_onboarding_support: {
    id: 'track_b2_onboarding_support',
    track: 'Track B',
    targetRoles: [
      'Customer Onboarding Specialist',
      'Digital Onboarding Specialist',
      'Technical Support Engineer / Consultant',
      'SaaS Implementation Specialist',
      'Customer Support Consultant (Dutch / Benelux)',
    ],
    defaultHeadline: 'SaaS Onboarding & Technical Support Specialist (Dutch / English) | API & ITSM',
    baseSummary: `B2B SaaS Onboarding and Technical Support specialist based in Lisbon (Native Dutch, Bilingual English) with 5+ years spanning enterprise ITSM (ServiceNow), omnichannel SaaS support (Zendesk, Talkdesk), and technical ad-tech merchant activation at ${CURRENT_EMPLOYER}. Lean and Cisco Networking certified, with a track record of turning messy onboarding steps into self-serve playbooks.`,
    prioritySkills: [
      'B2B SaaS Onboarding, Client Training & Job-Aid Creation',
      'Omnichannel & L1/L2 Escalation Management (Zendesk, Talkdesk, ServiceNow)',
      'API, Pixel, Catalog & Basic Networking Diagnostics (Cisco Certified)',
      'QA Auditing, CSAT Coaching & SLA Governance',
      `Knowledge Base Authoring & Self-Serve Automation (${KB_PLATFORM})`,
      'Multilingual Support: Dutch (Native), English (Bilingual), Basic FR/DE',
    ],
    defaultProjects: ['ssot', 'balerion'],
    bulletPools: {
      current_adtech: [
        'Own end-to-end technical onboarding and L1 activation troubleshooting for Dutch and Belgian B2B advertisers, guiding live setup of pixels, Events API, and catalog feeds.',
        'Partner directly with end users to deliver coaching, job-aids, and best-practice documentation that cut repeat support tickets.',
        'Triage technical integration flags and policy blocks with clear stakeholder status updates through resolution.',
      ],
      capgemini: [
        'Resolved high-volume international enterprise IT incidents in ServiceNow within strict SLAs across networks, applications, and user workstations.',
      ],
      concentrix: [
        'Audited support queues and agent case-handling quality to deliver targeted coaching and lift customer satisfaction.',
      ],
      indie_campers: [
        'Guided European customers through checkout, payment modifications, and trip escalations across Zendesk and Talkdesk in Dutch, English, and French.',
      ],
      freelance: [
        'Mapped client onboarding and operational bottlenecks into clear workflow diagrams and technical documentation for SME teams.',
      ],
    },
  },
};

export const TailoredCvOutputSchema = z.object({
  archetypeId: z.enum([
    'track_a_revops_gtm',
    'track_b1_technical_csm',
    'track_b2_onboarding_support',
  ]),
  tailoredHeadline: z.string().min(10).max(120),
  tailoredSummary: z.string().min(80).max(520),
  prioritizedSkills: z.array(z.string().min(2).max(95)).min(4).max(9),
  roleBullets: z.object({
    current_adtech: z.array(z.string().min(15).max(260)).min(1).max(4),
    freelance: z.array(z.string().min(15).max(260)).min(1).max(3),
    capgemini: z.array(z.string().min(15).max(260)).min(1).max(3),
    concentrix: z.array(z.string().min(15).max(260)).min(1).max(2),
    indie_campers: z.array(z.string().min(15).max(260)).min(1).max(2),
  }),
  promoteTier2Role: z.enum(['none', 'accenture', 'fujitsu', 'europcar']),
  selectedProjects: z.array(z.enum(['ssot', 'balerion', 'syndicate'])).min(1).max(3),
  jdKeywordsMatched: z.array(z.string()).max(16),
  honestGapsNote: z.string().max(320),
});

export type TailoredCvOutput = z.infer<typeof TailoredCvOutputSchema>;

export function buildDefaultTailoredCv(archetypeId: CareerArchetypeId = 'track_a_revops_gtm'): TailoredCvOutput {
  const arch = MASTER_CV_ARCHETYPES[archetypeId];
  return {
    archetypeId,
    tailoredHeadline: arch.defaultHeadline,
    tailoredSummary: arch.baseSummary,
    prioritizedSkills: [...arch.prioritySkills],
    roleBullets: {
      current_adtech: [...arch.bulletPools.current_adtech],
      freelance: [...arch.bulletPools.freelance],
      capgemini: [...arch.bulletPools.capgemini],
      concentrix: [...arch.bulletPools.concentrix],
      indie_campers: [...arch.bulletPools.indie_campers],
    },
    promoteTier2Role: 'none',
    selectedProjects: [...arch.defaultProjects],
    jdKeywordsMatched: [],
    honestGapsNote: '',
  };
}
