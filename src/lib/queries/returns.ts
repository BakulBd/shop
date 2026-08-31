import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import type { ReturnReason, ReturnStatus } from '@/lib/actions/returns';

/** One line inside a return request. */
export interface ReturnLine {
  id: string;
  quantity: number;
  unit_price: number;
  line_refund: number;
  order_item: {
    product_name_snapshot: string;
    variant_name_snapshot: string | null;
    image_url_snapshot: string | null;
  } | null;
}

export interface ReturnRecord {
  id: string;
  return_number: string;
  order_id: string;
  order_shop_id: string;
  status: ReturnStatus;
  reason: ReturnReason;
  details: string | null;
  refund_amount: number;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
  shop: { name: string; slug: string } | null;
  order: { order_number: string } | null;
  items: ReturnLine[];
}

const COLUMNS =
  'id, return_number, order_id, order_shop_id, status, reason, details, refund_amount, ' +
  'resolution_note, created_at, resolved_at, ' +
  'shop:shops(name, slug), order:orders(order_number), ' +
  'items:return_items(id, quantity, unit_price, line_refund, ' +
  'order_item:order_items(product_name_snapshot, variant_name_snapshot, image_url_snapshot))';

/**
 * Every caller gets the same query. RLS decides the rows: a shopper sees their
 * own, a vendor sees their shop's, an admin with `orders.read` sees all of
 * them. There is no separate "admin version" that could drift.
 */
export async function listReturns(options: { shopId?: string; status?: ReturnStatus } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from('return_requests')
    .select(COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .limit(100);

  if (options.shopId) query = query.eq('shop_id', options.shopId);
  if (options.status) query = query.eq('status', options.status);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listReturns', error, options);
    return { returns: [] as ReturnRecord[], total: 0 };
  }
  return { returns: (data ?? []) as unknown as ReturnRecord[], total: count ?? 0 };
}

export interface ReturnableItem {
  order_item_id: string;
  name: string;
  variant: string | null;
  image_url: string | null;
  unit_price: number;
  ordered: number;
  already_returned: number;
  returnable: number;
}

export interface Returnable {
  eligible: boolean;
  reason: 'returns_disabled' | 'not_delivered' | 'window_closed' | 'already_open' | 'not_found' | null;
  window_days: number;
  deadline: string;
  items: ReturnableItem[];
}

/** One call answers "can I return this, and which lines?" — rules live in SQL. */
export async function getReturnable(orderShopId: string): Promise<Returnable | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('returnable_items', { p_order_shop_id: orderShopId });
  if (error) {
    logError('queries.getReturnable', error, { orderShopId });
    return null;
  }
  return data as unknown as Returnable;
}
