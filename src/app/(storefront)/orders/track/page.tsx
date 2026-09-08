import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { Package, Search, Store, Truck } from 'lucide-react';

import { redirect } from 'next/navigation';

import { createPublicClient } from '@/lib/supabase/public';
import { readGuestToken } from '@/lib/orders/guest-session';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDateTime } from '@/lib/utils';
import { StatusBadge } from '@/components/ui/status-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Track your order',
  // Nothing here should ever be indexed: the URL contains an access token.
  robots: { index: false, follow: false, nocache: true },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface GuestOrder {
  found: boolean;
  order_number: string;
  placed_at: string;
  status: string;
  payment_status: string;
  payment_method: string;
  total: number;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  tax: number;
  contact_email: string;
  address: Record<string, string>;
  shops: {
    id: string;
    name: string;
    status: string;
    tracking_number: string | null;
    courier: string | null;
    total: number;
    items: {
      name: string;
      variant: string | null;
      image_url: string | null;
      quantity: number;
      unit_price: number;
      subtotal: number;
    }[];
  }[];
  events: { status: string; message: string; at: string }[];
}

/**
 * Tracking an order bought without an account.
 *
 * The token in the URL is the only credential, which is why this page is
 * `noindex` and why the token is never shown in the page body — a screenshot
 * shared for help should not hand over access.
 */
export default async function TrackOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token: fromUrl } = await searchParams;
  const settings = await getSettings();

  // The token arrives once in the emailed link and is immediately moved out of
  // the URL: Next serialises searchParams into the RSC payload, so leaving it
  // there would put the only credential for this order into the page HTML, the
  // browser history and the Referer header of every link on the page.
  //
  // A page cannot set a cookie, so the storing happens in the sibling route
  // handler and this only redirects. One extra hop, on the first visit only.
  if (fromUrl && UUID.test(fromUrl)) {
    redirect(`/orders/track/claim?token=${encodeURIComponent(fromUrl)}`);
  }

  const token = await readGuestToken();

  if (!token || !UUID.test(token)) {
    return (
      <div className="container max-w-xl py-14">
        <EmptyState
          illustration="parcel"
          title="Use the link from your confirmation email"
          description="Orders placed without an account are tracked by a private link, which we email when the order is placed. It is the only key to the order, so we cannot look one up from an order number alone."
          action={{ label: 'Browse products', href: '/products' }}
          secondaryAction={{ label: 'Sign in instead', href: '/login' }}
        />
      </div>
    );
  }

  const supabase = createPublicClient();
  const { data } = await supabase.rpc('track_guest_order', { p_token: token });
  const order = data as unknown as GuestOrder | null;

  if (!order?.found) {
    return (
      <div className="container max-w-xl py-14">
        <EmptyState
          icon={Search}
          title="That link no longer works"
          description="It may have expired, or the order may have been claimed by an account — if you have since registered with the same email, sign in and it will be in your order history."
          action={{ label: 'Sign in', href: '/login' }}
          secondaryAction={{ label: 'Browse products', href: '/products' }}
        />
      </div>
    );
  }

  const currency = settings.currency;

  return (
    <div className="container max-w-3xl py-10">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">{order.order_number}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Placed {formatDateTime(order.placed_at)} · {order.contact_email}
          </p>
        </div>
        <div className="flex gap-2">
          <StatusBadge status={order.status} />
          <StatusBadge status={order.payment_status} />
        </div>
      </header>

      <div className="space-y-5">
        {order.shops.map((shop) => (
          <Card key={shop.id}>
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Store className="size-4 text-muted-foreground" aria-hidden="true" />
                  {shop.name}
                </CardTitle>
                {shop.tracking_number && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Truck className="size-3.5" />
                    {shop.courier ? `${shop.courier} · ` : ''}
                    <span className="font-mono">{shop.tracking_number}</span>
                  </p>
                )}
              </div>
              <StatusBadge status={shop.status} />
            </CardHeader>

            <CardContent className="p-0">
              <ul className="divide-y border-t">
                {shop.items.map((item, index) => (
                  <li key={`${item.name}-${index}`} className="flex items-center gap-3 px-5 py-3">
                    <span className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                      {item.image_url && (
                        <Image src={item.image_url} alt="" fill sizes="48px" className="object-cover" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-sm font-medium">{item.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {item.variant ? `${item.variant} · ` : ''}
                        {formatMoney(item.unit_price, currency)} × {item.quantity}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums">
                      {formatMoney(item.subtotal, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Progress</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {order.events.map((event, index) => (
                <li key={`${event.at}-${index}`} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                  <div>
                    <p className="text-sm">{event.message}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(event.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <dl className="ml-auto max-w-xs space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(order.subtotal, currency)}</dd>
              </div>
              {Number(order.discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Discount</dt>
                  <dd className="tabular-nums">−{formatMoney(order.discount, currency)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Delivery</dt>
                <dd className="tabular-nums">
                  {Number(order.delivery_fee) === 0 ? 'Free' : formatMoney(order.delivery_fee, currency)}
                </dd>
              </div>
              <div className="flex justify-between border-t pt-1.5 text-base font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatMoney(order.total, currency)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <div className="rounded-xl border bg-muted/40 p-5 text-center">
          <Package className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium">Want this in an account?</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Register with {order.contact_email} and this order — and any other you have placed as a
            guest with that address — moves into your order history automatically.
          </p>
          <Button asChild size="sm" className="mt-3">
            <Link href={`/register?email=${encodeURIComponent(order.contact_email)}`}>
              Create an account
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
