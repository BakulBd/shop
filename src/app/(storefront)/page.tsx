import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Store, Tag } from 'lucide-react';

import {
  getCachedBanners, getCachedCounts, getCachedFeaturedCategories, getCachedFeaturedShops,
  getCachedRails,
} from '@/lib/queries/cached';
import { getWishlistProductIds } from '@/lib/queries/cart';
import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';
import { jsonLdScript, organizationLd, websiteLd } from '@/lib/seo/structured-data';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Hero } from '@/components/storefront/hero';
import { FlashSaleBanner } from '@/components/storefront/flash-sale-banner';
import { getLiveFlashSales } from '@/lib/queries/merchandising';
import { CategoryCard } from '@/components/storefront/category-card';
import { ProductRail } from '@/components/storefront/product-rail';
import { ShopCard } from '@/components/storefront/shop-card';
import { RecentlyViewed } from '@/components/storefront/recently-viewed';

export const metadata: Metadata = {
  title: `${siteConfig.name} — ${siteConfig.description}`,
  description: siteConfig.description,
  alternates: { canonical: '/' },
};

/*
 * The page renders per-request because the wishlist state is per-visitor, but
 * everything else on it is identical for everyone — so the catalogue half is
 * cached across requests and only the wishlist lookup is per-user.
 */

export default async function HomePage() {
  const [rails, heroBanners, secondaryBanners, categories, shops, counts, settings, wishlist] =
    await Promise.all([
      getCachedRails(10),
      getCachedBanners('home_hero'),
      getCachedBanners('home_secondary'),
      getCachedFeaturedCategories(8),
      getCachedFeaturedShops(6),
      getCachedCounts(),
      getSettings(),
      getWishlistProductIds(),
    ]);

  // Deliberately outside the cached block: a campaign that ended two minutes
  // ago must not still be on the homepage because a cache had not expired.
  const flashSales = await getLiveFlashSales(2);

  const currency = settings.currency;
  const hasCatalogue =
    rails.featured.length + rails.trending.length + rails.new_arrivals.length > 0;

  const structuredData = [organizationLd(settings), websiteLd(settings)];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(structuredData)} />

      <Hero banner={heroBanners[0]} stats={counts} />

      {flashSales.length > 0 && (
        <section className="container space-y-4 py-8" aria-label="Flash sales">
          {flashSales.map((sale) => (
            <FlashSaleBanner key={sale.id} sale={sale} currency={currency} />
          ))}
        </section>
      )}

      {categories.length > 0 && (
        <section className="py-8 sm:py-10" aria-labelledby="shop-by-category">
          <div className="container">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 id="shop-by-category" className="font-display text-xl font-bold sm:text-2xl">
                  Shop by category
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Start broad, then narrow with filters.
                </p>
              </div>
              <Link
                href="/categories"
                className="group flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                All categories
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {categories.map((category) => (
                <CategoryCard key={category.id} category={category} />
              ))}
            </div>
          </div>
        </section>
      )}

      {!hasCatalogue && (
        <div className="container py-12">
          <EmptyState
            icon={Tag}
            title="The catalogue is empty"
            description="Once vendors are approved and start listing, their products appear here automatically. Seed the demo data or approve your first vendor to get going."
            action={{ label: 'Open the admin dashboard', href: '/admin' }}
            secondaryAction={{ label: 'Apply as a vendor', href: '/vendor/apply' }}
          />
        </div>
      )}

      <ProductRail
        title="Featured this week"
        description="Hand-picked by our team."
        href="/products?featured=1"
        products={rails.featured}
        currency={currency}
        wishlisted={wishlist}
      />

      <ProductRail
        title="Deals worth catching"
        description="Reduced right now — while stock lasts."
        href="/products?on_sale=1&sort=discount"
        products={rails.deals}
        currency={currency}
        wishlisted={wishlist}
        className="bg-muted/40"
      />

      <ProductRail
        title="Trending"
        description="What everyone is buying."
        href="/products?sort=popular"
        products={rails.trending}
        currency={currency}
        wishlisted={wishlist}
      />

      {shops.length > 0 && (
        <section className="border-y bg-muted/40 py-10" aria-labelledby="featured-shops">
          <div className="container">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 id="featured-shops" className="font-display text-xl font-bold sm:text-2xl">
                  Shops worth following
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Independent sellers, verified before their first sale.
                </p>
              </div>
              <Link
                href="/shops"
                className="group flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                All shops
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => (
                <ShopCard key={shop.id} shop={shop} />
              ))}
            </div>
          </div>
        </section>
      )}

      <ProductRail
        title="New arrivals"
        description="Just listed by our vendors."
        href="/products?sort=newest"
        products={rails.new_arrivals}
        currency={currency}
        wishlisted={wishlist}
      />

      <ProductRail
        title="Top rated"
        description="The products shoppers score highest."
        href="/products?sort=rating"
        products={rails.top_rated}
        currency={currency}
        wishlisted={wishlist}
        className="bg-muted/40"
      />

      <RecentlyViewed currency={currency} className="border-t" />

      {/* Vendor recruitment */}
      <section className="py-12">
        <div className="container">
          <div className="overflow-hidden rounded-2xl border bg-card">
            <div className="grid items-center gap-8 p-8 sm:p-10 lg:grid-cols-[1.4fr_1fr]">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
                  <Store className="size-3.5" /> For sellers
                </p>
                <h2 className="mt-4 font-display text-2xl font-bold sm:text-3xl">
                  {secondaryBanners[0]?.title ?? 'Open your shop in minutes'}
                </h2>
                <p className="mt-3 max-w-xl text-muted-foreground">
                  {secondaryBanners[0]?.subtitle ??
                    'List products, manage stock, print nothing. You keep your own storefront page, your own coupons and a dashboard that shows exactly what sold.'}
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button asChild size="lg">
                    <Link href={secondaryBanners[0]?.link ?? '/vendor/apply'}>
                      {secondaryBanners[0]?.cta_label ?? 'Apply to sell'}
                      <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link href="/help/selling">How it works</Link>
                  </Button>
                </div>
              </div>

              <ul className="grid gap-3 text-sm">
                {[
                  'No listing fees — you only pay when you sell.',
                  'Your own public shop page and coupon codes.',
                  'Stock, orders and revenue in one dashboard.',
                  'Customers pay cash on delivery today; card support is wired in.',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5 rounded-lg bg-muted/60 p-3">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
