'use client';

import { LogOut, Menu, Radio, UserCircle2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { useAuthStore } from '@/store/auth.store';
import { useUiStore } from '@/store/ui.store';
import type { NavItem } from '@/types/navigation';

const PRIMARY_NAV: NavItem[] = [
  { href: '/matches', label: 'Matches' },
  { href: '/predictions', label: 'Predictions' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/fan-zone', label: 'Fan Zone' },
  { href: '/profile', label: 'Profile' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { isMobileNavOpen, toggleMobileNav, setMobileNavOpen } = useUiStore();
  const { user, status, logout } = useAuthStore();

  const isActive = (href: string): boolean => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleLogout = async () => {
    setMobileNavOpen(false);
    await logout();
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-text-primary"
          onClick={() => setMobileNavOpen(false)}
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-pitch/40 bg-pitch-soft/60 text-pitch">
            <Radio className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <span className="whitespace-nowrap">
            Krikbuzz <span className="text-pitch">Live</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {PRIMARY_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
                isActive(item.href)
                  ? 'bg-surface-elevated text-text-primary'
                  : 'text-text-secondary hover:bg-surface hover:text-text-primary',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          {status === 'authenticated' && user ? (
            <>
              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-sm text-text-primary transition-colors hover:bg-surface-elevated"
              >
                <UserCircle2 className="h-4 w-4 text-pitch" strokeWidth={1.75} />
                <span className="max-w-[140px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="whitespace-nowrap rounded-md bg-pitch px-3.5 py-1.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 active:scale-[0.98]"
              >
                Sign up
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={toggleMobileNav}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-surface text-text-primary md:hidden"
          aria-expanded={isMobileNavOpen}
          aria-label={isMobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {isMobileNavOpen ? (
            <X className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Menu className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {isMobileNavOpen ? (
        <div className="border-t border-border-subtle bg-surface px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {PRIMARY_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  'rounded-md px-3 py-2 text-sm',
                  isActive(item.href)
                    ? 'bg-surface-elevated text-text-primary'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 flex items-center gap-2 border-t border-border-subtle pt-3">
              {status === 'authenticated' && user ? (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex-1 rounded-md border border-border-subtle px-3 py-2 text-center text-sm text-text-primary"
                >
                  Sign out ({user.name})
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileNavOpen(false)}
                    className="flex-1 rounded-md border border-border-subtle px-3 py-2 text-center text-sm text-text-primary"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setMobileNavOpen(false)}
                    className="flex-1 rounded-md bg-pitch px-3 py-2 text-center text-sm font-medium text-canvas"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
