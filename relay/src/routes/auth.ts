import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { issueTokenPair, hashRefreshToken } from '../auth/jwt.js';
import { getRedisClient } from '../cache/redis-client.js';
import { authMiddleware } from '../auth/middleware.js';
import { rateLimiter } from '../cache/rate-limiter.js';
import { appendAuditLog } from '../audit/logger.js';
import type { AuthenticatedRequest } from '../types/index.js';

const router = Router();
const prisma = new PrismaClient();

const LoginSchema = z.object({
  email: z.string().email(),
  provider: z.enum(['google', 'github']).optional(),
  provider_token: z.string().optional(),
});

const RefreshSchema = z.object({
  refresh_token: z.string().min(1),
});

/**
 * POST /api/v1/auth/login
 * Initiates authentication. In a full implementation, this would verify
 * the OAuth provider token. For now, it finds/creates the user and issues tokens.
 */
router.post('/login', rateLimiter('auth'), async (req, res, next) => {
  try {
    const body = LoginSchema.parse(req.body);

    // Find or create user
    let user = await prisma.user.findUnique({
      where: { email: body.email },
    });

    if (!user) {
      user = await prisma.user.create({
        data: { email: body.email },
      });
    }

    // Issue token pair
    const tokens = issueTokenPair(
      user.id,
      user.tier,
      user.stripeCustomerId
    );

    // Store refresh token hash in the database
    await prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: tokens.refreshTokenHash,
        expiresAt: tokens.expiresAt,
      },
    });

    await appendAuditLog({
      userId: user.id,
      action: 'auth.login',
      planId: null,
      details: { provider: body.provider ?? 'email' },
    });

    res.json({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      token_type: 'Bearer',
      expires_in: parseInt(process.env.JWT_ACCESS_TTL ?? '3600', 10),
      user: {
        id: user.id,
        email: user.email,
        tier: user.tier,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/auth/refresh
 * Rotates the refresh token. Old token is consumed, new pair is issued.
 */
router.post('/refresh', rateLimiter('auth'), async (req, res, next) => {
  try {
    const body = RefreshSchema.parse(req.body);
    const tokenHash = hashRefreshToken(body.refresh_token);

    // Find the session with this refresh token hash
    const session = await prisma.session.findFirst({
      where: {
        refreshTokenHash: tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
    });

    if (!session) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired refresh token',
      });
      return;
    }

    // Revoke the old session (single-use rotation)
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    // Issue new token pair
    const tokens = issueTokenPair(
      session.user.id,
      session.user.tier,
      session.user.stripeCustomerId
    );

    // Store new refresh token
    await prisma.session.create({
      data: {
        userId: session.user.id,
        refreshTokenHash: tokens.refreshTokenHash,
        expiresAt: tokens.expiresAt,
      },
    });

    res.json({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      token_type: 'Bearer',
      expires_in: parseInt(process.env.JWT_ACCESS_TTL ?? '3600', 10),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/auth/logout
 * Revokes all sessions for the user and blacklists the current JWT.
 */
router.post('/logout', authMiddleware, async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;
    const jti = authReq.user!.jti;
    const exp = authReq.user!.exp;

    // Revoke all sessions
    await prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    // Blacklist the current access token JTI in Redis
    const redis = getRedisClient();
    const ttl = exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) {
      await redis.setex(`blacklist:${jti}`, ttl, '1');
    }

    await appendAuditLog({
      userId,
      action: 'auth.logout',
      planId: null,
    });

    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

export default router;
