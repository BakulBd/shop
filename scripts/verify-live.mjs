#!/usr/bin/env node
/**
 * Bazario — live smoke test.
 *
 * Signs in to the configured Supabase project with the anon key (exactly what a
 * browser gets) and exercises the real security boundaries: guest visibility,
 * cost-price secrecy, cross-customer isolation, and a full checkout through
 * place_order(). Every request below is subject to RLS.
 *
 *   node scripts/verify-live.mjs <demo-password>
 *
 * Anything it creates is cleaned up at the end.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = { reset: '[0m', dim: '[2m', green: '[32m', red: '[31m', bold: '[1m' };

for (const file of ['.env.local', '.env']) {
  const p = path.join(ROOT, file);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
      v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const PASSWORD = process.argv[2] || process.env.DEMO_PASSWORD;

if (!URL || !ANON) throw new Error('NEXT_PUBLIC_SUPABASE_URL / ANON_KEY missing from .env.local');
if (!PASSWORD) throw new Error('Usage: node scripts/verify-live.mjs <demo-password>');

const fresh = () => createClient(URL, ANON, { auth: { persistSession: false } });

let passed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ${C.green}PASS${C.reset} ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ${C.red}FAIL${C.reset} ${name}\n       ${C.dim}${e.message}${C.reset}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function signIn(email) {
  const client = fresh();
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email}: ${error.message}`);
  return client;
}

async function main() {
  console.log(`\n${C.bold}Bazario — live verification${C.reset}`);
  console.log(`${C.dim}${URL}${C.reset}\n`);

  const anon = fresh();

  console.log('Public storefront (anon key, no session)');

  await check('active products are readable', async () => {
    const { data, error } = await anon
      .from('products')
      .select('id, name, price, status')
      .eq('status', 'active');
    if (error) throw error;
    assert(data.length >= 12, `expected at least 12 products, got ${data.length}`);
  });

  await check('cost_price is not selectable', async () => {
    const { error } = await anon.from('products').select('cost_price').limit(1);
    assert(error !== null, 'cost_price was readable by an anonymous client');
    assert(/permission denied/i.test(error.message), error.message);
  });

  await check('the margin views are closed to anonymous clients', async () => {
    // These were readable by `anon` on the live project — created after 0008's
    // blanket revoke, so Supabase's default privileges granted them. Rows were
    // still filtered by the ownership predicate, but a margin view granted to
    // the public role is one predicate away from a leak. 0025 revoked it.
    for (const view of ['vendor_products', 'vendor_product_variants']) {
      const { error } = await anon.from(view).select('cost_price').limit(1);
      assert(error !== null, `${view} was readable by an anonymous client`);
      assert(/permission denied/i.test(error.message), `${view}: ${error.message}`);
    }
  });

  await check('review authors are readable, and nothing else about them', async () => {
    // The mirror of the check above: 0008 revoked this one by accident, which
    // silently emptied every review list on the site.
    const { data, error } = await anon
      .from('reviews')
      .select('id, rating, author:public_profiles!reviews_user_id_fkey(full_name)')
      .eq('status', 'approved')
      .limit(5);
    assert(error === null, `review authors are unreadable: ${error?.message}`);
    assert((data ?? []).length >= 1, 'no approved reviews were returned at all');
    assert(data[0].author?.full_name, 'the author embed resolved to nothing');

    const leak = await anon.from('public_profiles').select('email').limit(1);
    assert(leak.error !== null, 'public_profiles exposed an email address');
  });

  await check('coupon codes cannot be enumerated', async () => {
    const { data, error } = await anon.from('coupons').select('code');
    assert(error !== null || (data ?? []).length === 0, 'coupons are publicly readable');
  });

  await check('search RPC returns ranked results', async () => {
    const { data, error } = await anon.rpc('search_products', {
      p_query: 'headphones',
      p_sort: 'relevance',
      p_limit: 5,
      p_offset: 0,
    });
    if (error) throw error;
    assert(data.length > 0, 'no search results');
    assert(/Aurora/.test(data[0].name), `unexpected top hit: ${data[0].name}`);
  });

  await check('homepage rails load in one round trip', async () => {
    const { data, error } = await anon.rpc('storefront_rails', { p_limit: 6 });
    if (error) throw error;
    assert(Array.isArray(data.featured), 'featured rail missing');
    assert(Array.isArray(data.deals), 'deals rail missing');
  });

  await check('anonymous users cannot read orders or profiles', async () => {
    const orders = await anon.from('orders').select('id');
    const profiles = await anon.from('profiles').select('id');
    assert((orders.data ?? []).length === 0, 'orders leaked to anon');
    assert((profiles.data ?? []).length === 0, 'profiles leaked to anon');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nCustomer session');

  const customer = await signIn('customer@bazario.test');
  const { data: me } = await customer.auth.getUser();
  const customerId = me.user.id;

  await check('customer sees their own profile only', async () => {
    const { data, error } = await customer.from('profiles').select('id, email, role');
    if (error) throw error;
    assert(data.length === 1, `expected 1 profile, got ${data.length}`);
    assert(data[0].id === customerId, 'wrong profile returned');
  });

  await check('customer cannot promote themselves', async () => {
    await customer.from('profiles').update({ role: 'super_admin' }).eq('id', customerId);
    const { data } = await customer.from('profiles').select('role').eq('id', customerId).single();
    assert(data.role === 'customer', `role escalated to ${data.role}`);
  });

  await check('customer cannot read the audit log', async () => {
    const { data } = await customer.from('audit_logs').select('id');
    assert((data ?? []).length === 0, 'audit log leaked');
  });

  await check('customer cannot read platform analytics', async () => {
    const { error } = await customer.rpc('admin_dashboard_stats');
    assert(error !== null, 'analytics were readable');
    assert(/permission/i.test(error.message), error.message);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nCheckout (server-authoritative)');

  let orderId;
  let orderNumber;

  await check('add_to_cart validates against the live catalogue', async () => {
    const { data: product } = await customer
      .from('products')
      .select('id, price, stock_quantity')
      .eq('slug', 'aurora-over-ear-headphones')
      .single();

    const { error } = await customer.rpc('add_to_cart', {
      p_product_id: product.id,
      p_variant_id: null,
      p_quantity: 2,
    });
    if (error) throw error;

    const { data: items } = await customer.from('cart_items').select('id, quantity, price_snapshot');
    assert(items.length >= 1, 'cart is empty after add_to_cart');
  });

  await check('add_to_cart refuses more than the stock on hand', async () => {
    const { data: product } = await customer
      .from('products')
      .select('id')
      .eq('slug', 'aurora-over-ear-headphones')
      .single();
    const { error } = await customer.rpc('add_to_cart', {
      p_product_id: product.id,
      p_variant_id: null,
      p_quantity: 999,
    });
    assert(error !== null, 'oversized quantity was accepted');
    assert(/in stock/i.test(error.message), error.message);
  });

  await check('a tampered price_snapshot is ignored by place_order', async () => {
    // Rewrite our own cart rows to 1 taka — RLS permits this, the RPC ignores it.
    await customer.from('cart_items').update({ price_snapshot: 1 }).neq('id', '');

    const { data: address } = await customer.from('addresses').select('id').limit(1).single();
    const { data, error } = await customer.rpc('place_order', {
      p_address_id: address.id,
      p_payment_method: 'cod',
      p_coupon_code: null,
      p_notes: 'Live verification run — safe to delete.',
    });
    if (error) throw error;

    orderId = data.order_id;
    orderNumber = data.order_number;
    assert(Number(data.subtotal) === 25000, `subtotal was ${data.subtotal}, expected 25000`);
    assert(Number(data.total) === 25000, `total was ${data.total}`);
  });

  await check('stock was decremented and the cart cleared', async () => {
    const { data: product } = await customer
      .from('products')
      .select('stock_quantity, sold_count')
      .eq('slug', 'aurora-over-ear-headphones')
      .single();
    assert(product.stock_quantity === 40, `stock is ${product.stock_quantity}, expected 40`);

    const { data: items } = await customer.from('cart_items').select('id');
    assert((items ?? []).length === 0, 'cart was not cleared');
  });

  await check('customer cannot rewrite their order total', async () => {
    await customer.from('orders').update({ total: 1 }).eq('id', orderId);
    const { data } = await customer.from('orders').select('total').eq('id', orderId).single();
    assert(Number(data.total) === 25000, `total mutated to ${data.total}`);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nVendor isolation');

  const vendor1 = await signIn('vendor1@bazario.test');
  const vendor2 = await signIn('vendor2@bazario.test');

  await check('vendor sees only their own products in vendor_products', async () => {
    const { data, error } = await vendor1.from('vendor_products').select('id, shop_id, cost_price');
    if (error) throw error;
    const shops = new Set(data.map((p) => p.shop_id));
    assert(shops.size === 1, `vendor saw ${shops.size} shops`);
    assert(data.some((p) => p.cost_price !== null), 'vendor cannot read their own cost price');
  });

  await check('vendor cannot edit another vendor product', async () => {
    const { data: theirs } = await vendor2
      .from('vendor_products')
      .select('id, price')
      .limit(1)
      .single();
    await vendor1.from('products').update({ price: 1 }).eq('id', theirs.id);
    const { data: after } = await vendor2
      .from('vendor_products')
      .select('price')
      .eq('id', theirs.id)
      .single();
    assert(Number(after.price) === Number(theirs.price), 'price was changed by a foreign vendor');
  });

  await check('vendor cannot read the orders table', async () => {
    const { data } = await vendor1.from('orders').select('id, total');
    assert((data ?? []).length === 0, 'vendor read cross-shop order financials');
  });

  await check('vendor sees only their own line items', async () => {
    const { data } = await vendor1.from('order_items').select('id, shop_id').eq('order_id', orderId);
    const shops = new Set((data ?? []).map((i) => i.shop_id));
    assert(shops.size <= 1, 'vendor saw items from more than one shop');
  });

  await check('vendor analytics are scoped to their shop', async () => {
    const { data, error } = await vendor1.rpc('vendor_dashboard_stats');
    if (error) throw error;
    assert(data.shop_id, 'no shop id returned');
    assert(Number(data.orders) >= 1, 'no orders counted');
  });

  await check('vendor cannot touch another vendor sub-order', async () => {
    const { data: os } = await vendor2
      .from('order_shops')
      .select('id')
      .eq('order_id', orderId)
      .limit(1);
    if (!os?.length) return; // single-shop order — nothing to cross
    const { error } = await vendor1.rpc('update_fulfillment_status', {
      p_order_shop_id: os[0].id,
      p_status: 'confirmed',
    });
    assert(error !== null, 'cross-vendor fulfilment was allowed');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nAdmin session');

  const admin = await signIn('admin@bazario.test');
  const moderator = await signIn('moderator@bazario.test');

  await check('super admin can read platform analytics', async () => {
    const { data, error } = await admin.rpc('admin_dashboard_stats');
    if (error) throw error;
    assert(Number(data.total_products) >= 12, `total_products ${data.total_products}`);
    assert(Number(data.active_shops) >= 3, `active_shops ${data.active_shops}`);
  });

  await check('super admin can read the system health probe', async () => {
    const { data, error } = await admin.rpc('system_health');
    if (error) throw error;
    assert(
      data.rls.tables_protected === data.rls.tables_total,
      `RLS gap: ${data.rls.tables_protected}/${data.rls.tables_total} — ${JSON.stringify(data.rls.unprotected_tables)}`,
    );
    assert(data.storage.buckets.length === 5, `expected 5 buckets, got ${data.storage.buckets.length}`);
  });

  await check('super admin can read the audit log', async () => {
    const { data, error } = await admin.from('audit_logs').select('action').limit(5);
    if (error) throw error;
    assert(data.length > 0, 'audit log is empty');
  });

  await check('limited admin cannot change platform settings', async () => {
    const before = await admin.from('settings').select('value').eq('key', 'delivery').single();
    await moderator.from('settings').update({ value: { flat_fee: 0 } }).eq('key', 'delivery');
    const after = await admin.from('settings').select('value').eq('key', 'delivery').single();
    assert(
      JSON.stringify(before.data.value) === JSON.stringify(after.data.value),
      'a moderator without settings.write changed settings',
    );
  });

  await check('limited admin cannot grant themselves permissions', async () => {
    const { error } = await moderator.rpc('set_admin_permissions', {
      p_user_id: (await moderator.auth.getUser()).data.user.id,
      p_permissions: ['settings.write'],
    });
    assert(error !== null, 'permission escalation succeeded');
    assert(/super admin/i.test(error.message), error.message);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nCleanup');

  await check('test order cancelled and stock restored', async () => {
    const { error } = await customer.rpc('cancel_order', {
      p_order_id: orderId,
      p_reason: 'Live verification run',
    });
    if (error) throw error;

    const { data: product } = await customer
      .from('products')
      .select('stock_quantity')
      .eq('slug', 'aurora-over-ear-headphones')
      .single();
    assert(product.stock_quantity === 42, `stock not restored: ${product.stock_quantity}`);
  });

  console.log(
    `\n${passed} passed, ${failures.length} failed` +
      (orderNumber ? `${C.dim}  (test order ${orderNumber} was cancelled)${C.reset}` : '') +
      '\n',
  );
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(`\n${C.red}${e.message}${C.reset}\n`);
  process.exit(1);
});
