import type { Metadata } from 'next';

import { requireAdmin } from '@/lib/auth/session';
import { listCampaigns } from '@/lib/queries/flash-sales';
import { createClient } from '@/lib/supabase/server';
import { getSettings } from '@/lib/config/settings';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { FlashSaleManager } from '@/components/dashboard/flash-sale-manager';

export const metadata: Metadata = { title: 'Flash sales' };

/**
 * Platform-wide campaigns.
 *
 * Gated on `coupons.write` rather than a new permission: running a discount is
 * the same authority as issuing one, and inventing a permission per feature is
 * how a permission model stops being legible.
 */
export default async function AdminFlashSalesPage() {
  const session = await requireAdmin('coupons.write');
  const supabase = await createClient();

  const [campaigns, settings, { data: products }] = await Promise.all([
    listCampaigns(),
    getSettings(),
    supabase
      .from('products')
      .select('id, name, price')
      .eq('status', 'active')
      .order('sold_count', { ascending: false })
      .limit(200),
  ]);

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Flash sales"
        description="Time-boxed campaigns. The price changes at checkout too, and reverts the moment the window closes."
      />
      <FlashSaleManager
        campaigns={campaigns}
        products={(products ?? []) as { id: string; name: string; price: number }[]}
        currency={settings.currency}
      />
    </AdminShell>
  );
}
