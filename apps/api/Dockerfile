# -----------------------------------------------------------------------------
# Krikbuzz Live API — Production Multi-Stage Dockerfile
# Build from repository root:
#   docker build -f apps/api/Dockerfile -t krikbuzz-api .
# -----------------------------------------------------------------------------
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
WORKDIR /app

FROM base AS builder
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma/

RUN pnpm install --frozen-lockfile --filter @krikbuzz/shared... --filter @krikbuzz/api...

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN pnpm --filter @krikbuzz/shared build \
 && pnpm --filter @krikbuzz/api build

FROM node:22-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

RUN apk add --no-cache openssl tini \
 && addgroup -S krikbuzz && adduser -S krikbuzz -G krikbuzz

COPY --from=builder --chown=krikbuzz:krikbuzz /app/node_modules ./node_modules
COPY --from=builder --chown=krikbuzz:krikbuzz /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder --chown=krikbuzz:krikbuzz /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=krikbuzz:krikbuzz /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=krikbuzz:krikbuzz /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=krikbuzz:krikbuzz /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder --chown=krikbuzz:krikbuzz /app/apps/api/prisma ./apps/api/prisma

USER krikbuzz
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "apps/api/dist/server.js"]
