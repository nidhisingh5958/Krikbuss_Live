import type { Metadata } from 'next';
import { UserCircle2 } from 'lucide-react';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Profile',
};

export default function ProfilePage() {
  return (
    <RoutePlaceholder
      eyebrow="Account"
      routeLabel="/profile"
      title="User profile"
      description="This page will display authenticated fan details, role status, prediction history, and notification preferences once JWT authentication is implemented."
      icon={<UserCircle2 className="h-5 w-5" strokeWidth={1.75} />}
      plannedCapabilities={[
        'JWT-authenticated account overview',
        'Editable display name and avatar metadata',
        'Prediction accuracy and point balance summary',
        'Role-aware controls for moderators and scorers',
      ]}
    />
  );
}
