'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { actionFail, actionOk, guarded, logError, toUserMessage, type ActionResult } from '@/lib/errors';
import { limits, rateLimitMessage } from '@/lib/rate-limit';
import { fieldErrors } from '@/lib/validations/common';
import {
  changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema,
} from '@/lib/validations/auth';
import { siteConfig } from '@/lib/config/site';
import { getSettings } from '@/lib/config/settings';

/** Best-effort client identity for rate limiting. Never used for authorization. */
async function clientKey(): Promise<string> {
  const h = await headers();
  return (
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    h.get('x-real-ip') ||
    'unknown'
  );
}

export async function signIn(_prev: unknown, formData: FormData): Promise<ActionResult<{ redirectTo: string }>> {
  return guarded('auth.signIn', async () => {
    const parsed = loginSchema.safeParse({
      email: formData.get('email'),
      password: formData.get('password'),
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const key = `${await clientKey()}:${parsed.data.email}`;
    const limit = limits.login(key);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);

    if (error) {
      // Deliberately generic: distinguishing "no such account" from "wrong
      // password" hands an attacker a user-enumeration oracle.
      logError('auth.signIn', error, { email: parsed.data.email });
      return actionFail('Those details did not match an account.');
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', (await supabase.auth.getUser()).data.user!.id)
      .maybeSingle<{ role: string; status: string }>();

    if (profile?.status && profile.status !== 'active') {
      await supabase.auth.signOut();
      return actionFail('This account has been suspended. Contact support if you think this is a mistake.');
    }

    const next =
      (formData.get('next') as string | null) ||
      (profile?.role === 'admin' || profile?.role === 'super_admin'
        ? '/admin'
        : profile?.role === 'vendor'
          ? '/vendor'
          : '/account');

    revalidatePath('/', 'layout');
    return actionOk({ redirectTo: next.startsWith('/') ? next : '/account' });
  });
}

export async function signUp(_prev: unknown, formData: FormData): Promise<ActionResult<{ needsVerification: boolean }>> {
  return guarded('auth.signUp', async () => {
    const parsed = registerSchema.safeParse({
      full_name: formData.get('full_name'),
      email: formData.get('email'),
      password: formData.get('password'),
      confirm_password: formData.get('confirm_password'),
      accept_terms: formData.get('accept_terms') === 'on' || formData.get('accept_terms') === 'true',
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const settings = await getSettings();
    if (!settings.registration.customer_open) {
      return actionFail('New registrations are paused right now. Please check back soon.');
    }

    const limit = limits.register(await clientKey());
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        // The role is NOT sent here. `handle_new_user()` always creates a
        // customer; elevation only happens through an admin-only RPC.
        data: { full_name: parsed.data.full_name },
        emailRedirectTo: `${siteConfig.url}/auth/callback?next=/account`,
      },
    });

    if (error) {
      logError('auth.signUp', error);
      if (/already registered|already exists/i.test(error.message)) {
        return actionFail('An account with that email already exists. Try signing in instead.');
      }
      return actionFail(toUserMessage(error, 'We could not create your account. Please try again.'));
    }

    revalidatePath('/', 'layout');
    return actionOk({ needsVerification: !data.session });
  });
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/');
}

export async function requestPasswordReset(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  return guarded('auth.requestPasswordReset', async () => {
    const parsed = forgotPasswordSchema.safeParse({ email: formData.get('email') });
    if (!parsed.success) return actionFail('Enter a valid email address.', fieldErrors(parsed.error));

    const limit = limits.passwordReset(`${await clientKey()}:${parsed.data.email}`);
    if (!limit.success) return actionFail(rateLimitMessage(limit));

    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${siteConfig.url}/auth/callback?next=/reset-password`,
    });
    if (error) logError('auth.requestPasswordReset', error);

    // Always the same answer, so the form cannot be used to test which emails
    // are registered.
    return actionOk(null, 'If that email has an account, a reset link is on its way.');
  });
}

export async function resetPassword(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  return guarded('auth.resetPassword', async () => {
    const parsed = resetPasswordSchema.safeParse({
      password: formData.get('password'),
      confirm_password: formData.get('confirm_password'),
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return actionFail('This reset link has expired. Request a new one.');

    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return actionFail(toUserMessage(error, 'We could not update your password.'));

    return actionOk(null, 'Password updated. You can sign in with it now.');
  });
}

export async function changePassword(_prev: unknown, formData: FormData): Promise<ActionResult<null>> {
  return guarded('auth.changePassword', async () => {
    const parsed = changePasswordSchema.safeParse({
      current_password: formData.get('current_password'),
      password: formData.get('password'),
      confirm_password: formData.get('confirm_password'),
    });
    if (!parsed.success) return actionFail('Check the form and try again.', fieldErrors(parsed.error));

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) return actionFail('Please sign in again.');

    // Re-authenticate before changing the password: a hijacked session should
    // not be enough to lock the real owner out.
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.current_password,
    });
    if (reauthError) return actionFail('Your current password is not correct.', { current_password: ['Incorrect password.'] });

    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return actionFail(toUserMessage(error, 'We could not update your password.'));

    return actionOk(null, 'Password updated.');
  });
}
