import type { Metadata } from 'next';
import { MatchScoreboard } from '@/components/match-scoreboard';

export const metadata: Metadata = {
  title: 'Match Center',
};

interface MatchDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function MatchDetailPage({ params }: MatchDetailPageProps) {
  const { id } = await params;
  return <MatchScoreboard matchId={id} />;
}
