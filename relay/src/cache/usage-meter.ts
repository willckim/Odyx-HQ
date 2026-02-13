import { getRedisClient } from './redis-client.js';

const FREE_TIER_MONTHLY_LIMIT = 10;
const TTL_SECONDS = 35 * 24 * 60 * 60; // 35 days

function getUsageKey(userId: string): string {
  const now = new Date();
  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `usage:${userId}:${yearMonth}`;
}

export async function incrementUsage(userId: string): Promise<number> {
  const redis = getRedisClient();
  const key = getUsageKey(userId);

  const pipeline = redis.pipeline();
  pipeline.incr(key);
  pipeline.expire(key, TTL_SECONDS);

  const results = await pipeline.exec();
  if (!results || !results[0]) {
    throw new Error('Failed to increment usage counter');
  }

  return results[0][1] as number;
}

export async function getUsage(userId: string): Promise<number> {
  const redis = getRedisClient();
  const key = getUsageKey(userId);
  const value = await redis.get(key);
  return value ? parseInt(value, 10) : 0;
}

export async function hasReachedFreeLimit(userId: string): Promise<boolean> {
  const usage = await getUsage(userId);
  return usage >= FREE_TIER_MONTHLY_LIMIT;
}

export async function getRemainingUsage(userId: string): Promise<number> {
  const usage = await getUsage(userId);
  return Math.max(0, FREE_TIER_MONTHLY_LIMIT - usage);
}
