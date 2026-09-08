'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, Clock, Loader2, Wallet } from 'lucide-react';
import { toast } from 'sonner';

import { requestPayout } from '@/lib/actions/payouts';
import type { VendorBalance } from '@/lib/queries/payouts';
import { formatMoney, type CurrencyConfig } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * What a shop is owed, and the one button that asks for it.
 *
 * The three figures are deliberately separate. "Available" is money that can be
 * drawn today. "On hold" is money that exists but is still inside the return
 * window, and showing it as available would be a promise the platform might have
 * to take back. "In payout" is already claimed.
 */
export function RequestPayoutCard({
  balance,
  currency,
  minimum,
  hasOpenRequest,
  hasDetails,
}: {
  balance: VendorBalance;
  currency: CurrencyConfig;
  minimum: number;
  hasOpenRequest: boolean;
  hasDetails: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  const available = Number(balance.available);
  const belowMinimum = available < minimum;
  const blocked = hasOpenRequest || belowMinimum || available <= 0 || !hasDetails;

  async function submit() {
    setPending(true);
    const result = await requestPayout();
    setPending(false);

    if (result.ok) {
      toast.success(`Payout ${result.data.payout_number} requested`, {
        description: `${formatMoney(result.data.amount, currency)} across ${result.data.earnings} order${
          result.data.earnings === 1 ? '' : 's'
        }.`,
      });
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-4" /> Your balance
        </CardTitle>
        <CardDescription>
          Earnings are held until the return window closes, so a refund can never leave you owing
          money.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border bg-success/[0.06] p-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Available now
            </dt>
            <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-success">
              {formatMoney(available, currency)}
            </dd>
          </div>
          <div className="rounded-lg border p-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              On hold
            </dt>
            <dd className="mt-1 font-display text-2xl font-bold tabular-nums">
              {formatMoney(balance.pending, currency)}
            </dd>
            {balance.next_available_at && (
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="size-3" aria-hidden="true" />
                Next released {formatDate(balance.next_available_at)}
              </p>
            )}
          </div>
          <div className="rounded-lg border p-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Paid to date
            </dt>
            <dd className="mt-1 font-display text-2xl font-bold tabular-nums">
              {formatMoney(balance.in_payout, currency)}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <Button onClick={() => void submit()} disabled={pending || blocked}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />}
            Request payout
          </Button>

          {/* A disabled button with no explanation is the worst of both. */}
          <p className="text-sm text-muted-foreground">
            {!hasDetails
              ? 'Add your payout details below before requesting.'
              : hasOpenRequest
                ? 'You already have a payout in progress.'
                : available <= 0
                  ? 'Nothing is available yet.'
                  : belowMinimum
                    ? `The minimum payout is ${formatMoney(minimum, currency)}.`
                    : `${formatMoney(available, currency)} will be requested.`}
          </p>
        </div>

        <p className="text-xs text-muted-foreground">
          Lifetime: {formatMoney(balance.lifetime_gross, currency)} sold ·{' '}
          {formatMoney(balance.lifetime_commission, currency)} platform commission ·{' '}
          {formatMoney(balance.lifetime_net, currency)} yours.
        </p>
      </CardContent>
    </Card>
  );
}
