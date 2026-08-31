import type { Metadata } from 'next';
import { Heart } from 'lucide-react';

import { getWishlist } from '@/lib/queries/cart';
import { getSession } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { EmptyState } from '@/components/ui/empty-state';
import { ProductCard } from '@/components/storefront/product-card';
import { CartRecommendations } from '@/components/storefront/cart-recommendations';

export const metadata: Metadata = {
  title: 'Your wishlist',
  robots: { index: false, follow: false },
};

export default async function WishlistPage() {
  const [session, items, settings] = await Promise.all([getSession(), getWishlist(), getSettings()]);

  if (!session.user) {
    return (
      <>
        <div className="container py-12">
          <EmptyState
            icon={Heart}
            title="Sign in to save products"
            description="A wishlist needs an account so it follows you between devices — and so we can tell you when something you saved drops in price or comes back in stock."
            action={{ label: 'Sign in', href: '/login?next=%2Fwishlist' }}
            secondaryAction={{ label: 'Create an account', href: '/register?next=%2Fwishlist' }}
          />
        </div>
        {/* Never end on a dead page. */}
        <CartRecommendations />
      </>
    );
  }

  type Row = {
    id: string;
    product: {
      id: string; name: string; slug: string; price: number; compare_at_price: number | null;
      stock_quantity: number; rating_average: number; rating_count: number; status: string;
      images: { image_url: string; is_primary: boolean; sort_order: number }[];
      shop: { id: string; name: string; slug: string; status: string };
    };
  };

  const products = (items as unknown as Row[])
    .filter((row) => row.product.status === 'active' && row.product.shop.status === 'active')
    .map((row) => ({
      id: row.product.id,
      name: row.product.name,
      slug: row.product.slug,
      price: Number(row.product.price),
      compare_at_price: row.product.compare_at_price === null ? null : Number(row.product.compare_at_price),
      rating_average: Number(row.product.rating_average),
      rating_count: row.product.rating_count,
      stock_quantity: row.product.stock_quantity,
      image_url:
        row.product.images
          ?.slice()
          .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)[0]
          ?.image_url ?? null,
      shop_name: row.product.shop.name,
      shop_slug: row.product.shop.slug,
    }));

  const unavailable = items.length - products.length;

  return (
    <div className="container py-8">
      <h1 className="font-display text-2xl font-bold sm:text-3xl">Your wishlist</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {products.length} saved item{products.length === 1 ? '' : 's'}
        {unavailable > 0 && ` · ${unavailable} no longer available`}
      </p>

      <div className="mt-6">
        {products.length === 0 ? (
          <>
            <EmptyState
              icon={Heart}
              title="Nothing saved yet"
              description="Tap the heart on any product to keep it here. We will tell you if the price drops or it comes back in stock."
              action={{ label: 'Browse products', href: '/products' }}
            />
            <CartRecommendations className="mt-10" />
          </>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                currency={settings.currency}
                wishlisted
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
