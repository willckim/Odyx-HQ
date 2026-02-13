import { Router, raw } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../auth/middleware.js';
import { requireTier } from '../auth/rbac.js';
import { rateLimiter } from '../cache/rate-limiter.js';
import { createSPT, confirmPayment } from '../stripe-acp/spt-manager.js';
import { handleStripeWebhook } from '../stripe-acp/webhook.js';
import { appendAuditLog } from '../audit/logger.js';
import type { AuthenticatedRequest } from '../types/index.js';

const router = Router();

const CreateSPTSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.string().length(3),
  merchant_url: z.string().url(),
  payment_method_id: z.string().min(1),
});

const ConfirmPaymentSchema = z.object({
  spt_id: z.string().min(1),
  plan_id: z.string().min(1),
  hitl_approval_token: z.string().min(1),
});

/**
 * POST /api/v1/payment/create-spt
 * Generate a Stripe Shared Payment Token. Requires PRO tier or higher.
 */
router.post(
  '/create-spt',
  authMiddleware,
  requireTier('PRO'),
  rateLimiter('payment'),
  async (req, res, next) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const userId = authReq.user!.sub;
      const stripeCustomerId = authReq.user!.stripe_customer_id;

      if (!stripeCustomerId) {
        res.status(400).json({
          error: 'Bad Request',
          message: 'No Stripe customer ID associated with this account',
        });
        return;
      }

      const body = CreateSPTSchema.parse(req.body);

      const spt = await createSPT(stripeCustomerId, body);

      await appendAuditLog({
        userId,
        action: 'payment.create_spt',
        planId: null,
        details: {
          spt_id: spt.spt_id,
          amount: body.amount,
          currency: body.currency,
          merchant_url: body.merchant_url,
          brand: spt.brand,
          last4: spt.last4,
        },
      });

      res.json(spt);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/payment/confirm
 * Finalize payment after HITL approval.
 */
router.post(
  '/confirm',
  authMiddleware,
  rateLimiter('payment'),
  async (req, res, next) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const userId = authReq.user!.sub;
      const body = ConfirmPaymentSchema.parse(req.body);

      const result = await confirmPayment(body.spt_id, body.plan_id);

      await appendAuditLog({
        userId,
        action: 'payment.confirm',
        planId: body.plan_id,
        details: {
          spt_id: body.spt_id,
          status: result.status,
          payment_intent_id: result.payment_intent_id,
        },
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/payment/webhook
 * Stripe webhook receiver. Uses raw body for signature verification.
 * This route is mounted separately in server.ts with raw body parsing.
 */
router.post('/webhook', raw({ type: 'application/json' }), handleStripeWebhook);

export default router;
