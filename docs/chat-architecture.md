# Krikbuzz Live — Fan Chat Architecture

Fan chat runs inside `apps/api/src/modules/chat/` and reuses Part 4's Redis Pub/Sub channel and WebSocket gateway (`/ws`) — **no separate WebSocket server or auth system**.

## Pipeline

```text
Fan POST /api/matches/:id/chat
  -> Authentication (JWT / HttpOnly cookie)
  -> Strict Zod validation (trimmed, 1..500 chars)
  -> Atomic Redis Lua rate limit (5 messages / 10 seconds / user)
  -> Deterministic safety pre-check (severe threats & flooding spam)
  -> AI Moderation Provider (Gemini / Groq / OpenRouter, Zod-validated JSON)
       - Approved -> Persist APPROVED -> Emit chat.message via Redis/WS -> HTTP 201
       - Rejected -> Persist REJECTED (audit only) -> No WS event -> HTTP 422
       - Unavailable / timeout / invalid JSON -> Fail closed -> HTTP 503
```

## Privacy & XSS Safety

- Public chat responses & WS events contain only `{ id, matchId, cycleId, text, user: { id, name, avatarUrl, isVerified? }, createdAt }`.
- Moderation metadata (`category`, `reason`, `confidence`, `provider`) and user `email`/`passwordHash` are never exposed publicly.
- Frontend renders all message text as plain React text nodes (never raw HTML / `dangerouslySetInnerHTML`).
