'use client';
import { m as motion } from 'framer-motion';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DATA_SOURCE, useMe } from '@/lib/data';
import { Avatar } from './Avatar';
import { BeatGlyph } from './Beat';

interface Tab {
  href: string;
  label: string;
  match: (path: string) => boolean;
  icon: ReactNode;
}

const ICON_PROPS = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

// §1 nav: Home · Games · Leaderboard · Awards · Solutions. Profile, How points work, Sign out (and Admin) sit in the avatar menu.
const TABS: readonly Tab[] = [
  {
    href: '/',
    label: 'Home',
    match: (p) => p === '/',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M3 12h4l2-5 4 10 2-5h6" />
      </svg>
    ),
  },
  {
    href: '/games',
    label: 'Games',
    match: (p) => p.startsWith('/games') || p.startsWith('/challenge'),
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="2.5" y="7" width="19" height="11" rx="4" />
        <path d="M7 11v3M5.5 12.5h3M15.5 11.5h.01M18 13.5h.01" />
      </svg>
    ),
  },
  {
    href: '/leaderboard',
    label: 'Leaderboard',
    match: (p) => p.startsWith('/leaderboard'),
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10" />
      </svg>
    ),
  },
  {
    href: '/awards',
    label: 'Awards',
    match: (p) => p.startsWith('/awards'),
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7" />
      </svg>
    ),
  },
  {
    href: '/solutions',
    label: 'Solutions',
    match: (p) => p.startsWith('/solutions'),
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z" />
      </svg>
    ),
  },
];

export function SiteHeader({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg">
      <div className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_auto] items-center gap-4 px-4 sm:grid-cols-[1fr_auto_1fr] md:px-8">
        <Link href="/" className="flex items-center gap-2 justify-self-start font-semibold tracking-tight">
          <BeatGlyph className="text-accent-line" />
          AI Week
        </Link>

        <nav aria-label="Main" className="hidden sm:block">
          <ul className="flex items-center gap-1">
            {TABS.map((t) => {
              const active = t.match(pathname);
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative block rounded-lg px-3.5 py-1.5 text-sm transition-colors ${active ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-pill"
                        className="absolute inset-0 rounded-lg bg-surface"
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                      />
                    )}
                    <span className="relative">{t.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center gap-3 justify-self-end">
          {DATA_SOURCE === 'mock' && (
            <span
              className="hidden rounded-full border border-dashed border-line px-2 py-0.5 text-xs text-muted md:inline"
              title="Fake data with simulated live updates"
            >
              Preview data
            </span>
          )}
          <UserMenu isAdmin={isAdmin} />
        </div>
      </div>
    </header>
  );
}

function UserMenu({ isAdmin }: { isAdmin: boolean }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!me) return <span className="size-9 rounded-full bg-surface" aria-hidden />;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${me.name}`}
        onClick={() => setOpen((o) => !o)}
        className="grid size-9 place-items-center overflow-hidden rounded-full border border-line bg-surface"
      >
        <span className="translate-y-0.5">
          <Avatar id={me.avatarId} size={30} />
        </span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 w-56 rounded-xl border border-line bg-card p-1.5 shadow-lg shadow-black/5">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-semibold">{me.name}</p>
            {me.email && <p className="truncate text-xs text-muted">{me.email}</p>}
          </div>
          <div className="my-1 h-px bg-line" />
          <MenuLink href="/profile" onPick={() => setOpen(false)}>
            Profile
          </MenuLink>
          <MenuLink href="/points" onPick={() => setOpen(false)}>
            How points work
          </MenuLink>
          {isAdmin && (
            <MenuLink href="/admin" onPick={() => setOpen(false)}>
              Admin
            </MenuLink>
          )}
          {DATA_SOURCE === 'supabase' && (
            <form action="/auth/signout" method="post">
              <button type="submit" role="menuitem" className="block w-full rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface">
                Sign out
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function MenuLink({ href, onPick, children }: { href: string; onPick: () => void; children: ReactNode }) {
  return (
    <Link href={href} role="menuitem" onClick={onPick} className="block rounded-lg px-2.5 py-2 text-sm hover:bg-surface">
      {children}
    </Link>
  );
}

export function MobileTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] sm:hidden">
      <ul className="grid grid-cols-5">
        {TABS.map((t) => {
          const active = t.match(pathname);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${active ? 'font-semibold text-ink' : 'text-muted'}`}
              >
                {active && <motion.span layoutId="tab-bar" aria-hidden className="absolute inset-x-7 top-0 h-0.5 rounded-full bg-accent-line" />}
                {t.icon}
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
