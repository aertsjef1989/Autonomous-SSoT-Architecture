'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, CalendarRange, SlidersHorizontal } from 'lucide-react';

const NAV_ITEMS = [
  { href: '/finance', label: 'Cockpit', icon: LayoutDashboard },
  { href: '/finance/monthly', label: 'Monthly', icon: CalendarRange },
  { href: '/finance/settings', label: 'Settings & Net Worth', icon: SlidersHorizontal },
];

export default function FinanceNavBar({
  isOwnerLive,
  dbConfigured,
}: {
  isOwnerLive: boolean;
  dbConfigured: boolean;
}) {
  const pathname = usePathname();

  return (
    <nav className="rounded-t-xl border-b border-carbon-border bg-carbon-surface/90">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-5">
          <Link href="/finance" className="flex items-center gap-2 no-underline text-[#F4F6F5]">
            <span className="h-2.5 w-2.5 rounded-full bg-mint shadow-[0_0_10px_#34D399]" />
            <span className="text-sm font-semibold tracking-tight">Lisbon Finance OS // Pillar 4</span>
          </Link>

          <div className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium no-underline transition ${
                    active
                      ? 'bg-mint/15 text-mint'
                      : 'text-carbon-muted hover:bg-carbon-elevated hover:text-[#F4F6F5]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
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
    </nav>
  );
}
