# Krikbuzz Live — System Architecture

> **Architectural Invariants**
>
> 1. **PostgreSQL is the persistent source of truth** for all official cricket state, users, predictions, and chat history.
> 2. **Redis distributes events and handles ephemeral coordination** (Pub/Sub fanout, Streams for background workers, presence, rate limits, hot caches).
> 3. **WebSocket clients are consumers** of sequenced event envelopes; they never mutate authoritative match state directly.
> 4. **AI workers operate asynchronously** out of band from the scoring path.
> 5. **AI must never control official cricket scoring**, match status transitions, or prediction settlement.

---

## High-Level Architecture Diagram

```mermaid
flowchart LR
  subgraph Clients["Clients"]
    Web["Next.js Web App<br/>(App Router, React, TanStack Query, Zustand)"]
    Scorer["Admin / Match Simulator<br/>(Trusted Write Path)"]
  end

  subgraph Edge["Edge & Load Balancing"]
    LB["L4/L7 Load Balancer<br/>(TLS, Sticky/Stateless WS Routing)"]
  end

  subgraph Backend["Application Tier (apps/api)"]
    API["Express HTTP API<br/>(Auth, Matches, Predictions, Health)"]
    WS["WebSocket Gateway Pool<br/>(ws nodes, room subscriptions)"]
    SIM["Match Simulator Service<br/>(Ball-by-ball producer)"]
  end

  subgraph Data["Data & Coordination Tier"]
    PG[("PostgreSQL 16<br/>(Prisma ORM — Source of Truth)")]
    Redis[("Redis 7<br/>(Pub/Sub, Streams, Cache, Rate Limits)")]
  end

  subgraph Async["Async Worker Tier"]
    AI["AI Commentary Workers<br/>(Gemini / Groq / OpenRouter)"]
    Settle["Prediction Settlement Worker<br/>(Deterministic)"]
  end

  Web -->|HTTPS REST| LB
  Web <-->|WSS Sequenced Events| LB
  LB --> API
  LB --> WS
  Scorer --> API
  SIM -->|Transactional Writes| PG
  API -->|Reads / Writes| PG
  API -->|Cache / Rate Limit / Publish| Redis
  SIM -->|Publish Ball Event| Redis
  Redis -->|Pub/Sub Match Channels| WS
  Redis -->|Stream Consumer Group| AI
  Redis -->|Stream Consumer Group| Settle
  AI -->|Store Advisory Commentary| PG
  AI -->|Publish ai.commentary_generated| Redis
  Settle -->|Transactional Settlement| PG
  Settle -->|Publish prediction.resolved| Redis
```

---

## 1. Frontend Architecture (`apps/web`)

- **Framework**: Next.js (App Router) with React and strict TypeScript.
- **Server vs Client split**: Route shells and metadata default to Server Components. Interactivity (Framer Motion, TanStack Query hooks, Zustand UI store, future WebSocket hooks) is isolated in `'use client'` leaf components.
- **State management boundaries**:
  - **Server/API state**: TanStack Query handles caching, retries, deduplication, and background refetching. Real-time WebSocket updates will patch or invalidate query caches rather than duplicating entities in ad-hoc stores.
  - **Client/UI state**: Zustand manages ephemeral UI concerns (navigation drawer state, active panel filters, client-side connection status).
- **Shared contracts**: All request/response shapes, domain entities, and WebSocket event envelopes are imported from `@krikbuzz/shared` to eliminate drift between web and API.
- **Environment safety**: Only `NEXT_PUBLIC_*` variables are parsed inside `apps/web/lib/env.ts`. Backend credentials, database URLs, JWT secrets, and AI API keys are never exposed to the browser bundle.

---

## 2. Backend Architecture (`apps/api`)

- **Runtime**: Node.js + Express + strict TypeScript (ESM with `NodeNext` resolution).
- **Modular structure**:
  - `config/`: Zod-validated environment (`env.schema.ts`, `env.ts`) and structured `pino` logging with secret redaction.
  - `infrastructure/`: Singleton lifecycle managers for PostgreSQL (Prisma) and Redis (`ioredis`).
  - `middleware/`: Request correlation ID (`X-Request-Id`), structured HTTP logging, Helmet security headers, strict CORS bound to `WEB_URL`, 404 handler, and centralized Zod/AppError handler.
  - `modules/`: Feature modules (`health/` in Part 1; `auth`, `matches`, `predictions`, `leaderboard`, `chat` in subsequent phases) following `routes -> controller -> service` separation.
  - `websocket/`: `ws` gateway managing client connections, heartbeats, subscriptions, and replay.
  - `simulator/`: Controlled ball-by-ball producer for local demos and load testing.
  - `workers/`: Out-of-process asynchronous consumers for AI commentary and prediction settlement.
