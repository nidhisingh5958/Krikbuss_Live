# Krikbuzz Live — Chat & Admin Moderation API

## `POST /api/matches/:id/chat` (Auth required, 5 msgs / 10s / user)

Request: `{ "text": "What a fantastic six!" }`

- `201`: Approved, persisted, and broadcast over `/ws`
- `400`: Empty / whitespace-only / >500 chars / invalid JSON
- `401`: Unauthenticated
- `404`: Match not found
- `422`: Rejected by moderation (`MESSAGE_REJECTED`)
- `429`: Rate limited (`RATE_LIMITED`, includes `Retry-After` header)
- `503`: Moderation service unavailable (`MODERATION_UNAVAILABLE`, fail-closed)

## `GET /api/matches/:id/chat?cycleId=&limit=50&before=<messageId>`

Returns `APPROVED`, non-deleted messages ordered chronologically (oldest → newest) with safe public user metadata and cursor pagination (`hasMore`, `oldestMessageId`).

## `DELETE /api/matches/:id/chat/:messageId` (Auth required)

Soft-deletes (`moderationStatus = DELETED`, `deletedAt = now()`) if owned by caller (or caller is `ADMIN`), then broadcasts `chat.deleted`. Returns `403` for non-owners.

## Admin Endpoints (`requireAdmin`)

- `GET /api/admin/chat?matchId=&status=&limit=50&offset=0`: returns messages including private moderation metadata.
- `DELETE /api/admin/chat/:messageId`: soft-deletes any message and emits `chat.deleted`.
