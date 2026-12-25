# Krikbuzz Live — Real-Time Chat Events & Recovery

Chat events ride on the **existing** Redis Pub/Sub channel (`krikbuzz:match:{matchId}:balls`) and WebSocket connection (`/ws?matchId=<id>`).

## Events

- **`chat.message`**: `{ type, eventId, matchId, cycleId, message: ChatMessageDto, serverTime }`
- **`chat.deleted`**: `{ type, eventId, matchId, cycleId, messageId, serverTime }`

Rejected and pending messages are **never** published. Moderation metadata (`category`, `reason`, `confidence`) is stripped from all public payloads.

## History / Live Recovery

Chat messages use UUIDs and timestamps rather than cricket ball sequence numbers. On mount and reconnect, `MatchChatPanel`:

1. Fetches recent approved messages via `GET /api/matches/:id/chat?limit=50`.
2. Receives live `chat.message` / `chat.deleted` frames over the shared `useMatchSocket` hook.
3. Merges and deduplicates by `message.id` sorted chronologically by `createdAt`.
