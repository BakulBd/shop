import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { Scale, Star, Truck } from 'lucide-react';

import { createClient } from '@/lib/supabase/server';
import { MAX_COMPARE, siteConfig } from '@/lib/config/site';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { logError } from '@/lib/errors';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { CompareRestore } from '@/components/storefront/compare-restore';
import { CompareRemove } from '@/components/storefront/compare-remove';

export const metadata: Metadata = {
  title: 'Compare products',
  description: `Put products from any shop on ${siteConfig.name} side by side — price, stock, rating, delivery and full specifications.`,
  alternates: { canonical: '/compare' },
  // A comparison of arbitrary ids is not a page worth indexing.
  robots: { index: false, follow: true },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface AiProduct {
  id: string;
  name: string;
  slug: string;
  url: string;
  description: string | null;
  price: number;
  compare_at_price: number | null;
  discount_percent: number;
  availability: 'in_stock' | 'out_of_stock';
  stock: number | null;
  rating: number | null;
  review_count: number;
  sold_count: number;
  tags: string[] | null;
  specifications: Record<string, unknown> | null;
  images: string[];
  variants: { id: string; name: string; price: number }[];
  seller: { name: string; slug: string; rating: number | null; city: string | null };
  shipping: { fee: number; free_over: number; estimated_days: number };
}

interface CompareResult {
  products: AiProduct[];
  specification_keys: string[];
  compared: number;
}

/**
 * Side-by-side comparison.
 *
 * The figures come from `ai_compare()` — the same function the AI API and the
 * assistant use — so a shopper reading this table and an agent reading the API
 * can never be shown different prices.
 */
export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string }>;
}) {
  const { ids } = await searchParams;
  const requested = (ids ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => UUID.test(id))
    .slice(0, MAX_COMPARE);

  if (!requested.length) {
    return (
      <div className="container max-w-2xl py-12">
        {/* If the shortlist is in this browser, send them straight to it. */}
        <CompareRestore />
        <EmptyState
          icon={Scale}
          title="Nothing to compare yet"
          description={`Press Compare on any product and it joins a shortlist at the bottom of the screen. Add up to ${MAX_COMPARE}, from any shops, then see them side by side.`}
          action={{ label: 'Browse products', href: '/products' }}
          secondaryAction={{ label: 'Ask the assistant instead', href: '/assistant' }}
        />
      </div>
    );
  }

  const supabase = await createClient();
  const settings = await getSettings();
  const { data, error } = await supabase.rpc('ai_compare', { p_ids: requested });

  if (error) logError('compare.ai_compare', error);

  const result = (data as unknown as CompareResult | null) ?? {
    products: [],
    specification_keys: [],
    compared: 0,
  };
  const products = result.products ?? [];
  const money = (value: number) => formatMoney(value, settings.currency);

  if (!products.length) {
    return (
      <div className="container max-w-2xl py-12">
        <EmptyState
          icon={Scale}
          title="Those products are no longer available"
          description="Every product on the shortlist has since been removed or unpublished by its shop. Nothing here is out of date on purpose — the table only ever shows live listings."
          action={{ label: 'Browse products', href: '/products' }}
        />
      </div>
    );
  }

  const missing = requested.length - products.length;
  const cheapest = Math.min(...products.map((product) => product.price));
  const bestRated = Math.max(...products.map((product) => product.rating ?? 0));

  /** Only worth a row if the products actually differ on it. */
  const specKeys = (result.specification_keys ?? []).filter((key) => {
    const values = products.map((product) => String(product.specifications?.[key] ?? ''));
    return values.some(Boolean);
  });

  const rows: { label: string; render: (product: AiProduct) => React.ReactNode }[] = [
    {
      label: 'Price',
      render: (product) => (
        <div>
          <span className="font-display text-lg font-bold">{money(product.price)}</span>
          {product.compare_at_price && product.compare_at_price > product.price && (
            <span className="ml-2 text-sm text-muted-foreground line-through">
              {money(product.compare_at_price)}
            </span>
          )}
          {product.price === cheapest && products.length > 1 && (
            <Badge variant="success" className="mt-1.5 block w-fit">
              Lowest price
            </Badge>
          )}
        </div>
      ),
    },
    {
      label: 'Discount',
      render: (product) =>
        product.discount_percent > 0 ? (
          <Badge variant="destructive">{product.discount_percent}% off</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      label: 'Availability',
      render: (product) =>
        product.availability === 'in_stock' ? (
          <span className="text-success">
            In stock
            {typeof product.stock === 'number' && product.stock <= 5 && (
              <span className="text-muted-foreground"> · only {product.stock} left</span>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground">Out of stock</span>
        ),
    },
    {
      label: 'Rating',
      render: (product) =>
        product.review_count > 0 ? (
          <span className="flex items-center gap-1.5">
            <Star className="size-3.5 fill-warning text-warning" aria-hidden="true" />
            <span className="font-medium">{Number(product.rating).toFixed(1)}</span>
            <span className="text-muted-foreground">({product.review_count})</span>
            {Number(product.rating) === bestRated && bestRated > 0 && products.length > 1 && (
              <Badge variant="muted">Best rated</Badge>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground">No reviews yet</span>
        ),
    },
    {
      label: 'Sold',
      render: (product) =>
        product.sold_count > 0 ? (
          `${product.sold_count.toLocaleString()} sold`
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      label: 'Shop',
      render: (product) => (
        <Link href={`/shops/${product.seller.slug}`} className="hover:text-primary">
          {product.seller.name}
          {product.seller.city && (
            <span className="block text-xs text-muted-foreground">{product.seller.city}</span>
          )}
        </Link>
      ),
    },
    {
      label: 'Delivery',
      render: (product) => (
        <span className="flex items-start gap-1.5">
          <Truck className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            {product.price >= product.shipping.free_over && product.shipping.free_over > 0
              ? 'Free delivery'
              : money(product.shipping.fee)}
            <span className="block text-xs text-muted-foreground">
              about {product.shipping.estimated_days} days
            </span>
          </span>
        </span>
      ),
    },
    {
      label: 'Options',
      render: (product) =>
        product.variants.length ? (
          `${product.variants.length} variant${product.variants.length === 1 ? '' : 's'}`
        ) : (
          <span className="text-muted-foreground">Single option</span>
        ),
    },
    ...specKeys.map((key) => ({
      label: key,
      render: (product: AiProduct) => {
        const value = product.specifications?.[key];
        return value === undefined || value === null || value === '' ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          String(value)
        );
      },
    })),
  ];

  return (
    <div className="container py-8">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Comparing {products.length} product{products.length === 1 ? '' : 's'}
        </h1>
        <p className="mt-1.5 text-muted-foreground">
          Prices, stock and ratings are read live as this page loads — not cached from when you
          added them.
        </p>
        {missing > 0 && (
          <p className="mt-2 text-sm text-warning">
            {missing} product{missing === 1 ? ' is' : 's are'} no longer listed and has been left
            out.
          </p>
        )}
      </header>

      <div className="-mx-4 overflow-x-auto px-4 scrollbar-thin sm:mx-0 sm:px-0">
        <table className="w-full min-w-[38rem] border-separate border-spacing-0">
          <caption className="sr-only">
            Side-by-side comparison of {products.map((product) => product.name).join(', ')}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-32 sm:w-40" />
              {products.map((product) => (
                <th
                  key={product.id}
                  scope="col"
                  className="border-b p-3 align-top text-left font-normal"
                >
                  <div className="relative">
                    <CompareRemove id={product.id} name={product.name} />
                    <Link href={`/products/${product.slug}`} className="group block">
                      <span className="block aspect-square w-full max-w-[9rem] overflow-hidden rounded-lg bg-muted">
                        {product.images?.[0] ? (
                          <Image
                            src={product.images[0]}
                            alt=""
                            width={200}
                            height={200}
                            className="size-full object-cover transition-transform group-hover:scale-105"
                          />
                        ) : null}
                      </span>
                      <span className="mt-2 block font-medium leading-snug group-hover:text-primary">
                        {product.name}
                      </span>
                    </Link>
                  </div>
                  <Button asChild size="sm" className="mt-3 w-full max-w-[9rem]">
                    <Link href={`/products/${product.slug}`}>View product</Link>
                  </Button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.map((row, index) => (
              <tr key={row.label} className={index % 2 ? 'bg-muted/30' : undefined}>
                <th
                  scope="row"
                  className="p-3 text-left align-top text-sm font-medium capitalize text-muted-foreground"
                >
                  {row.label.replace(/_/g, ' ')}
                </th>
                {products.map((product) => (
                  <td key={product.id} className="p-3 align-top text-sm">
                    {row.render(product)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-6 text-sm text-muted-foreground">
        Every shop here is independent, so delivery is charged per shop when you buy from more than
        one.{' '}
        <Link href="/help/shipping" className="font-medium text-foreground hover:underline">
          How delivery works
        </Link>
      </p>
    </div>
  );
}
