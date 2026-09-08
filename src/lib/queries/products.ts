import 'server-only';

import { cache } from 'react';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import {
  IMAGE_COLUMNS, PRODUCT_DETAIL_COLUMNS, REVIEW_COLUMNS, VARIANT_COLUMNS,
} from '@/lib/queries/columns';
import type {
  Product, ProductImage, ProductVariant, Review, SearchProductRow, SearchSuggestion,
} from '@/types/database';
import type { ProductSearchParams } from '@/lib/validations/commerce';

export const PAGE_SIZE = 20;

export interface ProductCard {
  id: string;
  name: string;
  slug: string;
  price: number;
  compare_at_price: number | null;
  rating_average: number;
  rating_count: number;
  sold_count?: number;
  stock_quantity?: number;
  featured?: boolean;
  image_url: string | null;
  shop_name: string;
  shop_slug: string;
}

/**
 * Storefront search.
 *
 * Filtering, sorting, ranking and counting all happen inside `search_products`
 * so the browser never receives more than one page of rows.
 */
export async function searchProducts(
  params: ProductSearchParams & { categoryIds?: string[]; shopIds?: string[] },
): Promise<{ products: ProductCard[]; total: number; totalPages: number }> {
  const supabase = await createClient();
  const offset = (params.page - 1) * PAGE_SIZE;

  const { data, error } = await supabase.rpc('search_products', {
    p_query: params.q ?? null,
    p_category_ids: params.categoryIds?.length ? params.categoryIds : null,
    p_shop_ids: params.shopIds?.length ? params.shopIds : null,
    p_min_price: params.min_price ?? null,
    p_max_price: params.max_price ?? null,
    p_min_rating: params.rating ?? null,
    p_in_stock: params.in_stock ?? null,
    p_on_sale: params.on_sale ?? null,
    p_featured: params.featured ?? null,
    p_sort: params.sort,
    p_limit: PAGE_SIZE,
    p_offset: offset,
  });

  if (error) {
    logError('queries.searchProducts', error);
    return { products: [], total: 0, totalPages: 0 };
  }

  const rows = (data ?? []) as SearchProductRow[];
  const total = rows.length ? Number(rows[0].total_count) : 0;

  return {
    products: rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      price: Number(r.price),
      compare_at_price: r.compare_at_price === null ? null : Number(r.compare_at_price),
      rating_average: Number(r.rating_average),
      rating_count: r.rating_count,
      sold_count: r.sold_count,
      stock_quantity: r.stock_quantity,
      featured: r.featured,
      image_url: r.image_url,
      shop_name: r.shop_name,
      shop_slug: r.shop_slug,
    })),
    total,
    totalPages: Math.ceil(total / PAGE_SIZE),
  };
}

export async function getSearchSuggestions(query: string): Promise<SearchSuggestion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('search_suggestions', { p_query: query, p_limit: 8 });
  if (error) {
    logError('queries.getSearchSuggestions', error);
    return [];
  }
  return (data ?? []) as SearchSuggestion[];
}

/** Homepage rails, all five in a single round trip. */
export const getStorefrontRails = cache(async (limit = 10) => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('storefront_rails', { p_limit: limit });
  if (error) {
    logError('queries.getStorefrontRails', error);
    return { featured: [], trending: [], new_arrivals: [], deals: [], top_rated: [] };
  }
  return data as Record<'featured' | 'trending' | 'new_arrivals' | 'deals' | 'top_rated', ProductCard[]>;
});

export interface ProductDetail extends Product {
  images: ProductImage[];
  variants: ProductVariant[];
  shop: { id: string; name: string; slug: string; logo_url: string | null; rating_average: number; rating_count: number; product_count: number; city: string | null };
  category: { id: string; name: string; slug: string } | null;
}

export const getProductBySlug = cache(async (slug: string): Promise<ProductDetail | null> => {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('products')
    .select(
      `${PRODUCT_DETAIL_COLUMNS},
       images:product_images(${IMAGE_COLUMNS}),
       variants:product_variants(${VARIANT_COLUMNS}),
       shop:shops!inner(id, name, slug, logo_url, rating_average, rating_count, product_count, city, status),
       category:categories(id, name, slug)`,
    )
    .eq('slug', slug)
    .eq('status', 'active')
    .eq('shops.status', 'active')
    .maybeSingle();

  if (error) {
    logError('queries.getProductBySlug', error, { slug });
    return null;
  }
  if (!data) return null;

  const product = data as unknown as ProductDetail;
  product.images = (product.images ?? []).sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
  product.variants = (product.variants ?? [])
    .filter((v) => v.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);

  return product;
});

