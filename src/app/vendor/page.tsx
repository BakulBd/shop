import Link from 'next/link';
import {
  AlertTriangle, ArrowRight, Boxes, Package, Plus, ShoppingCart, Star, TrendingUp, Wallet,
} from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import {
  getLowStockProducts, getVendorSalesSeries, getVendorStats, getVendorTopProducts, listVendorOrders,
} from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/stat-card';
import { RevenueChart, HorizontalBarChart } from '@/components/dashboard/charts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Badge } from '@/components/ui/badge';

export default async function VendorDashboardPage() {
  const session = await requireVendor('/vendor');
  const shop = session.shop!;

  const to = new Date();
  const from = new Date(Date.now() - 30 * 86400000);

  const [stats, series, topProducts, lowStock, recentOrders, settings] = await Promise.all([
    getVendorStats(from, to),
    getVendorSalesSeries(from, to),
    getVendorTopProducts(from, to, 6),
    getLowStockProducts(shop.id, 5),
    listVendorOrders({ shopId: shop.id, limit: 5 }),
    getSettings(),
  ]);

  const currency = settings.currency;

  return (
    <VendorShell
      shopName={shop.name}
      shopStatus={shop.status}
      pendingOrders={stats?.pending_orders}
      lowStock={stats?.low_stock}
    >
      <PageHeader
        title="Dashboard"
        description="Your last 30 days at a glance."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/shops/${shop.slug}`}>View my shop</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/vendor/products/new">
                <Plus className="size-4" /> Add product
              </Link>
            </Button>
          </>
        }
      />

      {shop.status !== 'active' && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="font-medium">Your shop is {shop.status}</p>
            <p className="mt-0.5 text-muted-foreground">
              Products are hidden from the storefront and cannot be purchased until an administrator
              reactivates the shop.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Revenue (30d)"
          value={formatMoney(stats?.revenue ?? 0, currency)}
          icon={Wallet}
          tone="success"
          hint={`${formatMoney(stats?.lifetime_revenue ?? 0, currency)} all time`}
        />
        <StatCard
          label="Orders (30d)"
          value={stats?.orders ?? 0}
          icon={ShoppingCart}
          href="/vendor/orders"
          hint={stats?.pending_orders ? `${stats.pending_orders} need action` : 'Nothing waiting'}
        />
        <StatCard
          label="Units sold"
          value={stats?.units_sold ?? 0}
          icon={TrendingUp}
          hint={`Avg order ${formatMoney(stats?.average_order_value ?? 0, currency)}`}
        />
        <StatCard
          label="Shop rating"
          value={stats?.rating ? Number(stats.rating).toFixed(1) : '—'}
          icon={Star}
          href="/vendor/reviews"
          hint={`${stats?.rating_count ?? 0} review${stats?.rating_count === 1 ? '' : 's'}`}
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active products" value={stats?.active_products ?? 0} icon={Package} href="/vendor/products" />
        <StatCard label="Drafts" value={stats?.draft_products ?? 0} icon={Package} href="/vendor/products?status=draft" />
        <StatCard
          label="Low stock"
          value={stats?.low_stock ?? 0}
          icon={Boxes}
          href="/vendor/inventory"
          tone={stats?.low_stock ? 'warning' : 'default'}
        />
        <StatCard
          label="Out of stock"
          value={stats?.out_of_stock ?? 0}
          icon={AlertTriangle}
          href="/vendor/inventory"
          tone={stats?.out_of_stock ? 'destructive' : 'default'}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Revenue over time</CardTitle>
          </CardHeader>
          <CardContent>
            <RevenueChart data={series} currency={currency} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Best sellers</CardTitle>
          </CardHeader>
          <CardContent>
            <HorizontalBarChart data={topProducts} currency={currency} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Recent orders</CardTitle>
            <Link href="/vendor/orders" className="text-sm font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {recentOrders.orders.length === 0 ? (
              <EmptyState
                compact
                icon={ShoppingCart}
                title="No orders yet"
                description="When a customer buys one of your products, it appears here for you to fulfil."
                action={{ label: 'Add a product', href: '/vendor/products/new' }}
              />
            ) : (
              <ul className="divide-y">
                {recentOrders.orders.map((order) => (
                  <li key={order.id}>
                    <Link
                      href={`/vendor/orders/${order.id}`}
                      className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {order.order_items[0]?.product_name_snapshot ?? 'Order'}
                          {order.order_items.length > 1 && (
                            <span className="text-muted-foreground">
                              {' '}+{order.order_items.length - 1} more
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">{formatDate(order.created_at)}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums">
                          {formatMoney(order.total, currency)}
                        </p>
                        <StatusBadge status={order.status} className="mt-1" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Needs restocking</CardTitle>
            <Link href="/vendor/inventory" className="text-sm font-medium text-primary hover:underline">
              Inventory
            </Link>
          </CardHeader>
          <CardContent>
            {lowStock.length === 0 ? (
              <EmptyState
                compact
                icon={Boxes}
                title="Stock levels look healthy"
                description="Nothing is below its low-stock threshold right now."
              />
            ) : (
              <ul className="divide-y">
                {lowStock.map((product) => (
                  <li key={product.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/vendor/products/${product.id}/edit`}
                        className="truncate text-sm font-medium hover:text-primary"
                      >
                        {product.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Threshold {product.low_stock_threshold}
                      </p>
                    </div>
                    <Badge variant={product.stock_quantity === 0 ? 'destructive' : 'warning'}>
                      {product.stock_quantity} left
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 rounded-xl border border-dashed p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Grow your shop</p>
            <p className="text-sm text-muted-foreground">
              Shops with photos on every product and at least one coupon convert noticeably better.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/vendor/coupons">
                Create a coupon
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/vendor/shop">Edit shop profile</Link>
            </Button>
          </div>
        </div>
      </div>
    </VendorShell>
  );
}
