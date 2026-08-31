import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { cn } from '@/lib/utils';
import { ProductCard } from '@/components/storefront/product-card';
import type { CurrencyConfig } from '@/lib/config/currency';
import type { ProductCard as ProductCardData } from '@/lib/queries/products';

/**
 * A horizontal rail on small screens, a grid on large ones — so a phone gets a
 * swipeable row instead of a very tall column.
 */
export function ProductRail({
  title,
  description,
  href,
  products,
  currency,
  wishlisted,
  className,
}: {
  title: string;
  description?: string;
  href?: string;
  products: ProductCardData[];
  currency?: CurrencyConfig;
  wishlisted?: Set<string>;
  className?: string;
}) {
  if (!products.length) return null;

  return (
    <section className={cn('py-8 sm:py-10', className)} aria-labelledby={`rail-${title.replace(/\s+/g, '-').toLowerCase()}`}>
      <div className="container">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2
              id={`rail-${title.replace(/\s+/g, '-').toLowerCase()}`}
              className="font-display text-xl font-bold sm:text-2xl"
            >
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          {href && (
            <Link
              href={href}
              className="group flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              See all
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>

        <div className="-mx-4 mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4 xl:grid-cols-5">
          {products.slice(0, 10).map((product, i) => (
            <ProductCard
              key={product.id}
              product={product}
              currency={currency}
              wishlisted={wishlisted?.has(product.id)}
              priority={i < 4}
              className="w-[46vw] shrink-0 snap-start sm:w-auto"
            />
          ))}
        </div>
      </div>
    </section>
  );
}
