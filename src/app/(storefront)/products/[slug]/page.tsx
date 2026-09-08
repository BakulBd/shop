import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ChevronRight, Package, ShieldCheck, Store, Truck, Undo2 } from 'lucide-react';

import {
  getAlsoBought, getFrequentlyBoughtTogether, getProductBySlug, getProductQuestions, getProductReviews, getShopProducts, getSimilarProducts,
} from '@/lib/queries/products';
import { getWishlistProductIds } from '@/lib/queries/cart';
import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';
import { absoluteUrl, truncate } from '@/lib/utils';
import { breadcrumbLd, jsonLdScript, productLd } from '@/lib/seo/structured-data';
import { Badge } from '@/components/ui/badge';
import { Rating } from '@/components/ui/rating';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ProductDetailClient } from '@/components/storefront/product-detail-client';
import { ProductRail } from '@/components/storefront/product-rail';
import { ReviewSummary, WriteReviewDialog } from '@/components/storefront/reviews';
import { ReviewBoard } from '@/components/storefront/review-list';
import { PriceHistoryChart } from '@/components/storefront/price-history';
import { FrequentlyBoughtTogether } from '@/components/storefront/frequently-bought';
import { RecentlyViewed, RecordProductView } from '@/components/storefront/recently-viewed';
import { ShareButton } from '@/components/storefront/share-button';
import { TrackEvent } from '@/components/shared/track-event';
import { ProductQuestions } from '@/components/storefront/product-questions';
import { FlashSaleNotice, ProductSignalRow } from '@/components/storefront/product-signals';
import { Countdown } from '@/components/storefront/countdown';
import { getProductSignals } from '@/lib/queries/merchandising';
import { getPriceHistory, getReviewPage } from '@/lib/queries/engagement';
import { CompareToggle } from '@/components/storefront/compare-toggle';
import { PriceAlertButton } from '@/components/storefront/price-alert-button';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    return { title: 'Product not found', robots: { index: false, follow: false } };
  }

  const description =
    product.meta_description ||
    product.short_description ||
    (product.description ? truncate(product.description, 155) : `${product.name} from ${product.shop.name}.`);

  const image = product.images[0]?.image_url;

  return {
    title: product.meta_title || product.name,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      type: 'website',
      title: product.name,
      description,
      url: absoluteUrl(`/products/${product.slug}`),
      siteName: siteConfig.name,
      // The generated card carries the live price and rating; the raw photo is
      // kept as a secondary image for clients that prefer a square crop.
      images: [
        { url: absoluteUrl(`/products/${product.slug}/opengraph-image`), width: 1200, height: 630, alt: product.name },
        ...(image ? [{ url: image, width: 900, height: 900, alt: product.name }] : []),
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: product.name,
      description,
      images: [absoluteUrl(`/products/${product.slug}/opengraph-image`)],
    },
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const [
    { reviews, total: reviewTotal, breakdown },
    alsoBought,
    bundle,
    shopProducts,
    settings,
    wishlist,
  ] = await Promise.all([
    getProductReviews(product.id, 8),
    getAlsoBought(product.id, 10),
    getFrequentlyBoughtTogether(product.id, 3),
    getShopProducts(product.shop.id, product.id, 6),
    getSettings(),
    getWishlistProductIds(),
  ]);

  // Discovery that does not need order history, and the questions a shopper
  // wants answered before buying rather than after.
  const [similar, questions, signals, reviewPage, priceHistory] = await Promise.all([
    getSimilarProducts(product.id, 8),
    getProductQuestions(product.id, 10),
    getProductSignals(product.id),
    getReviewPage(product.id),
    getPriceHistory(product.id, 90),
  ]);



  // One source of truth for the facts: the same values the /api/ai endpoints
  // return, so a crawler, an agent and a person are never told different things.
  const structuredData = [
    productLd({ product, settings, reviews }),
    breadcrumbLd([
      { name: 'Home', url: '/' },
      { name: 'Products', url: '/products' },
      ...(product.category
        ? [{ name: product.category.name, url: `/categories/${product.category.slug}` }]
        : []),
      { name: product.name, url: `/products/${product.slug}` },
    ]),
  ];

  const specs = Object.entries(product.attributes ?? {});

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdScript(structuredData)} />

      <TrackEvent type="product.viewed" entityType="product" entityId={product.id} value={Number(product.price)} />

      <div className="container py-6 sm:py-8">
        <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">Home</Link>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <Link href="/products" className="hover:text-foreground">Products</Link>
          {product.category && (
            <>
              <ChevronRight className="size-3.5" aria-hidden="true" />
              <Link href={`/categories/${product.category.slug}`} className="hover:text-foreground">
                {product.category.name}
              </Link>
            </>
          )}
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <span className="truncate font-medium text-foreground">{product.name}</span>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
          <div>
            <header className="mb-5 lg:hidden">
              <ProductHeading product={product} />
            </header>

            <ProductDetailClient
              productId={product.id}
              productName={product.name}
              images={product.images}
              variants={product.variants}
              basePrice={Number(product.price)}
              baseCompareAt={product.compare_at_price === null ? null : Number(product.compare_at_price)}
              baseStock={product.stock_quantity}
              trackInventory={product.track_inventory}
              allowBackorder={product.allow_backorder}
              lowStockThreshold={product.low_stock_threshold}
              currency={settings.currency}
              wishlisted={wishlist.has(product.id)}
            />

            {/* Only rendered when there is something true to say. */}
            <div className="mt-5 space-y-3">
              <FlashSaleNotice signals={signals}>
                {signals?.price.flash_sale && (
                  <Countdown
                    endsAt={signals.price.flash_sale.ends_at}
                    className="font-display text-sm font-bold text-destructive"
                  />
                )}
              </FlashSaleNotice>
              <ProductSignalRow signals={signals} />
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <CompareToggle
                product={{
                  id: product.id,
                  name: product.name,
                  slug: product.slug,
                  image: product.images[0]?.image_url ?? null,
                }}
              />
              <PriceAlertButton
                productId={product.id}
                productName={product.name}
                currentPrice={Number(product.price)}
                currency={settings.currency}
              />
            </div>

            {bundle.items.length > 0 && (
              <div className="mt-8">
                <FrequentlyBoughtTogether
                  anchor={{
                    id: product.id,
                    name: product.name,
                    slug: product.slug,
                    price: Number(product.price),
                    compare_at_price:
                      product.compare_at_price === null ? null : Number(product.compare_at_price),
                    image_url: product.images[0]?.image_url ?? null,
                    stock_quantity: product.stock_quantity,
                    has_variants: product.has_variants,
                    shop_name: product.shop.name,
                  }}
                  source={bundle.source}
                  suggestions={bundle.items.map((item) => ({
                    id: item.id,
                    name: item.name,
                    slug: item.slug,
                    price: Number(item.price),
                    compare_at_price:
                      item.compare_at_price === null ? null : Number(item.compare_at_price),
                    image_url: item.image_url,
                    stock_quantity: item.stock_quantity ?? 0,
                    has_variants: item.has_variants,
                    shop_name: item.shop_name,
                  }))}
                  currency={settings.currency}
                />
              </div>
            )}

            {/* Details */}
            <section className="mt-10">
              <Tabs defaultValue="description">
                <TabsList>
                  <TabsTrigger value="description">Description</TabsTrigger>
                  {specs.length > 0 && <TabsTrigger value="specs">Specifications</TabsTrigger>}
                  <TabsTrigger value="delivery">Delivery &amp; returns</TabsTrigger>
                  <TabsTrigger value="reviews">Reviews ({reviewTotal})</TabsTrigger>
                  <TabsTrigger value="questions">Questions ({questions.length})</TabsTrigger>
                </TabsList>

                <TabsContent keepMounted value="description">
                  {product.description ? (
                    <div className="prose prose-sm max-w-none whitespace-pre-line text-muted-foreground dark:prose-invert">
                      {product.description}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      The vendor has not added a description for this product yet.
                    </p>
                  )}

                  {product.tags.length > 0 && (
                    <div className="mt-5 flex flex-wrap gap-1.5">
                      {product.tags.map((tag) => (
                        <Link key={tag} href={`/products?q=${encodeURIComponent(tag)}`}>
                          <Badge variant="muted" className="hover:bg-muted/70">#{tag}</Badge>
                        </Link>
                      ))}
                    </div>
                  )}
                </TabsContent>

                {specs.length > 0 && (
                  <TabsContent keepMounted value="specs">
                    <dl className="divide-y rounded-xl border">
                      {specs.map(([key, value]) => (
                        <div key={key} className="grid grid-cols-2 gap-4 px-4 py-3 text-sm">
                          <dt className="font-medium">{key}</dt>
                          <dd className="text-muted-foreground">{String(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  </TabsContent>
                )}

                <TabsContent keepMounted value="delivery">
                  <ul className="space-y-4">
                    {[
                      {
                        icon: Truck,
                        title: `Delivered in about ${settings.delivery.estimated_days} days`,
                        copy: settings.delivery.free_over > 0
                          ? `Free delivery on orders over ${settings.currency.symbol}${settings.delivery.free_over.toLocaleString()}.`
                          : 'Delivery is calculated at checkout.',
                      },
                      {
                        icon: Undo2,
                        title: 'Cancel while it is being prepared',
                        copy: 'Free cancellation until the shop marks your order as packed.',
                      },
                      {
                        icon: ShieldCheck,
                        title: 'Buyer protection',
                        copy: 'Pay on delivery. Report a problem and our team will step in.',
                      },
                    ].map(({ icon: Icon, title, copy }) => (
                      <li key={title} className="flex gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                          <Icon className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-medium">{title}</p>
                          <p className="text-sm text-muted-foreground">{copy}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </TabsContent>

                <TabsContent keepMounted value="reviews" className="space-y-6">
                  <ReviewSummary
                    average={Number(product.rating_average)}
                    count={product.rating_count}
                    breakdown={breakdown}
                  />
                  <div className="flex justify-end">
                    <WriteReviewDialog productId={product.id} productName={product.name} />
                  </div>
                  <ReviewBoard productId={product.id} initial={reviewPage} />
                  <div className="mt-6">
                    <PriceHistoryChart history={priceHistory} currency={settings.currency} />
                  </div>
                </TabsContent>

                <TabsContent keepMounted value="questions">
                  <ProductQuestions
                    productId={product.id}
                    productName={product.name}
                    questions={questions}
                  />
                </TabsContent>
              </Tabs>
            </section>
          </div>

          {/* Sticky purchase context */}
          <aside className="hidden lg:block">
            <div className="sticky top-32 space-y-5">
              <ProductHeading product={product} />

              <Separator />

              <Link
                href={`/shops/${product.shop.slug}`}
                className="flex items-center gap-3 rounded-xl border p-3 transition-colors hover:border-primary/30 hover:bg-muted/50"
              >
                <Avatar className="size-11">
                  {product.shop.logo_url && <AvatarImage src={product.shop.logo_url} alt="" />}
                  <AvatarFallback>
                    <Store className="size-4" />
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{product.shop.name}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <Rating value={Number(product.shop.rating_average)} count={product.shop.rating_count} />
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Package className="size-3" /> {product.shop.product_count} products
                  </p>
                </div>
              </Link>

              <div className="flex items-center justify-between gap-3">
                {product.sku ? (
                  <p className="text-xs text-muted-foreground">
                    SKU <span className="font-mono">{product.sku}</span>
                  </p>
                ) : (
                  <span />
                )}
                <ShareButton title={product.name} text={product.short_description ?? undefined} />
              </div>
            </div>
          </aside>
        </div>
      </div>

      {alsoBought.length > 0 && (
        <ProductRail
          title="Customers also bought"
          description="Based on what other shoppers ordered together."
          products={alsoBought}
          currency={settings.currency}
          wishlisted={wishlist}
          className="border-t bg-muted/40"
        />
      )}

      {similar.length > 0 && (
        <ProductRail
          title="Similar products"
          description="Comparable options across the marketplace, by category, price and features."
          products={similar}
          currency={settings.currency}
          wishlisted={wishlist}
          className={alsoBought.length > 0 ? undefined : 'border-t bg-muted/40'}
        />
      )}

      {shopProducts.length > 0 && (
        <ProductRail
          title={`More from ${product.shop.name}`}
          href={`/shops/${product.shop.slug}`}
          products={shopProducts}
          currency={settings.currency}
          wishlisted={wishlist}
        />
      )}

      <RecentlyViewed
        currency={settings.currency}
        excludeId={product.id}
        className="border-t bg-muted/40"
      />

      {/* Records this view in the visitor's own browser; renders nothing. */}
      <RecordProductView productId={product.id} />
    </>
  );
}

function ProductHeading({
  product,
}: {
  product: Awaited<ReturnType<typeof getProductBySlug>>;
}) {
  if (!product) return null;
  return (
    <div>
      <Link
        href={`/shops/${product.shop.slug}`}
        className="text-xs font-semibold uppercase tracking-wide text-primary hover:underline"
      >
        {product.shop.name}
      </Link>
      <h1 className="mt-1.5 text-balance font-display text-2xl font-bold leading-tight sm:text-3xl">
        {product.name}
      </h1>
      {product.short_description && (
        <p className="mt-2 text-sm text-muted-foreground">{product.short_description}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Rating value={Number(product.rating_average)} count={product.rating_count} size="md" showValue />
        {product.sold_count > 0 && (
          <span className="text-sm text-muted-foreground">{product.sold_count} sold</span>
        )}
      </div>
    </div>
  );
}
