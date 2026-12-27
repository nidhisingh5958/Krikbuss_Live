# Security Audit — Krikbuzz Live (Part 9)

Date: 2026-12-27

## Methodology

1. Static review of authentication, authorization, API validation, rate limiting, WebSocket security, AI prompt handling, and Docker/env configuration.
2. Live dependency audit via `pnpm audit --audit-level=moderate` and `pnpm audit --prod --audit-level=moderate`.

No real secrets, tokens, or credentials appear in this document.

---

## Security Controls Verified (PASS)

- **Password hashing:** Argon2id (`apps/api/src/modules/auth/password.service.ts`), strength-validated, never returned or logged.
- **JWT & revocation:** HS256 signed tokens with `JWT_SECRET` (min 32 chars in production), HttpOnly `krikbuzz_token` cookie + Bearer support, Redis `jti` revocation on logout.
- **RBAC enforcement:** `requireAdmin` re-queries live PostgreSQL `role` and `isActive` on every privileged request — demoted or deactivated admins cannot reuse stale JWTs.
- **Public signup mass-assignment prevention:** Zod `.strict()` schemas disallow `role`, `passwordHash`, `isActive`, and `emailVerified`.
- **SQL injection:** All database access uses Prisma parameterized queries or tagged `Prisma.sql`.
- **XSS:** Fan chat messages, commentary, and Ask Match answers render strictly as plain React text nodes (no `dangerouslySetInnerHTML`).
- **Rate limiting:** Redis-backed limits on signup, login, fan chat (atomic Lua `5 msgs / 10s / user`), and Ask the Match (atomic Lua per-user + 2x per-IP).
- **WebSocket hardening:** Origin allowlist check, single-use short-lived WS tickets (`POST /api/auth/ws-ticket`), per-IP and per-user connection caps, `maxPayload` cap, read-only inbound protocol, heartbeat timeout, and slow-client backpressure disconnection.
- **AI safety:** Strictly delimited `MATCH_FACTS` vs untrusted `USER_QUESTION`, chat excluded from authoritative facts, API keys redacted from sanitized `lastError`, fail-closed HTTP `503` for both moderation and Ask the Match when providers are unavailable.

---

## Dependency Security Audit (`pnpm audit`)

Actual command output on 2026-12-27:

- **Total (`pnpm audit --audit-level=moderate`):** 12 advisories (5 moderate, 5 high, 2 critical)
- **Production-only (`pnpm audit --prod --audit-level=moderate`):** 7 advisories (2 moderate, 5 high, 0 critical)

| Package                     | Severity | Scope      | Path                                                  | Patched    | Real Exposure & Mitigation                                                                                          |
| --------------------------- | -------- | ---------- | ----------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------- |
| `postcss`                   | High/Mod | Prod trans | `apps/web > next > postcss`                           | `>=8.5.23` | Build-time CSS compiler only; not exposed to untrusted runtime CSS input in production. Upgrade Next when safe.     |
| `zod`                       | High     | Prod       | `apps/api > zod`                                      | `>=4.6.6`  | Breaking major upgrade (Zod v3 → v4). Mitigated by `express.json({ limit: '1mb' })` and `.max()` bounds everywhere. |
| `deepmerge-ts`              | High     | Prod trans | `apps/api > @prisma/client > prisma > @prisma/config` | `>=8.0.0`  | Prisma CLI config loader; not called during live HTTP/WS request handling.                                          |
| `effect`                    | High     | Prod trans | `apps/api > @prisma/client > prisma > @prisma/config` | `>=3.22.1` | Prisma CLI config schema loader; not called during live HTTP/WS request handling.                                   |
| `tinypool`                  | Critical | Dev-only   | `. > vitest > tinypool`                               | `>=2.1.2`  | Test worker pool only; NOT shipped in production runtime. Requires major Vitest 4 upgrade.                          |
| `vitest` / `@vitest/mocker` | Mod      | Dev-only   | `. > vitest`                                          | `>=4.1.12` | Test runner only; NOT shipped in production runtime. Requires major Vitest 4 upgrade.                               |

---

## Remaining Security Risks / Pre-Production Checklist

1. **Zod v3 → v4 migration** (High advisory on oversized constrained collections): Schedule a dedicated migration PR after Part 9 to avoid breaking schema changes silently.
2. **Vitest v3 → v4 upgrade** (Critical dev-only `tinypool` advisory): Upgrade in CI/dev environment when ready; never execute untrusted code inside Vitest.
3. **CORS single-origin config:** Currently bound to `env.WEB_URL`; ensure exact HTTPS origin(s) are set in production.
4. **TLS / WSS termination & cookie `Secure` flag:** Must be enforced at reverse proxy / load balancer in production.
5. **No live LLM keys tested locally:** Confirm production API keys are stored in a secrets manager, rotated regularly, and never checked into git.
