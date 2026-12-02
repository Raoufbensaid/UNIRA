# syntax=docker/dockerfile:1
# Cibles : api, worker, migrate, web. L'application mobile passe par EAS.
FROM node:24-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10.26.1
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter "!@unira/mobile"
# Génération du client : aucune connexion, l'adresse est fictive.
RUN DATABASE_URL=postgresql://x:x@localhost/x pnpm db:generate
RUN pnpm --filter @unira/api --filter @unira/worker build
# Adresse interne de l'API, figée dans la configuration Next à la construction.
ARG API_INTERNAL_URL=http://api:4000
RUN API_INTERNAL_URL=$API_INTERNAL_URL pnpm --filter @unira/web build

FROM build AS pruned
RUN rm -rf node_modules apps/*/node_modules packages/*/node_modules apps/web/.next \
 && pnpm install --prod --frozen-lockfile --filter "@unira/api..." --filter "@unira/worker..."

FROM base AS server
ENV NODE_ENV=production
COPY --from=pruned --chown=node:node /app /app
USER node

FROM server AS migrate
WORKDIR /app/packages/database
CMD ["node", "/app/node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM server AS worker
WORKDIR /app/apps/worker
CMD ["node", "dist/main.js"]

FROM server AS api
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM base AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
