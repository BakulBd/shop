'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, type ActionResult } from '@/lib/errors';
import { toUserMessage } from '@/lib/errors';
import { z } from 'zod';

import { addToCartSchema, couponCodeSchema, updateCartItemSchema } from '@/lib/validations/commerce';
import { fieldErrors, uuid } from '@/lib/validations/common';
import { limits, rateLimitMessage } from '@/lib/rate-limit';
import { recordEvent } from '@/lib/actions/events';
import type { CouponValidation } from '@/types/database';

/**
 * Cart mutations.
 *
 * Every one of these delegates to a SECURITY DEFINER RPC that re-checks
 * visibility, stock and ownership in the database. The action layer only
 * validates shape and refreshes the UI.
 */

export async function addToCart(input: {
  product_id: string;
  variant_id?: string | null;
  quantity?: number;
}): Promise<ActionResult<{ count: number }>> {
  return guarded('cart.addToCart', async () => {
    const parsed = addToCartSchema.safeParse(input);
    if (!parsed.success) return actionFail('That request was not valid.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('add_to_cart', {
      p_product_id: parsed.data.product_id,
      p_variant_id: parsed.data.variant_id ?? null,
      p_quantity: parsed.data.quantity,
    });

    if (error) return actionFail(toUserMessage(error));

    // Fire-and-forget: the funnel is worth measuring, but never at the cost
    // of the shopper's add-to-cart succeeding.
    await recordEvent('cart.item_added', {
      entityType: 'product',
      entityId: parsed.data.product_id,
      value: parsed.data.quantity,
    });

    revalidatePath('/cart');
    revalidatePath('/', 'layout');
    return actionOk({ count: Number((data as { count: number }).count) }, 'Added to your cart.');
  });
}

export async function updateCartItem(itemId: string, quantity: number): Promise<ActionResult<null>> {
  return guarded('cart.updateCartItem', async () => {
    const parsed = updateCartItemSchema.safeParse({ item_id: itemId, quantity });
    if (!parsed.success) return actionFail('That quantity is not valid.');

    const supabase = await createClient();
    const { error } = await supabase.rpc('set_cart_item_quantity', {
      p_item_id: parsed.data.item_id,
      p_quantity: parsed.data.quantity,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/cart');
    revalidatePath('/', 'layout');
    return actionOk(null);
  });
}

export async function removeCartItem(itemId: string): Promise<ActionResult<null>> {
  return guarded('cart.removeCartItem', async () => {
    const supabase = await createClient();
    // RLS restricts the delete to the caller's own cart.
    const { error } = await supabase.from('cart_items').delete().eq('id', itemId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/cart');
    revalidatePath('/', 'layout');
    return actionOk(null, 'Removed from your cart.');
  });
}

export async function setSavedForLater(itemId: string, saved: boolean): Promise<ActionResult<null>> {
  return guarded('cart.setSavedForLater', async () => {
    const supabase = await createClient();
    const { error } = await supabase
      .from('cart_items')
      .update({ saved_for_later: saved })
      .eq('id', itemId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/cart');
    revalidatePath('/', 'layout');
    return actionOk(null, saved ? 'Saved for later.' : 'Moved back to your cart.');
  });
}

export async function clearCart(): Promise<ActionResult<null>> {
  return guarded('cart.clearCart', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in.');

    const { data: cart } = await supabase.from('carts').select('id').eq('user_id', user.id).maybeSingle();
    if (cart) {
      await supabase.from('cart_items').delete().eq('cart_id', (cart as { id: string }).id).eq('saved_for_later', false);
    }
    revalidatePath('/cart');
    revalidatePath('/', 'layout');
    return actionOk(null, 'Cart cleared.');
  });
}

export async function toggleWishlist(productId: string): Promise<ActionResult<{ saved: boolean }>> {
  return guarded('cart.toggleWishlist', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('toggle_wishlist', { p_product_id: productId });
    if (error) return actionFail(toUserMessage(error));

    const saved = Boolean((data as { saved: boolean }).saved);
    if (saved) {
      await recordEvent('wishlist.added', { entityType: 'product', entityId: productId });
    }

    revalidatePath('/wishlist');
    revalidatePath('/', 'layout');
    return actionOk({ saved }, saved ? 'Saved to your wishlist.' : 'Removed from your wishlist.');
  });
}

/** Server-side coupon preview. The authoritative check runs again at checkout. */
export async function previewCoupon(code: string, subtotal: number, shopIds: string[]): Promise<ActionResult<CouponValidation>> {
  return guarded('cart.previewCoupon', async () => {
    const parsed = couponCodeSchema.safeParse({ code });
    if (!parsed.success) return actionFail('Enter a valid coupon code.');

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Sign in to use a coupon.');

    const limit = limits.coupon(user.id);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const { data, error } = await supabase.rpc('validate_coupon', {
      p_code: parsed.data.code,
      p_subtotal: subtotal,
      p_shop_ids: shopIds.length ? shopIds : null,
    });
    if (error) return actionFail(toUserMessage(error));

    return actionOk(data as CouponValidation);
  });
}

/** "Notify me when this is back" — turns an out-of-stock page into a lead. */
export async function subscribeToStock(productId: string, variantId?: string | null): Promise<ActionResult<null>> {
  return guarded('cart.subscribeToStock', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Sign in and we will let you know when it is back.');

    const { error } = await supabase
      .from('stock_alerts')
      .upsert(
        { user_id: user.id, product_id: productId, variant_id: variantId ?? null },
        { onConflict: 'user_id,product_id,variant_id', ignoreDuplicates: true },
      );
    if (error && error.code !== '23505') return actionFail(toUserMessage(error));

    return actionOk(null, 'We will notify you the moment it is back in stock.');
  });
}

/**
 * Folds a guest basket (held in the visitor's browser) into their real cart.
 *
 * The client sends references only. `merge_guest_cart()` re-checks visibility,
 * variant validity and stock for every line, sums quantities against anything
 * already in the cart, and clamps to what is actually available — so a stale or
 * hand-edited local basket can never create an impossible cart.
 */
export async function mergeGuestCart(
  items: { product_id: string; variant_id: string | null; quantity: number }[],
): Promise<ActionResult<{ merged: number; skipped: number; count: number }>> {
  return guarded('cart.mergeGuestCart', async () => {
    const parsed = z
      .array(
        z.object({
          product_id: uuid,
          variant_id: uuid.nullable(),
          quantity: z.number().int().min(1).max(999),
        }),
      )
      .max(100)
      .safeParse(items);

    if (!parsed.success) return actionFail('That cart could not be restored.');
    if (!parsed.data.length) return actionOk({ merged: 0, skipped: 0, count: 0 });

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('merge_guest_cart', { p_items: parsed.data });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/cart');
    revalidatePath('/', 'layout');
    return actionOk(data as { merged: number; skipped: number; count: number });
  });
}