- **Health boundary**: `GET /api/health` returns `{ "status": "ok" }` (HTTP `200`) when PostgreSQL and Redis respond, or `{ "status": "degraded" }` (HTTP `503`) otherwise. Detailed per-dependency latency reports are generated internally via `health.service.ts` and logged without leaking infrastructure internals to callers.
- **Lifecycle**: Graceful shutdown traps `SIGINT` and `SIGTERM`, stops accepting new HTTP connections, drains active requests, and closes Redis and Prisma connections cleanly.

---

## 3. Database Architecture (PostgreSQL + Prisma)

- **Role**: PostgreSQL 16 is the single persistent source of truth.
- **In Part 1**: Contains the foundational `User` model and `UserRole` enum to establish Prisma Client generation and connectivity checks.
- **Planned domain tables (Part 2+)**:
  - `Team`, `Player`, `Match`, `Innings`, `Ball` (with unique `(matchId, sequence)` constraint enabling deterministic replay and idempotent event ingestion).
  - `Prediction` and `PointLedger` (transactional, auditable point accounting).
  - `ChatMessage` (persisted history with moderation status).
  - `AiCommentary` (clearly tagged as advisory, linked to `(matchId, ballSequence)`, strictly separate from official `Ball` records).
  - `MatchEventLog` (append-only outbox/event journal if strict cross-service replay exceeds short-term Redis ring buffers).
- **Write integrity**: Ball recording, innings total rollups, and outbox event insertion execute inside a single PostgreSQL transaction so official scores can never drift from emitted events.

---

## 4. WebSocket Architecture (`ws`)

- **Protocol**: RFC 6455 WebSockets via `ws` using JSON-serialized `WebSocketEventEnvelope` payloads defined in `@krikbuzz/shared`:

```json
{
  "eventId": "uuid",
  "type": "match.ball_recorded",
  "version": 1,
  "matchId": "match_123",
  "sequence": 42,
  "timestamp": "2026-12-22T17:30:00.000Z",
  "source": "simulator",
  "payload": {}
}
```

- **Room model**: Each gateway node tracks an in-memory map of `matchId -> Set<WebSocket>`. Nodes subscribe to Redis Pub/Sub channels only for matches with at least one connected local socket (reference-counted subscriptions).
- **Heartbeat & backpressure**: Server-initiated `ping`/`pong` intervals prune zombie sockets; outbound `bufferedAmount` checks disconnect or drop slow consumers so one stalled client cannot degrade an entire gateway node.
- **Stateless edge**: Clients send JWTs during connection/auth handshake so any gateway node can authenticate independently.

---

## 5. Redis Responsibilities

Redis 7 is intentionally **ephemeral and replaceable** for authoritative match state:

1. **Pub/Sub fanout**: Broadcasts newly committed match events, chat messages, prediction resolutions, and advisory AI commentary to all WebSocket gateway nodes.
2. **Streams for async workers**: Durable-ish consumer groups decouple slow AI API calls and prediction settlement from the scoring hot path, with retries and dead-letter handling.
3. **Recent event ring buffer**: Sorted set / stream per match holding the last `N` serialized envelopes for fast millisecond-level reconnection replay without hitting PostgreSQL on every brief mobile network blip.
4. **Hot read caches**: Live match snapshot JSON, leaderboard sorted sets (`ZADD`/`ZREVRANGE`), and active room counts.
5. **Rate limiting & ephemeral coordination**: Sliding-window rate limits for auth/chat/predictions and lightweight presence heartbeats.

---

## 6. AI Worker Architecture

