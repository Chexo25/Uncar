# syntax=docker/dockerfile:1
FROM oven/bun:1.4 AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN bun install --frozen-lockfile --production --filter '@uncar/api'

FROM oven/bun:1.4 AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY package.json ./
COPY packages/shared ./packages/shared
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/
COPY apps/api/src ./apps/api/src
WORKDIR /app/apps/api
# Mount points owned by the unprivileged user: a fresh named volume inherits this ownership.
RUN mkdir -p /data/gpx /data/gtfs && chown -R bun:bun /data
USER bun
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=5 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT ?? 3001) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["bun", "src/index.ts"]
