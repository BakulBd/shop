import type { Metadata } from 'next';

import { requireVendor } from '@/lib/auth/session';
import { getFlatCategories } from '@/lib/queries/catalog';
import { getSettings } from '@/lib/config/settings';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ProductForm } from '@/components/forms/product-form';

export const metadata: Metadata = { title: 'Add product' };

export default async function NewProductPage() {
  const session = await requireVendor('/vendor/products/new');
  const [categories, settings] = await Promise.all([getFlatCategories(), getSettings()]);

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Add a product"
        description="Save as a draft while you work — nothing is public until you set it to active."
        backHref="/vendor/products"
      />
      <ProductForm
        shopId={session.shop!.id}
        categories={categories}
        currency={settings.currency}
        moderationOn={settings.moderation.product_approval_required}
      />
    </VendorShell>
  );
}
