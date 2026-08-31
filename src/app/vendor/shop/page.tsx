import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ExternalLink } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { SHOP_DETAIL_COLUMNS } from '@/lib/queries/columns';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ShopProfileForm } from '@/components/forms/shop-profile-form';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import type { Shop } from '@/types/database';

export const metadata: Metadata = { title: 'Shop profile' };

export default async function VendorShopPage() {
  const session = await requireVendor('/vendor/shop');

  const supabase = await createClient();
  const { data } = await supabase
    .from('shops')
    .select(`${SHOP_DETAIL_COLUMNS}, logo_path, banner_path, owner_id, application_id, suspended_reason, commission_rate, total_sales, updated_at`)
    .eq('id', session.shop!.id)
    .maybeSingle();

  const shop = data as unknown as Shop | null;
  if (!shop) notFound();

  return (
    <VendorShell shopName={shop.name} shopStatus={shop.status}>
      <PageHeader
        title="Shop profile"
        description="Your public storefront. Changes appear immediately."
        actions={
          <>
            <StatusBadge status={shop.status} />
            <Button asChild variant="outline" size="sm">
              <Link href={`/shops/${shop.slug}`} target="_blank">
                <ExternalLink className="size-4" /> View public page
              </Link>
            </Button>
          </>
        }
      />

      {shop.suspended_reason && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-destructive/30 bg-destructive/8 p-4 text-sm text-destructive"
        >
          <p className="font-medium">Your shop is suspended</p>
          <p className="mt-0.5">{shop.suspended_reason}</p>
        </div>
      )}

      <ShopProfileForm shop={shop} />
    </VendorShell>
  );
}
