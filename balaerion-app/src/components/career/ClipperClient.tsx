'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, Scissors } from 'lucide-react';

export function ClipperClient({
  isOwnerLive,
  initialUrl,
  initialTitle,
}: {
  isOwnerLive: boolean;
  initialUrl: string;
  initialTitle: string;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState(initialTitle);
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('Remote EMEA / Lisbon');
  const [pastedJd, setPastedJd] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<string | null>(null);

  async function handleClip(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwnerLive) return;
    setBusy(true);
    setError(null);
    setResultSummary(null);

    try {
      const res = await fetch('/api/career/clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          title: title.trim() || undefined,
          company: company.trim() || undefined,
          location: location.trim() || undefined,
          pastedJd: pastedJd.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || `Clip failed (HTTP ${res.status}).`);
        return;
      }

      if (!data.persisted && typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(
            `balaerion_clip_${data.jobId}`,
            JSON.stringify({
              company: company || 'Clipped Role',
              title: title || 'Clipped Opportunity',
              jdText: pastedJd,
              tailored: data.tailored,
              fitScore: data.fitScore,
            })
          );
        } catch {
          /* ignore storage errors */
        }
      }

      setResultSummary(`Fit ${data.fitScore}% (via ${data.extractionTier}). Redirecting to Signal Press CV Studio...`);
      router.push(data.redirectUrl);
    } catch {
      setError('Network error running bookmarklet clipper.');
    } finally {
      setBusy(false);
    }
  }

  if (!isOwnerLive) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-8 text-zinc-100">
        <div className="rounded-xl border border-amber-warn/40 bg-carbon-surface p-6">
          <h1 className="mt-0 mb-2 text-lg font-semibold">Career Bookmarklet Clipper (Owner-Only)</h1>
          <p className="m-0 text-sm text-amber-warn">
            Public Demo Mode active. Unlock your Owner session via /admin first so the CSP-safe bookmarklet can authenticate via your HttpOnly cookie.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-6 text-zinc-100">
      <form
        onSubmit={handleClip}
        className="space-y-4 rounded-xl border border-carbon-border bg-carbon-surface p-6"
      >
        <div className="flex items-center gap-2">
          <Scissors className="h-4 w-4 text-mint" />
          <h1 className="m-0 text-lg font-semibold">CSP-Safe Job Clipper -&gt; Signal Press CV</h1>
        </div>
        <p className="m-0 text-xs text-carbon-muted">
          Authenticates via your existing HttpOnly Owner cookie (zero secrets embedded in bookmarklet JS). Runs 5-tier JD extraction, career:triage, career:cv_tailor, and opens /career/press/[jobId].
        </p>

        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="text-carbon-muted">Job Posting HTTPS URL</span>
            <input
              type="url"
              required
              placeholder="https://boards.greenhouse.io/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2 font-mono"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="text-carbon-muted">Role Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="GTM Systems Specialist"
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Company (optional)</span>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Auto-inferred from domain"
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
              />
            </label>
            <label className="block">
              <span className="text-carbon-muted">Location</span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-carbon-muted">Optional Pasted JD (if LinkedIn/Indeed login wall blocks scraper)</span>
            <textarea
              rows={5}
              value={pastedJd}
              onChange={(e) => setPastedJd(e.target.value)}
              placeholder="Paste full JD text here as optional override..."
              className="mt-1 w-full rounded-lg border border-carbon-border bg-carbon-bg px-3 py-2"
            />
          </label>
        </div>

        {error && <p className="m-0 text-xs text-crimson-alert">{error}</p>}
        {resultSummary && <p className="m-0 text-xs text-mint">{resultSummary}</p>}

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg border-0 bg-mint px-4 py-2.5 text-xs font-semibold text-carbon-bg disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {busy ? 'Extracting, Triaging & Tailoring CV...' : 'Clip Role & Generate Tailored CV'}
        </button>
      </form>
    </div>
  );
}
