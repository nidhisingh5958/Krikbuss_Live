import type { Metadata } from 'next';
import { LogIn } from 'lucide-react';
import Link from 'next/link';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Log in',
};

export default function LoginPage() {
  return (
    <div>
      <RoutePlaceholder
        eyebrow="Authentication"
        routeLabel="/login"
        title="Sign in to Krikbuzz Live"
        description="Authentication endpoints and secure session handling will be added in an upcoming phase. Form submission is intentionally disabled in Part 1."
        icon={<LogIn className="h-5 w-5" strokeWidth={1.75} />}
        plannedCapabilities={[
          'Zod-validated credential sign-in flow',
          'Signed JWT issuance with configurable expiry',
          'Role-based access control using UserRole contracts',
          'Redirect handling back to active match rooms',
        ]}
      />
      <p className="mx-auto max-w-4xl px-4 pb-12 text-sm text-text-secondary sm:px-6 lg:px-8">
        Need an account shell?{' '}
        <Link href="/signup" className="text-pitch hover:underline">
          View sign-up placeholder
        </Link>
        .
      </p>
    </div>
  );
}
