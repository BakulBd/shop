import type { Metadata } from 'next';
import { Undo2 } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { listReturns } from '@/lib/queries/returns';
import { getSettings } from '@/lib/config/settings';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ReturnCard } from '@/components/returns/return-card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Returns' };

export default async function VendorReturnsPage() {
  const session = await requireVendor('/vendor/returns');
  const shop = session.shop!;
  const [{ returns }, settings] = await Promise.all([
    listReturns({ shopId: shop.id }),
    getSettings(),
  ]);

  const open = returns.filter((r) =>
    ['requested', 'approved', 'in_transit', 'received'].includes(r.status),
  );
  const closed = returns.filter((r) => !open.includes(r));

  return (
    <VendorShell shopName={shop.name} shopStatus={shop.status}>
      <PageHeader
        title="Returns"
        description={
          open.length
            ? `${open.length} return${open.length === 1 ? '' : 's'} waiting on you.`
            : 'Nothing waiting on you.'
        }
      />

      {returns.length === 0 ? (
        <EmptyState
          icon={Undo2}
          title="No returns yet"
          description="When a customer asks to send something back, it appears here with the items, the reason and the exact refund they are owed."
          action={{ label: 'Your orders', href: '/vendor/orders' }}
        />
      ) : (
        <div className="space-y-6">
          {open.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Needs a decision
              </h2>
              {open.map((record) => (
                <ReturnCard
                  key={record.id}
                  record={record}
                  currency={settings.currency}
                  role="staff"
                />
              ))}
            </section>
          )}

          {closed.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Settled
              </h2>
              {closed.map((record) => (
                <ReturnCard
                  key={record.id}
                  record={record}
                  currency={settings.currency}
                  role="staff"
                />
              ))}
            </section>
          )}
        </div>
      )}
    </VendorShell>
  );
}
