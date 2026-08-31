'use client';

import * as React from 'react';

import { readRecentlyViewed, recordProductView } from '@/lib/guest-cart';
import { ProductRail } from '@/components/storefront/product-rail';
import { ProductCardSkeleton } from '@/components/ui/skeleton';
import type { CurrencyConfig } from '@/lib/config/currency';
import type { ProductCard } from '@/lib/queries/products';

/**
 * Recently viewed products.
 *
 * The history lives in the visitor's own browser and is never sent to the
 * server as a profile — only as a list of ids to hydrate, which returns nothing
 * but ordinary public product data. It works for signed-out visitors too.
 */
export function RecentlyViewed({
  currency,
  excludeId,
  title = 'Recently viewed',
  className,
}: {
  currency: CurrencyConfig;
  excludeId?: string;
  title?: string;
  className?: string;
}) {
  const [products, setProducts] = React.useState<ProductCard[] | null>(null);

  React.useEffect(() => {
    const ids = readRecentlyViewed(excludeId);
    if (!ids.length) {
      setProducts([]);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/products/cards', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ids }),
        });
        const data = (await res.json()) as { products: ProductCard[] };
        if (!cancelled) setProducts(data.products ?? []);
      } catch {
        if (!cancelled) setProducts([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [excludeId]);

  if (products === null) {
    return (
      <div className={className}>
        <div className="container">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (products.length < 2) return null;

  return (
    <ProductRail
      title={title}
      description="Pick up where you left off."
      products={products}
      currency={currency}
      className={className}
    />
  );
}

/** Records a view. Rendered on the product page; renders nothing itself. */
export function RecordProductView({ productId }: { productId: string }) {
  React.useEffect(() => {
    recordProductView(productId);
  }, [productId]);
  return null;
}
