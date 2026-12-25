'use client';

import type { ChatMessageDto } from '@krikbuzz/shared';
import { Loader2, MessageSquare, Send, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { cn } from '@/lib/cn';
import { ApiClientError } from '@/services/api-client';
import { deleteChatMessageApi, fetchChatHistory, sendChatMessageApi } from '@/services/chat';
import { useAuthStore } from '@/store/auth.store';

const MAX_MESSAGE_LENGTH = 500;

interface MatchChatPanelProps {
  matchId: string;
  incomingMessage?: ChatMessageDto | null;
  deletedMessageId?: string | null;
  isConnected?: boolean;
  className?: string;
}

function mergeMessagesById(
  existing: ChatMessageDto[],
  incoming: ChatMessageDto[],
): ChatMessageDto[] {
  const map = new Map<string, ChatMessageDto>();
  for (const m of existing) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id),
  );
}

export function MatchChatPanel({
  matchId,
  incomingMessage,
  deletedMessageId,
  isConnected = true,
  className,
}: MatchChatPanelProps) {
  const { user, status: authStatus } = useAuthStore();

  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [oldestId, setOldestId] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  // Load initial approved history and re-sync when connection flips back online.
  const loadInitialHistory = useCallback(async () => {
    try {
      const res = await fetchChatHistory(matchId, { limit: 50 });
      setMessages((prev) => mergeMessagesById(prev, res.messages));
      setHasMore(res.hasMore);
      setOldestId(res.oldestMessageId);
    } catch {
      setErrorMessage('Unable to load recent chat messages.');
    } finally {
      setLoadingInitial(false);
    }
  }, [matchId]);

  useEffect(() => {
    void loadInitialHistory();
  }, [loadInitialHistory, isConnected]);

  // Apply live approved message pushed from shared WebSocket.
  useEffect(() => {
    if (!incomingMessage) return;
    setMessages((prev) => {
      if (prev.some((m) => m.id === incomingMessage.id)) return prev;
      return mergeMessagesById(prev, [incomingMessage]);
    });
    setAnnouncement(`${incomingMessage.user.name}: ${incomingMessage.text}`);
  }, [incomingMessage]);

  // Remove soft-deleted messages immediately when WS broadcast arrives.
  useEffect(() => {
    if (!deletedMessageId) return;
    setMessages((prev) => prev.filter((m) => m.id !== deletedMessageId));
  }, [deletedMessageId]);

  // Auto-scroll only when the user is already near the bottom of the chat list.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;
  };

  const handleLoadOlder = async () => {
    if (!oldestId || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await fetchChatHistory(matchId, { limit: 50, before: oldestId });
      setMessages((prev) => mergeMessagesById(res.messages, prev));
      setHasMore(res.hasMore);
      setOldestId(res.oldestMessageId);
    } catch {
      setErrorMessage('Could not load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const submitDraft = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setErrorMessage(null);
    setCanRetry(false);

    try {
      const { message } = await sendChatMessageApi(matchId, trimmed);
      // Show message only AFTER backend moderation approves & persists it.
      setMessages((prev) => mergeMessagesById(prev, [message]));
      setDraft('');
      stickToBottomRef.current = true;
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 422) {
          setErrorMessage(`Message blocked: ${error.message}`);
          setCanRetry(false);
        } else if (error.status === 429) {
          setErrorMessage(error.message);
          setCanRetry(true);
        } else if (error.status === 503) {
          // Preserve draft so the user can retry once moderation recovers.
          setErrorMessage(error.message);
          setCanRetry(true);
        } else {
          setErrorMessage(error.message);
          setCanRetry(false);
        }
      } else {
        setErrorMessage('Network error while sending message.');
        setCanRetry(true);
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitDraft();
  };

  const handleDelete = async (messageId: string) => {
    try {
      await deleteChatMessageApi(matchId, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : 'Unable to delete message.',
      );
    }
  };

  const remainingChars = MAX_MESSAGE_LENGTH - draft.length;

  return (
    <div
      className={cn('flex flex-col rounded-lg border border-border-subtle bg-surface', className)}
    >
      <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-pitch" strokeWidth={1.75} />
          <h2 className="text-sm font-semibold text-text-primary">Live fan chat</h2>
        </div>
        <span
          className={cn(
            'font-mono text-[10px] uppercase tracking-wider',
            isConnected ? 'text-pitch' : 'text-text-muted',
          )}
        >
          {isConnected ? 'ONLINE' : 'SYNCING'}
        </span>
      </div>

      {/* Screen-reader announcement for latest incoming message only */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="max-h-96 min-h-[14rem] flex-1 space-y-3 overflow-y-auto px-5 py-4"
        role="log"
        aria-label="Fan chat messages"
      >
        {hasMore ? (
          <div className="text-center">
            <button
              type="button"
              onClick={() => void handleLoadOlder()}
              disabled={loadingOlder}
              className="rounded-md border border-border-subtle bg-canvas px-3 py-1 font-mono text-[11px] text-text-secondary hover:text-text-primary disabled:opacity-50"
            >
              {loadingOlder ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        ) : null}

        {loadingInitial ? (
          <div className="flex items-center justify-center py-12 text-xs text-text-secondary">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
            Loading chat...
          </div>
        ) : messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-text-muted">
            No approved messages yet. Start the conversation below!
          </p>
        ) : (
          messages.map((msg) => {
            const initials = msg.user.name
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase() ?? '')
              .join('');
            const canDelete = Boolean(user && (user.id === msg.user.id || user.role === 'ADMIN'));

            return (
              <div key={msg.id} className="group flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border-strong bg-surface-elevated font-mono text-[10px] font-semibold text-pitch">
                  {initials || '?'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-text-primary">
                      {msg.user.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-text-muted">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(msg.id)}
                          aria-label="Delete message"
                          className="rounded p-0.5 text-text-muted opacity-70 transition-colors hover:text-red-300 hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {/* Plain React text node — never raw HTML — preventing XSS. */}
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-text-secondary">
                    {msg.text}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-border-subtle p-4">
        {errorMessage ? (
          <div
            role="alert"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-500/40 bg-red-950/35 px-3 py-2 text-xs text-red-200"
          >
            <span>{errorMessage}</span>
            {canRetry ? (
              <button
                type="button"
                onClick={() => void submitDraft()}
                className="font-mono text-[11px] font-medium text-red-100 underline"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {authStatus === 'authenticated' ? (
          <form onSubmit={handleSubmit} className="space-y-2">
            <label htmlFor={`chat-input-${matchId}`} className="sr-only">
              Write a fan chat message
            </label>
            <div className="flex items-center gap-2">
              <input
                id={`chat-input-${matchId}`}
                type="text"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={sending}
                placeholder="Write a message..."
                className="min-w-0 flex-1 rounded-md border border-border-strong bg-canvas px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none focus:ring-1 focus:ring-pitch disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || draft.trim().length === 0}
                aria-label="Send message"
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-pitch px-3 text-xs font-medium text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                ) : (
                  <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                Send
              </button>
            </div>
            <div className="flex items-center justify-between font-mono text-[10px] text-text-muted">
              <span>AI-moderated &middot; 5 msgs / 10s</span>
              <span className={remainingChars < 50 ? 'text-amber-300' : undefined}>
                {draft.length}/{MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </form>
        ) : (
          <Link
            href="/login"
            className="inline-flex w-full items-center justify-center rounded-md border border-pitch/40 bg-pitch-soft/30 px-4 py-2 text-xs font-medium text-pitch hover:bg-pitch-soft/50"
          >
            Sign in to join fan chat
          </Link>
        )}
      </div>
    </div>
  );
}
