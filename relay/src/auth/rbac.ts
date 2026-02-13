import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest, Tier } from '../types/index.js';

const TIER_HIERARCHY: Record<Tier, number> = {
  FREE: 0,
  PRO: 1,
  ENTERPRISE: 2,
};

/**
 * Tier-based access control middleware.
 * Requires the user to have at least the specified tier level.
 *
 * Usage: router.post('/endpoint', authMiddleware, requireTier('PRO'), handler)
 */
export function requireTier(minimumTier: Tier) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required',
      });
      return;
    }

    const userTierLevel = TIER_HIERARCHY[req.user.tier] ?? 0;
    const requiredTierLevel = TIER_HIERARCHY[minimumTier];

    if (userTierLevel < requiredTierLevel) {
      res.status(403).json({
        error: 'Forbidden',
        message: `This endpoint requires ${minimumTier} tier or higher`,
        current_tier: req.user.tier,
        required_tier: minimumTier,
      });
      return;
    }

    next();
  };
}
