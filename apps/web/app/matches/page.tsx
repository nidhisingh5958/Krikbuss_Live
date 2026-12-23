import type { Metadata } from 'next';
import { MatchesList } from '@/components/matches-list';

export const metadata: Metadata = {
  title: 'Matches',
};

export default function MatchesPage() {
  return <MatchesList />;
}
