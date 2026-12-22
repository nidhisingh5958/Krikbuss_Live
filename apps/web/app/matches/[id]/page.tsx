import type { Metadata } from 'next';
import { Activity } from 'lucide-react';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Match Center',
};

interface MatchDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function MatchDetailPage({ params }: MatchDetailPageProps) {
  const { id } = await params;

  return (
    <RoutePlaceholder
      eyebrow="Match Center"
      routeLabel={`/matches/${id}`}
      title="Match detail view"
      description={`Placeholder route for match identifier "${id}". Real-time scoreboard, innings breakdown, and AI commentary will be connected once the match engine and WebSocket gateway are built.`}
      icon={<Activity className="h-5 w-5" strokeWidth={1.75} />}
      backHref="/matches"
      backLabel="Back to matches"
      plannedCapabilities={[
        'Ball-by-ball feed with per-match sequence replay',
        'Authoritative innings scoreboard from PostgreSQL',
        'Advisory AI commentary stream (never mutates scoring)',
        'Integrated live prediction prompt per over',
      ]}
    />
  );
}
