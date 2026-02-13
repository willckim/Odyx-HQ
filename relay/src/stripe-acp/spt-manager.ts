import Stripe from 'stripe';
import pino from 'pino';
import type { CreateSPTRequest, CreateSPTResponse } from '../types/index.js';

const logger = pino({ name: 'spt-manager' });

const SPT_TTL_SECONDS = 300; // 5 minutes

let stripeClient: Stripe | null = null;

function getStripe(): Stripe {
  if (stripeClient) return stripeClient;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  
  stripeClient = new Stripe(key, { apiVersion: '2025-02-24.acacia' });
  return stripeClient;
}

/**
 * Create a Shared Payment Token (SPT) via Stripe ACP.
 *
 * SPTs are scoped to a specific amount, currency, and merchant.
 * They expire after 5 minutes and cannot be reused.
 */
export async function createSPT(
  customerId: string,
  request: CreateSPTRequest
): Promise<CreateSPTResponse> {
  const stripe = getStripe();

  logger.info(
    {
      customerId,
      amount: request.amount,
      currency: request.currency,
      merchant_url: request.merchant_url,
    },
    'Creating SPT'
  );

  // Retrieve the payment method to get card details
  const paymentMethod = await stripe.paymentMethods.retrieve(
    request.payment_method_id
  );

  if (!paymentMethod.card) {
    throw Object.assign(
      new Error('Payment method does not have card details'),
      { statusCode: 400 }
    );
  }

  // Create a PaymentIntent with the scoped parameters
  // In a full ACP integration, this would use the Stripe ACP SPT endpoint.
  // Since ACP is in beta, we create a PaymentIntent configured for agent use.
  const paymentIntent = await stripe.paymentIntents.create({
    amount: request.amount,
    currency: request.currency,
    customer: customerId,
    payment_method: request.payment_method_id,
    metadata: {
      odyx_spt: 'true',
      merchant_url: request.merchant_url,
      created_by: 'odyx-relay',
      ttl_seconds: SPT_TTL_SECONDS.toString(),
    },
    // Do not confirm yet — wait for HITL approval
    confirm: false,
    automatic_payment_methods: {
      enabled: true,
      allow_redirects: 'never',
    },
  });

  const expiresAt = new Date(Date.now() + SPT_TTL_SECONDS * 1000);

  const response: CreateSPTResponse = {
    spt_id: paymentIntent.id,
    brand: paymentMethod.card.brand,
    last4: paymentMethod.card.last4,
    expires_at: expiresAt.toISOString(),
  };

  logger.info(
    {
      spt_id: response.spt_id,
      brand: response.brand,
      last4: response.last4,
      expires_at: response.expires_at,
    },
    'SPT created'
  );

  return response;
}

/**
 * Confirm a payment after HITL approval.
 */
export async function confirmPayment(
  sptId: string,
  planId: string
): Promise<{ status: string; payment_intent_id: string }> {
  const stripe = getStripe();

  logger.info({ sptId, planId }, 'Confirming payment');

  // Verify the PaymentIntent is still valid (not expired)
  const paymentIntent = await stripe.paymentIntents.retrieve(sptId);

  if (paymentIntent.metadata.odyx_spt !== 'true') {
    throw Object.assign(
      new Error('Invalid SPT: not created by Odyx'),
      { statusCode: 400 }
    );
  }

  // Check TTL
  const createdAt = new Date(paymentIntent.created * 1000);
  const ttl = parseInt(paymentIntent.metadata.ttl_seconds ?? '300', 10);
  const expiresAt = new Date(createdAt.getTime() + ttl * 1000);

  if (new Date() > expiresAt) {
    throw Object.assign(
      new Error('SPT has expired'),
      { statusCode: 410 }
    );
  }

  // Confirm the payment
  const confirmed = await stripe.paymentIntents.confirm(sptId, {
    return_url: paymentIntent.metadata.merchant_url,
  });

  logger.info(
    {
      sptId,
      status: confirmed.status,
    },
    'Payment confirmed'
  );

  return {
    status: confirmed.status,
    payment_intent_id: confirmed.id,
  };
}
