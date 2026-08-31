#!/usr/bin/env node
/**
 * Bazario — RPC smoke test.
 *
 * Calls every database function the application uses, as the role that is
 * meant to call it, against the real project. A function can typecheck, build
 * and pass a fixture test and still raise at runtime — an ambiguous column
 * against a RETURNS TABLE parameter, for instance — so each one is exercised
 * here with realistic arguments.
 *
 *   node scripts/verify-rpcs.mjs <demo-password>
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

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const PASSWORD = process.argv[2] || process.env.DEMO_PASSWORD;
if (!PASSWORD) throw new Error('Usage: node scripts/verify-rpcs.mjs <demo-password>');

const PRODUCT = 'e0000000-0000-4000-8000-000000000001';
const SHOP = 'd0000000-0000-4000-8000-000000000001';
/** A well-formed uuid that intentionally matches nothing. */
const NIL_UUID = '00000000-0000-4000-8000-0000000000ff';

let passed = 0;
const failures = [];

async function signIn(email) {
  const client = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email}: ${error.message}`);
  return client;
}

/**
 * @param expect 'ok'      – must succeed
 *               'denied'  – must fail with a permission error (that is the point)
 */
/**
 * `expect: 'denied'` defaults to a *narrow* match on authorisation language, so
 * a function that is simply broken cannot pass as "correctly refused". Where a
 * refusal is expected for another stated reason — a validation rule, a function
 * that has been removed — pass `match` with the wording that proves it.
 */
async function call(client, fn, args, { expect = 'ok', label, match } = {}) {
  const name = label ?? fn;
  const { data, error } = await client.rpc(fn, args);

  if (expect === 'denied') {
    const pattern = match ?? /permission|not authenticated|do not have/i;
    const denied = Boolean(error) && pattern.test(error.message);
    if (denied) {
      passed++;
      console.log(`  ${C.green}PASS${C.reset} ${name} ${C.dim}(correctly refused)${C.reset}`);
    } else {
      failures.push(name);
      console.log(`  ${C.red}FAIL${C.reset} ${name}\n       ${C.dim}expected a refusal, got ${error?.message ?? 'success'}${C.reset}`);
    }
    return data;
  }

  if (error) {
    failures.push(name);
    console.log(`  ${C.red}FAIL${C.reset} ${name}\n       ${C.dim}${error.message}${error.hint ? ` — ${error.hint}` : ''}${C.reset}`);
    return null;
  }

  const size = Array.isArray(data) ? `${data.length} row(s)` : data === null ? 'null' : 'ok';
  passed++;
  console.log(`  ${C.green}PASS${C.reset} ${name} ${C.dim}(${size})${C.reset}`);
  return data;
}

async function main() {
  console.log(`\n${C.bold}Bazario — every RPC, against the live project${C.reset}\n`);

  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  const customer = await signIn('customer@bazario.test');
  const vendor = await signIn('vendor1@bazario.test');
  const admin = await signIn('admin@bazario.test');

  console.log('Public (anon)');
  await call(anon, 'search_products', {
    p_query: 'headphones', p_sort: 'relevance', p_limit: 5, p_offset: 0,
  });
  await call(anon, 'search_products', { p_query: null, p_sort: 'price_asc', p_limit: 5, p_offset: 0 },
    { label: 'search_products (no query, price sort)' });
  await call(anon, 'search_products', { p_query: 'oxfrd', p_sort: 'relevance', p_limit: 5, p_offset: 0 },
    { label: 'search_products (typo)' });
  await call(anon, 'search_suggestions', { p_query: 'lin', p_limit: 8 });
  await call(anon, 'storefront_rails', { p_limit: 6 });
  await call(anon, 'product_rail', { p_kind: 'trending', p_limit: 6 });
  await call(anon, 'product_cards', { p_ids: [PRODUCT] });
  await call(anon, 'also_bought', { p_product_id: PRODUCT, p_limit: 8 });
  await call(anon, 'frequently_bought_together', { p_product_id: PRODUCT, p_limit: 3 });
  await call(anon, 'recommended_for_me', { p_limit: 6 });
  await call(anon, 'search_fallback', { p_limit: 6 });
  await call(anon, 'guest_cart_preview', { p_items: [{ product_id: PRODUCT, quantity: 1 }] });
  await call(anon, 'delivery_fee_for', { p_subtotal: 500, p_shop_count: 2 });
  // Migration 0024 folded the view counter into record_event, so a guest view
  // is one call and there is only one writer to products.view_count.
  await call(anon, 'record_event', {
    p_type: 'product.viewed', p_entity_type: 'product', p_entity_id: PRODUCT,
    p_session_id: 'verify-rpcs', p_value: null, p_metadata: {},
  });
  await call(anon, 'increment_product_view', { p_product_id: PRODUCT }, {
    expect: 'denied', match: /could not find the function/i,
    label: 'increment_product_view (dropped in 0024 — one writer only)',
  });

  console.log('\nMachine-readable commerce (public)');
  await call(anon, 'ai_product', { p_id: PRODUCT, p_slug: null });
  await call(anon, 'ai_search', { p_query: 'headphones', p_limit: 5 });
  await call(anon, 'ai_search', { p_query: 'zzzqqxnothingmatches', p_limit: 5 },
    { label: 'ai_search (no matches)' });
  await call(anon, 'ai_compare', { p_ids: [PRODUCT] });
  await call(anon, 'ai_product_feed', { p_limit: 5, p_offset: 0 });

  console.log('\nCustomer');
  await call(customer, 'get_or_create_cart', {});
  await call(customer, 'get_or_create_wishlist', {});
  await call(customer, 'recommended_for_me', { p_limit: 6 });
  await call(customer, 'validate_coupon', { p_code: 'WELCOME10', p_subtotal: 5000, p_shop_ids: null });
  await call(customer, 'validate_coupon', { p_code: 'NOPE', p_subtotal: 5000, p_shop_ids: null },
    { label: 'validate_coupon (unknown code)' });
  await call(customer, 'merge_guest_cart', { p_items: [] });
  await call(customer, 'mark_all_notifications_read', {});
  await call(customer, 'agent_permissions_for_me', {});
  await call(customer, 'set_price_alert',
    { p_product_id: PRODUCT, p_target_price: 1, p_variant_id: null });
  await call(customer, 'set_price_alert',
    { p_product_id: PRODUCT, p_target_price: 9999999, p_variant_id: null },
    { expect: 'denied', match: /already met/i, label: 'set_price_alert (target already met)' });
  await call(customer, 'record_event',
    { p_type: 'cart.viewed', p_entity_type: null, p_entity_id: null,
      p_session_id: 'verify-rpcs', p_value: null, p_metadata: {} });
  // Returns: the read side is safe to call for real; the write side would need
  // a delivered order, which verify-live exercises end to end instead.
  await call(customer, 'returnable_items', { p_order_shop_id: NIL_UUID },
    { label: 'returnable_items (not your order)' });
  await call(customer, 'request_return',
    { p_order_shop_id: NIL_UUID, p_reason: 'damaged', p_items: [], p_details: null },
    { expect: 'denied', match: /could not be found|at least one item/i,
      label: 'request_return (someone else order)' });
  await call(customer, 'cancel_return', { p_return_id: NIL_UUID },
    { expect: 'denied', match: /could not be found/i });
  await call(customer, 'resolve_return',
    { p_return_id: NIL_UUID, p_status: 'approved', p_note: null, p_restock: null },
    { expect: 'denied', match: /could not be found/i,
      label: 'resolve_return (customers cannot)' });
  await call(customer, 'inventory_forecast', { p_days: 30 }, { expect: 'denied' });
  await call(customer, 'platform_funnel', { p_days: 7 }, { expect: 'denied' });
  await call(customer, 'admin_dashboard_stats', {}, { expect: 'denied' });
  await call(customer, 'system_health', {}, { expect: 'denied' });

  console.log('\nVendor');
  await call(vendor, 'my_shop_id', {});
  await call(vendor, 'vendor_dashboard_stats', {});
  await call(vendor, 'vendor_sales_series', {});
  await call(vendor, 'vendor_top_products', { p_limit: 5 });
  await call(vendor, 'vendor_customers', { p_limit: 10, p_offset: 0 });
  await call(vendor, 'owns_shop', { p_shop_id: SHOP });
  await call(vendor, 'inventory_forecast', { p_days: 30 });
  await call(vendor, 'shop_funnel', { p_days: 30 });
  await call(vendor, 'platform_funnel', { p_days: 7 }, { expect: 'denied' });
  await call(vendor, 'admin_top_shops', {}, { expect: 'denied' });

  console.log('\nAdmin');
  await call(admin, 'admin_dashboard_stats', {});
  await call(admin, 'admin_sales_series', {});
  await call(admin, 'admin_top_products', { p_limit: 5 });
  await call(admin, 'admin_top_shops', { p_limit: 5 });
  await call(admin, 'system_health', {});
  await call(admin, 'has_permission', { p_permission: 'settings.write' });
  await call(admin, 'auth_role', {});
  await call(admin, 'is_admin', {});
  await call(admin, 'platform_funnel', { p_days: 7 });

  console.log(`\n${passed} passed, ${failures.length} failed\n`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(`\n${C.red}${e.message}${C.reset}\n`);
  process.exit(1);
});
