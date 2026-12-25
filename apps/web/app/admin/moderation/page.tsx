import type { Metadata } from 'next';
import { AdminModerationPanel } from '@/components/admin-moderation-panel';

export const metadata: Metadata = {
  title: 'Chat Moderation',
};

export default function AdminModerationPage() {
  return <AdminModerationPanel />;
}
