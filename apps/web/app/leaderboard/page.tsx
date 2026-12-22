import type { Metadata } from 'next';
import { Trophy } from 'lucide-react';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Leaderboard',
};

export default function LeaderboardPage() {
  return (
    <RoutePlaceholder
      eyebrow="Rankings"
      routeLabel="/leaderboard"
      title="Prediction leaderboard"
      description="Global and match-specific fan rankings will appear here once authentication and prediction settlement pipelines are active."
      icon={<Trophy className="h-5 w-5" strokeWidth={1.75} />}
      plannedCapabilities={[
        'Redis-cached sorted sets backed by PostgreSQL totals',
        'Global, series, and single-match ranking filters',
        'Transparent tie-breaking and accuracy metrics',
        'Current user rank summary when authenticated',
      ]}
    />
  );
}
