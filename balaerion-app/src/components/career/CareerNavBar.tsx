'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function CareerNavBar({
  isOwnerLive,
  dbConfigured = false,
}: {
  isOwnerLive: boolean;
  dbConfigured?: boolean;
}) {
  const pathname = usePathname();
  const links = [
    { href: '/career', label: 'Cockpit' },
    { href: '/career/applications', label: 'Pipeline & Offer Sim' },
    { href: '/career/clip', label: 'Clipper' },
    { href: '/career/press/manual-draft', label: 'CV Studio' },
    { href: '/career/settings', label: 'Watchlist & Bookmarklet' },
  ];

  return (
    <header className="rounded-t-xl border-b border-carbon-border bg-carbon-surface/90 px-5 py-3">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-5">
          <span className="font-mono text-sm font-semibold tracking-wider text-mint">
            CAREER OS // PILLAR 5
          </span>
          <nav className="flex flex-wrap items-center gap-2 text-xs">
            {links.map((l) => {
              const active = pathname === l.href || (l.href.includes('/press/') && pathname.startsWith('/career/press'));
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`rounded-lg px-2.5 py-1.5 no-underline transition ${
                    active
                      ? 'bg-mint/15 font-semibold text-mint'
                      : 'text-carbon-muted hover:bg-carbon-elevated hover:text-white'
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <span
          className={`rounded-full px-3 py-1 font-mono text-[11px] ${
            isOwnerLive && dbConfigured
              ? 'border border-mint/40 bg-mint/10 text-mint'
              : 'border border-amber-warn/40 bg-amber-warn/10 text-amber-warn'
          }`}
        >
          {isOwnerLive
            ? dbConfigured
              ? 'OWNER LIVE (PRIVATE OPS)'
              : 'OWNER LIVE (DEMO FALLBACK - DB UNSET)'
            : 'PUBLIC DEMO MODE'}
        </span>
      </div>
    </header>
  );
}
