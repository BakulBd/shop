'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { clearGuestCart, readGuestCart } from '@/lib/guest-cart';
import { mergeGuestCart } from '@/lib/actions/cart';
import { useAuth } from '@/components/auth-context';

/**
 * Folds a guest basket into the real cart on first authenticated load.
 *
 * The visitor who filled a cart, then signed in to check out, keeps everything
 * they chose. `merge_guest_cart()` re-validates every line against the
 * catalogue, so anything withdrawn or out of stock is dropped rather than
 * carried forward silently.
 */
export function GuestCartSync() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const done = React.useRef(false);

  React.useEffect(() => {
    if (!isAuthenticated || done.current) return;

    const items = readGuestCart();
    if (!items.length) return;

    done.current = true;

    void (async () => {
      const result = await mergeGuestCart(
        items.map((item) => ({
          product_id: item.product_id,
          variant_id: item.variant_id,
          quantity: item.quantity,
        })),
      );

      // Clear either way: on success the items now live in the database, and on
      // failure retrying forever would be worse than losing a local basket.
      clearGuestCart();

      if (result.ok && result.data.merged > 0) {
        toast.success(
          `${result.data.merged} item${result.data.merged === 1 ? '' : 's'} moved to your cart`,
          {
            description:
              result.data.skipped > 0
                ? `${result.data.skipped} item${result.data.skipped === 1 ? ' was' : 's were'} no longer available.`
                : undefined,
          },
        );
        router.refresh();
      }
    })();
  }, [isAuthenticated, router]);

  return null;
}
