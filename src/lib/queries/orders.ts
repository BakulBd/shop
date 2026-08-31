import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import { ORDER_DETAIL_COLUMNS, ORDER_ITEM_COLUMNS, ORDER_LIST_COLUMNS } from '@/lib/queries/columns';
import type { Order, OrderEvent, OrderItem, OrderShop, OrderStatus, Payment } from '@/types/database';

export interface CustomerOrderSummary extends Order {
  order_shops: (OrderShop & { shop: { id: string; name: string; slug: string } })[];
  order_items: OrderItem[];
}

export async function listMyOrders({
  page = 1,
  limit = 10,
  status,
}: {
  page?: number;
  limit?: number;
  status?: OrderStatus;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('orders')
    .select(
      `${ORDER_LIST_COLUMNS},
       order_items(id, product_name_snapshot, variant_name_snapshot, image_url_snapshot, quantity, unit_price, shop_name_snapshot)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (status) query = query.eq('order_status', status);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listMyOrders', error);
    return { orders: [], total: 0, totalPages: 0 };
  }

  return {
    orders: (data ?? []) as unknown as CustomerOrderSummary[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function getMyOrder(orderId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('orders')
    .select(
      `${ORDER_DETAIL_COLUMNS},
       order_shops(id, shop_id, subtotal, discount, delivery_fee, total, status, tracking_number, courier, created_at, updated_at,
                   shop:shops(id, name, slug, logo_url)),
       order_items(${ORDER_ITEM_COLUMNS}, product:products(slug)),
       payments(id, provider, status, amount, transaction_id, paid_at, created_at),
       order_events(id, status, message, created_at, order_shop_id)`,
    )
    .eq('id', orderId)
    .maybeSingle();

  if (error) {
    logError('queries.getMyOrder', error, { orderId });
    return null;
  }
  if (!data) return null;

  const order = data as unknown as Order & {
    order_shops: (OrderShop & { shop: { id: string; name: string; slug: string; logo_url: string | null } })[];
    order_items: (OrderItem & { product: { slug: string } | null })[];
    payments: Payment[];
    order_events: OrderEvent[];
  };

  order.order_events = (order.order_events ?? []).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  return order;
}

/** Products this customer has received but not yet reviewed. */
export async function getReviewableItems() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from('order_items')
    .select(
      `id, product_id, product_name_snapshot, image_url_snapshot, created_at,
       order_shop:order_shops!inner(status),
       order:orders!inner(id, order_number, user_id)`,
    )
    .eq('order_shops.status', 'delivered')
    .order('created_at', { ascending: false })
    .limit(50);

  const items = (data ?? []) as unknown as {
    id: string;
    product_id: string | null;
    product_name_snapshot: string;
    image_url_snapshot: string | null;
    order: { id: string; order_number: string };
  }[];

  const productIds = [...new Set(items.map((i) => i.product_id).filter(Boolean))] as string[];
  if (!productIds.length) return [];

  const { data: reviewed } = await supabase
    .from('reviews')
    .select('product_id')
    .eq('user_id', user.id)
    .in('product_id', productIds);

  const already = new Set(((reviewed ?? []) as { product_id: string }[]).map((r) => r.product_id));

  // One entry per product, even if it was bought more than once.
  const seen = new Set<string>();
  return items.filter((i) => {
    if (!i.product_id || already.has(i.product_id) || seen.has(i.product_id)) return false;
    seen.add(i.product_id);
    return true;
  });
}

export async function getNotifications(limit = 30) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('notifications')
    .select('id, title, message, type, link, read, data, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    logError('queries.getNotifications', error);
    return [];
  }
  return data ?? [];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 0;

  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('read', false);
  return count ?? 0;
}

export async function getMyAddresses() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('addresses')
    .select('*')
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  return data ?? [];
}

/** Small overview tiles for the customer dashboard. */
export async function getAccountOverview() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [orders, active, wishlist, unread] = await Promise.all([
    supabase.from('orders').select('id, total', { count: 'exact' }),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('order_status', ['pending', 'confirmed', 'processing', 'packed', 'shipped']),
    supabase.from('wishlist_items').select('id', { count: 'exact', head: true }),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false),
  ]);

  const totalSpent = ((orders.data ?? []) as { total: number }[]).reduce(
    (sum, o) => sum + Number(o.total),
    0,
  );

  return {
    orders: orders.count ?? 0,
    activeOrders: active.count ?? 0,
    wishlist: wishlist.count ?? 0,
    unread: unread.count ?? 0,
    totalSpent,
  };
}
