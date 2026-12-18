import { z } from 'zod';
import {
  TailoredCvOutputSchema,
  VERIFIED_FACTS,
  type TailoredCvOutput,
} from '@/lib/career/master-cvs';

/**
 * Signal Light Blueprint Grammar for ATS CV exports (`docType: "cv_ats"`).
 * Rules: single-column ATS order, Carlito/Calibri font, NO edge stripes,
 * NO heading underlines, NO circular icons, ZERO em/en dashes.
 */
export const SIGNAL_CV_LIGHT_TOKENS = {
  page: '#FFFFFF',
  surface: '#F5F6F8',
  ink: '#14161C',
  muted: '#5B6270',
  hairline: '#E1E4EA',
  accentQuiet: '#0E8A86',
  accentRare: '#C71048',
  fontPrimary: 'Carlito',
  fontFallback: 'Calibri',
  rgbFloat: {
    page: { red: 1.0, green: 1.0, blue: 1.0 },
    surface: { red: 0.9608, green: 0.9647, blue: 0.9725 },
    ink: { red: 0.0784, green: 0.0863, blue: 0.1098 },
    muted: { red: 0.3569, green: 0.3843, blue: 0.4392 },
    hairline: { red: 0.8824, green: 0.8941, blue: 0.9176 },
    accentQuiet: { red: 0.0549, green: 0.5412, blue: 0.5255 },
    accentRare: { red: 0.7804, green: 0.0627, blue: 0.2824 },
  },
} as const;

export const SignalPressCvDocumentSchema = z.object({
  schemaVersion: z.literal('signal-press-cv-v1'),
  docType: z.literal('cv_ats'),
  jobId: z.string().min(1),
  company: z.string().min(1).max(120),
  roleTitle: z.string().min(1).max(160),
  updatedAt: z.string(),
  tailored: TailoredCvOutputSchema,
});

export type SignalPressCvDocument = z.infer<typeof SignalPressCvDocumentSchema>;

export function stripEmEnDashes(input: string): string {
  return input.replace(/[\u2014\u2013]/g, '-');
}

export function sanitizeTailoredCv(raw: TailoredCvOutput): TailoredCvOutput {
  const clean = (s: string) => stripEmEnDashes(s).trim();
  return {
    ...raw,
    tailoredHeadline: clean(raw.tailoredHeadline),
    tailoredSummary: clean(raw.tailoredSummary),
    prioritizedSkills: raw.prioritizedSkills.map(clean).filter(Boolean),
    roleBullets: {
      current_adtech: raw.roleBullets.current_adtech.map(clean).filter(Boolean),
      freelance: raw.roleBullets.freelance.map(clean).filter(Boolean),
      capgemini: raw.roleBullets.capgemini.map(clean).filter(Boolean),
      concentrix: raw.roleBullets.concentrix.map(clean).filter(Boolean),
      indie_campers: raw.roleBullets.indie_campers.map(clean).filter(Boolean),
    },
    jdKeywordsMatched: raw.jdKeywordsMatched.map(clean).filter(Boolean),
    // honestGapsNote is UI-only and never rendered in any export format
    honestGapsNote: clean(raw.honestGapsNote),
  };
}

export interface ResolvedExportRole {
  id: string;
  company: string;
  title: string;
  location: string;
  period: string;
  bullets: string[];
}

export function resolveExportRoles(tailored: TailoredCvOutput): ResolvedExportRole[] {
  const r = VERIFIED_FACTS.roles;
  const roles: ResolvedExportRole[] = [
    { ...r.current_adtech, bullets: tailored.roleBullets.current_adtech },
    { ...r.freelance, bullets: tailored.roleBullets.freelance },
    { ...r.capgemini, bullets: tailored.roleBullets.capgemini },
    { ...r.concentrix, bullets: tailored.roleBullets.concentrix },
    { ...r.indie_campers, bullets: tailored.roleBullets.indie_campers },
  ];

  if (tailored.promoteTier2Role !== 'none') {
    const t2 = r[tailored.promoteTier2Role];
    roles.push({
      id: t2.id,
      company: t2.company,
      title: t2.title,
      location: t2.location,
      period: t2.period,
      bullets: [t2.defaultBullet],
    });
  }

  return roles.map((role) => ({
    ...role,
    title: stripEmEnDashes(role.title),
    period: stripEmEnDashes(role.period),
    bullets: role.bullets.map(stripEmEnDashes),
  }));
}

/**
 * Extracts deterministic JD keyword diff (matched vs missing) for the /career/press/[jobId] pill bar.
 */
export function computeJdKeywordDiff(jdText: string, tailored: TailoredCvOutput): {
  matched: string[];
  missing: string[];
} {
  const TRACKED_TERMS = [
    'RevOps',
    'GTM',
    'CRM',
    'SQL',
    'PostgreSQL',
    'Python',
    'REST API',
    'Webhooks',
    'Events API',
    'Pixel',
    'Catalog',
    'Onboarding',
    'Implementation',
    'Customer Success',
    'Retention',
    'SLA',
    'ServiceNow',
    'Zendesk',
    'Talkdesk',
    'Salesforce',
    'HubSpot',
    'Automation',
    'Workflow',
    'AI',
    'LLM',
    'Dutch',
    'Benelux',
    'EMEA',
    'Lean',
    'Enablement',
    'Knowledge Base',
    'Analytics',
  ];

  const jdLower = (jdText || '').toLowerCase();
  const cvBlob = [
    tailored.tailoredHeadline,
    tailored.tailoredSummary,
    ...tailored.prioritizedSkills,
    ...tailored.roleBullets.current_adtech,
    ...tailored.roleBullets.freelance,
    ...tailored.roleBullets.capgemini,
    ...tailored.roleBullets.concentrix,
    ...tailored.roleBullets.indie_campers,
  ]
    .join(' ')
    .toLowerCase();

  const matched: string[] = [];
  const missing: string[] = [];

  for (const term of TRACKED_TERMS) {
    if (!jdLower.includes(term.toLowerCase())) continue;
    if (cvBlob.includes(term.toLowerCase())) {
      matched.push(term);
    } else {
      missing.push(term);
    }
  }

  return { matched, missing };
}
