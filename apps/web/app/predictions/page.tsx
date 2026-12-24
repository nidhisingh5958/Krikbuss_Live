import type { Metadata } from 'next';
import { PredictionsHistoryView } from '@/components/predictions-history';

export const metadata: Metadata = {
  title: 'Predictions',
};

export default function PredictionsPage() {
  return <PredictionsHistoryView />;
}
