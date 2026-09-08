'use server';

import { createPublicClient } from '@/lib/supabase/public';
import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { limits, rateLimitMessage } from '@/lib/rate-limit';
import { headers } from 'next/headers';

/**
 * Checking out without an account.
 *
 * The browser sends *references* — product id, variant id, quantity — exactly
 * as the guest cart already stores them. Every figure is decided by
 * `place_guest_order()`, so a tampered payload buys the right things at the
 * right price or nothing at all.
 */
export interface GuestOrderInput {
  items: { product_id: string; variant_id?: string | null; quantity: number }[];
  email: string;
  fullName: string;
  phone: string;
  address: {
    address_line: string;
    address_line_2?: string;
    area?: string;
    city: string;
    state?: string;
    postal_code?: string;
    country: string;
  };
  paymentMethod: string;
  couponCode?: string | null;
  notes?: string | null;
}

export interface GuestOrderResult {
  order_id: string;
  order_number: string;
  /** Null when the email matched an account — the order is in their history. */
  guest_token: string | null;
  linked_to_account: boolean;
  total: number;
}

export async function placeGuestOrder(
  input: GuestOrderInput,
): Promise<ActionResult<GuestOrderResult>> {
  return guarded('checkout.guest', async () => {
    if (!input.items?.length) return actionFail('Your basket is empty.');

    // Throttled per address rather than per account, since there is none.
    // The forwarded IP is a second key so one mailbox cannot be used to hammer
    // checkout from everywhere at once.
    const ip =
      (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    const limit = limits.checkout(`guest:${input.email.toLowerCase()}:${ip}`);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    // The anonymous client on purpose: this must work with no session at all.
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc('place_guest_order', {
      p_items: input.items.map((item) => ({
        product_id: item.product_id,
        variant_id: item.variant_id ?? null,
        quantity: Math.max(1, Math.trunc(Number(item.quantity) || 1)),
      })),
      p_email: input.email.trim().toLowerCase(),
      p_full_name: input.fullName.trim().slice(0, 120),
      p_phone: input.phone.trim().slice(0, 40),
      p_address: input.address,
      p_payment_method: input.paymentMethod,
      p_coupon_code: input.couponCode ?? null,
      p_notes: input.notes?.slice(0, 500) ?? null,
    });

    if (error) return actionFail(toUserMessage(error));
    return actionOk(data as GuestOrderResult, 'Order placed.');
  });
}

/** Called right after sign-in, so nothing bought as a guest is stranded. */
export async function claimGuestOrders(): Promise<ActionResult<{ claimed: number }>> {
  return guarded('checkout.claim', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('claim_guest_orders');
    if (error) return actionFail(toUserMessage(error));
    return actionOk(data as { claimed: number });
  });
}
