# ============================================================================
# ODYX SECURE RELAY — Production Dockerfile (Root Context Version)
# ============================================================================

# ---------------------------------------------------------------------------
# Stage 1: Dependencies
# ---------------------------------------------------------------------------
FROM node:20-alpine AS deps
WORKDIR /app

RUN apk add --no-cache python3 make g++ curl

# Adjusted: Copy manifests from the relay subfolder
COPY relay/package.json relay/package*.json ./
COPY relay/prisma ./prisma/

RUN npm install --ignore-scripts \
    && npm rebuild bcrypt --build-from-source \
    && npx prisma generate

# ---------------------------------------------------------------------------
# Stage 2: Build
# ---------------------------------------------------------------------------
FROM node:20-alpine AS builder
WORKDIR /app

# Adjusted: Copy config and source from relay subfolder
COPY relay/package.json relay/package*.json relay/tsconfig.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/prisma ./prisma
COPY relay/src ./src

RUN npx tsc --project tsconfig.json \
    && test -f dist/server.js || (echo "FATAL: tsc did not produce dist/server.js" && exit 1)

# ---------------------------------------------------------------------------
# Stage 3: Production Runtime
# ---------------------------------------------------------------------------
FROM node:20-alpine AS runtime

RUN addgroup -g 1001 -S odyx \
    && adduser -S odyx -u 1001 -G odyx

WORKDIR /app

RUN apk add --no-cache curl dumb-init ca-certificates postgresql-client \
    && update-ca-certificates

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=deps /app/prisma ./prisma
# Adjusted: Get package.json from relay subfolder
COPY relay/package.json ./

# Adjusted: Copy entrypoint from the scripts folder at root
COPY scripts/docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

RUN mkdir -p /app/logs /app/tmp \
    && chown -R odyx:odyx /app

USER odyx

ENV NODE_ENV=production \
    PORT=8080 \
    NO_UPDATE_NOTIFIER=1 \
    NODE_OPTIONS="--max-old-space-size=512 --dns-result-order=ipv4first" \
    NO_COLOR=1

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:8080/api/v1/health || exit 1

ENTRYPOINT ["dumb-init", "--"]
CMD ["docker-entrypoint.sh"]