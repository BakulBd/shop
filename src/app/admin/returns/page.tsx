import type { Metadata } from 'next';
import { Undo2 } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listReturns } from '@/lib/queries/returns';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ReturnCard } from '@/components/returns/return-card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Returns & refunds' };

/**
 * The platform-wide view. Admins can step in when a shop leaves a customer
 * waiting — the same `resolve_return()` the vendor uses, permitted by
 * `orders.write` rather than by shop ownership.
 */
export default async function AdminReturnsPage() {
  const session = await requireAdmin('orders.read');
  const [{ returns }, settings] = await Promise.all([listReturns(), getSettings()]);

  const open = returns.filter((r) =>
    ['requested', 'approved', 'in_transit', 'received'].includes(r.status),
  );
  const owed = open.reduce((total, r) => total + Number(r.refund_amount), 0);

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Returns & refunds"
        description={
          open.length
            ? `${open.length} open across the marketplace · ${formatMoney(owed, settings.currency)} pending`
            : 'No open returns across the marketplace.'
        }
      />

      {returns.length === 0 ? (
        <EmptyState
          icon={Undo2}
          title="No returns"
          description="Nobody has asked to send anything back yet. When they do, every request appears here regardless of which shop it belongs to."
        />
      ) : (
        <div className="space-y-4">
          {[...open, ...returns.filter((r) => !open.includes(r))].map((record) => (
            <ReturnCard key={record.id} record={record} currency={settings.currency} role="staff" />
          ))}
        </div>
      )}
    </AdminShell>
  );
}
