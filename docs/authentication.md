# Krikbuzz Live — Authentication & Authorization Guide

## Overview

Authentication combines:

- **Argon2id password hashing** (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`)
- **Signed HS256 JWTs** with `sub` (user ID), `role`, `jti` (unique token ID), `iat`, and `exp`
- **Dual transport**: JSON response returns `{ token, user }` for Bearer API clients, while browsers receive an `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookie named `krikbuzz_token` so the frontend never stores JWTs in `localStorage`
- **Redis-backed `jti` revocation** on `POST /api/auth/logout` with TTL matching the token's remaining lifetime
- **Database-backed RBAC verification** on every protected request (active status) and privileged role check (`requireRole` / `requireAdmin`), ensuring demoted or deactivated accounts lose access immediately

## Environment Variables

| Variable         | Purpose                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `JWT_SECRET`     | HS256 signing secret (`>= 16` chars dev/test, `>= 32` chars production) |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`)                                           |
| `ADMIN_EMAIL`    | Optional email used by `pnpm db:seed:admin`                             |
| `ADMIN_PASSWORD` | Optional password meeting policy used by `pnpm db:seed:admin`           |

## Password Policy

- Length: `8` to `128` characters
- Must contain at least one ASCII letter (`A-Z` / `a-z`) and one digit (`0-9`)
- Inputs exceeding `128` characters are rejected prior to hashing to avoid Argon2 DoS

## Endpoints

### `POST /api/auth/signup`

Rate limit: **5 requests / 15 minutes / IP** (Redis-backed).

Always assigns `role: "FAN"`. Any extra fields such as `role`, `isActive`, `emailVerified`, or `passwordHash` are rejected with HTTP `400`.

Request:

```json
{
  "name": "Nidhi Singh",
  "email": "nidhi@example.com",
  "password": "SecurePass123"
}
```

Response (`201 Created`):

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "uuid",
    "name": "Nidhi Singh",
    "email": "nidhi@example.com",
    "role": "FAN",
    "avatarUrl": null
  }
}
```

Errors: `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_EXISTS`, `429 RATE_LIMITED`.

---

### `POST /api/auth/login`

Rate limit: **10 requests / 15 minutes / IP** (Redis-backed).

Request:

```json
{
  "email": "nidhi@example.com",
  "password": "SecurePass123"
}
```

Response (`200 OK`): same `{ token, user }` contract. Updates `lastLoginAt`.

Errors: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (identical message whether email exists or password is wrong), `403 ACCOUNT_DISABLED` (only returned after a valid password match on a deactivated account), `429 RATE_LIMITED`.

---

### `GET /api/auth/me`

Requires valid Bearer token or `krikbuzz_token` cookie.

Response (`200 OK`):

```json
{
  "user": {
    "id": "uuid",
    "name": "Nidhi Singh",
    "email": "nidhi@example.com",
    "role": "FAN",
    "avatarUrl": null
  }
}
```

---

### `POST /api/auth/logout`

Requires authentication.

1. Records `auth:revoked:<jti>` in Redis with TTL equal to the token's remaining lifetime.
2. Clears the `krikbuzz_token` cookie.

> **Important note on logout & Redis:** Standard stateless JWTs cannot be invalidated by clearing a client cookie alone. Krikbuzz Live layers a Redis-backed `jti` revocation list on top of JWT verification so logout immediately rejects the token while Redis is reachable. If Redis is temporarily unreachable, the API logs a warning and falls back to token expiration/cookie removal rather than hard-failing all authenticated traffic.

---

### User Profile Endpoints

- **`GET /api/users/me`** (auth required): Returns full safe `User` record (excludes `passwordHash`).
- **`PATCH /api/users/me`** (auth required): Strictly accepts only `{ name?, avatarUrl? }`. Attempting to pass `role`, `email`, or `password` fails with `400 VALIDATION_ERROR`.
- **`GET /api/users/:id`** (public): Returns `PublicUser` (`id`, `name`, `role`, `avatarUrl`, `createdAt`). Never exposes `email`, `passwordHash`, `isActive`, `emailVerified`, or `lastLoginAt`.

---

### Admin Authorization Probe

- **`GET /api/auth/admin-check`** (`authenticateUser`, `requireAdmin`): Returns `{ "ok": true, "role": "ADMIN" }` only if the user's **current database record** is active and has `role = ADMIN`.

## Authorization Middleware

- `authenticateUser`: Verifies Bearer/cookie JWT, checks Redis revocation (`jti`), loads user from PostgreSQL, enforces `isActive = true`.
- `optionalAuthentication`: Attaches `req.user` if a valid active token is present; silently continues otherwise.
- `requireRole(...roles)`: Re-queries `role` and `isActive` from PostgreSQL before allowing access (`403 FORBIDDEN` on mismatch).
- `requireAdmin`: Shorthand for `requireRole('ADMIN')`.

## Admin Provisioning

Admin accounts cannot be created via public signup. Provision the initial administrator using environment variables and the trusted seed script:

```bash
ADMIN_EMAIL="admin@krikbuzz.local" \
ADMIN_PASSWORD="ChangeMeAdmin123" \
pnpm db:seed:admin
```

- Email is normalized to lowercase and validated.
- Password is validated against the policy and hashed with Argon2id.
- Credentials are never logged.
- Re-running the script when the admin already exists leaves the existing password unchanged.

## Security Considerations

- Pino logger redacts `authorization`, `cookie`, `set-cookie`, `password`, `passwordHash`, `secret`, `token`, and `apiKey`.
- CORS is strictly locked to `WEB_URL` with `credentials: true`.
- Helmet sets standard HTTP security headers; `X-Powered-By` is disabled.
- All database access uses Prisma parameterized queries.
- All request payloads use strict Zod schemas to prevent mass assignment.
