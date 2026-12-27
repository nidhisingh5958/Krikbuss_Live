# Environment Variables Specification — Krikbuzz Live (Part 10)

Copy `.env.example` to `.env` for local development. In production, inject variables via your platform's secret manager. Never commit real `.env` files or expose server-only variables with a `NEXT_PUBLIC_` prefix.

## Runtime & URLs

| Variable              | Required   | Default       | Scope  | Description                                         |
| --------------------- | ---------- | ------------- | ------ | --------------------------------------------------- |
| `NODE_ENV`            | Yes        | `development` | Server | `development`, `test`, or `production`.             |
| `LOG_LEVEL`           | No         | `info`        | Server | Pino log level (`fatal`..`trace`, `silent`).        |
| `PORT`                | Yes        | `4000`        | Server | HTTP/WS port exposed by the API.                    |
| `WEB_URL`             | Yes        | —             | Server | Exact allowed CORS / WebSocket origin URL.          |
| `NEXT_PUBLIC_API_URL` | Yes (web)  | —             | Public | Base URL for browser REST API calls (build-time).   |
| `NEXT_PUBLIC_WS_URL`  | Yes (web)  | —             | Public | WebSocket URL (`wss://.../ws` in production).       |
| `NEXT_PUBLIC_SITE_URL`| No (web)   | `http://localhost:3000` | Public | Canonical URL used for `sitemap.xml`.     |

## Database & Redis

| Variable            | Required | Default | Scope  | Description                                             |
| ------------------- | -------- | ------- | ------ | ------------------------------------------------------- |
| `DATABASE_URL`      | Yes      | —       | Server | PostgreSQL connection URL (`sslmode=require` in prod).  |
| `POSTGRES_DB`       | Compose  | `krikbuzz` | Infra | DB name for Docker Compose PostgreSQL.               |
| `POSTGRES_USER`     | Compose  | `krikbuzz` | Infra | DB user for Docker Compose PostgreSQL.               |
| `POSTGRES_PASSWORD` | Compose  | —       | Infra  | DB password for Docker Compose PostgreSQL.              |
| `REDIS_URL`         | Yes      | —       | Server | Redis URL (`rediss://` with auth in production).        |
| `REDIS_PASSWORD`    | Prod Compose | —   | Infra  | Redis `--requirepass` secret for `docker-compose.prod.yml`. |

## Authentication & Admin Bootstrap

| Variable         | Required | Default | Scope  | Description                                                         |
| ---------------- | -------- | ------- | ------ | ------------------------------------------------------------------- |
| `JWT_SECRET`     | Yes      | —       | Server | HS256 signing secret (**minimum 32 random chars in production**).   |
| `JWT_EXPIRES_IN` | No       | `7d`    | Server | JWT expiration duration string (e.g. `1h`, `7d`).                   |
| `ADMIN_EMAIL`    | Seed only| —       | Server | Initial admin email used by `pnpm db:seed:admin`.                   |
| `ADMIN_PASSWORD` | Seed only| —       | Server | Initial admin password used by `pnpm db:seed:admin` (never logged). |

## Simulator & WebSocket Tuning

| Variable                    | Required | Default    | Scope  | Description                                        |
| --------------------------- | -------- | ---------- | ------ | -------------------------------------------------- |
| `SIMULATOR_ENABLED`         | No       | `true`     | Server | Enables automatic `demo` match simulation.         |
| `SIMULATOR_INTERVAL_MS`     | No       | `2500`     | Server | Delivery interval in ms (`250`–`3000`).            |
| `SIMULATOR_PROFILE`         | No       | `balanced` | Server | `balanced`, `high_scoring`, or `bowling_friendly`. |
| `WS_HEARTBEAT_INTERVAL_MS`  | No       | `30000`    | Server | Ping/pong sweep interval.                          |
| `WS_CLIENT_TIMEOUT_MS`      | No       | `60000`    | Server | Stale client termination threshold.                |
| `WS_MAX_PAYLOAD_BYTES`      | No       | `65536`    | Server | Max inbound WS frame size.                         |
| `WS_MAX_BUFFERED_BYTES`     | No       | `1048576`  | Server | Slow-client backpressure limit.                    |
| `WS_MAX_CONNECTIONS_PER_IP` | No       | `100`      | Server | Max concurrent sockets per IP.                     |
| `WS_MAX_CONNECTIONS_PER_USER`| No      | `20`       | Server | Max concurrent sockets per authenticated user.     |

## AI, Moderation & Chat Rate Limits

| Variable                         | Required | Default  | Scope  | Description                                          |
| -------------------------------- | -------- | -------- | ------ | ---------------------------------------------------- |
| `AI_PROVIDER`                    | No       | `gemini` | Server | Preferred provider: `gemini`, `groq`, `openrouter`.  |
| `GEMINI_API_KEY`                 | Optional | —        | Server | Gemini API key (required for live AI if selected).   |
| `GROQ_API_KEY`                   | Optional | —        | Server | Groq API key (optional fallback).                    |
| `OPENROUTER_API_KEY`             | Optional | —        | Server | OpenRouter API key (optional fallback).              |
| `AI_TIMEOUT_MS`                  | No       | `8000`   | Server | Request timeout for commentary / Ask Match.          |
| `AI_COMMENTARY_MODEL`            | No       | provider default | Server | Model override for commentary generation.     |
| `AI_ASK_MODEL`                   | No       | provider default | Server | Model override for Ask the Match.             |
| `AI_COMMENTARY_CONCURRENCY`      | No       | `2`      | Server | BullMQ commentary worker concurrency.                |
| `AI_COMMENTARY_MAX_RETRIES`      | No       | `3`      | Server | Bounded exponential backoff retry attempts.          |
| `AI_WORKER_ENABLED`              | No       | `true`   | Server | Set `false` on API replicas if using separate worker.|
| `ASK_RATE_LIMIT_MAX`             | No       | `10`     | Server | Ask Match max questions per window per user.         |
| `ASK_RATE_LIMIT_WINDOW_SECONDS`  | No       | `60`     | Server | Ask Match rate-limit window seconds.                 |
| `ASK_MAX_QUESTION_LENGTH`        | No       | `300`    | Server | Maximum Ask Match question character length.         |
| `CHAT_MAX_MESSAGE_LENGTH`        | No       | `500`    | Server | Maximum fan chat message length.                     |
| `CHAT_RATE_LIMIT_MAX`            | No       | `5`      | Server | Max chat messages per window per user.               |
| `CHAT_RATE_LIMIT_WINDOW_SECONDS` | No       | `10`     | Server | Chat rate-limit window seconds.                      |
| `MODERATION_TIMEOUT_MS`          | No       | `5000`   | Server | Timeout for AI chat moderation call.                 |
| `MODERATION_MODEL`               | No       | provider default | Server | Model override for chat moderation.           |

## Secret Rotation

1. **`JWT_SECRET`:** Rotate during low traffic (invalidates existing tokens cleanly).
2. **`DATABASE_URL` / `REDIS_URL`:** Update secret manager, roll API/worker replicas, revoke old credentials.
3. **AI Provider Keys:** Add new key, verify `/api/matches/demo/commentary` and `/ask`, revoke old key.
