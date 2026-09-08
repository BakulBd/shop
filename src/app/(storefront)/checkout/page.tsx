import { redirect } from 'next/navigation';
import type { Metadata } from 'next';

import { getCart } from '@/lib/queries/cart';
import { getMyAddresses } from '@/lib/queries/orders';
import { getSession } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { paymentMethodsFor } from '@/lib/payments/registry';
import { EmptyState } from '@/components/ui/empty-state';
import { CheckoutFlow } from '@/components/storefront/checkout-flow';
import { GuestCheckout } from '@/components/storefront/guest-checkout';
import { TrackEvent } from '@/components/shared/track-event';
import type { Address } from '@/types/database';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false } };

export default async function CheckoutPage() {
  const session = await getSession();
  const settings = await getSettings();

  // Guests check out too. Their basket lives in the browser, so the whole flow
  // is client-side and priced by `place_guest_order()` — there is no server
  // cart to read, and nothing to render here.
  if (!session.user) {
    if (settings.orders.guest_checkout === false) {
      redirect('/login?next=/checkout');
    }

    return (
      <div className="container py-6 sm:py-8">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Checkout</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          No account needed. Each shop in your basket ships separately.
        </p>

        <div className="mt-6">
          <GuestCheckout
            currency={settings.currency}
            paymentMethods={paymentMethodsFor(settings.payments)}
            estimatedDays={settings.delivery.estimated_days}
          />
        </div>
      </div>
    );
  }

  const [cart, addresses] = await Promise.all([getCart(), getMyAddresses()]);

  if (cart.lines.length === 0) {
    return (
      <div className="container py-12">
        <EmptyState
          illustration="basket"
          title="There is nothing to check out"
          description="Your cart is empty. Add something first and come back — your saved items are still here."
          action={{ label: 'Browse products', href: '/products' }}
          secondaryAction={{ label: 'Back to cart', href: '/cart' }}
        />
      </div>
    );
  }

  // Anything that would fail server-side validation is fixed on the cart page,
  // where the user has the controls to fix it.
  if (cart.hasIssues) {
    redirect('/cart');
  }

  return (
    <div className="container py-6 sm:py-8">
      <TrackEvent
        type="checkout.started"
        value={cart.estimatedTotal}
        metadata={{ shops: cart.groups.length, items: cart.itemCount }}
      />

      <h1 className="font-display text-2xl font-bold sm:text-3xl">Checkout</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {cart.itemCount} item{cart.itemCount === 1 ? '' : 's'} from {cart.groups.length} shop
        {cart.groups.length === 1 ? '' : 's'}. Each shop ships separately.
      </p>

      <div className="mt-6">
        <CheckoutFlow
          cart={cart}
          addresses={addresses as Address[]}
          currency={settings.currency}
          paymentMethods={paymentMethodsFor(settings.payments)}
          estimatedDays={settings.delivery.estimated_days}
        />
      </div>
    </div>
  );
}
