import type { Metadata } from 'next';
import { Undo2 } from 'lucide-react';

import { requireUser } from '@/lib/auth/session';
import { listReturns } from '@/lib/queries/returns';
import { getSettings } from '@/lib/config/settings';
import { PageHeader } from '@/components/dashboard/shell';
import { ReturnCard } from '@/components/returns/return-card';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Returns & refunds' };

export default async function AccountReturnsPage() {
  await requireUser('/account/returns');
  const [{ returns }, settings] = await Promise.all([listReturns(), getSettings()]);

  return (
    <>
      <PageHeader
        title="Returns & refunds"
        description="Everything you have sent back, and where each one stands."
      />

      {returns.length === 0 ? (
        <EmptyState
          icon={Undo2}
          title="No returns"
          description="If something arrives damaged or is not what you expected, open the order and choose Return items. You have 14 days from delivery."
          action={{ label: 'My orders', href: '/account/orders' }}
        />
      ) : (
        <div className="space-y-4">
          {returns.map((record) => (
            <ReturnCard
              key={record.id}
              record={record}
              currency={settings.currency}
              role="customer"
            />
          ))}
        </div>
      )}
    </>
  );
}
