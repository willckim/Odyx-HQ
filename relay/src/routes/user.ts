import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware } from '../auth/middleware.js';
import { getAuditLogs, deleteUserAuditLogs } from '../audit/logger.js';
import { appendAuditLog } from '../audit/logger.js';
import { getRemainingUsage, getUsage } from '../cache/usage-meter.js';
import type { AuthenticatedRequest } from '../types/index.js';

const router = Router();
const prisma = new PrismaClient();

/**
 * GET /api/v1/user/profile
 * Returns account details and subscription tier.
 */
router.get('/profile', authMiddleware, async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        tier: true,
        stripeCustomerId: true,
        createdAt: true,
      },
    });

    if (!user) {
      res.status(404).json({
        error: 'Not Found',
        message: 'User not found',
      });
      return;
    }

    const usage = await getUsage(userId);
    const remaining = await getRemainingUsage(userId);

    res.json({
      id: user.id,
      email: user.email,
      tier: user.tier,
      stripe_customer_id: user.stripeCustomerId,
      created_at: user.createdAt.toISOString(),
      usage: {
        current_month: usage,
        remaining: user.tier === 'FREE' ? remaining : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/user/history
 * Returns paginated action history from audit logs.
 */
router.get('/history', authMiddleware, async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;
    const cursor = req.query.cursor as string | undefined;
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 100);

    const result = await getAuditLogs(userId, cursor, limit);

    res.json({
      data: result.data.map((log) => ({
        id: log.id,
        action: log.action,
        plan_id: log.planId,
        details: log.details,
        created_at: log.createdAt.toISOString(),
      })),
      cursor: result.cursor,
      has_more: result.has_more,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/v1/user/data
 * GDPR data deletion — removes all user data including audit logs and sessions.
 */
router.delete('/data', authMiddleware, async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;

    // Record the deletion request before deleting
    await appendAuditLog({
      userId,
      action: 'user.data_deletion_requested',
      planId: null,
    });

    // Delete sessions
    await prisma.session.deleteMany({ where: { userId } });

    // Delete audit logs
    const deletedLogs = await deleteUserAuditLogs(userId);

    // Delete user
    await prisma.user.delete({ where: { id: userId } });

    res.json({
      deleted: true,
      message: 'All user data has been permanently deleted',
      details: {
        sessions_deleted: true,
        audit_logs_deleted: deletedLogs,
        user_deleted: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
