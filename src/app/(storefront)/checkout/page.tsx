import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { ShoppingBag } from 'lucide-react';

import { getCart } from '@/lib/queries/cart';
import { getMyAddresses } from '@/lib/queries/orders';
import { requireUser } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { paymentMethods } from '@/lib/payments/registry';
import { EmptyState } from '@/components/ui/empty-state';
import { CheckoutFlow } from '@/components/storefront/checkout-flow';
import { TrackEvent } from '@/components/shared/track-event';
import type { Address } from '@/types/database';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  await requireUser('/checkout');

  const [cart, addresses, settings] = await Promise.all([
    getCart(),
    getMyAddresses(),
    getSettings(),
  ]);

  if (cart.lines.length === 0) {
    return (
      <div className="container py-12">
        <EmptyState
          icon={ShoppingBag}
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
          paymentMethods={paymentMethods}
          estimatedDays={settings.delivery.estimated_days}
        />
      </div>
    </div>
  );
}
