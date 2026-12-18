import 'server-only';

export type ExtractionTier = 'ats_json' | 'jina' | 'crawl4ai' | 'firecrawl' | 'tavily' | 'snippet_only';

export interface ExtractedJd {
  text: string;
  tier: ExtractionTier;
}

const BLOCKED_HOSTS_RE =
  /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)/i;

export function assertSafeHttpsJobUrl(rawUrl: string): string {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (u.protocol !== 'https:') {
    throw new Error('Blocked non-HTTPS URL.');
  }
  const host = u.hostname.toLowerCase();
  if (BLOCKED_HOSTS_RE.test(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Blocked internal or private IP SSRF URL.');
  }
  return u.toString();
}

/**
 * 5-Tier Zero-Cost Full JD Extraction Waterfall:
 * 1) ATS JSON inline -> 2) Jina Reader -> 3) Crawl4AI -> 4) Firecrawl -> 5) Tavily
 */
export async function extractFullJd(url: string, inlineAtsText?: string): Promise<ExtractedJd> {
  if (inlineAtsText && inlineAtsText.trim().length >= 350) {
    return {
      text: inlineAtsText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 12_000),
      tier: 'ats_json',
    };
  }

  const safeUrl = assertSafeHttpsJobUrl(url);

  try {
    const headers: Record<string, string> = { Accept: 'text/plain' };
    if (process.env.JINA_API_KEY) headers.Authorization = `Bearer ${process.env.JINA_API_KEY}`;
    const res = await fetch(`https://r.jina.ai/${safeUrl}`, {
      headers,
      signal: AbortSignal.timeout(12_000),
    });
    if (res.ok) {
      const md = (await res.text()).trim();
      if (md.length >= 400 && !/enable javascript|access denied|cloudflare/i.test(md.slice(0, 400))) {
        return { text: md.slice(0, 12_000), tier: 'jina' };
      }
    }
  } catch {
    /* fall through */
  }

  if (process.env.CRAWL4AI_API_KEY) {
    try {
      const endpoint = process.env.CRAWL4AI_SELF_HOSTED_URL || 'https://api.crawl4ai.com/v1/crawl';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.CRAWL4AI_API_KEY}`,
        },
        body: JSON.stringify({ urls: [safeUrl], output_format: 'markdown' }),
        signal: AbortSignal.timeout(18_000),
      });
      if (res.ok) {
        const json = (await res.json()) as { markdown?: string; results?: Array<{ markdown?: string }> };
        const md = (json.markdown || json.results?.[0]?.markdown || '').trim();
        if (md.length >= 400) return { text: md.slice(0, 12_000), tier: 'crawl4ai' };
      }
    } catch {
      /* fall through */
    }
  }

  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`,
        },
        body: JSON.stringify({ url: safeUrl, formats: ['markdown'] }),
        signal: AbortSignal.timeout(18_000),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { markdown?: string } };
        const md = (json.data?.markdown || '').trim();
        if (md.length >= 400) return { text: md.slice(0, 12_000), tier: 'firecrawl' };
      }
    } catch {
      /* fall through */
    }
  }

  if (process.env.TAVILY_API_KEY) {
    try {
      const res = await fetch('https://api.tavily.com/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, urls: [safeUrl] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const json = (await res.json()) as { results?: Array<{ raw_content?: string }> };
        const md = (json.results?.[0]?.raw_content || '').trim();
        if (md.length >= 300) return { text: md.slice(0, 12_000), tier: 'tavily' };
      }
    } catch {
      /* fall through */
    }
  }

  return { text: inlineAtsText ?? '', tier: 'snippet_only' };
}
