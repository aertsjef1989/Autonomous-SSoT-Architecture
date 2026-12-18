import 'server-only';
import {
  buildAtsFeedUrl,
  isValidAtsSlug,
  JSEARCH_DAILY_QUERIES,
  ZERO_KEY_REMOTE_FEEDS,
  type AtsProvider,
} from './ats-engine';

export interface RawJobCandidate {
  watchlistId?: string;
  externalJobId?: string;
  company: string;
  title: string;
  location: string;
  applyUrl: string;
  sourceType:
    | 'ats_direct'
    | 'jsearch'
    | 'adzuna'
    | 'jooble'
    | 'arbeitnow'
    | 'remotive'
    | 'jobicy'
    | 'himalayas'
    | 'serper_dork'
    | 'themuse'
    | 'manual';
  sourceAts: string;
  inlineJd?: string;
  publishedAt?: Date | null;
}

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (typeof val === 'number') {
    const ms = val < 10_000_000_000 ? val * 1000 : val;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tag: string): string {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
  return m ? decodeXmlEntities(m[1]) : '';
}

function isSafeHttps(url: string | undefined | null): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses ALL 8 zero-key direct ATS feed formats:
 * Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Personio XML, Teamtailor RSS.
 */
export function parseAtsBoardResponse(
  provider: AtsProvider,
  slug: string,
  company: string,
  rawBody: string,
  watchlistId?: string
): RawJobCandidate[] {
  const out: RawJobCandidate[] = [];
  if (!isValidAtsSlug(slug)) return out;

  try {
    if (provider === 'greenhouse') {
      const data = JSON.parse(rawBody) as {
        jobs?: Array<{
          id?: string | number;
          title?: string;
          location?: { name?: string };
          absolute_url?: string;
          content?: string;
          updated_at?: string;
        }>;
      };
      for (const j of data.jobs ?? []) {
        if (!j.title || !isSafeHttps(j.absolute_url)) continue;
        out.push({
          watchlistId,
          externalJobId: j.id ? String(j.id) : undefined,
          company,
          title: j.title,
          location: j.location?.name ?? 'Remote',
          applyUrl: j.absolute_url,
          sourceType: 'ats_direct',
          sourceAts: 'greenhouse',
          inlineJd: j.content,
          publishedAt: safeDate(j.updated_at),
        });
      }
      return out;
    }

    if (provider === 'lever') {
      const data = JSON.parse(rawBody) as Array<{
        id?: string;
        text?: string;
        categories?: { location?: string };
        hostedUrl?: string;
        descriptionPlain?: string;
        createdAt?: number;
      }>;
      for (const j of Array.isArray(data) ? data : []) {
        if (!j.text || !isSafeHttps(j.hostedUrl)) continue;
        out.push({
          watchlistId,
          externalJobId: j.id,
          company,
          title: j.text,
          location: j.categories?.location ?? 'Remote',
          applyUrl: j.hostedUrl,
          sourceType: 'ats_direct',
          sourceAts: 'lever',
          inlineJd: j.descriptionPlain,
          publishedAt: safeDate(j.createdAt),
        });
      }
      return out;
    }

    if (provider === 'ashby') {
      const data = JSON.parse(rawBody) as {
        jobs?: Array<{
          id?: string;
          title?: string;
          location?: string;
          jobUrl?: string;
          applyUrl?: string;
          descriptionPlain?: string;
          descriptionHtml?: string;
          publishedAt?: string;
        }>;
      };
      for (const j of data.jobs ?? []) {
        const url = j.jobUrl || j.applyUrl;
        if (!j.title || !isSafeHttps(url)) continue;
        out.push({
          watchlistId,
          externalJobId: j.id,
          company,
          title: j.title,
          location: j.location || 'Remote',
          applyUrl: url,
          sourceType: 'ats_direct',
          sourceAts: 'ashby',
          inlineJd: j.descriptionPlain || j.descriptionHtml,
          publishedAt: safeDate(j.publishedAt),
        });
      }
      return out;
    }

    if (provider === 'workable') {
      const data = JSON.parse(rawBody) as {
        jobs?: Array<{
          shortcode?: string;
          title?: string;
          city?: string;
          country?: string;
          telecommuting?: boolean;
          url?: string;
          published_on?: string;
        }>;
      };
      for (const j of data.jobs ?? []) {
        const url = j.url || (j.shortcode ? `https://apply.workable.com/${slug}/j/${j.shortcode}/` : '');
        if (!j.title || !isSafeHttps(url)) continue;
        const loc = [j.city, j.country, j.telecommuting ? 'Remote' : ''].filter(Boolean).join(', ') || 'Remote';
        out.push({
          watchlistId,
          externalJobId: j.shortcode,
          company,
          title: j.title,
          location: loc,
          applyUrl: url,
          sourceType: 'ats_direct',
          sourceAts: 'workable',
          publishedAt: safeDate(j.published_on),
        });
      }
      return out;
    }

    if (provider === 'smartrecruiters') {
      const data = JSON.parse(rawBody) as {
        content?: Array<{
          id?: string;
          name?: string;
          location?: { city?: string; country?: string; remote?: boolean };
          ref?: string;
          releasedDate?: string;
        }>;
      };
      for (const j of data.content ?? []) {
        const url = j.id ? `https://jobs.smartrecruiters.com/${slug}/${j.id}` : '';
        if (!j.name || !isSafeHttps(url)) continue;
        const loc =
          [j.location?.city, j.location?.country, j.location?.remote ? 'Remote' : ''].filter(Boolean).join(', ') ||
          'Remote';
        out.push({
          watchlistId,
          externalJobId: j.id,
          company,
          title: j.name,
          location: loc,
          applyUrl: url,
          sourceType: 'ats_direct',
          sourceAts: 'smartrecruiters',
          publishedAt: safeDate(j.releasedDate),
        });
      }
      return out;
    }

    if (provider === 'recruitee') {
      const data = JSON.parse(rawBody) as {
        offers?: Array<{
          id?: number | string;
          title?: string;
          location?: string;
          careers_url?: string;
          description?: string;
          published_at?: string;
        }>;
      };
      for (const j of data.offers ?? []) {
        if (!j.title || !isSafeHttps(j.careers_url)) continue;
        out.push({
          watchlistId,
          externalJobId: j.id ? String(j.id) : undefined,
          company,
          title: j.title,
          location: j.location || 'Remote',
          applyUrl: j.careers_url,
          sourceType: 'ats_direct',
          sourceAts: 'recruitee',
          inlineJd: j.description,
          publishedAt: safeDate(j.published_at),
        });
      }
      return out;
    }

    if (provider === 'personio') {
      const positions = rawBody.match(/<position>[\s\S]*?<\/position>/gi) ?? [];
      for (const pos of positions) {
        const id = extractXmlTag(pos, 'id');
        const title = extractXmlTag(pos, 'name');
        const office = extractXmlTag(pos, 'office') || 'Remote Europe';
        const created = extractXmlTag(pos, 'createdAt');
        const desc = extractXmlTag(pos, 'jobDescriptions');
        const url = id ? `https://${slug}.jobs.personio.de/job/${id}` : '';
        if (!title || !isSafeHttps(url)) continue;
        out.push({
          watchlistId,
          externalJobId: id || undefined,
          company,
          title,
          location: office,
          applyUrl: url,
          sourceType: 'ats_direct',
          sourceAts: 'personio',
          inlineJd: desc,
          publishedAt: safeDate(created),
        });
      }
      return out;
    }

    if (provider === 'teamtailor') {
      const items = rawBody.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
      for (const item of items) {
        const title = extractXmlTag(item, 'title');
        const link = extractXmlTag(item, 'link');
        const desc = extractXmlTag(item, 'description');
        const pubDate = extractXmlTag(item, 'pubDate');
        const loc = extractXmlTag(item, 'tt:location') || extractXmlTag(item, 'location') || 'Remote EMEA';
        if (!title || !isSafeHttps(link)) continue;
        out.push({
          watchlistId,
          company,
          title,
          location: loc,
          applyUrl: link,
          sourceType: 'ats_direct',
          sourceAts: 'teamtailor',
          inlineJd: desc,
          publishedAt: safeDate(pubDate),
        });
      }
      return out;
    }
  } catch {
    return out;
  }

  return out;
}

