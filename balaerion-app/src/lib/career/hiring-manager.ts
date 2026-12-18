import 'server-only';
import { dispatchLlmRequest } from '@/lib/llm/router';
import { stripEmEnDashes } from '@/lib/press/cv-schema';

export interface HiringManagerDraftResult {
  hiringManagerName: string | null;
  hiringManagerLinkedin: string | null;
  dmDraft: string;
}

/**
 * Looks up likely Hiring Manager via Serper LinkedIn dork (if SERPER_API_KEY configured)
 * and drafts a concise 3-line human outreach DM using verified candidate facts.
 */
export async function findHiringManagerAndDraftDm(input: {
  company: string;
  title: string;
  searchHint?: string;
  topReasons?: string[];
}): Promise<HiringManagerDraftResult> {
  let hmName: string | null = null;
  let hmLinkedin: string | null = null;

  const serperKey = (process.env.SERPER_API_KEY ?? '').trim();
  if (serperKey) {
    try {
      const query = input.searchHint
        ? `site:linkedin.com/in ${input.searchHint}`
        : `site:linkedin.com/in "${input.company}" ("Head of" OR "Director" OR "Manager") ("Customer Success" OR "RevOps" OR "Onboarding" OR "Operations")`;
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': serperKey,
        },
        body: JSON.stringify({ q: query, num: 3 }),
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          organic?: Array<{ title?: string; link?: string }>;
        };
        const first = (json.organic ?? []).find((item) => item.link?.includes('linkedin.com/in/'));
        if (first) {
          hmLinkedin = first.link ?? null;
          hmName = (first.title ?? '').split(/[-|]/)[0]?.trim() || null;
        }
      }
    } catch {
      /* non-fatal */
    }
  }

  const firstName = hmName ? hmName.split(/\s+/)[0] : 'there';
  const res = await dispatchLlmRequest({
    lane: 'general',
    preferredProviderId: 'groq',
    modelOverride: 'openai/gpt-oss-20b',
    mode: 'career_hm_dm',
    messages: [
      {
        role: 'system',
        content:
          'Write a crisp, natural 3-line LinkedIn DM to a hiring manager. No buzzwords, no "I hope this message finds you well", no fabricated claims, and NEVER use em dashes or en dashes. Maximum 420 characters.',
      },
      {
        role: 'user',
        content: `Recipient first name: ${firstName}
Company: ${input.company}
Role: ${input.title}
Candidate: Jef Aerts (Lisbon, Native Dutch + Bilingual English, B2B paid social technical activation across NL/BE, Lean + Google Advanced Data Analytics certified, built 265-playbook Autonomous SSoT & Next.js/Supabase multi-LLM gateway).
Key match angles: ${(input.topReasons ?? []).join('; ') || 'B2B SaaS activation, technical troubleshooting, workflow systems'}.`,
      },
    ],
    maxOutputTokens: 220,
    temperature: 0.25,
    privateZdrOnly: true,
  });

  const fallbackDm = `Hi ${firstName}, I just applied for the ${input.title} role at ${input.company}. I run NL/BE technical ad-tech activation in Lisbon and recently built a 265-playbook SSoT + AI workflow portal from scratch. Happy to share a 2-minute walkthrough if helpful for your team.`;

  return {
    hiringManagerName: hmName,
    hiringManagerLinkedin: hmLinkedin,
    dmDraft: res.ok && !res.replay && res.content ? stripEmEnDashes(res.content) : fallbackDm,
  };
}
