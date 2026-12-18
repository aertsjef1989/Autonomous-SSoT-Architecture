'use client';

import { useEffect, useState } from 'react';
import { Copy, Check } from 'lucide-react';

/**
 * Copyable zero-secret Chrome Bookmarklet card (Owner Live only).
 * Opens `/career/clip?url=...&title=...` using the browser's existing HttpOnly owner cookie,
 * completely bypassing LinkedIn/Indeed CSP without embedding any secret in JS.
 */
export function BookmarkletCard() {
  const [origin, setOrigin] = useState('https://your-domain.vercel.app');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const bookmarkletCode = `javascript:(()=>{window.open('${origin}/career/clip?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank','noopener');})();`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(bookmarkletCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard error */
    }
  }

  return (
    <section className="rounded-xl border border-mint/30 bg-carbon-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-sm font-semibold text-white">Chrome Bookmarklet Clipper (Zero Embedded Secrets)</h2>
          <p className="mt-1 mb-0 text-xs text-carbon-muted">
            Create a Chrome bookmark and paste the code below as the URL. Clicking it on LinkedIn, Indeed, or any ATS page opens /career/clip authenticated via your existing HttpOnly Owner cookie.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-mint px-3 py-2 text-xs font-semibold text-carbon-bg"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy Bookmarklet'}
        </button>
      </div>
      <pre className="mt-3 mb-0 overflow-x-auto rounded-lg border border-carbon-border bg-carbon-bg p-3 font-mono text-[11px] text-mint">
        {bookmarkletCode}
      </pre>
    </section>
  );
}
