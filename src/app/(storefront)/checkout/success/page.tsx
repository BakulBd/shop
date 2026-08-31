import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CheckCircle2, MapPin, Package, Receipt, Truck, Wallet } from 'lucide-react';

import { getMyOrder } from '@/lib/queries/orders';
import { requireUser } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { StatusBadge } from '@/components/ui/status-badge';

export const metadata: Metadata = {
  title: 'Order confirmed',
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ order?: string }>;
}

export default async function CheckoutSuccessPage({ searchParams }: PageProps) {
  await requireUser();
  const { order: orderId } = await searchParams;
  if (!orderId) notFound();

  const [order, settings] = await Promise.all([getMyOrder(orderId), getSettings()]);
  if (!order) notFound();

  const currency = settings.currency;
  const address = order.shipping_address_snapshot;
  const eta = new Date(
    new Date(order.created_at).getTime() + settings.delivery.estimated_days * 86400000,
  );

  return (
    <div className="container max-w-3xl py-10">
      <div className="text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-success/12">
          <CheckCircle2 className="size-7 text-success" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold sm:text-3xl">Order confirmed</h1>
        <p className="mt-2 text-muted-foreground">
          Thanks — we have sent the details to your notifications, and each shop has been told to
          start preparing.
        </p>
      </div>

      <div className="mt-8 rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Order number</p>
            <p className="font-display text-lg font-bold">{order.order_number}</p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={order.order_status} />
            <StatusBadge status={order.payment_status} />
          </div>
        </div>

        <div className="grid gap-5 p-5 sm:grid-cols-3">
          <div className="flex gap-2.5">
            <Wallet className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Payment</p>
              <p className="text-sm font-medium">
                {order.payment_method === 'cod' ? 'Cash on delivery' : order.payment_method}
              </p>
            </div>
          </div>
          <div className="flex gap-2.5">
            <Truck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Estimated arrival</p>
              <p className="text-sm font-medium">{formatDate(eta)}</p>
            </div>
          </div>
          <div className="flex gap-2.5">
            <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Delivering to</p>
              <p className="text-sm font-medium">{address.full_name}</p>
              <p className="text-xs text-muted-foreground">
                {[address.address_line, address.area, address.city].filter(Boolean).join(', ')}
              </p>
            </div>
          </div>
        </div>

        <Separator />

        <ul className="divide-y">
          {order.order_items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 p-4">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-md border bg-muted">
                {item.image_url_snapshot && (
                  <Image src={item.image_url_snapshot} alt="" fill sizes="56px" className="object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.product_name_snapshot}</p>
                <p className="text-xs text-muted-foreground">
                  {item.shop_name_snapshot}
                  {item.variant_name_snapshot ? ` · ${item.variant_name_snapshot}` : ''} · Qty {item.quantity}
                </p>
              </div>
              <p className="shrink-0 text-sm tabular-nums">{formatMoney(item.subtotal, currency)}</p>
            </li>
          ))}
        </ul>

        <Separator />

        <dl className="space-y-2 p-5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{formatMoney(order.subtotal, currency)}</dd>
          </div>
          {order.discount > 0 && (
            <div className="flex justify-between text-success">
              <dt>Discount {order.coupon_code ? `(${order.coupon_code})` : ''}</dt>
              <dd className="tabular-nums">−{formatMoney(order.discount, currency)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Delivery</dt>
            <dd className="tabular-nums">
              {order.delivery_fee === 0 ? <span className="text-success">Free</span> : formatMoney(order.delivery_fee, currency)}
            </dd>
          </div>
          {order.tax > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Tax</dt>
              <dd className="tabular-nums">{formatMoney(order.tax, currency)}</dd>
            </div>
          )}
          <Separator className="my-2" />
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd className="font-display tabular-nums">{formatMoney(order.total, currency)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg" className="flex-1">
          <Link href={`/account/orders/${order.id}`}>
            <Receipt className="size-4" />
            View order
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="flex-1">
          <Link href="/products">
            <Package className="size-4" />
            Continue shopping
          </Link>
        </Button>
      </div>
    </div>
  );
}
