'use server';

import { revalidatePath } from 'next/cache';

import { startPayment } from '@/lib/payments/service';
import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, type ActionResult } from '@/lib/errors';
import { limits, rateLimitMessage } from '@/lib/rate-limit';

/**
 * Starting or retrying an online payment.
 *
 * The only thing the browser supplies is which order and which provider. The
 * amount is read from the order inside the database — a shopper who edits this
 * request can at most start a correctly-priced payment for an order RLS already
 * says is theirs.
 */
export async function beginPayment(
  orderId: string,
  provider: string,
): Promise<ActionResult<{ checkoutUrl: string }>> {
  return guarded('payments.begin', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in to pay for this order.');

    // Opening gateway sessions is a paid operation for us and a probing surface
    // for anyone else, so it is throttled like checkout itself.
    const limit = limits.checkout(user.id);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const result = await startPayment(orderId, provider);
    if (!result.ok) return actionFail(result.error);

    revalidatePath(`/checkout/payment/${orderId}`);
    return actionOk({ checkoutUrl: result.checkoutUrl });
  });
}

/** Polled by the return page while a webhook may still be in flight. */
export async function paymentSettled(orderId: string): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc('payment_status_for', { p_order_id: orderId });
    return Boolean((data as { settled?: boolean } | null)?.settled);
  } catch {
    return false;
  }
}
