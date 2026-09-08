'use client';

import * as React from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { beginPayment } from '@/lib/actions/payments';
import { Button } from '@/components/ui/button';

/** Opens a fresh gateway session for an order that is still unpaid. */
export function RetryPaymentButton({
  orderId,
  provider,
  label = 'Try payment again',
}: {
  orderId: string;
  provider: string;
  label?: string;
}) {
  const [pending, setPending] = React.useState(false);

  async function pay() {
    setPending(true);
    const result = await beginPayment(orderId, provider);

    if (result.ok) {
      // A full navigation, not a router push: the destination is the gateway's
      // own domain.
      window.location.href = result.data.checkoutUrl;
      return;
    }

    setPending(false);
    toast.error(result.error);
  }

  return (
    <Button onClick={() => void pay()} disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
      {label}
    </Button>
  );
}
