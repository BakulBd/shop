'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { cancelOrderSchema, checkoutSchema } from '@/lib/validations/commerce';
import { fieldErrors } from '@/lib/validations/common';
import { limits, rateLimitMessage } from '@/lib/rate-limit';
import type { PlaceOrderResult } from '@/types/database';

/**
 * Checkout.
 *
 * The client sends an address id, a payment method and an optional coupon code
 * — and nothing else. `place_order()` locks the stock rows, re-reads every
 * price from the catalogue, recomputes the discount and delivery fee, writes
 * the order, the per-shop sub-orders, the inventory ledger and the
 * notifications, and clears the cart, all inside one transaction.
 */
export async function placeOrder(input: {
  address_id: string;
  payment_method: string;
  coupon_code?: string | null;
  notes?: string | null;
  redeem_points?: number;
}): Promise<ActionResult<PlaceOrderResult>> {
  return guarded('checkout.placeOrder', async () => {
    const parsed = checkoutSchema.safeParse(input);
    if (!parsed.success) {
      return actionFail('Check your delivery details and try again.', fieldErrors(parsed.error));
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in to place your order.');

    const limit = limits.checkout(user.id);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const { data, error } = await supabase.rpc('place_order', {
      p_address_id: parsed.data.address_id,
      p_payment_method: parsed.data.payment_method,
      p_coupon_code: parsed.data.coupon_code,
      p_notes: parsed.data.notes,
      // How many points the shopper *asked* to spend. What actually happens is
      // decided by redeem_points() inside the same transaction: it checks the
      // balance, the minimum and the cap. Sending a large number here gets
      // whatever they really hold, and never more than the goods are worth.
      p_redeem_points: input.redeem_points ?? 0,
    });

    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/cart');
    revalidatePath('/account/orders');
    revalidatePath('/', 'layout');
    return actionOk(data as PlaceOrderResult);
  });
}

export async function cancelOrder(orderId: string, reason: string): Promise<ActionResult<null>> {
  return guarded('checkout.cancelOrder', async () => {
    const parsed = cancelOrderSchema.safeParse({ order_id: orderId, reason });
    if (!parsed.success) return actionFail('Tell us why you are cancelling.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const { error } = await supabase.rpc('cancel_order', {
      p_order_id: parsed.data.order_id,
      p_reason: parsed.data.reason,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/orders');
    revalidatePath(`/account/orders/${orderId}`);
    return actionOk(null, 'Your order has been cancelled and stock returned.');
  });
}
