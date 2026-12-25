'use client';

import type {
  ChatMessageDto,
  MatchDetail,
  WsCommentaryGeneratedEvent,
  WsServerMessage,
} from '@krikbuzz/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { publicEnv } from '@/lib/env';
import {
  computeReconnectDelayMs,
  mergeRecoveredBalls,
  processIncomingBall,
  type MatchConnectionStatus,
} from '@/lib/match-socket-state';
import { fetchMatchBalls, fetchMatchDetail } from '@/services/matches';

const MAX_RECONNECT_ATTEMPTS = 8;

export interface UseMatchSocketOptions {
  onChatMessage?: (message: ChatMessageDto) => void;
  onChatDeleted?: (messageId: string) => void;
  onCommentaryGenerated?: (event: WsCommentaryGeneratedEvent) => void;
}

export interface UseMatchSocketResult {
  match: MatchDetail | null;
  status: MatchConnectionStatus;
  lastSeq: number;
  isLoading: boolean;
  error: string | null;
  reconnect: () => void;
}

export function useMatchSocket(
  matchId: string,
  options: UseMatchSocketOptions = {},
): UseMatchSocketResult {
  const queryClient = useQueryClient();
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [status, setStatus] = useState<MatchConnectionStatus>('CONNECTING');
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [manualTrigger, setManualTrigger] = useState<number>(0);

  const matchRef = useRef<MatchDetail | null>(null);
  const lastSeqRef = useRef<number>(0);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const recoveringRef = useRef<boolean>(false);
  const targetSeqRef = useRef<number>(0);
  const caughtUpRef = useRef<boolean>(false);
  const seenPredictionEventIdsRef = useRef<Set<string>>(new Set());
  const onChatMessageRef = useRef(options.onChatMessage);
  const onChatDeletedRef = useRef(options.onChatDeleted);
  const onCommentaryGeneratedRef = useRef(options.onCommentaryGenerated);

  useEffect(() => {
    onChatMessageRef.current = options.onChatMessage;
    onChatDeletedRef.current = options.onChatDeleted;
    onCommentaryGeneratedRef.current = options.onCommentaryGenerated;
  }, [options.onChatMessage, options.onChatDeleted, options.onCommentaryGenerated]);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  const clearReconnectTimer = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const recoverGapsAndSnapshot = useCallback(
    async (fromSeq: number, refreshSnapshot: boolean, activeCheck: () => boolean) => {
      if (recoveringRef.current) {
        return;
      }
      recoveringRef.current = true;
      try {
        if (refreshSnapshot) {
          const fresh = await fetchMatchDetail(matchId);
          if (!activeCheck()) return;
          matchRef.current = fresh;
          lastSeqRef.current = fresh.lastBallSeq;
          setMatch(fresh);
          setLastSeq(fresh.lastBallSeq);
          setError(null);
          return;
        }

        const recovered = await fetchMatchBalls(matchId, fromSeq, 200);
        if (!activeCheck()) return;

        if (matchRef.current && recovered.balls.length > 0) {
          const merged = mergeRecoveredBalls(matchRef.current, recovered.balls, lastSeqRef.current);
          matchRef.current = merged.nextDetail;
          lastSeqRef.current = merged.nextLastSeq;
          setMatch(merged.nextDetail);
          setLastSeq(merged.nextLastSeq);
        }

        // Pull authoritative scorecard snapshot after gap recovery.
        const fresh = await fetchMatchDetail(matchId);
        if (!activeCheck()) return;
        matchRef.current = fresh;
        lastSeqRef.current = Math.max(lastSeqRef.current, fresh.lastBallSeq);
        setMatch(fresh);
        setLastSeq(lastSeqRef.current);
        caughtUpRef.current = true;
        setStatus('LIVE');
      } catch {
        // Leave existing scoreboard visible; next reconnect/event will retry catch-up.
      } finally {
        recoveringRef.current = false;
      }
    },
    [matchId],
  );

  const reconnect = useCallback(() => {
    reconnectAttemptsRef.current = 0;
    setError(null);
    setStatus('CONNECTING');
    setManualTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    caughtUpRef.current = false;
    reconnectAttemptsRef.current = 0;

    const closeExistingSocket = () => {
      const existing = socketRef.current;
      socketRef.current = null;
      if (existing) {
        existing.onopen = null;
        existing.onmessage = null;
        existing.onerror = null;
        existing.onclose = null;
        if (
          existing.readyState === WebSocket.OPEN ||
          existing.readyState === WebSocket.CONNECTING
        ) {
          existing.close(1000, 'Client cleanup');
        }
      }
    };

    const connectSocket = (sinceSeq: number | undefined, isReconnect: boolean) => {
      if (!active) return;

      closeExistingSocket();
      setStatus(isReconnect ? 'RECONNECTING' : 'CONNECTING');
      caughtUpRef.current = false;

      const params = new URLSearchParams({ matchId });
      if (sinceSeq !== undefined && sinceSeq >= 0) {
        params.set('since', String(sinceSeq));
      }

      const wsUrl = `${publicEnv.NEXT_PUBLIC_WS_URL}?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onmessage = (event: MessageEvent<string>) => {
        if (!active || socketRef.current !== ws) return;

        let msg: WsServerMessage;
        try {
          msg = JSON.parse(event.data) as WsServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'connected': {
            reconnectAttemptsRef.current = 0;
            targetSeqRef.current = msg.lastSeq;
            // Only mark LIVE immediately if we already have >= server's lastSeq;
            // otherwise wait for replay.complete to confirm catch-up.
            if (lastSeqRef.current >= msg.lastSeq) {
              caughtUpRef.current = true;
              setStatus('LIVE');
            }
            break;
          }

          case 'replay.complete': {
            targetSeqRef.current = Math.max(targetSeqRef.current, msg.toSeq);
            if (lastSeqRef.current < msg.toSeq) {
              // Ensure scoreboard snapshot matches server tip after replay.
              void recoverGapsAndSnapshot(lastSeqRef.current, true, () => active);
            }
            caughtUpRef.current = true;
            setStatus('LIVE');
            break;
          }

          case 'ball': {
            const currentCycleId = matchRef.current?.currentCycle?.id;
            if (currentCycleId && msg.cycleId && msg.cycleId !== currentCycleId) {
              // Demo match rotated into a new cycle; fetch clean authoritative snapshot.
              void recoverGapsAndSnapshot(msg.seq - 1, true, () => active);
              return;
            }

            const processed = processIncomingBall({
              detail: matchRef.current,
              lastSeq: lastSeqRef.current,
              seq: msg.seq,
              ball: msg.ball,
              scorecard: msg.scorecard,
            });

            if (processed.action === 'duplicate') {
              return;
            }

            if (processed.action === 'gap') {
              setStatus('RECONNECTING');
              void recoverGapsAndSnapshot(
                processed.gapFromSeq ?? lastSeqRef.current,
                false,
                () => active,
              );
              return;
            }

            lastSeqRef.current = processed.nextLastSeq;
            setLastSeq(processed.nextLastSeq);

            if (processed.nextDetail) {
              matchRef.current = processed.nextDetail;
              setMatch(processed.nextDetail);
            } else {
              void recoverGapsAndSnapshot(0, true, () => active);
            }

            if (caughtUpRef.current && processed.nextLastSeq >= targetSeqRef.current) {
              setStatus('LIVE');
            }
            break;
          }

          case 'prediction.locked': {
            if (seenPredictionEventIdsRef.current.has(msg.eventId)) return;
            seenPredictionEventIdsRef.current.add(msg.eventId);
            if (seenPredictionEventIdsRef.current.size > 200) {
              seenPredictionEventIdsRef.current.clear();
            }
            void queryClient.invalidateQueries({ queryKey: ['prediction-status', matchId] });
            void queryClient.invalidateQueries({ queryKey: ['my-predictions', matchId] });
            break;
          }

          case 'prediction.over_scored': {
            if (seenPredictionEventIdsRef.current.has(msg.eventId)) return;
            seenPredictionEventIdsRef.current.add(msg.eventId);
            void queryClient.invalidateQueries({ queryKey: ['prediction-status', matchId] });
            void queryClient.invalidateQueries({ queryKey: ['my-predictions', matchId] });
            break;
          }

          case 'leaderboard.updated': {
            if (seenPredictionEventIdsRef.current.has(msg.eventId)) return;
            seenPredictionEventIdsRef.current.add(msg.eventId);
            void queryClient.invalidateQueries({ queryKey: ['match-leaderboard', matchId] });
            void queryClient.invalidateQueries({ queryKey: ['global-leaderboard'] });
            break;
          }

          case 'chat.message': {
            if (seenPredictionEventIdsRef.current.has(msg.eventId)) return;
            seenPredictionEventIdsRef.current.add(msg.eventId);
            onChatMessageRef.current?.(msg.message);
            void queryClient.invalidateQueries({ queryKey: ['match-chat', matchId] });
            break;
          }

          case 'chat.deleted': {
            if (seenPredictionEventIdsRef.current.has(msg.eventId)) return;
            seenPredictionEventIdsRef.current.add(msg.eventId);
            onChatDeletedRef.current?.(msg.messageId);
            void queryClient.invalidateQueries({ queryKey: ['match-chat', matchId] });
            break;
          }

          case 'commentary.generated': {
            if (seenPredictionEventIdsRef.current.has(msg.eventId)) return;
            seenPredictionEventIdsRef.current.add(msg.eventId);
            onCommentaryGeneratedRef.current?.(msg);
            break;
          }

          case 'error': {
            if (msg.code === 'INVALID_MATCH') {
              setError(msg.message);
              setStatus('OFFLINE');
              active = false;
              closeExistingSocket();
            }
            break;
          }

          case 'pong':
            break;
        }
      };

      ws.onclose = () => {
        if (!active || socketRef.current !== ws) return;
        socketRef.current = null;
        caughtUpRef.current = false;

        if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
          setStatus('OFFLINE');
          return;
        }

        const attempt = reconnectAttemptsRef.current;
        reconnectAttemptsRef.current += 1;
        setStatus('RECONNECTING');

        const delay = computeReconnectDelayMs(attempt);
        clearReconnectTimer();
        reconnectTimerRef.current = setTimeout(() => {
          connectSocket(lastSeqRef.current, true);
        }, delay);
      };

      ws.onerror = () => {
        // onclose always follows and handles reconnection backoff cleanly.
      };
    };

    const bootstrap = async () => {
      setIsLoading(!matchRef.current);
      setError(null);

      try {
        const snapshot = await fetchMatchDetail(matchId);
        if (!active) return;

        matchRef.current = snapshot;
        lastSeqRef.current = snapshot.lastBallSeq;
        setMatch(snapshot);
        setLastSeq(snapshot.lastBallSeq);
        setIsLoading(false);

        connectSocket(snapshot.lastBallSeq, false);
      } catch (err) {
        if (!active) return;
        setIsLoading(false);
        setError(err instanceof Error ? err.message : 'Unable to load match details.');
        setStatus('OFFLINE');
      }
    };

    void bootstrap();

    return () => {
      active = false;
      clearReconnectTimer();
      closeExistingSocket();
    };
  }, [matchId, manualTrigger, recoverGapsAndSnapshot, queryClient]);

  return { match, status, lastSeq, isLoading, error, reconnect };
}
