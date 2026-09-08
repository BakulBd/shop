'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';

/**
 * Reviews, reordering, loyalty and referrals.
 *
 * Every one of these delegates to a database function that re-establishes who
 * is calling. Nothing here sends a points balance, a helpful count or a price.
 */

export async function voteReview(
  reviewId: string,
  helpful: boolean,
): Promise<ActionResult<{ vote: boolean | null }>> {
  return guarded('reviews.vote', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('vote_review', {
      p_review_id: reviewId,
      p_helpful: helpful,
    });
    if (error) return actionFail(toUserMessage(error));
    return actionOk(data as { vote: boolean | null });
  });
}

export interface ReorderIssue {
  name: string;
  reason: 'no_longer_sold' | 'unavailable' | 'price_up' | 'price_down';
  was?: number;
  now?: number;
  detail?: string;
}

export async function reorder(
  orderId: string,
): Promise<ActionResult<{ added: number; issues: ReorderIssue[] }>> {
  return guarded('orders.reorder', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('reorder_into_cart', { p_order_id: orderId });
    if (error) return actionFail(toUserMessage(error));

    const result = data as { added: number; issues: ReorderIssue[] };
    revalidatePath('/cart');
    revalidatePath('/', 'layout');

    if (result.added === 0) {
      return actionFail('None of those items can be bought again right now.');
    }
    return actionOk(
      result,
      `${result.added} item${result.added === 1 ? '' : 's'} added back to your cart.`,
    );
  });
}

export async function claimReferral(code: string): Promise<ActionResult<{ bonus: number }>> {
  return guarded('loyalty.referral', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('apply_referral', {
      p_code: code.trim().toUpperCase().slice(0, 16),
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/rewards');
    const result = data as { bonus: number };
    return actionOk(
      result,
      result.bonus > 0
        ? `Referral applied — ${result.bonus} points added.`
        : 'Referral applied.',
    );
  });
}

export async function getMyReferralCode(): Promise<ActionResult<{ code: string }>> {
  return guarded('loyalty.code', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('ensure_referral_code');
    if (error) return actionFail(toUserMessage(error));
    return actionOk({ code: data as string });
  });
}
