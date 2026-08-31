import type { Metadata } from 'next';
import { Boxes, Package, ShoppingCart, TrendingUp, Users, Wallet } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import {
  getVendorSalesSeries, getVendorStats, getVendorTopProducts,
} from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/stat-card';
import { HorizontalBarChart, OrdersChart, RevenueChart } from '@/components/dashboard/charts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangeLinks } from '@/components/dashboard/date-range-links';

export const metadata: Metadata = { title: 'Analytics' };

interface PageProps {
  searchParams: Promise<{ days?: string }>;
}

export default async function VendorAnalyticsPage({ searchParams }: PageProps) {
  const session = await requireVendor('/vendor/analytics');
  const params = await searchParams;
  const days = [1, 7, 30, 90, 365].includes(Number(params.days)) ? Number(params.days) : 30;

  const to = new Date();
  const from = new Date(Date.now() - days * 86400000);

  const [stats, series, topProducts, settings] = await Promise.all([
    getVendorStats(from, to),
    getVendorSalesSeries(from, to),
    getVendorTopProducts(from, to, 8),
    getSettings(),
  ]);
  const currency = settings.currency;

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Analytics"
        description="Aggregated in the database, not in your browser — so it stays fast as you grow."
        actions={<DateRangeLinks basePath="/vendor/analytics" active={days} />}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={`Revenue (${days}d)`}
          value={formatMoney(stats?.revenue ?? 0, currency)}
          icon={Wallet}
          tone="success"
        />
        <StatCard label="Orders" value={stats?.orders ?? 0} icon={ShoppingCart} />
        <StatCard label="Units sold" value={stats?.units_sold ?? 0} icon={TrendingUp} />
        <StatCard
          label="Average order"
          value={formatMoney(stats?.average_order_value ?? 0, currency)}
          icon={Package}
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Lifetime revenue" value={formatMoney(stats?.lifetime_revenue ?? 0, currency)} icon={Wallet} />
        <StatCard label="Customers" value={stats?.customers ?? 0} icon={Users} href="/vendor/customers" />
        <StatCard label="Active products" value={stats?.active_products ?? 0} icon={Package} />
        <StatCard
          label="Low stock"
          value={stats?.low_stock ?? 0}
          icon={Boxes}
          tone={stats?.low_stock ? 'warning' : 'default'}
          href="/vendor/inventory"
        />
      </div>

      <div className="mt-6 grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Revenue</CardTitle>
            <CardDescription>Cancelled and refunded orders are excluded.</CardDescription>
          </CardHeader>
          <CardContent>
            <RevenueChart data={series} currency={currency} height={300} />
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
              <CardTitle>Top products by revenue</CardTitle>
            </CardHeader>
            <CardContent>
              <HorizontalBarChart data={topProducts} currency={currency} />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Units sold</CardTitle>
            <CardDescription>Volume rather than value — useful for stock planning.</CardDescription>
          </CardHeader>
          <CardContent>
            <HorizontalBarChart data={topProducts} valueKey="units" />
          </CardContent>
        </Card>
      </div>
    </VendorShell>
  );
}
