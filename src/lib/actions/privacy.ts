'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';

/**
 * Personalisation and AI-agent permissions.
 *
 * Two principles run through this file. Nothing is inferred that the shopper
 * cannot see and switch off. And anything that could spend their money is off
 * until they turn it on themselves — an agent cannot grant itself permission,
 * because these rows are writable only by the account holder under RLS.
 */

export interface PrivacySettings {
  personalization_on: boolean;
  recently_viewed_on: boolean;
  price_alerts_on: boolean;
  marketing_on: boolean;
}

export interface AgentPermissions {
  can_search: boolean;
  can_compare: boolean;
  can_add_to_cart: boolean;
  can_track_prices: boolean;
  can_place_orders: boolean;
  can_use_saved_payment: boolean;
}

export async function updatePrivacySettings(
  settings: PrivacySettings,
): Promise<ActionResult<null>> {
  return guarded('privacy.updateSettings', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in.');

    const { error } = await supabase.from('shopper_preferences').upsert(
      {
        user_id: user.id,
        personalization_on: Boolean(settings.personalization_on),
        recently_viewed_on: Boolean(settings.recently_viewed_on),
        price_alerts_on: Boolean(settings.price_alerts_on),
        marketing_on: Boolean(settings.marketing_on),
      },
      { onConflict: 'user_id' },
    );
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/privacy');
    revalidatePath('/', 'layout');
    return actionOk(null, 'Preferences saved.');
  });
}

export async function updateAgentPermissions(
  permissions: AgentPermissions,
): Promise<ActionResult<null>> {
  return guarded('privacy.updateAgentPermissions', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in.');

    const { error } = await supabase.from('agent_permissions').upsert(
      {
        user_id: user.id,
        can_search: Boolean(permissions.can_search),
        can_compare: Boolean(permissions.can_compare),
        can_add_to_cart: Boolean(permissions.can_add_to_cart),
        can_track_prices: Boolean(permissions.can_track_prices),
        // Autonomous purchasing has no implementation behind it. The flag is
        // stored so the choice is explicit and auditable, but no code path
        // anywhere in this platform lets a model complete a checkout.
        can_place_orders: Boolean(permissions.can_place_orders),
        can_use_saved_payment: Boolean(permissions.can_use_saved_payment),
      },
      { onConflict: 'user_id' },
    );
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/privacy');
    return actionOk(null, 'Assistant permissions updated.');
  });
}

/**
 * Wipes the behavioural trail: browsing events, price alerts and stock alerts.
 * Orders and reviews are deliberately untouched — those are records of things
 * that actually happened, and deleting them would corrupt someone's history.
 */
export async function resetPersonalization(): Promise<ActionResult<{ removed: number }>> {
  return guarded('privacy.reset', async () => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in.');

    const [events, priceAlerts, stockAlerts] = await Promise.all([
      supabase.from('commerce_events').delete().eq('user_id', user.id).select('id'),
      supabase.from('price_alerts').delete().eq('user_id', user.id).select('id'),
      supabase.from('stock_alerts').delete().eq('user_id', user.id).select('id'),
    ]);

    await supabase
      .from('shopper_preferences')
      .upsert(
        { user_id: user.id, preferred_categories: [], preferred_shops: [], notes: null },
        { onConflict: 'user_id' },
      );

    const removed =
      (events.data?.length ?? 0) +
      (priceAlerts.data?.length ?? 0) +
      (stockAlerts.data?.length ?? 0);

    revalidatePath('/account/privacy');
    revalidatePath('/', 'layout');
    return actionOk(
      { removed },
      removed > 0
        ? `Cleared ${removed} stored activity record${removed === 1 ? '' : 's'}.`
        : 'There was nothing stored to clear.',
    );
  });
}

export async function deletePriceAlert(id: string): Promise<ActionResult<null>> {
  return guarded('privacy.deletePriceAlert', async () => {
    const supabase = await createClient();
    const { error } = await supabase.from('price_alerts').delete().eq('id', id);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/account/privacy');
    return actionOk(null, 'Price alert removed.');
  });
}

/** Sets a price watch. Called from the product page and by the assistant. */
export async function setPriceAlert(
  productId: string,
  targetPrice: number,
): Promise<ActionResult<{ current_price: number; target: number }>> {
  return guarded('privacy.setPriceAlert', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('set_price_alert', {
      p_product_id: productId,
      p_target_price: targetPrice,
      p_variant_id: null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/privacy');
    return actionOk(
      data as { current_price: number; target: number },
      'We will tell you when it reaches your target.',
    );
  });
}
