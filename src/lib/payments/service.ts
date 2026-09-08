import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logError } from '@/lib/errors';
import { getPaymentProvider, paymentUrls } from '@/lib/payments/registry';
import { PaymentGatewayError, type PaymentIntent } from '@/lib/payments/types';

/**
 * Opening a payment.
 *
 * The order of operations here is the safety property. The amount comes from
 * `begin_payment()` — which reads `orders.total` under the caller's own
 * session — and is handed to the gateway. The browser never states a price, so
 * a tampered request can at most start a payment for the correct amount of
 * someone else's order, and RLS refuses that too.
 */
export async function startPayment(
  orderId: string,
  providerId: string,
): Promise<{ ok: true; checkoutUrl: string } | { ok: false; error: string }> {
  const provider = getPaymentProvider(providerId);
  if (!provider || !provider.isConfigured()) {
    return { ok: false, error: 'That payment method is not available right now.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('begin_payment', {
    p_order_id: orderId,
    p_provider: providerId,
  });

  if (error) {
    logError('payments.begin', error, { orderId, providerId });
    return { ok: false, error: error.message.replace(/^.*?:\s*/, '') };
  }

  const started = data as {
    payment_id: string;
    order_id: string;
    order_number: string;
    amount: number;
    currency: string;
    attempts: number;
    customer: { name: string | null; email: string | null; phone: string | null };
  };

  const urls = paymentUrls(providerId, started.order_id);
  const intent: PaymentIntent = {
    paymentId: started.payment_id,
    orderId: started.order_id,
    orderNumber: started.order_number,
    amount: Number(started.amount),
    currency: started.currency,
    attempts: started.attempts,
    customer: started.customer,
    ...urls,
  };

  try {
    const session = await provider.createSession(intent);

    // Recording the session needs service role: it writes the reference the
    // webhook will later be matched against, and a shopper must not be able to
    // choose that.
    const admin = createAdminClient();
    const { error: recordError } = await admin.rpc('record_payment_session', {
      p_payment_id: started.payment_id,
      p_provider_ref: session.reference,
      p_checkout_url: session.checkoutUrl,
      p_expires_at: session.expiresAt?.toISOString() ?? null,
      p_raw: (session.raw ?? {}) as Record<string, unknown>,
    });
    if (recordError) throw recordError;

    return { ok: true, checkoutUrl: session.checkoutUrl };
  } catch (error) {
    logError('payments.createSession', error, { orderId, providerId });
    return {
      ok: false,
      error:
        error instanceof PaymentGatewayError
          ? 'The payment provider could not be reached. Please try again in a moment.'
          : 'We could not start that payment. Please try again.',
    };
  }
}
