import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Package, Store } from 'lucide-react';

import { listMyOrders } from '@/lib/queries/orders';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Button } from '@/components/ui/button';
import type { OrderStatus } from '@/types/database';

export const metadata: Metadata = { title: 'My orders' };

const FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

interface PageProps {
  searchParams: Promise<{ page?: string; status?: string }>;
}

export default async function MyOrdersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const status = FILTERS.some((f) => f.value === params.status && f.value)
    ? (params.status as OrderStatus)
    : undefined;

  const [{ orders, total, totalPages }, settings] = await Promise.all([
    listMyOrders({ page, status, limit: 10 }),
    getSettings(),
  ]);
  const currency = settings.currency;

  return (
    <>
      <PageHeader
        title="My orders"
        description={`${total} order${total === 1 ? '' : 's'} placed with your account.`}
      />

      <nav aria-label="Filter orders" className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map((filter) => {
          const active = (params.status ?? '') === filter.value;
          return (
            <Link
              key={filter.value || 'all'}
              href={filter.value ? `/account/orders?status=${filter.value}` : '/account/orders'}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      {orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title={status ? `No ${status} orders` : 'No orders yet'}
          description={
            status
              ? 'Try a different filter to see your other orders.'
              : 'When you place an order it will appear here with a live delivery timeline for every shop involved.'
          }
          action={status ? { label: 'Show all orders', href: '/account/orders' } : { label: 'Start shopping', href: '/products' }}
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article key={order.id} className="overflow-hidden rounded-xl border bg-card">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3">
                <div className="min-w-0">
                  <Link href={`/account/orders/${order.id}`} className="font-medium hover:text-primary">
                    {order.order_number}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    Placed {formatDate(order.created_at)} · {order.payment_method === 'cod' ? 'Cash on delivery' : order.payment_method}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge status={order.order_status} />
                  <StatusBadge status={order.payment_status} />
                </div>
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
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Store className="size-3" aria-hidden="true" />
                        {item.shop_name_snapshot} · Qty {item.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm tabular-nums">
                      {formatMoney(Number(item.unit_price) * item.quantity, currency)}
                    </p>
                  </li>
                ))}
                {order.order_items.length > 3 && (
                  <li className="px-4 py-2 text-xs text-muted-foreground">
                    +{order.order_items.length - 3} more item
                    {order.order_items.length - 3 === 1 ? '' : 's'}
                  </li>
                )}
              </ul>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
                <p className="text-sm">
                  <span className="text-muted-foreground">Total </span>
                  <span className="font-display font-semibold tabular-nums">
                    {formatMoney(order.total, currency)}
                  </span>
                </p>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/account/orders/${order.id}`}>View details</Link>
                </Button>
              </footer>
            </article>
          ))}

          <Suspense fallback={null}>
            <Pagination page={page} totalPages={totalPages} className="mt-8" />
          </Suspense>
        </div>
      )}
    </>
  );
}
