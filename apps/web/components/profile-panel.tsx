'use client';

import { userProfileUpdateSchema, type User } from '@krikbuzz/shared';
import { motion } from 'framer-motion';
import { Check, Loader2, LogOut, ShieldCheck, UserCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError } from '@/services/api-client';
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
    </motion.section>
  );
}
