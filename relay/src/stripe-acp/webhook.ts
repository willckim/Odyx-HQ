import type { Request, Response } from 'express';
import Stripe from 'stripe';
import pino from 'pino';
import { appendAuditLog } from '../audit/logger.js';

const logger = pino({ name: 'stripe-webhook' });

let stripeClient: Stripe | null = null;

function getStripe(): Stripe {
  if (stripeClient) return stripeClient;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  stripeClient = new Stripe(key, { apiVersion: '2025-02-24.acacia' });
  return stripeClient;
}

/**
 * Stripe webhook handler with signature verification.
 * Processes payment events and logs them to the audit system.
 */
export async function handleStripeWebhook(
  req: Request,
  res: Response
): Promise<void> {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    logger.error('STRIPE_WEBHOOK_SECRET is not configured');
    res.status(500).json({ error: 'Webhook not configured' });
    return;
  }

  const signature = req.headers['stripe-signature'] as string | undefined;

  if (!signature) {
    res.status(400).json({ error: 'Missing stripe-signature header' });
    return;
  }

  let event: Stripe.Event;

  try {
    // req.body must be the raw body buffer for signature verification
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      signature,
      webhookSecret
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.warn({ err }, 'Webhook signature verification failed');
    res.status(400).json({ error: `Webhook Error: ${message}` });
    return;
  }

  logger.info(
    { eventType: event.type, eventId: event.id },
    'Stripe webhook received'
  );

  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object as Stripe.PaymentIntent;
        if (paymentIntent.metadata.odyx_spt === 'true') {
          await appendAuditLog({
            userId: paymentIntent.customer as string,
            action: 'payment.succeeded',
            planId: paymentIntent.metadata.plan_id ?? null,
            details: {
              payment_intent_id: paymentIntent.id,
              amount: paymentIntent.amount,
              currency: paymentIntent.currency,
              merchant_url: paymentIntent.metadata.merchant_url,
            },
          });
          logger.info(
            { paymentIntentId: paymentIntent.id, amount: paymentIntent.amount },
            'Payment succeeded'
          );
        }
        break;
      }

      case 'payment_intent.payment_failed': {
        const failedIntent = event.data.object as Stripe.PaymentIntent;
        if (failedIntent.metadata.odyx_spt === 'true') {
          await appendAuditLog({
            userId: failedIntent.customer as string,
            action: 'payment.failed',
            planId: failedIntent.metadata.plan_id ?? null,
            details: {
              payment_intent_id: failedIntent.id,
              amount: failedIntent.amount,
              currency: failedIntent.currency,
              failure_message: failedIntent.last_payment_error?.message,
            },
          });
          logger.warn(
            { paymentIntentId: failedIntent.id },
            'Payment failed'
          );
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        await appendAuditLog({
          userId: subscription.customer as string,
          action: `subscription.${event.type.split('.').pop()!}`,
          planId: null,
          details: {
            subscription_id: subscription.id,
            status: subscription.status,
          },
        });
        logger.info(
          { subscriptionId: subscription.id, eventType: event.type },
          'Subscription event'
        );
        break;
      }

      default:
        logger.debug({ eventType: event.type }, 'Unhandled webhook event');
    }

    res.json({ received: true });
  } catch (err) {
    logger.error({ err, eventType: event.type }, 'Error processing webhook');
    res.status(500).json({ error: 'Webhook processing error' });
  }
}
