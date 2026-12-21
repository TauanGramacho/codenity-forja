# syntax=docker/dockerfile:1.7

FROM oven/bun:1.4.5 AS base
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/auth/package.json packages/auth/
COPY packages/db/package.json packages/db/
COPY packages/email/package.json packages/email/
COPY packages/shared/package.json packages/shared/

FROM base AS build
RUN bun install --frozen-lockfile
COPY . .
RUN bun run check && bun run build

FROM base AS producao
RUN bun install --frozen-lockfile --production && rm -rf /root/.bun/install/cache

FROM oven/bun:1.4.5-slim
WORKDIR /app
RUN mkdir /dados && chown bun:bun /dados && chmod 700 /dados
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORTA=3200 \
    DADOS=/dados \
    WEB_DIR=apps/web/dist
COPY --from=producao --chown=root:root /app /app
COPY --chown=root:root apps/api/src apps/api/src
COPY --chown=root:root apps/api/ia apps/api/ia
COPY --chown=root:root packages packages
COPY --from=build --chown=root:root /app/apps/web/dist apps/web/dist
USER bun
EXPOSE 3200
VOLUME /dados
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:3200/api/saude').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
STOPSIGNAL SIGTERM
CMD ["bun", "apps/api/src/index.ts"]
