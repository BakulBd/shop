'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, toUserMessage, type ActionResult } from '@/lib/errors';
import { addressSchema, reportSchema, reviewSchema } from '@/lib/validations/commerce';
import { profileSchema } from '@/lib/validations/auth';
import { fieldErrors } from '@/lib/validations/common';
import { limits, rateLimitMessage } from '@/lib/rate-limit';

export async function updateProfile(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  return guarded('account.updateProfile', async () => {
    const parsed = profileSchema.safeParse({
      full_name: formData.get('full_name'),
      phone: formData.get('phone'),
      avatar_url: (formData.get('avatar_url') as string) || null,
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in.');

    // A trigger reverts `role` and `status` even if they were smuggled in here.
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: parsed.data.full_name,
        phone: parsed.data.phone,
        avatar_url: parsed.data.avatar_url,
      })
      .eq('id', user.id);

    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account', 'layout');
    return actionOk(null, 'Profile updated.');
  });
}

export async function saveAddress(
  formData: FormData,
  addressId?: string,
): Promise<ActionResult<{ id: string }>> {
  return guarded('account.saveAddress', async () => {
    const parsed = addressSchema.safeParse({
      label: formData.get('label'),
      full_name: formData.get('full_name'),
      phone: formData.get('phone'),
      address_line: formData.get('address_line'),
      address_line_2: formData.get('address_line_2'),
      area: formData.get('area'),
      city: formData.get('city'),
      state: formData.get('state'),
      postal_code: formData.get('postal_code'),
      country: formData.get('country') || 'Bangladesh',
      is_default: formData.get('is_default') === 'on' || formData.get('is_default') === 'true',
    });
    if (!parsed.success) return actionFail('Check the address and try again.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in.');

    if (addressId) {
      const { data, error } = await supabase
        .from('addresses')
        .update(parsed.data)
        .eq('id', addressId)
        .select('id')
        .maybeSingle();
      if (error) return actionFail(toUserMessage(error));
      if (!data) return actionFail('That address could not be found.');
      revalidatePath('/account/addresses');
      revalidatePath('/checkout');
      return actionOk({ id: (data as { id: string }).id }, 'Address updated.');
    }

    const { count } = await supabase
      .from('addresses')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await supabase
      .from('addresses')
      .insert({ ...parsed.data, user_id: user.id, is_default: parsed.data.is_default || (count ?? 0) === 0 })
      .select('id')
      .single();

    if (error) return actionFail(toUserMessage(error));

    revalidatePath('/account/addresses');
    revalidatePath('/checkout');
    return actionOk({ id: (data as { id: string }).id }, 'Address saved.');
  });
}

export async function deleteAddress(addressId: string): Promise<ActionResult<null>> {
  return guarded('account.deleteAddress', async () => {
    const supabase = await createClient();
    const { error } = await supabase.from('addresses').delete().eq('id', addressId);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/account/addresses');
    revalidatePath('/checkout');
    return actionOk(null, 'Address removed.');
  });
}

export async function setDefaultAddress(addressId: string): Promise<ActionResult<null>> {
  return guarded('account.setDefaultAddress', async () => {
    const supabase = await createClient();
    const { error } = await supabase
      .from('addresses')
      .update({ is_default: true })
      .eq('id', addressId);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/account/addresses');
    revalidatePath('/checkout');
    return actionOk(null, 'Default delivery address updated.');
  });
}

export async function submitReview(input: {
  product_id: string;
  rating: number;
  title?: string | null;
  content: string;
}): Promise<ActionResult<null>> {
  return guarded('account.submitReview', async () => {
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) return actionFail('Check your review and try again.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in to leave a review.');

    const limit = limits.review(user.id);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    // shop_id, verified_purchase and eligibility are all set by a database
    // trigger — a review can only exist for a delivered order.
    const { error } = await supabase.from('reviews').insert({
      product_id: parsed.data.product_id,
      user_id: user.id,
      shop_id: '00000000-0000-0000-0000-000000000000',
      rating: parsed.data.rating,
      title: parsed.data.title,
      content: parsed.data.content,
    });

    if (error) {
      if (error.code === '23505') return actionFail('You have already reviewed this product.');
      return actionFail(toUserMessage(error));
    }

    revalidatePath('/account/reviews');
    return actionOk(null, 'Thanks — your review is live.');
  });
}

export async function submitReport(input: {
  target_type: 'product' | 'shop' | 'review' | 'user' | 'order';
  target_id: string;
  reason: string;
  description: string;
}): Promise<ActionResult<null>> {
  return guarded('account.submitReport', async () => {
    const parsed = reportSchema.safeParse(input);
    if (!parsed.success) return actionFail('Add a little more detail.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('Please sign in to report this.');

    const { error } = await supabase.from('reports').insert({
      reporter_id: user.id,
      target_type: parsed.data.target_type,
      target_id: parsed.data.target_id,
      reason: parsed.data.reason,
      description: parsed.data.description,
      status: 'open',
    });
    if (error) return actionFail(toUserMessage(error));

    return actionOk(null, 'Thanks for flagging this. Our team will take a look.');
  });
}

export async function markNotificationRead(id: string): Promise<ActionResult<null>> {
  return guarded('account.markNotificationRead', async () => {
    const supabase = await createClient();
    const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/account/notifications');
    revalidatePath('/', 'layout');
    return actionOk(null);
  });
}

export async function markAllNotificationsRead(): Promise<ActionResult<{ count: number }>> {
  return guarded('account.markAllNotificationsRead', async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('mark_all_notifications_read');
    if (error) return actionFail(toUserMessage(error));
    revalidatePath('/account/notifications');
    revalidatePath('/', 'layout');
    return actionOk({ count: Number(data ?? 0) }, 'All caught up.');
  });
}
