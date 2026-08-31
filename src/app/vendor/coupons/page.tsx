import type { Metadata } from 'next';
import { Info } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { listVendorCoupons } from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { CouponManager } from '@/components/forms/coupon-manager';
import { EmptyState } from '@/components/ui/empty-state';

export const metadata: Metadata = { title: 'Coupons' };

export default async function VendorCouponsPage() {
  const session = await requireVendor('/vendor/coupons');
  const [coupons, settings] = await Promise.all([
    listVendorCoupons(session.shop!.id),
    getSettings(),
  ]);

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Coupons"
        description="Discount codes customers can enter at checkout."
      />

      {!settings.features.vendor_coupons ? (
        <EmptyState
          icon={Info}
          title="Vendor coupons are switched off"
          description="An administrator has disabled vendor-created coupons on this marketplace. Platform-wide codes still apply to your products."
        />
      ) : (
        <>
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>
              Your codes only discount <strong>your</strong> items, even when the customer&rsquo;s
              basket contains other shops. Every rule below — minimum spend, usage limits, expiry —
              is enforced by the database at checkout, not by the browser.
            </p>
          </div>

          <CouponManager coupons={coupons} currency={settings.currency} scope="vendor" />
        </>
      )}
    </VendorShell>
  );
}
