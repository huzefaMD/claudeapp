#!/bin/sh
# Container entrypoint. Both steps are opt-in via environment variables, so the same image works
# on hosting platforms (single container, no shell) and with docker-compose (separate migrate service).
set -e

if [ "$RUN_MIGRATIONS" = "true" ]; then
  echo "[entrypoint] applying database migrations"
  # A failure here stops the container on purpose: never serve traffic against a half-migrated database.
  # Prisma takes a database lock, so several instances starting at once is safe.
  node node_modules/prisma/build/index.js migrate deploy
fi

if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
  echo "[entrypoint] bootstrapping the first admin if none exists"
  node scripts/create-admin.mjs --if-no-admin || echo "[entrypoint] WARNING: admin bootstrap failed (see above); starting the app anyway"
fi

exec node server.js
