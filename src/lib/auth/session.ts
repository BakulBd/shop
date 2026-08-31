import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';

import { createClient } from '@/lib/supabase/server';
import { can, canAny } from '@/lib/auth/permissions';
import type { AdminPermission, AppRole, Profile, Shop } from '@/types/database';

export interface SessionContext {
  user: User | null;
  profile: Profile | null;
  shop: Pick<Shop, 'id' | 'name' | 'slug' | 'status' | 'logo_url'> | null;
  permissions: AdminPermission[];
}

const EMPTY: SessionContext = { user: null, profile: null, shop: null, permissions: [] };

/**
 * The one place the app asks "who is this?".
 *
 * `cache()` de-duplicates it across a single render pass, so a layout, a page
 * and three components all share one round trip.
 */
export const getSession = cache(async (): Promise<SessionContext> => {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return EMPTY;

  const { data: profile } = await supabase
    .from('profiles')
    .select(
      'id, email, full_name, avatar_url, phone, role, status, suspended_reason, last_seen_at, metadata, created_at, updated_at',
    )
    .eq('id', user.id)
    .maybeSingle<Profile>();

  if (!profile) return { ...EMPTY, user };

  const [shopResult, permissionResult] = await Promise.all([
    profile.role === 'vendor' || profile.role === 'admin' || profile.role === 'super_admin'
      ? supabase
          .from('shops')
          .select('id, name, slug, status, logo_url')
          .eq('owner_id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    profile.role === 'admin'
      ? supabase.from('admin_permissions').select('permission').eq('user_id', user.id)
      : Promise.resolve({ data: null }),
  ]);

  return {
    user,
    profile,
    shop: (shopResult.data as SessionContext['shop']) ?? null,
    permissions:
      profile.role === 'super_admin'
        ? []
        : ((permissionResult.data as { permission: AdminPermission }[] | null) ?? []).map(
            (r) => r.permission,
          ),
  };
});

export async function getCurrentUser(): Promise<User | null> {
  return (await getSession()).user;
}

export async function getProfile(): Promise<Profile | null> {
  return (await getSession()).profile;
}

/* -------------------------------------------------------------------------- */
/* Route guards                                                                */
/*                                                                             */
/* These produce good redirects. They are not the security boundary — RLS is.  */
/* Every guarded page still only sees rows the database is willing to hand it.  */
/* -------------------------------------------------------------------------- */

export async function requireUser(redirectTo?: string): Promise<SessionContext> {
  const session = await getSession();
  if (!session.user || !session.profile) {
    redirect(`/login${redirectTo ? `?next=${encodeURIComponent(redirectTo)}` : ''}`);
  }
  if (session.profile.status !== 'active') {
    redirect('/suspended');
  }
  return session;
}

export async function requireRole(
  roles: AppRole[],
  redirectTo?: string,
): Promise<SessionContext> {
  const session = await requireUser(redirectTo);
  if (!roles.includes(session.profile!.role)) redirect('/forbidden');
  return session;
}

export async function requireVendor(redirectTo?: string): Promise<SessionContext> {
  const session = await requireUser(redirectTo);
  const role = session.profile!.role;
  if (role !== 'vendor' && role !== 'admin' && role !== 'super_admin') {
    redirect('/vendor/apply');
  }
  if (!session.shop) redirect('/vendor/apply');
  return session;
}

export async function requireAdmin(permission?: AdminPermission): Promise<SessionContext> {
  const session = await requireUser('/admin');
  const role = session.profile!.role;
  if (role !== 'admin' && role !== 'super_admin') redirect('/forbidden');
  if (permission && !can(role, session.permissions, permission)) redirect('/forbidden');
  return session;
}

export async function requireAnyAdminPermission(
  permissions: AdminPermission[],
): Promise<SessionContext> {
  const session = await requireAdmin();
  if (!canAny(session.profile!.role, session.permissions, permissions)) redirect('/forbidden');
  return session;
}

export function sessionCan(session: SessionContext, permission: AdminPermission): boolean {
  return can(session.profile?.role, session.permissions, permission);
}
