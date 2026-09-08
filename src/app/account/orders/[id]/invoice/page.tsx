import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { requireUser } from '@/lib/auth/session';
import { getMyOrder } from '@/lib/queries/orders';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { siteConfig } from '@/lib/config/site';
import { Logomark } from '@/components/graphics/logo';
import { PrintButton } from '@/components/dashboard/print-button';

export const metadata: Metadata = {
  title: 'Invoice',
  robots: { index: false, follow: false },
};

/**
 * A printable invoice.
 *
 * Rendered as a page rather than generated as a PDF on the server. Every
 * browser prints to PDF, and a page can be read on a phone, translated, and
 * selected from — none of which a server-rendered PDF offers. Adding a PDF
 * library would mean a heavy dependency, a font-embedding problem and a second
 * layout to keep in step with this one.
 *
 * The figures come from the order's own immutable snapshots, so an invoice
 * printed a year later shows what was actually charged rather than today's
 * catalogue prices.
 */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/account/orders/${id}/invoice`);

  const [order, settings] = await Promise.all([getMyOrder(id), getSettings()]);
  if (!order) notFound();

  const currency = settings.currency;
  const address = order.shipping_address_snapshot;

  const itemsByShop = new Map<string, typeof order.order_items>();
  for (const item of order.order_items) {
    itemsByShop.set(item.order_shop_id, [...(itemsByShop.get(item.order_shop_id) ?? []), item]);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 print:max-w-none print:px-0 print:py-0">
      {/* Screen-only controls; `print:hidden` keeps them off the paper. */}
      <div className="mb-6 flex items-center justify-between gap-3 print:hidden">
        <a href={`/account/orders/${id}`} className="text-sm text-muted-foreground hover:text-foreground">
          ← Back to the order
        </a>
        <PrintButton />
      </div>

      <article className="rounded-xl border bg-card p-8 print:rounded-none print:border-0 print:bg-white print:p-0 print:text-black">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b pb-6">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-primary p-2 text-primary-foreground print:bg-black">
              <Logomark />
            </span>
            <div>
              <p className="font-display text-lg font-bold">{settings.site.name}</p>
              <p className="text-xs text-muted-foreground print:text-neutral-600">
                {siteConfig.url.replace(/^https?:\/\//, '')}
                {settings.site.contact_email ? ` · ${settings.site.contact_email}` : ''}
              </p>
            </div>
          </div>

          <div className="text-right">
            <h1 className="font-display text-xl font-bold">Invoice</h1>
            <p className="mt-0.5 font-mono text-sm">{order.order_number}</p>
            <p className="text-xs text-muted-foreground print:text-neutral-600">
              {formatDate(order.created_at)}
            </p>
          </div>
        </header>

        <section className="grid gap-6 py-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground print:text-neutral-600">
              Billed to
            </h2>
            <address className="mt-2 text-sm not-italic leading-relaxed">
              <span className="font-medium">{address.full_name}</span>
              <br />
              {address.address_line}
              {address.address_line_2 && (
                <>
                  <br />
                  {address.address_line_2}
                </>
              )}
              <br />
              {[address.area, address.city, address.postal_code].filter(Boolean).join(', ')}
              <br />
              {address.country}
              {address.phone && (
                <>
                  <br />
                  {address.phone}
                </>
              )}
            </address>
          </div>

          <div className="sm:text-right">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground print:text-neutral-600">
              Payment
            </h2>
            <dl className="mt-2 space-y-0.5 text-sm">
              <div className="flex justify-between sm:justify-end sm:gap-6">
                <dt className="text-muted-foreground print:text-neutral-600">Method</dt>
                <dd className="font-medium capitalize">
                  {order.payment_method === 'cod' ? 'Cash on delivery' : order.payment_method}
                </dd>
              </div>
              <div className="flex justify-between sm:justify-end sm:gap-6">
                <dt className="text-muted-foreground print:text-neutral-600">Status</dt>
                <dd className="font-medium capitalize">{order.payment_status.replace(/_/g, ' ')}</dd>
              </div>
              <div className="flex justify-between sm:justify-end sm:gap-6">
                <dt className="text-muted-foreground print:text-neutral-600">Order status</dt>
                <dd className="font-medium capitalize">{order.order_status}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* One block per shop: on a marketplace the customer bought from several
            independent sellers, and an invoice that hides that is misleading. */}
        {order.order_shops.map((sub) => {
          const items = itemsByShop.get(sub.id) ?? [];
          return (
            <section key={sub.id} className="mb-5 break-inside-avoid">
              <h2 className="mb-2 text-sm font-semibold">{sub.shop.name}</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y text-left text-xs uppercase tracking-wide text-muted-foreground print:text-neutral-600">
                    <th scope="col" className="py-2 font-medium">Item</th>
                    <th scope="col" className="w-16 py-2 text-right font-medium">Qty</th>
                    <th scope="col" className="w-24 py-2 text-right font-medium">Price</th>
                    <th scope="col" className="w-28 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3">
                        {item.product_name_snapshot}
                        {item.variant_name_snapshot && (
                          <span className="block text-xs text-muted-foreground print:text-neutral-600">
                            {item.variant_name_snapshot}
                          </span>
                        )}
                        {item.sku_snapshot && (
                          <span className="block font-mono text-[11px] text-muted-foreground print:text-neutral-600">
                            {item.sku_snapshot}
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right tabular-nums">{item.quantity}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatMoney(item.unit_price, currency)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {formatMoney(item.subtotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}

        <section className="ml-auto mt-6 max-w-xs break-inside-avoid border-t pt-4">
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground print:text-neutral-600">Subtotal</dt>
              <dd className="tabular-nums">{formatMoney(order.subtotal, currency)}</dd>
            </div>
            {Number(order.discount) > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground print:text-neutral-600">
                  Discount{order.coupon_code ? ` (${order.coupon_code})` : ''}
                </dt>
                <dd className="tabular-nums">−{formatMoney(order.discount, currency)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground print:text-neutral-600">Delivery</dt>
              <dd className="tabular-nums">
                {Number(order.delivery_fee) === 0 ? 'Free' : formatMoney(order.delivery_fee, currency)}
              </dd>
            </div>
            {Number(order.tax) > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground print:text-neutral-600">
                  Tax{settings.tax.rate ? ` (${settings.tax.rate}%)` : ''}
                </dt>
                <dd className="tabular-nums">{formatMoney(order.tax, currency)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t pt-2 text-base font-bold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatMoney(order.total, currency)}</dd>
            </div>
          </dl>
        </section>

        <footer className="mt-8 border-t pt-4 text-xs leading-relaxed text-muted-foreground print:text-neutral-600">
          <p>
            {order.payment_status === 'paid'
              ? 'Paid in full. Thank you.'
              : order.payment_method === 'cod'
                ? 'Payable to the courier on delivery.'
                : 'Awaiting payment.'}
          </p>
          <p className="mt-1">
            Prices are in {currency.code}. Every item is sold by the shop named above it;{' '}
            {settings.site.name} operates the marketplace.
          </p>
        </footer>
      </article>
    </div>
  );
}
