'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertTriangle, ArrowRight, ImageOff, Lock, Minus, Plus, ShoppingBag, Store, Trash2, Truck,
} from 'lucide-react';

import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import {
  GUEST_CART_EVENT, readGuestCart, removeFromGuestCart, setGuestCartQuantity,
} from '@/lib/guest-cart';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

interface GuestLine {
  id: string;
  product_id: string;
  variant_id: string | null;
  name: string;
  slug: string;
  variant_name: string | null;
  image_url: string | null;
  shop_id: string;
  shop_name: string;
  shop_slug: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  stock_quantity: number;
  track_inventory: boolean;
  allow_backorder: boolean;
  issue: string | null;
}

interface Preview {
  lines: GuestLine[];
  subtotal: number;
  item_count: number;
  delivery_fee: number;
}

/**
 * Cart for a signed-out visitor.
 *
 * The browser holds only product references; every figure shown here is priced
 * by `guest_cart_preview()` against the live catalogue. Nothing about this view
 * trusts localStorage beyond "which products was I looking at".
 */
export function GuestCartView({
  currency,
  freeOver,
}: {
  currency: CurrencyConfig;
  freeOver: number;
}) {
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [removing, setRemoving] = React.useState<GuestLine | null>(null);

  const load = React.useCallback(async () => {
    const items = readGuestCart();
    if (!items.length) {
      setPreview({ lines: [], subtotal: 0, item_count: 0, delivery_fee: 0 });
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/cart/guest', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({
            product_id: i.product_id,
            variant_id: i.variant_id,
            quantity: i.quantity,
          })),
        }),
      });
      setPreview((await res.json()) as Preview);
    } catch {
      setPreview({ lines: [], subtotal: 0, item_count: 0, delivery_fee: 0 });
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener(GUEST_CART_EVENT, onChange);
    return () => window.removeEventListener(GUEST_CART_EVENT, onChange);
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!preview || preview.lines.length === 0) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="Your cart is empty"
        description="Browse the marketplace and add something you like — you can buy from several shops in one order, and your cart is kept even if you close the tab."
        action={{ label: 'Start shopping', href: '/products' }}
        secondaryAction={{ label: 'View categories', href: '/categories' }}
      />
    );
  }

  // Group by shop, exactly as the signed-in cart does.
  const groups = new Map<string, { name: string; slug: string; lines: GuestLine[]; subtotal: number }>();
  for (const line of preview.lines) {
    const group = groups.get(line.shop_id) ?? {
      name: line.shop_name,
      slug: line.shop_slug,
      lines: [],
      subtotal: 0,
    };
    group.lines.push(line);
    group.subtotal = Number((group.subtotal + line.line_total).toFixed(2));
    groups.set(line.shop_id, group);
  }

  const hasIssues = preview.lines.some((l) => l.issue);
  const remainingForFree = freeOver > 0 ? Math.max(freeOver - preview.subtotal, 0) : 0;
  const total = preview.subtotal + preview.delivery_fee;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="min-w-0">
        <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary-soft/50 p-3.5 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p>
            Your cart is saved in this browser.{' '}
            <Link href="/login?next=%2Fcart" className="font-medium text-primary hover:underline">
              Sign in
            </Link>{' '}
            to keep it across devices — everything here moves over automatically.
          </p>
        </div>

        {hasIssues && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/8 p-3.5 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>Some items need attention before you can check out.</p>
          </div>
        )}

        <div className="space-y-5">
          {[...groups.entries()].map(([shopId, group]) => (
            <section key={shopId} className="rounded-xl border bg-card">
              <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
                <Link
                  href={`/shops/${group.slug}`}
                  className="flex items-center gap-2 text-sm font-semibold hover:text-primary"
                >
                  <Store className="size-4 text-muted-foreground" aria-hidden="true" />
                  {group.name}
                </Link>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {formatMoney(group.subtotal, currency)}
                </span>
              </header>

              <ul className="divide-y px-4">
                {group.lines.map((line) => {
                  const maxQuantity =
                    line.track_inventory && !line.allow_backorder
                      ? Math.max(line.stock_quantity, 1)
                      : 999;
                  return (
                    <li key={line.id} className="flex gap-3 py-4 sm:gap-4">
                      <Link
                        href={`/products/${line.slug}`}
                        className="relative size-20 shrink-0 overflow-hidden rounded-lg border bg-muted sm:size-24"
                      >
                        {line.image_url ? (
                          <Image src={line.image_url} alt="" fill sizes="96px" className="object-cover" />
                        ) : (
                          <span className="flex size-full items-center justify-center">
                            <ImageOff className="size-5 text-muted-foreground/40" aria-hidden="true" />
                          </span>
                        )}
                      </Link>

                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <Link
                              href={`/products/${line.slug}`}
                              className="line-clamp-2 text-sm font-medium hover:text-primary"
                            >
                              {line.name}
                            </Link>
                            {line.variant_name && (
                              <p className="mt-0.5 text-xs text-muted-foreground">{line.variant_name}</p>
                            )}
                            <p className="mt-1 text-sm text-muted-foreground">
                              {formatMoney(line.unit_price, currency)} each
                            </p>
                          </div>
                          <p className="shrink-0 font-display text-sm font-semibold tabular-nums">
                            {formatMoney(line.line_total, currency)}
                          </p>
                        </div>

                        {line.issue && (
                          <p className="mt-2 flex items-start gap-1.5 text-xs text-destructive">
                            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                            {line.issue}
                          </p>
                        )}

                        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                          <div className="inline-flex items-center rounded-lg border">
                            <button
                              type="button"
                              onClick={() =>
                                setGuestCartQuantity(line.product_id, line.variant_id, line.quantity - 1)
                              }
                              disabled={line.quantity <= 1}
                              className="rounded-l-lg p-2 transition-colors hover:bg-muted disabled:opacity-40"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="size-3" />
                            </button>
                            <span className="w-9 border-x py-1.5 text-center text-sm font-medium tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setGuestCartQuantity(line.product_id, line.variant_id, line.quantity + 1)
                              }
                              disabled={line.quantity >= maxQuantity}
                              className="rounded-r-lg p-2 transition-colors hover:bg-muted disabled:opacity-40"
                              aria-label="Increase quantity"
                            >
                              <Plus className="size-3" />
                            </button>
                          </div>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setRemoving(line)}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                            Remove
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>

      <aside className="lg:sticky lg:top-32 lg:self-start">
        <div className="rounded-xl border bg-card p-5">
          <h2 className="font-display text-base font-semibold">Order summary</h2>

          {remainingForFree > 0 && preview.subtotal > 0 && (
            <div className="mt-4 rounded-lg bg-primary-soft p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <Truck className="size-3.5" />
                Add {formatMoney(remainingForFree, currency)} for free delivery
              </p>
              <Progress
                value={Math.min((preview.subtotal / freeOver) * 100, 100)}
                className="mt-2 h-1.5 bg-primary/15"
              />
            </div>
          )}

          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatMoney(preview.subtotal, currency)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Delivery (estimated)</dt>
              <dd className="tabular-nums">
                {preview.delivery_fee === 0 ? (
                  <span className="text-success">Free</span>
                ) : (
                  formatMoney(preview.delivery_fee, currency)
                )}
              </dd>
            </div>
          </dl>

          <Separator className="my-4" />

          <div className="flex items-baseline justify-between">
            <span className="font-medium">Estimated total</span>
            <span className="font-display text-xl font-bold tabular-nums">
              {formatMoney(total, currency)}
            </span>
          </div>

          {/* Checking out is the primary action; signing in is an option, not a
              toll gate. Requiring registration before payment is consistently
              near the top of every checkout-abandonment study. */}
          <Button asChild size="lg" className="mt-5 w-full">
            <Link href="/checkout">
              Check out
              <ArrowRight className="size-4" />
            </Link>
          </Button>

          <p className="mt-3 text-center text-xs text-muted-foreground">
            No account needed.{' '}
            <Link href="/login?next=%2Fcheckout" className="font-medium text-foreground hover:underline">
              Sign in
            </Link>{' '}
            if you would rather keep your orders in one place.
          </p>

          <Button asChild variant="ghost" size="sm" className="mt-2 w-full">
            <Link href="/products">Continue shopping</Link>
          </Button>
        </div>
      </aside>

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(v) => !v && setRemoving(null)}
        title="Remove this item?"
        description={
          <>
            <span className="font-medium text-foreground">{removing?.name}</span> will be removed
            from your cart. You can add it again from the product page at any time.
          </>
        }
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          if (removing) removeFromGuestCart(removing.product_id, removing.variant_id);
        }}
      />
    </div>
  );
}
