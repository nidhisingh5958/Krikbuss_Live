'use client';

import { userProfileUpdateSchema, type User } from '@krikbuzz/shared';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Check,
  Layers,
  Loader2,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  UserCircle2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError } from '@/services/api-client';
import { fetchGlobalLeaderboard } from '@/services/leaderboard';
import { fetchMyPredictions } from '@/services/predictions';
import { fetchMyProfile, updateMyProfile } from '@/services/users';
import { useAuthStore } from '@/store/auth.store';

export function ProfilePanel() {
  const router = useRouter();
  const { status, logout, setUser } = useAuthStore();

  const [profile, setProfile] = useState<User | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const statsQuery = useQuery({
    queryKey: ['global-leaderboard', 'profile-summary', status],
    queryFn: () => fetchGlobalLeaderboard({ limit: 50, offset: 0 }),
    enabled: status === 'authenticated',
    staleTime: 20_000,
  });

  const myPredsQuery = useQuery({
    queryKey: ['my-predictions', 'demo', 'profile-recent', status],
    queryFn: () => fetchMyPredictions('demo', { limit: 5, offset: 0 }),
    enabled: status === 'authenticated',
    staleTime: 15_000,
  });

  const myStanding = statsQuery.data?.currentUserEntry ?? null;
  const recentPreds = myPredsQuery.data?.predictions ?? [];

  useEffect(() => {
    if (status === 'authenticated') {
      setLoadingProfile(true);
      fetchMyProfile()
        .then(({ user }) => {
          setProfile(user);
          setName(user.name);
          setAvatarUrl(user.avatarUrl ?? '');
        })
        .catch((error: unknown) => {
          setErrorMessage(
            error instanceof ApiClientError ? error.message : 'Could not load profile details.',
          );
        })
        .finally(() => {
          setLoadingProfile(false);
        });
    } else if (status === 'unauthenticated') {
      setLoadingProfile(false);
    }
  }, [status]);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const payload = {
      name: name.trim(),
      avatarUrl: avatarUrl.trim().length > 0 ? avatarUrl.trim() : null,
    };

    const parsed = userProfileUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Invalid profile values');
      return;
    }

    setSaving(true);
    try {
      const { user } = await updateMyProfile(parsed.data);
      setProfile(user);
      setName(user.name);
      setAvatarUrl(user.avatarUrl ?? '');
      setUser({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
      });
      setSuccessMessage('Profile updated.');
    } catch (error) {
      setErrorMessage(error instanceof ApiClientError ? error.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  if (status === 'idle' || status === 'loading' || loadingProfile) {
    return (
      <section className="mx-auto flex w-full max-w-2xl items-center justify-center px-4 py-20 text-sm text-text-secondary">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
        Loading profile...
      </section>
    );
  }

  if (status !== 'authenticated' || !profile) {
    return (
      <section className="mx-auto w-full max-w-lg px-4 py-16 sm:px-6">
        <div className="rounded-lg border border-border-subtle bg-surface p-8 text-center">
          <UserCircle2 className="mx-auto h-10 w-10 text-text-muted" strokeWidth={1.5} />
          <h1 className="mt-4 text-xl font-semibold text-text-primary">Sign in required</h1>
          <p className="mt-2 text-sm text-text-secondary">
            Your profile is protected. Sign in or create a fan account to view and edit your
            details.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href="/login"
              className="rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas transition-opacity hover:opacity-90"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-md border border-border-strong bg-surface-elevated px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-canvas"
            >
              Create account
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <div className="rounded-lg border border-border-subtle bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-md border border-pitch/40 bg-pitch-soft/60 text-pitch">
              <UserCircle2 className="h-6 w-6" strokeWidth={1.75} />
            </span>
            <div>
              <h1 className="text-xl font-semibold text-text-primary">{profile.name}</h1>
              <p className="font-mono text-xs text-text-secondary">{profile.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface-elevated px-2.5 py-1 font-mono text-xs text-pitch">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              {profile.role}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle px-3 py-1.5 text-xs text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              Sign out
            </button>
          </div>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-5 rounded-md border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-200"
          >
            {errorMessage}
          </div>
        ) : null}

        {successMessage ? (
          <div
            role="status"
            className="mt-5 flex items-center gap-2 rounded-md border border-pitch/40 bg-pitch-soft/40 px-3.5 py-2.5 text-sm text-emerald-200"
          >
            <Check className="h-4 w-4 text-pitch" strokeWidth={2} />
            {successMessage}
          </div>
        ) : null}

        <form onSubmit={(event) => void handleSave(event)} className="mt-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="block text-sm font-medium text-text-primary">
              Display name
            </label>
            <input
              id="profile-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={saving}
              className="w-full rounded-md border border-border-strong bg-canvas px-3.5 py-2.5 text-sm text-text-primary focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-avatar" className="block text-sm font-medium text-text-primary">
              Avatar URL
            </label>
            <input
              id="profile-avatar"
              name="avatarUrl"
              type="url"
              value={avatarUrl}
              onChange={(event) => setAvatarUrl(event.target.value)}
              disabled={saving}
              placeholder="https://example.com/avatar.png"
              className="w-full rounded-md border border-border-strong bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
            />
            <p className="text-xs text-text-muted">
              Leave blank to clear your avatar. Email and role cannot be changed from this page.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle pt-5">
            <p className="font-mono text-xs text-text-muted">
              Member since {new Date(profile.createdAt).toLocaleDateString()}
            </p>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  Saving...
                </>
              ) : (
                'Save changes'
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Prediction Performance Summary */}
      <div className="mt-6 rounded-lg border border-border-subtle bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-pitch" strokeWidth={1.75} />
            <h2 className="text-base font-semibold text-text-primary">Prediction performance</h2>
          </div>
          <Link href="/predictions" className="text-xs font-medium text-pitch hover:underline">
            View full history
          </Link>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-border-subtle bg-canvas p-3.5">
            <dt className="font-mono text-[10px] uppercase text-text-muted">Points</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-pitch">
              {myStanding?.totalPoints ?? 0}
            </dd>
          </div>
          <div className="rounded-md border border-border-subtle bg-canvas p-3.5">
            <dt className="font-mono text-[10px] uppercase text-text-muted">Global Rank</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-text-primary">
              {myStanding ? `#${myStanding.rank}` : '—'}
            </dd>
          </div>
          <div className="rounded-md border border-border-subtle bg-canvas p-3.5">
            <dt className="font-mono text-[10px] uppercase text-text-muted">Exact</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-text-primary">
              {myStanding?.exactPredictions ?? 0}
            </dd>
          </div>
          <div className="rounded-md border border-border-subtle bg-canvas p-3.5">
            <dt className="font-mono text-[10px] uppercase text-text-muted">Accuracy</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-text-primary">
              {myStanding ? `${myStanding.accuracy.toFixed(1)}%` : '0.0%'}
            </dd>
          </div>
        </dl>

        {recentPreds.length > 0 ? (
          <div className="mt-5">
            <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-text-muted">
              Recent predictions
            </p>
            <ul className="divide-y divide-border-subtle/70 rounded-md border border-border-subtle bg-canvas">
              {recentPreds.map((pred) => (
                <li
                  key={pred.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-mono text-text-secondary">
                    Inn {pred.innings} &middot; Over {pred.over} &middot; Pick{' '}
                    <strong className="text-text-primary">{pred.bucket}</strong>
                  </span>
                  <span className="font-mono tabular-nums text-text-muted">
                    {pred.status === 'SCORED' ? `+${pred.points} pts` : pred.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-md border border-border-subtle bg-canvas px-4 py-3 text-xs text-text-secondary">
            <span className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-pitch" strokeWidth={1.75} />
              No predictions submitted yet.
            </span>
            <Link href="/matches/demo" className="font-medium text-pitch hover:underline">
              Predict live over
            </Link>
          </div>
        )}

        {profile.role === 'ADMIN' ? (
          <div className="mt-5 border-t border-border-subtle pt-4">
            <Link
              href="/admin/moderation"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-pitch hover:underline"
            >
              <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
              Open Admin Chat Moderation
            </Link>
          </div>
        ) : null}
      </div>
    </motion.section>
  );
}
