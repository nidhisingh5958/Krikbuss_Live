import type { Metadata } from 'next';
import { FanZoneClient } from '@/components/fan-zone-client';

export const metadata: Metadata = {
  title: 'Fan Zone',
};

export default function FanZonePage() {
  return <FanZoneClient />;
}
