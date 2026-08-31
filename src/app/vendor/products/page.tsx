import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PackagePlus, Plus, Search } from 'lucide-react';

import { requireVendor } from '@/lib/auth/session';
import { listVendorProducts } from '@/lib/queries/vendor';
import { getSettings } from '@/lib/config/settings';
import { createClient } from '@/lib/supabase/server';
import { VendorShell } from '@/components/dashboard/vendor-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { VendorProductTable } from '@/components/dashboard/product-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import type { ProductStatus } from '@/types/database';

export const metadata: Metadata = { title: 'Products' };

const TABS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Drafts' },
  { value: 'pending_review', label: 'In review' },
  { value: 'archived', label: 'Archived' },
];

interface PageProps {
  searchParams: Promise<{ q?: string; status?: string; page?: string; category?: string }>;
}

export default async function VendorProductsPage({ searchParams }: PageProps) {
  const session = await requireVendor('/vendor/products');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const status = TABS.some((t) => t.value && t.value === params.status)
    ? (params.status as ProductStatus)
    : undefined;

  const [{ products, total, totalPages }, settings] = await Promise.all([
    listVendorProducts({
      shopId: session.shop!.id,
      q: params.q,
      status,
      categoryId: params.category,
      page,
      limit: 20,
    }),
    getSettings(),
  ]);

  // Fetch the primary image for the visible page only — never for the catalogue.
  const supabase = await createClient();
  const { data: imageRows } = products.length
    ? await supabase
        .from('product_images')
        .select('product_id, image_url, is_primary, sort_order')
        .in('product_id', products.map((p) => p.id))
    : { data: [] };

  const imageByProduct = new Map<string, string>();
  for (const row of ((imageRows ?? []) as unknown as {
    product_id: string;
    image_url: string;
    is_primary: boolean;
    sort_order: number;
  }[]).sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)) {
    if (!imageByProduct.has(row.product_id)) imageByProduct.set(row.product_id, row.image_url);
  }

  const rows = products.map((p) => ({ ...p, primary_image: imageByProduct.get(p.id) ?? null }));

  return (
    <VendorShell shopName={session.shop!.name} shopStatus={session.shop!.status}>
      <PageHeader
        title="Products"
        description={`${total} product${total === 1 ? '' : 's'} in your catalogue.`}
        actions={
          <Button asChild size="sm">
            <Link href="/vendor/products/new">
              <Plus className="size-4" /> Add product
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = (params.status ?? '') === tab.value;
            const query = new URLSearchParams();
            if (tab.value) query.set('status', tab.value);
            if (params.q) query.set('q', params.q);
            return (
              <Link
                key={tab.value || 'all'}
                href={`/vendor/products${query.toString() ? `?${query}` : ''}`}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  active ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <form className="ml-auto flex gap-2" role="search">
          {params.status && <input type="hidden" name="status" value={params.status} />}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              defaultValue={params.q}
              placeholder="Search your products"
              className="h-9 w-48 pl-8 sm:w-56"
              aria-label="Search products"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      </div>

      <VendorProductTable
        products={rows}
        currency={settings.currency}
        empty={
          <EmptyState
            icon={PackagePlus}
            title={params.q ? `Nothing matches “${params.q}”` : 'No products here yet'}
            description={
              params.q
                ? 'Try a shorter search, or clear the status filter.'
                : status
                  ? 'Nothing in this status. Switch tabs to see the rest of your catalogue.'
                  : 'Add your first product — you can save it as a draft and publish when you are ready.'
            }
            action={{ label: 'Add a product', href: '/vendor/products/new' }}
            secondaryAction={params.q ? { label: 'Clear search', href: '/vendor/products' } : undefined}
          />
        }
      />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </VendorShell>
  );
}
