import type { Response, NextFunction } from 'express';
import { verifyAccessToken } from './jwt.js';
import { getRedisClient } from '../cache/redis-client.js';
import type { AuthenticatedRequest } from '../types/index.js';
import pino from 'pino';

const logger = pino({ name: 'auth-middleware' });

/**
 * Express middleware: validates Bearer token, attaches user to req,
 * checks Redis blacklist for jti (revoked tokens).
 */
export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Missing or invalid Authorization header',
    });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const payload = verifyAccessToken(token);

    // Check Redis blacklist for revoked tokens (jti)
    const redis = getRedisClient();
    const isRevoked = await redis.get(`blacklist:${payload.jti}`);

    if (isRevoked) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Token has been revoked',
      });
      return;
    }

    req.user = payload;
    next();
  } catch (err) {
    logger.warn({ err }, 'JWT verification failed');
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired token',
    });
  }
}
