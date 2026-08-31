'use server';

import { revalidatePath, revalidateTag } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { bannerSchema, categorySchema, couponSchema, settingsSchema } from '@/lib/validations/commerce';
import { fieldErrors } from '@/lib/validations/common';
import { slugify } from '@/lib/utils';
import type {
  AccountStatus, AdminPermission, AppRole, OrderStatus, ProductStatus,
  ReportStatus, ReviewStatus, ShopStatus,
} from '@/types/database';

/**
 * Admin actions.
 *
 * Nothing here checks permissions in TypeScript — each RPC re-checks
 * `has_permission(...)` inside the database, so an admin without a grant is
 * refused even if they reach the action directly.
 */

/* -------------------------------------------------------------------------- */
/* Vendor applications & shops                                                 */
/* -------------------------------------------------------------------------- */

export async function approveApplication(applicationId: string, commissionRate = 0): Promise<ActionResult<{ slug: string }>> {
  return guarded('admin.approveApplication', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('approve_shopkeeper_application', {
      p_application_id: applicationId,
      p_commission_rate: commissionRate,
    });
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/applications');
    revalidatePath('/admin/shops');
    revalidatePath('/shops');
    revalidateTag('storefront');
    return actionOk({ slug: (data as { slug: string }).slug }, 'Vendor approved and shop created.');
  });
}

