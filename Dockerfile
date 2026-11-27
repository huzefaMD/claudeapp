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

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 STORAGE_DIR=/data/storage
RUN useradd --system --uid 1001 app && mkdir -p /data/storage && chown -R app /data
COPY --from=builder --chown=app /app/.next/standalone ./
COPY --from=builder --chown=app /app/.next/static ./.next/static
COPY --from=builder --chown=app /app/public ./public
USER app
EXPOSE 3000
VOLUME /data/storage
# Healthy once the app answers. /login is public and renders without needing the database to be warm.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
