# Scalability Assessment — 100,000 Concurrent Fans (Part 9)

> **Honesty note:** Krikbuzz Live has been load-tested up to **100 concurrent WebSocket fans** on a single local Node.js + Docker host. It has **not** been tested at 100,000 concurrent users. This document outlines the limitations of the current single-region topology and the concrete architecture required to scale to 100,000 concurrent viewers.

---

## Current Architecture Limitations at 100k Scale

1. **Single API/WS process limits:** OS file descriptors, Node.js single-thread event loop fanout, and per-socket RAM (~20–40 KB per idle WS connection → 100k sockets = ~2–4 GB RAM minimum before payload buffers).
2. **Redis Pub/Sub fanout ceiling:** Single Redis Pub/Sub channel per hot match works well up to dozens of gateway instances, but offers no replay durability and becomes a single-node CPU hotspot during massive write bursts (e.g., active fan chat).
3. **Database connection limits & hot-match reads:** Direct `getMatchDetails()` and replay queries hitting primary PostgreSQL would saturate the connection pool if 100k fans reconnected simultaneously after a brief drop.
4. **AI token & provider rate limits:** Triggering LLM commentary and Ask the Match synchronously from the API would exhaust vendor RPM limits immediately.

---

## Target Architecture for 100,000 Concurrent Fans

### 1. WebSocket Gateway Tier

- Deploy **20–40 stateless WS gateway pods** behind an L4/L7 load balancer with sticky/long-lived WebSocket timeouts (e.g., ~2,500–5,000 sockets per pod).
- Partition hot-match fanout using **Redis Streams** or **NATS JetStream / Kafka** so gateway pods consume durable ordered partitions rather than fragile non-persistent Pub/Sub alone.
- Keep pre-serialized JSON payloads + aggressive `maxBufferedBytes` slow-client disconnection (already implemented).
- Add **jittered client reconnect backoff** (already implemented in `computeReconnectDelayMs`) so reconnect storms spread across tens of seconds instead of hammering the origin in 1 second.

### 2. Read & Replay Caching Layer

- Serve `GET /api/matches` and `GET /api/matches/:id` snapshots through a short-TTL (1–2s) CDN / edge cache or Redis read-through cache updated on every committed ball.
- Serve ball replay ranges `(since, highWaterSeq]` from **PostgreSQL read replicas** behind PgBouncer (transaction pooling) so the primary handles only writes (`recordBallTransaction`, predictions, chat).

### 3. Database Partitioning & Retention

- Partition `balls`, `commentaries`, and `chat_messages` by `(match_id)` or time range once tables exceed tens of millions of rows.
- Archive historical `demo` match cycles periodically to cold storage (S3/Parquet) after preserving summary metrics.

### 4. AI & Queue Separation

- Run **dedicated BullMQ worker deployments** decoupled from HTTP/WS gateways (separate CPU/autoscaling pool).
- Deduplicate Ask the Match questions with short-TTL Redis semantic/normalized-question caching (e.g., `"what is the score?"` and `"current run rate"` already hit deterministic zero-token fast-paths!).
- Enforce strict per-user, per-IP, and global token budgets per minute.

### 5. Major Cost Drivers (Workload Assumptions Needed for Estimates)

Exact dollar costs depend on cloud provider, region, and LLM vendor pricing, so no fabricated totals are listed here. The primary cost drivers to measure in staging are:

1. **Egress bandwidth:** `100,000 fans × ~1 KB ball payload × 1 msg / 2.5 s ≈ 40 MB/s (~320 Mbps)` outbound during a single live match (plus chat volume).
2. **Compute (WS gateway pods):** Memory-bound fleet holding 100k persistent TLS/TCP sockets.
3. **Database & cache:** Managed PostgreSQL primary + read replicas + PgBouncer + clustered Redis.
4. **LLM API tokens:** Driven mainly by `POST /api/matches/:id/ask` and chat moderation volume (per-ball commentary is `O(1)` per match regardless of viewer count!).
