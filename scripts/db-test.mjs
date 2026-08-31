#!/usr/bin/env node
/**
 * Bazario — database security & integrity suite.
 *
 * Runs every migration plus the demo seed inside an in-process Postgres
 * (PGlite), then asserts the security properties the app depends on:
 * RLS isolation, IDOR resistance, privilege-escalation blocks, column-level
 * secrecy, and a transaction-safe checkout that ignores client-supplied money.
 *
 *   npm run test:db
 */
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');

const ADMIN = 'a0000000-0000-4000-8000-000000000001';
const MODERATOR = 'a0000000-0000-4000-8000-000000000002';
const VENDOR1 = 'b0000000-0000-4000-8000-000000000001';
const VENDOR2 = 'b0000000-0000-4000-8000-000000000002';
const CUSTOMER = 'c0000000-0000-4000-8000-000000000001';
const CUSTOMER2 = 'c0000000-0000-4000-8000-000000000002';
const SHOP1 = 'd0000000-0000-4000-8000-000000000001';
const SHOP2 = 'd0000000-0000-4000-8000-000000000002';
const HEADPHONES = 'e0000000-0000-4000-8000-000000000001';
const SPEAKERS = 'e0000000-0000-4000-8000-000000000002';
const OXFORD = 'e0000000-0000-4000-8000-000000000005';

/* Supabase-managed schemas that the migrations assume already exist. */
const PRELUDE = `
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists extensions;
do $do$ begin create role anon;          exception when duplicate_object then null; end $do$;
do $do$ begin create role authenticated; exception when duplicate_object then null; end $do$;
do $do$ begin create role service_role;  exception when duplicate_object then null; end $do$;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
create table if not exists auth.users (
  instance_id uuid, id uuid primary key, aud text, role text, email text,
  encrypted_password text, email_confirmed_at timestamptz,
  raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  -- GoTrue reads these as non-nullable strings; the seed sets them to ''.
  confirmation_token text default '', recovery_token text default '',
  email_change text default '', email_change_token_new text default '',
  phone_change text default '', phone_change_token text default '',
  reauthentication_token text default ''
);
create table if not exists auth.identities (
  id uuid, user_id uuid, provider_id text, identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
  primary key (provider_id, provider)
);
create or replace function auth.uid() returns uuid language sql stable as $fn$
  select nullif(current_setting('bazario.uid', true), '')::uuid;
$fn$;
create or replace function storage.foldername(text) returns text[] language sql immutable as $fn$
  select string_to_array($1, '/');
$fn$;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  owner uuid, created_at timestamptz default now()
);
alter table storage.objects enable row level security;
`;

const GREEN = '[32m';
const RED = '[31m';
const DIM = '[2m';
const RESET = '[0m';

let passed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ${GREEN}PASS${RESET} ${name}`);
  } catch (e) {
    failures.push({ name, detail: e.message });
    console.log(`  ${RED}FAIL${RESET} ${name}\n       ${DIM}${e.message}${RESET}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const db = new PGlite({ extensions: { pg_trgm, pgcrypto, citext, unaccent } });

/** Run SQL as a Supabase role with a given auth.uid(). */
async function as(uid, sql, params = []) {
  await db.exec('reset role;');
  await db.query("select set_config('bazario.uid', $1, false)", [uid ?? '']);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'};`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role;');
  }
}

/** Expect a statement to be rejected outright. */
async function denied(uid, sql, params = []) {
  try {
    await as(uid, sql, params);
  } catch (e) {
    return e;
  }
  throw new Error('expected the statement to be rejected, but it succeeded');
}

