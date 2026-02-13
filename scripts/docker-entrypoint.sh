#!/bin/sh
set -e

echo "================================================"
echo " ODYX SECURE RELAY — Starting"
echo " Environment: ${NODE_ENV}"
echo " Port: ${PORT:-8080}"
echo "================================================"

# ---------------------------------------------------------------------------
# 1. Validate critical environment variables
# ---------------------------------------------------------------------------
REQUIRED_VARS="ANTHROPIC_API_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET DATABASE_URL REDIS_URL"

for var in $REQUIRED_VARS; do
    eval val=\$$var
    if [ -z "$val" ]; then
        echo "FATAL: Required environment variable $var is not set."
        exit 1
    fi
done

echo "[✓] All required environment variables present."

# ---------------------------------------------------------------------------
# 2. Wait for dependent services (PostgreSQL, Redis)
# ---------------------------------------------------------------------------
MAX_RETRIES=60
RETRY_INTERVAL=3

# Extract host and port from DATABASE_URL for pg_isready
DB_HOST=$(echo "$DATABASE_URL" | sed -n 's|.*@\([^:/]*\).*|\1|p')
DB_PORT=$(echo "$DATABASE_URL" | sed -n 's|.*:\([0-9]*\)/.*|\1|p')
DB_HOST="${DB_HOST:-db}"
DB_PORT="${DB_PORT:-5432}"

# Wait for PostgreSQL
echo "[...] Waiting for PostgreSQL at ${DB_HOST}:${DB_PORT}..."
retries=0
until pg_isready -h "$DB_HOST" -p "$DB_PORT" -q 2>/dev/null; do
    retries=$((retries + 1))
    if [ "$retries" -ge "$MAX_RETRIES" ]; then
        echo "FATAL: PostgreSQL not available after ${MAX_RETRIES} retries ($(( MAX_RETRIES * RETRY_INTERVAL ))s)."
        exit 1
    fi
    echo "  Retry ${retries}/${MAX_RETRIES} — waiting ${RETRY_INTERVAL}s..."
    sleep $RETRY_INTERVAL
done
echo "[✓] PostgreSQL is ready."

# ---------------------------------------------------------------------------
# 3. Run database migrations
# ---------------------------------------------------------------------------
echo "[...] Running Prisma migrations..."
npx prisma migrate deploy
echo "[✓] Database migrations complete."

# ---------------------------------------------------------------------------
# 4. Start the Node.js relay server
# ---------------------------------------------------------------------------
echo "[...] Starting Odyx Relay server..."
exec node dist/server.js
