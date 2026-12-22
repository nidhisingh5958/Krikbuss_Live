import type { Metadata } from 'next';
import { Radio } from 'lucide-react';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Matches',
};

export default function MatchesPage() {
  return (
    <RoutePlaceholder
      eyebrow="Fixtures"
      routeLabel="/matches"
      title="Matches directory"
      description="This route will list scheduled, live, and completed cricket fixtures sourced from PostgreSQL. No matches or scores are shown during Part 1 foundation setup."
      icon={<Radio className="h-5 w-5" strokeWidth={1.75} />}
      plannedCapabilities={[
        'Filterable fixture list by status and format',
        'Live status updates delivered over WebSocket',
        'Server-hydrated initial match state via TanStack Query',
        'Direct navigation to ball-by-ball match centers',
      ]}
    />
  );
}
