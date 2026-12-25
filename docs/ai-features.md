# AI Commentary & Ask the Match (Part 7)

## Architecture

Krikbuzz Live isolates all LLM calls behind a provider-independent interface in
`apps/api/src/modules/ai/providers/`:

- `AiProvider` (`ai-provider.interface.ts`): typed `generateJson()` contract with Zod schema validation, timeouts (`AbortController`), and structured `AiProviderError` (`retryable` flag).
- `configured-provider.ts`: adapters for **Gemini**, **Groq**, and **OpenRouter** using native `fetch` with zero hardcoded keys. Priority order follows `AI_PROVIDER`, falling back to any other keyed provider.

> **Hard invariant:** AI commentary and Ask the Match **never** block ball generation, ball persistence, official cricket scoring, simulator execution, or WebSocket ball delivery.

## Asynchronous Ball Commentary Pipeline

1. **Transactional outbox:** Inside `recordBallTransaction()`, a durable `Commentary` row (`status: PENDING`, unique per `ballId`) is created atomically alongside the persisted `Ball`.
2. **Redis/BullMQ enqueue:** Strictly after the DB transaction commits, `cricket.service.ts` enqueues a BullMQ job (`krikbuzz-commentary`, deterministic `jobId: commentary-<ballId>` for idempotency) with bounded retries (`AI_COMMENTARY_MAX_RETRIES`) and exponential backoff.
3. **Worker & outbox sweeper:** `commentary.worker.ts` runs independently with configurable concurrency (`AI_COMMENTARY_CONCURRENCY`). A periodic sweeper re-enqueues stale `PENDING` rows so restarts or transient Redis outages never silently lose jobs.
4. **Post-commit broadcast:** Once validated with Zod and saved (`status: GENERATED`), `aiEventBus` emits `commentary.generated`, bridged by `wsEventPublisher` onto the existing Redis Pub/Sub channel (`krikbuzz:match:{matchId}:balls`) and `/ws` gateway. Commentary events never touch ball `seq` numbers.
5. **Failure handling:** Retryable failures increment `retryCount` and throw back to BullMQ for backoff retry. After max retries (or non-retryable errors), the row is marked `FAILED` with sanitized `lastError` (API keys/tokens redacted).

## REST APIs

- `GET /api/matches/:id/commentary?cycleId=&sinceSeq=&limit=` — chronological commentary history (`PENDING` / `GENERATED` / `FAILED`) for replay and reconnect recovery.
- `GET /api/matches/:id/balls/:ballId/commentary` — single-ball commentary status and content.
- `POST /api/matches/:id/ask` — Bearer-authenticated, rate-limited (`ASK_RATE_LIMIT_MAX` / `ASK_RATE_LIMIT_WINDOW_SECONDS` per user, 2x per IP). Returns `{ "answer": "..." }`.
- `GET /api/matches/:id/innings/:inningsNumber/summary` — optional async innings summary (`InningsSummary`, unique per `inningsId`).

## Ask the Match Grounding & Security

- **Context builder** (`ask-match/context-builder.ts`) runs targeted DB queries and uses the existing deterministic cricket engine (`computeInningsScorecard`) for all numerical stats.
- **Prediction leaderboard** data is queried only when the question asks about predictions/leaderboard, exposing public fields only.
- **Fan chat exclusion:** Chat messages are never included in `MATCH_FACTS`.
- **Prompt injection protection:** Authoritative `MATCH_FACTS` JSON is strictly delimited from untrusted `USER_QUESTION` text, and system prompts forbid revealing internal instructions, keys, or private user fields.
- **No fabricated fallbacks:** If the AI provider is unconfigured or unavailable for non-deterministic questions, `POST /api/matches/:id/ask` returns HTTP `503` (`AI_UNAVAILABLE`).

## Environment Configuration

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=
GROQ_API_KEY=
OPENROUTER_API_KEY=
AI_TIMEOUT_MS=8000
AI_COMMENTARY_MODEL=
AI_ASK_MODEL=
AI_COMMENTARY_CONCURRENCY=2
AI_COMMENTARY_MAX_RETRIES=3
AI_WORKER_ENABLED=true
ASK_RATE_LIMIT_MAX=10
ASK_RATE_LIMIT_WINDOW_SECONDS=60
ASK_MAX_QUESTION_LENGTH=300
```
