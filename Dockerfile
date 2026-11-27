# syntax=docker/dockerfile:1
FROM node:22-slim AS base
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Also used by docker-compose for one-off tasks (migrations, creating the first admin).
FROM deps AS builder
COPY . .
# prisma.config.ts insists on DATABASE_URL even though generate/build never connect to a database.
# This placeholder exists only for this one command (not in the image's environment); the real
# URL is supplied at runtime.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public" npx prisma generate \
 && DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public" npm run build

# The Prisma CLI that `prisma migrate deploy` needs, with its REAL dependency closure: a clean
# production install of the exact Prisma version the project uses, in its own stage (so pruning
# actually shrinks the final image). The app's own query engine and client are already in the standalone output.
FROM builder AS migrator
# bcryptjs is also staged: the app bundles it into its server code, so the first-admin script needs its own copy.
RUN PV="$(node -p "require('./node_modules/prisma/package.json').version")" \
 && BV="$(node -p "require('./node_modules/bcryptjs/package.json').version")" \
 && mkdir /out && cd /out && npm init -y >/dev/null \
 && npm install --omit=dev --no-audit --no-fund "prisma@$PV" "bcryptjs@$BV" dotenv \
 && rm -f node_modules/prisma/libquery_engine-*
# NOT pruned: @prisma/engines/libquery_engine-*. The CLI checks that it exists before every command and
# tries to download it if missing (migrations don't use it, but without network that download hangs).

FROM base AS runner
# AUTH_TRUST_HOST: hosting platforms put the app behind their own TLS terminator and the public host
# name is not known to the container. (Email links use APP_URL, not the Host header.)
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 STORAGE_DIR=/data/storage AUTH_TRUST_HOST=true
RUN useradd --system --create-home --uid 1001 app && mkdir -p /data/storage && chown -R app /data
COPY --from=builder --chown=app /app/.next/standalone ./
COPY --from=builder --chown=app /app/.next/static ./.next/static
COPY --from=builder --chown=app /app/public ./public
# Migration CLI + first-admin script, so a single container can set itself up (see docker-entrypoint.sh).
COPY --from=migrator --chown=app /out/node_modules ./node_modules
COPY --from=builder --chown=app /app/prisma ./prisma
COPY --from=builder --chown=app /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=app /app/scripts/create-admin.mjs ./scripts/create-admin.mjs
COPY --chown=app --chmod=755 docker-entrypoint.sh ./docker-entrypoint.sh
USER app
EXPOSE 3000
VOLUME /data/storage
# Healthy once the app answers. /login is public and renders without needing the database to be warm.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./docker-entrypoint.sh"]
