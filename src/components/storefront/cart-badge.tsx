'use client';

import * as React from 'react';
import Link from 'next/link';
import { ShoppingBag } from 'lucide-react';

import { GUEST_CART_EVENT, guestCartCount } from '@/lib/guest-cart';
import { useAuth } from '@/components/auth-context';
import { Button } from '@/components/ui/button';

/**
 * Cart count in the header.
 *
 * For a signed-in shopper the count is rendered on the server. For a guest it
 * comes from localStorage and updates live via the guest-cart event, so the
 * badge is correct the moment something is added.
 */
export function CartBadge({ serverCount }: { serverCount: number }) {
  const { isAuthenticated } = useAuth();
  const [guestCount, setGuestCount] = React.useState(0);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    if (isAuthenticated) return;

    const sync = () => setGuestCount(guestCartCount());
    sync();

    window.addEventListener(GUEST_CART_EVENT, sync);
    // Keep tabs in step when the same visitor has two open.
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(GUEST_CART_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [isAuthenticated]);

  // Before hydration we can only know the server value, so render that to avoid
  // a mismatch, then swap in the guest count.
  const count = isAuthenticated ? serverCount : mounted ? guestCount : 0;

  return (
    <Button asChild variant="ghost" size="icon-sm" className="relative">
      <Link href="/cart" aria-label={count ? `Cart, ${count} items` : 'Cart, empty'}>
        <ShoppingBag className="size-4" />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </Link>
    </Button>
  );
}
