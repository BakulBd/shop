import 'server-only';

import { unstable_cache } from 'next/cache';

import { createPublicClient } from '@/lib/supabase/public';
import { logError } from '@/lib/errors';
import type { Banner, Category, Shop } from '@/types/database';
import type { ProductCard } from '@/lib/queries/products';
import { CATEGORY_COLUMNS, SHOP_CARD_COLUMNS } from '@/lib/queries/columns';

/**
 * Shared, user-independent storefront data.
 *
 * The homepage has to render dynamically because the wishlist state is
 * per-visitor — but the catalogue behind it is identical for everyone. These
 * helpers cache that shared half across requests, so a busy homepage costs one
 * set of queries per revalidation window rather than one set per visitor.
 *
 * They use the cookie-free client deliberately: caching anything that varies by
 * session would be a data-leak waiting to happen.
 */

const TAG = 'storefront';
const REVALIDATE = 120;

export const getCachedRails = unstable_cache(
  async (limit = 10) => {
    try {
      const supabase = createPublicClient();
      const { data, error } = await supabase.rpc('storefront_rails', { p_limit: limit });
      if (error) throw error;
      return data as Record<'featured' | 'trending' | 'new_arrivals' | 'deals' | 'top_rated', ProductCard[]>;
    } catch (error) {
      logError('cached.rails', error);
      return { featured: [], trending: [], new_arrivals: [], deals: [], top_rated: [] };
    }
  },
  ['storefront-rails'],
  { revalidate: REVALIDATE, tags: [TAG] },
);

export const getCachedFeaturedCategories = unstable_cache(
  async (limit = 8) => {
    try {
      const supabase = createPublicClient();
      const { data, error } = await supabase
        .from('categories')
        .select(CATEGORY_COLUMNS)
        .eq('status', 'active')
        .is('parent_id', null)
        .order('featured', { ascending: false })
        .order('sort_order')
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as unknown as Category[];
    } catch (error) {
      logError('cached.featuredCategories', error);
      return [];
    }
  },
  ['storefront-featured-categories'],
  { revalidate: REVALIDATE, tags: [TAG] },
);

export const getCachedFeaturedShops = unstable_cache(
  async (limit = 6) => {
    try {
      const supabase = createPublicClient();
      const { data, error } = await supabase
        .from('shops')
        .select(SHOP_CARD_COLUMNS)
        .eq('status', 'active')
        .gt('product_count', 0)
        .order('rating_average', { ascending: false })
        .order('product_count', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as unknown as Shop[];
    } catch (error) {
      logError('cached.featuredShops', error);
      return [];
    }
  },
  ['storefront-featured-shops'],
  { revalidate: REVALIDATE, tags: [TAG] },
);

export const getCachedBanners = unstable_cache(
  async (placement: string) => {
    try {
      const supabase = createPublicClient();
      const { data, error } = await supabase
        .from('banners')
        .select('id, title, subtitle, image_url, link, cta_label, placement, sort_order, status')
        .eq('placement', placement)
        .eq('status', 'active')
        .order('sort_order');
      if (error) throw error;
      return (data ?? []) as unknown as Banner[];
    } catch (error) {
      logError('cached.banners', error);
      return [];
    }
  },
  ['storefront-banners'],
  { revalidate: REVALIDATE, tags: [TAG] },
);

export const getCachedCounts = unstable_cache(
  async () => {
    try {
      const supabase = createPublicClient();
      const [shops, products, categories] = await Promise.all([
        supabase.from('shops').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('categories').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      ]);
      return {
        shops: shops.count ?? 0,
        products: products.count ?? 0,
        categories: categories.count ?? 0,
      };
    } catch (error) {
      logError('cached.counts', error);
      return { shops: 0, products: 0, categories: 0 };
    }
  },
  ['storefront-counts'],
  { revalidate: REVALIDATE, tags: [TAG] },
);