- **Strict isolation**: AI providers (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`) are optional at startup. The API, WebSocket gateway, and match scoring operate normally even when no AI keys are configured.
- **Trigger model**: When a `match.ball_recorded` event is committed and placed on the Redis Stream, the AI worker consumes it asynchronously, builds a grounded prompt from the persisted match snapshot, and calls the configured provider (`AI_PROVIDER`).
- **Safety & authority boundary**:
  - AI output is saved to a separate advisory record and emitted as `ai.commentary_generated` with `isAdvisoryOnly: true`.
  - AI workers hold **no write permissions or code paths** capable of modifying `Match`, `Innings`, `Ball`, or `Prediction` settlement records.
- **Resilience**: Provider timeouts, rate limits, and malformed responses are retried with bounded backoff and gracefully dropped without blocking subsequent balls.

---

## 7. Event Flow: Simulator to Connected Fans

1. **Producer** (match simulator or authorized scorer API) validates the incoming ball event with Zod.
2. **Authoritative commit**: Inside a PostgreSQL transaction:
   - Lock the match row (or allocate the next monotonic `sequence`).
   - Insert the `Ball` row with `(matchId, sequence)`.
   - Update `Innings` aggregates (`runs`, `wickets`, `legalBalls`, `runRate`).
   - Advance `Match.lastSequence`.
3. **Post-commit dispatch** (via transactional outbox relay or immediate publisher with retry):
   - Append the serialized `WebSocketEventEnvelope` to Redis recent-event buffer (`match:<id>:events`).
   - Publish to Redis Pub/Sub channel `match:<id>:live`.
   - Enqueue onto Redis Streams for settlement and AI commentary workers.
4. **Fanout**: Every WebSocket gateway node subscribed to `match:<id>:live` forwards the envelope to local sockets subscribed to that match.
5. **Client reconciliation**: Connected browsers compare `envelope.sequence` against their last seen sequence:
   - `sequence === last + 1`: apply immediately.
   - `sequence <= last`: ignore duplicate.
   - `sequence > last + 1`: request gap replay via `match.subscribe` with `lastSequence`.
6. **Parallel async enrichment**: Settlement workers deterministically resolve eligible predictions and publish `prediction.resolved`; AI workers generate narrative commentary and publish `ai.commentary_generated`.

---

## 8. Reconnection and Replay Design

- **Client-side recovery**: Exponential backoff with jitter prevents thundering herds when a gateway restarts or a stadium cell tower flaps.
- **Handshake**: On reconnect, the client sends `{ type: "match.subscribe", matchId, lastSequence }`.
- **Server replay tiers**:
  1. **Fast path (small gap)**: Serve events `(lastSequence, currentSequence]` from Redis recent-event buffer.
  2. **Database fallback (larger gap)**: Query PostgreSQL `Ball` / event journal for missed rows beyond the Redis buffer window.
  3. **Snapshot reset (stale client)**: If the client is far behind or `lastSequence` is omitted, emit an authoritative current match snapshot before switching to live stream delivery.
- **Ordering guarantee**: Live events arriving during replay are buffered per socket, deduplicated by `sequence`, and flushed immediately after `match.replay_complete`.

---

## 9. Scalability Strategy for 100,000 Concurrent Users

Targeting 100k concurrent spectators (primarily read-heavy WebSocket fanout during peak overs):

- **Horizontal WebSocket gateway pool**: At ~10k–20k idle/read-heavy sockets per tuned Node.js container (Linux `ulimit -n` raised, minimal per-socket state, zero JSON re-serialization per recipient), 100k users fit across ~6–10 stateless gateway instances behind an L4/L7 load balancer.
- **Pre-serialized broadcast frames**: Serialize each `WebSocketEventEnvelope` once per match per gateway node and write the same UTF-8 `Buffer` to every socket in the room.
- **Redis scaling**:
  - Separate Redis instances or Redis Cluster by workload (Pub/Sub fanout vs. cache/rate-limits vs. Streams) so heavy chat bursts never starve live score distribution.
  - Use sharded Pub/Sub (`SPUBLISH` / `SSUBSCRIBE`) in Redis 7 to keep cross-node cluster traffic linear.
- **PostgreSQL protection**:
  - Official ball writes are low-volume (~1 write every few seconds per active match).
  - Read traffic is absorbed by Redis snapshots, HTTP cache headers (`ETag` / short CDN TTLs), and PgBouncer connection pooling.
  - Read replicas serve historical scorecards, leaderboards, and analytics queries.
- **Graceful degradation under spikes**:
  - Shed non-critical features first (pause AI commentary generation, tighten chat rate limits, batch chat message broadcasts at 100–250ms intervals) while keeping official ball-by-ball updates unaffected.
- **Observability**: Track per-node socket counts, event publish-to-deliver p95/p99 latency, replay fallback rate, Redis memory/lag, and PostgreSQL pool saturation.
