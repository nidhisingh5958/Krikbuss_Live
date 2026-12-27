# Production Readiness — Krikbuzz Live (Part 10)

Date: 2026-12-27

## Overall Release Status

**LOCAL / CONTAINER-READY — NOT YET PUBLICLY DEPLOYED**

No public cloud PaaS credentials (`vercel`, `flyctl`, `railway`, `render`, `gcloud`) or live LLM API keys are configured in this local environment. All code, Dockerfiles, production Compose topology, SEO/error pages, readiness telemetry, backup/restore verification, and automated tests are verified locally.

---

## Prerequisites Before Public Release

1. **Managed PostgreSQL 16+** with TLS, automated daily backups, and point-in-time recovery.
2. **Managed Redis 7+** with authentication, TLS (`rediss://`), and persistence enabled (`AOF`).
3. **Cloud host with persistent WebSocket support** (`wss://`, upgrade forwarding, idle timeout >= 60s).
4. **HTTPS frontend hosting** (Next.js standalone container or Vercel) pointing at `https://` API and `wss://` WS URLs.
5. **Secrets manager** holding production `JWT_SECRET` (min 32 random chars), DB/Redis URLs, `ADMIN_EMAIL`/`ADMIN_PASSWORD`, and at least one AI provider key (`GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`).

## Resolved Issues (Parts 9–10)

- Fixed `RETIRED_HURT` counting as a team wicket in `cricket.calculations.ts` (covered by regression + 25-seed randomized invariant tests).
- Fixed premature `live` transition during backpressured WS replay in `websocket.replay.ts`.
- Eliminated N+1 query in `listMatches()`.
- Bounded client-side `aiCommentaries` map to 150 entries.
- Added multi-stage non-root Dockerfiles (`apps/api/Dockerfile`, `apps/web/Dockerfile`), `.dockerignore`, and `docker-compose.prod.yml` with controlled one-shot `migrate` step.
- Added simulator health metrics (`running`, `hasLock`, `ballsGenerated`, `generationFailures`, `lastBallAt`) to `GET /api/health/ready`.
- Added production `icon.svg`, `not-found.tsx`, `error.tsx`, `robots.ts`, `sitemap.ts`, and Open Graph metadata.
- Verified real `pg_dump` / `pg_restore` backup restoration on PostgreSQL 16.

## Outstanding Risks / Blockers for Public Production

| Item                                    | Blocking Public Launch? | Notes                                                                              |
| --------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| Public cloud deployment & HTTPS/WSS DNS | Yes                     | Not executed — requires cloud provider credentials and domain.                     |
| Live AI provider key verification       | Yes (for live AI chat/commentary) | All AI paths verified with mocks locally; real keys not configured locally. |
| `zod` v3 → v4 major upgrade             | No (mitigated)          | See `docs/SECURITY_AUDIT.md`; mitigated via 1 MB body limit and `.max()` bounds.   |
| `vitest` / `tinypool` v4 upgrade        | No (dev-only)           | Test runner only; not shipped in production Docker images.                         |
| Playwright browser E2E suite            | Recommended             | Not installed in this workspace.                                                   |
