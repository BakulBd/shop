import { getRecommendedForMe } from '@/lib/queries/products';
import { getSettings } from '@/lib/config/settings';
import { getWishlistProductIds } from '@/lib/queries/cart';
import { ProductRail } from '@/components/storefront/product-rail';

/**
 * "You may also like" under the cart.
 *
 * For a signed-in shopper this is drawn from the categories in their own cart,
 * wishlist and order history. For a guest it falls back to what is genuinely
 * trending — no cross-user profiling either way.
 */
export async function CartRecommendations({ className }: { className?: string }) {
  const [products, settings, wishlist] = await Promise.all([
    getRecommendedForMe(10),
    getSettings(),
    getWishlistProductIds(),
  ]);

  if (!products.length) return null;

  return (
    <ProductRail
      title="You may also like"
      description="Based on what is in your basket and what you have saved."
      products={products}
      currency={settings.currency}
      wishlisted={wishlist}
      className={className}
    />
  );
}
