import type { Metadata } from 'next';

import { requireVendor } from '@/lib/auth/session';
import { getVendorCustomers } from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import {
  VendorCustomersTable, type VendorCustomerRow,
} from '@/components/dashboard/customers-table';

export const metadata: Metadata = { title: 'Customers' };

export default async function VendorCustomersPage() {
  const session = await requireVendor('/vendor/customers');
  const [customers, settings] = await Promise.all([getVendorCustomers(100), getSettings()]);

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Customers"
        description="People who have bought from your shop. Contact details appear on each order, not here."
      />
      <VendorCustomersTable
        customers={customers as VendorCustomerRow[]}
        currency={settings.currency}
      />
    </VendorShell>
  );
}
