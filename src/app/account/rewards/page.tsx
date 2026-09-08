import type { Metadata } from 'next';
import { Coins, Gift, Sparkles } from 'lucide-react';

import { requireUser } from '@/lib/auth/session';
import { getLoyaltyBalance, getLoyaltyLedger } from '@/lib/queries/engagement';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/dashboard/shell';
import { ReferralPanel } from '@/components/dashboard/referral-panel';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Points & referrals' };

/** Human wording for a ledger row, so nobody has to decode an enum. */
const REASON: Record<string, string> = {
  order_earned: 'Earned on an order',
  order_reversed: 'Returned when an order was refunded',
  referral_bonus: 'Someone you invited placed their first order',
  referred_bonus: 'Welcome bonus for joining by referral',
  redeemed: 'Spent on an order',
  redemption_refunded: 'Given back when an order was cancelled',
  signup_bonus: 'Welcome bonus',
  adjustment: 'Adjusted by the marketplace',
  expired: 'Expired',
};

export default async function RewardsPage() {
  await requireUser('/account/rewards');
  const [balance, ledger, settings] = await Promise.all([
    getLoyaltyBalance(),
    getLoyaltyLedger(),
    getSettings(),
  ]);

  const currency = settings.currency;

  if (!balance?.enabled) {
    return (
      <>
        <PageHeader title="Points & referrals" />
        <EmptyState
          icon={Gift}
          title="Rewards are not running yet"
          description="This marketplace has not switched on its points programme. Your referral link still works, and any points you are given will appear here."
          action={{ label: 'Browse products', href: '/products' }}
        />
      </>
    );
  }

  const worth = (points: number) => formatMoney(points * balance.point_value, currency);

  return (
    <>
      <PageHeader
        title="Points & referrals"
        description="What you have earned, what it is worth, and how to earn more."
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Coins className="size-4" /> Your points
            </CardTitle>
            <CardDescription>
              Points are held until the return window on the order that earned them has closed, so
              a refund can never leave you owing anything.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border bg-success/[0.06] p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Ready to spend
                </dt>
                <dd className="mt-1 font-display text-2xl font-bold tabular-nums text-success">
                  {balance.available.toLocaleString()}
                </dd>
                <p className="text-xs text-muted-foreground">worth {worth(balance.available)}</p>
              </div>
              <div className="rounded-lg border p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Still held
                </dt>
                <dd className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {balance.pending.toLocaleString()}
                </dd>
                {balance.next_available_at && (
                  <p className="text-xs text-muted-foreground">
                    next released {formatDate(balance.next_available_at)}
                  </p>
                )}
              </div>
              <div className="rounded-lg border p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Earned all time
                </dt>
                <dd className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {balance.lifetime_earned.toLocaleString()}
                </dd>
                <p className="text-xs text-muted-foreground">
                  {balance.lifetime_spent.toLocaleString()} spent
                </p>
              </div>
            </dl>

            <p className="mt-4 text-sm text-muted-foreground">
              Spend them at checkout. The minimum is {balance.min_redeem.toLocaleString()} points,
              and points pay for goods rather than delivery — the courier is owed real money.
              {balance.next_expiry && (
                <> Your oldest points expire on {formatDate(balance.next_expiry)}.</>
              )}
            </p>
          </CardContent>
        </Card>

        <ReferralPanel />

        <Card>
          <CardHeader>
            <CardTitle>Every point, accounted for</CardTitle>
            <CardDescription>
              A ledger rather than a running total, so any figure here can be traced to what caused
              it.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {ledger.length === 0 ? (
              <p className="px-6 pb-6 text-sm text-muted-foreground">
                Nothing yet. Points arrive once an order has been delivered.
              </p>
            ) : (
              <ul className="divide-y border-t">
                {ledger.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-3 px-6 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">
                        {REASON[entry.reason] ?? entry.reason}
                        {entry.order && (
                          <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                            {entry.order.order_number}
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(entry.created_at)}
                        {new Date(entry.available_at) > new Date() && (
                          <> · held until {formatDate(entry.available_at)}</>
                        )}
                      </span>
                    </span>

                    {new Date(entry.available_at) > new Date() && (
                      <Badge variant="muted">Held</Badge>
                    )}
                    <span
                      className={`shrink-0 font-display font-bold tabular-nums ${
                        entry.points > 0 ? 'text-success' : 'text-muted-foreground'
                      }`}
                    >
                      {entry.points > 0 ? '+' : ''}
                      {entry.points.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <p className="flex items-start gap-2 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Points are earned on the goods in an order, not on the delivery fee, and only once an
          order has actually been delivered and paid for. If you return something, the points from
          it come back to us — which is why nothing here can leave you with a negative balance.
        </p>
      </div>
    </>
  );
}
