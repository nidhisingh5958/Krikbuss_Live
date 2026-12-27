'use client';

import type { ChatMessageDto } from '@krikbuzz/shared';
import { Radio } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import { cn } from '@/lib/cn';
import { MatchChatPanel } from './match-chat-panel';

export function FanZoneClient() {
  const [incoming, setIncoming] = useState<ChatMessageDto | null>(null);
  const [deletedId, setDeletedId] = useState<string | null>(null);

  const onChatMessage = useCallback((msg: ChatMessageDto) => {
    setIncoming(msg);
  }, []);
  const onChatDeleted = useCallback((id: string) => {
    setDeletedId(id);
  }, []);

  const { status, match } = useMatchSocket('demo', { onChatMessage, onChatDeleted });

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-5">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-text-primary">Fan Zone</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Live AI-moderated chat room for the active demo match.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium',
              status === 'LIVE'
                ? 'border-pitch/50 bg-pitch-soft/60 text-pitch'
                : 'border-border-strong bg-surface text-text-secondary',
            )}
          >
            <Radio className="h-3.5 w-3.5" strokeWidth={1.75} />
            {status}
          </span>
          {match?.currentScorecard ? (
            <Link
              href="/matches/demo"
              className="rounded-md border border-border-subtle bg-surface px-2.5 py-1 font-mono text-xs tabular-nums text-text-primary hover:border-border-strong"
            >
              {match.currentScorecard.battingTeam.shortName} {match.currentScorecard.totalRuns}/
              {match.currentScorecard.totalWickets} ({match.currentScorecard.overs})
            </Link>
          ) : null}
        </div>
      </div>

      <MatchChatPanel
        matchId="demo"
        incomingMessage={incoming}
        deletedMessageId={deletedId}
        isConnected={status === 'LIVE'}
        className="min-h-[30rem]"
      />
    </section>
  );
}