export async function rejectApplication(applicationId: string, reason: string): Promise<ActionResult<null>> {
  return guarded('admin.rejectApplication', async () => {
    if (!reason.trim()) return actionFail('Give the applicant a reason.');
    const supabase = await createClient();
    const { error } = await supabase.rpc('reject_shopkeeper_application', {
      p_application_id: applicationId,
      p_reason: reason.trim(),
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/applications');
    return actionOk(null, 'Application rejected and the applicant notified.');
  });
}

export async function requestApplicationInfo(applicationId: string, note: string): Promise<ActionResult<null>> {
  return guarded('admin.requestApplicationInfo', async () => {
    if (!note.trim()) return actionFail('Say what you need from the applicant.');
    const supabase = await createClient();
    const { error } = await supabase.rpc('request_application_info', {
      p_application_id: applicationId,
      p_note: note.trim(),
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/applications');
    return actionOk(null, 'We have asked the applicant for more information.');
  });
}

export async function setShopStatus(shopId: string, status: ShopStatus, reason?: string): Promise<ActionResult<null>> {
  return guarded('admin.setShopStatus', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('set_shop_status', {
      p_shop_id: shopId,
      p_status: status,
      p_reason: reason ?? null,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/shops');
    revalidatePath('/shops', 'layout');
    revalidateTag('storefront');
    return actionOk(null, `Shop is now ${status}.`);
  });
}

/* -------------------------------------------------------------------------- */
/* Users & permissions                                                         */
/* -------------------------------------------------------------------------- */

export async function setUserStatus(userId: string, status: AccountStatus, reason?: string): Promise<ActionResult<null>> {
  return guarded('admin.setUserStatus', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('set_user_status', {
      p_user_id: userId,
      p_status: status,
      p_reason: reason ?? null,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/users');
    revalidatePath(`/admin/users/${userId}`);
    return actionOk(null, `Account is now ${status}.`);
  });
}

export async function setUserRole(userId: string, role: AppRole): Promise<ActionResult<null>> {
  return guarded('admin.setUserRole', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('set_user_role', { p_user_id: userId, p_role: role });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/users');
    revalidatePath('/admin/admins');
    return actionOk(null, `Role changed to ${role.replace('_', ' ')}.`);
  });
}

export async function setAdminPermissions(userId: string, permissions: AdminPermission[]): Promise<ActionResult<null>> {
  return guarded('admin.setAdminPermissions', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('set_admin_permissions', {
      p_user_id: userId,
      p_permissions: permissions,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/admins');
    return actionOk(null, 'Permissions updated.');
  });
}

/* -------------------------------------------------------------------------- */
/* Categories                                                                  */
/* -------------------------------------------------------------------------- */

export async function saveCategory(input: unknown, categoryId?: string): Promise<ActionResult<{ id: string }>> {
  return guarded('admin.saveCategory', async () => {
    const parsed = categorySchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the category details.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const base = parsed.data.slug || slugify(parsed.data.name);

    // Slug uniqueness, resolved before the insert so the user sees a clean form
    // rather than a constraint violation.
    let slug = base;
    for (let i = 2; i < 50; i++) {
      let q = supabase.from('categories').select('id').eq('slug', slug).limit(1);
      if (categoryId) q = q.neq('id', categoryId);
      const { data } = await q;
      if (!data?.length) break;
      slug = `${base}-${i}`;
    }

    if (categoryId && parsed.data.parent_id === categoryId) {
      return actionFail('A category cannot be its own parent.', { parent_id: ['Choose a different parent.'] });
    }

    const row = { ...parsed.data, slug };

    const { data, error } = categoryId
      ? await supabase.from('categories').update(row).eq('id', categoryId).select('id').maybeSingle()
      : await supabase.from('categories').insert(row).select('id').single();

    if (error) return actionFail(toUserMessage(error));
    if (!data) return actionFail('That category could not be found.');

    revalidatePath('/admin/categories');
    revalidatePath('/categories', 'layout');
    revalidateTag('storefront');
    return actionOk({ id: (data as { id: string }).id }, categoryId ? 'Category updated.' : 'Category created.');
  });
}

export async function deleteCategory(categoryId: string): Promise<ActionResult<null>> {
  return guarded('admin.deleteCategory', async () => {
    const supabase = await createClient();

    // Deleting a category with children or products would orphan them, so the
    // safe move is to deactivate instead — and say so.
    const [{ count: childCount }, { count: productCount }] = await Promise.all([
      supabase.from('categories').select('id', { count: 'exact', head: true }).eq('parent_id', categoryId),
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('category_id', categoryId),
    ]);

    if ((childCount ?? 0) > 0) {
      return actionFail('Move or remove the sub-categories first.');
    }
    if ((productCount ?? 0) > 0) {
      const { error } = await supabase.from('categories').update({ status: 'inactive' }).eq('id', categoryId);
      if (error) return actionFail(toUserMessage(error));
      revalidatePath('/admin/categories');
      return actionOk(null, `${productCount} product(s) use this category, so it was hidden rather than deleted.`);
    }

    const { error } = await supabase.from('categories').delete().eq('id', categoryId);
    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/categories');
    revalidatePath('/categories', 'layout');
    revalidateTag('storefront');
    return actionOk(null, 'Category deleted.');
  });
}

export async function reorderCategories(order: { id: string; sort_order: number }[]): Promise<ActionResult<null>> {
  return guarded('admin.reorderCategories', async () => {
    const supabase = await createClient();
    for (const item of order.slice(0, 200)) {
      const { error } = await supabase
        .from('categories')
        .update({ sort_order: item.sort_order })
        .eq('id', item.id);
      if (error) return actionFail(toUserMessage(error));
    }
    revalidatePath('/admin/categories');
    revalidatePath('/categories', 'layout');
    revalidateTag('storefront');
    return actionOk(null, 'Order saved.');
  });
}

/* -------------------------------------------------------------------------- */
/* Moderation                                                                  */
/* -------------------------------------------------------------------------- */

export async function moderateProduct(productId: string, status: ProductStatus, reason?: string): Promise<ActionResult<null>> {
  return guarded('admin.moderateProduct', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('moderate_product', {
      p_product_id: productId,
      p_status: status,
      p_reason: reason ?? null,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/products');
    revalidatePath('/products');
    revalidateTag('storefront');
    return actionOk(null, `Product set to ${status.replace('_', ' ')}.`);
  });
}

export async function moderateReview(reviewId: string, status: ReviewStatus, note?: string): Promise<ActionResult<null>> {
  return guarded('admin.moderateReview', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('moderate_review', {
      p_review_id: reviewId,
      p_status: status,
      p_note: note ?? null,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/reviews');
    return actionOk(null, `Review ${status}.`);
  });
}

export async function resolveReport(reportId: string, status: ReportStatus, note?: string): Promise<ActionResult<null>> {
  return guarded('admin.resolveReport', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('resolve_report', {
      p_report_id: reportId,
      p_status: status,
      p_note: note ?? null,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/reports');
    return actionOk(null, `Report ${status}.`);
  });
}

export async function updateOrderStatus(orderShopId: string, status: OrderStatus, note?: string): Promise<ActionResult<null>> {
  return guarded('admin.updateOrderStatus', async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc('update_fulfillment_status', {
      p_order_shop_id: orderShopId,
      p_status: status,
      p_note: note ?? null,
      p_tracking_number: null,
      p_courier: null,
    });
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/orders');
    return actionOk(null, `Marked as ${status}.`);
  });
}

/* -------------------------------------------------------------------------- */
/* Coupons, banners, settings                                                  */
/* -------------------------------------------------------------------------- */

export async function savePlatformCoupon(input: unknown, couponId?: string): Promise<ActionResult<null>> {
  return guarded('admin.savePlatformCoupon', async () => {
    const parsed = couponSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the coupon details.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const row = {
      ...parsed.data,
      shop_id: null,
      starts_at: parsed.data.starts_at || new Date().toISOString(),
      expires_at: parsed.data.expires_at || null,
    };

    const { error } = couponId
      ? await supabase.from('coupons').update(row).eq('id', couponId)
      : await supabase.from('coupons').insert(row);

    if (error) {
      if (error.code === '23505') return actionFail('That coupon code is already taken.');
      return actionFail(toUserMessage(error));
    }

    revalidatePath('/admin/coupons');
    return actionOk(null, couponId ? 'Coupon updated.' : 'Coupon created.');
  });
}

export async function deleteCoupon(couponId: string): Promise<ActionResult<null>> {
  return guarded('admin.deleteCoupon', async () => {
    const supabase = await createClient();
    const { error } = await supabase.from('coupons').delete().eq('id', couponId);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/coupons');
    return actionOk(null, 'Coupon deleted.');
  });
}

export async function saveBanner(input: unknown, bannerId?: string): Promise<ActionResult<null>> {
  return guarded('admin.saveBanner', async () => {
    const parsed = bannerSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the banner details.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const { error } = bannerId
      ? await supabase.from('banners').update(parsed.data).eq('id', bannerId)
      : await supabase.from('banners').insert(parsed.data);

    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/admin/banners');
    revalidatePath('/');
    revalidateTag('storefront');
    return actionOk(null, bannerId ? 'Banner updated.' : 'Banner created.');
  });
}

export async function deleteBanner(bannerId: string): Promise<ActionResult<null>> {
  return guarded('admin.deleteBanner', async () => {
    const supabase = await createClient();
    const { error } = await supabase.from('banners').delete().eq('id', bannerId);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/admin/banners');
    revalidatePath('/');
    revalidateTag('storefront');
    return actionOk(null, 'Banner deleted.');
  });
}

export async function updateSettings(input: unknown): Promise<ActionResult<null>> {
  return guarded('admin.updateSettings', async () => {
    const parsed = settingsSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check the settings.', fieldErrors(parsed.error));

    const supabase = await createClient();
    for (const [key, value] of Object.entries(parsed.data)) {
      const { error } = await supabase
        .from('settings')
        .update({ value: value as Record<string, unknown> })
        .eq('key', key);
      if (error) return actionFail(toUserMessage(error));
    }

    // Settings shape the whole storefront, so refresh everything.
    revalidatePath('/', 'layout');
    revalidateTag('storefront');
    return actionOk(null, 'Settings saved.');
  });
}
