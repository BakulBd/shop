import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';

import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { Button } from '@/components/ui/button';
import { RetryPaymentButton } from '@/components/storefront/retry-payment-button';
import { PaymentPoller } from '@/components/storefront/payment-poller';

export const metadata: Metadata = {
  title: 'Payment',
  robots: { index: false, follow: false },
};

/**
 * Where the gateway sends the shopper back to.
 *
 * Nothing on the incoming URL is trusted — the shopper could have typed it, and
 * a gateway's success parameter is not proof of anything. The status shown here
 * is read from our own tables, which only a verified webhook can have changed.
 *
 * That creates a real race: the shopper's browser often arrives before the
 * server-to-server webhook does. Rather than showing "not paid" and being wrong
 * a second later, an unsettled payment polls quietly for a short while.
 */
export default async function PaymentReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ cancelled?: string; gateway?: string }>;
}) {
  const { orderId } = await params;
  const { cancelled, gateway } = await searchParams;

  await requireUser(`/checkout/payment/${orderId}`);
  const [supabase, settings] = await Promise.all([createClient(), getSettings()]);

  const { data } = await supabase.rpc('payment_status_for', { p_order_id: orderId });
  const status = data as {
    found: boolean;
    order_number: string;
    order_status: string;
    payment_status: string;
    total: number;
    method: string;
    attempts: number;
    failure_reason: string | null;
    settled: boolean;
  } | null;

  if (!status?.found) notFound();

  const paid = status.settled;
  const dead = status.order_status === 'cancelled';
  const waiting = !paid && !dead && !cancelled;

  const tone = paid ? 'success' : dead || cancelled ? 'destructive' : 'warning';
  const Icon = paid ? CheckCircle2 : dead || cancelled ? XCircle : Clock;

  return (
    <div className="container max-w-lg py-14">
      {/* Only while the answer can still change. */}
      {waiting && <PaymentPoller orderId={orderId} />}

      <div className="rounded-2xl border bg-card p-8 text-center">
        <span
          className={`mx-auto flex size-14 items-center justify-center rounded-full bg-${tone}/12 text-${tone}`}
        >
          <Icon className="size-7" aria-hidden="true" />
        </span>

        <h1 className="mt-5 font-display text-2xl font-bold">
          {paid
            ? 'Payment received'
            : dead
              ? 'This order was cancelled'
              : cancelled
                ? 'Payment cancelled'
                : 'Confirming your payment'}
        </h1>

        <p className="mt-2 text-muted-foreground">
          {paid ? (
            <>
              We have your {formatMoney(status.total, settings.currency)} for order{' '}
              <span className="font-medium text-foreground">{status.order_number}</span>. The shops
              are preparing it now.
            </>
          ) : dead ? (
            <>
              Order {status.order_number} was cancelled and nothing was charged. Anything reserved
              has been returned to stock.
            </>
          ) : cancelled ? (
            <>
              You came back without completing payment, so nothing has been charged. Order{' '}
              {status.order_number} is still held — you can try again.
            </>
          ) : (
            <>
              Your bank has been contacted and we are waiting for confirmation. This usually takes a
              few seconds and does not need you to stay on this page.
            </>
          )}
        </p>

        {gateway === 'unreachable' && (
          <p className="mt-3 rounded-lg bg-warning/10 p-3 text-sm text-warning">
            The payment provider could not be reached. Nothing was charged.
          </p>
        )}

        {status.failure_reason && !paid && (
          <p className="mt-3 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
            {status.failure_reason}
          </p>
        )}

        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href={`/account/orders/${orderId}`}>View your order</Link>
          </Button>
          {!paid && !dead && (
            <RetryPaymentButton orderId={orderId} provider={settings.payments.provider} />
          )}
          <Button asChild variant="ghost">
            <Link href="/products">Keep shopping</Link>
          </Button>
        </div>
      </div>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Payment status is read from our own records, never from the address you were returned on.
      </p>
    </div>
  );
}
