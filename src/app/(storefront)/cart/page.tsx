import Link from 'next/link';
import type { Metadata } from 'next';
import { AlertTriangle, ArrowRight, Lock, ShoppingBag, Store, Truck } from 'lucide-react';

import { getCart } from '@/lib/queries/cart';
import { getSession } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { CartItemRow } from '@/components/storefront/cart-item-row';
import { GuestCartView } from '@/components/storefront/guest-cart-view';
import { CartRecommendations } from '@/components/storefront/cart-recommendations';

export const metadata: Metadata = {
  title: 'Your cart',
  robots: { index: false, follow: false },
};

export default async function CartPage() {
  const [session, cart, settings] = await Promise.all([getSession(), getCart(), getSettings()]);
  const currency = settings.currency;

  // A signed-out visitor still has a real cart — it lives in their browser and
  // is priced server-side. They only need an account at checkout.
  if (!session.user) {
    return (
      <div className="container py-6 sm:py-8">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Your cart</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Saved in this browser until you sign in.
        </p>
        <div className="mt-6">
          <GuestCartView currency={currency} freeOver={settings.delivery.free_over} />
        </div>
        <CartRecommendations className="mt-14" />
      </div>
    );
  }

  if (cart.lines.length === 0 && cart.savedForLater.length === 0) {
    return (
      <div className="container py-12">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Browse the marketplace and add something you like — you can buy from several shops in one order."
          action={{ label: 'Start shopping', href: '/products' }}
          secondaryAction={{ label: 'View categories', href: '/categories' }}
        />
      </div>
    );
  }

  const freeOver = settings.delivery.free_over;
  const remainingForFree = freeOver > 0 ? Math.max(freeOver - cart.subtotal, 0) : 0;

  return (
    <div className="container py-6 sm:py-8">
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Your cart</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {cart.itemCount} item{cart.itemCount === 1 ? '' : 's'} from {cart.groups.length} shop
        {cart.groups.length === 1 ? '' : 's'}
      </p>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0">
          {cart.hasPriceChanges && !cart.hasIssues && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-3.5 text-sm"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                Some prices have changed since you added these items. The totals below are the
                current catalogue prices — that is what you will be charged.
              </p>
            </div>
          )}

          {cart.hasIssues && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/8 p-3.5 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Some items need attention before you can check out. Fix or remove the highlighted
                lines below.
              </p>
            </div>
          )}

          {/* Grouped by shop: each vendor fulfils separately. */}
          <div className="space-y-5">
            {cart.groups.map((group) => (
              <section key={group.shop.id} className="rounded-xl border bg-card">
                <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
                  <Link
                    href={`/shops/${group.shop.slug}`}
                    className="flex items-center gap-2 text-sm font-semibold hover:text-primary"
                  >
                    <Store className="size-4 text-muted-foreground" aria-hidden="true" />
                    {group.shop.name}
                  </Link>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {formatMoney(group.subtotal, currency)}
                  </span>
                </header>
                <ul className="divide-y px-4">
                  {group.lines.map((line) => (
                    <CartItemRow key={line.id} line={line} currency={currency} />
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {cart.savedForLater.length > 0 && (
            <section className="mt-8 rounded-xl border bg-card">
              <header className="border-b px-4 py-3">
                <h2 className="text-sm font-semibold">
                  Saved for later ({cart.savedForLater.length})
                </h2>
              </header>
              <ul className="divide-y px-4">
                {cart.savedForLater.map((line) => (
                  <CartItemRow key={line.id} line={line} currency={currency} saved />
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-32 lg:self-start">
          <div className="rounded-xl border bg-card p-5">
            <h2 className="font-display text-base font-semibold">Order summary</h2>

            {remainingForFree > 0 && cart.subtotal > 0 && (
              <div className="mt-4 rounded-lg bg-primary-soft p-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                  <Truck className="size-3.5" />
                  Add {formatMoney(remainingForFree, currency)} for free delivery
                </p>
                <Progress
                  value={Math.min((cart.subtotal / freeOver) * 100, 100)}
                  className="mt-2 h-1.5 bg-primary/15"
                />
              </div>
            )}

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(cart.subtotal, currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Delivery (estimated)</dt>
                <dd className="tabular-nums">
                  {cart.deliveryFee === 0 ? (
                    <span className="text-success">Free</span>
                  ) : (
                    formatMoney(cart.deliveryFee, currency)
                  )}
                </dd>
              </div>
              <p className="text-xs text-muted-foreground">
                Coupons and the exact delivery fee are applied at checkout.
              </p>
            </dl>

            <Separator className="my-4" />

            <div className="flex items-baseline justify-between">
              <span className="font-medium">Estimated total</span>
              <span className="font-display text-xl font-bold tabular-nums">
                {formatMoney(cart.estimatedTotal, currency)}
              </span>
            </div>

            <Button asChild size="lg" className="mt-5 w-full" disabled={cart.lines.length === 0}>
              <Link href="/checkout">
                Checkout
                <ArrowRight className="size-4" />
              </Link>
            </Button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" />
              Prices and stock are re-checked when you place the order.
            </p>

            <Button asChild variant="ghost" size="sm" className="mt-2 w-full">
              <Link href="/products">Continue shopping</Link>
            </Button>
          </div>
        </aside>
      </div>

      <CartRecommendations className="mt-14" />
    </div>
  );
}
