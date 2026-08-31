import Link from 'next/link';
import Image from 'next/image';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ShoppingCart } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { listVendorOrders } from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import type { OrderStatus } from '@/types/database';

export const metadata: Metadata = { title: 'Orders' };

const TABS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'New' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'processing', label: 'Preparing' },
  { value: 'packed', label: 'Packed' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

interface PageProps {
  searchParams: Promise<{ status?: string; page?: string }>;
}

export default async function VendorOrdersPage({ searchParams }: PageProps) {
  const session = await requireVendor('/vendor/orders');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const status = TABS.some((t) => t.value && t.value === params.status)
    ? (params.status as OrderStatus)
    : undefined;

  const [{ orders, total, totalPages }, settings] = await Promise.all([
    listVendorOrders({ shopId: session.shop!.id, status, page, limit: 20 }),
    getSettings(),
  ]);
  const currency = settings.currency;

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Orders"
        description={`${total} order${total === 1 ? '' : 's'} containing your products. You only ever see your own items.`}
      />

      <nav aria-label="Filter orders" className="mb-5 flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const active = (params.status ?? '') === tab.value;
          return (
            <Link
              key={tab.value || 'all'}
              href={tab.value ? `/vendor/orders?status=${tab.value}` : '/vendor/orders'}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {orders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title={status ? `No ${status} orders` : 'No orders yet'}
          description={
            status
              ? 'Try another filter to see the rest of your orders.'
              : 'Once a customer buys one of your products, the order lands here with everything you need to fulfil it.'
          }
          action={status ? { label: 'Show all orders', href: '/vendor/orders' } : { label: 'Add a product', href: '/vendor/products/new' }}
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article key={order.id} className="overflow-hidden rounded-xl border bg-card">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3">
                <div>
                  <Link href={`/vendor/orders/${order.id}`} className="font-medium hover:text-primary">
                    {order.order_items.length} item{order.order_items.length === 1 ? '' : 's'}
                  </Link>
                  <p className="text-xs text-muted-foreground">Received {formatDate(order.created_at)}</p>
                </div>
                <StatusBadge status={order.status} />
              </header>

              <ul className="divide-y">
                {order.order_items.slice(0, 3).map((item) => (
                  <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                      {item.image_url_snapshot && (
                        <Image src={item.image_url_snapshot} alt="" fill sizes="48px" className="object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.product_name_snapshot}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.variant_name_snapshot ? `${item.variant_name_snapshot} · ` : ''}Qty{' '}
                        {item.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm tabular-nums">{formatMoney(item.subtotal, currency)}</p>
                  </li>
                ))}
                {order.order_items.length > 3 && (
                  <li className="px-4 py-2 text-xs text-muted-foreground">
                    +{order.order_items.length - 3} more
                  </li>
                )}
              </ul>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
                <p className="text-sm">
                  <span className="text-muted-foreground">Your total </span>
                  <span className="font-display font-semibold tabular-nums">
                    {formatMoney(order.total, currency)}
                  </span>
                </p>
                <Button asChild size="sm">
                  <Link href={`/vendor/orders/${order.id}`}>Open &amp; fulfil</Link>
                </Button>
              </footer>
            </article>
          ))}

          <Suspense fallback={null}>
            <Pagination page={page} totalPages={totalPages} className="mt-8" />
          </Suspense>
        </div>
      )}
    </VendorShell>
  );
}