/**
 * Polls up to 25 active ATS watchlist boards concurrently (`AbortSignal.timeout(6000)` + `Promise.allSettled`).
 */
export async function pollAtsWatchlistBoards(
  boards: Array<{ id: string; company: string; ats_provider: string; ats_slug: string; consecutive_404s?: number | null }>,
  onBoardStatus?: (boardId: string, status: { is404: boolean; next404Count: number }) => Promise<void>
): Promise<RawJobCandidate[]> {
  const candidates: RawJobCandidate[] = [];
  const slice = boards.slice(0, 25);

  await Promise.allSettled(
    slice.map(async (b) => {
      try {
        const feedUrl = buildAtsFeedUrl(b.ats_provider as AtsProvider, b.ats_slug);
        const res = await fetch(feedUrl, { signal: AbortSignal.timeout(6_000) });
        if (res.status === 404) {
          const next404 = (b.consecutive_404s ?? 0) + 1;
          await onBoardStatus?.(b.id, { is404: true, next404Count: next404 });
          return;
        }
        await onBoardStatus?.(b.id, { is404: false, next404Count: 0 });
        if (!res.ok) return;
        const text = await res.text();
        const parsed = parseAtsBoardResponse(b.ats_provider as AtsProvider, b.ats_slug, b.company, text, b.id);
        candidates.push(...parsed);
      } catch {
        /* isolate single board timeout */
      }
    })
  );

  return candidates;
}

