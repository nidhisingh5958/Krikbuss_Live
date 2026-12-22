import type { Metadata } from 'next';
import { Layers } from 'lucide-react';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Predictions',
};

export default function PredictionsPage() {
  return (
    <RoutePlaceholder
      eyebrow="Engagement"
      routeLabel="/predictions"
      title="Match predictions"
      description="Users will submit ball and over predictions tied to canonical match sequence numbers. Prediction logic and point settlement are intentionally deferred to later phases."
      icon={<Layers className="h-5 w-5" strokeWidth={1.75} />}
      plannedCapabilities={[
        'Over-level and ball-level prediction buckets',
        'Locking windows enforced server-side before delivery',
        'Deterministic settlement from official ball events',
        'Personal prediction history and point ledger',
      ]}
    />
  );
}
