import type { Response, NextFunction } from 'express';
import { getRedisClient } from './redis-client.js';
import type { AuthenticatedRequest } from '../types/index.js';

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  burst: number;
}

const RATE_LIMITS: Record<string, RateLimitConfig> = {
  auth: { windowMs: 15 * 60 * 1000, maxRequests: 10, burst: 3 },
  intent: { windowMs: 60 * 1000, maxRequests: 30, burst: 10 },
  healing: { windowMs: 60 * 1000, maxRequests: 10, burst: 3 },
  payment: { windowMs: 60 * 1000, maxRequests: 5, burst: 2 },
  general: { windowMs: 60 * 1000, maxRequests: 60, burst: 20 },
};

/**
 * Sliding window rate limiter using Redis sorted sets.
 * Each request adds a timestamped entry; expired entries are pruned on check.
 */
async function checkRateLimit(
  userId: string,
  category: string,
  config: RateLimitConfig
): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }> {
  const redis = getRedisClient();
  const key = `ratelimit:${category}:${userId}`;
  const now = Date.now();
  const windowStart = now - config.windowMs;

  const pipeline = redis.pipeline();
  // Remove expired entries
  pipeline.zremrangebyscore(key, 0, windowStart);
  // Count current entries
  pipeline.zcard(key);
  // Add current request
  pipeline.zadd(key, now.toString(), `${now}:${Math.random().toString(36).slice(2, 8)}`);
  // Set expiry on the key
  pipeline.pexpire(key, config.windowMs);

  const results = await pipeline.exec();
  if (!results) {
    return { allowed: true, remaining: config.maxRequests, retryAfterMs: 0 };
  }

  const currentCount = (results[1]?.[1] as number) ?? 0;

  if (currentCount >= config.maxRequests) {
    // Find the oldest entry to compute retry-after
    const oldest = await redis.zrange(key, 0, 0, 'WITHSCORES');
    const oldestTimestamp = oldest.length >= 2 ? parseInt(oldest[1], 10) : now;
    const retryAfterMs = oldestTimestamp + config.windowMs - now;

    // Remove the request we just added since it's denied
    await redis.zremrangebyscore(key, now.toString(), now.toString());

    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(retryAfterMs, 1000),
    };
  }

  return {
    allowed: true,
    remaining: config.maxRequests - currentCount - 1,
    retryAfterMs: 0,
  };
}

export function rateLimiter(category: string) {
  const config = RATE_LIMITS[category] ?? RATE_LIMITS.general;

  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.sub ?? req.ip ?? 'anonymous';

    try {
      const result = await checkRateLimit(userId, category, config);

      res.setHeader('X-RateLimit-Limit', config.maxRequests.toString());
      res.setHeader('X-RateLimit-Remaining', result.remaining.toString());

      if (!result.allowed) {
        const retryAfterSec = Math.ceil(result.retryAfterMs / 1000);
        res.setHeader('Retry-After', retryAfterSec.toString());
        res.status(429).json({
          error: 'Too Many Requests',
          message: `Rate limit exceeded for ${category} endpoints`,
          retry_after_seconds: retryAfterSec,
        });
        return;
      }

      next();
    } catch {
      // If Redis is down, allow the request but log the failure
      next();
    }
  };
}
