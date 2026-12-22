import type { Metadata } from 'next';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Sign up',
};

export default function SignupPage() {
  return (
    <div>
      <RoutePlaceholder
        eyebrow="Authentication"
        routeLabel="/signup"
        title="Create an account"
        description="Account registration, password hashing, and fan profile creation will be implemented in the auth phase. No accounts are created in Part 1."
        icon={<UserPlus className="h-5 w-5" strokeWidth={1.75} />}
        plannedCapabilities={[
          'Email and username uniqueness enforcement in PostgreSQL',
          'Strong password hashing with secure defaults',
          'Initial FAN role assignment and zeroed point ledger',
          'Immediate profile hydration via shared User contract',
        ]}
      />
      <p className="mx-auto max-w-4xl px-4 pb-12 text-sm text-text-secondary sm:px-6 lg:px-8">
        Already have an account shell?{' '}
        <Link href="/login" className="text-pitch hover:underline">
          View login placeholder
        </Link>
        .
      </p>
    </div>
  );
}
