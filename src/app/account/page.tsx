import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight, Bell, Heart, Package, Receipt, ShoppingBag, Star, Store, Wallet,
} from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { getAccountOverview, getReviewableItems, listMyOrders } from '@/lib/queries/orders';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/stat-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';

export default async function AccountOverviewPage() {
  const [session, overview, { orders }, reviewable, settings] = await Promise.all([
    getSession(),
    getAccountOverview(),
    listMyOrders({ limit: 4 }),
    getReviewableItems(),
    getSettings(),
  ]);

  const currency = settings.currency;
  const firstName = session.profile?.full_name?.split(' ')[0];

  return (
    <>
      <PageHeader
        title={firstName ? `Hello, ${firstName}` : 'Your account'}
        description="Everything you have ordered, saved and been notified about."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/products">
              <ShoppingBag className="size-4" /> Keep shopping
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Orders placed"
          value={overview?.orders ?? 0}
          icon={Package}
          href="/account/orders"
          hint={overview?.activeOrders ? `${overview.activeOrders} in progress` : 'All complete'}
        />
        <StatCard
          label="Total spent"
          value={formatMoney(overview?.totalSpent ?? 0, currency)}
          icon={Wallet}
          tone="success"
        />
        <StatCard label="Saved items" value={overview?.wishlist ?? 0} icon={Heart} href="/wishlist" />
        <StatCard
          label="Unread notifications"
          value={overview?.unread ?? 0}
          icon={Bell}
          href="/account/notifications"
          tone={overview?.unread ? 'warning' : 'default'}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Recent orders</CardTitle>
            <Link href="/account/orders" className="text-sm font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <EmptyState
                compact
                icon={Receipt}
                title="No orders yet"
                description="When you place your first order it will show up here with live delivery status."
                action={{ label: 'Browse products', href: '/products' }}
              />
            ) : (
              <ul className="divide-y">
                {orders.map((order) => (
                  <li key={order.id}>
                    <Link
                      href={`/account/orders/${order.id}`}
                      className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="flex -space-x-2">
                        {order.order_items.slice(0, 3).map((item) => (
                          <div
                            key={item.id}
                            className="relative size-10 overflow-hidden rounded-md border-2 border-card bg-muted"
                          >
                            {item.image_url_snapshot && (
                              <Image src={item.image_url_snapshot} alt="" fill sizes="40px" className="object-cover" />
                            )}
                          </div>
                        ))}
                        {order.order_items.length > 3 && (
                          <div className="flex size-10 items-center justify-center rounded-md border-2 border-card bg-muted text-xs font-medium">
                            +{order.order_items.length - 3}
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{order.order_number}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(order.created_at)} · {order.order_items.length} item
                          {order.order_items.length === 1 ? '' : 's'}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums">
                          {formatMoney(order.total, currency)}
                        </p>
                        <StatusBadge status={order.order_status} className="mt-1" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {reviewable.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Star className="size-4 text-accent" /> Review your purchases
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-sm text-muted-foreground">
                  {reviewable.length} delivered item{reviewable.length === 1 ? '' : 's'} waiting for
                  your rating.
                </p>
                <Button asChild size="sm" variant="outline" className="w-full">
                  <Link href="/account/reviews">
                    Write a review
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {session.profile?.role === 'customer' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Store className="size-4 text-primary" /> Sell on {settings.site.name}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-sm text-muted-foreground">
                  Turn your account into a shop. Apply once, get reviewed by our team, then list
                  products with no monthly fee.
                </p>
                <Button asChild size="sm" className="w-full">
                  <Link href="/vendor/apply">
                    Apply to sell
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
