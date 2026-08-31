import Link from 'next/link';
import type { Metadata } from 'next';
import { Clock, PackageCheck, RotateCcw, Truck } from 'lucide-react';

import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { siteConfig } from '@/lib/config/site';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Delivery & returns',
  description: `Delivery fees, timings and the cancellation policy on ${siteConfig.name}.`,
  alternates: { canonical: '/help/shipping' },
};

export const revalidate = 3600;

export default async function ShippingPage() {
  const settings = await getSettings();
  const money = (value: number) => formatMoney(value, settings.currency);

  const stages = [
    { status: 'Pending', copy: 'We have your order and the shop has been notified.' },
    { status: 'Confirmed', copy: 'The shop has accepted it and reserved your items.' },
    { status: 'Processing', copy: 'They are preparing your items.' },
    { status: 'Packed', copy: 'Boxed and waiting for the courier. Cancellation closes here.' },
    { status: 'Shipped', copy: 'On its way. A tracking number appears if the shop provides one.' },
    { status: 'Delivered', copy: 'Received. Cash-on-delivery orders settle at this point.' },
  ];

  return (
    <div className="container max-w-3xl py-10">
      <h1 className="font-display text-3xl font-bold">Delivery &amp; returns</h1>
      <p className="mt-2 text-muted-foreground">
        Every shop ships its own items, so a multi-shop order can arrive in more than one parcel.
        You still track it all in one place.
      </p>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          { icon: Truck, label: 'Base delivery fee', value: money(settings.delivery.flat_fee) },
          {
            icon: PackageCheck,
            label: 'Free delivery over',
            value: settings.delivery.free_over > 0 ? money(settings.delivery.free_over) : 'Not offered',
          },
          { icon: Clock, label: 'Typical arrival', value: `${settings.delivery.estimated_days} days` },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="rounded-xl border bg-card p-4">
            <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className="font-display text-lg font-bold">{value}</p>
          </div>
        ))}
      </section>

      {settings.delivery.per_shop_fee > 0 && (
        <p className="mt-4 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          Orders that include more than one shop add {money(settings.delivery.per_shop_fee)} for each
          extra shop, because each one ships separately.
        </p>
      )}

      <h2 className="mt-10 font-display text-xl font-bold">Order stages</h2>
      <ol className="mt-4 space-y-3">
        {stages.map((stage, i) => (
          <li key={stage.status} className="flex gap-3 rounded-lg border p-4">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
              {i + 1}
            </span>
            <div>
              <p className="font-medium">{stage.status}</p>
              <p className="text-sm text-muted-foreground">{stage.copy}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-10 font-display text-xl font-bold">Cancellations</h2>
      <div className="mt-3 rounded-xl border bg-card p-5">
        <RotateCcw className="size-5 text-primary" aria-hidden="true" />
        <p className="mt-2 text-sm">
          You can cancel free of charge while your order is{' '}
          <strong>{settings.orders.cancel_window_statuses.join(' or ')}</strong>. Cancelling returns
          the stock to sale immediately, releases any coupon you used, and notifies every shop in the
          order.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          After that point the shop has already packed your items, so cancellation moves offline —
          contact us and we will work it out with the vendor.
        </p>
        <Button asChild size="sm" className="mt-4">
          <Link href="/account/orders">Go to my orders</Link>
        </Button>
      </div>

      <h2 className="mt-10 font-display text-xl font-bold">Returns</h2>
      <p className="mt-3 text-muted-foreground">
        If something arrives damaged or is not what was described, open the order and report the
        problem. A vendor can mark items as returned, which puts the stock back and starts a refund
        where one applies. Return policies vary by shop and are shown on each shop&rsquo;s page.
      </p>
    </div>
  );
}
