'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Loader2, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';

import { cn, discountPercent } from '@/lib/utils';
import { addToCart } from '@/lib/actions/cart';
import { addToGuestCart } from '@/lib/guest-cart';
import { useAuth } from '@/components/auth-context';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Price } from '@/components/ui/price';
import { Rating } from '@/components/ui/rating';
import { WishlistButton } from '@/components/storefront/wishlist-button';
import { ProductImageFallback } from '@/components/graphics/placeholder';
import { TopSheen } from '@/components/graphics/patterns';
import type { CurrencyConfig } from '@/lib/config/currency';
import type { ProductCard as ProductCardData } from '@/lib/queries/products';

interface ProductCardProps {
  product: ProductCardData & { has_variants?: boolean };
  currency?: CurrencyConfig;
  wishlisted?: boolean;
  showShop?: boolean;
  priority?: boolean;
  className?: string;
}

export function ProductCard({
  product,
  currency,
  wishlisted = false,
  showShop = true,
  priority = false,
  className,
}: ProductCardProps) {
  const { isAuthenticated } = useAuth();
  const [adding, setAdding] = React.useState(false);
  const off = discountPercent(product.price, product.compare_at_price);
  const soldOut = product.stock_quantity !== undefined && product.stock_quantity <= 0;

  async function handleAdd(event: React.MouseEvent) {
    event.preventDefault();
    if (adding) return;

    // A product with options always needs the detail page.
    if (product.has_variants) {
      window.location.href = `/products/${product.slug}`;
      return;
    }

    // Signed-out visitors get a local basket, priced from the catalogue when
    // the cart renders and merged into their account when they sign in.
    if (!isAuthenticated) {
      addToGuestCart(product.id, null, 1);
      toast.success('Added to cart', { description: product.name });
      return;
    }

    setAdding(true);
    try {
      const result = await addToCart({ product_id: product.id, quantity: 1 });
      if (result.ok) {
        toast.success('Added to cart', { description: product.name });
      } else if (/choose an option/i.test(result.error)) {
        window.location.href = `/products/${product.slug}`;
      } else {
        toast.error(result.error);
      }
    } finally {
      setAdding(false);
    }
  }

  return (
    <article
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-xl border bg-card',
        'transition-[transform,box-shadow,border-color] duration-200 ease-out',
        'hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg',
        'focus-within:-translate-y-1 focus-within:border-primary/30 focus-within:shadow-lg',
        className,
      )}
    >
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-muted"
        aria-label={product.name}
      >
        {product.image_url ? (
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            priority={priority}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          // Generated from the product's own id, so it is stable across pages
          // and no two listings look alike.
          <ProductImageFallback seed={product.id} label={product.shop_name ?? undefined} />
        )}

        {/* A soft floor under the badges so they stay readable on a pale photo. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/15 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />

        <div className="absolute left-2 top-2 flex flex-col gap-1">
          {off !== null && (
            <Badge variant="default" className="bg-accent text-accent-foreground shadow-sm">
              −{off}%
            </Badge>
          )}
          {product.featured && off === null && (
            <Badge variant="secondary" className="shadow-sm">
              Featured
            </Badge>
          )}
        </div>

        {soldOut && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/70">
            <Badge variant="muted" className="text-sm">
              Out of stock
            </Badge>
          </div>
        )}
      </Link>

      <TopSheen />

      <div className="absolute right-2 top-2">
        <WishlistButton productId={product.id} initialSaved={wishlisted} />
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
        {showShop && product.shop_slug && (
          <Link
            href={`/shops/${product.shop_slug}`}
            className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground hover:text-primary"
          >
            {product.shop_name}
          </Link>
        )}

        <h3 className="line-clamp-2 text-sm font-medium leading-snug">
          <Link href={`/products/${product.slug}`} className="after:absolute after:inset-0 after:content-['']">
            {product.name}
          </Link>
        </h3>

        {product.rating_count > 0 ? (
          <Rating value={product.rating_average} count={product.rating_count} />
        ) : (
          <span className="text-xs text-muted-foreground">New arrival</span>
        )}

        <div className="mt-auto flex items-end justify-between gap-2 pt-1.5">
          <Price amount={product.price} compareAt={product.compare_at_price} currency={currency} showBadge={false} />

          {!soldOut && (
            <Button
              size="icon-sm"
              variant="secondary"
              onClick={handleAdd}
              disabled={adding}
              aria-label={`Add ${product.name} to cart`}
              className="relative z-10 shrink-0"
            >
              {adding ? <Loader2 className="size-4 animate-spin" /> : <ShoppingBag className="size-4" />}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
