import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import { CATEGORY_COLUMNS, ORDER_LIST_COLUMNS, PRODUCT_ADMIN_COLUMNS, REVIEW_COLUMNS, SHOP_CARD_COLUMNS } from '@/lib/queries/columns';
import type {
  AdminPermission, AdminStats, AppRole, AuditLog, Banner, Category, Coupon, Order,
  Product, Profile, Report, Review, SalesSeriesPoint, Shop, ShopkeeperApplication,
} from '@/types/database';

/* -------------------------------------------------------------------------- */
/* Dashboard & health                                                          */
/* -------------------------------------------------------------------------- */

export async function getAdminStats(from: Date, to: Date): Promise<AdminStats | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('admin_dashboard_stats', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) {
    logError('queries.getAdminStats', error);
    return null;
  }
  return data as AdminStats;
}

export async function getAdminSalesSeries(from: Date, to: Date): Promise<SalesSeriesPoint[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('admin_sales_series', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  return (data ?? []) as SalesSeriesPoint[];
}

export async function getAdminTopProducts(from: Date, to: Date, limit = 8) {
  const supabase = await createClient();
  const { data } = await supabase.rpc('admin_top_products', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_limit: limit,
  });
  return (data ?? []) as { product_id: string; name: string; shop_name: string; units: number; revenue: number }[];
}

export async function getAdminTopShops(from: Date, to: Date, limit = 8) {
  const supabase = await createClient();
  const { data } = await supabase.rpc('admin_top_shops', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_limit: limit,
  });
  return (data ?? []) as { shop_id: string; name: string; orders: number; revenue: number }[];
}

export interface SystemHealth {
  checked_at: string;
  database: { version: string; size: string; latency_ms: number };
  rls: { tables_total: number; tables_protected: number; policies: number; unprotected_tables: string[] };
  storage: { buckets: { id: string; public: boolean; limit_mb: number }[] };
  jobs: { job: string; last_run: string; runs_24h: number; failures_24h: number }[];
  queues: Record<string, number>;
  catalogue: Record<string, number>;
  commerce: Record<string, number>;
}

export async function getSystemHealth(): Promise<SystemHealth | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('system_health');
  if (error) {
    logError('queries.getSystemHealth', error);
    return null;
  }
  return data as SystemHealth;
}

/* -------------------------------------------------------------------------- */
/* Users                                                                       */
/* -------------------------------------------------------------------------- */

export async function listUsers({
  q,
  role,
  status,
  page = 1,
  limit = 20,
}: {
  q?: string;
  role?: AppRole;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('profiles')
    .select('id, email, full_name, avatar_url, phone, role, status, suspended_reason, created_at', {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
  if (role) query = query.eq('role', role);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listUsers', error);
    return { users: [], total: 0, totalPages: 0 };
  }
  return { users: (data ?? []) as Profile[], total: count ?? 0, totalPages: Math.ceil((count ?? 0) / limit) };
}

export async function getUserDetail(userId: string) {
  const supabase = await createClient();

  const [profile, orders, shop, permissions] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase
      .from('orders')
      .select(ORDER_LIST_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase.from('shops').select(SHOP_CARD_COLUMNS).eq('owner_id', userId).maybeSingle(),
    supabase.from('admin_permissions').select('permission').eq('user_id', userId),
  ]);

  if (!profile.data) return null;

  return {
    profile: profile.data as Profile,
    orders: (orders.data ?? []) as unknown as Order[],
    shop: (shop.data as Shop | null) ?? null,
    permissions: ((permissions.data ?? []) as { permission: AdminPermission }[]).map((p) => p.permission),
  };
}

export async function listAdmins() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('profiles')
    .select('id, email, full_name, avatar_url, role, status, created_at')
    .in('role', ['admin', 'super_admin'])
    .order('role')
    .order('created_at');

  const admins = (data ?? []) as Profile[];
  if (!admins.length) return [];

  const { data: perms } = await supabase
    .from('admin_permissions')
    .select('user_id, permission')
    .in('user_id', admins.map((a) => a.id));

  const byUser = new Map<string, AdminPermission[]>();
  for (const row of (perms ?? []) as { user_id: string; permission: AdminPermission }[]) {
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row.permission]);
  }

  return admins.map((a) => ({ ...a, permissions: byUser.get(a.id) ?? [] }));
}

/* -------------------------------------------------------------------------- */
/* Vendors, shops, applications                                                */
/* -------------------------------------------------------------------------- */

