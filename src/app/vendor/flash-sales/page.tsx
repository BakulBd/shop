import type { Metadata } from 'next';

import { requireVendor } from '@/lib/auth/session';
import { listCampaigns } from '@/lib/queries/flash-sales';
import { createClient } from '@/lib/supabase/server';
import { getSettings } from '@/lib/config/settings';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { FlashSaleManager } from '@/components/dashboard/flash-sale-manager';

export const metadata: Metadata = { title: 'Flash sales' };

export default async function VendorFlashSalesPage() {
  const session = await requireVendor('/vendor/flash-sales');
  const shop = session.shop!;
  const supabase = await createClient();

  const [campaigns, settings, { data: products }] = await Promise.all([
    listCampaigns(),
    getSettings(),
    // Only this shop's products can go into this shop's campaign; the RLS
    // policy enforces it again on write.
    supabase
      .from('products')
      .select('id, name, price')
      .eq('shop_id', shop.id)
      .eq('status', 'active')
      .order('sold_count', { ascending: false })
      .limit(200),
  ]);

  return (
    <VendorShell shopName={shop.name} shopStatus={shop.status}>
      <PageHeader
        title="Flash sales"
        description="Run a time-boxed discount on your products. The price changes at checkout too, and reverts when the window closes."
      />
      <FlashSaleManager
        campaigns={campaigns.filter((c) => c.shop_id === shop.id)}
        products={(products ?? []) as { id: string; name: string; price: number }[]}
        currency={settings.currency}
      />
    </VendorShell>
  );
}
