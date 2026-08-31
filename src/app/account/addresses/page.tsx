import type { Metadata } from 'next';

import { getMyAddresses } from '@/lib/queries/orders';
import { PageHeader } from '@/components/dashboard/shell';
import { AddressManager } from '@/components/forms/address-manager';
import type { Address } from '@/types/database';

export const metadata: Metadata = { title: 'Addresses' };

export default async function AddressesPage() {
  const addresses = (await getMyAddresses()) as unknown as Address[];

  return (
    <>
      <PageHeader
        title="Delivery addresses"
        description="Saved addresses appear at checkout. Your default is selected automatically."
      />
      <AddressManager addresses={addresses} />
    </>
  );
}
