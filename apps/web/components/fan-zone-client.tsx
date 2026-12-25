'use client';

import type { ChatMessageDto } from '@krikbuzz/shared';
import { useCallback, useState } from 'react';
import { useMatchSocket } from '@/hooks/useMatchSocket';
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

  const { status } = useMatchSocket('demo', { onChatMessage, onChatDeleted });

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-pitch">Community</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-text-primary">Fan Zone</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Live AI-moderated chat room for the active demo match.
        </p>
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
