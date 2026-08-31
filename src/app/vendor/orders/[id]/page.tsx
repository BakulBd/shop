import Image from 'next/image';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { MapPin, Phone, Printer, Receipt, Truck, User } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { getVendorOrder } from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDateTime } from '@/lib/utils';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { FulfillmentActions } from '@/components/dashboard/fulfillment-actions';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { StatusBadge } from '@/components/ui/status-badge';

export const metadata: Metadata = { title: 'Order' };

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function VendorOrderPage({ params }: PageProps) {
  const { id } = await params;
  const session = await requireVendor(`/vendor/orders/${id}`);

  // get_vendor_order() enforces ownership itself and returns only this shop's
  // slice: no cross-shop items, no platform-level totals.
  const [order, settings] = await Promise.all([getVendorOrder(id), getSettings()]);
  if (!order) notFound();

  const currency = settings.currency;
  const address = order.shipping_address;

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title={order.order_number}
        description={`Received ${formatDateTime(order.placed_at)}`}
        backHref="/vendor/orders"
        actions={<StatusBadge status={order.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Items to fulfil</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y border-t">
                {order.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-md border bg-muted">
                      {item.image_url && (
                        <Image src={item.image_url} alt="" fill sizes="56px" className="object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{item.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.variant ? `${item.variant} · ` : ''}
                        {item.sku ? (
                          <span className="font-mono">{item.sku}</span>
                        ) : (
                          'No SKU'
                        )}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-medium tabular-nums">× {item.quantity}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatMoney(item.subtotal, currency)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <dl className="space-y-2 border-t p-5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums">{formatMoney(order.subtotal, currency)}</dd>
                </div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-success">
                    <dt>Discount share</dt>
                    <dd className="tabular-nums">−{formatMoney(order.discount, currency)}</dd>
                  </div>
                )}
                <Separator className="my-1" />
                <div className="flex justify-between font-semibold">
                  <dt>Your payout basis</dt>
                  <dd className="font-display tabular-nums">{formatMoney(order.total, currency)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="size-4" /> Update fulfilment
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FulfillmentActions
                orderShopId={order.order_shop_id}
                status={order.status}
                trackingNumber={order.tracking_number}
                courier={order.courier}
              />
              {order.tracking_number && (
                <p className="mt-4 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Truck className="size-3.5" />
                  {order.courier ? `${order.courier} · ` : ''}
                  <span className="font-mono">{order.tracking_number}</span>
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="size-4" /> Customer
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              <p className="font-medium">{order.customer_name ?? 'Customer'}</p>
              {order.customer_phone && (
                <a
                  href={`tel:${order.customer_phone.replace(/\s/g, '')}`}
                  className="mt-1 flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <Phone className="size-3.5" /> {order.customer_phone}
                </a>
              )}
              <p className="mt-3 text-xs uppercase tracking-wide text-muted-foreground">
                Delivery address
              </p>
              <p className="mt-1 flex items-start gap-1.5 text-muted-foreground">
                <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {[
                    address.address_line,
                    address.address_line_2,
                    address.area,
                    address.city,
                    address.postal_code,
                    address.country,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </p>
              {order.notes && (
                <>
                  <Separator className="my-3" />
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    Delivery note
                  </p>
                  <p className="mt-1 text-muted-foreground">{order.notes}</p>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="size-4" /> Payment
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Method</span>
                <span className="font-medium">
                  {order.payment_method === 'cod' ? 'Cash on delivery' : order.payment_method}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <StatusBadge status={order.payment_status} />
              </div>
              {order.payment_method === 'cod' && order.payment_status === 'pending' && (
                <p className="rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground">
                  Collect {formatMoney(order.total, currency)} on delivery. The order settles as paid
                  automatically once every shop in it has delivered.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="print:hidden">
            <CardContent className="pt-6">
              <p className="text-sm text-muted-foreground">
                Tip: use your browser&rsquo;s print dialog to produce a packing slip from this page.
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Printer className="size-3.5" /> Ctrl/Cmd + P
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </VendorShell>
  );
}
