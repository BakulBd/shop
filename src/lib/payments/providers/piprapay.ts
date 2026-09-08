import 'server-only';

import {
  PaymentGatewayError, PaymentVerificationError,
  type PaymentCallback, type PaymentIntent, type PaymentProvider, type PaymentSession,
} from '@/lib/payments/types';

/**
 * PipraPay.
 *
 * A self-hosted, open-source payment automation platform, which is why the base
 * URL is configuration rather than a constant: every merchant runs their own
 * instance (`https://pay.yourdomain.com`), with a shared sandbox for testing.
 *
 * The flow it implements is the ordinary hosted-checkout one:
 *
 *   create-charge  →  { pp_id, pp_url }  →  send the shopper to pp_url
 *                  →  webhook to us, and the shopper returns to redirect_url
 *                  →  verify-payments with pp_id to confirm server-to-server
 *
 * One honest caveat, marked here rather than buried: the public documentation
 * specifies `mh-piprapay-api-key` for authenticating *incoming* webhooks, but
 * does not state which header carries the key on *outbound* calls. This adapter
 * sends the same header name, which is the obvious convention, and exposes
 * `PIPRAPAY_AUTH_HEADER` so a different instance can be corrected in one place
 * without touching code. If create-charge returns 401, that is the knob.
 */

const DEFAULT_BASE = 'https://sandbox.piprapay.com';

function config() {
  return {
    baseUrl: (process.env.PIPRAPAY_BASE_URL || DEFAULT_BASE).replace(/\/$/, ''),
    apiKey: process.env.PIPRAPAY_API_KEY ?? '',
    // See the note above. Only change this if your instance disagrees.
    authHeader: process.env.PIPRAPAY_AUTH_HEADER || 'mh-piprapay-api-key',
  };
}

/** PipraPay documents `completed`; everything else is treated conservatively. */
function toStatus(raw: unknown): PaymentCallback['status'] {
  const value = String(raw ?? '').toLowerCase();
  if (['completed', 'success', 'successful', 'paid'].includes(value)) return 'paid';
  if (['pending', 'processing', 'initiated', 'created'].includes(value)) return 'pending';
  // An unknown status is a failure, not a success. Being wrong in this
  // direction costs a retry; being wrong the other way gives away goods.
  return 'failed';
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Both the webhook body and the verify response share this shape. */
function toCallback(body: Record<string, unknown>): PaymentCallback {
  const reference = String(body.pp_id ?? '');
  if (!reference) {
    throw new PaymentVerificationError('The callback carried no pp_id.', 'malformed');
  }

  return {
    reference,
    status: toStatus(body.status),
    // `amount` is what the shopper was charged; `total` includes the gateway
    // fee on some configurations, so the narrower field is the right one to
    // compare against the order.
    amount: toNumber(body.amount) ?? toNumber(body.total),
    currency: body.currency ? String(body.currency) : null,
    transactionId: body.transaction_id ? String(body.transaction_id) : null,
    fee: toNumber(body.fee),
    raw: body,
  };
}

async function call(path: string, payload: Record<string, unknown>) {
  const { baseUrl, apiKey, authHeader } = config();

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        [authHeader]: apiKey,
      },
      body: JSON.stringify(payload),
      // A gateway that has not answered in 20s is not going to.
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    throw new PaymentGatewayError(
      error instanceof Error ? error.message : 'Could not reach PipraPay.',
    );
  }

  const text = await response.text();
  if (!response.ok) {
    throw new PaymentGatewayError(
      `PipraPay ${path} returned ${response.status}: ${text.slice(0, 300)}`,
      response.status,
    );
  }

  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new PaymentGatewayError(`PipraPay ${path} returned a non-JSON body.`);
  }
}

export const pipraPay: PaymentProvider = {
  id: 'piprapay',
  label: 'Card & mobile wallet',
  description: 'bKash, Nagad, Rocket, and cards. You pay on a secure PipraPay page.',
  redirects: true,

  isConfigured() {
    return Boolean(process.env.PIPRAPAY_API_KEY);
  },

  async createSession(intent: PaymentIntent): Promise<PaymentSession> {
    const body = await call('/api/create-charge', {
      full_name: intent.customer.name ?? 'Customer',
      // PipraPay takes one contact field and accepts either.
      email_mobile: intent.customer.email ?? intent.customer.phone ?? '',
      amount: intent.amount.toFixed(2),
      currency: intent.currency,
      redirect_url: intent.returnUrl,
      cancel_url: intent.cancelUrl,
      webhook_url: intent.webhookUrl,
      return_type: 'GET',
      // Echoed back on the webhook. Useful for reconciliation, but never used
      // to decide anything — the pp_id is what identifies the payment.
      metadata: {
        order_id: intent.orderId,
        order_number: intent.orderNumber,
        payment_id: intent.paymentId,
      },
    });

    const reference = String(body.pp_id ?? '');
    const checkoutUrl = String(body.pp_url ?? '');
    if (!reference || !checkoutUrl) {
      throw new PaymentGatewayError(
        `PipraPay accepted the charge but returned no pp_id/pp_url: ${JSON.stringify(body).slice(0, 200)}`,
      );
    }

    return { reference, checkoutUrl, raw: body };
  },

  async verifyWebhook({ rawBody, headers }): Promise<PaymentCallback> {
    const { apiKey, authHeader } = config();

    if (!apiKey) {
      throw new PaymentVerificationError(
        'PIPRAPAY_API_KEY is not set, so no webhook can be trusted.',
        'unsupported',
      );
    }

    const presented = headers.get(authHeader) ?? headers.get('mh-piprapay-api-key');

    // Constant-time comparison. A shared-secret header compared with `===`
    // leaks its length and content to a patient attacker through timing.
    if (!presented || !timingSafeEqual(presented, apiKey)) {
      throw new PaymentVerificationError(
        'The webhook did not present a matching API key.',
        'bad_signature',
      );
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      throw new PaymentVerificationError('The webhook body was not JSON.', 'malformed');
    }

    return toCallback(body);
  },

  async verifyPayment(reference: string): Promise<PaymentCallback> {
    const body = await call('/api/verify-payments', { pp_id: reference });
    return toCallback(body);
  },
};

/**
 * Compares two strings without leaking their contents through timing.
 *
 * Written by hand rather than using `crypto.timingSafeEqual` so the adapter
 * runs unchanged on the Edge runtime, where node:crypto is unavailable.
 */
function timingSafeEqual(a: string, b: string): boolean {
  // Walks a fixed number of characters whatever the inputs, so neither the
  // length of the secret nor the position of the first mismatch shows up in the
  // response time. Seeding `diff` with the length difference means two strings
  // of different lengths can never compare equal, without an early return.
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;

  for (let i = 0; i < length; i++) {
    // `charCodeAt` past the end is NaN, which `|| 0` turns into a constant.
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}
