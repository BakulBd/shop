import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { MapPin, Phone, Receipt, Store, Truck } from 'lucide-react';

import { getMyOrder } from '@/lib/queries/orders';
import { getReturnable } from '@/lib/queries/returns';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate, formatDateTime } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { OrderTimeline } from '@/components/dashboard/order-timeline';
import { CancelOrderButton } from '@/components/dashboard/cancel-order-button';
import { ReorderButton } from '@/components/dashboard/reorder-button';
import { RequestReturnDialog } from '@/components/returns/request-return-dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { StatusBadge } from '@/components/ui/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Order details' };

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function OrderDetailPage({ params }: PageProps) {
  const { id } = await params;
  const [order, settings] = await Promise.all([getMyOrder(id), getSettings()]);
  if (!order) notFound();

  const currency = settings.currency;
  const address = order.shipping_address_snapshot;
  const canCancel = settings.orders.cancel_window_statuses.includes(order.order_status);

  const itemsByShop = new Map<string, typeof order.order_items>();
  for (const item of order.order_items) {
    itemsByShop.set(item.order_shop_id, [...(itemsByShop.get(item.order_shop_id) ?? []), item]);
  }

  // Returns are settled per shop, so eligibility is asked per sub-order. The
  // database owns the rules — window, status, what is already being returned —
  // so this page never re-implements them.
  const returnableByShop = new Map(
    await Promise.all(
      order.order_shops
        .filter((sub) => sub.status === 'delivered')
        .map(async (sub) => [sub.id, await getReturnable(sub.id)] as const),
    ),
  );

  return (
    <>
      <PageHeader
        title={order.order_number}
        description={`Placed ${formatDateTime(order.created_at)}`}
        backHref="/account/orders"
        actions={
          <>
            <StatusBadge status={order.order_status} />
            <StatusBadge status={order.payment_status} />
            <ReorderButton orderId={order.id} />
            <Button asChild variant="outline" size="sm">
              <Link href={`/account/orders/${order.id}/invoice`}>
                <Receipt className="size-4" /> Invoice
              </Link>
            </Button>
            {canCancel && <CancelOrderButton orderId={order.id} orderNumber={order.order_number} />}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {/* One card per shop — each fulfils independently. */}
          {order.order_shops.map((sub) => {
            const items = itemsByShop.get(sub.id) ?? [];
            const returnable = returnableByShop.get(sub.id) ?? null;
            return (
              <Card key={sub.id}>
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2">
                      <Store className="size-4 text-muted-foreground" aria-hidden="true" />
                      <Link href={`/shops/${sub.shop.slug}`} className="truncate hover:text-primary">
                        {sub.shop.name}
                      </Link>
                    </CardTitle>
                    {sub.tracking_number && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Truck className="size-3.5" />
                        {sub.courier ? `${sub.courier} · ` : ''}
                        <span className="font-mono">{sub.tracking_number}</span>
                      </p>
                    )}
                  </div>
                  <StatusBadge status={sub.status} />
                </CardHeader>

                <CardContent className="p-0">
                  <ul className="divide-y border-t">
                    {items.map((item) => (
                      <li key={item.id} className="flex items-center gap-3 px-5 py-3">
                        <div className="relative size-14 shrink-0 overflow-hidden rounded-md border bg-muted">
                          {item.image_url_snapshot && (
                            <Image src={item.image_url_snapshot} alt="" fill sizes="56px" className="object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          {item.product ? (
                            <Link
                              href={`/products/${item.product.slug}`}
                              className="line-clamp-2 text-sm font-medium hover:text-primary"
                            >
                              {item.product_name_snapshot}
                            </Link>
                          ) : (
                            <p className="line-clamp-2 text-sm font-medium">{item.product_name_snapshot}</p>
                          )}
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {item.variant_name_snapshot ? `${item.variant_name_snapshot} · ` : ''}
                            {item.sku_snapshot ? `${item.sku_snapshot} · ` : ''}
                            {formatMoney(item.unit_price, currency)} × {item.quantity}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-medium tabular-nums">
                          {formatMoney(item.subtotal, currency)}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-sm">
                    <span className="text-muted-foreground">Shop subtotal</span>
                    <span className="font-medium tabular-nums">{formatMoney(sub.total, currency)}</span>
                  </div>

                  {returnable && (
                    <div className="border-t px-5 py-3">
                      <RequestReturnDialog
                        orderShopId={sub.id}
                        shopName={sub.shop.name}
                        returnable={returnable}
                        currency={currency}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}

          <Card>
            <CardHeader>
              <CardTitle>Order timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <OrderTimeline events={order.order_events} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="size-4" /> Payment summary
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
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
                    {order.delivery_fee === 0 ? (
                      <span className="text-success">Free</span>
                    ) : (
                      formatMoney(order.delivery_fee, currency)
                    )}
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

              <div className="mt-4 flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
                <span className="text-muted-foreground">
                  {order.payment_method === 'cod' ? 'Cash on delivery' : order.payment_method}
                </span>
                <StatusBadge status={order.payment_status} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4" /> Delivery address
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <p className="font-medium">{address.full_name}</p>
              <p className="mt-1 text-muted-foreground">
                {[address.address_line, address.address_line_2, address.area, address.city, address.postal_code, address.country]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-muted-foreground">
                <Phone className="size-3.5" /> {address.phone}
              </p>
              {order.notes && (
                <>
                  <Separator className="my-3" />
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Delivery note
                  </p>
                  <p className="mt-1 text-muted-foreground">{order.notes}</p>
                </>
              )}
              {order.cancelled_reason && (
                <>
                  <Separator className="my-3" />
                  <Badge variant="destructive">Cancelled</Badge>
                  <p className="mt-1.5 text-muted-foreground">{order.cancelled_reason}</p>
                  {order.cancelled_at && (
                    <p className="text-xs text-muted-foreground">{formatDate(order.cancelled_at)}</p>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
