'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { slugify } from '@/lib/utils';

export type CampaignStatus = 'draft' | 'scheduled' | 'live' | 'ended' | 'cancelled';

/**
 * Running a campaign.
 *
 * The one rule worth stating: `original_price` is captured from the product's
 * *current* price when an item is added, not typed in. A struck-through figure
 * has to be a price that was really charged — inventing a higher "was" price is
 * the oldest trick in retail and is explicitly unlawful under the EU Omnibus
 * Directive and the UK's Digital Markets Act.
 */
export async function createFlashSale(input: {
  title: string;
  subtitle?: string;
  startsAt: string;
  endsAt: string;
  shopId?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  return guarded('flashSales.create', async () => {
    const supabase = await createClient();

    const starts = new Date(input.startsAt);
    const ends = new Date(input.endsAt);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
      return actionFail('Give the campaign a real start and end.');
    }
    if (ends <= starts) return actionFail('The campaign has to end after it starts.');
    if (ends <= new Date()) return actionFail('That end time has already passed.');

    const { data, error } = await supabase
      .from('flash_sales')
      .insert({
        title: input.title.trim().slice(0, 120),
        subtitle: input.subtitle?.trim().slice(0, 200) || null,
        // Suffixed so two campaigns with the same name in different months do
        // not collide on the unique slug.
        slug: `${slugify(input.title)}-${Date.now().toString(36).slice(-4)}`,
        starts_at: starts.toISOString(),
        ends_at: ends.toISOString(),
        shop_id: input.shopId ?? null,
        status: 'draft',
      })
      .select('id')
      .single();

    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/flash-sales');
    revalidatePath('/vendor/flash-sales');
    return actionOk(data as { id: string }, 'Campaign created as a draft.');
  });
}

export async function addFlashSaleItem(input: {
  flashSaleId: string;
  productId: string;
  salePrice: number;
  quantityLimit?: number | null;
}): Promise<ActionResult<null>> {
  return guarded('flashSales.addItem', async () => {
    const supabase = await createClient();

    // The "was" price is read from the catalogue, never supplied by the form.
    const { data: product, error: readError } = await supabase
      .from('products')
      .select('price, name')
      .eq('id', input.productId)
      .single();
    if (readError || !product) return actionFail('That product could not be found.');

    const original = Number((product as { price: number }).price);
    if (input.salePrice >= original) {
      return actionFail(
        `The sale price has to be below ${original}. A "discount" that is not a discount is not one.`,
      );
    }
    if (input.salePrice <= 0) return actionFail('The sale price has to be above zero.');

    const { error } = await supabase.from('flash_sale_items').insert({
      flash_sale_id: input.flashSaleId,
      product_id: input.productId,
      sale_price: input.salePrice,
      original_price: original,
      quantity_limit: input.quantityLimit && input.quantityLimit > 0 ? input.quantityLimit : null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/flash-sales');
    revalidatePath('/vendor/flash-sales');
    return actionOk(null, `${(product as { name: string }).name} added to the campaign.`);
  });
}

export async function setFlashSaleStatus(
  id: string,
  status: CampaignStatus,
): Promise<ActionResult<null>> {
  return guarded('flashSales.status', async () => {
    const supabase = await createClient();

    if (status === 'live' || status === 'scheduled') {
      const { count } = await supabase
        .from('flash_sale_items')
        .select('id', { count: 'exact', head: true })
        .eq('flash_sale_id', id);
      if (!count) return actionFail('Add at least one product before starting the campaign.');
    }

    const { error } = await supabase.from('flash_sales').update({ status }).eq('id', id);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/flash-sales');
    revalidatePath('/vendor/flash-sales');
    revalidatePath('/', 'layout');
    return actionOk(
      null,
      status === 'live'
        ? 'Campaign is live. Prices change immediately, including at checkout.'
        : 'Campaign updated.',
    );
  });
}

export async function removeFlashSaleItem(itemId: string): Promise<ActionResult<null>> {
  return guarded('flashSales.removeItem', async () => {
    const supabase = await createClient();
    const { error } = await supabase.from('flash_sale_items').delete().eq('id', itemId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/flash-sales');
    revalidatePath('/vendor/flash-sales');
    return actionOk(null, 'Removed from the campaign.');
  });
}
