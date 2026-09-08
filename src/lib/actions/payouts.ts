'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';

export type PayoutStatus = 'requested' | 'approved' | 'paid' | 'rejected' | 'failed';

/**
 * Payouts.
 *
 * The vendor asks; the amount is whatever the ledger says is available, summed
 * and claimed inside the database. Nothing here sends a figure, because a
 * figure that came from a browser is not a figure anybody should be paid.
 */
export async function requestPayout(note?: string): Promise<
  ActionResult<{ payout_number: string; amount: number; earnings: number }>
> {
  return guarded('payouts.request', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('request_payout', {
      p_note: note?.slice(0, 500) ?? null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/payouts');
    return actionOk(
      data as { payout_number: string; amount: number; earnings: number },
      'Payout requested. An administrator will review it.',
    );
  });
}

/** Administrators only — the database re-checks `payouts.write`. */
export async function settlePayout(input: {
  payoutId: string;
  status: Exclude<PayoutStatus, 'requested'>;
  reference?: string;
  note?: string;
}): Promise<ActionResult<null>> {
  return guarded('payouts.settle', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('settle_payout', {
      p_payout_id: input.payoutId,
      p_status: input.status,
      p_reference: input.reference?.slice(0, 120) ?? null,
      p_note: input.note?.slice(0, 500) ?? null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/payouts');
    revalidatePath('/vendor/payouts');
    return actionOk(null, 'Payout updated.');
  });
}

/** Where the vendor wants their money sent. Snapshotted onto each payout. */
export async function updatePayoutDetails(input: {
  method: string;
  details: Record<string, string>;
}): Promise<ActionResult<null>> {
  return guarded('payouts.details', async () => {
    const supabase = await createClient();
    const { data: shopId } = await supabase.rpc('my_shop_id');
    if (!shopId) return actionFail('You do not have a shop yet.');

    const { error } = await supabase
      .from('shops')
      .update({
        payout_method: input.method.slice(0, 40),
        // Trimmed and bounded: this is free text that ends up on a payout
        // record, not a place to store arbitrary JSON.
        payout_details: Object.fromEntries(
          Object.entries(input.details)
            .slice(0, 8)
            .map(([key, value]) => [key.slice(0, 40), String(value).slice(0, 120)]),
        ),
      })
      .eq('id', shopId as string);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/payouts');
    return actionOk(null, 'Payout details saved.');
  });
}