export async function listApplications({ status, page = 1, limit = 20 }: { status?: string; page?: number; limit?: number }) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('shopkeeper_applications')
    .select('*, applicant:public_profiles!shopkeeper_applications_user_id_fkey(id, full_name, avatar_url)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listApplications', error);
    return { applications: [], total: 0, totalPages: 0 };
  }
  return {
    applications: (data ?? []) as unknown as (ShopkeeperApplication & {
      applicant: { id: string; full_name: string | null; avatar_url: string | null } | null;
    })[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function listAllShops({
  q,
  status,
  page = 1,
  limit = 20,
}: {
  q?: string;
  status?: string;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('shops')
    .select(`${SHOP_CARD_COLUMNS}, total_sales, commission_rate, owner:public_profiles!shops_owner_id_fkey(id, full_name, avatar_url)`, {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (q) query = query.ilike('name', `%${q}%`);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listAllShops', error);
    return { shops: [], total: 0, totalPages: 0 };
  }
  return {
    shops: (data ?? []) as unknown as (Shop & {
      owner: { id: string; full_name: string | null; avatar_url: string | null } | null;
    })[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

/* -------------------------------------------------------------------------- */
/* Catalogue                                                                   */
/* -------------------------------------------------------------------------- */

export async function listAllProducts({
  q,
  status,
  shopId,
  categoryId,
  page = 1,
  limit = 20,
}: {
  q?: string;
  status?: string;
  shopId?: string;
  categoryId?: string;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('products')
    .select(`${PRODUCT_ADMIN_COLUMNS}, shop:shops(id, name, slug), category:categories(id, name)`, {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (q) query = query.ilike('name', `%${q}%`);
  if (status) query = query.eq('status', status);
  if (shopId) query = query.eq('shop_id', shopId);
  if (categoryId) query = query.eq('category_id', categoryId);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listAllProducts', error);
    return { products: [], total: 0, totalPages: 0 };
  }
  return {
    products: (data ?? []) as unknown as (Product & {
      shop: { id: string; name: string; slug: string } | null;
      category: { id: string; name: string } | null;
    })[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function listAllCategories() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('categories')
    .select(CATEGORY_COLUMNS)
    .order('depth')
    .order('sort_order')
    .order('name');

  const categories = (data ?? []) as Category[];
  if (!categories.length) return [];

  // Product counts per category, so admins can see what is actually in use.
  const { data: counts } = await supabase
    .from('products')
    .select('category_id')
    .eq('status', 'active');

  const tally = new Map<string, number>();
  for (const row of (counts ?? []) as { category_id: string | null }[]) {
    if (row.category_id) tally.set(row.category_id, (tally.get(row.category_id) ?? 0) + 1);
  }

  return categories.map((c) => ({ ...c, product_count: tally.get(c.id) ?? 0 }));
}

/* -------------------------------------------------------------------------- */
/* Orders, coupons, reviews, reports, banners, audit                           */
/* -------------------------------------------------------------------------- */

export async function listAllOrders({
  q,
  status,
  paymentStatus,
  page = 1,
  limit = 20,
}: {
  q?: string;
  status?: string;
  paymentStatus?: string;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('orders')
    .select(`${ORDER_LIST_COLUMNS}, user_id, shipping_address_snapshot, order_shops(shop:shops(name))`, {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (q) query = query.ilike('order_number', `%${q}%`);
  if (status) query = query.eq('order_status', status);
  if (paymentStatus) query = query.eq('payment_status', paymentStatus);

  const { data, error, count } = await query;
  if (error) {
    logError('queries.listAllOrders', error);
    return { orders: [], total: 0, totalPages: 0 };
  }
  return {
    orders: (data ?? []) as unknown as (Order & { order_shops: { shop: { name: string } }[] })[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function listAllCoupons() {
  const supabase = await createClient();
  const { data } = await supabase
    .from('coupons')
    .select('*, shop:shops(id, name, slug)')
    .order('created_at', { ascending: false });
  return (data ?? []) as unknown as (Coupon & { shop: { id: string; name: string; slug: string } | null })[];
}

export async function listAllReviews({ status, page = 1, limit = 20 }: { status?: string; page?: number; limit?: number }) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('reviews')
    .select(`${REVIEW_COLUMNS}, product:products(id, name, slug), shop:shops(id, name), author:public_profiles!reviews_user_id_fkey(full_name)`, {
      count: 'exact',
    })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (status) query = query.eq('status', status);

  const { data, count } = await query;
  return {
    reviews: (data ?? []) as unknown as (Review & {
      product: { id: string; name: string; slug: string } | null;
      shop: { id: string; name: string } | null;
      author: { full_name: string | null } | null;
    })[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function listReports({ status, page = 1, limit = 20 }: { status?: string; page?: number; limit?: number }) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('reports')
    .select('*, reporter:public_profiles!reports_reporter_id_fkey(full_name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (status) query = query.eq('status', status);

  const { data, count } = await query;
  return {
    reports: (data ?? []) as unknown as (Report & { reporter: { full_name: string | null } | null })[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function listBanners() {
  const supabase = await createClient();
  const { data } = await supabase.from('banners').select('*').order('placement').order('sort_order');
  return (data ?? []) as Banner[];
}

export async function listAuditLogs({
  q,
  entityType,
  page = 1,
  limit = 40,
}: {
  q?: string;
  entityType?: string;
  page?: number;
  limit?: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * limit;

  let query = supabase
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + limit - 1);

  if (q) query = query.or(`action.ilike.%${q}%,actor_email.ilike.%${q}%`);
  if (entityType) query = query.eq('entity_type', entityType);

  const { data, count } = await query;
  return {
    logs: (data ?? []) as AuditLog[],
    total: count ?? 0,
    totalPages: Math.ceil((count ?? 0) / limit),
  };
}

export async function getAllSettings() {
  const supabase = await createClient();
  const { data } = await supabase.from('settings').select('key, value, description, is_public, updated_at');
  return (data ?? []) as { key: string; value: Record<string, unknown>; description: string | null; is_public: boolean; updated_at: string }[];
}