/**
 * Polls all 5 zero-key remote job feeds (Arbeitnow, Himalayas nl/en, Jobicy europe, Remotive <=4/day, The Muse).
 */
export async function pollZeroKeyRemoteFeeds(): Promise<RawJobCandidate[]> {
  const out: RawJobCandidate[] = [];

  await Promise.allSettled(
    ZERO_KEY_REMOTE_FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, { signal: AbortSignal.timeout(6_000) });
        if (!res.ok) return;
        const json = (await res.json()) as Record<string, unknown>;

        if (feed.name === 'arbeitnow') {
          const rows = (json.data as Array<{ company_name?: string; title?: string; location?: string; url?: string; description?: string; created_at?: number }>) ?? [];
          for (const j of rows) {
            if (!j.title || !j.company_name || !isSafeHttps(j.url)) continue;
            out.push({
              company: j.company_name,
              title: j.title,
              location: j.location || 'Remote Europe',
              applyUrl: j.url,
              sourceType: 'arbeitnow',
              sourceAts: 'arbeitnow',
              inlineJd: j.description,
              publishedAt: safeDate(j.created_at),
            });
          }
        } else if (feed.name === 'himalayas') {
          const rows = (json.jobs as Array<{ companyName?: string; title?: string; locationRestrictions?: string[]; applicationLink?: string; description?: string; pubDate?: number }>) ?? [];
          for (const j of rows) {
            if (!j.title || !j.companyName || !isSafeHttps(j.applicationLink)) continue;
            out.push({
              company: j.companyName,
              title: j.title,
              location: j.locationRestrictions?.join(', ') || 'Remote EMEA',
              applyUrl: j.applicationLink,
              sourceType: 'himalayas',
              sourceAts: 'himalayas',
              inlineJd: j.description,
              publishedAt: safeDate(j.pubDate),
            });
          }
        } else if (feed.name === 'jobicy') {
          const rows = (json.jobs as Array<{ companyName?: string; jobTitle?: string; jobGeo?: string; url?: string; jobDescription?: string; pubDate?: string }>) ?? [];
          for (const j of rows) {
            if (!j.jobTitle || !j.companyName || !isSafeHttps(j.url)) continue;
            out.push({
              company: j.companyName,
              title: j.jobTitle,
              location: j.jobGeo || 'Remote Europe',
              applyUrl: j.url,
              sourceType: 'jobicy',
              sourceAts: 'jobicy',
              inlineJd: j.jobDescription,
              publishedAt: safeDate(j.pubDate),
            });
          }
        } else if (feed.name.startsWith('remotive')) {
          const rows = (json.jobs as Array<{ company_name?: string; title?: string; candidate_required_location?: string; url?: string; description?: string; publication_date?: string }>) ?? [];
          for (const j of rows) {
            if (!j.title || !j.company_name || !isSafeHttps(j.url)) continue;
            out.push({
              company: j.company_name,
              title: j.title,
              location: j.candidate_required_location || 'Remote',
              applyUrl: j.url,
              sourceType: 'remotive',
              sourceAts: 'remotive',
              inlineJd: j.description,
              publishedAt: safeDate(j.publication_date),
            });
          }
        } else if (feed.name === 'themuse') {
          const rows = (json.results as Array<{ company?: { name?: string }; name?: string; locations?: Array<{ name?: string }>; refs?: { landing_page?: string }; contents?: string; publication_date?: string }>) ?? [];
          for (const j of rows) {
            const url = j.refs?.landing_page;
            if (!j.name || !j.company?.name || !isSafeHttps(url)) continue;
            out.push({
              company: j.company.name,
              title: j.name,
              location: j.locations?.map((l) => l.name).filter(Boolean).join(', ') || 'Remote',
              applyUrl: url,
              sourceType: 'themuse',
              sourceAts: 'themuse',
              inlineJd: j.contents,
              publishedAt: safeDate(j.publication_date),
            });
          }
        }
      } catch {
        /* isolate single feed error */
      }
    })
  );

  return out;
}

/**
 * Optional keyed aggregators (JSearch cap 6/day, Adzuna NL/BE/DE/UK, Jooble PT/NL/UK).
 * Silently no-op when respective API keys are unset.
 */
