# Database

Thirteen ordered migrations. Apply them in filename order — later files depend on
earlier ones.

```bash
npm run db:migrate            # apply pending migrations
npm run db:migrate -- --seed  # also seed categories and banners
npm run db:migrate -- --demo  # also seed demo shops, products and accounts
npm run db:status             # show what has run
npm run db:health             # live schema and RLS summary
```

Or, with the Supabase CLI: `supabase db push`.

## Files

| File | Contents |
| --- | --- |
| `20240101000001_extensions_and_enums.sql` | Extensions, 13 enums, 21 admin permissions |
| `20240101000002_identity_and_shops.sql` | `profiles`, `admin_permissions`, applications, `shops` |
| `20240101000003_catalog.sql` | `categories`, `products` (+ search vector), images, variants, stock ledger |
| `20240101000004_commerce.sql` | Addresses, cart, wishlist, coupons, orders, sub-orders, payments |
| `20240101000005_platform.sql` | Reviews, notifications, banners, reports, audit log, settings |
| `20240101000006_indexes.sql` | ~60 indexes, including partial and trigram |
| `20240101000007_functions_triggers.sql` | Auth helpers, privilege guards, counters, slugs |
| `20240101000008_rls.sql` | RLS on every table, plus least-privilege grants |
| `20240101000009_checkout_rpc.sql` | `place_order()`, `validate_coupon()`, `delivery_fee_for()` |
| `20240101000010_operations_rpc.sql` | Order state machine, moderation, admin operations |
| `20240101000011_column_security_and_analytics.sql` | Cost-price column grants, analytics, search |
| `20240101000012_storage.sql` | Buckets and path-scoped storage policies |
| `20240101000013_growth_and_health.sql` | Cart recovery, stock/price alerts, health probe |

## Seeds

- `seed.sql` — 8 top-level categories, 15 sub-categories, 2 banners. Safe to run
  anywhere, idempotent.
- `seed_demo.sql` — **development only.** Six accounts, three shops, twelve
  products with variants and images, coupons and reviews. The password comes
  from the `bazario.demo_password` setting; `npm run db:migrate -- --demo`
  generates a random one and prints it once. Remove with
  `npm run db:demo:remove`.

## Conventions

Every `SECURITY DEFINER` function pins `search_path = ''` and fully qualifies
identifiers — that is what makes them safe to call from an RLS policy.

The column-freeze triggers (`protect_*`) are deliberately `SECURITY INVOKER` and
check `current_user`, so they block browser clients (`anon`, `authenticated`)
without blocking the service-role key, the SQL editor, or this project's own
definer functions.

`products.cost_price` and `product_variants.cost_price` are revoked from `anon`
and `authenticated`. Application queries must list columns explicitly; see
`src/lib/queries/columns.ts`.
