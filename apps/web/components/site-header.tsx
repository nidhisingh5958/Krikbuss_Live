'use client';

import {
  Home,
  Layers,
  LogOut,
  Menu,
  MessageSquare,
  Radio,
  ShieldAlert,
  Trophy,
  UserCircle2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { useAuthStore } from '@/store/auth.store';
import { useUiStore } from '@/store/ui.store';
import type { NavItem } from '@/types/navigation';

const PRIMARY_NAV: NavItem[] = [
  { href: '/', label: 'Home' },
  { href: '/matches', label: 'Matches' },
  { href: '/predictions', label: 'Predictions' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/fan-zone', label: 'Fan Zone' },
  { href: '/profile', label: 'Profile' },
];

const MOBILE_BOTTOM_NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/matches', label: 'Matches', icon: Radio },
  { href: '/predictions', label: 'Predict', icon: Layers },
  { href: '/leaderboard', label: 'Ranks', icon: Trophy },
  { href: '/fan-zone', label: 'Chat', icon: MessageSquare },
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
    <>
      <header className="sticky top-0 z-40 border-b border-border-subtle bg-canvas/95 backdrop-blur-md">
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

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {PRIMARY_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
                  isActive(item.href)
                    ? 'bg-surface-elevated font-medium text-pitch'
                    : 'text-text-secondary hover:bg-surface hover:text-text-primary',
                )}
              >
                {item.label}
              </Link>
            ))}
            {status === 'authenticated' && user?.role === 'ADMIN' ? (
              <Link
                href="/admin/moderation"
                aria-current={isActive('/admin/moderation') ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors',
                  isActive('/admin/moderation')
                    ? 'bg-surface-elevated font-medium text-pitch'
                    : 'text-text-secondary hover:bg-surface hover:text-text-primary',
                )}
              >
                <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
                Admin
              </Link>
            ) : null}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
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

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href="/matches/demo"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-pitch/40 bg-pitch-soft/50 px-2.5 py-1.5 font-mono text-[11px] font-medium text-pitch"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pitch" />
              LIVE
            </Link>
            <button
              type="button"
              onClick={toggleMobileNav}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-surface text-text-primary"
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
        </div>

        {isMobileNavOpen ? (
          <div className="border-t border-border-subtle bg-surface px-4 py-3 lg:hidden">
            <nav className="flex flex-col gap-1" aria-label="Mobile menu">
              {PRIMARY_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={cn(
                    'rounded-md px-3 py-2 text-sm',
                    isActive(item.href)
                      ? 'bg-surface-elevated font-medium text-pitch'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  {item.label}
                </Link>
              ))}
              {status === 'authenticated' && user?.role === 'ADMIN' ? (
                <Link
                  href="/admin/moderation"
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
                    isActive('/admin/moderation')
                      ? 'bg-surface-elevated font-medium text-pitch'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
                  Admin Moderation
                </Link>
              ) : null}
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

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Quick mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 py-2.5 text-[10px] font-medium transition-colors',
                  active ? 'text-pitch' : 'text-text-muted hover:text-text-primary',
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={active ? 2 : 1.75} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
