# Krikbuzz Live — Redis Pub/Sub Architecture

## Channel Naming

```text
krikbuzz:match:{matchId}:balls
```

## Components (`apps/api/src/infrastructure/redis/`)

- **`redis.client.ts`**: Creates managed `ioredis` clients using exponential backoff with jitter (`100ms * 2^attempt + jitter`, capped at `2500ms + jitter`). Credentials/URLs are never logged.
- **`redis.pub.ts`**: Dedicated publisher connection called by `WebSocketEventPublisher` when `cricketEventBus` emits `ball.created`.
- **`redis.sub.ts`**: Dedicated subscriber connection with **reference-counted match channels** (`acquireMatchChannel` / `releaseMatchChannel`). Only matches with `>= 1` local WebSocket viewer stay subscribed, and active channels automatically re-subscribe after Redis reconnects.

## Delivery Guarantees & Failure Handling

- Redis Pub/Sub provides **at-most-once best-effort fan-out**, not durable queuing.
- Authoritative durability comes from PostgreSQL (`balls` table + `UNIQUE (match_id, seq)`).
- Incoming Redis messages are strictly validated with Zod (`redisBallBroadcastSchema`) — malformed JSON or invalid schemas are counted (`invalidRedisPayloads`) and dropped safely.
- **Redis outage fallback:** if `redisPublisher` is temporarily disconnected when a ball commits, `WebSocketEventPublisher` logs a warning and falls back directly to local WebSocket room broadcast so clients on the active API instance keep receiving balls immediately. Remote instances recover any missed sequence via DB-backed replay / REST catch-up.
- **Single-path emission:** when Redis IS connected, events are NOT emitted locally before Redis publish — every instance (including the publishing instance) consumes from Redis Pub/Sub, preventing duplicate deliveries.

## Readiness Endpoint

`GET /api/health/ready` reports `{ status, realtime: { websocket, redis }, metrics }` without exposing Redis hostnames, URLs, or passwords. `GET /api/health` keeps the original minimal `{ "status": "ok" }` contract.
