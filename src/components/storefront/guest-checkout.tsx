'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { toast } from 'sonner';

import { placeGuestOrder } from '@/lib/actions/guest-checkout';
import { clearGuestCart, readGuestCart } from '@/lib/guest-cart';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import type { PaymentMethodOption } from '@/lib/payments/registry';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

/**
 * Checkout without an account.
 *
 * Requiring registration before payment is consistently near the top of every
 * checkout-abandonment study, and it is a strange thing to insist on: this form
 * already collects a name, an address, a phone number and an email. An account
 * is a convenience, not a toll.
 *
 * The basket lives in `localStorage` and holds references only, so the lines
 * shown here are priced by `guest_cart_preview()` and the order is priced again
 * by `place_guest_order()`. A hand-edited basket buys the right things at the
 * right price, or nothing.
 */

interface GuestLine {
  product_id: string;
  variant_id: string | null;
  name: string;
  variant_name: string | null;
  image_url: string | null;
  shop_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  issue: string | null;
}

interface Preview {
  lines: GuestLine[];
  subtotal: number;
  item_count: number;
  delivery_fee: number;
}

const EMPTY: Preview = { lines: [], subtotal: 0, item_count: 0, delivery_fee: 0 };

export function GuestCheckout({
  currency,
  paymentMethods,
  estimatedDays,
}: {
  currency: CurrencyConfig;
  paymentMethods: PaymentMethodOption[];
  estimatedDays: number;
}) {
  const router = useRouter();
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [placing, setPlacing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const available = paymentMethods.filter((m) => m.available);
  const [method, setMethod] = React.useState(available[0]?.id ?? 'cod');

  const [form, setForm] = React.useState({
    email: '',
    fullName: '',
    phone: '',
    address_line: '',
    address_line_2: '',
    area: '',
    city: '',
    postal_code: '',
    country: 'Bangladesh',
  });

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  React.useEffect(() => {
    const items = readGuestCart();
    if (!items.length) {
      setPreview(EMPTY);
      return;
    }

    void (async () => {
      try {
        const response = await fetch('/api/cart/guest', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ items }),
        });
        setPreview(response.ok ? ((await response.json()) as Preview) : EMPTY);
      } catch {
        setPreview(EMPTY);
      }
    })();
  }, []);

  const blocked = preview?.lines.some((line) => line.issue) ?? false;
  const total = preview ? preview.subtotal + preview.delivery_fee : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPlacing(true);
    setError(null);

    const result = await placeGuestOrder({
      items: readGuestCart().map((item) => ({
        product_id: item.product_id,
        variant_id: item.variant_id,
        quantity: item.quantity,
      })),
      email: form.email,
      fullName: form.fullName,
      phone: form.phone,
      address: {
        address_line: form.address_line,
        address_line_2: form.address_line_2 || undefined,
        area: form.area || undefined,
        city: form.city,
        postal_code: form.postal_code || undefined,
        country: form.country,
      },
      paymentMethod: method,
    });

    if (!result.ok) {
      setPlacing(false);
      setError(result.error);
      toast.error(result.error);
      return;
    }

    // The basket has been turned into an order; keeping it would let a refresh
    // buy everything twice.
    clearGuestCart();

    toast.success(`Order ${result.data.order_number} placed`);
    router.push(
      result.data.guest_token
        ? `/orders/track?token=${result.data.guest_token}`
        : `/account/orders/${result.data.order_id}`,
    );
  }

  if (preview === null) {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (preview.lines.length === 0) {
    return (
      <EmptyState
        illustration="basket"
        title="There is nothing to check out"
        description="Your basket is empty. Add something and come back — nothing you chose earlier is lost."
        action={{ label: 'Browse products', href: '/products' }}
      />
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 p-4">
          <p className="text-sm text-muted-foreground">
            Checking out as a guest. Nothing here creates an account.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href="/login?next=/checkout">
              <UserPlus className="size-4" /> Sign in instead
            </Link>
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Where should we send it?</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="g-email">Email</Label>
              <Input
                id="g-email" type="email" required value={form.email} onChange={set('email')}
                autoComplete="email" placeholder="you@example.com" className="mt-1.5"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Your receipt and tracking link go here. It is the only way to follow this order
                without an account, so check it is right.
              </p>
            </div>

            <div>
              <Label htmlFor="g-name">Full name</Label>
              <Input id="g-name" required value={form.fullName} onChange={set('fullName')}
                autoComplete="name" className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="g-phone">Phone</Label>
              <Input id="g-phone" required value={form.phone} onChange={set('phone')}
                autoComplete="tel" inputMode="tel" className="mt-1.5" />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="g-line1">Address</Label>
              <Input id="g-line1" required value={form.address_line} onChange={set('address_line')}
                autoComplete="address-line1" className="mt-1.5" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="g-line2">Apartment, floor (optional)</Label>
              <Input id="g-line2" value={form.address_line_2} onChange={set('address_line_2')}
                autoComplete="address-line2" className="mt-1.5" />
            </div>

            <div>
              <Label htmlFor="g-area">Area (optional)</Label>
              <Input id="g-area" value={form.area} onChange={set('area')} className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="g-city">City</Label>
              <Input id="g-city" required value={form.city} onChange={set('city')}
                autoComplete="address-level2" className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="g-post">Postcode (optional)</Label>
              <Input id="g-post" value={form.postal_code} onChange={set('postal_code')}
                autoComplete="postal-code" className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="g-country">Country</Label>
              <Input id="g-country" required value={form.country} onChange={set('country')}
                autoComplete="country-name" className="mt-1.5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">How would you like to pay?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {paymentMethods.map((option) => (
              <label
                key={option.id}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                  option.available ? 'hover:bg-muted/40' : 'cursor-not-allowed opacity-60'
                } ${method === option.id ? 'border-primary bg-primary-soft/30' : ''}`}
              >
                <input
                  type="radio" name="payment" value={option.id} checked={method === option.id}
                  disabled={!option.available}
                  onChange={() => setMethod(option.id)}
                  className="mt-1 accent-[hsl(var(--primary))]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{option.label}</span>
                  <span className="block text-xs text-muted-foreground">{option.description}</span>
                  {option.unavailableReason && (
                    <span className="mt-0.5 block text-xs text-warning">
                      {option.unavailableReason}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </CardContent>
        </Card>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {preview.item_count} item{preview.item_count === 1 ? '' : 's'}
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            <ul className="space-y-3">
              {preview.lines.map((line) => (
                <li key={`${line.product_id}-${line.variant_id ?? ''}`} className="flex gap-3">
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                    {line.image_url && (
                      <Image src={line.image_url} alt="" fill sizes="48px" className="object-cover" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-sm font-medium">{line.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {line.shop_name} · {formatMoney(line.unit_price, currency)} × {line.quantity}
                    </span>
                    {line.issue && (
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-destructive">
                        <AlertTriangle className="size-3" /> {line.issue}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums">
                    {formatMoney(line.line_total, currency)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="space-y-1.5 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(preview.subtotal, currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Delivery</dt>
                <dd className="tabular-nums">
                  {preview.delivery_fee === 0 ? (
                    <span className="text-success">Free</span>
                  ) : (
                    formatMoney(preview.delivery_fee, currency)
                  )}
                </dd>
              </div>
              <div className="flex justify-between border-t pt-1.5 text-base font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatMoney(total, currency)}</dd>
              </div>
            </dl>

            {error && (
              <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={placing || blocked}>
              {placing && <Loader2 className="size-4 animate-spin" />}
              <Lock className="size-4" />
              Place order
            </Button>

            {blocked && (
              <p className="text-xs text-destructive">
                Fix the flagged item in your basket before ordering.
              </p>
            )}

            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Every price is recalculated on our server when you press this. Most orders arrive
              within about {estimatedDays} days.
            </p>
          </CardContent>
        </Card>
      </aside>
    </form>
  );
}
