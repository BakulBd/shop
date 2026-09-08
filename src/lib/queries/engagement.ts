import { createClient } from '@/lib/supabase/server';
import { createPublicClient } from '@/lib/supabase/public';
import { logError } from '@/lib/errors';

export interface ReviewRow {
  id: string;
  rating: number;
  title: string | null;
  content: string | null;
  images: string[];
  created_at: string;
  verified_purchase: boolean;
  helpful_count: number;
  unhelpful_count: number;
  vendor_reply: string | null;
  vendor_replied_at: string | null;
  author: string;
  avatar_url: string | null;
  /** Which way this reader already voted, so the button reflects it. */
  my_vote: boolean | null;
}

export interface ReviewPage {
  total: number;
  reviews: ReviewRow[];
  breakdown: Record<string, number>;
  with_photos: number;
}

export type ReviewSort = 'helpful' | 'recent' | 'rating_high' | 'rating_low';

export async function getReviewPage(
  productId: string,
  options: { sort?: ReviewSort; rating?: number | null; withPhotos?: boolean; page?: number } = {},
): Promise<ReviewPage> {
  const supabase = await createClient();
  const limit = 8;
  const { data, error } = await supabase.rpc('product_reviews_page', {
    p_product_id: productId,
    p_sort: options.sort ?? 'helpful',
    p_rating: options.rating ?? null,
    p_with_photos: options.withPhotos ?? false,
    p_limit: limit,
    p_offset: ((options.page ?? 1) - 1) * limit,
  });

  if (error) {
    logError('queries.getReviewPage', error, { productId });
    return { total: 0, reviews: [], breakdown: {}, with_photos: 0 };
  }
  return data as unknown as ReviewPage;
}

export interface PricePoint {
  day: string;
  price: number;
  was_flash: boolean;
}

export interface PriceHistory {
  days: number;
  points: PricePoint[];
  changes: number;
  tracking_since: string | null;
  current: number;
  lowest: number | null;
  highest: number | null;
  /** The figure the EU Omnibus Directive requires a discount to be measured against. */
  lowest_30d: number | null;
  is_lowest_ever: boolean;
  genuine_discount: number;
}

export async function getPriceHistory(
  productId: string,
  days = 90,
): Promise<PriceHistory | null> {
  // Public data, so the anonymous client keeps the product page cacheable.
  const supabase = createPublicClient();
  const { data, error } = await supabase.rpc('price_history_for', {
    p_product_id: productId,
    p_days: days,
  });
  if (error) {
    logError('queries.getPriceHistory', error, { productId });
    return null;
  }
  return (data as unknown as PriceHistory) ?? null;
}

export interface LoyaltyBalance {
  available: number;
  pending: number;
  lifetime_earned: number;
  lifetime_spent: number;
  next_available_at: string | null;
  next_expiry: string | null;
  enabled: boolean;
  point_value: number;
  min_redeem: number;
}

export async function getLoyaltyBalance(): Promise<LoyaltyBalance | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('loyalty_balance');
  if (error) {
    logError('queries.getLoyaltyBalance', error);
    return null;
  }
  return data as unknown as LoyaltyBalance;
}

export interface LoyaltyEntry {
  id: number;
  points: number;
  reason: string;
  note: string | null;
  available_at: string;
  expires_at: string | null;
  created_at: string;
  order: { order_number: string } | null;
}

export async function getLoyaltyLedger(limit = 50): Promise<LoyaltyEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('loyalty_ledger')
    .select('id, points, reason, note, available_at, expires_at, created_at, order:orders(order_number)')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logError('queries.getLoyaltyLedger', error);
    return [];
  }
  return (data ?? []) as unknown as LoyaltyEntry[];
}
