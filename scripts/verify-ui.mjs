#!/usr/bin/env node
/**
 * Bazario — authenticated UI smoke test.
 *
 * Signs in with Supabase, writes the session into the cookie format
 * @supabase/ssr expects, then requests every dashboard route as that user and
 * checks it renders (and that the wrong role is refused).
 *
 *   node scripts/verify-ui.mjs <base-url> <demo-password>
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

const BASE = process.argv[2] || 'http://localhost:3000';

/** Aurora Over-Ear Headphones, from seed_demo.sql — price 12500. */
const PRODUCT = 'e0000000-0000-4000-8000-000000000001';
const PASSWORD = process.argv[3] || process.env.DEMO_PASSWORD;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Service role, used only to tidy up after checks that write. Never to assert a
 * security property — a check that passes because it bypassed RLS proves
 * nothing.
 */
// Named `service` rather than `admin`: main() already binds `admin` to a
// signed-in session, and a same-named const would sit in its temporal dead zone
// for the whole function.
const service = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

if (!PASSWORD) throw new Error('Usage: node scripts/verify-ui.mjs <base-url> <demo-password>');

const ref = new URL(URL_).hostname.split('.')[0];
const COOKIE = `sb-${ref}-auth-token`;
/** @supabase/ssr chunks the cookie once it exceeds this many characters. */
const CHUNK = 3180;

let passed = 0;
const failures = [];

function report(ok, name, detail) {
  if (ok) {
    passed++;
    console.log(`  ${C.green}PASS${C.reset} ${name}`);
  } else {
    failures.push(name);
    console.log(`  ${C.red}FAIL${C.reset} ${name}\n       ${C.dim}${detail}${C.reset}`);
  }
}

/** Serialises a Supabase session the way @supabase/ssr reads it back. */
function sessionCookies(session) {
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString('base64')}`;
  if (value.length <= CHUNK) return [`${COOKIE}=${value}`];
  const parts = [];
  for (let i = 0; i * CHUNK < value.length; i++) {
    parts.push(`${COOKIE}.${i}=${value.slice(i * CHUNK, (i + 1) * CHUNK)}`);
  }
  return parts;
}

async function signIn(email) {
  const client = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email}: ${error.message}`);
  return sessionCookies(data.session).join('; ');
}

/**
 * Asserts a route is refused.
 *
 * A guard's redirect arrives one of two ways. Without a `loading.tsx` the
 * headers have not flushed, so Next answers 307. With one the route streams,
 * headers go out as 200 and the redirect is delivered inside the RSC payload.
 * Both are correct — the property that matters is that the protected page is
 * never rendered — so this accepts either and then proves the content is absent.
 */
async function expectRefused(cookie, route, { mustNotContain = [] } = {}) {
  // Every legitimate refusal destination. /vendor/apply is deliberately
  // friendlier than a bare 403 for a customer who simply has no shop yet.
  const allowed = ['/forbidden', '/login', '/vendor/apply', '/suspended'];
  const res = await fetch(`${BASE}${route}`, {
    headers: { cookie, 'user-agent': 'bazario-verify' },
    redirect: 'manual',
  });

  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get('location') ?? '';
    report(
      allowed.some((target) => location.includes(target)),
      `${route} ${C.dim}(${res.status} -> ${location})${C.reset}`,
      `redirected to ${location}, expected one of ${allowed.join(', ')}`,
    );
    return;
  }

  if (res.status !== 200) {
    report(false, route, `expected a refusal, got ${res.status}`);
    return;
  }

  const html = await res.text();
  const streamedRedirect = allowed.some((target) =>
    new RegExp(`NEXT_REDIRECT[^"<]*${target.replace('/', '\\/')}`).test(html),
  );
  const leaked = mustNotContain.find((needle) => html.includes(needle));

  report(
    streamedRedirect && !leaked,
    `${route} ${C.dim}(streamed redirect)${C.reset}`,
    leaked
      ? `protected content leaked: "${leaked}"`
      : 'no redirect instruction found in the streamed payload',
  );
}

