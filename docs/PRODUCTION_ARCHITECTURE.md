# Production Architecture — Krikbuzz Live (Part 10)

```mermaid
flowchart TB
    Internet["Public Internet (HTTPS / WSS)"] --> Edge["CDN / Load Balancer (TLS Termination)"]
    Edge --> Web["Next.js Standalone Frontend (apps/web)"]
    Edge --> API["API + WebSocket Gateway Replicas (apps/api)"]
    API --> PG["Managed PostgreSQL 16 (Primary + Backups)"]
    API --> Redis["Managed Redis 7 (Pub/Sub, BullMQ, Rate Limits, Cache)"]
    Redis --> Worker["BullMQ AI Commentary Worker"]
    Worker --> PG
    Worker --> LLM["AI Provider (Gemini / Groq / OpenRouter)"]
    API -. "Distributed DB Lease (SimulatorLock)" .-> Sim["Single Authoritative Demo Simulator"]
```

## Service Responsibilities

- **Frontend (`apps/web`):** Next.js 15 standalone server container (`node apps/web/server.js`), stateless, serves SSR/static routes and connects browsers to `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` (`wss://` in prod).
- **API & WebSocket Gateway (`apps/api`):** Express + `ws` server (`node apps/api/dist/server.js`). Handles REST APIs, Auth/RBAC, WebSocket replay/fanout over Redis Pub/Sub, Ask the Match, and health/readiness probes.
- **Controlled Migration Job (`migrate`):** One-shot container running `prisma migrate deploy` before API replicas start so concurrent replicas never race schema migrations.
- **Demo Match Simulator:** Protected by PostgreSQL row-backed `SimulatorLock` (15s TTL lease + renewal). Only one active replica generates deliveries for `demo` even when horizontally scaled.
- **PostgreSQL 16:** Authoritative source of truth for users, matches, cycles, balls, predictions, chat messages, commentaries, and innings summaries.
- **Redis 7:** Pub/Sub fanout (`krikbuzz:match:{matchId}:balls`), BullMQ commentary queue (`krikbuzz-commentary`), atomic Lua rate limiters, JWT revocation (`jti`), WS tickets, and 30s leaderboard cache.
- **AI Workers:** BullMQ workers run asynchronously and never block ball persistence, scoring, or WebSocket ball delivery. Can be scaled independently by disabling `AI_WORKER_ENABLED=false` on API pods and running dedicated worker containers.
