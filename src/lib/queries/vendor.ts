import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import { IMAGE_COLUMNS, ORDER_ITEM_COLUMNS, REVIEW_COLUMNS, VARIANT_COLUMNS } from '@/lib/queries/columns';
import type {
  Coupon, InventoryMovement, OrderShop, OrderStatus, Product, ProductImage,
  ProductStatus, ProductVariant, Review, SalesSeriesPoint, VendorOrderDetail, VendorStats,
} from '@/types/database';

/* -------------------------------------------------------------------------- */
/* Dashboard                                                                   */
/* -------------------------------------------------------------------------- */

export async function getVendorStats(from: Date, to: Date): Promise<VendorStats | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('vendor_dashboard_stats', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) {
    logError('queries.getVendorStats', error);
    return null;
  }
  return data as VendorStats;
}

export async function getVendorSalesSeries(from: Date, to: Date): Promise<SalesSeriesPoint[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('vendor_sales_series', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) {
    logError('queries.getVendorSalesSeries', error);
    return [];
  }
  return (data ?? []) as SalesSeriesPoint[];
}

export async function getVendorTopProducts(from: Date, to: Date, limit = 8) {
  const supabase = await createClient();
  const { data } = await supabase.rpc('vendor_top_products', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_limit: limit,
  });
  return (data ?? []) as { product_id: string; name: string; units: number; revenue: number }[];
}

export async function getVendorCustomers(limit = 50, offset = 0) {
  const supabase = await createClient();
  const { data } = await supabase.rpc('vendor_customers', { p_limit: limit, p_offset: offset });
  return (data ?? []) as {
    user_id: string;
    full_name: string;
    orders: number;
    total_spent: number;
    last_order: string;
  }[];
}

/* -------------------------------------------------------------------------- */
/* Products                                                                    */
/*                                                                             */
/* Reads go through `vendor_products`, which carries an ownership predicate and */
/* is the only surface that exposes cost_price.                                */
/* -------------------------------------------------------------------------- */

export async function listVendorProducts({
  shopId,
  q,
  status,
  categoryId,
  lowStock,
  page = 1,
  limit = 20,
}: {
  shopId: string;
  q?: string;
  status?: ProductStatus;
  categoryId?: string;
  lowStock?: boolean;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('vendor_products')
    .select(
      'id, name, slug, sku, price, compare_at_price, cost_price, stock_quantity, ' +
        'low_stock_threshold, track_inventory, status, featured, has_variants, ' +
        'rating_average, rating_count, sold_count, category_id, created_at, updated_at',
      { count: 'exact' },
    )
    .eq('shop_id', shopId)
    .order('updated_at', { ascending: false })
    .range(from, from + limit - 1);

  if (q) query = query.ilike('name', `%${q}%`);
  if (status) query = query.eq('status', status);
  if (categoryId) query = query.eq('category_id', categoryId);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listVendorProducts', error);
    return { products: [], total: 0, totalPages: 0 };
  }

  let products = (data ?? []) as unknown as Product[];
  // Low stock is a comparison between two columns, which PostgREST cannot
  // express directly; the page size keeps this filter cheap.
  if (lowStock) {
    products = products.filter(
      (p) => p.track_inventory && p.stock_quantity <= p.low_stock_threshold,
    );
  }

  return {
    products,
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function getVendorProduct(productId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('vendor_products')
    .select('*')
    .eq('id', productId)
    .maybeSingle();

  if (error || !data) {
    if (error) logError('queries.getVendorProduct', error, { productId });
    return null;
  }

  const [{ data: images }, { data: variants }] = await Promise.all([
    supabase.from('product_images').select(IMAGE_COLUMNS).eq('product_id', productId).order('sort_order'),
    supabase.from('product_variants').select(VARIANT_COLUMNS).eq('product_id', productId).order('sort_order'),
  ]);

  return {
    ...(data as Product),
    images: (images ?? []) as unknown as ProductImage[],
    variants: (variants ?? []) as unknown as ProductVariant[],
  };
}

export async function getLowStockProducts(shopId: string, limit = 10) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('products')
    .select('id, name, slug, stock_quantity, low_stock_threshold, track_inventory, status')
    .eq('shop_id', shopId)
    .eq('status', 'active')
    .eq('track_inventory', true)
    .order('stock_quantity', { ascending: true })
    .limit(limit * 3);

  return ((data ?? []) as Product[])
    .filter((p) => p.stock_quantity <= p.low_stock_threshold)
    .slice(0, limit);
}

export async function getInventoryMovements(shopId: string, limit = 50) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('inventory_movements')
    .select('id, change, stock_after, reason, note, created_at, product:products(id, name, slug), variant:product_variants(id, name)')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as (InventoryMovement & {
    product: { id: string; name: string; slug: string } | null;
    variant: { id: string; name: string } | null;
  })[];
}

/* -------------------------------------------------------------------------- */
/* Orders                                                                      */
/*                                                                             */
/* Vendors never read `orders`; they read their own `order_shops` rows and pull */
/* fulfilment details from get_vendor_order(), which redacts cross-shop data.   */
/* -------------------------------------------------------------------------- */

export async function listVendorOrders({
  shopId,
  status,
  q,
  page = 1,
  limit = 20,
}: {
  shopId: string;
  status?: OrderStatus;
  q?: string;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('order_shops')
    .select(
      `id, order_id, subtotal, discount, total, status, tracking_number, courier, created_at,
       order_items(${ORDER_ITEM_COLUMNS})`,
      { count: 'exact' },
    )
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listVendorOrders', error);
    return { orders: [], total: 0, totalPages: 0 };
  }

  let orders = (data ?? []) as unknown as (OrderShop & { order_items: import('@/types/database').OrderItem[] })[];

  if (q) {
    const needle = q.toLowerCase();
    orders = orders.filter((o) =>
      o.order_items.some((i) => i.product_name_snapshot.toLowerCase().includes(needle)),
    );
  }

  return { orders, total: count ?? 0, totalPages: Math.ceil((count ?? 0) / limit) };
}

export async function getVendorOrder(orderShopId: string): Promise<VendorOrderDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('get_vendor_order', { p_order_shop_id: orderShopId });
  if (error) {
    logError('queries.getVendorOrder', error, { orderShopId });
    return null;
  }
  return data as VendorOrderDetail;
}

/* -------------------------------------------------------------------------- */
/* Coupons & reviews                                                           */
/* -------------------------------------------------------------------------- */

export async function listVendorCoupons(shopId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('coupons')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false });
  return (data ?? []) as Coupon[];
}

export async function listVendorReviews(shopId: string, limit = 50) {
  const supabase = await createClient();
  const { data } = await supabase
    .from('reviews')
    .select(`${REVIEW_COLUMNS}, product:products(id, name, slug), author:public_profiles!reviews_user_id_fkey(full_name, avatar_url)`)
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as (Review & {
    product: { id: string; name: string; slug: string } | null;
    author: { full_name: string | null; avatar_url: string | null } | null;
  })[];
}

export async function getMyApplication() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('shopkeeper_applications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}
