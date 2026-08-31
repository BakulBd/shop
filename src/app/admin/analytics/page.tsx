import type { Metadata } from 'next';
import { Package, ShoppingCart, Store, TrendingUp, Users, Wallet } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import {
  getAdminSalesSeries, getAdminStats, getAdminTopProducts, getAdminTopShops,
} from '@/lib/queries/admin';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/stat-card';
import { DateRangeLinks } from '@/components/dashboard/date-range-links';
import { HorizontalBarChart, OrdersChart, RevenueChart } from '@/components/dashboard/charts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Analytics' };

interface PageProps {
  searchParams: Promise<{ days?: string }>;
}

export default async function AdminAnalyticsPage({ searchParams }: PageProps) {
  const session = await requireAdmin('analytics.read');
  const params = await searchParams;
  const days = [1, 7, 30, 90, 365].includes(Number(params.days)) ? Number(params.days) : 30;

  const to = new Date();
  const from = new Date(Date.now() - days * 86400000);

  const [stats, series, topProducts, topShops, settings] = await Promise.all([
    getAdminStats(from, to),
    getAdminSalesSeries(from, to),
    getAdminTopProducts(from, to, 8),
    getAdminTopShops(from, to, 8),
    getSettings(),
  ]);
  const currency = settings.currency;

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Analytics"
        description="Every figure is aggregated in SQL — no raw order rows are shipped to the browser."
        actions={<DateRangeLinks basePath="/admin/analytics" active={days} />}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={`Revenue (${days}d)`}
          value={formatMoney(stats?.revenue ?? 0, currency)}
          icon={Wallet}
          tone="success"
        />
        <StatCard label="Orders" value={stats?.orders ?? 0} icon={ShoppingCart} />
        <StatCard
          label="Average order value"
          value={formatMoney(stats?.average_order_value ?? 0, currency)}
          icon={TrendingUp}
        />
        <StatCard label="New users" value={stats?.new_users ?? 0} icon={Users} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total users" value={stats?.total_users ?? 0} icon={Users} href="/admin/users" />
        <StatCard label="Active shops" value={stats?.active_shops ?? 0} icon={Store} href="/admin/shops" />
        <StatCard label="Active products" value={stats?.active_products ?? 0} icon={Package} href="/admin/products" />
        <StatCard
          label="Pending orders"
          value={stats?.pending_orders ?? 0}
          icon={ShoppingCart}
          href="/admin/orders?status=pending"
          tone={stats?.pending_orders ? 'warning' : 'default'}
        />
      </div>

      <div className="mt-6 grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Marketplace revenue</CardTitle>
            <CardDescription>Cancelled and refunded orders are excluded.</CardDescription>
          </CardHeader>
          <CardContent>
            <RevenueChart data={series} currency={currency} height={320} />
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Order volume</CardTitle>
            </CardHeader>
            <CardContent>
              <OrdersChart data={series} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Vendor performance</CardTitle>
              <CardDescription>Revenue by shop in this period.</CardDescription>
            </CardHeader>
            <CardContent>
              <HorizontalBarChart data={topShops} currency={currency} />
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Top products by revenue</CardTitle>
            </CardHeader>
            <CardContent>
              <HorizontalBarChart data={topProducts} currency={currency} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Top products by units</CardTitle>
            </CardHeader>
            <CardContent>
              <HorizontalBarChart data={topProducts} valueKey="units" />
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
