'use client';

import { signupSchema } from '@krikbuzz/shared';
import { motion } from 'framer-motion';
import { Check, Eye, EyeOff, Loader2, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { cn } from '@/lib/cn';
import { ApiClientError } from '@/services/api-client';
import { useAuthStore } from '@/store/auth.store';

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function SignupForm() {
  const router = useRouter();
  const signup = useAuthStore((state) => state.signup);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const passwordChecks = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'Contains a letter', met: /[A-Za-z]/.test(password) },
    { label: 'Contains a number', met: /\d/.test(password) },
  ];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const parsed = signupSchema.safeParse({ name, email, password });
    const nextErrors: FieldErrors = {};

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' && !nextErrors.name) nextErrors.name = issue.message;
        if (key === 'email' && !nextErrors.email) nextErrors.email = issue.message;
        if (key === 'password' && !nextErrors.password) nextErrors.password = issue.message;
      }
    }

    if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match';
    }

    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await signup(parsed.data);
      router.push('/profile');
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Unable to create account right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-md px-4 py-14 sm:px-6"
    >
      <div className="rounded-lg border border-border-subtle bg-surface p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-pitch/40 bg-pitch-soft/60 text-pitch">
            <UserPlus className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-pitch">Registration</p>
            <h1 className="text-xl font-semibold tracking-tight text-text-primary">
              Create your fan account
            </h1>
          </div>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="mb-5 rounded-md border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-sm text-red-200"
          >
            {errorMessage}
          </div>
        ) : null}

        <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="signup-name" className="block text-sm font-medium text-text-primary">
              Full name
            </label>
            <input
              id="signup-name"
              name="name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={submitting}
              className="w-full rounded-md border border-border-strong bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
              placeholder="Nidhi Singh"
            />
            {fieldErrors.name ? <p className="text-xs text-red-300">{fieldErrors.name}</p> : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="block text-sm font-medium text-text-primary">
              Email address
            </label>
            <input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
              className="w-full rounded-md border border-border-strong bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
              placeholder="you@example.com"
            />
            {fieldErrors.email ? <p className="text-xs text-red-300">{fieldErrors.email}</p> : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="signup-password"
              className="block text-sm font-medium text-text-primary"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="signup-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                className="w-full rounded-md border border-border-strong bg-canvas px-3.5 py-2.5 pr-11 text-sm text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
                placeholder="Create a strong password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-text-secondary transition-colors hover:text-text-primary"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
            <ul className="mt-2 space-y-1">
              {passwordChecks.map((check) => (
                <li
                  key={check.label}
                  className={cn(
                    'flex items-center gap-1.5 text-xs',
                    check.met ? 'text-pitch' : 'text-text-muted',
                  )}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  {check.label}
                </li>
              ))}
            </ul>
            {fieldErrors.password ? (
              <p className="text-xs text-red-300">{fieldErrors.password}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="signup-confirm-password"
              className="block text-sm font-medium text-text-primary"
            >
              Confirm password
            </label>
            <input
              id="signup-confirm-password"
              name="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              disabled={submitting}
              className="w-full rounded-md border border-border-strong bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
              placeholder="Repeat your password"
            />
            {fieldErrors.confirmPassword ? (
              <p className="text-xs text-red-300">{fieldErrors.confirmPassword}</p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-pitch px-4 py-2.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                Creating account...
              </>
            ) : (
              'Create account'
            )}
          </button>
        </form>

        <p className="mt-6 border-t border-border-subtle pt-5 text-center text-sm text-text-secondary">
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-pitch hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </motion.section>
  );
}
