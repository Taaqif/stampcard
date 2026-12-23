# syntax=docker/dockerfile:1

# ---- base ----
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@8.9.2 --activate
WORKDIR /repo

# ---- build: install all deps, build web + server ----
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc tsconfig.base.json ./
COPY patches ./patches
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --filter '!@stampcard/mobile'
COPY packages ./packages
COPY apps/server ./apps/server
COPY apps/web ./apps/web
# The release version (set by the Docker workflow from the tag), shown in the web app and by the server.
ARG APP_VERSION
ENV APP_VERSION=$APP_VERSION
RUN pnpm build
# Self-contained server folder with production dependencies only.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm --filter @stampcard/server deploy --prod /out

# ---- runtime ----
FROM node:22-alpine AS runtime
ARG APP_VERSION
ENV APP_VERSION=$APP_VERSION \
    NODE_ENV=production \
    PORT=3000 \
    WEB_DIST=/app/web
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/package.json ./package.json
COPY --from=build --chown=node:node /repo/apps/server/dist ./dist
COPY --from=build --chown=node:node /repo/apps/server/drizzle ./drizzle
COPY --from=build --chown=node:node /repo/apps/web/dist ./web
# For the embedded database (DATABASE_URL=file:/app/data): writable by the app; mount a volume here to keep it.
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "--enable-source-maps", "dist/index.js"]
