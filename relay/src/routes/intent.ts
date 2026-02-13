import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../auth/middleware.js';
import { rateLimiter } from '../cache/rate-limiter.js';
import { generateActionPlan } from '../orchestrator/claude-client.js';
import { CompactionManager } from '../orchestrator/compaction-manager.js';
import { VisionHealer } from '../healing/vision-healer.js';
import { appendAuditLog } from '../audit/logger.js';
import { incrementUsage, hasReachedFreeLimit } from '../cache/usage-meter.js';
import type { AuthenticatedRequest } from '../types/index.js';

const router = Router();
const compactionManager = new CompactionManager();
const visionHealer = new VisionHealer();

const IntentPlanSchema = z.object({
  intent: z.string().min(1).max(2000),
  action_tree: z.object({
    url: z.string().url(),
    title: z.string(),
    timestamp: z.string(),
    action_tree: z.array(z.any()),
    screenshot_b64: z.string().optional(),
    viewport: z.object({
      width: z.number().positive(),
      height: z.number().positive(),
    }),
  }),
  session_context: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.union([z.string(), z.array(z.any())]),
      })
    )
    .optional(),
});

const IntentHealSchema = z.object({
  screenshot_b64: z.string().min(1),
  failed_step: z.object({
    step_id: z.string(),
    action: z.enum(['click', 'type', 'select', 'scroll', 'wait', 'screenshot', 'navigate']),
    target: z.object({
      primary: z.string(),
      aria_label: z.string().optional(),
      text_content: z.string().optional(),
      visual_description: z.string().optional(),
      bounding_box_hint: z
        .object({
          x: z.number(),
          y: z.number(),
          width: z.number(),
          height: z.number(),
        })
        .optional(),
    }),
    value: z.string().optional(),
    timeout_ms: z.number(),
    on_failure: z.enum(['heal', 'skip', 'abort']),
  }),
  viewport: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  plan_id: z.string(),
});

const IntentConfirmSchema = z.object({
  plan_id: z.string(),
  approval_token: z.object({
    plan_id: z.string(),
    step_id: z.string(),
    action_hash: z.string(),
    approved_at: z.string(),
    user_id: z.string(),
    nonce: z.string(),
    signature: z.string(),
  }),
});

/**
 * POST /api/v1/intent/plan
 * Submit Action Tree + intent, get back an Action Plan from Claude.
 */
router.post('/plan', authMiddleware, rateLimiter('intent'), async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;
    const tier = authReq.user!.tier;

    // Check free tier usage limits
    if (tier === 'FREE') {
      const exceeded = await hasReachedFreeLimit(userId);
      if (exceeded) {
        res.status(429).json({
          error: 'Usage Limit Exceeded',
          message: 'Free tier limit of 10 intents per month reached. Upgrade to Pro for unlimited.',
        });
        return;
      }
    }

    const body = IntentPlanSchema.parse(req.body);

    // Apply compaction if conversation history is long
    let sessionContext = body.session_context ?? [];
    if (sessionContext.length > 0) {
      sessionContext = await compactionManager.maybeCompact(sessionContext);
    }

    // Generate the action plan via Claude
    const plan = await generateActionPlan(
      body.intent,
      body.action_tree,
      sessionContext
    );

    // Increment usage for free tier users
    if (tier === 'FREE') {
      await incrementUsage(userId);
    }

    // Audit log
    await appendAuditLog({
      userId,
      action: 'intent.plan',
      planId: plan.plan_id,
      details: {
        url: body.action_tree.url,
        intent: body.intent.slice(0, 200),
        steps: plan.steps.length,
        confidence: plan.confidence,
      },
    });

    res.json(plan);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/intent/heal
 * Submit screenshot + failed step for self-healing vision analysis.
 */
router.post('/heal', authMiddleware, rateLimiter('healing'), async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;
    const body = IntentHealSchema.parse(req.body);

    const result = await visionHealer.heal({
      screenshot_b64: body.screenshot_b64,
      failed_step: body.failed_step,
      viewport: body.viewport,
    });

    await appendAuditLog({
      userId,
      action: 'intent.heal',
      planId: body.plan_id,
      details: {
        step_id: body.failed_step.step_id,
        result_action: result.action,
        confidence: result.confidence,
      },
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/intent/confirm
 * HITL approval — validates the approval token and marks the plan as confirmed.
 */
router.post('/confirm', authMiddleware, rateLimiter('intent'), async (req, res, next) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user!.sub;
    const body = IntentConfirmSchema.parse(req.body);

    // Validate that the approval token is for the correct user
    if (body.approval_token.user_id !== userId) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Approval token user mismatch',
      });
      return;
    }

    // Check token freshness (60-second window)
    const approvedAt = new Date(body.approval_token.approved_at);
    const now = new Date();
    const ageMs = now.getTime() - approvedAt.getTime();

    if (ageMs > 60_000) {
      res.status(410).json({
        error: 'Gone',
        message: 'Approval token has expired (60s window)',
      });
      return;
    }

    await appendAuditLog({
      userId,
      action: 'intent.confirm',
      planId: body.plan_id,
      details: {
        step_id: body.approval_token.step_id,
        action_hash: body.approval_token.action_hash,
      },
    });

    res.json({
      confirmed: true,
      plan_id: body.plan_id,
      step_id: body.approval_token.step_id,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
