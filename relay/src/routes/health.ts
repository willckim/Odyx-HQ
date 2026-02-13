import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { isRedisHealthy } from '../cache/redis-client.js';

const router = Router();
const prisma = new PrismaClient();

/**
 * GET /api/v1/health
 * Basic healthcheck for Render. Returns 200 if the process is alive.
 */
router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'odyx-relay',
    version: process.env.npm_package_version ?? '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/v1/health/ready
 * Readiness probe — checks that both PostgreSQL and Redis are reachable.
 */
router.get('/ready', async (_req, res) => {
  const checks: Record<string, { status: string; latency_ms?: number }> = {};

  // Check PostgreSQL
  const pgStart = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.postgres = { status: 'ok', latency_ms: Date.now() - pgStart };
  } catch {
    checks.postgres = { status: 'error', latency_ms: Date.now() - pgStart };
  }

  // Check Redis
  const redisStart = Date.now();
  try {
    const healthy = await isRedisHealthy();
    checks.redis = {
      status: healthy ? 'ok' : 'error',
      latency_ms: Date.now() - redisStart,
    };
  } catch {
    checks.redis = { status: 'error', latency_ms: Date.now() - redisStart };
  }

  const allHealthy = Object.values(checks).every((c) => c.status === 'ok');

  res.status(allHealthy ? 200 : 503).json({
    status: allHealthy ? 'ready' : 'not_ready',
    checks,
    timestamp: new Date().toISOString(),
  });
});

export default router;