async function visit(cookie, route, { expect = 200, mustContain = [], mustNotContain = [] } = {}) {
  if (expect !== 200) return expectRefused(cookie, route, { mustNotContain });

  const res = await fetch(`${BASE}${route}`, {
    headers: { cookie, 'user-agent': 'bazario-verify' },
    redirect: 'manual',
  });

  if (res.status !== expect) {
    report(false, route, `expected ${expect}, got ${res.status}${res.headers.get('location') ? ` -> ${res.headers.get('location')}` : ''}`);
    return;
  }

  const html = await res.text();
  for (const needle of mustContain) {
    if (!html.includes(needle)) {
      report(false, route, `page rendered but is missing "${needle}"`);
      return;
    }
  }
  for (const needle of mustNotContain) {
    if (html.includes(needle)) {
      report(false, route, `page leaked "${needle}"`);
      return;
    }
  }
  report(true, `${route} ${C.dim}(${(html.length / 1024).toFixed(0)}kb)${C.reset}`);
}

/** POSTs JSON to an API route and returns the parsed body. */
async function api(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function main() {
  console.log(`\n${C.bold}Bazario — end-to-end UI${C.reset}\n${C.dim}${BASE}${C.reset}\n`);

  /* ---------------------------------------------------------------- */
  console.log('Guest journey (no session)');

  for (const route of [
    '/',
    '/products',
    '/products?q=headphones',
    '/products?q=zzzznothing',
    '/categories',
    '/shops',
    '/cart',
    '/wishlist',
    '/help',
    '/trust',
    '/compare',
  ]) {
    await visit('', route);
  }

  // The bundle slot always renders — with real co-purchase data where it
  // exists, and a clearly-labelled fallback where it does not.
  await visit('', '/products/aurora-over-ear-headphones', {
    mustContain: ['Customers also bought'],
  });
  {
    const res = await fetch(`${BASE}/products/aurora-over-ear-headphones`);
    const html = await res.text();
    const headings = ['Frequently bought together', 'Goes well with this', 'Complete the set'];
    report(
      headings.some((h) => html.includes(h)),
      'product page shows a bundle slot',
      'none of the bundle headings rendered',
    );
  }

  await visit('', '/products?q=zzzznothing', { mustContain: ['Popular right now'] });

  await visit('', '/products/aurora-over-ear-headphones', {
    // similar_products needs no order history, so this rail must appear even on
    // a catalogue that has never sold anything.
    mustContain: ['Similar products', 'Questions'],
  });

  {
    // Reviews are embedded through a view that has two foreign keys to
    // profiles. An unhinted embed fails with PGRST201, the query layer logs and
    // returns [], and the page renders "no reviews yet" for a product that has
    // them. Assert on real review content, not on the section heading.
    const html = await fetch(`${BASE}/products/aurora-over-ear-headphones`).then((r) => r.text());
    report(
      html.includes('Ayesha Siddiqua'),
      'product reviews are actually loaded, not silently swallowed',
      `no review author rendered — count reads ${html.match(/Reviews \(\\?"?,?(\d+)/)?.[1] ?? '?'}`,
    );
  }

  {
    // A guest cart must be priced from the catalogue, never from the request.
    const cart = await api('/api/cart/guest', {
      items: [{ product_id: 'e0000000-0000-4000-8000-000000000001', quantity: 2, unit_price: 1 }],
    });
    const priced = cart.lines?.[0];
    report(
      Number(priced?.unit_price) === 12500 && Number(cart.subtotal) === 25000,
      'guest cart ignores a forged unit price',
      `got unit_price=${priced?.unit_price} subtotal=${cart.subtotal}`,
    );
  }

  {
    const empty = await api('/api/cart/guest', { items: [] });
    report(
      Number(empty.delivery_fee) === 0 && empty.lines.length === 0,
      'empty guest cart is free and empty',
      JSON.stringify(empty),
    );
  }

  {
    const cards = await api('/api/products/cards', {
      ids: ['e0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000001'],
    });
    report(
      cards.products?.length === 2 && cards.products[0].id === 'e0000000-0000-4000-8000-000000000005',
      'recently-viewed hydration preserves order',
      JSON.stringify(cards.products?.map((p) => p.name)),
    );
  }

  {
    const res = await fetch(`${BASE}/api/search/suggest?q=oxfrd`);
    const data = await res.json();
    report(
      data.suggestions?.some((s) => s.label.includes('Oxford')),
      'search tolerates a typo end to end',
      JSON.stringify(data.suggestions),
    );
  }

  {
    const res = await fetch(`${BASE}/api/search/suggest?q=qwerty`);
    const data = await res.json();
    report(
      (data.suggestions ?? []).length === 0,
      'nonsense search returns nothing',
      JSON.stringify(data.suggestions),
    );
  }

  console.log('\nMachine-readable commerce (no session)');

  {
    const res = await fetch(`${BASE}/.well-known/ai-commerce.json`);
    const manifest = await res.json();
    report(
      res.status === 200 && Boolean(manifest.endpoints?.search && manifest.endpoints?.product),
      'agent discovery manifest is served',
      `status ${res.status}`,
    );
    // The promise the trust centre makes to shoppers has to hold here too.
    report(
      manifest.capabilities?.autonomous_purchase === false &&
        !Object.keys(manifest.endpoints ?? {}).some((k) => /order|checkout|buy|pay/i.test(k)),
      'manifest declares no autonomous purchase path',
      JSON.stringify({ capabilities: manifest.capabilities, endpoints: Object.keys(manifest.endpoints ?? {}) }),
    );
  }

  {
    const res = await fetch(`${BASE}/llms.txt`);
    const text = await res.text();
    report(
      res.status === 200 && /product/i.test(text),
      'llms.txt is served',
      `status ${res.status}, ${text.length} bytes`,
    );
  }

  {
    const res = await fetch(`${BASE}/api/ai/products/search?q=headphones&limit=5`);
    const data = await res.json();
    const first = data.results?.[0];
    report(
      res.status === 200 && Array.isArray(data.results) && data.results.length > 0,
      'AI search returns live catalogue results',
      JSON.stringify(data).slice(0, 200),
    );
    report(
      first && !('cost_price' in first),
      'AI search never exposes the vendor cost price',
      JSON.stringify(first ?? {}).slice(0, 200),
    );
    report(
      res.headers.get('access-control-allow-origin') === '*',
      'AI endpoints are reachable cross-origin',
      String(res.headers.get('access-control-allow-origin')),
    );
  }

  {
    const res = await fetch(`${BASE}/api/ai/products/search?q=zzzzqqxnothing`);
    const data = await res.json();
    report(
      res.status === 200 && (data.results ?? []).length === 0 && Number(data.total_matches) === 0,
      'AI search reports an honest empty result',
      JSON.stringify(data).slice(0, 200),
    );
  }

  {
    const res = await fetch(`${BASE}/api/ai/products/${PRODUCT}`);
    const data = await res.json();
    report(
      res.status === 200 && data.product?.id === PRODUCT && Number(data.product?.price) === 12500,
      'AI product document carries the live price',
      JSON.stringify(data).slice(0, 200),
    );
  }

  {
    const res = await fetch(`${BASE}/api/ai/products/00000000-0000-4000-8000-0000000000ff`);
    report(res.status === 404, 'AI product 404s rather than inventing a product', `status ${res.status}`);
  }

  {
    const res = await fetch(`${BASE}/api/ai/feed?limit=3`);
    const data = await res.json();
    report(
      res.status === 200 && data.products?.length === 3 && Number(data.total) > 3,
      'AI product feed pages the catalogue',
      JSON.stringify({ count: data.products?.length, total: data.total }),
    );
  }

  {
    // A price shown to a person and a price shown to an agent must be the same
    // number — that is the whole promise of one canonical document.
    const page = await fetch(`${BASE}/products/aurora-over-ear-headphones`).then((r) => r.text());
    const api = await fetch(`${BASE}/api/ai/products/${PRODUCT}`).then((r) => r.json());
    const price = Number(api.product?.price).toLocaleString();
    report(
      page.includes(price),
      'the page and the agent API quote the same price',
      `api ${price} not found in the rendered page`,
    );
  }

  {
    const res = await fetch(`${BASE}/robots.txt`);
    const text = await res.text();
    report(
      /Allow:\s*\/api\/ai\//.test(text) && /Disallow:\s*\/account/.test(text),
      'robots.txt opens the AI API and closes private areas',
      text.slice(0, 300),
    );
  }

  {
    // The assistants are optional. With no key configured every surface must
    // say so plainly and the API must refuse cleanly — not 500, and not pretend.
    const configured = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || process.env.OPENROUTER_API_KEY);
    const html = await fetch(`${BASE}/assistant`).then((r) => r.text());
    report(
      configured
        ? html.includes('Shopping assistant') && !html.includes('not switched on')
        : html.includes('not switched on'),
      `assistant page matches its configuration (key ${configured ? 'set' : 'absent'})`,
      html.includes('not switched on') ? 'reports switched off' : 'reports available',
    );

    const res = await fetch(`${BASE}/api/assistant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }),
    });
    report(
      configured ? res.status === 200 : res.status === 503,
      'assistant API refuses cleanly when unconfigured',
      `status ${res.status}`,
    );
  }

  console.log('\nGraphics');

  {
    // An SVG that fails to render leaves no error behind — it renders nothing.
    // These assert the marks and illustrations are actually in the markup.
    const home = await fetch(`${BASE}/`).then((r) => r.text());
    const count = (html, needle) => (html.match(new RegExp(needle, 'g')) ?? []).length;

    report(
      count(home, 'viewBox="0 0 32 32"') >= 2,
      'the brand mark renders in the header and footer',
      `${count(home, 'viewBox="0 0 32 32"')} marks found`,
    );
    report(
      count(home, 'viewBox="0 0 100 100"') >= 4,
      'generated artwork fills the tiles that have no photograph',
      `${count(home, 'viewBox="0 0 100 100"')} generated pieces`,
    );
    report(
      home.includes('hero-mesh') && home.includes('hero-weave'),
      'the hero draws its colour and texture layers',
      'one of the hero layers is missing',
    );

    // Every illustration is decorative; the words beside it carry the meaning.
    // A screen reader announcing them twice would be worse than not at all.
    const decorative = /<svg[^>]*viewBox="0 0 160 130"(?![^>]*aria-hidden)/;
    for (const [path, expect] of [
      ['/products?q=zzzznothingatall', 'search'],
      ['/wishlist', 'basket'],
      ['/compare', 'search'],
      ['/offline', 'offline'],
      ['/not-a-real-page-at-all', '404'],
    ]) {
      const html = await fetch(`${BASE}${path}`).then((r) => r.text());
      report(
        count(html, 'viewBox="0 0 160 130"') >= 1,
        `${path} shows an illustration rather than a grey icon`,
        `expected the ${expect} illustration`,
      );
      report(!decorative.test(html), `${path} marks its illustration decorative`, 'missing aria-hidden');
    }
  }

  console.log('\nGuest checkout');

  {
    const guest = createClient(URL_, ANON, { auth: { persistSession: false } });

    // A guest reaches checkout rather than being bounced to sign in. This was
    // gated by middleware, so a regression here is silent: the page still works
    // for signed-in users and simply becomes unreachable for everyone else.
    const page = await fetch(`${BASE}/checkout`, { redirect: 'manual' });
    report(page.status === 200, 'a guest reaches checkout', `status ${page.status}`);
    report(
      (await page.text()).includes('No account needed'),
      'and is told no account is needed',
      'the guest flow did not render',
    );

    // A real purchase, with a forged unit price in the payload.
    const email = `verify-${Date.now()}@example.test`;
    const { data: order, error } = await guest.rpc('place_guest_order', {
      p_items: [
        { product_id: 'e0000000-0000-4000-8000-000000000001', quantity: 1, unit_price: 1 },
      ],
      p_email: email,
      p_full_name: 'Verify Guest',
      p_phone: '01700000000',
      p_address: { address_line: '1 Verify Road', city: 'Dhaka', country: 'Bangladesh' },
      p_payment_method: 'cod',
      p_coupon_code: null,
      p_notes: null,
    });

    report(!error && order?.ok, 'a guest can place a real order', error?.message);

    if (order?.ok) {
      const { data: live } = await guest.rpc('ai_product', {
        p_id: 'e0000000-0000-4000-8000-000000000001',
        p_slug: null,
      });
      report(
        Number(order.subtotal) === Number(live.price),
        'the forged unit price in the payload is ignored',
        `charged ${order.subtotal} against a live price of ${live.price}`,
      );
      report(order.guest_token !== null, 'a tracking token is issued', 'no token');

      // The token is the only key: the order row itself must be unreadable.
      const direct = await guest.from('orders').select('id').eq('id', order.order_id);
      report(
        Boolean(direct.error) || (direct.data ?? []).length === 0,
        'the order row itself stays unreadable without the token',
        `read ${(direct.data ?? []).length} rows`,
      );

      // The emailed link should hand the token to a cookie and redirect, so it
      // never reaches the rendered HTML at all.
      const bounce = await fetch(`${BASE}/orders/track?token=${order.guest_token}`, {
        redirect: 'manual',
      });
      report(
        bounce.status === 307 || bounce.status === 302,
        'the emailed link redirects rather than rendering with the token in the URL',
        `status ${bounce.status}`,
      );

      // A page cannot set a cookie, so the token is stored by a route handler.
      const hop = await fetch(`${BASE}/orders/track/claim?token=${order.guest_token}`, {
        redirect: 'manual',
      });
      const setCookie = hop.headers.get('set-cookie') ?? '';
      report(
        setCookie.includes('bazario_track') && /httponly/i.test(setCookie),
        'the token is moved into an httpOnly cookie',
        setCookie.slice(0, 120),
      );
      report(
        /path=\/orders\/track/i.test(setCookie),
        'and scoped to the tracking path, so it rides along with nothing else',
        setCookie.slice(0, 120),
      );

      // Follow the redirect with the cookie, as a browser would.
      const jar = setCookie.split(';')[0];
      const tracked = await fetch(`${BASE}/orders/track`, { headers: { cookie: jar } });
      const trackedHtml = await tracked.text();
      report(
        tracked.status === 200 && trackedHtml.includes(order.order_number),
        'the order is shown once the cookie is set',
        `status ${tracked.status}`,
      );
      // A shared screenshot of view-source must not hand over access.
      report(
        !trackedHtml.includes(order.guest_token),
        'and the token never appears in the page body',
        'the tracking token is visible in the rendered HTML',
      );
      report(
        /noindex/i.test(tracked.headers.get('x-robots-tag') ?? '') ||
          trackedHtml.includes('noindex'),
        'the tracking page is never indexed',
        String(tracked.headers.get('x-robots-tag')),
      );

      // Clean up: this placed a real order against the live project, and
      // stock was decremented when it was created.
      //
      // Marking the row cancelled with a plain update is *not* enough — that
      // leaves the reserved units gone, so every run of this suite would quietly
      // eat one unit of inventory. Stock is restored the same way the expiry job
      // does it, per sub-order, before the order is closed.
      const { data: subOrders } = await service
        .from('order_shops')
        .select('id')
        .eq('order_id', order.order_id);

      for (const sub of subOrders ?? []) {
        await service.rpc('restore_order_shop_stock', {
          p_order_shop_id: sub.id,
          p_reason: 'order_cancelled',
        });
      }

      await service
        .from('order_shops')
        .update({ status: 'cancelled' })
        .eq('order_id', order.order_id);
      await service
        .from('orders')
        .update({
          order_status: 'cancelled',
          payment_status: 'failed',
          cancelled_at: new Date().toISOString(),
          cancelled_reason: 'verify:ui cleanup',
        })
        .eq('id', order.order_id);
    }

    const bad = await fetch(`${BASE}/orders/track`, {
      headers: { cookie: 'bazario_track=00000000-0000-4000-8000-0000000000ff' },
    });
    report(
      (await bad.text()).includes('no longer works'),
      'a wrong token is a dead end rather than an oracle',
      'a bogus token revealed something',
    );
  }

  console.log('\nReviews & price transparency');

  {
    const html = await fetch(`${BASE}/products/aurora-over-ear-headphones`).then((r) => r.text());
    report(html.includes('Was this helpful'), 'reviews can be voted on', 'no helpfulness control');
    report(
      html.includes('Most helpful'),
      'reviews default to most helpful rather than newest',
      'no sort control',
    );
    // The chart deliberately renders nothing below three data points — a line
    // between the only two prices ever recorded is not a history. So the
    // assertion is conditional on there being one, and checks the *rule* holds
    // in both directions rather than demanding the chart unconditionally.
    const priced = createClient(URL_, ANON, { auth: { persistSession: false } });
    const { data: history } = await priced.rpc('price_history_for', {
      p_product_id: 'e0000000-0000-4000-8000-000000000001',
      p_days: 90,
    });
    const points = history?.points?.length ?? 0;

    report(
      points >= 3 ? html.includes('Price over the last') : !html.includes('Price over the last'),
      points >= 3
        ? 'the product page shows what it has actually cost'
        : `no chart drawn from only ${points} data point(s), which is correct`,
      `${points} points, chart ${html.includes('Price over the last') ? 'shown' : 'hidden'}`,
    );

    // The figure a discount must legally be measured against is always
    // computed, whether or not there is enough history to draw.
    report(
      history !== null && history.lowest_30d !== undefined,
      'the 30-day lowest price is computed for every product',
      JSON.stringify(history ?? {}).slice(0, 120),
    );
    report(
      Number(history?.genuine_discount ?? 0) === 0 ||
        Number(history.lowest_30d) > Number(history.current),
      'a discount is only claimed when the price really is below the 30-day low',
      JSON.stringify({ d: history?.genuine_discount, low: history?.lowest_30d, now: history?.current }),
    );

    // The review API returns the reader's own vote, so it must never be cached.
    const api = await fetch(`${BASE}/api/reviews?product=e0000000-0000-4000-8000-000000000001`);
    const page = await api.json();
    report(
      api.status === 200 && Array.isArray(page.reviews) && typeof page.breakdown === 'object',
      'the review API returns rows and facet counts',
      JSON.stringify(page).slice(0, 120),
    );
    report(
      (api.headers.get('cache-control') ?? '').includes('private'),
      'and is never cached publicly, because it carries the reader own vote',
      String(api.headers.get('cache-control')),
    );
  }

  console.log('\nHonest merchandising');

  {
    const html = await fetch(`${BASE}/products/aurora-over-ear-headphones`).then((r) => r.text());

    // Scarcity is only claimed when it is true. Stock is read through the
    // public API — the same anonymous view the page itself renders from.
    const probe = createClient(URL_, ANON, { auth: { persistSession: false } });
    const { data: stock } = await probe
      .from('products')
      .select('stock_quantity, low_stock_threshold')
      .eq('slug', 'aurora-over-ear-headphones')
      .single();
    const genuinelyLow =
      stock.stock_quantity > 0 && stock.stock_quantity <= Math.max(stock.low_stock_threshold, 1);
    report(
      genuinelyLow || !/only \d+ left/i.test(html),
      'no fabricated scarcity on a well-stocked product',
      `claims low stock with ${stock.stock_quantity} on hand`,
    );

    // The countdown takes an absolute deadline, never a duration — a component
    // that could be seeded with "4 hours" is one that restarts on refresh.
    const countdown = await fetch(`${BASE}/`).then((r) => r.text());
    report(
      !/data-countdown-duration|countdownSeconds/i.test(countdown),
      'no duration-seeded countdown anywhere on the homepage',
      'found a countdown that could restart on reload',
    );
  }

  console.log('\nSecurity headers');

  {
    const res = await fetch(`${BASE}/`);
    const csp = res.headers.get('content-security-policy') ?? '';

    report(
      /script-src[^;]*'nonce-[a-f0-9]+'/.test(csp),
      'CSP issues a per-request script nonce',
      csp.slice(0, 160) || 'no CSP header at all',
    );
    report(
      !/script-src[^;]*'unsafe-inline'/.test(csp),
      'CSP does not allow inline scripts',
      csp.slice(0, 160),
    );
    report(
      /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) &&
        /form-action 'self'/.test(csp) && /base-uri 'self'/.test(csp),
      'CSP blocks framing, plugins and off-site form posts',
      csp.slice(0, 200),
    );

    // Two requests must never share a nonce; a reused one is no protection.
    const second = await fetch(`${BASE}/`);
    const nonceOf = (value) => (value.match(/'nonce-([a-f0-9]+)'/) ?? [])[1];
    report(
      nonceOf(csp) !== nonceOf(second.headers.get('content-security-policy') ?? ''),
      'the nonce is different on every request',
      `${nonceOf(csp)} vs ${nonceOf(second.headers.get('content-security-policy') ?? '')}`,
    );

    const policy = res.headers.get('permissions-policy') ?? '';
    report(
      policy.includes('camera=()') && policy.includes('geolocation=()'),
      'Permissions-Policy denies camera and location',
      policy,
    );
    report(
      // Denying the microphone outright silently broke the assistant's own
      // voice input, which is gated on this directive in Chromium.
      policy.includes('microphone=(self)'),
      'Permissions-Policy still allows first-party microphone for voice search',
      policy,
    );
    report(
      (res.headers.get('x-content-type-options') ?? '') === 'nosniff' &&
        (res.headers.get('strict-transport-security') ?? '').includes('max-age='),
      'nosniff and HSTS are set',
      `${res.headers.get('x-content-type-options')} / ${res.headers.get('strict-transport-security')}`,
    );
  }

  {
    // An inline script the CSP would refuse to run is a broken page, not a
    // secure one. next-themes' pre-paint script is the one that matters.
    const stripDataBlocks = (html) =>
      html.replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g, '');

    for (const path of ['/', '/products', '/login', '/cart']) {
      const html = stripDataBlocks(await fetch(`${BASE}${path}`).then((r) => r.text()));
      const unnonced = (html.match(/<script(?![^>]*nonce)[^>]*>/g) ?? []).length;
      report(unnonced === 0, `every executable script on ${path} carries the nonce`,
        `${unnonced} script tag(s) would be blocked`);
    }
  }

  console.log('\nInstallable app (PWA)');

  {
    const res = await fetch(`${BASE}/manifest.webmanifest`);
    const manifest = await res.json();
    report(
      res.status === 200 && manifest.display === 'standalone' && Boolean(manifest.start_url),
      'web app manifest is served and standalone',
      `status ${res.status}, display ${manifest.display}`,
    );
    report(
      (manifest.icons ?? []).some((i) => i.purpose === 'maskable' && i.sizes === '512x512'),
      'a maskable icon is declared, so launchers do not letterbox it',
      JSON.stringify(manifest.icons ?? []),
    );
    report(
      (manifest.shortcuts ?? []).length >= 3,
      'home-screen shortcuts are declared',
      `${(manifest.shortcuts ?? []).length} shortcuts`,
    );

    for (const icon of manifest.icons ?? []) {
      const img = await fetch(`${BASE}${icon.src}`);
      report(
        img.status === 200 && (img.headers.get('content-type') ?? '').startsWith('image/png'),
        `icon ${icon.src} renders as a real PNG`,
        `status ${img.status}, type ${img.headers.get('content-type')}`,
      );
    }
  }

  {
    const res = await fetch(`${BASE}/sw.js`);
    const source = await res.text();
    report(res.status === 200, 'service worker is served from the origin root', `status ${res.status}`);
    // The one rule that matters: a shared cache must never hold a personal page.
    report(
      source.includes("request.method !== 'GET'") && source.includes('/account'),
      'service worker refuses to cache personal or non-GET responses',
      'the NEVER_CACHE guard is missing',
    );
  }

  await visit('', '/offline', { mustContain: ['You are offline'] });

  console.log('');
  const customer = await signIn('customer@bazario.test');
  const vendor = await signIn('vendor1@bazario.test');
  const admin = await signIn('admin@bazario.test');
  const moderator = await signIn('moderator@bazario.test');

  console.log('Customer');
  for (const route of [
    '/account',
    '/account/orders',
    '/account/addresses',
    '/account/profile',
    '/account/settings',
    '/account/notifications',
    '/account/reviews',
    '/account/privacy',
    '/account/returns',
    '/account/rewards',
    '/wishlist',
    '/cart',
  ]) {
    await visit(customer, route);
  }

  // Sensitive agent permissions must read as off, and as unavailable.
  await visit(customer, '/account/privacy', {
    mustContain: ['Assistant permissions', 'Not available on this platform'],
  });

  // A comparison of real products renders live figures, not stored ones.
  // JSX splits interpolated text across nodes, so assert on contiguous strings.
  await visit(customer, `/compare?ids=${PRODUCT},e0000000-0000-4000-8000-000000000002`, {
    mustContain: ['Lowest price', 'Aurora Over-Ear Headphones', 'Lumen Audio'],
  });
  await visit('', '/compare?ids=not-a-uuid', { mustContain: ['Nothing to compare yet'] });
  await visit(customer, '/vendor/apply');
  await visit(customer, '/admin', {
    expect: 307,
    mustNotContain: ['Needs your attention', 'Revenue across the marketplace'],
  });
  await visit(customer, '/vendor/products', {
    expect: 307,
    mustNotContain: ['in your catalogue', 'Awaiting review'],
  });

  await visit(customer, '/vendor/payouts', {
    expect: 307,
    mustNotContain: ['Available now', 'Earnings ledger', 'platform commission'],
  });
  await visit(customer, '/admin/payouts', {
    expect: 307,
    mustNotContain: ['Owed now', 'Commission earned', 'Balances by shop'],
  });

  console.log('\nVendor');
  for (const route of [
    '/vendor',
    '/vendor/products',
    '/vendor/products/new',
    '/vendor/orders',
    '/vendor/inventory',
    '/vendor/coupons',
    '/vendor/reviews',
    '/vendor/customers',
    '/vendor/analytics',
    '/vendor/shop',
    '/vendor/settings',
    '/vendor/assistant',
    '/vendor/returns',
    '/vendor/payouts',
    '/vendor/questions',
    '/vendor/products/import',
    '/vendor/flash-sales',
  ]) {
    await visit(vendor, route);
  }
  await visit(vendor, '/admin', {
    expect: 307,
    mustNotContain: ['Needs your attention', 'Revenue across the marketplace'],
  });

  console.log('\nSuper admin');
  for (const route of [
    '/admin',
    '/admin/users',
    '/admin/admins',
    '/admin/applications',
    '/admin/shops',
    '/admin/products',
    '/admin/categories',
    '/admin/orders',
    '/admin/coupons',
    '/admin/reviews',
    '/admin/reports',
    '/admin/banners',
    '/admin/analytics',
    '/admin/audit',
    '/admin/health',
    '/admin/settings',
    '/admin/copilot',
    '/admin/returns',
    '/admin/payouts',
    '/admin/flash-sales',
  ]) {
    await visit(admin, route);
  }

  console.log('\nLimited admin (no settings.write, no admins.manage)');
  await visit(moderator, '/admin');
  await visit(moderator, '/admin/applications');
  await visit(moderator, '/admin/settings', {
    expect: 307,
    mustNotContain: ['Site identity', 'Maintenance mode', 'Feature toggles'],
  });
  /*
   * Note: a streamed route flushes <head> before the guard resolves, so the
   * page *title* is present even on a refusal. That is a route name, not data.
   * These needles are page content that only an authorised admin ever sees.
   */
  await visit(moderator, '/admin/admins', {
    expect: 307,
    mustNotContain: ['Super admins hold every permission', 'Permissions for', 'admins.manage'],
  });

  console.log(`\n${passed} passed, ${failures.length} failed\n`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(`\n${C.red}${e.message}${C.reset}\n`);
  process.exit(1);
});
