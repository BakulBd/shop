import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ExternalLink } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { getVendorProduct } from '@/lib/queries/vendor';
import { getFlatCategories } from '@/lib/queries/catalog';
import { getSettings } from '@/lib/config/settings';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ProductForm } from '@/components/forms/product-form';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';

export const metadata: Metadata = { title: 'Edit product' };

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditProductPage({ params }: PageProps) {
  const { id } = await params;
  const session = await requireVendor(`/vendor/products/${id}/edit`);

  // `vendor_products` carries an ownership predicate, so another vendor's id
  // simply returns nothing — there is no cross-shop edit path to exploit.
  const [product, categories, settings] = await Promise.all([
    getVendorProduct(id),
    getFlatCategories(),
    getSettings(),
  ]);

  if (!product || product.shop_id !== session.shop!.id) notFound();

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title={product.name}
        description="Changes go live as soon as you save."
        backHref="/vendor/products"
        actions={
          <>
            <StatusBadge status={product.status} />
            {product.status === 'active' && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/products/${product.slug}`} target="_blank">
                  <ExternalLink className="size-4" /> View live
                </Link>
              </Button>
            )}
          </>
        }
      />
      <ProductForm
        shopId={session.shop!.id}
        categories={categories}
        currency={settings.currency}
        product={product}
        moderationOn={settings.moderation.product_approval_required}
      />
    </VendorShell>
  );
}
