'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { paymentSettled } from '@/lib/actions/payments';

/**
 * Waits for the webhook to land.
 *
 * The shopper's browser usually returns from the gateway before the
 * server-to-server callback arrives, so the first render of the return page
 * legitimately says "not paid yet". Rather than leaving that on screen and
 * being wrong seconds later, this asks a few times and refreshes when the
 * answer changes.
 *
 * Deliberately bounded: eight attempts over roughly half a minute, then it
 * stops. A payment that has not confirmed by then needs a person, not a
 * tighter loop, and an unbounded poller is how a stuck page becomes a
 * self-inflicted load test.
 */
export function PaymentPoller({ orderId }: { orderId: string }) {
  const router = useRouter();

  React.useEffect(() => {
    let attempts = 0;
    let cancelled = false;

    const tick = async () => {
      if (cancelled || attempts >= 8) return;
      attempts += 1;

      if (await paymentSettled(orderId)) {
        if (!cancelled) router.refresh();
        return;
      }

      // Back off: quick at first, since most webhooks arrive within a second.
      const delay = Math.min(1000 * attempts, 6000);
      if (!cancelled) window.setTimeout(() => void tick(), delay);
    };

    const start = window.setTimeout(() => void tick(), 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
    };
  }, [orderId, router]);

  return null;
}
