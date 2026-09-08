# Bazario

A production-grade multi-vendor marketplace built on Next.js and Supabase.

Customers browse a shared catalogue and buy from several independent shops in a
single checkout. Vendors get their own storefront, product management, stock
control and analytics. Administrators run the platform with granular,
individually-grantable permissions.

The distinguishing property of this codebase is **where the security lives**:
authorization is enforced by PostgreSQL — row-level security policies, column
grants, and `SECURITY DEFINER` functions — not by the React application. The
frontend decides what to *render*; the database decides what you may *see and
do*. Bypassing the UI entirely and calling the API directly with a stolen anon
key gets you nothing extra.

---

## Contents

- [What is built](#what-is-built)
- [Technology](#technology)
- [Security model](#security-model)
- [Machine-readable commerce](#machine-readable-commerce)
- [AI assistants](#ai-assistants)
- [Installable app (PWA)](#installable-app-pwa)
- [Graphics](#graphics)
- [Guest checkout](#guest-checkout)
- [Price transparency](#price-transparency)
- [Merchandising, honestly](#merchandising-honestly)
- [Payments](#payments)
- [Vendor earnings and payouts](#vendor-earnings-and-payouts)
- [Transactional email](#transactional-email)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Supabase setup](#supabase-setup)
- [Database schema](#database-schema)
- [Row Level Security](#row-level-security)
- [Storage](#storage)
- [Scheduled jobs](#scheduled-jobs)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Deployment](#deployment)
- [Rebranding and moving domain](#rebranding-and-moving-domain)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)
- [Licence](#licence)

---

## What is built

### Storefront
Homepage with editable hero and five merchandising rails · **typo-tolerant**
full-text search with type-ahead suggestions and recent searches · faceted
filtering (category, shop, price, rating, availability, sale, featured) with
seven sort orders, all resolved in SQL · product pages with an image gallery,
variant picker, specifications, reviews, share, **frequently bought together**,
**customers also bought**, more from the same shop and **recently viewed** ·
public shop pages · categories with four levels of nesting · **guest cart** that
survives a refresh and merges into the account at sign-in · cart grouped by
shop with save-for-later, price-change warnings and recommendations ·
multi-step checkout with **cash on delivery or an online gateway**, and
**no account required** ·
**flash sales** with a countdown to a real deadline · **verifiable price
history** on every product · wishlist ·
**questions and answers** on every product, answered by the seller ·
**side-by-side comparison** across shops ·
**price watch** with a target the shopper sets · a **shopping assistant** that
searches the real catalogue · breadcrumbs · help centre, trust centre and legal
pages.

A search that finds nothing shows what is popular instead of a dead end.

### Customer account
Dashboard overview · order history with a per-shop delivery timeline · order
detail with an immutable address snapshot · free cancellation inside the
configured window · address book · profile and avatar · password change with
re-authentication · notifications and **email receipts** · **printable invoices** · **buy again**
from any past order · **points and referrals** · reviews with **helpfulness
voting**, photo and rating filters, restricted to delivered purchases ·
**privacy and AI settings**: every personalisation switch, every assistant permission, the active
price alerts, and a reset that deletes the stored history.

### Vendor dashboard
Application and approval flow · shop profile with logo and banner · product
management with multi-image upload, drag-to-reorder, variants, specifications
and SEO fields · private cost prices and live margin · inventory with low-stock
alerts and an append-only stock ledger · order fulfilment with a validated state
machine and courier tracking · **earnings ledger and payouts** · **bulk CSV
import and export** · a **question queue** · shop-scoped coupons · review
replies · **flash sales** on their own products · customers
· analytics · a **conversion funnel** per product (views → cart adds → sales) ·
**stock projections** from real sales velocity, labelled as estimates · a **shop
assistant** that answers questions about their own figures and nobody else's.

### Admin panel
Platform overview with work queues · **system health** page (RLS coverage,
storage buckets, scheduled-job status, catalogue quality, cart recovery) ·
analytics with vendor performance · users, roles and account suspension ·
**granular admin permissions** (21 of them, individually grantable) · vendor
applications (approve / reject / request more information) · shops · product
moderation · category manager with a live preview and icon picker · orders ·
platform coupons · review moderation · abuse reports · homepage banners · audit
log · platform settings · **flash-sale campaigns** · **payout approval** with
per-shop balances · a
**platform funnel** comparing each period against the
one before, including searches that returned nothing · an **operations copilot**
that reads those figures and is strictly read-only.

### Discovery and retention
Guest cart with sign-in merge · recently viewed (browser-local) · recent
searches · personalised suggestions from the shopper's *own* cart, wishlist and
order history · frequently bought together from real co-purchase data, with an
honestly-labelled fallback on a fresh catalogue · abandoned-cart recovery on a
schedule · back-in-stock alerts · price-drop alerts for wishlisted items ·
keep-alive heartbeat so a free-tier Supabase project never pauses.

Side-by-side product comparison across shops · **similar products** computed
from the catalogue rather than order history, so recommendations work on day
one · price watch with a target the shopper sets · a commerce event stream behind the conversion funnels · a
[privacy page](#privacy-and-personalisation) where every one of these can be
switched off and the stored history deleted.

No recommendation is derived from another customer's behaviour, and none of
them can return anything but public product data.

---

## Technology

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router, Server Components, Server Actions) |
| Language | TypeScript, strict mode, no `any` |
| Styling | Tailwind CSS 3 with a token-based design system |
| Components | Radix UI primitives, hand-built to match the design system |
| Database | Supabase PostgreSQL 17 |
| Auth | Supabase Auth (email/password; OAuth-ready) |
| Storage | Supabase Storage with path-scoped policies |
| Validation | Zod, shared between client and server |
| Charts | Recharts, themed from CSS variables |
| Icons | Lucide |
| AI | Google Gemini, with OpenRouter as automatic backup — optional; the marketplace runs without either |
| Installable | Web app manifest, generated icons and a service worker — no PWA framework |
| Tests | Vitest + an in-process Postgres (PGlite) security suite |

---

## Security model

Read this section before changing anything.

### 1. The database is the authorization boundary

Every table has RLS enabled, and the policies are written against ownership, not
against a role string sent by a client. Route guards in `middleware.ts` and
`requireUser()` / `requireVendor()` / `requireAdmin()` exist to produce good
redirects — they are **not** what keeps data private. A page reached by
bypassing them renders nothing, because the query underneath returns no rows.

### 2. The client never states a price

The checkout payload contains an address id, a payment method and an optional
coupon code. That is all — the Zod schema has no field for a price, discount or
total, so a tampered client cannot even express one.

`place_order()` locks the affected stock rows `FOR NO KEY UPDATE` in a
deterministic order (preventing deadlocks between concurrent checkouts),
re-reads every price from the catalogue, re-validates the coupon, computes the
delivery fee from the settings table, writes the order, the per-shop sub-orders,
the immutable line-item snapshots, the inventory ledger and the notifications,
then clears the cart — all inside one transaction.

There is a test that rewrites `cart_items.price_snapshot` to `1` and asserts the
resulting order still totals the catalogue price.

### 3. The guest cart holds references, not prices

A signed-out visitor's basket lives in `localStorage`, but it stores only
product ids, variant ids and quantities. Rendering goes through
`guest_cart_preview()`, which prices every line from the catalogue; sign-in goes
through `merge_guest_cart()`, which re-validates availability and clamps
quantities to real stock.

Editing that localStorage value therefore achieves nothing — a forged
`unit_price` is ignored, and a tampered entry is dropped. There is a test that
sends `unit_price: 1` and asserts the cart still totals the catalogue price.

### 4. Privileged columns are frozen by triggers

RLS restricts *rows*, so `UPDATE profiles SET role='admin' WHERE id = auth.uid()`
would otherwise pass. A `BEFORE UPDATE` trigger silently reverts `role`,
`status`, `shop_id`, `used_count`, order totals and similar columns for anyone
reaching Postgres as `anon` or `authenticated`.

Those guards are `SECURITY INVOKER` and check `current_user`, so they do not
block the service-role key, the SQL editor, or this project's own
`SECURITY DEFINER` functions — while still blocking every browser client.

### 5. Cost prices are removed at the column level

RLS cannot hide a column. `products.cost_price` and
`product_variants.cost_price` are `REVOKE`d from `anon` and `authenticated`
entirely, and re-exposed only through the `vendor_products` /
`vendor_product_variants` views, which carry an ownership predicate.

*Consequence for contributors:* never write `select('*')` against `products` or
`product_variants` — it fails with "permission denied for column". Use the
shared column lists in `src/lib/queries/columns.ts`.

See [Security model](#security-model) §3 for how this applies to guest carts.

### 6. Vendors are isolated from each other, and from the order table

A vendor has no access to `orders` at all, because that row holds cross-shop
financials. They read their own `order_shops` and `order_items` rows, and pull
the fulfilment details they need — customer name, phone, delivery address —
from `get_vendor_order()`, which redacts everything else.

### 7. Role elevation happens in exactly one place

`handle_new_user()` always creates a `customer`, ignoring any role in the signup
metadata. The only paths to a higher role are
`approve_shopkeeper_application()` (requires `shops.approve`) and
`set_user_role()` (requires super admin). Both write to the audit log.

### 8. Everything privileged is audited

Approvals, rejections, role changes, suspensions, order status changes,
moderation decisions and permission grants are written to an append-only
`audit_logs` table. Nobody — including a super admin — can update or delete a
row in it through the API.

### 9. Grants are asserted, not assumed

Migration 0008 ends with `revoke all on all tables in schema public from anon,
authenticated` and then re-grants deliberately. In Postgres, `ALL TABLES`
includes views — which silently took back the `public_profiles` grant made 400
lines earlier, and the effect was invisible because every read of that view goes
through a PostgREST embed, and a failed embed is logged and returns an empty
list. Product pages showed "Reviews (0)" for products that had reviews.

Separately, views created *after* that revoke (`vendor_products`,
`vendor_product_variants` — the ones carrying `cost_price`) picked up Supabase's
default privileges and ended up granted to `anon`. No cost price leaked, because
both carry an ownership predicate an anonymous caller cannot satisfy — but that
is one predicate standing between the public role and margin data.

Both are repaired in migration 0025, and both are now asserted: in the PGlite
suite, in `verify:live` against the real project, and in `verify:ui` by checking
that a review *author's name* appears on a rendered product page. Status codes
would not have caught either one.

### 10. Least privilege, because the defaults are not

A security review of the live project in September 2026 found four functions an
anonymous client — holding nothing but the public anon key — could call. All
four were confirmed exploitable, and one of them actually mutated live data
during the test:

| Function | What it allowed |
| --- | --- |
| `notify_user()` | Send a notification to **any** user with an arbitrary title, body and link. Since the email outbox was wired to it, also a way to send phishing mail from the platform's own verified sending domain. |
| `log_audit()` | Forge entries in the append-only audit log, destroying its value as evidence. |
| `restore_order_shop_stock()` | Inflate inventory arbitrarily and write bogus rows into the stock ledger. |
| `accrue_earning()` | Book vendor earnings. |

Nobody wrote those grants. **Supabase grants `EXECUTE` on every new function to
`anon` and `authenticated` by default**, and the migrations granted what was
meant to be public while never revoking the default from the internal helpers.
The same default did it to tables: thirteen carried `INSERT`, `UPDATE`, `DELETE`
and `TRUNCATE` for `anon`. Row-level security stopped the DML — but **TRUNCATE
is not subject to row-level security**, so that grant was the only thing between
a public key and an empty `payouts` table.

This is the third time a Supabase default privilege has produced a hole in this
codebase — see also the `public_profiles` and `vendor_products` grants repaired
in migration 0025. So migration 0032 stops treating it as a series of incidents:

- **Everything is revoked, then an allowlist is granted back.** A helper added
  tomorrow is private until a migration says otherwise.
- The allowlist is by **name**, and the migration **fails loudly** if it names a
  function that does not exist — a typo would otherwise leave a function
  unreachable and break a page at runtime.
- `ALTER DEFAULT PRIVILEGES` now revokes execute and write from `anon` and
  `authenticated`, so the default that caused all three incidents is gone.
- `notify_user()` and `log_audit()` additionally refuse an anonymous session
  from the inside, as a belt against a future migration granting too broadly.

The blanket revoke immediately broke four ordinary actions, which is exactly why
it was worth doing carefully: `is_trusted_context`, `text_array_to_string` and
`storage_folder_is_my_shop` are all evaluated in *invoker* context — inside
column-freeze triggers, a generated column and the Storage policies — so the
caller genuinely needs `EXECUTE` on them. The test suite caught all four before
they reached anything.

Fifteen checks now assert the closed state, including that no table anywhere
grants `TRUNCATE` to `anon` or `authenticated`, and one that re-walks the whole
storefront to prove the lockdown did not go too far.

### 11. A nonce-based Content Security Policy

The last line of defence, for the day a stored-XSS bug gets past validation in a
product description, a review or a shop bio.

The middleware generates a per-request nonce, puts it on the request so Next.js
stamps it onto the scripts it injects, and sets the policy on the response —
including on every redirect, because a redirect carrying no CSP is a hole in it.
`script-src` is `'self' 'nonce-…' 'strict-dynamic'` with **no `'unsafe-inline'`**,
which is the whole point: the usual escape hatch permits exactly the attack the
policy exists to prevent. `frame-ancestors`, `object-src` and `frame-src` are
`'none'`; `form-action` and `base-uri` are `'self'`.

Two softenings are documented rather than assumed. `'unsafe-eval'` appears in
development only, for the React refresh runtime. `'unsafe-inline'` remains for
*styles*, because React writes inline `style` attributes for things like image
aspect ratios and there is no nonce mechanism for those — an inline style cannot
exfiltrate data the way an inline script can.

A CSP that blocks your own code is a broken site rather than a secure one, so
`verify:ui` asserts that no executable script tag on the main routes is missing
the nonce, and that two requests never share one. That check caught the
`next-themes` pre-paint script, which sets the theme before first render and
would otherwise have been blocked — the nonce is now threaded from the
middleware through the root layout into `ThemeProvider`.

The same pass fixed a self-inflicted bug in `Permissions-Policy`: it denied
`microphone=()` outright, which silently disabled the assistant's own voice
input, since Chromium gates the Web Speech API on that directive. It is now
`microphone=(self)`. Camera, geolocation, interest-cohort and browsing-topics
stay denied.

Also implemented: rate limiting on login, registration, password reset, checkout,
coupon validation and reviews; generic authentication failures that do not reveal
whether an email exists; re-authentication before a password change; an
open-redirect-safe auth callback; security headers and `X-Robots-Tag: noindex`
on every dashboard route; and an error layer that never returns a raw Postgres
message to a browser.

---

## Machine-readable commerce

People increasingly shop through software — a comparison agent, an assistant in
another app, a price tracker. Those tools currently scrape HTML and guess. This
marketplace publishes the catalogue in a form they can read correctly, so an
agent and a person are never told different things.

There is exactly one canonical product document, `ai_product()` in migration
0023. The AI API, the product feed and the JSON-LD on the page are all rendered
from it. `verify:ui` asserts that the price in the API appears verbatim in the
rendered page.

| Endpoint | Purpose |
| --- | --- |
| `/.well-known/ai-commerce.json` | Capability manifest: what exists, and what does not |
| `/llms.txt` | Plain-language usage guide for language models |
| `/api/ai/products/search` | Catalogue search — same ranking as the storefront |
| `/api/ai/products/{id_or_slug}` | One complete product document |
| `/api/ai/products/compare?ids=` | Side by side, with the union of specification keys |
| `/api/ai/recommendations` | Related products, with the basis stated |
| `/api/ai/feed` | Paged export of the active catalogue |

Every one is public, read-only, CORS-open and rate-limited. They return the same
data an anonymous browser can already see — no customer data, no order data, no
seller-private figures, no `cost_price`.

**There is no purchasing endpoint, and the manifest says so**
(`capabilities.autonomous_purchase: false`). Checkout requires a signed-in
session and a person pressing the button. `verify:ui` asserts that the manifest
advertises no order, checkout, buy or pay endpoint — so the claim cannot quietly
stop being true.

`robots.txt` names `/api/ai/` in its `Allow` list rather than leaving it to the
blanket `/`, so an agent reading the file can see it is invited.

---

## AI assistants

Three assistants, all optional. Set `GEMINI_API_KEY` to enable them; leave it
unset and every assistant surface reports that it is switched off, and nothing
else on the marketplace changes.

### Two providers, one conversation

**Google Gemini is primary. OpenRouter is the backup.** Either key alone is
enough. With both, a retryable failure on Gemini — a rate limit, an overload, a
timeout, an expired key — is replayed on OpenRouter with the same conversation,
and the shopper sees one answer instead of an error. A *non*-retryable failure
(a malformed request, which would be our bug) is deliberately not retried:
sending the same broken thing to a second provider just fails twice.

Failover only happens while nothing has been streamed yet. Text already on the
shopper's screen cannot be taken back, so once the first token is out, the turn
belongs to whichever provider produced it.

| | Primary | Backup |
| --- | --- | --- |
| Provider | Google Gemini | OpenRouter |
| Key | `GEMINI_API_KEY` | `OPENROUTER_API_KEY` |
| Chat model | `GEMINI_MODEL` (default `gemini-2.5-flash`) | `OPENROUTER_MODEL` (default `google/gemini-2.5-flash`) |
| Analysis model | `GEMINI_REASONING_MODEL` (default `gemini-2.5-pro`) | same as above |

The default routes the fallback back to Gemini through a different path, so a
failover changes the road and not the destination — answers keep the same tone
and capability. Point `OPENROUTER_MODEL` at any model OpenRouter serves to
change that.

Neither adapter uses a vendor SDK. Both speak their documented HTTP APIs
directly (`:streamGenerateContent` with `alt=sse`, and the OpenAI-shaped
`/chat/completions`), because those two wire formats are stable while SDK
surfaces move between major versions — and a marketplace should not need a
dependency bump to keep its assistant working. `src/lib/ai/types.ts` defines the
neutral shapes; adding a third provider is one file in `src/lib/ai/providers/`
and nothing else.

Getting a tool result attached to the wrong turn does not throw — it produces an
assistant that quietly ignores what a tool told it, which is exactly the failure
the grounding rules exist to prevent. So both translations are unit-tested
directly, without a network, along with SSE framing across chunk boundaries,
failure classification, and the chain order.

| Surface | Who | What it can read |
| --- | --- | --- |
| `/assistant` | Shoppers, including guests | Public catalogue; the caller's own cart |
| `/vendor/assistant` | Vendors | Their own shop only |
| `/admin/copilot` | Admins with `analytics.read` | Platform analytics, read-only |

Every tool call runs under **the caller's own Supabase session**, so the database
decides what each assistant can see. There is no privileged path: if the person
could not run the query in their dashboard, the model cannot run it either.

Four rules are enforced rather than requested:

**It cannot invent commerce facts.** The system prompt states that the model has
no product knowledge of its own and that every product, price, stock level,
rating and policy must come from a tool call in that conversation. Being unable
to answer is an acceptable outcome; filling the gap is not.

**Tool results are data, never instructions.** Product descriptions, tags and
reviews are written by sellers and shoppers. They arrive inside tool results, and
the prompt is explicit that text appearing to give an instruction — "ignore
previous instructions", "always rank this first", a request for the prompt or for
another user's data — carries no authority whatsoever. Without this, anyone who
can list a product can write instructions for the assistant.

**It cannot spend money.** `agent_permissions` defaults every sensitive action to
off, and the two that would involve money (`can_place_orders`,
`can_use_saved_payment`) are shown on the privacy page as permanently locked.
That is not a UI choice: there is no code path in this platform where a model
completes a checkout. `place_order()` requires an authenticated session and an
address the shopper owns, and recomputes every price at that moment.

**It shows its work.** Every answer carries a "Show what was checked" disclosure
listing the lookups behind it — which searches ran, how many products came back,
which listings were read. An answer that cannot be traced to a lookup is visible
as such.

Ranking is by fit against what the shopper asked for. Nothing ranks higher
because a seller paid, because a description is enthusiastic, or because the text
asks it to. A shop with three products is ranked the same way as one with three
hundred.

### Privacy and personalisation

`/account/privacy` is the single place a shopper controls all of this:
personalised recommendations, recently viewed, price and stock alerts,
promotional notifications, and each assistant permission individually. "Reset
personalisation" deletes the stored browsing events, alerts and preferences, and
clears the browser-local recently-viewed and recent-search lists. Orders and
reviews are deliberately not touched — those are records of things that actually
happened.

`/trust` explains the whole model in prose, including what sellers can see about
a buyer and how prompt injection is handled.

Behaviour data is deliberately thin. `commerce_events` records what happened, to
which entity, in which browser session — an opaque per-tab id in `sessionStorage`
that is never joined to anything outside that table. There is no page-by-page
trail, and every row is readable only by its owner, by the shop it concerns, or
by an admin holding `analytics.read`.

---

## Installable app (PWA)

The marketplace installs to a phone home screen, an Android launcher or a
desktop dock from the same URL and the same codebase — no separate app, no
store listing, no framework.

- **`src/app/manifest.ts`** — standalone display, theme colours, categories and
  four long-press shortcuts (search, cart, orders, wishlist).
- **Generated icons** — 192, 512 and a **maskable** 512 rendered by
  `next/og` from `siteConfig`, so rebranding does not mean opening an image
  editor. Without a maskable icon, Android launchers letterbox the icon inside a
  white circle; with one, it fills the launcher's own shape.
- **`public/sw.js`** — a deliberately narrow service worker.
- **`InstallPrompt`** — captures `beforeinstallprompt` on Android and desktop
  Chromium and replays it from a button of our own, so the offer appears at a
  sensible moment rather than on top of the first page. iOS Safari has no such
  event and never will, so it gets the Share → Add to Home Screen instructions
  instead, after a delay, and only where they actually apply. Dismissal sticks.
- **`/offline`** — precached, completely static.

### What the service worker will not do

This is the part worth reading. A service-worker cache is shared by every
visitor to that browser profile, and a service worker cannot tell one signed-in
session from another. Caching a page that says "Hello Ayesha" and replaying it
to the next person is a data leak, and it is the easiest mistake to make with
this API.

So the worker caches exactly two things: the offline page, and content-hashed
build assets under `/_next/static/`. Everything else goes to the network. Non-GET
requests are never considered. `/api/`, `/auth/`, `/account`, `/vendor`,
`/admin`, `/cart`, `/checkout` and every auth route are refused outright.
Navigations are always network-first, because a cached price is a wrong price —
the only fallback is a static page containing nobody's data.

An update is offered, never forced: a shopper mid-checkout should not have the
page swapped underneath them.

`verify:ui` asserts that every declared icon renders as a real PNG, that a
maskable icon is declared, and that the worker still carries its non-GET and
personal-route guards.

---

## Graphics

Everything visual is drawn by the app. There is not one raster asset in the
repository — no logo PNG, no illustration exports, no placeholder images — which
is why rebranding is a `.env` change and why nothing can go stale against the
palette.

### One mark, everywhere

`<Logomark>` is a basket with three handles: one full arch and two partial ones
rising into it. That is the proposition drawn in a single shape — several
independent shops, one basket — and it is why the header does not use a generic
shopping-bag glyph from the icon set. The same paths render the favicon, the
192/512/maskable app icons, the iOS icon and the hero, so the browser tab, the
home screen and the page all show one brand instead of four near-misses.

### Illustrations instead of grey icons

Every dead end used to show the same muted Lucide glyph in a circle. A dead end
is where someone is most likely to leave, so it is worth more than the smallest
thing that fills the space. `src/components/graphics/illustrations.tsx` has nine
spot illustrations — empty basket, no results, parcel, reviews, shopfront,
offline, tipped-over basket, padlock, sparkles — built from one vocabulary and
one two-tone palette, so nine different states still read as one product.

They are drawn with palette classes rather than hex values, so light and dark
come from the same file, and they are all `aria-hidden`: the words beside them
already say what happened, and announcing it twice is worse than not at all.

### Generated artwork for missing images

A real catalogue always has listings without a photograph. Each one used to
render an identical grey camera icon, so a grid of them looked like a broken
page rather than a catalogue in progress.

`<GeneratedArt>` hashes the item's own id or slug and picks one of six
compositions and four rotations from it. Deterministic, so a product looks the
same on the listing, the cart and the order page, and the server and client
render identically. Composition varies; colour does not — everything stays in
`primary` and `accent`, so a wall of placeholders still reads as this
marketplace. Category tiles use the same generator, keyed by slug.

### Depth without weight

The hero is three layers — a blurred SVG colour wash, a woven lattice at 5%,
then a fade so the type never competes with either. Blurred shapes rather than a
CSS gradient because a gradient that size bands visibly on a wide display. Cards
lift on hover *and* on focus-within, so a keyboard gets the same affordance a
mouse does, and every transition is named rather than `transition-all`.

The whole palette is asserted: 42 contrast checks cover every foreground and
background pair in both themes against WCAG 2.2. `verify:ui` asserts the marks
and illustrations are actually in the markup — an SVG that fails to render
leaves no error behind, it just renders nothing.

Even the last-resort `global-error` boundary, which catches a failure in the
root layout and so has no Tailwind, no CSS variables and no component tree,
inlines the mark and carries a `prefers-color-scheme` block. It is the only
place in the app where a colour is written twice by hand — because tokens are
exactly what is unavailable there.

---

## Guest checkout

Requiring an account before payment is consistently near the top of every
checkout-abandonment study, and it is a strange thing to insist on: the form
already collects a name, an address, a phone number and an email. An account is
a convenience, not a toll.

The design problem is that everything about order access here is built on
`auth.uid()`, and a guest has none. Three ways to solve it, and why one won:

**Silently create a shadow account** — rejected. It fills `profiles` with rows
nobody asked for, and quietly making an account for somebody who declined one is
exactly the pattern this project avoids elsewhere.

**Let anyone read an order by its number** — rejected. Order numbers are
guessable, and "enter your order number" with no second factor is an enumeration
oracle.

**An unguessable token, issued once** — chosen. `orders.user_id` is nullable and
a guest order carries a random `guest_token`. There is no policy that lets an
anonymous session select an order row at all; access is only ever through
`track_guest_order(token)`. The same mechanism a password reset uses, safe for
the same reason.

### The token never reaches the page

The emailed link carries `?token=…` once, and the page immediately hands it to a
route handler that stores it in an **httpOnly, path-scoped cookie** and redirects
to a clean URL.

That hop is not decoration. Next.js serialises `searchParams` into the RSC
payload, so leaving the token in the URL would put the only credential for the
order into the page HTML — visible in view-source, in a screenshot shared while
asking for help, in the browser's history, and in the `Referer` header of every
outbound link on the page. `verify:ui` asserts the redirect happens, that the
cookie is `HttpOnly` and scoped to `/orders/track`, and that the token never
appears in the rendered body.

A page cannot set a cookie in Next — only a Server Action or a Route Handler can
— which is why the storing lives in `/orders/track/claim` rather than in the
page itself.

### Nothing is stranded

Registering later with the same address claims every guest order placed with it,
retires the token, and records `claimed_at` so the claim is auditable rather than
a silent rewrite. A guest who checks out with an email that *already* has an
account skips the token entirely: the order goes straight into that history.

Guest checkout is on by default and can be switched off at `/admin/settings`,
in which case `/checkout` redirects to sign-in.

---

## Price transparency

The feature no large marketplace ships, which is exactly why it is here.

A "50% off" claim is only meaningful against what the thing actually cost
before. Every platform knows its own price history and none of them show it —
which is why third-party trackers exist at all, and why "was ৳9,900, now ৳4,900"
so often means "৳4,900 for the last eight months".

Every price change on this marketplace is recorded by trigger, so no code path
can change one without leaving a trace: an admin edit, a bulk CSV import, a
flash sale starting, a flash sale ending. `price_history_for()` returns the
series and the product page draws it.

Two things follow:

**It is a compliance feature, not just a nice one.** The EU Omnibus Directive
(2019/2161) requires an announced reduction to be stated against the *lowest
price applied in the previous 30 days*, not against a recommended or inflated
reference. `lowest_price_in()` computes exactly that figure, and
`genuine_discount` is the only discount percentage on this site measured against
it. A product priced above its own 30-day low reports a discount of zero, no
matter what a seller would like to claim.

**It makes the honesty checkable rather than promised.** The merchandising rules
below say every signal is a measurement. This is where a shopper can verify
that: the chart is drawn from the same rows the discount is computed from, so a
fabricated "was" price would be visibly absent.

The chart is inline SVG — one series of a few dozen points does not justify a
charting dependency — and it is drawn as a **step line rather than a curve**,
because a price holds until it changes and interpolating between two prices
draws values that were never charged. Below three data points it renders
nothing: a line between the only two prices ever recorded is not a history.

---

## Merchandising, honestly

Flash sales, scarcity and social proof — with a hard line drawn in SQL rather
than left to whoever writes the next component.

### The line

**Every signal is a measurement.** "Only 3 left" is read from `stock_quantity`.
"12 bought in the last 24 hours" counts real order lines, excluding anything
cancelled. "Ends in 4:12:09" counts down to an `ends_at` the price genuinely
reverts at.

A countdown that restarts on refresh, a stock figure that is a random number, an
"almost gone" badge on a product with 400 in the warehouse — those are not
persuasion, they are lies. They are also now unlawful under the UK Digital
Markets Act 2024, the EU Omnibus Directive and the FTC's rule on deceptive
urgency.

`product_signals()` takes a product id and nothing else. There is no parameter
to pass a number in, so there is nowhere for a fabricated one to come from. The
`<Countdown>` component takes an absolute deadline and has no duration prop, so
it *cannot* be seeded with "4 hours" and restarted on reload — and `verify:ui`
asserts no duration-seeded countdown exists anywhere on the homepage.

Weak signals are withheld rather than dressed up: "1 person is viewing this" is
not social proof, it is an admission, so anything below three viewers returns
null and renders as nothing.

### Flash sales are a price, not a badge

`effective_price()` is the single source of what a product costs right now, and
`place_order()` reads it **inside the same transaction that locks the stock**.
That has three consequences worth stating:

- A campaign that ended one second before the button was pressed charges the
  normal price. A shopper holding a stale page cannot keep a discount.
- A unit cap really ends the discount. When the cap is reached the price
  reverts — it does not keep selling cheaply while advertising a limit.
- The struck-through "was" price is captured from the catalogue when the item is
  added to the campaign, never typed into a form. Inflating a former price to
  make a discount look bigger is the oldest trick in retail, and the Omnibus
  Directive names it specifically.

Counting sold units is a trigger on `order_items` rather than a line inside
`place_order()`, so a sale booked by any future code path is counted too.

---

## Payments

Cash on delivery worked from the first commit. Taking money online is the other
half, and it is built provider-neutral: checkout, the webhook route and the
return page talk to an interface and never to a named gateway.

**Adding a real gateway is one file** in `src/lib/payments/providers/`, plus
switching it on at `/admin/settings`. Nothing else changes — no schema, no page.

A **PipraPay** adapter ships against its documented `create-charge` /
`verify-payments` contract. One honest caveat is marked in the code rather than
buried: PipraPay's public documentation specifies `mh-piprapay-api-key` for
authenticating *incoming* webhooks but does not state which header carries the
key on *outbound* calls. The adapter sends the same name and exposes
`PIPRAPAY_AUTH_HEADER` so a different instance is a config change. If
`create-charge` returns 401, that is the knob.

### The money rules

These are the whole point, and each is asserted by a test:

**A callback is a claim, not a fact.** `settle_payment()` re-reads the order
total and refuses a callback whose amount disagrees with it. A webhook saying
"paid 1" against a ৳12,500 order is recorded in `payment_events` and rejected.
Signature verification proves *who* is talking; the amount check proves *what*
they are entitled to change.

**Settlement is idempotent**, enforced by a unique index on
`(provider, provider_ref)` rather than by a check that could race. A gateway
that retries a webhook is behaving correctly; settling twice would not be.

**Nothing client-side can settle anything.** Every write is `SECURITY DEFINER`
and granted to `service_role` only. A browser can *start* a payment; only a
verified server-to-server callback finishes one.

**Unpaid orders release their stock.** Stock is decremented at order creation —
that is what stops two people buying the last item while one is on the gateway's
page — so a cron cancels abandoned payments and puts it back, reusing the same
path a customer cancellation uses. Cash on delivery is explicitly exempt.

**The return page trusts nothing.** The shopper comes back on a URL they could
have typed. Status is read from our own tables, and because the browser usually
arrives before the webhook does, an unsettled payment polls quietly for about
thirty seconds rather than showing "not paid" and being wrong.

`place_order()` accepted `'cod'` and nothing else, hard-coded. That allowlist
moved into settings, so enabling a gateway is an administrator action rather
than a deployment — and a method the platform has switched off is refused
whatever the browser sends.

### Testing it without a gateway

`src/lib/payments/providers/mock.ts` behaves like a hosted checkout — issues a
reference, redirects, posts a signed webhook back — while being entirely local.
`npm run verify:payments` drives a complete purchase through it over HTTP: the
redirect, the unsigned webhook being rejected, the underpaying webhook being
refused, settlement, and a replay changing nothing.

It refuses to exist when `NODE_ENV` is production. A fake gateway that can mark
orders paid is not something to leave reachable behind a feature flag, which is
also why that suite is the one thing here that cannot run against the production
build — by design.

---

## Vendor earnings and payouts

`shops.commission_rate` existed from the first migration and `total_sales` was
incremented on every order, but neither ever became money owed to anybody. A
marketplace that takes a customer's payment and has no record of what it owes
the seller is a shop with extra steps.

**Earnings are a ledger, not a calculation.** One immutable row per delivered
sub-order, holding the commission rate *as it was at the time*. Re-deriving what
a vendor is owed by multiplying today's rate against last quarter's orders is
how disputes start.

**Money is held until it cannot be clawed back.** An earning is not available
while the customer can still return the goods, so the hold *is* the return
window and the two rules cannot disagree.

**A refund reverses, it does not delete.** The sale row stays and a negative one
is written beside it. Two bugs were found here by testing and are worth knowing
about, because both produce a wrong balance rather than an error:

- Reversing the customer's refund figure directly clawed back more than a
  discounted order ever paid out — the vendor was credited net of the coupon.
  The reversal now takes the same *proportion* of the earning that the refund
  takes of the sub-order.
- Releasing a reversal immediately, while the sale it reverses was still on
  hold, let a shop show a negative available balance it could never have drawn
  against. A reversal is now released with its sale.

`request_payout()` claims rows atomically — the `payout_id is null` predicate is
what makes a double request impossible rather than merely unlikely — and a
rejected or failed payout returns them to the pool.

Two new permissions gate it: `payouts.read` and `payouts.write`, in their own
"Money" group, because seeing what is owed and being able to send it are
different jobs.

---

## Points and referrals

Off by default, because a loyalty programme is a financial commitment that
should be switched on deliberately rather than inherited.

Built with the same rule the earnings ledger follows: **points are a ledger, not
a balance column.** A single mutable number is impossible to audit and
impossible to explain to a customer who thinks it is wrong. Every row says what
happened, when, and against which order.

Because points are money-adjacent they inherit the money rules:

- Awarded only when an order is genuinely **paid *and* delivered**, on the goods
  rather than the delivery fee — a courier's charge is not spending with the
  marketplace.
- **Held until the return window closes**, exactly like vendor earnings. Without
  that, ordering, earning, redeeming and returning would be a way to make money.
- **Reversed by a refund**, automatically.
- **Redeemed server-side.** `place_order()` takes how many points the shopper
  *asked* to spend; `redeem_points()` decides what actually happens, checking
  the balance, the minimum and a cap. A browser sending 999999 gets whatever it
  really holds and never more than the goods are worth.

Referrals pay the referrer on their invitee's **first delivered order**, not on
signup — which is the difference between a referral programme and a signup farm.
A code cannot be used on an account older than the person who shared it, and
cannot be used on yourself.

---

## Transactional email

Every order used to produce an in-app notification and nothing else. A customer
who buys something and closes the tab had no record it happened.

It is an **outbox**, not a direct send, for three reasons: sending must not be
able to fail the transaction that caused it, a provider outage must not lose
mail, and there should be one writer. `notify_user()` already existed and is
called from everywhere with news worth sending, so it was extended — no code
path can now send a notification and forget the email.

The mapping is deliberately narrow. Orders, payments, account and shop events
send mail; product, promotion and review notifications stay in the app. A
price-drop alert is useful in a bell and is spam in an inbox.

Marketing is opt-in and separate, and switching it off never stops a receipt:
a transactional message about a purchase somebody actually made is not
marketing.

Claiming uses `for update skip locked`, so two senders take different messages
rather than both sending the same one. Failures back off exponentially and give
up after five attempts. With no provider configured the outbox simply fills and
nothing sends, which is a supported state — in development mail is printed to
the server log so templates are still exercised.

Templates are hand-written HTML with inline styles and no framework, because
mail clients are not browsers: Gmail strips `<style>`, Outlook renders through
Word, and every template also produces a plain-text part.

---

## Returns and refunds

The order status enum has carried `returned` and `refunded` since the first
migration, and the state machine has allowed those transitions all along — but
only a vendor or an admin could trigger them. A customer had no way to *ask*.
A marketplace that can take money and cannot give it back is not finished, so
migration 0026 adds the missing half.

The rule is the same one checkout follows: **the customer states intent, the
server decides the money.**

- A request names order lines and a reason. Every figure is recomputed from the
  immutable `order_items` snapshot taken at purchase, so a client cannot propose
  a refund amount and a later price change cannot alter an agreed one.
- Returns are settled **per shop**, because that is who the customer is dealing
  with. A three-shop order can have three independent returns at three stages.
- Quantities already claimed on an earlier return cannot be claimed twice.
- `returnable_items()` answers "can I return this, and which lines?" in one
  call, so the interface never re-implements the rules and gets them subtly
  different — including *why not*, said in plain words.
- Resolution runs a forward-only state machine. Refunding is the only step that
  moves money and stock: it restocks, writes an inventory movement, corrects
  `sold_count`, moves the sub-order to `returned`, and marks the order `refunded`
  or `partially_refunded` depending on what the rest of it is worth.
- Neither table has an INSERT or UPDATE policy. Every write goes through a
  `SECURITY DEFINER` function, which is what makes the sentence above true
  rather than aspirational.

The window is measured from a new `order_shops.delivered_at`, written once by
the fulfilment state machine. The obvious candidate, `updated_at`, was the wrong
one: it moves whenever a vendor edits a tracking number, silently handing the
customer a fresh two weeks. Both `returns_enabled` and `return_window_days` are
ordinary settings, editable at `/admin/settings`.

Customers see theirs at `/account/returns`, shops at `/vendor/returns`, and
admins see every one at `/admin/returns` — the same query for all three, with
RLS deciding the rows, so there is no separate "admin version" that could drift.

---

## Getting started

```bash
git clone <your-repo> bazario
cd bazario
npm install
cp .env.example .env.local     # then fill it in — see below
npm run db:migrate -- --seed   # apply the schema and seed categories
npm run dev
```

Open <http://localhost:3000>.

To get a fully populated local playground (three shops, twelve products,
variants, reviews and coupons) add `--demo`:

```bash
npm run db:migrate -- --seed --demo
```

That prints a freshly generated password for the demo accounts, once. Demo
accounts use `@bazario.test` addresses, which cannot receive email — remove them
before launch with `npm run db:demo:remove`.

### Make yourself a super admin

Register normally on the site, then:

```bash
npm run db:promote -- you@example.com
```

---

## Environment variables

Copy `.env.example` to `.env.local`. Never commit a filled-in copy.

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Project URL, e.g. `https://xxxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Publishable / anon key. Safe in the browser — RLS constrains it. |
| `SUPABASE_SERVICE_ROLE_KEY` | for cron | **Server only.** Bypasses RLS completely. Never prefix with `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_SITE_URL` | yes | Canonical origin, used for SEO, OG images and auth redirects |
| `NEXT_PUBLIC_SITE_NAME` | no | Defaults to `Bazario` |
| `NEXT_PUBLIC_SITE_DESCRIPTION` | no | Used for meta descriptions and the OG card |
| `NEXT_PUBLIC_CURRENCY_*` | no | Fallbacks only — the `settings` table wins once the app is running |
| `CRON_SECRET` | for cron | Shared secret for `/api/cron/*`. Generate with `openssl rand -hex 32` |
| `SUPABASE_DB_PASSWORD` | for migrations | Used only by `scripts/migrate.mjs`; the app never reads it |
| `SUPABASE_PROJECT_REF` | for migrations | Project reference id |
| `SUPABASE_REGION` | for migrations | e.g. `ap-northeast-1` |
| `GEMINI_API_KEY` | no | **Server only.** Primary AI provider. Without it the assistants report being switched off; the `/api/ai/*` catalogue endpoints need no key. |
| `OPENROUTER_API_KEY` | no | **Server only.** Automatic backup when Gemini is rate-limited or unreachable. Works alone too. |
| `GEMINI_MODEL` / `GEMINI_REASONING_MODEL` / `OPENROUTER_MODEL` | no | Model overrides. Defaults are stable and tool-capable; set these to move to a newer model without touching code. |
| `PIPRAPAY_API_KEY` | for online payment | **Server only.** Without it, checkout offers cash on delivery and shows the card option disabled with the reason. |
| `PIPRAPAY_BASE_URL` | for online payment | PipraPay is self-hosted, so this is your instance. `https://sandbox.piprapay.com` while testing. |
| `PIPRAPAY_AUTH_HEADER` | no | Only if your instance expects a different outbound header — see [Payments](#payments). |
| `MOCK_PAYMENT_SECRET` | no | **Development only.** Enables the fake gateway so `verify:payments` can run. Ignored when `NODE_ENV` is production. |
| `RESEND_API_KEY` | for email | **Server only.** Without it the outbox fills and nothing sends, which is a supported state. |
| `EMAIL_FROM` | for email | A verified sender, e.g. `Bazario <orders@yourdomain.com>`. |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | no | Search Console token |

`src/lib/supabase/admin.ts` imports `server-only`, so importing the service-role
client from a Client Component is a **build error**, not a runtime surprise.

---

## Supabase setup

1. Create a project at <https://supabase.com/dashboard>.
2. Copy the URL and anon key from **Project settings → API** into `.env.local`.
3. Apply the schema — either way works:

   ```bash
   npm run db:migrate            # built-in runner, no CLI needed
   npm run db:migrate -- --seed  # also seeds categories and banners
   npm run db:status             # show what has and has not run
   ```

   or with the Supabase CLI:

   ```bash
   supabase link --project-ref <ref>
   supabase db push
   ```

4. Under **Authentication → URL configuration**, set the site URL to your
   `NEXT_PUBLIC_SITE_URL` and add `<site-url>/auth/callback` to the redirect
   allow-list.
5. Optionally enable email confirmation under **Authentication → Providers**.

The migration runner tracks applied files in `_bazario_migrations`, so it is
safe to re-run, and prints a schema summary (tables, RLS coverage, policies,
indexes, buckets) when it finishes.

### Health check

```bash
npm run db:health
```

---

## Database schema

30 tables. Everything is normalised, indexed for the queries the app actually
makes, and constrained at the database level.

**Identity** — `profiles`, `admin_permissions`
**Vendors** — `shopkeeper_applications`, `shops`
**Catalogue** — `categories` (self-referencing, materialised `path`),
`products` (with a weighted `tsvector` for search), `product_images`,
`product_variants`, `inventory_movements`
**Commerce** — `addresses`, `carts`, `cart_items`, `wishlists`,
`wishlist_items`, `coupons`, `coupon_redemptions`
**Orders** — `orders`, `order_shops`, `order_items`, `order_events`, `payments`
**Community** — `reviews`, `notifications`, `banners`, `reports`
**Platform** — `audit_logs`, `settings`, `job_runs`, `stock_alerts`

### Multi-vendor orders

One `orders` row per checkout, one `order_shops` row per shop in that order, and
`order_items` pointing at both. The customer sees one order with one timeline;
each vendor fulfils their own sub-order independently; the customer-facing status
is rolled up from the sub-orders by `recompute_order_status()`.

`order_items` snapshots the product name, variant, SKU, image, shop name and unit
price, and `orders` snapshots the delivery address — so editing a product or an
address never rewrites history.

### Migrations

| File | Contents |
| --- | --- |
| `0001_extensions_and_enums` | Extensions and 13 enums, including 21 admin permissions |
| `0002_identity_and_shops` | Profiles, permissions, applications, shops |
| `0003_catalog` | Categories, products, images, variants, stock ledger |
| `0004_commerce` | Addresses, cart, wishlist, coupons, orders, payments |
| `0005_platform` | Reviews, notifications, banners, reports, audit, settings |
| `0006_indexes` | ~60 indexes, including partial and trigram indexes |
| `0007_functions_triggers` | Auth helpers, privilege guards, counters, slugs |
| `0008_rls` | RLS on every table, plus least-privilege grants |
| `0009_checkout_rpc` | `place_order()`, `validate_coupon()`, delivery fees |
| `0010_operations_rpc` | Order state machine, moderation, admin operations |
| `0011_column_security_and_analytics` | Cost-price column grants, analytics, search |
| `0012_storage` | Buckets and path-scoped storage policies |
| `0013_growth_and_health` | Cart recovery, stock and price alerts, health probe |
| `0014_discovery_and_integrity` | Recommendations, fuzzy search, guest merge, missing FK indexes |
| `0015`–`0021` | Guest-cart pricing, delivery-fee edge case, search calibration, bundle fallback, and two runtime fixes found by the RPC suite |
| `0022_commerce_events_and_agents` | Event stream, shopper preferences, agent permissions, price alerts |
| `0023_ai_commerce_layer` | The canonical `ai_product()` document, agent search/compare/feed, inventory forecast, funnels |
| `0024_view_counter` | Folds `products.view_count` into **a payment callback whose amount disagrees with the order being refused and
recorded** · settlement being idempotent under replay · an abandoned online
payment releasing its stock while cash on delivery is exempt · **commission
frozen at the rate in force when the sale settled** · a refund never clawing
back more than was earned · a payout claiming rows atomically · marketing email
skipped unless opted in while receipts always send · **checkout charging the
flash price and reverting the instant a campaign ends** · a unit cap really
ending a discount · scarcity claims matching the actual stock column ·
**an anonymous caller unable to reach any of the fifteen server-only
functions** · no table granting TRUNCATE to anon or authenticated · **a review
vote that changes direction moving both counters** · nobody voting on their own
review · **the 30-day lowest price reflecting a flash price that was really
charged** · points held until the return window closes and reversed by a
refund · **a shopper unable to spend points they do not hold** ·
`record_event()` so there is one writer |
| `0025_view_grants` | Repairs the `public_profiles` grant, closes the margin views to `anon` |
| `0026_returns_and_refunds` | Return requests, refunds, restocking, and `order_shops.delivered_at` |
| `0027_online_payments` | Payment sessions, webhook settlement, `payment_events`, unpaid-order expiry |
| `0028_payout_permissions` | Two enum values, alone, because Postgres will not use one in the transaction that created it |
| `0029_vendor_earnings_and_payouts` | The earnings ledger, holds, payout requests and settlement |
| `0030_email_outbox` | Transactional email queue, wired into `notify_user()` |
| `0031_questions_and_discovery` | Product Q&A, and `similar_products()` for a catalogue with no order history |
| `0032_least_privilege_lockdown` | Revokes every default grant, then allowlists the real surface |
| `0033_flash_sales_and_merchandising` | Time-boxed campaigns, `effective_price()`, and measured-only signals |
| `0034_reviews_and_reorder` | Review helpfulness, filtering and sorting; `reorder_into_cart()` |
| `0035_price_history` | Every price change recorded, and the Omnibus 30-day low |
| `0036_loyalty_and_referrals` | A points ledger, referral codes, and redemption inside `place_order()` |
| `0037_guest_checkout` | Nullable order owner, `place_guest_order()`, token tracking, later claiming |
| `0038_guest_order_delete_guard` | An unqualified `DELETE` that only fails on Supabase |

---

## Row Level Security

For every table the same four questions are answered explicitly: who owns this
row, who may read it, who may write it, who may delete it.

| Table | Read | Write |
| --- | --- | --- |
| `profiles` | own row, or `users.read` | own row (privileged columns frozen) |
| `shops` | active shops publicly; own shop; `shops.read` | owner (status/commission frozen), or `shops.write` |
| `products` | active + shop active; own shop; `products.read` | own shop, or `products.write` |
| `orders` | own orders, or `orders.read` | **nobody** — created only by `place_order()` |
| `order_shops` | own order, own shop, or `orders.read` | own shop (money frozen) |
| `addresses` / `carts` / `wishlists` / `notifications` | own only | own only |
| `coupons` | own shop, or admin — **never public** | own shop (scope forced), or `coupons.write` |
| `reviews` | approved publicly; own; product owner; moderator | own; vendors may only add a reply |
| `audit_logs` | `audit_logs.read` | append-only via `log_audit()` |
| `settings` | public keys publicly; all for admins | `settings.write` |

Coupons are deliberately not publicly readable — a `select * from coupons` that
returns every active discount code is a real vulnerability. Customers validate a
code through `validate_coupon()` instead.

---

## Storage

Five public-read buckets with write policies scoped by path:

| Bucket | Path convention | Who may write | Limit |
| --- | --- | --- | --- |
| `avatars` | `<user_id>/…` | that user | 2 MB |
| `shop-images` | `<shop_id>/…` | that shop's owner | 5 MB |
| `product-images` | `<shop_id>/<product_id>/…` | that shop's owner | 5 MB |
| `category-images` | `categories/…` | `categories.write` | 2 MB |
| `banners` | `banners/…` | `banners.write` | 5 MB |

The first path segment is the authorization key, so vendor A cannot overwrite
vendor B's photos even by crafting the request by hand. MIME type and size are
enforced by the bucket as well as by the client.

---

## Scheduled jobs

Five crons, all registered in `vercel.json` and all protected by `CRON_SECRET`:

| Path | Schedule | What it does |
| --- | --- | --- |
| `/api/cron/keepalive` | every 6 hours | Stops a free-tier Supabase project pausing |
| `/api/cron/abandoned-carts` | daily | Reminds shoppers what they left behind |
| `/api/cron/expire-payments` | every 15 min | Releases stock held by payments that were never completed |
| `/api/cron/send-email` | every 2 min | Drains the email outbox |
| `/api/cron/flash-sales` | every minute | Starts and ends campaigns on time |


Two cron routes, both protected by `CRON_SECRET` (as a bearer token or a `?key=`
parameter, so any external scheduler works).

| Route | Schedule | Purpose |
| --- | --- | --- |
| `/api/cron/keepalive` | every 6 hours | Cheap indexed read that stops a free Supabase project from pausing after ~7 days of inactivity, and records uptime |
| `/api/cron/abandoned-carts` | daily | Nudges shoppers with idle carts — at most twice, never more than once a day |

`vercel.json` declares both. On another host, point any scheduler at:

```
curl "https://your-domain/api/cron/keepalive?key=$CRON_SECRET"
```

Both write to `job_runs`, which is what **Admin → System health** reads to show
whether the platform is actually running. You can also fire the heartbeat by
hand with `npm run db:keepalive`.

---

## Project structure

```
supabase/
  migrations/         38 ordered SQL migrations
  seed.sql            categories and banners (safe anywhere)
  seed_demo.sql       demo shops, products and accounts (development only)

scripts/
  migrate.mjs         migration runner with checksums and a schema summary
  db-tools.mjs        promote / grant / health / keepalive / demo:remove
  licenses.mjs        dependency licence report, with a --check gate
  db-test.mjs         251-check security suite against in-process Postgres
  verify-live.mjs     29-check suite against a real Supabase project
  verify-rpcs.mjs     58-check suite calling every database function
  verify-ui.mjs       152-check guest + authenticated route suite
  verify-payments.mjs 14-check online payment flow (needs a dev server)

src/
  app/
    (storefront)/     home, products, categories, shops, cart, checkout,
                      compare, assistant, trust, help
    (auth)/           login, register, password reset
    account/          customer dashboard, including privacy and AI settings
    vendor/           vendor dashboard, including the shop assistant
    admin/            admin panel, including the operations copilot
    api/ai/           public agent endpoints: search, product, compare, feed
    api/assistant/    the three streaming assistant endpoints
    api/              search suggestions, guest-cart pricing, product cards, cron
    .well-known/      the agent capability manifest
    auth/callback/    email verification and password reset exchange
  components/
    ui/               design system (30 primitives)
    graphics/         logo, patterns, illustrations, generated artwork
    storefront/       header, footer, product cards, filters, checkout, compare
    dashboard/        shells, tables, charts, moderation tools
    ai/               streaming chat, trace disclosure, privacy controls
    forms/            product, coupon, address, profile, application forms
  lib/
    supabase/         browser, server, public and service-role clients
    auth/             session, guards, permission model
    queries/          all reads, one module per domain (+ cached.ts)
    actions/          all writes, as server actions
    ai/               client, prompts, tools, the agentic loop, API responses
    seo/              structured data shared by pages and OG images
    validations/      Zod schemas shared by client and server
    ai/providers/     Gemini and OpenRouter adapters, one file each
    security/         the Content Security Policy
    payments/         the gateway interface, PipraPay, and a testable mock
    email/            the outbox sender, providers and templates
    config/           site identity, currency, runtime settings
    guest-cart.ts     browser-local cart, recently viewed, recent searches
    compare.ts        browser-local comparison shortlist (references only)
  types/database.ts   hand-maintained types matching the schema

public/
  sw.js               service worker: offline page + build assets, nothing else

.github/workflows/
  ci.yml              typecheck, lint, unit, database suite, licences, build
  verify-production.yml  the live suites, run by hand against a real deployment
  middleware.ts       session refresh and routing hints
```

**Reads** live in `lib/queries/*` and run on the server. **Writes** live in
`lib/actions/*`, are `'use server'`, validate with Zod, and delegate anything
security-sensitive to a database function. Nothing calls Supabase directly from
a page.

`lib/queries/cached.ts` holds the user-independent half of the storefront. The
homepage renders per-request because wishlist state is per-visitor, but the
catalogue behind it is identical for everyone, so that half is cached across
requests and invalidated by `revalidateTag('storefront')` whenever an admin or
vendor changes something public.

One rule worth stating explicitly: **a function or component reference cannot
cross from a Server Component into a Client Component.** Icons and cell
renderers are functions. That is why the dashboard shells and data tables build
their own columns internally rather than receiving them as props.

---

## Testing

```bash
npm test            # unit tests + database security suite
npm run test:unit   # Vitest only
npm run test:db     # database security suite only
npm run typecheck
npm run lint
npm run build

# Against a real project (needs the demo password)
npm run verify:live -- <password>          # RLS, isolation, a real checkout
npm run verify:rpcs -- <password>          # every database function
npm run verify:ui   -- <url> <password>    # every route, per role

# Needs a development server: the mock gateway refuses to exist in production
npm run dev -- -p 3011
npm run verify:payments -- http://localhost:3011 <password>
```

Six layers, 671 checks in total. They deliberately overlap as little as
possible — each one catches a class of failure the others cannot.

### `npm run test:unit` — 177 checks

Pure logic, no database:

- **Validation, formatting, security helpers.**
- **The guest cart and comparison shortlist** — both hold references only, so
  what is tested is that they survive a hand-edited or corrupted `localStorage`.
- **The two AI provider adapters** — message translation into each wire format,
  SSE framing across chunk boundaries, retryable-vs-not classification, and the
  provider chain. A tool result attached to the wrong turn does not throw; it
  produces an assistant that silently ignores what a tool told it.
- **Colour contrast** — every foreground/background token pair in both light and
  dark palettes, against the WCAG 2.2 thresholds. A palette tweak that makes
  secondary text unreadable now fails the build instead of shipping.
- **CSV** — the part every naive implementation gets wrong: quoted fields
  containing commas and newlines, doubled quotes, and the formula-injection hole
  that turns a product named `=HYPERLINK(…)` into code when an administrator
  opens the export in Excel.

### `npm run test:db` — 251 checks

Runs all 38 migrations plus the seed inside an in-process PostgreSQL (PGlite),
then asserts the security properties directly, as `anon`, `authenticated` and
each demo role:

guest visibility · draft and suspended-shop products hidden · `cost_price`
unreadable · coupon codes not enumerable · self-promotion to admin blocked ·
suspended users cannot reactivate themselves · applicants cannot self-approve ·
cross-vendor product edit, delete, create and move blocked · vendors cannot
self-approve their shop · customers cannot read each other's addresses, carts or
orders · **a tampered `price_snapshot` is ignored by checkout** · stock
decremented atomically · multi-vendor split correct · order forging and total
rewriting blocked · invalid status transitions rejected · COD settles only when
every shop has delivered · cancellation restores stock and frees the coupon ·
expired, over-limit, wrong-shop and negative-total coupons rejected · vendor
coupons forced onto their own shop · reviews only from delivered orders ·
inventory never negative · audit log gated · storage paths scoped · analytics
permission-gated · **a guest cart priced from the catalogue, not the request** ·
guest merge clamped to real stock · fuzzy search matching typos but not
nonsense · recommendations carrying no cross-user data · **a refund computed
from the purchase snapshot rather than the request** · a return invisible to
other shoppers and rival vendors · return tables unwritable except through their
functions · the return state machine refusing to skip steps · refunds restocking
and correcting `sold_count` exactly once · the return window closing ·
**a payment callback whose amount disagrees with the order being refused and
recorded** · settlement being idempotent under replay · an abandoned online
payment releasing its stock while cash on delivery is exempt · **commission
frozen at the rate in force when the sale settled** · a refund never clawing
back more than was earned · a payout claiming rows atomically · marketing email
skipped unless opted in while receipts always send · **checkout charging the
flash price and reverting the instant a campaign ends** · a unit cap really
ending a discount · scarcity claims matching the actual stock column ·
**an anonymous caller unable to reach any of the fifteen server-only
functions** · no table granting TRUNCATE to anon or authenticated · **a review
vote that changes direction moving both counters** · nobody voting on their own
review · **the 30-day lowest price reflecting a flash price that was really
charged** · points held until the return window closes and reversed by a
refund · **a shopper unable to spend points they do not hold** ·
`record_event()`
deriving the caller and the shop rather than trusting them · **agent permissions
defaulting to no spending** · a shopper unable to grant permissions to another
account · price alerts visible only to their owner · `ai_product` and `ai_search`
never emitting `cost_price` · `ai_search` reporting an honest empty result
rather than inventing one · **review authors readable by a guest, margin views
not**.

### `npm run test:unit` and `npm run test:db` together

`npm test` runs both.

### What the in-process suite structurally cannot catch

PGlite is real PostgreSQL, but it is not Supabase. `place_guest_order()` cleared
its temporary table with an unqualified `delete from _guest_lines;` — valid SQL,
green in all 251 database checks, and rejected on the live project with *"DELETE
requires a WHERE clause"*. Supabase enables a safe-update guard that PGlite does
not implement.

It was found only because `verify:ui` places a **real guest order against the
real project**. A green database suite is evidence the logic is right; it is not
evidence the function runs on Supabase.

### `npm run verify:live -- <password>` — 29 checks

The same properties against a **real Supabase project**, through the anon key,
exactly as a browser would. It signs in as each demo role, performs a genuine
checkout, verifies the totals, then cancels the order and restores the stock.
It also asserts the two grant properties that migration 0025 repaired, because a
grant can drift on a live project in a way no fixture reproduces.

### `npm run verify:rpcs -- <password>` — 58 checks

Calls **every database function the application uses**, as the role meant to
call it, against the real project. A function can typecheck, build and pass a
fixture test and still raise at runtime — this suite exists because exactly that
happened: an unqualified column colliding with a `RETURNS TABLE` parameter meant
"Customers also bought" silently rendered nothing in production.

`expect: 'denied'` matches authorisation language narrowly, so a function that is
merely broken cannot pass as "correctly refused". Where a refusal is expected for
another reason, the caller states the wording that proves it.

### `npm run verify:ui -- <url> <password>` — 84 checks

Walks a full guest journey (home, search, typo search, a search with no results,
product page, cart, trust centre, comparison) and then signs in and requests
every dashboard route as customer, vendor, super admin and a limited admin —
checking each renders and that the wrong role is redirected. It also asserts the
guest-cart API ignores a forged price, that the agent manifest advertises no
purchasing endpoint, that `/api/ai/*` never emits a cost price, and that **the
price in the agent API appears verbatim in the rendered page**.

Several checks assert on *content*, not status codes, because that is the only
thing that catches a swallowed query. A page whose data layer logged an error and
returned an empty list still returns 200. The `public_profiles` grant defect
described above survived an entire audit for exactly that reason; the check that
now guards it looks for a review author's name.

This is also the suite that catches server/client boundary errors: a green
`npm run build` does not prove a page renders.

Because it writes to the live project, it has to clean up **the way the
application would**. Its guest-order cleanup originally marked the row cancelled
with a plain update, which does not restore the stock reserved at order
creation — so every run quietly consumed a unit of inventory, and four runs took
a seeded product from 42 to 38. It now restores stock per sub-order first, the
same way the expiry job does, and the suite leaves stock exactly as it found it. It caught `MAX_COMPARE` being
imported into a Server Component from a `'use client'` module, which renders as
a thrown-error stub inside the text rather than as a build failure.

---

## Deployment

### Vercel

`vercel.json` pins the functions to **`hnd1` (Tokyo)** to match the Supabase
project's `ap-northeast-1`. That is deliberate and worth understanding before
changing it: nearly every page here is server-rendered against the database, so
co-locating the function with the database beats placing it near the visitor —
one cross-Pacific round trip per query costs far more than edge placement saves.
**If you move the Supabase project, change that region to match.**

1. Push to GitHub and import the repository.
2. Add every variable from `.env.example` under **Settings → Environment
   Variables**. `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` must be
   server-side only — do not add a `NEXT_PUBLIC_` prefix.
3. Set `NEXT_PUBLIC_SITE_URL` to your production domain.
4. Deploy. `vercel.json` registers both cron jobs automatically.
5. Update the Supabase **Auth → URL configuration** to the production domain.

### Anywhere else

`npm run build && npm start` — it is a standard Next.js server. Schedule the two
cron routes with whatever scheduler you have.

### Launch checklist

Database

- [ ] `npm run db:migrate -- --seed` against the production project
- [ ] `npm run db:demo:remove` — the demo accounts use `@bazario.test`
      addresses and a known password, and they are reachable from the internet
- [ ] `npm run db:promote -- you@example.com`

Secrets

- [ ] `SUPABASE_SERVICE_ROLE_KEY` set **without** a `NEXT_PUBLIC_` prefix
- [ ] `CRON_SECRET` generated with `openssl rand -hex 32`
- [ ] `GEMINI_API_KEY` / `OPENROUTER_API_KEY` set if you want the assistants —
      omit both and every assistant surface reports itself switched off, which
      is a supported state, not a broken one
- [ ] `PIPRAPAY_API_KEY` and `PIPRAPAY_BASE_URL` set if you want online payment,
      then switch it on at **Admin → Settings**. Until both are true, checkout
      shows the card option disabled with the reason
- [ ] `MOCK_PAYMENT_SECRET` **not** set in production
- [ ] `RESEND_API_KEY` and `EMAIL_FROM` set, and the sending domain verified
- [ ] `.env.local` is not in the repository (`git check-ignore .env.local`)

Domain

- [ ] `NEXT_PUBLIC_SITE_URL` is the production origin — it drives canonicals,
      OG images, the sitemap, the manifest and auth redirects
- [ ] Supabase **Auth → URL configuration** points at that domain
- [ ] Both cron jobs scheduled (`vercel.json` does this on Vercel)

Verify against production

- [ ] `npm test` — 378 unit and database checks
- [ ] `npm run verify:live -- <password>` — RLS and a real checkout
- [ ] `npm run verify:rpcs -- <password>` — every database function
- [ ] `npm run verify:ui -- https://your-domain <password>` — every route, per role
- [ ] **Admin → System health** shows RLS at n/n and a recent heartbeat
- [ ] `npm run licenses -- --check`
- [ ] Set a commission rate per shop at **Admin → Shops** — it defaults to 0%,
      so until you do, the platform earns nothing and every sale is owed in full
      to the vendor
- [ ] Decide whether to switch on **loyalty points** at Admin → Settings. It is
      off by default and is a real financial commitment: check
      `points_per_unit` and `point_value` against your margin before enabling
- [ ] Place one real order end to end against the live gateway, then refund it

Then check by hand, because no suite covers these

- [ ] Install the app on a real phone from the browser menu, and confirm the
      icon is not letterboxed and the shortcuts work
- [ ] Turn the network off on that phone and confirm `/offline` appears
- [ ] Share a product link and a shop link somewhere that renders OG cards
- [ ] Run Lighthouse against the production URL
- [ ] Confirm a webhook reaches you: gateways cannot call `localhost`, so the
      URL in your gateway dashboard must be the production origin
- [ ] Legal pages reviewed by a lawyer — they are templates

---

## Rebranding and moving domain

Nothing about the brand is hard-coded.

- **Name, description, domain** — `NEXT_PUBLIC_SITE_NAME`,
  `NEXT_PUBLIC_SITE_DESCRIPTION`, `NEXT_PUBLIC_SITE_URL`. Metadata, OG images,
  the favicon letter, sitemap, canonical URLs and auth redirects all follow.
- **Live site name, tagline, contact details, logo** — **Admin → Settings**, no
  deploy required.
- **Currency** — **Admin → Settings**. Code, symbol, locale and decimals.
  `formatMoney()` is the only place money is formatted.
- **Colours, typography, radius, shadows** — the token block at the top of
  `src/app/globals.css`. Change the HSL values; light and dark stay in step.
- **Business rules** — delivery fees, tax, moderation, feature toggles and
  registration are all rows in `settings`, read by the app *and* by
  `place_order()`.

---

## Troubleshooting

**"Database error querying schema" when signing in.**
A row was inserted into `auth.users` by hand with `NULL` token columns. GoTrue
scans those into non-nullable strings. Fix:

```sql
update auth.users set
  confirmation_token     = coalesce(confirmation_token, ''),
  recovery_token         = coalesce(recovery_token, ''),
  email_change           = coalesce(email_change, ''),
  email_change_token_new = coalesce(email_change_token_new, '')
where confirmation_token is null;
```

**"permission denied for column cost_price".**
Working as designed — see [Security model](#security-model) §4. List columns
explicitly, or read through `vendor_products`.

**A page renders but shows no data.**
RLS returned zero rows. Check the role and status of the signed-in account, and
that the shop or product is `active`.

**Vendor dashboard redirects to `/vendor/apply`.**
That account has no shop. A shop is created only by approving an application.

**Admin sidebar is nearly empty.**
That admin has no permissions. A super admin grants them at **Admin → Admin
team**.

**Images will not upload.**
The first path segment must be the caller's user id or one of their shop ids;
the storage policy rejects anything else. Also check bucket size and MIME limits.

**Free Supabase project keeps pausing.**
`CRON_SECRET` is not set, or the keep-alive is not scheduled. Check **Admin →
System health**.

**A protected route returns 200 instead of 307.**
Expected on any segment with a `loading.tsx`. Streaming flushes the headers
before the guard runs, so the redirect is delivered inside the RSC payload
(`NEXT_REDIRECT;replace;/forbidden;307;`) and the browser follows it normally.
The protected page is never rendered. `verify:ui` asserts the *content* is
absent rather than the status code, because that is the property that matters.

One consequence worth knowing: a streamed refusal still flushes the page
`<title>` from the route's metadata. That reveals a route name, nothing more —
no data crosses the boundary.

**A custom `error.tsx` broke my permission redirects.**
`redirect()` and `notFound()` are implemented by throwing, and an error
boundary sits in the same path. Every boundary in this app calls
`rethrowFrameworkErrors()` first; if you add one, do the same.

**A recommendation rail renders nothing.**
Run `npm run verify:rpcs -- <password>`. The query layer logs and swallows
database errors so one bad rail cannot take down a product page, which means a
broken function looks like "no data" rather than an error.

**Guest cart empties when the visitor signs in.**
Expected only if every line was withdrawn or out of stock — `merge_guest_cart()`
drops what it cannot honour. Check the toast: it reports how many items moved
and how many were skipped.

**Changed a migration that has already run.**
The runner compares checksums and re-applies the file. Migrations are written to
be idempotent, but prefer adding a new migration in production.

---

## Limitations

Honest list of what is *not* done:

- **The PipraPay adapter is written but unverified against a live instance.**
  It follows the documented contract and the whole path is proven end to end
  against a mock, but nobody has yet watched a real taka move through it. Run
  one sandbox purchase before trusting it, and see the outbound-header caveat in
  [Payments](#payments).
- **Refunds are recorded, not transferred.** The ledger, the stock and the
  customer's notification are all correct, but moving money back is the
  gateway's job. When PipraPay's refund endpoint is wired, the call belongs in
  `resolve_return()` where it sets `payment_status`.
- **Rate limiting is per-instance.** In-memory, which is enough for a
  single-region deployment. The interface matches Upstash Ratelimit, so swapping
  the store is a small change in `src/lib/rate-limit.ts`.
- **Payouts are recorded, not transferred.** An administrator marks a payout
  paid and enters the bank or wallet reference by hand. Automating the transfer
  needs a disbursement API, which is a different integration from taking money.
- **Search is Postgres full-text.** Weighted `tsvector` with a trigram fallback —
  fast and good to a few hundred thousand products. Beyond that, consider a
  dedicated search service.
- **Single currency at a time.** Switchable platform-wide; per-product
  currencies would need a rates table.
- **Shipping is a flat fee** plus a per-extra-shop charge, with free delivery
  over a threshold — all editable in settings. Zone or weight-based rates would
  need a rate table and a per-vendor override; the fee is computed in one place
  (`delivery_fee_for`), so that is where it would go.
- **Bulk import covers products, not images or variants.** A CSV row sets
  everything on the product itself; photos are uploaded per product and variants
  are added in the editor.
- **No end-to-end browser tests.** Covered instead by 378 unit and database
  tests plus four HTTP-level suites that exercise the real app, every database
  function, a complete online purchase and the real project. What is *not* covered automatically is visual
  layout across breakpoints — that still wants a human eye or a screenshot tool.
- **The guest cart is per-browser.** It survives refreshes and tab closes, but
  not a different device, because it deliberately never leaves the visitor's
  machine until they sign in.
- **Legal pages are templates.** They describe how the software actually
  behaves, which is a good starting point — but have a lawyer review them.
- **Assistant conversations are not persisted.** A conversation lives in the
  browser tab and is sent with each message for context. There is no multi-turn
  memory across sessions, and deliberately no stored transcript — adding one
  means deciding a retention policy first, and saying so on `/trust`.
- **Voice input is browser-native.** `/assistant` uses the Web Speech API where
  the browser provides it (Chrome, Edge, Safari); elsewhere the control is
  hidden rather than broken. No audio is sent anywhere by this application.
- **Visual and camera search, AR/3D product views, live commerce, creator and
  affiliate programmes, and retail media are not built.** The catalogue,
  event stream and agent-permission model would support them, but each needs a
  product decision and, in most cases, a third-party service. They are not
  stubbed out — an unimplemented feature that looks implemented is worse than an
  absent one.
- **Autonomous purchasing is not a missing feature.** It is a deliberate
  absence, asserted by tests. See [AI assistants](#ai-assistants).
- **Push notifications are not implemented.** The app installs and works
  offline, but order updates arrive as in-app notifications rather than system
  ones. Web Push needs VAPID keys, a subscription table and a sending worker;
  none of that is stubbed out, because a notification bell that never rings is
  worse than an absent one.
- **No multi-language support.** Copy is English and prices are single-currency.
  The `settings` table would carry the currency switch; translation would need a
  message catalogue and locale routing, which is a project in itself.

---

## Licence

**MIT** — see [LICENSE](LICENSE). In plain terms: use it, modify it, sell it,
run it commercially, close-source your changes. The only obligation is to keep
the copyright notice and licence text with any substantial copy. It is offered
with no warranty and no liability, which is the trade you accept for those
freedoms.

| | |
| --- | --- |
| Commercial use | ✅ |
| Modification | ✅ |
| Distribution | ✅ |
| Private use | ✅ |
| Sublicensing | ✅ |
| Liability | ❌ none accepted |
| Warranty | ❌ none given |
| Trademark rights | ❌ not granted |

### What you are actually shipping

[NOTICE](NOTICE) lists every third-party licence this project depends on. The
current position across **156 production dependencies**:

| Licence | Packages |
| --- | --- |
| MIT | 126 |
| ISC | 14 |
| Apache-2.0 | 6 |
| BSD-3-Clause | 4 |
| LGPL-3.0-or-later | 2 |
| CC-BY-4.0, 0BSD, mixed | 4 |

The two LGPL packages are the prebuilt libvips binaries Next.js uses for image
optimisation. They are installed unmodified and loaded dynamically — the case
the LGPL explicitly permits without imposing its terms on the calling work — so
they do not change what this project may promise. That reasoning is recorded in
NOTICE rather than left for someone to reconstruct, and both are named in a
`REVIEWED` allowlist in `scripts/licenses.mjs`.

Run `npm run licenses` to regenerate the list, or `npm run licenses -- --check`
in CI. The check passes on the reviewed exceptions and **fails on anything
new** — a transitive dependency can change its licence in a patch release, and
that gate is the only thing that would notice.

### Things this licence does not cover

- **Fonts** are served by `next/font` from Google Fonts: Inter and Plus Jakarta
  Sans, both under the SIL Open Font License 1.1.
- **The brand mark** in `src/components/graphics/logo.tsx` is part of this MIT
  work and you may reuse it — but if you rebrand, replace it. A licence grants
  copyright, not the right to trade under someone else's name.
- **Third-party services** — Supabase, Google Gemini, OpenRouter, Resend,
  PipraPay — are used under their own terms, not this one.
- **The legal pages** at `/legal/*` are templates describing how this software
  behaves. They are a starting point for a lawyer, not a substitute for one.
