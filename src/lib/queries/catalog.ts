import 'server-only';

import { cache } from 'react';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import { CATEGORY_COLUMNS, SHOP_CARD_COLUMNS, SHOP_DETAIL_COLUMNS } from '@/lib/queries/columns';
import type { Banner, Category, Shop } from '@/types/database';

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

export const getCategoryTree = cache(async (): Promise<CategoryNode[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .eq('status', 'active')
    .order('sort_order')
    .order('name');

  if (error) {
    logError('queries.getCategoryTree', error);
    return [];
  }

  const rows = (data ?? []) as Category[];
  const byId = new Map<string, CategoryNode>(rows.map((c) => [c.id, { ...c, children: [] }]));
  const roots: CategoryNode[] = [];

  for (const node of byId.values()) {
    if (node.parent_id && byId.has(node.parent_id)) byId.get(node.parent_id)!.children.push(node);
    else roots.push(node);
  }
  return roots;
});

export const getFlatCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .eq('status', 'active')
    .order('depth')
    .order('sort_order')
    .order('name');
  return (data ?? []) as Category[];
});

export async function getCategoryBySlug(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();
  return (data as Category | null) ?? null;
}

/** A category page shows the category itself plus everything nested under it. */
export async function getCategoryWithDescendants(slug: string) {
  const category = await getCategoryBySlug(slug);
  if (!category) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .like('path', `${category.path}%`)
    .eq('status', 'active');

  const descendants = (data ?? []) as Category[];
  return {
    category,
    ids: descendants.map((c) => c.id),
    children: descendants.filter((c) => c.parent_id === category.id),
  };
}

export async function getFeaturedCategories(limit = 8) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .eq('status', 'active')
    .is('parent_id', null)
    .order('featured', { ascending: false })
    .order('sort_order')
    .limit(limit);
  return (data ?? []) as Category[];
}

/* -------------------------------------------------------------------------- */
/* Shops                                                                       */
/* -------------------------------------------------------------------------- */

export async function listShops({
  q,
  page = 1,
  limit = 24,
  sort = 'popular',
}: {
  q?: string;
  page?: number;
  limit?: number;
  sort?: 'popular' | 'newest' | 'rating' | 'name';
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('shops')
    .select(SHOP_CARD_COLUMNS, { count: 'exact' })
    .eq('status', 'active');

  if (q) query = query.ilike('name', `%${q}%`);

  const order = {
    popular: ['product_count', false],
    newest: ['created_at', false],
    rating: ['rating_average', false],
    name: ['name', true],
  }[sort] as [string, boolean];

  query = query.order(order[0], { ascending: order[1] }).range(from, from + limit - 1);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listShops', error);
    return { shops: [], total: 0, totalPages: 0 };
  }

  return {
    shops: (data ?? []) as unknown as Shop[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export const getShopBySlug = cache(async (slug: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('shops')
    .select(SHOP_DETAIL_COLUMNS)
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();

  if (error) logError('queries.getShopBySlug', error, { slug });
  return (data as Shop | null) ?? null;
});

/** Categories that a specific shop actually sells in — for the shop filter rail. */
export async function getShopCategories(shopId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('products')
    .select('category:categories(id, name, slug)')
    .eq('shop_id', shopId)
    .eq('status', 'active')
    .not('category_id', 'is', null);

  const seen = new Map<string, { id: string; name: string; slug: string }>();
  for (const row of (data ?? []) as unknown as { category: { id: string; name: string; slug: string } | null }[]) {
    if (row.category) seen.set(row.category.id, row.category);
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function getFeaturedShops(limit = 6) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('shops')
    .select(SHOP_CARD_COLUMNS)
    .eq('status', 'active')
    .gt('product_count', 0)
    .order('rating_average', { ascending: false })
    .order('product_count', { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as Shop[];
}

export async function getAllShopSlugs(limit = 2000) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('shops')
    .select('slug, updated_at')
    .eq('status', 'active')
    .limit(limit);
  return (data ?? []) as { slug: string; updated_at: string }[];
}

/* -------------------------------------------------------------------------- */
/* Banners                                                                     */
/* -------------------------------------------------------------------------- */

export const getBanners = cache(async (placement = 'home_hero'): Promise<Banner[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('banners')
    .select('id, title, subtitle, image_url, link, cta_label, placement, sort_order, status')
    .eq('placement', placement)
    .eq('status', 'active')
    .order('sort_order');
  return (data ?? []) as Banner[];
});
