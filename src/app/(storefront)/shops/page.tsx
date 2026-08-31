import type { Metadata } from 'next';
import { Store } from 'lucide-react';

import { listShops } from '@/lib/queries/catalog';
import { siteConfig } from '@/lib/config/site';
import { ShopCard } from '@/components/storefront/shop-card';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Suspense } from 'react';

export const metadata: Metadata = {
  title: 'All shops',
  description: `Discover the independent shops selling on ${siteConfig.name}.`,
  alternates: { canonical: '/shops' },
};

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string; sort?: string }>;
}

export default async function ShopsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? 1) || 1, 1);
  const sort = (['popular', 'newest', 'rating', 'name'] as const).includes(params.sort as never)
    ? (params.sort as 'popular' | 'newest' | 'rating' | 'name')
    : 'popular';

  const { shops, total, totalPages } = await listShops({ q: params.q, page, sort, limit: 24 });

  return (
    <div className="container py-8">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Shops</h1>
        <p className="mt-1 text-muted-foreground">
          {total} verified shop{total === 1 ? '' : 's'} on {siteConfig.name}.
        </p>
      </header>

      <form className="mb-6 flex flex-wrap gap-2" role="search">
        <Input
          name="q"
          defaultValue={params.q}
          placeholder="Search shops by name"
          className="h-10 max-w-xs"
          aria-label="Search shops"
        />
        <select
          name="sort"
          defaultValue={sort}
          className="h-10 rounded-md border border-input bg-card px-3 text-sm shadow-xs"
          aria-label="Sort shops"
        >
          <option value="popular">Most products</option>
          <option value="rating">Highest rated</option>
          <option value="newest">Newest</option>
          <option value="name">A–Z</option>
        </select>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {shops.length === 0 ? (
        <EmptyState
          icon={Store}
          title={params.q ? `No shops match “${params.q}”` : 'No shops yet'}
          description={
            params.q
              ? 'Try a shorter search, or browse the full list.'
              : 'Once a vendor application is approved, their shop appears here.'
          }
          action={params.q ? { label: 'Show all shops', href: '/shops' } : { label: 'Become a vendor', href: '/vendor/apply' }}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shops.map((shop) => (
              <ShopCard key={shop.id} shop={shop} />
            ))}
          </div>
          <Suspense fallback={null}>
            <Pagination page={page} totalPages={totalPages} className="mt-10" />
          </Suspense>
        </>
      )}
    </div>
  );
}
