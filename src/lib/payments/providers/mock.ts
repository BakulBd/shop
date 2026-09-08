import 'server-only';

import {
  PaymentVerificationError,
  type PaymentCallback, type PaymentIntent, type PaymentProvider, type PaymentSession,
} from '@/lib/payments/types';

/**
 * A gateway that exists only to prove the plumbing works.
 *
 * Every part of an online payment can be wrong in a way no unit test catches:
 * the redirect, the webhook, the amount check, the idempotency, the stock
 * release on a payment that never arrives. Waiting for real gateway credentials
 * to find that out is the wrong order to do things in.
 *
 * So this one behaves exactly like a hosted checkout — it issues a reference,
 * sends the shopper to a page, and posts a signed webhook back — while being
 * entirely local. `verify:ui` drives a complete purchase through it.
 *
 * It refuses to enable itself outside development, and refuses again if
 * `MOCK_PAYMENT_SECRET` is unset, because a fake gateway reachable in
 * production is a way to get free goods.
 */
export const mockGateway: PaymentProvider = {
  id: 'mock',
  label: 'Test card (development only)',
  description: 'Simulates a hosted gateway so the payment flow can be exercised end to end.',
  redirects: true,

  isConfigured() {
    return process.env.NODE_ENV !== 'production' && Boolean(process.env.MOCK_PAYMENT_SECRET);
  },

  async createSession(intent: PaymentIntent): Promise<PaymentSession> {
    // Deterministic, so a retry against the same attempt reuses the reference
    // and the database's uniqueness constraint is genuinely exercised.
    const reference = `mock_${intent.paymentId}`;
    const url = new URL('/api/payments/mock/checkout', intent.returnUrl);
    url.searchParams.set('ref', reference);
    url.searchParams.set('amount', intent.amount.toFixed(2));
    url.searchParams.set('order', intent.orderId);

    return {
      reference,
      checkoutUrl: url.toString(),
      expiresAt: new Date(Date.now() + 30 * 60_000),
      raw: { simulated: true },
    };
  },

  async verifyWebhook({ rawBody, headers }): Promise<PaymentCallback> {
    const secret = process.env.MOCK_PAYMENT_SECRET;
    if (!secret || process.env.NODE_ENV === 'production') {
      throw new PaymentVerificationError('The mock gateway is not enabled.', 'unsupported');
    }
    if (headers.get('x-mock-signature') !== secret) {
      throw new PaymentVerificationError('Bad mock signature.', 'bad_signature');
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      throw new PaymentVerificationError('The mock webhook body was not JSON.', 'malformed');
    }

    return {
      reference: String(body.reference ?? ''),
      status: body.status === 'paid' ? 'paid' : 'failed',
      amount: body.amount === undefined ? null : Number(body.amount),
      currency: body.currency ? String(body.currency) : null,
      transactionId: `mocktxn_${String(body.reference ?? '').slice(-12)}`,
      fee: 0,
      raw: body,
    };
  },

  async verifyPayment(reference: string): Promise<PaymentCallback> {
    // Nothing to ask; the webhook is the only source of truth for the mock.
    return { reference, status: 'pending', amount: null, raw: { simulated: true } };
  },
};
