import type { Metadata } from 'next';
import Link from 'next/link';
import { Banknote, Clock, HandCoins, Wallet } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { getPayoutOverview, listPayouts } from '@/lib/queries/payouts';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { StatCard } from '@/components/dashboard/stat-card';
import { SettlePayoutActions } from '@/components/payouts/settle-payout-dialog';
import { PAYOUT_COPY, PayoutStatusBadge } from '@/components/payouts/payout-status-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Payouts' };

/**
 * What the platform owes, and to whom.
 *
 * `owed_now` is the number that matters operationally: money vendors are
 * entitled to today. `held` is not a liability yet — it is inside the return
 * window and could still be reversed — so the two are never added together.
 */
export default async function AdminPayoutsPage() {
  const session = await requireAdmin('payouts.read');
  const [overview, payouts, settings] = await Promise.all([
    getPayoutOverview(),
    listPayouts(80),
    getSettings(),
  ]);

  const currency = settings.currency;
  const open = payouts.filter((p) => p.status === 'requested' || p.status === 'approved');
  const settled = payouts.filter((p) => !open.includes(p));

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Payouts"
        description="What each shop has earned, what is still on hold, and what is waiting to be sent."
      />

      {overview && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Owed now"
            value={formatMoney(overview.owed_now, currency)}
            icon={Wallet}
            hint="Past the return window"
          />
          <StatCard
            label="On hold"
            value={formatMoney(overview.held, currency)}
            icon={Clock}
            hint="Still returnable"
          />
          <StatCard
            label="Awaiting transfer"
            value={formatMoney(Number(overview.requested) + Number(overview.approved), currency)}
            icon={HandCoins}
            tone={overview.pending_count > 0 ? 'warning' : undefined}
            hint={`${overview.pending_count} request${overview.pending_count === 1 ? '' : 's'}`}
          />
          <StatCard
            label="Commission earned"
            value={formatMoney(overview.commission_earned, currency)}
            icon={Banknote}
            tone="success"
            hint={`${formatMoney(overview.paid_total, currency)} paid out`}
          />
        </div>
      )}

      {payouts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No payout requests"
          description="Vendors request payouts once their earnings clear the return window. Until then their balance shows as held, and nothing is owed."
        />
      ) : (
        <div className="space-y-6">
          {open.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Waiting on you</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ul className="divide-y border-t">
                  {open.map((payout) => (
                    <li key={payout.id} className="flex flex-wrap items-start gap-4 px-6 py-4">
                      <div className="min-w-[12rem] flex-1">
                        <p className="font-medium">
                          {payout.shop ? (
                            <Link href={`/shops/${payout.shop.slug}`} className="hover:text-primary">
                              {payout.shop.name}
                            </Link>
                          ) : (
                            'Shop'
                          )}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {payout.payout_number} · {formatDate(payout.requested_at)} ·{' '}
                          {payout.earning_count} order{payout.earning_count === 1 ? '' : 's'}
                        </p>
                        {payout.method && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {payout.method}
                            {Object.entries(payout.destination ?? {}).map(([key, value]) => (
                              <span key={key}> · {String(value)}</span>
                            ))}
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <p className="font-display text-lg font-bold tabular-nums">
                          {formatMoney(payout.amount, currency)}
                        </p>
                        <PayoutStatusBadge status={payout.status} />
                      </div>

                      <div className="w-full sm:w-auto">
                        <SettlePayoutActions payout={payout} currency={currency} />
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {overview && overview.shops.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Balances by shop</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto scrollbar-thin">
                  <table className="w-full min-w-[36rem] text-sm">
                    <thead className="border-y bg-muted/40 text-left">
                      <tr>
                        <th scope="col" className="px-6 py-2 font-medium">Shop</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Commission</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Available</th>
                        <th scope="col" className="px-6 py-2 text-right font-medium">On hold</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {overview.shops.map((shop) => (
                        <tr key={shop.id}>
                          <td className="px-6 py-2.5">
                            <Link href={`/shops/${shop.slug}`} className="hover:text-primary">
                              {shop.name}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                            {shop.commission_rate}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                            {formatMoney(shop.available, currency)}
                          </td>
                          <td className="px-6 py-2.5 text-right tabular-nums text-muted-foreground">
                            {formatMoney(shop.held, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {settled.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Settled</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ul className="divide-y border-t">
                  {settled.map((payout) => (
                    <li key={payout.id} className="flex items-start gap-4 px-6 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{payout.shop?.name ?? 'Shop'}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {payout.payout_number}
                          {payout.reference ? ` · ${payout.reference}` : ''} ·{' '}
                          {payout.settled_at ? formatDate(payout.settled_at) : '—'}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {PAYOUT_COPY[payout.status].detail}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <PayoutStatusBadge status={payout.status} />
                        <p className="mt-1 text-sm tabular-nums">
                          {formatMoney(payout.amount, currency)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </AdminShell>
  );
}
