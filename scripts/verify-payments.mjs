#!/usr/bin/env node
/**
 * Drives a complete online payment over HTTP.
 *
 *   npm run verify:payments -- <base-url> <demo-password>
 *
 * Everything else about payments is proven in the database suite. What this
 * covers is the part that only exists between processes: the redirect, the
 * webhook arriving as a separate request, the signature check, and the order
 * actually changing state as a result.
 *
 * It must be run against a **development** server. The mock gateway refuses to
 * exist when NODE_ENV is production — a fake gateway that can mark orders paid
 * is not something to leave reachable — so this is the one suite that cannot
 * run against the production build, by design.
 *
 *   npm run dev -- -p 3011
 *   npm run verify:payments -- http://localhost:3011 <password>
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const C = { reset: '[0m', dim: '[2m', green: '[32m', red: '[31m', bold: '[1m' };

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, '');
}

const BASE = (process.argv[2] || 'http://localhost:3011').replace(/\/$/, '');
const PASSWORD = process.argv[3] || process.env.DEMO_PASSWORD;
const MOCK_SECRET = process.env.MOCK_PAYMENT_SECRET;

if (!PASSWORD) throw new Error('Usage: node scripts/verify-payments.mjs <base-url> <password>');
if (!MOCK_SECRET) throw new Error('MOCK_PAYMENT_SECRET must be set to run this suite.');

const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let passed = 0;
const failures = [];

function report(ok, name, detail) {
  if (ok) {
    passed++;
    console.log(`  ${C.green}PASS${C.reset} ${name}`);
  } else {
    failures.push(name);
    console.log(`  ${C.red}FAIL${C.reset} ${name}\n       ${C.dim}${detail ?? ''}${C.reset}`);
  }
}

/** Posts a webhook exactly as the mock gateway's hosted page would. */
async function postWebhook(body, { signed = true } = {}) {
  return fetch(`${BASE}/api/payments/mock/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(signed ? { 'x-mock-signature': MOCK_SECRET } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function orderState(orderId) {
  const { data } = await admin
    .from('orders')
    .select('payment_status, order_status, total, currency')
    .eq('id', orderId)
    .single();
  return data;
}

async function main() {
  console.log(`\n${C.bold}Bazario — online payment, end to end${C.reset}\n${C.dim}${BASE}${C.reset}\n`);

  // The gateway has to be switched on for place_order to accept it. Restored
  // at the end so the suite leaves the platform as it found it.
  const { data: before } = await admin.from('settings').select('value').eq('key', 'payments').single();
  await admin
    .from('settings')
    .update({ value: { ...before.value, online_enabled: true, provider: 'mock' } })
    .eq('key', 'payments');

  const { data: auth, error: authError } = await anon.auth.signInWithPassword({
    email: 'customer@bazario.test',
    password: PASSWORD,
  });
  if (authError) throw new Error(`sign-in: ${authError.message}`);
  const session = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { global: { headers: { Authorization: `Bearer ${auth.session.access_token}` } } },
  );

  const orderIds = [];

  try {
    console.log('Placing an order that needs paying for');

    const { data: address } = await session.from('addresses').select('id').limit(1).single();
    await session.rpc('add_to_cart', {
      p_product_id: 'e0000000-0000-4000-8000-000000000002',
      p_variant_id: null,
      p_quantity: 1,
    });

    const { data: placed, error: placeError } = await session.rpc('place_order', {
      p_address_id: address.id,
      p_payment_method: 'mock',
      p_coupon_code: null,
      p_notes: null,
    });
    report(!placeError && placed?.order_id, 'an order can be placed against an enabled gateway', placeError?.message);
    if (!placed?.order_id) throw new Error('cannot continue without an order');
    orderIds.push(placed.order_id);

    const state = await orderState(placed.order_id);
    report(
      state.payment_status === 'pending' && state.order_status === 'pending',
      'the order starts unpaid and unconfirmed',
      JSON.stringify(state),
    );

    const { data: intent, error: beginError } = await session.rpc('begin_payment', {
      p_order_id: placed.order_id,
      p_provider: 'mock',
    });
    report(!beginError && Number(intent?.amount) === Number(state.total),
      'begin_payment quotes the order total, not a client figure',
      beginError?.message ?? `${intent?.amount} vs ${state.total}`);

    const reference = `mock_${intent.payment_id}`;
    await admin.rpc('record_payment_session', {
      p_payment_id: intent.payment_id,
      p_provider_ref: reference,
      p_checkout_url: `${BASE}/api/payments/mock/checkout?ref=${reference}`,
      p_expires_at: null,
      p_raw: {},
    });

    console.log('\nWebhook verification');

    {
      const res = await postWebhook({ reference, status: 'paid', amount: state.total }, { signed: false });
      report(res.status === 400, 'an unsigned webhook is rejected', `status ${res.status}`);
      const after = await orderState(placed.order_id);
      report(after.payment_status === 'pending', 'and it changed nothing', after.payment_status);
    }

    {
      const res = await postWebhook({ reference, status: 'paid', amount: 1 });
      // Genuine sender, wrong amount: accepted as a message, refused as a fact.
      report(res.status === 200, 'a signed webhook with the wrong amount is answered 200', `status ${res.status}`);
      const after = await orderState(placed.order_id);
      report(
        after.payment_status !== 'paid',
        'but an underpaying callback never marks the order paid',
        `payment_status ${after.payment_status}`,
      );

      const { data: events } = await admin
        .from('payment_events')
        .select('outcome')
        .eq('provider_ref', reference)
        .eq('outcome', 'mismatch');
      report((events ?? []).length === 1, 'and the mismatch is recorded for reconciliation',
        `${(events ?? []).length} mismatch events`);
    }

    console.log('\nSettlement');

    // The mismatch marked the attempt failed, which is correct; a retry opens a
    // fresh attempt exactly as the shopper pressing "try again" would.
    await admin.from('payments').update({ status: 'pending' }).eq('provider_ref', reference);

    {
      const res = await postWebhook({
        reference,
        status: 'paid',
        amount: state.total,
        currency: state.currency,
      });
      report(res.status === 200, 'a correct webhook is accepted', `status ${res.status}`);

      const after = await orderState(placed.order_id);
      report(after.payment_status === 'paid', 'the order is paid', after.payment_status);
      report(after.order_status === 'confirmed', 'and confirmed for fulfilment', after.order_status);
    }

    {
      const res = await postWebhook({ reference, status: 'paid', amount: state.total });
      report(res.status === 200, 'a replayed webhook is accepted quietly', `status ${res.status}`);
      const { data: dupes } = await admin
        .from('payment_events')
        .select('outcome')
        .eq('provider_ref', reference)
        .eq('outcome', 'duplicate');
      report((dupes ?? []).length === 1, 'and settles nothing a second time',
        `${(dupes ?? []).length} duplicate events`);
    }

    console.log('\nThe hosted page');

    {
      const res = await fetch(
        `${BASE}/api/payments/mock/checkout?ref=nope&order=${placed.order_id}&amount=1`,
        { redirect: 'manual' },
      );
      report(
        res.status === 303 || res.status === 307,
        'the mock gateway redirects the shopper back',
        `status ${res.status}`,
      );
    }
  } finally {
    // Put the platform back exactly as it was, and cancel anything this suite
    // created so it can be run repeatedly without piling up orders.
    for (const id of orderIds) {
      await admin
        .from('orders')
        .update({ order_status: 'cancelled', cancelled_reason: 'verify:payments cleanup' })
        .eq('id', id);
    }
    await admin.from('settings').update({ value: before.value }).eq('key', 'payments');
    console.log(`\n${C.dim}Restored payment settings; ${orderIds.length} test order(s) cancelled.${C.reset}`);
  }

  console.log(`\n${passed} passed, ${failures.length} failed\n`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((error) => {
  console.error(`\n${C.red}${error.message}${C.reset}\n`);
  process.exit(1);
});
