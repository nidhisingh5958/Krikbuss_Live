'use client';

import type { ModerationStatus } from '@krikbuzz/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { adminDeleteChatMessageApi, fetchAdminModerationMessages } from '@/services/chat';
import { useAuthStore } from '@/store/auth.store';

export function AdminModerationPanel() {
  const queryClient = useQueryClient();
  const { user, status: authStatus } = useAuthStore();
  const [filter, setFilter] = useState<ModerationStatus | 'ALL'>('ALL');

  const isAdmin = authStatus === 'authenticated' && user?.role === 'ADMIN';

  const { data, isPending, isError, error } = useQuery({
    queryKey: ['admin-moderation-chat', filter],
    queryFn: () =>
      fetchAdminModerationMessages({
        status: filter === 'ALL' ? undefined : filter,
        limit: 50,
      }),
    enabled: isAdmin,
  });

  const deleteMutation = useMutation({
    mutationFn: (messageId: string) => adminDeleteChatMessageApi(messageId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-moderation-chat'] });
    },
  });

  if (authStatus === 'idle' || authStatus === 'loading') {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-text-secondary">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
        Checking permissions...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-8 text-center text-red-200">
          <ShieldAlert className="mx-auto h-9 w-9" strokeWidth={1.5} />
          <h1 className="mt-3 text-lg font-semibold">Admin access required</h1>
          <p className="mt-2 text-xs text-red-200/80">
            Moderation controls are restricted to administrators and enforced server-side.
          </p>
        </div>
      </div>
    );
  }

  const messages = data?.messages ?? [];

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-pitch">Admin</p>
          <h1 className="mt-1 text-2xl font-semibold text-text-primary">Chat Moderation</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'REJECTED', 'APPROVED', 'DELETED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={cn(
                'rounded-md border px-2.5 py-1 font-mono text-xs',
                filter === status
                  ? 'border-pitch/50 bg-pitch-soft/40 text-pitch'
                  : 'border-border-subtle bg-surface text-text-secondary',
              )}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {isPending ? (
        <div className="flex items-center justify-center py-12 text-xs text-text-secondary">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
          Loading moderation log...
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-5 text-xs text-red-200">
          <AlertCircle className="mr-1.5 inline h-4 w-4" />
          {error instanceof Error ? error.message : 'Unable to load moderation log.'}
        </div>
      ) : messages.length === 0 ? (
        <p className="rounded-lg border border-border-subtle bg-surface p-8 text-center text-xs text-text-muted">
          No messages found for this filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border-subtle font-mono text-[11px] uppercase text-text-muted">
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">Time</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/70">
              {messages.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-medium text-text-primary">{m.user.name}</td>
                  <td className="max-w-sm px-4 py-3 text-text-secondary">{m.text}</td>
                  <td className="px-3 py-3 font-mono text-[11px]">{m.moderationStatus}</td>
                  <td className="px-3 py-3 font-mono text-[11px] text-text-muted">
                    {m.moderationCategory ?? '—'}
                  </td>
                  <td className="px-3 py-3 font-mono text-[11px] text-text-muted">
                    {new Date(m.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {m.moderationStatus !== 'DELETED' ? (
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(m.id)}
                        disabled={deleteMutation.isPending}
                        className="inline-flex items-center gap-1 rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-200 hover:bg-red-950/40 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    ) : (
                      <span className="font-mono text-[10px] text-text-muted">Removed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
