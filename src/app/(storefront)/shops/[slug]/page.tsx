import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CalendarDays, Mail, MapPin, Package, PackageSearch, Phone, Store } from 'lucide-react';

import { getShopBySlug, getShopCategories } from '@/lib/queries/catalog';
import { searchProducts } from '@/lib/queries/products';
import { getWishlistProductIds } from '@/lib/queries/cart';
import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';
import { absoluteUrl, formatDate } from '@/lib/utils';
import { breadcrumbLd, itemListLd, jsonLdScript, shopLd } from '@/lib/seo/structured-data';
import { productSearchSchema } from '@/lib/validations/commerce';
import { Badge } from '@/components/ui/badge';
import { Rating } from '@/components/ui/rating';
import { Separator } from '@/components/ui/separator';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { ProductCard } from '@/components/storefront/product-card';
import { SortSelect } from '@/components/storefront/product-filters';
import { Suspense } from 'react';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const shop = await getShopBySlug(slug);
  if (!shop) return { title: 'Shop not found', robots: { index: false, follow: false } };

  const description = shop.description ?? `Browse products from ${shop.name} on ${siteConfig.name}.`;

  return {
    title: shop.name,
    description,
    alternates: { canonical: `/shops/${shop.slug}` },
    openGraph: {
      type: 'website',
      title: shop.name,
      description,
      url: absoluteUrl(`/shops/${shop.slug}`),
      images: shop.banner_url ? [{ url: shop.banner_url }] : undefined,
    },
  };
}

export default async function ShopPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const shop = await getShopBySlug(slug);
  if (!shop) notFound();

  const raw = await searchParams;
  const parsed = productSearchSchema.safeParse(raw);
  const query = parsed.success ? parsed.data : productSearchSchema.parse({});

  const [{ products, total, totalPages }, categories, settings, wishlist] = await Promise.all([
    searchProducts({ ...query, shopIds: [shop.id] }),
    getShopCategories(shop.id),
    getSettings(),
    getWishlistProductIds(),
  ]);

  const structuredData = [
    shopLd(shop, settings),
    breadcrumbLd([
      { name: 'Home', url: '/' },
      { name: 'Shops', url: '/shops' },
      { name: shop.name, url: `/shops/${shop.slug}` },
    ]),
    itemListLd(products, { name: `Products from ${shop.name}`, url: `/shops/${shop.slug}` }),
  ];

  const activeCategory = typeof raw.category === 'string' ? raw.category : undefined;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(structuredData)} />

      {/* Banner */}
      <div className="relative h-36 overflow-hidden bg-gradient-to-br from-primary/15 via-muted to-accent/10 sm:h-56">
        {shop.banner_url && (
          <Image src={shop.banner_url} alt="" fill priority sizes="100vw" className="object-cover" />
        )}
      </div>

      <div className="container">
        <nav aria-label="Breadcrumb" className="sr-only">
          <Link href="/">Home</Link> / <Link href="/shops">Shops</Link> / {shop.name}
        </nav>

        <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end">
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-background bg-card shadow-md sm:size-28">
            {shop.logo_url ? (
              <Image src={shop.logo_url} alt="" width={112} height={112} className="size-full object-cover" />
            ) : (
              <Store className="size-8 text-muted-foreground" aria-hidden="true" />
            )}
          </div>

          <div className="flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold sm:text-3xl">{shop.name}</h1>
              <Badge variant="success">Verified</Badge>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <Rating value={Number(shop.rating_average)} count={shop.rating_count} size="md" showValue />
              <span className="flex items-center gap-1">
                <Package className="size-3.5" /> {shop.product_count} products
              </span>
              {shop.city && (
                <span className="flex items-center gap-1">
                  <MapPin className="size-3.5" /> {shop.city}
                  {shop.country ? `, ${shop.country}` : ''}
                </span>
              )}
              {shop.approved_at && (
                <span className="flex items-center gap-1">
                  <CalendarDays className="size-3.5" /> Selling since {formatDate(shop.approved_at, { month: 'long', year: 'numeric', day: undefined })}
                </span>
              )}
            </div>
          </div>
        </div>

        {shop.description && (
          <p className="mt-5 max-w-3xl text-pretty text-muted-foreground">{shop.description}</p>
        )}

        {(shop.email || shop.phone) && (
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            {shop.email && (
              <a href={`mailto:${shop.email}`} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                <Mail className="size-3.5" /> {shop.email}
              </a>
            )}
            {shop.phone && (
              <a href={`tel:${shop.phone.replace(/\s/g, '')}`} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                <Phone className="size-3.5" /> {shop.phone}
              </a>
            )}
          </div>
        )}

        <nav
          aria-hidden="true"
          className="mt-6 flex flex-wrap items-center gap-1 text-sm text-muted-foreground"
        >
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/shops" className="hover:text-foreground">
            Shops
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-foreground">{shop.name}</span>
        </nav>

        <Separator className="my-6" />

        {/* Category chips scoped to this shop */}
        {categories.length > 0 && (
          <nav aria-label="Shop categories" className="mb-6 flex flex-wrap gap-2">
            <Link
              href={`/shops/${shop.slug}`}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                !activeCategory ? 'border-primary bg-primary-soft font-medium text-primary' : 'hover:bg-muted'
              }`}
            >
              All products
            </Link>
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/shops/${shop.slug}?category=${category.slug}`}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  activeCategory === category.slug
                    ? 'border-primary bg-primary-soft font-medium text-primary'
                    : 'hover:bg-muted'
                }`}
              >
                {category.name}
              </Link>
            ))}
          </nav>
        )}

        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {total} product{total === 1 ? '' : 's'}
          </p>
          <Suspense fallback={null}>
            <SortSelect />
          </Suspense>
        </div>

        {products.length === 0 ? (
          <EmptyState
            icon={PackageSearch}
            title="Nothing listed here yet"
            description={`${shop.name} has not published products matching this view. Try clearing the filter or browse the whole marketplace.`}
            action={{ label: 'All products', href: '/products' }}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {products.map((product, i) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  currency={settings.currency}
                  wishlisted={wishlist.has(product.id)}
                  showShop={false}
                  priority={i < 5}
                />
              ))}
            </div>
            <Suspense fallback={null}>
              <Pagination page={query.page} totalPages={totalPages} className="mt-10" />
            </Suspense>
          </>
        )}
      </div>

      <div className="h-12" />
    </>
  );
}
