import type { Metadata } from 'next';
import { MessageSquare } from 'lucide-react';
import { RoutePlaceholder } from '@/components/route-placeholder';

export const metadata: Metadata = {
  title: 'Fan Zone',
};

export default function FanZonePage() {
  return (
    <RoutePlaceholder
      eyebrow="Community"
      routeLabel="/fan-zone"
      title="Fan Zone"
      description="Live moderated match discussions and community reaction feeds will live here. No simulated chat messages are rendered in the Part 1 shell."
      icon={<MessageSquare className="h-5 w-5" strokeWidth={1.75} />}
      plannedCapabilities={[
        'Per-match chat rooms broadcast via Redis Pub/Sub',
        'Rate limiting and automated moderation states',
        'Reply threading built on shared ChatMessage contract',
        'Real-time delivery over the authenticated WS gateway',
      ]}
    />
  );
}