export async function getProductReviews(productId: string, limit = 10, offset = 0) {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from('reviews')
    .select(`${REVIEW_COLUMNS}, author:public_profiles!reviews_user_id_fkey(id, full_name, avatar_url)`, { count: 'exact' })
    .eq('product_id', productId)
    .eq('status', 'approved')
    .order('verified_purchase', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    logError('queries.getProductReviews', error, { productId });
    return { reviews: [], total: 0, breakdown: [0, 0, 0, 0, 0] };
  }

  const reviews = (data ?? []) as unknown as (Review & {
    author: { id: string; full_name: string | null; avatar_url: string | null } | null;
  })[];

  // Star distribution for the ratings summary.
  const { data: all } = await supabase
    .from('reviews')
    .select('rating')
    .eq('product_id', productId)
    .eq('status', 'approved');

  const breakdown = [0, 0, 0, 0, 0];
  for (const r of (all ?? []) as { rating: number }[]) {
    if (r.rating >= 1 && r.rating <= 5) breakdown[r.rating - 1] += 1;
  }

  return { reviews, total: count ?? 0, breakdown };
}

/** Co-purchase recommendations, falling back to the same category. */
export async function getAlsoBought(productId: string, limit = 8): Promise<ProductCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('also_bought', {
    p_product_id: productId,
    p_limit: limit,
  });
  if (error) {
    logError('queries.getAlsoBought', error, { productId });
    return [];
  }
  return (data ?? []) as ProductCard[];
}

export async function getShopProducts(shopId: string, excludeProductId?: string, limit = 6) {
  const supabase = await createClient();
  let query = supabase
    .from('products')
    .select(
      'id, name, slug, price, compare_at_price, rating_average, rating_count, ' +
        'images:product_images(image_url, is_primary, sort_order), shop:shops!inner(name, slug)',
    )
    .eq('shop_id', shopId)
    .eq('status', 'active')
    .order('sold_count', { ascending: false })
    .limit(limit);

  if (excludeProductId) query = query.neq('id', excludeProductId);

  const { data, error } = await query;
  if (error) {
    logError('queries.getShopProducts', error, { shopId });
    return [];
  }

  return (data ?? []).map((p) => {
    const row = p as unknown as {
      id: string; name: string; slug: string; price: number; compare_at_price: number | null;
      rating_average: number; rating_count: number;
      images: { image_url: string; is_primary: boolean; sort_order: number }[];
      shop: { name: string; slug: string };
    };
    const primary =
      row.images?.slice().sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)[0];
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      price: Number(row.price),
      compare_at_price: row.compare_at_price === null ? null : Number(row.compare_at_price),
      rating_average: Number(row.rating_average),
      rating_count: row.rating_count,
      image_url: primary?.image_url ?? null,
      shop_name: row.shop?.name ?? '',
      shop_slug: row.shop?.slug ?? '',
    } satisfies ProductCard;
  });
}

/** Slugs for the sitemap. Capped so a huge catalogue cannot blow the response. */
export async function getAllProductSlugs(limit = 5000) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('products')
    .select('slug, updated_at')
    .eq('status', 'active')
    .order('updated_at', { ascending: false })
    .limit(limit);
  return (data ?? []) as { slug: string; updated_at: string }[];
}

/**
 * Personalised suggestions.
 *
 * Computed in the database from the caller's own cart, wishlist and order
 * history — it never reads another customer's behaviour, and the rows returned
 * are ordinary public product cards.
 */
export async function getRecommendedForMe(limit = 10): Promise<ProductCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('recommended_for_me', { p_limit: limit });
  if (error) {
    logError('queries.getRecommendedForMe', error);
    return [];
  }
  return (data ?? []) as ProductCard[];
}

export type BundleSource = 'copurchase' | 'category' | 'shop';

/**
 * The product-page bundle.
 *
 * Prefers real co-purchase pairs and falls back to the same category, then the
 * same shop. `source` says which was used, so the interface can label it
 * truthfully rather than claiming "frequently bought together" about a guess.
 */
export async function getFrequentlyBoughtTogether(productId: string, limit = 3) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('frequently_bought_together', {
    p_product_id: productId,
    p_limit: limit,
  });
  if (error) {
    logError('queries.getFrequentlyBoughtTogether', error, { productId });
    return { source: 'copurchase' as BundleSource, items: [] };
  }
  const result = data as {
    source: BundleSource;
    items: (ProductCard & { has_variants: boolean; together: number })[];
  };
  return { source: result?.source ?? 'copurchase', items: result?.items ?? [] };
}

/** Questions and answers shown on a product page. Answered ones come first. */
export async function getProductQuestions(productId: string, limit = 10) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('product_questions_for', {
    p_product_id: productId,
    p_limit: limit,
  });
  if (error) {
    logError('queries.getProductQuestions', error, { productId });
    return [];
  }
  return (data ?? []) as unknown as import('@/lib/actions/questions').ProductQuestion[];
}

/**
 * Products genuinely like this one, computed from the catalogue rather than
 * from order history — so it still works on a marketplace that has not sold
 * anything yet, which is exactly when a lonely product page needs it most.
 */
export async function getSimilarProducts(productId: string, limit = 8): Promise<ProductCard[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('similar_products', {
    p_product_id: productId,
    p_limit: limit,
  });
  if (error) {
    logError('queries.getSimilarProducts', error, { productId });
    return [];
  }
  return (data ?? []) as ProductCard[];
}
