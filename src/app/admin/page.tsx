import Link from 'next/link';
import {
  AlertTriangle, Boxes, Flag, MessageSquare, Package, ShoppingCart, Store, TrendingUp,
  UserCheck, Users, Wallet,
} from 'lucide-react';

import { requireAdmin, sessionCan } from '@/lib/auth/session';
import {
  getAdminSalesSeries, getAdminStats, getAdminTopProducts, getAdminTopShops, listApplications,
} from '@/lib/queries/admin';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/stat-card';
import { HorizontalBarChart, RevenueChart } from '@/components/dashboard/charts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Badge } from '@/components/ui/badge';

export default async function AdminOverviewPage() {
  const session = await requireAdmin();
  const canAnalytics = sessionCan(session, 'analytics.read');
  const canShops = sessionCan(session, 'shops.read');

  const to = new Date();
  const from = new Date(Date.now() - 30 * 86400000);

  const [stats, series, topProducts, topShops, applications, settings] = await Promise.all([
    canAnalytics ? getAdminStats(from, to) : Promise.resolve(null),
    canAnalytics ? getAdminSalesSeries(from, to) : Promise.resolve([]),
    canAnalytics ? getAdminTopProducts(from, to, 6) : Promise.resolve([]),
    canAnalytics ? getAdminTopShops(from, to, 6) : Promise.resolve([]),
    canShops ? listApplications({ status: 'pending', limit: 5 }) : Promise.resolve({ applications: [], total: 0, totalPages: 0 }),
    getSettings(),
  ]);

  const currency = settings.currency;

  const queue = [
    stats?.pending_applications
      ? { label: 'Vendor applications', count: stats.pending_applications, href: '/admin/applications', icon: UserCheck }
      : null,
    stats?.pending_products
      ? { label: 'Products awaiting review', count: stats.pending_products, href: '/admin/products?status=pending_review', icon: Package }
      : null,
    stats?.pending_reviews
      ? { label: 'Reviews to moderate', count: stats.pending_reviews, href: '/admin/reviews?status=pending', icon: MessageSquare }
      : null,
    stats?.open_reports
      ? { label: 'Open reports', count: stats.open_reports, href: '/admin/reports', icon: Flag }
      : null,
    stats?.low_stock_products
      ? { label: 'Products low on stock', count: stats.low_stock_products, href: '/admin/products', icon: Boxes }
      : null,
  ].filter(Boolean) as { label: string; count: number; href: string; icon: typeof UserCheck }[];

  return (
    <AdminShell
      role={session.profile!.role}
      permissions={session.permissions}
      queues={{
        applications: stats?.pending_applications,
        products: stats?.pending_products,
        reviews: stats?.pending_reviews,
        reports: stats?.open_reports,
      }}
    >
      <PageHeader
        title="Platform overview"
        description="The last 30 days across every shop, order and account."
      />

      {!canAnalytics ? (
        <EmptyState
          icon={TrendingUp}
          title="You do not have analytics access"
          description="Your administrator account has not been granted the analytics.read permission. Everything you can access is listed in the sidebar."
        />
      ) : (
        <>
          {queue.length > 0 && (
            <section className="mb-6" aria-labelledby="needs-attention">
              <h2 id="needs-attention" className="mb-3 text-sm font-semibold">
                Needs your attention
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {queue.map(({ label, count, href, icon: Icon }) => (
                  <Link
                    key={label}
                    href={href}
                    className="flex items-center gap-3 rounded-xl border border-warning/40 bg-warning/8 p-4 transition-colors hover:bg-warning/12"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/20 text-warning">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-lg font-bold tabular-nums">{count}</p>
                      <p className="truncate text-xs text-muted-foreground">{label}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Revenue (30d)"
              value={formatMoney(stats?.revenue ?? 0, currency)}
              icon={Wallet}
              tone="success"
              hint={`Avg order ${formatMoney(stats?.average_order_value ?? 0, currency)}`}
            />
            <StatCard
              label="Orders (30d)"
              value={stats?.orders ?? 0}
              icon={ShoppingCart}
              href="/admin/orders"
              hint={stats?.pending_orders ? `${stats.pending_orders} pending` : 'None pending'}
            />
            <StatCard
              label="Users"
              value={stats?.total_users ?? 0}
              icon={Users}
              href="/admin/users"
              hint={`${stats?.new_users ?? 0} new this period`}
            />
            <StatCard
              label="Active shops"
              value={stats?.active_shops ?? 0}
              icon={Store}
              href="/admin/shops"
              hint={`${stats?.total_shops ?? 0} total`}
            />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active products" value={stats?.active_products ?? 0} icon={Package} href="/admin/products" />
            <StatCard
              label="Pending applications"
              value={stats?.pending_applications ?? 0}
              icon={UserCheck}
              href="/admin/applications"
              tone={stats?.pending_applications ? 'warning' : 'default'}
            />
            <StatCard
              label="Low stock"
              value={stats?.low_stock_products ?? 0}
              icon={AlertTriangle}
              tone={stats?.low_stock_products ? 'warning' : 'default'}
            />
            <StatCard label="Active users" value={stats?.active_users ?? 0} icon={Users} tone="success" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Revenue across the marketplace</CardTitle>
              </CardHeader>
              <CardContent>
                <RevenueChart data={series} currency={currency} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Top shops</CardTitle>
              </CardHeader>
              <CardContent>
                <HorizontalBarChart data={topShops} currency={currency} />
              </CardContent>
            </Card>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Best-selling products</CardTitle>
              </CardHeader>
              <CardContent>
                <HorizontalBarChart data={topProducts} currency={currency} />
              </CardContent>
            </Card>

            {canShops && (
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle>Vendor applications</CardTitle>
                  <Link href="/admin/applications" className="text-sm font-medium text-primary hover:underline">
                    Review all
                  </Link>
                </CardHeader>
                <CardContent>
                  {applications.applications.length === 0 ? (
                    <EmptyState
                      compact
                      icon={UserCheck}
                      title="Nothing waiting"
                      description="New vendor applications will appear here for review."
                    />
                  ) : (
                    <ul className="divide-y">
                      {applications.applications.map((application) => (
                        <li key={application.id} className="flex items-center gap-3 py-3">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{application.business_name}</p>
                            <p className="text-xs text-muted-foreground">
                              {application.applicant?.full_name ?? 'Applicant'} ·{' '}
                              {formatDate(application.created_at)}
                            </p>
                          </div>
                          <Badge variant="warning">Pending</Badge>
                          <Button asChild size="sm" variant="outline">
                            <Link href="/admin/applications">Review</Link>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </>
      )}
    </AdminShell>
  );
}
