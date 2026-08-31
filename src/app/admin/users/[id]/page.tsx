import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Mail, Phone, Store } from 'lucide-react';

import { requireAdmin, sessionCan } from '@/lib/auth/session';
import { getUserDetail } from '@/lib/queries/admin';
import { permissionLabels, roleLabels } from '@/lib/auth/permissions';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate, initials } from '@/lib/utils';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { UserActions } from '@/components/dashboard/user-actions';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';

export const metadata: Metadata = { title: 'User' };

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminUserPage({ params }: PageProps) {
  const { id } = await params;
  const session = await requireAdmin('users.read');

  const [detail, settings] = await Promise.all([getUserDetail(id), getSettings()]);
  if (!detail) notFound();

  const { profile, orders, shop, permissions } = detail;
  const totalSpent = orders.reduce((sum, o) => sum + Number(o.total), 0);

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title={profile.full_name ?? 'User'}
        description={profile.email ?? undefined}
        backHref="/admin/users"
        actions={
          <>
            <StatusBadge status={profile.status} />
            <UserActions
              user={profile}
              isSuperAdmin={session.profile!.role === 'super_admin'}
              canWrite={sessionCan(session, 'users.write')}
            />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <Avatar className="size-16">
                  {profile.avatar_url && <AvatarImage src={profile.avatar_url} alt="" />}
                  <AvatarFallback className="text-lg">{initials(profile.full_name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold">{profile.full_name ?? 'No name'}</p>
                  <Badge variant="primarySoft" className="mt-1">
                    {roleLabels[profile.role]}
                  </Badge>
                </div>
              </div>

              <dl className="mt-5 space-y-3 text-sm">
                {profile.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <a href={`mailto:${profile.email}`} className="truncate hover:text-primary">
                      {profile.email}
                    </a>
                  </div>
                )}
                {profile.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <a href={`tel:${profile.phone.replace(/\s/g, '')}`} className="hover:text-primary">
                      {profile.phone}
                    </a>
                  </div>
                )}
                <div className="flex justify-between border-t pt-3">
                  <dt className="text-muted-foreground">Joined</dt>
                  <dd>{formatDate(profile.created_at)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Recent orders</dt>
                  <dd>{orders.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Recent spend</dt>
                  <dd className="font-medium">{formatMoney(totalSpent, settings.currency)}</dd>
                </div>
              </dl>

              {profile.suspended_reason && (
                <p className="mt-4 rounded-lg bg-destructive/8 p-3 text-sm text-destructive">
                  Suspended: {profile.suspended_reason}
                </p>
              )}
            </CardContent>
          </Card>

          {shop && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Store className="size-4" /> Their shop
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/shops/${shop.slug}`} className="truncate font-medium hover:text-primary">
                      {shop.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {shop.product_count} products · rated {Number(shop.rating_average).toFixed(1)}
                    </p>
                  </div>
                  <StatusBadge status={shop.status} />
                </div>
                <Link
                  href="/admin/shops"
                  className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
                >
                  Manage in shops →
                </Link>
              </CardContent>
            </Card>
          )}

          {(profile.role === 'admin' || profile.role === 'super_admin') && (
            <Card>
              <CardHeader>
                <CardTitle>Admin permissions</CardTitle>
              </CardHeader>
              <CardContent>
                {profile.role === 'super_admin' ? (
                  <p className="text-sm text-muted-foreground">
                    Super admins hold every permission implicitly.
                  </p>
                ) : permissions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No permissions granted — they can sign in to the admin area but will see nothing.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {permissions.map((permission) => (
                      <Badge key={permission} variant="muted">
                        {permissionLabels[permission] ?? permission}
                      </Badge>
                    ))}
                  </div>
                )}
                {session.profile!.role === 'super_admin' && (
                  <Link
                    href="/admin/admins"
                    className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
                  >
                    Edit permissions →
                  </Link>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Recent orders</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {orders.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  compact
                  icon={Store}
                  title="No orders"
                  description="This account has not placed an order yet."
                />
              </div>
            ) : (
              <ul className="divide-y border-t">
                {orders.map((order) => (
                  <li key={order.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{order.order_number}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(order.created_at)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums">
                        {formatMoney(order.total, settings.currency)}
                      </p>
                      <StatusBadge status={order.order_status} className="mt-1" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
