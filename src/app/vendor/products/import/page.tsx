import type { Metadata } from 'next';

import { requireVendor } from '@/lib/auth/session';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { CatalogImportExport } from '@/components/dashboard/catalog-io';

export const metadata: Metadata = { title: 'Import & export' };

export default async function VendorImportPage() {
  const session = await requireVendor('/vendor/products/import');
  const shop = session.shop!;

  return (
    <VendorShell shopName={shop.name} shopStatus={shop.status}>
      <PageHeader
        title="Import & export"
        description="Move your whole catalogue in or out as a spreadsheet."
        backHref="/vendor/products"
      />
      <CatalogImportExport shopSlug={shop.slug} />
    </VendorShell>
  );
}
