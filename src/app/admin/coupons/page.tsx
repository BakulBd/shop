import type { Metadata } from 'next';
import { Info } from 'lucide-react';

import { requireAdmin } from '@/lib/auth/session';
import { listAllCoupons } from '@/lib/queries/admin';
import { getSettings } from '@/lib/config/settings';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { CouponManager } from '@/components/forms/coupon-manager';

export const metadata: Metadata = { title: 'Coupons' };

export default async function AdminCouponsPage() {
  const session = await requireAdmin('coupons.write');
  const [coupons, settings] = await Promise.all([listAllCoupons(), getSettings()]);

  const platform = coupons.filter((c) => !c.shop_id).length;
  const vendor = coupons.length - platform;

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Coupons"
        description={`${platform} platform-wide, ${vendor} created by vendors.`}
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Codes you create here apply across every shop. Vendor codes are always restricted to their
          own shop by a database trigger — a vendor cannot create a platform-wide discount even by
          crafting the request by hand.
        </p>
      </div>

      <CouponManager coupons={coupons} currency={settings.currency} scope="admin" />
    </AdminShell>
  );
}