export async function pollOptionalKeyedAggregators(): Promise<RawJobCandidate[]> {
  const out: RawJobCandidate[] = [];
  const tasks: Promise<void>[] = [];

  // 1. JSearch (cap 6/day)
  const jsearchKey = (process.env.RAPIDAPI_JSEARCH_KEY ?? '').trim();
  if (jsearchKey) {
    for (const q of JSEARCH_DAILY_QUERIES.slice(0, 6)) {
      tasks.push(
        (async () => {
          try {
            const url = `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(q.query)}&date_posted=${q.date_posted}&num_pages=1`;
            const res = await fetch(url, {
              headers: {
                'x-rapidapi-key': jsearchKey,
                'x-rapidapi-host': 'jsearch.p.rapidapi.com',
              },
              signal: AbortSignal.timeout(6_000),
            });
            if (!res.ok) return;
            const json = (await res.json()) as {
              data?: Array<{
                employer_name?: string;
                job_title?: string;
                job_city?: string;
                job_country?: string;
                job_apply_link?: string;
                job_description?: string;
                job_posted_at_datetime_utc?: string;
              }>;
            };
            for (const j of json.data ?? []) {
              if (!j.employer_name || !j.job_title || !isSafeHttps(j.job_apply_link)) continue;
              out.push({
                company: j.employer_name,
                title: j.job_title,
                location: [j.job_city, j.job_country].filter(Boolean).join(', ') || 'Remote EMEA',
                applyUrl: j.job_apply_link,
                sourceType: 'jsearch',
                sourceAts: 'jsearch',
                inlineJd: j.job_description,
                publishedAt: safeDate(j.job_posted_at_datetime_utc),
              });
            }
          } catch {
            /* non-fatal */
          }
        })()
      );
    }
  }

  // 2. Adzuna (NL, BE, DE, GB)
  const adzunaId = (process.env.ADZUNA_APP_ID ?? '').trim();
  const adzunaKey = (process.env.ADZUNA_APP_KEY ?? '').trim();
  if (adzunaId && adzunaKey) {
    for (const country of ['nl', 'be', 'de', 'gb'] as const) {
      tasks.push(
        (async () => {
          try {
            const url = `https://api.adzuna.com/v1/api/jobs/${country}/search/1?app_id=${encodeURIComponent(adzunaId)}&app_key=${encodeURIComponent(adzunaKey)}&results_per_page=15&what=${encodeURIComponent('customer success OR onboarding OR revops')}`;
            const res = await fetch(url, { signal: AbortSignal.timeout(6_000) });
            if (!res.ok) return;
            const json = (await res.json()) as {
              results?: Array<{
                company?: { display_name?: string };
                title?: string;
                location?: { display_name?: string };
                redirect_url?: string;
                description?: string;
                created?: string;
              }>;
            };
            for (const j of json.results ?? []) {
              if (!j.title || !j.company?.display_name || !isSafeHttps(j.redirect_url)) continue;
              out.push({
                company: j.company.display_name,
                title: j.title,
                location: j.location?.display_name || country.toUpperCase(),
                applyUrl: j.redirect_url,
                sourceType: 'adzuna',
                sourceAts: `adzuna_${country}`,
                inlineJd: j.description,
                publishedAt: safeDate(j.created),
              });
            }
          } catch {
            /* non-fatal */
          }
        })()
      );
    }
  }

  // 3. Jooble (PT, NL, UK)
  const joobleConfigs: Array<{ country: string; key: string; location: string }> = [
    { country: 'pt', key: (process.env.JOOBLE_API_KEY_PT ?? '').trim(), location: 'Lisbon' },
    { country: 'nl', key: (process.env.JOOBLE_API_KEY_NL ?? '').trim(), location: 'Netherlands' },
    { country: 'uk', key: (process.env.JOOBLE_API_KEY_UK ?? '').trim(), location: 'Remote EMEA' },
  ];
  for (const jc of joobleConfigs) {
    if (!jc.key) continue;
    tasks.push(
      (async () => {
        try {
          const res = await fetch(`https://jooble.org/api/${encodeURIComponent(jc.key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keywords: 'Customer Success Onboarding RevOps', location: jc.location }),
            signal: AbortSignal.timeout(6_000),
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            jobs?: Array<{ company?: string; title?: string; location?: string; link?: string; snippet?: string; updated?: string }>;
          };
          for (const j of json.jobs ?? []) {
            if (!j.title || !j.company || !isSafeHttps(j.link)) continue;
            out.push({
              company: j.company,
              title: j.title,
              location: j.location || jc.location,
              applyUrl: j.link,
              sourceType: 'jooble',
              sourceAts: `jooble_${jc.country}`,
              inlineJd: j.snippet,
              publishedAt: safeDate(j.updated),
            });
          }
        } catch {
          /* non-fatal */
        }
      })()
    );
  }

  await Promise.allSettled(tasks);
  return out;
}
