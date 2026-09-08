import { NextResponse, type NextRequest } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getPaymentProvider } from '@/lib/payments/registry';
import { PaymentVerificationError } from '@/lib/payments/types';
import { logError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

/**
 * Payment webhooks.
 *
 * This route is the only path by which an order becomes paid, and it is
 * deliberately the most suspicious code in the application. Three separate
 * things have to be true before a single taka is recognised:
 *
 *   1. The adapter proves the request came from the gateway — a signature or a
 *      shared secret, compared in constant time.
 *   2. `settle_payment()` proves the *amount* matches the order it claims to
 *      pay for. A genuine request for the wrong amount is still refused.
 *   3. The same reference cannot settle twice, enforced by a unique index
 *      rather than by a check that could race.
 *
 * The body is read as text before anything else, because a signature covers
 * exact bytes and `request.json()` would discard them.
 *
 * Responses are deliberately terse. A gateway needs a status code, and an
 * attacker probing for behaviour should learn as little as possible from one.
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ provider: string }> },
) {
  const { provider: providerId } = await ctx.params;
  const provider = getPaymentProvider(providerId);

  if (!provider) {
    return NextResponse.json({ error: 'Unknown provider.' }, { status: 404 });
  }

  const rawBody = await request.text();

  let callback;
  try {
    callback = await provider.verifyWebhook({ rawBody, headers: request.headers });
  } catch (error) {
    // A callback that cannot be proven genuine is never "nothing to do". It is
    // logged loudly, because a burst of these is somebody trying.
    logError('payments.webhook.rejected', error, {
      provider: providerId,
      reason: error instanceof PaymentVerificationError ? error.reason : 'unknown',
    });
    return NextResponse.json({ error: 'Rejected.' }, { status: 400 });
  }

  // A callback that says "still pending" is information, not an instruction.
  if (callback.status === 'pending') {
    return NextResponse.json({ received: true }, { status: 200 });
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('settle_payment', {
      p_provider: providerId,
      p_provider_ref: callback.reference,
      p_status: callback.status,
      p_amount: callback.amount,
      p_transaction_id: callback.transactionId ?? null,
      p_currency: callback.currency ?? null,
      p_fee: callback.fee ?? null,
      p_raw: callback.raw,
    });
    if (error) throw error;

    const result = data as { ok: boolean; reason?: string };

    if (!result.ok) {
      // The claim was genuine but wrong — a mismatched amount, or a reference
      // we have never issued. Already recorded in `payment_events`. A 200 stops
      // the gateway retrying something that will never succeed.
      logError('payments.webhook.refused', new Error(result.reason ?? 'refused'), {
        provider: providerId,
        reference: callback.reference,
      });
      return NextResponse.json({ received: true, accepted: false }, { status: 200 });
    }

    return NextResponse.json({ received: true, accepted: true }, { status: 200 });
  } catch (error) {
    // Our fault, not theirs: a 5xx asks the gateway to retry, which is what we
    // want when the database was briefly unavailable.
    logError('payments.webhook.failed', error, { provider: providerId });
    return NextResponse.json({ error: 'Temporarily unavailable.' }, { status: 503 });
  }
}
