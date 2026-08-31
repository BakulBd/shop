'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { limits, rateLimitMessage } from '@/lib/rate-limit';

/**
 * Returns and refunds.
 *
 * Same rule as checkout: the shopper states intent, the database decides the
 * money. Nothing here sends a refund amount — `request_return()` recomputes it
 * from the immutable order snapshot, and `resolve_return()` re-checks ownership
 * and the state machine before a single taka moves.
 */

export type ReturnReason =
  | 'damaged' | 'wrong_item' | 'not_as_described' | 'missing_parts'
  | 'quality' | 'arrived_late' | 'no_longer_needed' | 'other';

export type ReturnStatus =
  | 'requested' | 'approved' | 'rejected' | 'in_transit' | 'received' | 'refunded' | 'cancelled';

export async function requestReturn(input: {
  orderShopId: string;
  reason: ReturnReason;
  details?: string;
  items: { order_item_id: string; quantity: number }[];
}): Promise<ActionResult<{ return_number: string; refund_amount: number }>> {
  return guarded('returns.request', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in to request a return.');

    if (!input.items?.length) return actionFail('Choose at least one item to return.');

    const limit = limits.checkout(user.id);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const { data, error } = await supabase.rpc('request_return', {
      p_order_shop_id: input.orderShopId,
      p_reason: input.reason,
      p_items: input.items.map((item) => ({
        order_item_id: item.order_item_id,
        quantity: Math.max(1, Math.trunc(Number(item.quantity) || 1)),
      })),
      p_details: input.details?.slice(0, 1000) ?? null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/returns');
    revalidatePath('/account/orders');
    return actionOk(
      data as { return_number: string; refund_amount: number },
      'Return requested. The shop will respond shortly.',
    );
  });
}

export async function cancelReturn(returnId: string): Promise<ActionResult<null>> {
  return guarded('returns.cancel', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('cancel_return', { p_return_id: returnId });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/returns');
    return actionOk(null, 'Return cancelled.');
  });
}

/** Vendor and admin side. The database decides whether the caller may. */
export async function resolveReturn(input: {
  returnId: string;
  status: Exclude<ReturnStatus, 'requested' | 'cancelled'>;
  note?: string;
  restock?: boolean;
}): Promise<ActionResult<null>> {
  return guarded('returns.resolve', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('resolve_return', {
      p_return_id: input.returnId,
      p_status: input.status,
      p_note: input.note?.slice(0, 1000) ?? null,
      p_restock: typeof input.restock === 'boolean' ? input.restock : null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/returns');
    revalidatePath('/admin/returns');
    revalidatePath('/account/returns');
    return actionOk(null, 'Return updated.');
  });
}
