'use server';

import { revalidatePath, revalidateTag } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import {
  couponSchema, inventoryAdjustmentSchema, productSchema, shopProfileSchema,
  vendorApplicationSchema, vendorReplySchema,
} from '@/lib/validations/commerce';
import { fieldErrors } from '@/lib/validations/common';
import { slugify } from '@/lib/utils';
import type { OrderStatus } from '@/types/database';
import type { ProductInput as ProductFormInput } from '@/lib/validations/commerce';

/** Ensures the caller owns a shop, and returns its id. RLS enforces this again. */
async function requireShopId(): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('my_shop_id');
  if (error || !data) throw new Error('You do not have a shop yet.');
  return data as string;
}

async function uniqueSlug(base: string, table: 'products' | 'shops', excludeId?: string) {
  const supabase = await createClient();
  const root = slugify(base) || 'item';
  let candidate = root;

  for (let i = 2; i < 60; i++) {
    let query = supabase.from(table).select('id').eq('slug', candidate).limit(1);
    if (excludeId) query = query.neq('id', excludeId);
    const { data } = await query;
    if (!data?.length) return candidate;
    candidate = `${root}-${i}`;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/* -------------------------------------------------------------------------- */
/* Onboarding                                                                  */
/* -------------------------------------------------------------------------- */

export async function submitVendorApplication(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  return guarded('vendor.submitApplication', async () => {
    const parsed = vendorApplicationSchema.safeParse({
      business_name: formData.get('business_name'),
      business_description: formData.get('business_description'),
      contact_email: formData.get('contact_email'),
      contact_phone: formData.get('contact_phone'),
      business_address: formData.get('business_address'),
      business_registration_no: formData.get('business_registration_no'),
      website: formData.get('website'),
      accept_terms: formData.get('accept_terms') === 'on' || formData.get('accept_terms') === 'true',
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in first.');

    const { accept_terms, ...application } = parsed.data;
    void accept_terms;

    // `status` is fixed to 'pending' by the insert policy; a trigger stops the
    // applicant from ever moving it forward themselves.
    const { error } = await supabase.from('shopkeeper_applications').insert({
      ...application,
      user_id: user.id,
      status: 'pending',
    });

    if (error) {
      if (error.code === '23505') return actionFail('You already have an application under review.');
      return actionFail(toUserMessage(error));
    }

    revalidatePath('/vendor/apply');
    return actionOk(null, 'Application submitted. We usually review within two business days.');
  });
}

export async function updateShopProfile(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  return guarded('vendor.updateShopProfile', async () => {
    const socialRaw = formData.get('social_links');
    let social: Record<string, string> = {};
    if (typeof socialRaw === 'string' && socialRaw.trim()) {
      try {
        social = JSON.parse(socialRaw);
      } catch {
        social = {};
      }
    }

    const parsed = shopProfileSchema.safeParse({
      name: formData.get('name'),
      description: formData.get('description'),
      email: formData.get('email'),
      phone: formData.get('phone'),
      address: formData.get('address'),
      city: formData.get('city'),
      country: formData.get('country'),
      logo_url: (formData.get('logo_url') as string) || null,
      banner_url: (formData.get('banner_url') as string) || null,
      social_links: social,
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const shopId = await requireShopId();
    const supabase = await createClient();

    // status, owner_id and commission_rate are frozen by a database trigger.
    const { error } = await supabase.from('shops').update(parsed.data).eq('id', shopId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/shop');
    revalidatePath('/shops', 'layout');
    revalidateTag('storefront');
    return actionOk(null, 'Shop profile updated.');
  });
}

/* -------------------------------------------------------------------------- */
/* Products                                                                    */
/* -------------------------------------------------------------------------- */

export async function saveProduct(
  input: ProductFormInput,
  productId?: string,
): Promise<ActionResult<{ id: string; slug: string }>> {
  return guarded('vendor.saveProduct', async () => {
    const parsed = productSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the product details.', fieldErrors(parsed.error));

    const shopId = await requireShopId();
    const supabase = await createClient();
    const { images, variants, ...fields } = parsed.data;

    const slug = fields.slug
      ? await uniqueSlug(fields.slug, 'products', productId)
      : await uniqueSlug(fields.name, 'products', productId);

    let id = productId;

    if (id) {
      // The WHERE clause plus RLS both scope this to the caller's own shop.
      const { data, error } = await supabase
        .from('products')
        .update({ ...fields, slug })
        .eq('id', id)
        .eq('shop_id', shopId)
        .select('id, slug')
        .maybeSingle();
      if (error) return actionFail(toUserMessage(error));
      if (!data) return actionFail('That product could not be found in your shop.');
    } else {
      const { data, error } = await supabase
        .from('products')
        .insert({ ...fields, slug, shop_id: shopId })
        .select('id, slug')
        .single();
      if (error) return actionFail(toUserMessage(error));
      id = (data as { id: string }).id;
    }

    /* Images — replace the set, keeping order and the primary flag. */
    await supabase.from('product_images').delete().eq('product_id', id);
    if (images.length) {
      const { error: imageError } = await supabase.from('product_images').insert(
        images.map((img, index) => ({
          product_id: id,
          image_url: img.image_url,
          storage_path: img.storage_path ?? null,
          alt_text: img.alt_text ?? fields.name,
          sort_order: index,
          is_primary: index === 0,
        })),
      );
      if (imageError) return actionFail(toUserMessage(imageError));
    }

    /* Variants — update in place where possible so stock history survives. */
    const { data: existing } = await supabase
      .from('product_variants')
      .select('id')
      .eq('product_id', id);
    const keep = new Set(variants.map((v) => v.id).filter(Boolean) as string[]);
    const toDelete = ((existing ?? []) as { id: string }[])
      .map((v) => v.id)
      .filter((vid) => !keep.has(vid));

    if (toDelete.length) await supabase.from('product_variants').delete().in('id', toDelete);

    for (const [index, variant] of variants.entries()) {
      const row = {
        product_id: id,
        name: variant.name,
        sku: variant.sku,
        price: variant.price,
        stock_quantity: variant.stock_quantity,
        attributes: variant.attributes,
        image_url: variant.image_url ?? null,
        is_active: variant.is_active,
        sort_order: index,
      };
      const { error: variantError } = variant.id
        ? await supabase.from('product_variants').update(row).eq('id', variant.id)
        : await supabase.from('product_variants').insert(row);
      if (variantError) return actionFail(toUserMessage(variantError));
    }

    revalidatePath('/vendor/products');
    revalidatePath('/products');
    revalidateTag('storefront');
    revalidatePath(`/products/${slug}`);
    revalidateTag('storefront');
    return actionOk({ id: id!, slug }, productId ? 'Product updated.' : 'Product created.');
  });
}

export async function setProductStatus(
  productId: string,
  status: 'draft' | 'active' | 'archived',
): Promise<ActionResult<null>> {
  return guarded('vendor.setProductStatus', async () => {
    const shopId = await requireShopId();
    const supabase = await createClient();
    const { error } = await supabase
      .from('products')
      .update({ status })
      .eq('id', productId)
      .eq('shop_id', shopId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/products');
    revalidatePath('/products');
    revalidateTag('storefront');
    return actionOk(null, `Product moved to ${status}.`);
  });
}

export async function deleteProduct(productId: string): Promise<ActionResult<null>> {
  return guarded('vendor.deleteProduct', async () => {
    const shopId = await requireShopId();
    const supabase = await createClient();

    // Products referenced by an order are archived, never deleted, so order
    // history keeps its link. (order_items also snapshot the details.)
    const { count } = await supabase
      .from('order_items')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', productId);

    if ((count ?? 0) > 0) {
      const { error } = await supabase
        .from('products')
        .update({ status: 'archived' })
        .eq('id', productId)
        .eq('shop_id', shopId);
      if (error) return actionFail(toUserMessage(error));
      revalidatePath('/vendor/products');
      return actionOk(null, 'This product has orders, so it was archived rather than deleted.');
    }

    const { error } = await supabase.from('products').delete().eq('id', productId).eq('shop_id', shopId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/products');
    revalidatePath('/products');
    revalidateTag('storefront');
    return actionOk(null, 'Product deleted.');
  });
}

export async function adjustInventory(input: {
  product_id: string;
  variant_id?: string | null;
  change: number;
  reason?: 'manual_adjustment' | 'restock' | 'damage' | 'correction';
  note?: string | null;
}): Promise<ActionResult<{ stock: number }>> {
  return guarded('vendor.adjustInventory', async () => {
    const parsed = inventoryAdjustmentSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the adjustment.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('adjust_inventory', {
      p_product_id: parsed.data.product_id,
      p_variant_id: parsed.data.variant_id ?? null,
      p_change: parsed.data.change,
      p_reason: parsed.data.reason,
      p_note: parsed.data.note,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/inventory');
    revalidatePath('/vendor/products');
    return actionOk({ stock: Number((data as { stock: number }).stock) }, 'Stock updated.');
  });
}

/* -------------------------------------------------------------------------- */
/* Orders                                                                      */
/* -------------------------------------------------------------------------- */

export async function updateFulfillment(input: {
  order_shop_id: string;
  status: OrderStatus;
  note?: string | null;
  tracking_number?: string | null;
  courier?: string | null;
}): Promise<ActionResult<null>> {
  return guarded('vendor.updateFulfillment', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('update_fulfillment_status', {
      p_order_shop_id: input.order_shop_id,
      p_status: input.status,
      p_note: input.note ?? null,
      p_tracking_number: input.tracking_number ?? null,
      p_courier: input.courier ?? null,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/orders');
    revalidatePath(`/vendor/orders/${input.order_shop_id}`);
    return actionOk(null, `Order marked as ${input.status}.`);
  });
}

/* -------------------------------------------------------------------------- */
/* Coupons & reviews                                                           */
/* -------------------------------------------------------------------------- */

export async function saveVendorCoupon(
  input: unknown,
  couponId?: string,
): Promise<ActionResult<null>> {
  return guarded('vendor.saveCoupon', async () => {
    const parsed = couponSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the coupon details.', fieldErrors(parsed.error));

    const shopId = await requireShopId();
    const supabase = await createClient();

    const row = {
      ...parsed.data,
      shop_id: shopId,
      starts_at: parsed.data.starts_at || new Date().toISOString(),
      expires_at: parsed.data.expires_at || null,
    };

    const { error } = couponId
      ? await supabase.from('coupons').update(row).eq('id', couponId).eq('shop_id', shopId)
      : await supabase.from('coupons').insert(row);

    if (error) {
      if (error.code === '23505') return actionFail('That coupon code is already taken.');
      return actionFail(toUserMessage(error));
    }

    revalidatePath('/vendor/coupons');
    return actionOk(null, couponId ? 'Coupon updated.' : 'Coupon created.');
  });
}

export async function deleteVendorCoupon(couponId: string): Promise<ActionResult<null>> {
  return guarded('vendor.deleteCoupon', async () => {
    const shopId = await requireShopId();
    const supabase = await createClient();
    const { error } = await supabase.from('coupons').delete().eq('id', couponId).eq('shop_id', shopId);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/vendor/coupons');
    return actionOk(null, 'Coupon deleted.');
  });
}

export async function replyToReview(reviewId: string, reply: string): Promise<ActionResult<null>> {
  return guarded('vendor.replyToReview', async () => {
    const parsed = vendorReplySchema.safeParse({ review_id: reviewId, reply });
    if (!parsed.success) return actionFail('Write a reply first.', fieldErrors(parsed.error));

    const supabase = await createClient();
    // A trigger allows the shop owner to set only `vendor_reply` here.
    const { error } = await supabase
      .from('reviews')
      .update({ vendor_reply: parsed.data.reply })
      .eq('id', parsed.data.review_id);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/vendor/reviews');
    return actionOk(null, 'Reply posted.');
  });
}