async function main() {
  console.log('\nBazario database suite\n');

  await db.exec(PRELUDE);

  console.log('Migrations');
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort()) {
    await check(f, async () => {
      await db.exec(readFileSync(path.join(MIGRATIONS, f), 'utf8'));
    });
  }

  console.log('\nSeed');
  await check('seed.sql', async () => {
    await db.exec(readFileSync(path.join(ROOT, 'supabase', 'seed.sql'), 'utf8'));
  });
  await check('seed_demo.sql', async () => {
    await db.exec(readFileSync(path.join(ROOT, 'supabase', 'seed_demo.sql'), 'utf8'));
  });
  await check('second customer for isolation tests', async () => {
    await db.query(
      `insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
         email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
       values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated',
         'customer2@bazario.test', 'x', now(), '{}', '{"full_name":"Second Customer"}')`,
      [CUSTOMER2],
    );
  });

  /* ------------------------------------------------------------------ */
  console.log('\nGuest / public surface');

  await check('guest can list active products', async () => {
    const r = await as(null, 'select count(*)::int n from public.products');
    assert(r.rows[0].n === 12, `expected 12 public products, got ${r.rows[0].n}`);
  });

  await check('guest cannot see draft products', async () => {
    await db.exec(`update public.products set status='draft' where id='${SPEAKERS}'`);
    const r = await as(null, 'select count(*)::int n from public.products');
    assert(r.rows[0].n === 11, `draft leaked: ${r.rows[0].n}`);
    await db.exec(`update public.products set status='active' where id='${SPEAKERS}'`);
  });

  await check('products of a suspended shop leave the storefront', async () => {
    await db.exec(`update public.shops set status='suspended' where id='${SHOP1}'`);
    const r = await as(null, 'select count(*)::int n from public.products');
    assert(r.rows[0].n === 8, `suspended shop still listed: ${r.rows[0].n}`);
    await db.exec(`update public.shops set status='active' where id='${SHOP1}'`);
  });

  await check('cost_price is not selectable by guests or ordinary customers', async () => {
    const e1 = await denied(null, 'select cost_price from public.products limit 1');
    assert(/permission denied/i.test(e1.message), `guest: ${e1.message}`);
    const e2 = await denied(CUSTOMER, 'select cost_price from public.products limit 1');
    assert(/permission denied/i.test(e2.message), `customer: ${e2.message}`);
  });

  await check('vendor reads cost_price for their own products only', async () => {
    const mine = await as(
      VENDOR1,
      'select count(*)::int n from public.vendor_products where cost_price is not null',
    );
    assert(mine.rows[0].n === 4, `vendor should see 4 own products, got ${mine.rows[0].n}`);
    const theirs = await as(
      VENDOR1,
      `select count(*)::int n from public.vendor_products where shop_id = '${SHOP2}'`,
    );
    assert(theirs.rows[0].n === 0, 'vendor read another shop through vendor_products');
  });

  await check('guests cannot enumerate coupon codes', async () => {
    const r = await as(null, 'select count(*)::int n from public.coupons').catch((e) => e);
    assert(r instanceof Error || r.rows[0].n === 0, 'coupons are publicly readable');
  });

  await check('full-text search returns ranked, paginated results', async () => {
    const r = await as(
      null,
      `select * from public.search_products('headphones', null, null, null,
         null, null, null, null, null, 'relevance', 20, 0)`,
    );
    assert(r.rows.length >= 1, 'search returned nothing');
    assert(r.rows[0].name.includes('Aurora'), `unexpected top hit: ${r.rows[0].name}`);
    assert(Number(r.rows[0].total_count) >= 1, 'total_count missing for pagination');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nPrivilege escalation');

  await check('customer cannot promote themselves to admin', async () => {
    await as(CUSTOMER, "update public.profiles set role='super_admin' where id=$1", [CUSTOMER]);
    const r = await db.query('select role from public.profiles where id=$1', [CUSTOMER]);
    assert(r.rows[0].role === 'customer', `role escalated to ${r.rows[0].role}`);
  });

  await check('a suspended user cannot reactivate themselves', async () => {
    await db.query("update public.profiles set status='suspended' where id=$1", [CUSTOMER2]);
    await as(CUSTOMER2, "update public.profiles set status='active' where id=$1", [CUSTOMER2]);
    const r = await db.query('select status from public.profiles where id=$1', [CUSTOMER2]);
    assert(r.rows[0].status === 'suspended', 'suspended user reactivated themselves');
    await db.query("update public.profiles set status='active' where id=$1", [CUSTOMER2]);
  });

  await check('admin without admins.manage cannot grant permissions', async () => {
    const e = await denied(
      MODERATOR,
      "select public.set_admin_permissions($1, array['settings.write']::public.admin_permission[])",
      [MODERATOR],
    );
    assert(/super admin/i.test(e.message), e.message);
  });

  await check('admin without settings.write cannot change platform settings', async () => {
    const before = await db.query("select value from public.settings where key='delivery'");
    await as(MODERATOR, `update public.settings set value='{"flat_fee":0}'::jsonb where key='delivery'`);
    const after = await db.query("select value from public.settings where key='delivery'");
    assert(
      JSON.stringify(before.rows[0].value) === JSON.stringify(after.rows[0].value),
      'moderator changed settings without permission',
    );
  });

  await check('applicant cannot self-approve their vendor application', async () => {
    await db.query(
      `insert into public.shopkeeper_applications (id, user_id, business_name, contact_email, contact_phone)
       values ('f0000000-0000-4000-8000-000000000001', $1, 'Sneaky Shop', 'a@b.test', '123456')`,
      [CUSTOMER],
    );
    await as(CUSTOMER, "update public.shopkeeper_applications set status='approved' where user_id=$1", [
      CUSTOMER,
    ]);
    const r = await db.query('select status from public.shopkeeper_applications where user_id=$1', [
      CUSTOMER,
    ]);
    assert(r.rows[0].status === 'pending', `application self-approved: ${r.rows[0].status}`);
  });

  await check('non-admin cannot call the approval RPC', async () => {
    const e = await denied(
      CUSTOMER,
      "select public.approve_shopkeeper_application('f0000000-0000-4000-8000-000000000001', 0)",
    );
    assert(/permission/i.test(e.message), e.message);
  });

  await check('super admin approval promotes the user and creates the shop', async () => {
    await as(ADMIN, "select public.approve_shopkeeper_application('f0000000-0000-4000-8000-000000000001', 5)");
    const r = await db.query('select role from public.profiles where id=$1', [CUSTOMER]);
    assert(r.rows[0].role === 'vendor', `expected vendor, got ${r.rows[0].role}`);
    const s = await db.query('select slug, status from public.shops where owner_id=$1', [CUSTOMER]);
    assert(s.rows[0].status === 'active' && s.rows[0].slug === 'sneaky-shop', JSON.stringify(s.rows[0]));
    // Reset: this account is the checkout customer in later tests.
    await db.query('delete from public.shops where owner_id=$1', [CUSTOMER]);
    await db.query("update public.profiles set role='customer' where id=$1", [CUSTOMER]);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nVendor isolation (IDOR)');

  await check('vendor cannot update another vendor product', async () => {
    await as(VENDOR1, 'update public.products set price = 1 where id=$1', [OXFORD]);
    const r = await db.query('select price from public.products where id=$1', [OXFORD]);
    assert(Number(r.rows[0].price) === 3200, `price changed to ${r.rows[0].price}`);
  });

  await check('vendor cannot delete another vendor product', async () => {
    await as(VENDOR1, 'delete from public.products where id=$1', [OXFORD]);
    const r = await db.query('select count(*)::int n from public.products where id=$1', [OXFORD]);
    assert(r.rows[0].n === 1, 'product deleted by a foreign vendor');
  });

  await check('vendor cannot create a product inside another shop', async () => {
    const e = await denied(
      VENDOR1,
      "insert into public.products (shop_id, name, slug, price) values ($1,'Hijack','hijack-1',1)",
      [SHOP2],
    );
    assert(/row-level security/i.test(e.message), e.message);
  });

  await check('vendor cannot move their product into another shop', async () => {
    await as(VENDOR1, 'update public.products set shop_id=$1 where id=$2', [SHOP2, HEADPHONES]);
    const r = await db.query('select shop_id from public.products where id=$1', [HEADPHONES]);
    assert(r.rows[0].shop_id === SHOP1, 'product was moved across shops');
  });

  await check('vendor cannot self-approve their shop or set their commission', async () => {
    await db.query("update public.shops set status='suspended' where id=$1", [SHOP1]);
    await as(VENDOR1, "update public.shops set status='active', commission_rate=0 where id=$1", [SHOP1]);
    const r = await db.query('select status from public.shops where id=$1', [SHOP1]);
    assert(r.rows[0].status === 'suspended', 'vendor reactivated their own suspended shop');
    await db.query("update public.shops set status='active' where id=$1", [SHOP1]);
  });

  await check('vendor cannot read cross-shop order financials', async () => {
    const r = await as(VENDOR1, 'select count(*)::int n from public.orders').catch(() => null);
    assert(r === null || r.rows[0].n === 0, 'vendor can read the orders table');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nCustomer isolation');

  await check('customer cannot read another customer address', async () => {
    const r = await as(CUSTOMER2, 'select count(*)::int n from public.addresses');
    assert(r.rows[0].n === 0, `address leak: ${r.rows[0].n} rows`);
  });

  await check('customer cannot insert an address for someone else', async () => {
    const e = await denied(
      CUSTOMER2,
      `insert into public.addresses (user_id, full_name, phone, address_line, city)
       values ($1,'Mallory','123456','x','Dhaka')`,
      [CUSTOMER],
    );
    assert(/row-level security/i.test(e.message), e.message);
  });

  await check('customer cannot read another customer cart', async () => {
    const r = await as(CUSTOMER2, 'select count(*)::int n from public.cart_items');
    assert(r.rows[0].n === 0, 'cart leak');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nCheckout — server-authoritative pricing');

  let orderId;

  await check('add_to_cart validates stock and product visibility', async () => {
    await as(CUSTOMER, 'select public.add_to_cart($1, null, 2)', [HEADPHONES]);
    await as(
      CUSTOMER,
      `select public.add_to_cart($1, (select id from public.product_variants
         where product_id=$1 order by sort_order limit 1), 1)`,
      [OXFORD],
    );
    const r = await as(CUSTOMER, 'select count(*)::int n from public.cart_items');
    assert(r.rows[0].n === 2, `expected 2 cart lines, got ${r.rows[0].n}`);
  });

  await check('add_to_cart refuses more than the available stock', async () => {
    const e = await denied(CUSTOMER, 'select public.add_to_cart($1, null, 500)', [HEADPHONES]);
    assert(/in stock/i.test(e.message), e.message);
  });

  await check('add_to_cart refuses a variant product with no option chosen', async () => {
    const e = await denied(CUSTOMER, 'select public.add_to_cart($1, null, 1)', [OXFORD]);
    assert(/choose an option/i.test(e.message), e.message);
  });

  await check('a tampered price_snapshot is ignored by checkout', async () => {
    // Simulate an attacker rewriting their own cart rows to 1 taka.
    await as(CUSTOMER, 'update public.cart_items set price_snapshot = 1');
    const addr = await db.query('select id from public.addresses where user_id=$1', [CUSTOMER]);
    const r = await as(CUSTOMER, "select public.place_order($1,'cod',null,'Leave at reception') as o", [
      addr.rows[0].id,
    ]);
    const o = r.rows[0].o;
    orderId = o.order_id;
    // 2 x 12500 (DB price) + 1 x 3200 = 28200, not 3.
    assert(Number(o.subtotal) === 28200, `subtotal was ${o.subtotal}, expected 28200`);
    assert(Number(o.delivery_fee) === 0, `free-shipping threshold not applied: ${o.delivery_fee}`);
    assert(Number(o.total) === 28200, `total was ${o.total}`);
  });

  await check('checkout decremented stock atomically', async () => {
    const r = await db.query('select stock_quantity, sold_count from public.products where id=$1', [
      HEADPHONES,
    ]);
    assert(r.rows[0].stock_quantity === 40, `stock is ${r.rows[0].stock_quantity}, expected 40`);
    assert(r.rows[0].sold_count === 2, `sold_count is ${r.rows[0].sold_count}`);
    const v = await db.query(
      'select stock_quantity from public.product_variants where product_id=$1 order by sort_order limit 1',
      [OXFORD],
    );
    assert(v.rows[0].stock_quantity === 17, `variant stock is ${v.rows[0].stock_quantity}, expected 17`);
  });

  await check('checkout wrote an immutable inventory ledger', async () => {
    const r = await db.query(
      "select count(*)::int n from public.inventory_movements where reason='order_placed'",
    );
    assert(r.rows[0].n === 2, `expected 2 movements, got ${r.rows[0].n}`);
  });

  await check('multi-vendor order split into one sub-order per shop', async () => {
    const r = await db.query(
      'select shop_id, subtotal from public.order_shops where order_id=$1 order by subtotal',
      [orderId],
    );
    assert(r.rows.length === 2, `expected 2 sub-orders, got ${r.rows.length}`);
    assert(
      Number(r.rows[0].subtotal) === 3200 && Number(r.rows[1].subtotal) === 25000,
      JSON.stringify(r.rows),
    );
  });

  await check('cart cleared and a payment intent recorded', async () => {
    const c = await as(CUSTOMER, 'select count(*)::int n from public.cart_items');
    assert(c.rows[0].n === 0, 'cart not cleared');
    const p = await db.query('select provider, status from public.payments where order_id=$1', [orderId]);
    assert(p.rows[0].provider === 'cod' && p.rows[0].status === 'pending', JSON.stringify(p.rows[0]));
  });

  await check('both vendors notified, customer got a confirmation', async () => {
    const r = await db.query(
      'select user_id, count(*)::int n from public.notifications group by user_id',
    );
    const byUser = Object.fromEntries(r.rows.map((x) => [x.user_id, x.n]));
    assert(byUser[VENDOR1] >= 1 && byUser[VENDOR2] >= 1 && byUser[CUSTOMER] >= 1, JSON.stringify(byUser));
  });

  await check('customer cannot read another customer order (IDOR)', async () => {
    const r = await as(CUSTOMER2, 'select count(*)::int n from public.orders where id=$1', [orderId]);
    assert(r.rows[0].n === 0, 'order leaked to another customer');
    const i = await as(CUSTOMER2, 'select count(*)::int n from public.order_items where order_id=$1', [
      orderId,
    ]);
    assert(i.rows[0].n === 0, 'order items leaked to another customer');
  });

  await check('vendor sees only their own line items', async () => {
    const r = await as(VENDOR1, 'select count(*)::int n from public.order_items where order_id=$1', [
      orderId,
    ]);
    assert(r.rows[0].n === 1, `vendor saw ${r.rows[0].n} items, expected 1`);
  });

  await check('customer cannot forge an order row', async () => {
    const e = await denied(
      CUSTOMER,
      `insert into public.orders (user_id, order_number, subtotal, total, shipping_address_snapshot)
       values ($1,'FAKE-1',1,1,'{}'::jsonb)`,
      [CUSTOMER],
    );
    assert(/row-level security|permission denied/i.test(e.message), e.message);
  });

  await check('customer cannot rewrite their order total', async () => {
    await as(CUSTOMER, 'update public.orders set total = 1 where id=$1', [orderId]);
    const r = await db.query('select total from public.orders where id=$1', [orderId]);
    assert(Number(r.rows[0].total) === 28200, `total mutated to ${r.rows[0].total}`);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nFulfilment & lifecycle');

  await check('vendor cannot touch another vendor sub-order', async () => {
    const os = await db.query('select id from public.order_shops where order_id=$1 and shop_id=$2', [
      orderId,
      SHOP2,
    ]);
    const e = await denied(VENDOR1, "select public.update_fulfillment_status($1,'confirmed')", [
      os.rows[0].id,
    ]);
    assert(/do not have access/i.test(e.message), e.message);
  });

  await check('invalid status transitions are rejected', async () => {
    const os = await db.query('select id from public.order_shops where order_id=$1 and shop_id=$2', [
      orderId,
      SHOP1,
    ]);
    const e = await denied(VENDOR1, "select public.update_fulfillment_status($1,'delivered')", [
      os.rows[0].id,
    ]);
    assert(/Cannot change status/i.test(e.message), e.message);
  });

  await check('vendor advances their own sub-order; the order rolls up correctly', async () => {
    const os = await db.query('select id from public.order_shops where order_id=$1 and shop_id=$2', [
      orderId,
      SHOP1,
    ]);
    for (const s of ['confirmed', 'processing', 'packed', 'shipped']) {
      await as(VENDOR1, 'select public.update_fulfillment_status($1,$2)', [os.rows[0].id, s]);
    }
    const o = await db.query('select order_status from public.orders where id=$1', [orderId]);
    // Shop 2 is still pending, so the customer-facing status stays at the least advanced.
    assert(o.rows[0].order_status === 'pending', `rolled up to ${o.rows[0].order_status}`);
  });

  await check('COD settles only when every sub-order is delivered', async () => {
    const rows = await db.query('select id, shop_id from public.order_shops where order_id=$1', [orderId]);
    const s1 = rows.rows.find((r) => r.shop_id === SHOP1).id;
    const s2 = rows.rows.find((r) => r.shop_id === SHOP2).id;
    await as(VENDOR1, "select public.update_fulfillment_status($1,'delivered')", [s1]);
    let p = await db.query('select payment_status from public.orders where id=$1', [orderId]);
    assert(p.rows[0].payment_status === 'pending', 'settled too early');
    for (const s of ['confirmed', 'processing', 'packed', 'shipped', 'delivered']) {
      await as(VENDOR2, 'select public.update_fulfillment_status($1,$2)', [s2, s]);
    }
    p = await db.query('select payment_status, order_status from public.orders where id=$1', [orderId]);
    assert(p.rows[0].payment_status === 'paid', `payment_status ${p.rows[0].payment_status}`);
    assert(p.rows[0].order_status === 'delivered', `order_status ${p.rows[0].order_status}`);
  });

  await check('a delivered order can no longer be cancelled', async () => {
    const e = await denied(CUSTOMER, "select public.cancel_order($1,'changed my mind')", [orderId]);
    assert(/no longer be cancelled/i.test(e.message), e.message);
  });

  await check('cancelling a fresh order restores stock and frees the coupon', async () => {
    await as(CUSTOMER, 'select public.add_to_cart($1, null, 3)', [HEADPHONES]);
    const addr = await db.query('select id from public.addresses where user_id=$1', [CUSTOMER]);
    const r = await as(CUSTOMER, "select public.place_order($1,'cod','WELCOME10') as o", [addr.rows[0].id]);
    const o = r.rows[0].o;
    // 3 x 12500 = 37500; 10% would be 3750 but maximum_discount caps it at 1500.
    assert(Number(o.discount) === 1500, `discount cap ignored: ${o.discount}`);
    assert(Number(o.total) === 36000, `total ${o.total}`);
    const before = await db.query('select stock_quantity from public.products where id=$1', [HEADPHONES]);
    assert(before.rows[0].stock_quantity === 37, `stock ${before.rows[0].stock_quantity}`);

    await as(CUSTOMER, "select public.cancel_order($1,'ordered by mistake')", [o.order_id]);
    const after = await db.query('select stock_quantity from public.products where id=$1', [HEADPHONES]);
    assert(after.rows[0].stock_quantity === 40, `stock not restored: ${after.rows[0].stock_quantity}`);
    const used = await db.query("select used_count from public.coupons where code='WELCOME10'");
    assert(used.rows[0].used_count === 0, `coupon use not refunded: ${used.rows[0].used_count}`);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nCoupons');

  await check('an expired coupon is rejected', async () => {
    await db.query(`update public.coupons set starts_at = now() - interval '10 days',
                    expires_at = now() - interval '1 day' where code='FREESHIP'`);
    const r = await as(CUSTOMER, "select public.validate_coupon('FREESHIP', 5000, null) as v");
    assert(r.rows[0].v.valid === false && /expired/i.test(r.rows[0].v.reason), JSON.stringify(r.rows[0].v));
  });

  await check('a valid coupon validates', async () => {
    const r = await as(CUSTOMER, "select public.validate_coupon('WELCOME10', 5000, null) as v");
    assert(r.rows[0].v.valid === true, JSON.stringify(r.rows[0].v));
  });

  await check('minimum order amount is enforced', async () => {
    const r = await as(CUSTOMER, "select public.validate_coupon('WELCOME10', 100, null) as v");
    assert(r.rows[0].v.valid === false && /at least/i.test(r.rows[0].v.reason), JSON.stringify(r.rows[0].v));
  });

  await check('a shop coupon cannot be used on another shop basket', async () => {
    const r = await as(
      CUSTOMER,
      `select public.validate_coupon('LUMEN15', 9000, array['${SHOP2}']::uuid[]) as v`,
    );
    assert(
      r.rows[0].v.valid === false && /specific shop/i.test(r.rows[0].v.reason),
      JSON.stringify(r.rows[0].v),
    );
  });

  await check('a coupon can never drive the total negative', async () => {
    await db.query(`update public.coupons set discount_value = 999999, discount_type='fixed',
                    minimum_order_amount = 0, maximum_discount = null where code='WELCOME10'`);
    const r = await as(CUSTOMER, "select public.validate_coupon('WELCOME10', 500, null) as v");
    assert(Number(r.rows[0].v.discount) === 500, `discount ${r.rows[0].v.discount} exceeded subtotal`);
  });

  await check('vendor coupons are forced onto their own shop', async () => {
    await as(
      VENDOR1,
      `insert into public.coupons (code, discount_type, discount_value, shop_id)
       values ('SNEAKY', 'percentage', 50, $1)`,
      [SHOP2],
    );
    const r = await db.query("select shop_id from public.coupons where code='SNEAKY'");
    assert(r.rows[0].shop_id === SHOP1, `coupon scoped to ${r.rows[0].shop_id}`);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nReviews, inventory & audit');

  await check('a customer cannot review a product they never received', async () => {
    const e = await denied(
      CUSTOMER2,
      `insert into public.reviews (product_id, user_id, shop_id, rating, content)
       values ($1,$2,$3,5,'great')`,
      [SPEAKERS, CUSTOMER2, SHOP1],
    );
    assert(/delivered/i.test(e.message), e.message);
  });

  await check('a delivered purchase unlocks a verified review', async () => {
    await db.query('delete from public.reviews where user_id=$1', [CUSTOMER]);
    await as(
      CUSTOMER,
      `insert into public.reviews (product_id, user_id, shop_id, rating, title, content)
       values ($1,$2,$3,5,'Excellent','Sounds superb.')`,
      [HEADPHONES, CUSTOMER, SHOP1],
    );
    const r = await db.query(
      'select verified_purchase from public.reviews where product_id=$1 and user_id=$2',
      [HEADPHONES, CUSTOMER],
    );
    assert(r.rows.some((x) => x.verified_purchase), 'review not marked as a verified purchase');
  });

  await check('review aggregates propagate to product and shop', async () => {
    const p = await db.query('select rating_count from public.products where id=$1', [HEADPHONES]);
    assert(p.rows[0].rating_count >= 1, 'product rating_count not refreshed');
    const s = await db.query('select rating_count from public.shops where id=$1', [SHOP1]);
    assert(s.rows[0].rating_count >= 1, 'shop rating_count not refreshed');
  });

  await check('a reviewer cannot approve their own pending review', async () => {
    await db.query("update public.reviews set status='pending' where user_id=$1", [CUSTOMER]);
    await as(CUSTOMER, "update public.reviews set status='approved' where user_id=$1", [CUSTOMER]);
    const r = await db.query('select status from public.reviews where user_id=$1 limit 1', [CUSTOMER]);
    assert(r.rows[0].status === 'pending', `self-approved: ${r.rows[0].status}`);
  });

  await check('vendor adjusts inventory on their own product only', async () => {
    await as(VENDOR1, "select public.adjust_inventory($1, null, 10, 'restock', 'new shipment')", [
      HEADPHONES,
    ]);
    const r = await db.query('select stock_quantity from public.products where id=$1', [HEADPHONES]);
    assert(r.rows[0].stock_quantity === 50, `stock ${r.rows[0].stock_quantity}`);
    const e = await denied(VENDOR1, 'select public.adjust_inventory($1, null, 10)', [OXFORD]);
    assert(/do not have access/i.test(e.message), e.message);
  });

  await check('inventory can never go negative', async () => {
    await as(VENDOR1, "select public.adjust_inventory($1, null, -99999, 'correction')", [HEADPHONES]);
    const r = await db.query('select stock_quantity from public.products where id=$1', [HEADPHONES]);
    assert(r.rows[0].stock_quantity === 0, `stock ${r.rows[0].stock_quantity}`);
  });

  await check('audit log is unreadable without the permission', async () => {
    const r = await as(VENDOR1, 'select count(*)::int n from public.audit_logs');
    assert(r.rows[0].n === 0, `vendor read ${r.rows[0].n} audit rows`);
    const a = await as(ADMIN, 'select count(*)::int n from public.audit_logs');
    assert(a.rows[0].n > 0, 'super admin cannot read audit logs');
  });

  await check('privileged actions were audited', async () => {
    const r = await db.query('select distinct action from public.audit_logs order by action');
    const actions = r.rows.map((x) => x.action);
    for (const a of ['order.created', 'order.cancelled', 'vendor.approved', 'order.status_changed']) {
      assert(actions.includes(a), `missing audit action ${a}; have ${actions.join(', ')}`);
    }
  });

  await check('storage path check blocks writing into another shop folder', async () => {
    const mine = await as(VENDOR1, 'select public.storage_folder_is_my_shop($1) ok', [`${SHOP1}/p/x.webp`]);
    const theirs = await as(VENDOR1, 'select public.storage_folder_is_my_shop($1) ok', [`${SHOP2}/p/x.webp`]);
    assert(
      mine.rows[0].ok === true && theirs.rows[0].ok === false,
      `own=${mine.rows[0].ok} other=${theirs.rows[0].ok}`,
    );
  });

  /* ------------------------------------------------------------------ */
  console.log('\nDiscovery & recommendations');

  await check('search tolerates a typo', async () => {
    // Thresholds were calibrated against the live catalogue; see migration 0019.
    for (const [typo, expected] of [
      ['headphnes', 'Aurora'],
      ['oxfrd', 'Oxford'],
      ['stonewre', 'Stoneware'],
      ['erbuds', 'Earbuds'],
    ]) {
      const r = await as(null, `select * from public.search_products($1, null, null, null,
        null, null, null, null, null, 'relevance', 10, 0)`, [typo]);
      assert(r.rows.length >= 1, `fuzzy search returned nothing for "${typo}"`);
      assert(
        r.rows.some((row) => row.name.includes(expected)),
        `"${typo}" did not surface ${expected}; got ${r.rows.map((x) => x.name).join(', ')}`,
      );
    }
  });

  await check('fuzzy search does not match unrelated words', async () => {
    for (const junk of ['zzzz', 'qwerty', 'asdfgh']) {
      const r = await as(null, `select * from public.search_products($1, null, null, null,
        null, null, null, null, null, 'relevance', 10, 0)`, [junk]);
      assert(r.rows.length === 0, `"${junk}" matched ${r.rows.length} product(s)`);
    }
  });

  await check('exact matches still outrank fuzzy ones', async () => {
    const r = await as(null, `select * from public.search_products('linen', null, null, null,
      null, null, null, null, null, 'relevance', 10, 0)`);
    assert(r.rows.length >= 1, 'no results for "linen"');
    assert(/Linen|linen/.test(r.rows[0].name), `unexpected top hit: ${r.rows[0].name}`);
  });

  await check('suggestions tolerate a typo', async () => {
    const r = await as(null, `select * from public.search_suggestions('stonewre', 8)`);
    assert(r.rows.length >= 1, 'no fuzzy suggestions');
    const junk = await as(null, `select * from public.search_suggestions('qwerty', 8)`);
    assert(junk.rows.length === 0, 'nonsense produced suggestions');
  });

  await check('product_cards preserves the requested order', async () => {
    const r = await as(
      null,
      `select public.product_cards(array['${OXFORD}','${HEADPHONES}']::uuid[]) as c`,
    );
    const cards = r.rows[0].c;
    assert(cards.length === 2, `expected 2 cards, got ${cards.length}`);
    assert(cards[0].id === OXFORD, 'order not preserved');
    assert(cards[0].image_url, 'card is missing its image');
  });

  await check('product_cards never returns an inactive product', async () => {
    await db.exec(`update public.products set status='draft' where id='${SPEAKERS}'`);
    const r = await as(null, `select public.product_cards(array['${SPEAKERS}']::uuid[]) as c`);
    assert(r.rows[0].c.length === 0, 'a draft product leaked through product_cards');
    await db.exec(`update public.products set status='active' where id='${SPEAKERS}'`);
  });

  await check('also_bought returns recommendations without erroring', async () => {
    // Regression: an unqualified column collided with the function's own OUT
    // parameter, so this raised at runtime and the rail rendered empty.
    const r = await as(null, `select * from public.also_bought('${HEADPHONES}', 8)`);
    assert(r.rows.length > 0, 'no recommendations returned');
    assert(!r.rows.some((x) => x.id === HEADPHONES), 'recommended the product itself');
    assert(r.rows.every((x) => x.name && x.slug), 'a recommendation was missing its card fields');
  });

  await check('also_bought works for a product with no category', async () => {
    await db.exec(`update public.products set category_id = null where id='${SPEAKERS}'`);
    const r = await as(null, `select * from public.also_bought('${SPEAKERS}', 8)`);
    assert(Array.isArray(r.rows), 'query failed for an uncategorised product');
    await db.exec(
      `update public.products set category_id = '22222222-0000-4000-8000-000000000003' where id='${SPEAKERS}'`,
    );
  });

  await check('frequently bought together prefers real co-purchase data', async () => {
    const r = await as(null, `select public.frequently_bought_together('${HEADPHONES}', 3) as f`);
    const { source, items } = r.rows[0].f;
    // The checkout above bought headphones and the oxford shirt in one order.
    assert(source === 'copurchase', `expected copurchase, got ${source}`);
    assert(
      items.some((i) => i.id === OXFORD),
      `expected the oxford shirt, got ${JSON.stringify(items.map((i) => i.name))}`,
    );
  });

  await check('the bundle falls back honestly when there is no basket history', async () => {
    // This product has never been bought alongside anything.
    const r = await as(null, `select public.frequently_bought_together('${SPEAKERS}', 3) as f`);
    const { source, items } = r.rows[0].f;
    assert(source !== 'copurchase', `claimed co-purchase data it does not have: ${source}`);
    assert(items.length > 0, 'fallback produced nothing at all');
    assert(!items.some((i) => i.id === SPEAKERS), 'the bundle suggested the product itself');
  });

  await check('recommendations never leak another customer data', async () => {
    const r = await as(CUSTOMER2, 'select public.recommended_for_me(10) as r');
    const items = r.rows[0].r;
    assert(Array.isArray(items), 'not an array');
    for (const item of items) {
      assert(!('user_id' in item), 'a recommendation carried a user id');
      assert(!('cost_price' in item), 'a recommendation leaked cost price');
    }
  });

  await check('signed-out recommendations fall back to trending', async () => {
    const r = await as(null, 'select public.recommended_for_me(5) as r');
    assert(Array.isArray(r.rows[0].r), 'no fallback rail');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nGuest cart merge');

  await check('merging validates every line against the catalogue', async () => {
    // An earlier test drove this product to zero stock; restock it so the merge
    // is exercising validation rather than availability.
    await db.query('update public.products set stock_quantity = 25 where id = $1', [HEADPHONES]);
    await as(CUSTOMER2, 'delete from public.cart_items');
    const r = await as(
      CUSTOMER2,
      `select public.merge_guest_cart($1::jsonb) as m`,
      [
        JSON.stringify([
          { product_id: HEADPHONES, quantity: 2 },
          { product_id: '00000000-0000-4000-8000-000000000000', quantity: 1 },
          { product_id: OXFORD, quantity: 1 },
        ]),
      ],
    );
    const m = r.rows[0].m;
    // Headphones merge; the unknown id is dropped; the oxford shirt needs a
    // variant, so it is dropped too.
    assert(m.merged === 1, `merged ${m.merged}, expected 1`);
    assert(m.skipped === 2, `skipped ${m.skipped}, expected 2`);
  });

  await check('merging clamps quantity to available stock', async () => {
    await as(CUSTOMER2, 'delete from public.cart_items');
    await as(CUSTOMER2, `select public.merge_guest_cart($1::jsonb)`, [
      JSON.stringify([{ product_id: SPEAKERS, quantity: 900 }]),
    ]);
    const r = await db.query(
      `select ci.quantity from public.cart_items ci
         join public.carts c on c.id = ci.cart_id where c.user_id = $1`,
      [CUSTOMER2],
    );
    const stock = await db.query('select stock_quantity from public.products where id=$1', [SPEAKERS]);
    assert(
      r.rows[0].quantity === stock.rows[0].stock_quantity,
      `clamped to ${r.rows[0].quantity}, stock is ${stock.rows[0].stock_quantity}`,
    );
  });

  await check('merging is additive, not destructive', async () => {
    await as(CUSTOMER2, `select public.merge_guest_cart($1::jsonb)`, [
      JSON.stringify([{ product_id: HEADPHONES, quantity: 1 }]),
    ]);
    const r = await as(CUSTOMER2, 'select count(*)::int n from public.cart_items');
    assert(r.rows[0].n === 2, `expected 2 lines after a second merge, got ${r.rows[0].n}`);
    await as(CUSTOMER2, 'delete from public.cart_items');
  });

  await check('a signed-out visitor cannot merge into anyone cart', async () => {
    const e = await denied(null, `select public.merge_guest_cart('[]'::jsonb)`);
    assert(/authenticated|permission/i.test(e.message), e.message);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nGuest cart pricing');

  await check('guest cart is priced from the catalogue, not the request', async () => {
    const r = await as(
      null,
      `select public.guest_cart_preview($1::jsonb) as p`,
      [JSON.stringify([{ product_id: HEADPHONES, quantity: 2, unit_price: 1, line_total: 2 }])],
    );
    const p = r.rows[0].p;
    assert(p.lines.length === 1, `expected 1 line, got ${p.lines.length}`);
    assert(Number(p.lines[0].unit_price) === 12500, `unit price was ${p.lines[0].unit_price}`);
    assert(Number(p.subtotal) === 25000, `subtotal was ${p.subtotal}, expected 25000`);
  });

  await check('guest cart drops products that are no longer purchasable', async () => {
    await db.exec(`update public.products set status='draft' where id='${SPEAKERS}'`);
    const r = await as(null, `select public.guest_cart_preview($1::jsonb) as p`, [
      JSON.stringify([{ product_id: SPEAKERS, quantity: 1 }]),
    ]);
    assert(r.rows[0].p.lines.length === 0, 'a draft product was priced into a guest cart');
    await db.exec(`update public.products set status='active' where id='${SPEAKERS}'`);
  });

  await check('guest cart flags a quantity above stock', async () => {
    const r = await as(null, `select public.guest_cart_preview($1::jsonb) as p`, [
      JSON.stringify([{ product_id: SPEAKERS, quantity: 999 }]),
    ]);
    assert(r.rows[0].p.lines[0].issue !== null, 'no stock warning on an oversized line');
  });

  await check('guest cart survives a hand-edited localStorage value', async () => {
    const r = await as(null, `select public.guest_cart_preview($1::jsonb) as p`, [
      JSON.stringify([
        { product_id: 'not-a-uuid', quantity: 1 },
        { nonsense: true },
        { product_id: HEADPHONES, quantity: 'abc' },
      ]),
    ]);
    // Bad entries are dropped; the salvageable one defaults to quantity 1.
    assert(r.rows[0].p.lines.length === 1, `expected 1 salvaged line, got ${r.rows[0].p.lines.length}`);
    assert(r.rows[0].p.lines[0].quantity === 1, 'quantity did not fall back to 1');
  });

  await check('guest cart computes the delivery fee server-side', async () => {
    const r = await as(null, `select public.guest_cart_preview($1::jsonb) as p`, [
      JSON.stringify([{ product_id: OXFORD, variant_id: null, quantity: 1 }]),
    ]);
    // The oxford shirt has variants, so it is dropped and the cart is empty.
    assert(r.rows[0].p.lines.length === 0, 'a variant product was added without an option');
    assert(Number(r.rows[0].p.delivery_fee) === 0, 'delivery charged on an empty cart');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nAnalytics');

  await check('vendor analytics are scoped to the caller shop', async () => {
    const r = await as(VENDOR1, 'select public.vendor_dashboard_stats() as s');
    assert(r.rows[0].s.shop_id === SHOP1, JSON.stringify(r.rows[0].s));
    assert(Number(r.rows[0].s.orders) >= 1, 'no orders counted');
  });

  await check('vendor cannot read platform analytics', async () => {
    const e = await denied(VENDOR1, 'select public.admin_dashboard_stats()');
    assert(/permission/i.test(e.message), e.message);
  });

  await check('admin analytics aggregate in SQL', async () => {
    const r = await as(ADMIN, 'select public.admin_dashboard_stats() as s');
    const s = r.rows[0].s;
    assert(Number(s.total_products) === 12, `total_products ${s.total_products}`);
    assert(Number(s.active_shops) === 3, `active_shops ${s.active_shops}`);
    const series = await as(ADMIN, 'select * from public.admin_sales_series()');
    assert(series.rows.length >= 28, `series length ${series.rows.length}`);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nEvents, preferences and agent permissions');

  await check('record_event derives the shop and the caller, never trusts them', async () => {
    await as(CUSTOMER, `select public.record_event('product.viewed', 'product', $1, 'sess-1', 199)`, [HEADPHONES]);
    const r = await as(ADMIN, `select user_id, shop_id, session_id, type from public.commerce_events order by id desc limit 1`);
    assert(r.rows[0].user_id === CUSTOMER, `user_id ${r.rows[0].user_id}`);
    assert(r.rows[0].shop_id === SHOP1, `shop_id ${r.rows[0].shop_id}`);
    assert(r.rows[0].type === 'product.viewed', r.rows[0].type);
  });

  await check('record_event bumps the product view counter exactly once', async () => {
    const before = await as(null, 'select view_count from public.products where id = $1', [SPEAKERS]);
    await as(null, `select public.record_event('product.viewed', 'product', $1)`, [SPEAKERS]);
    const after = await as(null, 'select view_count from public.products where id = $1', [SPEAKERS]);
    assert(after.rows[0].view_count === before.rows[0].view_count + 1,
      `${before.rows[0].view_count} -> ${after.rows[0].view_count}`);
  });

  await check('a shopper cannot read another shopper events', async () => {
    await as(CUSTOMER2, `select public.record_event('product.viewed', 'product', $1)`, [HEADPHONES]);
    const r = await as(CUSTOMER, 'select count(*)::int as n from public.commerce_events where user_id = $1', [CUSTOMER2]);
    assert(r.rows[0].n === 0, `customer read ${r.rows[0].n} of another shopper events`);
  });

  await check('a vendor sees only their own shop events', async () => {
    const r = await as(VENDOR1, 'select count(*) filter (where shop_id <> $1)::int as other from public.commerce_events', [SHOP1]);
    assert(r.rows[0].other === 0, `vendor saw ${r.rows[0].other} events from other shops`);
  });

  await check('agent permissions default to no spending', async () => {
    const r = await as(CUSTOMER, 'select public.agent_permissions_for_me() as p');
    const p = r.rows[0].p;
    assert(p.can_search === true, 'search should be on by default');
    assert(p.can_add_to_cart === false, 'add_to_cart must default to off');
    assert(p.can_place_orders === false, 'place_orders must default to off');
    assert(p.can_use_saved_payment === false, 'saved payment must default to off');
  });

  await check('a shopper cannot grant permissions to another account', async () => {
    await as(CUSTOMER2, `insert into public.agent_permissions (user_id) values ($1)
                         on conflict (user_id) do nothing`, [CUSTOMER2]);

    // RLS filters the UPDATE rather than raising, so the proof is that the
    // other account's row is untouched — and that a forged INSERT is refused.
    const r = await as(CUSTOMER, `update public.agent_permissions set can_place_orders = true
                                   where user_id = $1`, [CUSTOMER2]);
    assert(r.affectedRows === 0, `update touched ${r.affectedRows} row(s) of another account`);

    const e = await denied(CUSTOMER, `insert into public.agent_permissions (user_id, can_place_orders)
                                       values ($1, true)`, [CUSTOMER2]);
    assert(/policy/i.test(e.message), e.message);

    const row = await as(CUSTOMER2, 'select can_place_orders from public.agent_permissions where user_id = $1', [CUSTOMER2]);
    assert(row.rows[0].can_place_orders === false, 'another account granted itself spending rights');
  });

  await check('price alerts reject a target that is already met', async () => {
    const e = await denied(CUSTOMER, `select public.set_price_alert($1, 999999)`, [HEADPHONES]);
    assert(/already met/i.test(e.message), e.message);
  });

  await check('price alerts are set and re-read by their owner only', async () => {
    const r = await as(CUSTOMER, `select public.set_price_alert($1, 100) as a`, [HEADPHONES]);
    assert(Number(r.rows[0].a.target) === 100, JSON.stringify(r.rows[0].a));
    const mine = await as(CUSTOMER, 'select count(*)::int as n from public.price_alerts');
    const theirs = await as(CUSTOMER2, 'select count(*)::int as n from public.price_alerts');
    assert(mine.rows[0].n === 1, `owner sees ${mine.rows[0].n}`);
    assert(theirs.rows[0].n === 0, `another shopper sees ${theirs.rows[0].n}`);
  });

  await check('a price drop notifies the watcher and closes the alert', async () => {
    await db.exec(`update public.products set price = 50 where id = '${HEADPHONES}'`);

    const r = await as(CUSTOMER, `select count(*)::int as n from public.notifications
                                   where data ->> 'kind' = 'price_target'`);
    assert(r.rows[0].n >= 1, 'no price-target notification was raised');

    const alert = await as(CUSTOMER, 'select notified_at from public.price_alerts limit 1');
    assert(alert.rows[0].notified_at !== null, 'the alert was left open and would fire again');

    await db.exec(`update public.products set price = 12500 where id = '${HEADPHONES}'`);
  });

  await check('a guest can read review authors through public_profiles', async () => {
    // 0008 granted this view, then revoked it again three hundred lines later
    // with `revoke all on all tables` — which includes views. Every embed of it
    // failed, the query layer logged and returned [], and product pages showed
    // "Reviews (0)". 0025 grants it back.
    const r = await as(null, 'select count(*)::int as n from public.public_profiles');
    assert(r.rows[0].n >= 1, 'a guest cannot read public_profiles');

    const cols = await as(null, 'select * from public.public_profiles limit 1');
    const leaked = Object.keys(cols.rows[0]).filter((c) =>
      ['email', 'phone', 'role', 'status'].includes(c));
    assert(leaked.length === 0, `public_profiles exposes ${leaked.join(', ')}`);
  });

  await check('a guest cannot read the margin views', async () => {
    const e = await denied(null, 'select cost_price from public.vendor_products limit 1');
    assert(/permission denied/i.test(e.message), e.message);
    const e2 = await denied(null, 'select cost_price from public.vendor_product_variants limit 1');
    assert(/permission denied/i.test(e2.message), e2.message);
  });

  await check('a vendor reads only their own margins', async () => {
    const mine = await as(VENDOR1, 'select shop_id from public.vendor_products');
    assert(mine.rows.length >= 1, 'vendor sees no products of their own');
    assert(mine.rows.every((row) => row.shop_id === SHOP1), 'vendor saw another shop margins');
  });

  /* ------------------------------------------------------------------ */
  console.log('\nMachine-readable commerce');

  await check('ai_product returns one canonical document', async () => {
    const r = await as(null, 'select public.ai_product($1) as p', [HEADPHONES]);
    const p = r.rows[0].p;
    assert(p.id === HEADPHONES, 'wrong product');
    assert(typeof p.price === 'number' || typeof p.price === 'string', 'no price');
    assert(p.seller && p.seller.slug, 'no seller');
    assert(p.availability === 'in_stock' || p.availability === 'out_of_stock', p.availability);
    assert(!('cost_price' in p), 'ai_product leaked the vendor cost price');
  });

  await check('ai_product hides a product whose shop is not active', async () => {
    await db.exec(`update public.shops set status = 'suspended' where id = '${SHOP1}'`);
    const r = await as(null, 'select public.ai_product($1) as p', [HEADPHONES]);
    assert(r.rows[0].p === null, 'a suspended shop product was still exposed');
    await db.exec(`update public.shops set status = 'active' where id = '${SHOP1}'`);
  });

  await check('ai_search ranks the same way the storefront does', async () => {
    const r = await as(null, `select public.ai_search('headphones') as s`);
    const s = r.rows[0].s;
    assert(Array.isArray(s.results), 'no results array');
    assert(s.results.length >= 1, 'search found nothing');
    assert(s.query === 'headphones', `echoed query ${s.query}`);
    assert(s.results.every((row) => !('cost_price' in row)), 'ai_search leaked the vendor cost price');
  });

  await check('ai_search reports an honest empty result', async () => {
    const r = await as(null, `select public.ai_search('zzzzqqqxnothing') as s`);
    assert(r.rows[0].s.results.length === 0, 'invented a match');
    assert(Number(r.rows[0].s.total_matches) === 0, 'total disagreed with the results array');
    assert(r.rows[0].s.returned === 0, 'returned disagreed with the results array');
  });

  await check('ai_compare unions the specification keys', async () => {
    const r = await as(null, 'select public.ai_compare($1::uuid[]) as c', [`{${HEADPHONES},${SPEAKERS}}`]);
    const c = r.rows[0].c;
    assert(c.compared === 2, `compared ${c.compared}`);
    assert(Array.isArray(c.specification_keys), 'no specification_keys');
    assert(c.products[0].id === HEADPHONES, 'comparison did not preserve the requested order');
  });

  await check('ai_compare is capped and skips products that do not exist', async () => {
    const missing = '00000000-0000-4000-8000-0000000000ff';
    const r = await as(null, 'select public.ai_compare($1::uuid[]) as c', [`{${HEADPHONES},${missing}}`]);
    assert(r.rows[0].c.compared === 1, `compared ${r.rows[0].c.compared}`);
  });

  await check('ai_product_feed pages the active catalogue', async () => {
    const r = await as(null, 'select public.ai_product_feed(2, 0) as f');
    const f = r.rows[0].f;
    assert(f.count === 2, `count ${f.count}`);
    assert(Number(f.total) === 12, `total ${f.total}`);
    const page2 = await as(null, 'select public.ai_product_feed(2, 2) as f');
    assert(page2.rows[0].f.products[0].id !== f.products[0].id, 'paging returned the same first row');
  });

  await check('inventory_forecast is scoped to the caller shop and labels itself', async () => {
    const r = await as(VENDOR1, 'select public.inventory_forecast(30) as f');
    const rows = r.rows[0].f;
    assert(Array.isArray(rows) && rows.length >= 1, 'no forecast rows');
    assert(rows.every((row) => 'days_of_stock' in row && 'recommendation' in row), 'missing forecast fields');
    const e = await denied(CUSTOMER, 'select public.inventory_forecast(30)');
    assert(/shop/i.test(e.message), e.message);
  });

  await check('shop_funnel counts only this shop', async () => {
    const r = await as(VENDOR1, 'select public.shop_funnel(30) as f');
    const f = r.rows[0].f;
    assert(Number(f.product_views) >= 1, `product_views ${f.product_views}`);
    assert(Array.isArray(f.products), 'no per-product breakdown');
  });

  await check('platform_funnel needs analytics.read', async () => {
    const r = await as(ADMIN, 'select public.platform_funnel(7) as f');
    const f = r.rows[0].f;
    assert(f.current && f.previous, 'no period comparison');
    const e = await denied(VENDOR1, 'select public.platform_funnel(7)');
    assert(/permission/i.test(e.message), e.message);
  });

  /* ------------------------------------------------------------------ */
  console.log('\nReturns & refunds');

  let returnId = null;

  await check('returnable_items reports what is still eligible', async () => {
    const os = await db.query(
      'select id from public.order_shops where order_id=$1 and shop_id=$2', [orderId, SHOP1]);
    const r = await as(CUSTOMER, 'select public.returnable_items($1) as v', [os.rows[0].id]);
    const v = r.rows[0].v;
    assert(v.eligible === true, `not eligible: ${v.reason}`);
    assert(v.items.length >= 1, 'no returnable items listed');
    assert(Number(v.items[0].returnable) === Number(v.items[0].ordered), 'returnable != ordered');
  });

  await check('a shopper cannot inspect another shopper order', async () => {
    const os = await db.query(
      'select id from public.order_shops where order_id=$1 and shop_id=$2', [orderId, SHOP1]);
    const r = await as(CUSTOMER2, 'select public.returnable_items($1) as v', [os.rows[0].id]);
    assert(r.rows[0].v.eligible === false && r.rows[0].v.reason === 'not_found',
      JSON.stringify(r.rows[0].v));
    assert(r.rows[0].v.items.length === 0, 'another order leaked its line items');
  });

  await check('the refund is computed from the purchase snapshot, not the request', async () => {
    const os = await db.query(
      'select id from public.order_shops where order_id=$1 and shop_id=$2', [orderId, SHOP1]);
    const items = await db.query(
      'select id, quantity, unit_price from public.order_items where order_shop_id=$1',
      [os.rows[0].id]);
    const line = items.rows[0];

    const r = await as(CUSTOMER, `select public.request_return($1,'damaged',$2::jsonb,'Arrived cracked') as v`, [
      os.rows[0].id,
      JSON.stringify([{ order_item_id: line.id, quantity: line.quantity }]),
    ]);
    const v = r.rows[0].v;
    returnId = v.id;

    const expected = Number(line.unit_price) * line.quantity;
    assert(Number(v.refund_amount) === expected,
      `refund ${v.refund_amount}, expected ${expected} from the snapshot`);
    assert(/^RT-/.test(v.return_number), `bad return number ${v.return_number}`);
  });

  await check('a second open return on the same sub-order is refused', async () => {
    const os = await db.query(
      'select id from public.order_shops where order_id=$1 and shop_id=$2', [orderId, SHOP1]);
    const items = await db.query(
      'select id from public.order_items where order_shop_id=$1', [os.rows[0].id]);
    const e = await denied(CUSTOMER,
      `select public.request_return($1,'quality',$2::jsonb)`,
      [os.rows[0].id, JSON.stringify([{ order_item_id: items.rows[0].id, quantity: 1 }])]);
    assert(/already an open return/i.test(e.message), e.message);
  });

  await check('a return is visible to its owner and its shop, and nobody else', async () => {
    const mine = await as(CUSTOMER, 'select count(*)::int n from public.return_requests');
    const shop = await as(VENDOR1, 'select count(*)::int n from public.return_requests');
    const other = await as(CUSTOMER2, 'select count(*)::int n from public.return_requests');
    const rival = await as(VENDOR2, 'select count(*)::int n from public.return_requests');
    assert(mine.rows[0].n === 1, `owner sees ${mine.rows[0].n}`);
    assert(shop.rows[0].n === 1, `shop sees ${shop.rows[0].n}`);
    assert(other.rows[0].n === 0, `another shopper sees ${other.rows[0].n}`);
    assert(rival.rows[0].n === 0, `another vendor sees ${rival.rows[0].n}`);
  });

  await check('a return cannot be written directly, only through the functions', async () => {
    const e = await denied(CUSTOMER,
      `update public.return_requests set refund_amount = 999999 where id=$1`, [returnId]);
    assert(/permission denied|policy/i.test(e.message), e.message);
  });

  await check('a rival vendor cannot resolve a return that is not theirs', async () => {
    const e = await denied(VENDOR2, `select public.resolve_return($1,'approved')`, [returnId]);
    assert(/permission/i.test(e.message), e.message);
  });

  await check('the state machine refuses to skip straight to refunded from requested', async () => {
    const e = await denied(VENDOR1, `select public.resolve_return($1,'received')`, [returnId]);
    assert(/cannot go from/i.test(e.message), e.message);
  });

  await check('refunding restocks, logs a movement and marks the order refunded', async () => {
    const os = await db.query(
      'select id from public.order_shops where order_id=$1 and shop_id=$2', [orderId, SHOP1]);
    const line = await db.query(
      'select product_id, quantity from public.order_items where order_shop_id=$1', [os.rows[0].id]);
    const before = await db.query('select stock_quantity, sold_count from public.products where id=$1',
      [line.rows[0].product_id]);

    await as(VENDOR1, `select public.resolve_return($1,'approved','Send it back')`, [returnId]);
    await as(VENDOR1, `select public.resolve_return($1,'received')`, [returnId]);
    await as(VENDOR1, `select public.resolve_return($1,'refunded','Refunded in full')`, [returnId]);

    const after = await db.query('select stock_quantity, sold_count from public.products where id=$1',
      [line.rows[0].product_id]);
    assert(after.rows[0].stock_quantity === before.rows[0].stock_quantity + line.rows[0].quantity,
      `stock ${before.rows[0].stock_quantity} -> ${after.rows[0].stock_quantity}`);
    assert(after.rows[0].sold_count === before.rows[0].sold_count - line.rows[0].quantity,
      'sold_count was not corrected');

    const mv = await db.query(
      "select count(*)::int n from public.inventory_movements where reason='order_returned'");
    assert(mv.rows[0].n >= 1, 'no inventory movement recorded for the return');

    const os2 = await db.query('select status from public.order_shops where id=$1', [os.rows[0].id]);
    assert(os2.rows[0].status === 'returned', `sub-order status ${os2.rows[0].status}`);

    // Only one of two shops was returned, so the order is partially refunded.
    const o = await db.query('select payment_status from public.orders where id=$1', [orderId]);
    assert(o.rows[0].payment_status === 'partially_refunded',
      `payment_status ${o.rows[0].payment_status}`);
  });

  await check('a refunded return is terminal', async () => {
    const e = await denied(VENDOR1, `select public.resolve_return($1,'approved')`, [returnId]);
    assert(/cannot go from/i.test(e.message), e.message);
  });

  await check('the customer was told at each step', async () => {
    const r = await as(CUSTOMER,
      `select count(*)::int n from public.notifications where data ->> 'return_id' = $1`, [returnId]);
    assert(r.rows[0].n >= 3, `only ${r.rows[0].n} return notifications`);
  });

  await check('a return outside the window is refused', async () => {
    const os = await db.query(
      'select id from public.order_shops where order_id=$1 and shop_id=$2', [orderId, SHOP2]);
    // Ages the delivery itself. Before 0026 this test aged `updated_at`, which
    // the set_updated_at trigger immediately overwrote — the window silently
    // never closed.
    await db.query(`update public.order_shops set delivered_at = now() - interval '60 days' where id=$1`,
      [os.rows[0].id]);
    const items = await db.query('select id from public.order_items where order_shop_id=$1',
      [os.rows[0].id]);
    const e = await denied(CUSTOMER, `select public.request_return($1,'quality',$2::jsonb)`,
      [os.rows[0].id, JSON.stringify([{ order_item_id: items.rows[0].id, quantity: 1 }])]);
    assert(/return window/i.test(e.message), e.message);

    const v = await as(CUSTOMER, 'select public.returnable_items($1) as v', [os.rows[0].id]);
    assert(v.rows[0].v.reason === 'window_closed', JSON.stringify(v.rows[0].v));
  });

  /* ------------------------------------------------------------------ */
  console.log(`\n${passed} passed, ${failures.length} failed\n`);
  await db.close();
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error('\nharness error:', e);
  process.exit(1);
});
