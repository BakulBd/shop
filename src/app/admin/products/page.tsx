import Link from 'next/link';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Package, Search } from 'lucide-react';

import { requireAdmin, sessionCan } from '@/lib/auth/session';
import { listAllProducts } from '@/lib/queries/admin';
import { getSettings } from '@/lib/config/settings';
import { AdminShell } from '@/components/dashboard/admin-nav';
import { PageHeader } from '@/components/dashboard/shell';
import { ProductModerationTable } from '@/components/dashboard/product-moderation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';

export const metadata: Metadata = { title: 'Products' };

const TABS = [
  { value: '', label: 'All' },
  { value: 'pending_review', label: 'Awaiting review' },
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Drafts' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'archived', label: 'Archived' },
];

interface PageProps {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}

export default async function AdminProductsPage({ searchParams }: PageProps) {
  const session = await requireAdmin('products.read');
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);

  const [{ products, total, totalPages }, settings] = await Promise.all([
    listAllProducts({ q: params.q, status: params.status || undefined, page, limit: 20 }),
    getSettings(),
  ]);

  return (
    <AdminShell role={session.profile!.role} permissions={session.permissions}>
      <PageHeader
        title="Products"
        description={`${total} product${total === 1 ? '' : 's'} across every shop.${
          settings.moderation.product_approval_required ? ' Moderation is on.' : ''
        }`}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Filter products" className="flex flex-wrap gap-1.5">
          {TABS.map((tab) => {
            const active = (params.status ?? '') === tab.value;
            const query = new URLSearchParams();
            if (tab.value) query.set('status', tab.value);
            if (params.q) query.set('q', params.q);
            return (
              <Link
                key={tab.value || 'all'}
                href={`/admin/products${query.toString() ? `?${query}` : ''}`}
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
              placeholder="Product name"
              className="h-9 w-44 pl-8 sm:w-56"
              aria-label="Search products"
            />
          </div>
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      </div>

      <ProductModerationTable
        products={products}
        currency={settings.currency}
        canModerate={sessionCan(session, 'products.moderate')}
        empty={
          <EmptyState
            icon={Package}
            title={params.q ? `Nothing matches “${params.q}”` : 'No products in this view'}
            description={
              params.status === 'pending_review'
                ? 'Nothing is waiting for approval right now.'
                : 'Vendors add products from their own dashboards; they appear here as soon as they are saved.'
            }
            action={{ label: 'Show all products', href: '/admin/products' }}
          />
        }
      />

      <Suspense fallback={null}>
        <Pagination page={page} totalPages={totalPages} className="mt-8" />
      </Suspense>
    </AdminShell>
  );
}
