import type { Metadata } from 'next';
import { Wallet } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { getVendorBalance, listEarnings, listPayouts } from '@/lib/queries/payouts';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { RequestPayoutCard } from '@/components/payouts/request-payout-card';
import { PayoutDetailsForm } from '@/components/payouts/payout-details-form';
import { PAYOUT_COPY, PayoutStatusBadge } from '@/components/payouts/payout-status-badge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Earnings & payouts' };

export default async function VendorPayoutsPage() {
  const session = await requireVendor('/vendor/payouts');
  const shop = session.shop!;

  const [balance, earnings, payouts, settings] = await Promise.all([
    getVendorBalance(),
    listEarnings(60),
    listPayouts(30),
    getSettings(),
  ]);

  const currency = settings.currency;
  const minimum = Number(
    (settings.payments as unknown as { minimum_payout?: number }).minimum_payout ?? 0,
  );
  const openRequest = payouts.some((p) => p.status === 'requested' || p.status === 'approved');
  const details = (shop as unknown as { payout_details?: Record<string, string> }).payout_details ?? {};
  const method = (shop as unknown as { payout_method?: string | null }).payout_method ?? null;

  return (
    <VendorShell shopName={shop.name} shopStatus={shop.status}>
      <PageHeader
        title="Earnings & payouts"
        description="What each delivered order earned you, and how to get it paid out."
      />

      {balance ? (
        <div className="space-y-6">
          <RequestPayoutCard
            balance={balance}
            currency={currency}
            minimum={minimum}
            hasOpenRequest={openRequest}
            hasDetails={Boolean(method && Object.keys(details).length)}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Payout history</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {payouts.length === 0 ? (
                  <p className="px-6 pb-6 text-sm text-muted-foreground">
                    Nothing requested yet.
                  </p>
                ) : (
                  <ul className="divide-y border-t">
                    {payouts.map((payout) => (
                      <li key={payout.id} className="flex items-start gap-3 px-6 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-sm font-medium">{payout.payout_number}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(payout.requested_at)} · {payout.earning_count} order
                            {payout.earning_count === 1 ? '' : 's'}
                            {payout.reference ? ` · ref ${payout.reference}` : ''}
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {PAYOUT_COPY[payout.status].detail}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <PayoutStatusBadge status={payout.status} />
                          <p className="mt-1 text-sm font-semibold tabular-nums">
                            {formatMoney(payout.amount, currency)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <PayoutDetailsForm method={method} details={details} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Earnings ledger</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full min-w-[42rem] text-sm">
                  <thead className="border-y bg-muted/40 text-left">
                    <tr>
                      <th scope="col" className="px-6 py-2 font-medium">Order</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Sale</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Commission</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Yours</th>
                      <th scope="col" className="px-6 py-2 font-medium">Released</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {earnings.map((row) => (
                      <tr key={row.id} className={row.kind === 'refund' ? 'bg-destructive/[0.04]' : undefined}>
                        <td className="px-6 py-2.5">
                          <span className="font-mono text-xs">{row.order?.order_number ?? '—'}</span>
                          {row.kind !== 'sale' && (
                            <Badge variant="muted" className="ml-2">{row.kind}</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatMoney(row.gross, currency)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                          {formatMoney(row.commission, currency)}
                          <span className="ml-1 text-xs">({row.commission_rate}%)</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                          {formatMoney(row.net, currency)}
                        </td>
                        <td className="px-6 py-2.5 text-xs text-muted-foreground">
                          {row.payout_id
                            ? 'In a payout'
                            : new Date(row.available_at) > new Date()
                              ? `Held until ${formatDate(row.available_at)}`
                              : 'Available'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {earnings.length === 0 && (
                <p className="px-6 py-6 text-sm text-muted-foreground">
                  Earnings appear here once an order has been delivered and paid for.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <EmptyState
          icon={Wallet}
          title="No earnings yet"
          description="Once a customer's order is delivered and paid for, what you earned from it appears here — with the platform commission shown separately."
          action={{ label: 'Your orders', href: '/vendor/orders' }}
        />
      )}
    </VendorShell>
  );
}
