import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight, PackageSearch, SearchX } from 'lucide-react';

import { searchProducts } from '@/lib/queries/products';
import { getCategoryWithDescendants, getFlatCategories, listShops } from '@/lib/queries/catalog';
import { getWishlistProductIds } from '@/lib/queries/cart';
import { getSettings } from '@/lib/config/settings';
import { productSearchSchema } from '@/lib/validations/commerce';
import {
  breadcrumbLd, collectionPageLd, itemListLd, jsonLdScript,
} from '@/lib/seo/structured-data';
import { siteConfig } from '@/lib/config/site';
import { ProductCard } from '@/components/storefront/product-card';
import { ProductFilters, SortSelect } from '@/components/storefront/product-filters';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { ProductGridSkeleton } from '@/components/ui/skeleton';
import { ProductRail } from '@/components/storefront/product-rail';
import { RecentlyViewed } from '@/components/storefront/recently-viewed';
import { TrackEvent } from '@/components/shared/track-event';
import { getStorefrontRails } from '@/lib/queries/products';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q : undefined;

  const title = q ? `Search results for “${q}”` : 'All products';
  return {
    title,
    description: q
      ? `Products matching “${q}” across every shop on ${siteConfig.name}.`
      : `Browse every product on ${siteConfig.name} — filter by category, shop, price and rating.`,
    alternates: { canonical: q ? `/products?q=${encodeURIComponent(q)}` : '/products' },
    // Filtered permutations are near-infinite; only the clean views get indexed.
    robots: Object.keys(params).length > 1 ? { index: false, follow: true } : undefined,
  };
}

export default async function ProductsPage({ searchParams }: PageProps) {
  const raw = await searchParams;
  const parsed = productSearchSchema.safeParse(raw);
  const params = parsed.success ? parsed.data : productSearchSchema.parse({});

  // Resolve slugs to ids, expanding a category to its whole subtree.
  const [categoryTree, shopList] = await Promise.all([
    params.category ? getCategoryWithDescendants(params.category) : Promise.resolve(null),
    params.shop ? listShops({ q: undefined, limit: 200 }) : Promise.resolve(null),
  ]);

  const shopId = params.shop
    ? shopList?.shops.find((s) => s.slug === params.shop)?.id
    : undefined;

  const [{ products, total, totalPages }, allCategories, allShops, settings, wishlist] =
    await Promise.all([
      searchProducts({
        ...params,
        categoryIds: categoryTree?.ids,
        shopIds: shopId ? [shopId] : undefined,
      }),
      getFlatCategories(),
      listShops({ limit: 60, sort: 'popular' }),
      getSettings(),
      getWishlistProductIds(),
    ]);

  const heading = params.q
    ? `Results for “${params.q}”`
    : categoryTree
      ? categoryTree.category.name
      : 'All products';

  const structuredData = [
    breadcrumbLd([
      { name: 'Home', url: '/' },
      ...(categoryTree
        ? [
            { name: 'Categories', url: '/categories' },
            { name: categoryTree.category.name, url: `/categories/${categoryTree.category.slug}` },
          ]
        : [{ name: 'Products', url: '/products' }]),
    ]),
    ...(products.length
      ? [itemListLd(products, { name: heading, url: '/products' })]
      : []),
    ...(categoryTree ? [collectionPageLd(categoryTree.category)] : []),
  ];

  return (
    <div className="container py-6 sm:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(structuredData)} />

      {params.q && (
        <TrackEvent
          type={total === 0 ? 'search.no_results' : 'product.searched'}
          value={total}
          metadata={{ query: params.q, filtered: Boolean(params.category || params.shop) }}
        />
      )}

      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        {categoryTree ? (
          <>
            <Link href="/categories" className="hover:text-foreground">
              Categories
            </Link>
            <ChevronRight className="size-3.5" aria-hidden="true" />
            <span className="font-medium text-foreground">{categoryTree.category.name}</span>
          </>
        ) : (
          <span className="font-medium text-foreground">
            {params.q ? 'Search' : 'All products'}
          </span>
        )}
      </nav>

      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{heading}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {total === 0
            ? 'Nothing matched those filters.'
            : `${total} product${total === 1 ? '' : 's'} across ${allShops.total} shop${allShops.total === 1 ? '' : 's'}.`}
        </p>
      </header>

      <div className="flex gap-8">
        <Suspense fallback={<div className="hidden w-64 shrink-0 lg:block" />}>
          <ProductFilters
            categories={allCategories.map((c) => ({ id: c.id, slug: c.slug, name: c.name }))}
            shops={allShops.shops.map((s) => ({ id: s.id, slug: s.slug, name: s.name }))}
            currency={settings.currency}
            priceBounds={{ min: 0, max: 100000 }}
            totalResults={total}
          />
        </Suspense>

        <div className="min-w-0 flex-1">
          <div className="mb-4 flex items-center justify-between gap-3">
            <Suspense fallback={null}>
              <div className="lg:hidden">
                <ProductFilters
                  categories={allCategories.map((c) => ({ id: c.id, slug: c.slug, name: c.name }))}
                  shops={allShops.shops.map((s) => ({ id: s.id, slug: s.slug, name: s.name }))}
                  currency={settings.currency}
                  priceBounds={{ min: 0, max: 100000 }}
                  totalResults={total}
                />
              </div>
            </Suspense>
            <div className="ml-auto">
              <Suspense fallback={null}>
                <SortSelect />
              </Suspense>
            </div>
          </div>

          <Suspense fallback={<ProductGridSkeleton />}>
            {products.length === 0 ? (
              <div className="space-y-10">
                <EmptyState
                  icon={params.q ? SearchX : PackageSearch}
                  title={params.q ? `No results for “${params.q}”` : 'No products match those filters'}
                  description={
                    params.q
                      ? 'We even allowed for typos and still found nothing. Try fewer words, or browse a category instead.'
                      : 'Loosen a filter — widen the price range or clear the category — and try again.'
                  }
                  action={{ label: 'Clear filters', href: '/products' }}
                  secondaryAction={{ label: 'Browse categories', href: '/categories' }}
                />

                {/* A dead end is worse than a suggestion. */}
                <FallbackSuggestions currency={settings.currency} wishlist={wishlist} />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                  {products.map((product, i) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      currency={settings.currency}
                      wishlisted={wishlist.has(product.id)}
                      priority={i < 4}
                    />
                  ))}
                </div>

                <Suspense fallback={null}>
                  <Pagination page={params.page} totalPages={totalPages} className="mt-10" />
                </Suspense>
              </>
            )}
          </Suspense>
        </div>
      </div>

      <RecentlyViewed currency={settings.currency} className="-mx-4 mt-10 sm:mx-0" />
    </div>
  );
}

/** Trending products, shown when a search or filter combination finds nothing. */
async function FallbackSuggestions({
  currency,
  wishlist,
}: {
  currency: Awaited<ReturnType<typeof getSettings>>['currency'];
  wishlist: Set<string>;
}) {
  const rails = await getStorefrontRails(10);
  const products = rails.trending.length ? rails.trending : rails.featured;
  if (!products.length) return null;

  return (
    <ProductRail
      title="Popular right now"
      description="What other shoppers are buying today."
      href="/products?sort=popular"
      products={products}
      currency={currency}
      wishlisted={wishlist}
      className="-mx-4 sm:mx-0"
    />
  );
}
