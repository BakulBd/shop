import { createClient } from '@/lib/supabase/server';
import { createPublicClient } from '@/lib/supabase/public';
import { logError } from '@/lib/errors';

/**
 * Flash sales and the honest persuasion layer.
 *
 * Every number these return is a count of something that happened. There is no
 * path here that can produce a decorative figure, which is the point — see the
 * header of migration 0033.
 */

export interface FlashSaleItem {
  product_id: string;
  name: string;
  slug: string;
  sale_price: number;
  original_price: number;
  stock: number;
  /** Null when the campaign has no unit cap. */
  remaining: number | null;
  image_url: string | null;
}

export interface FlashSale {
  id: string;
  title: string;
  subtitle: string | null;
  slug: string;
  starts_at: string;
  ends_at: string;
  accent: string | null;
  item_count: number;
  best_discount: number;
  items: FlashSaleItem[];
}

export async function getLiveFlashSales(limit = 2): Promise<FlashSale[]> {
  // The public client: this is anonymous data and using it keeps the homepage
  // cacheable rather than forcing a per-user render.
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc('live_flash_sales', { p_limit: limit });
  if (error) {
    logError('queries.getLiveFlashSales', error);
    return [];
  }
  return (data ?? []) as unknown as FlashSale[];
}

export interface ProductSignals {
  low_stock: boolean;
  stock: number | null;
  sold_24h: number;
  /** Suppressed below three, because "1 viewing" is not social proof. */
  viewing_now: number | null;
  in_carts: number | null;
  sold_total: number;
  rating: number | null;
  rating_count: number;
  is_new: boolean;
  price: {
    price: number;
    compare_at_price: number | null;
    on_sale: boolean;
    flash_sale?: {
      id: string;
      title: string;
      slug: string;
      ends_at: string;
      remaining: number | null;
      quantity_limit: number | null;
    };
  };
}

export async function getProductSignals(productId: string): Promise<ProductSignals | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('product_signals', { p_product_id: productId });
  if (error) {
    logError('queries.getProductSignals', error, { productId });
    return null;
  }
  const signals = data as unknown as ProductSignals;
  return signals && Object.keys(signals).length ? signals : null;
}
