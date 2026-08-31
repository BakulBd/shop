import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { logError } from '@/lib/errors';
import { getSettings } from '@/lib/config/settings';

export interface CartLine {
  id: string;
  quantity: number;
  saved_for_later: boolean;
  product: {
    id: string;
    name: string;
    slug: string;
    price: number;
    compare_at_price: number | null;
    stock_quantity: number;
    track_inventory: boolean;
    allow_backorder: boolean;
    status: string;
    image_url: string | null;
    shop: { id: string; name: string; slug: string; status: string };
  };
  variant: { id: string; name: string; price: number; stock_quantity: number } | null;
  /** Authoritative unit price, read from the database — never from the client. */
  unit_price: number;
  line_total: number;
  /** Anything that would block checkout, surfaced before the user gets there. */
  issue: string | null;
  /**
   * Set when the catalogue price has moved since the item was added, so the
   * shopper is told rather than quietly charged a different amount.
   */
  price_change: { from: number; to: number; direction: 'up' | 'down' } | null;
}

export interface CartShopGroup {
  shop: { id: string; name: string; slug: string };
  lines: CartLine[];
  subtotal: number;
}

export interface CartSummary {
  lines: CartLine[];
  savedForLater: CartLine[];
  groups: CartShopGroup[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  estimatedTotal: number;
  hasIssues: boolean;
  /** True when any line's catalogue price has moved since it was added. */
  hasPriceChanges: boolean;
}

const EMPTY: CartSummary = {
  lines: [], savedForLater: [], groups: [], itemCount: 0,
  subtotal: 0, deliveryFee: 0, estimatedTotal: 0, hasIssues: false, hasPriceChanges: false,
};

/**
 * Reads the cart and re-derives every price from the products table.
 *
 * `cart_items.price_snapshot` is only a hint for showing "price changed"; the
 * numbers below — and the ones at checkout — always come from the catalogue.
 */
export async function getCart(): Promise<CartSummary> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const { data, error } = await supabase
    .from('cart_items')
    .select(
      `id, quantity, price_snapshot, saved_for_later, created_at,
       product:products!inner(
         id, name, slug, price, compare_at_price, stock_quantity, track_inventory,
         allow_backorder, status,
         images:product_images(image_url, is_primary, sort_order),
         shop:shops!inner(id, name, slug, status)
       ),
       variant:product_variants(id, name, price, stock_quantity, is_active)`,
    )
    .order('created_at', { ascending: true });

  if (error) {
    logError('queries.getCart', error);
    return EMPTY;
  }

  type Row = {
    id: string;
    quantity: number;
    price_snapshot: number;
    saved_for_later: boolean;
    product: {
      id: string; name: string; slug: string; price: number; compare_at_price: number | null;
      stock_quantity: number; track_inventory: boolean; allow_backorder: boolean; status: string;
      images: { image_url: string; is_primary: boolean; sort_order: number }[];
      shop: { id: string; name: string; slug: string; status: string };
    };
    variant: { id: string; name: string; price: number; stock_quantity: number; is_active: boolean } | null;
  };

  const lines: CartLine[] = ((data ?? []) as unknown as Row[]).map((row) => {
    const unitPrice = Number(row.variant?.price ?? row.product.price);
    const available = row.variant ? row.variant.stock_quantity : row.product.stock_quantity;

    let issue: string | null = null;
    if (row.product.status !== 'active') issue = 'This product is no longer available.';
    else if (row.product.shop.status !== 'active') issue = 'This shop is not accepting orders right now.';
    else if (row.variant && !row.variant.is_active) issue = 'That option is no longer available.';
    else if (row.product.track_inventory && !row.product.allow_backorder && available <= 0)
      issue = 'Out of stock.';
    else if (row.product.track_inventory && !row.product.allow_backorder && available < row.quantity)
      issue = `Only ${available} left — reduce the quantity to continue.`;

    const image =
      row.product.images
        ?.slice()
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)[0]
        ?.image_url ?? null;

    // `price_snapshot` is what the price was when the item went in the cart. It
    // is never used for money — only to tell the shopper the price has moved.
    const snapshot = Number(row.price_snapshot);
    const priceChange =
      snapshot > 0 && Math.abs(snapshot - unitPrice) >= 0.01
        ? {
            from: snapshot,
            to: unitPrice,
            direction: (unitPrice > snapshot ? 'up' : 'down') as 'up' | 'down',
          }
        : null;

    return {
      id: row.id,
      quantity: row.quantity,
      saved_for_later: row.saved_for_later,
      product: { ...row.product, price: Number(row.product.price), image_url: image },
      variant: row.variant
        ? { id: row.variant.id, name: row.variant.name, price: Number(row.variant.price), stock_quantity: row.variant.stock_quantity }
        : null,
      unit_price: unitPrice,
      line_total: Number((unitPrice * row.quantity).toFixed(2)),
      issue,
      price_change: priceChange,
    };
  });

  const active = lines.filter((l) => !l.saved_for_later);
  const saved = lines.filter((l) => l.saved_for_later);

  const groupMap = new Map<string, CartShopGroup>();
  for (const line of active) {
    const shop = line.product.shop;
    const group = groupMap.get(shop.id) ?? {
      shop: { id: shop.id, name: shop.name, slug: shop.slug },
      lines: [],
      subtotal: 0,
    };
    group.lines.push(line);
    group.subtotal = Number((group.subtotal + line.line_total).toFixed(2));
    groupMap.set(shop.id, group);
  }

  const subtotal = Number(active.reduce((sum, l) => sum + l.line_total, 0).toFixed(2));
  const settings = await getSettings();
  const shopCount = groupMap.size;
  const deliveryFee =
    subtotal > 0 && settings.delivery.free_over > 0 && subtotal >= settings.delivery.free_over
      ? 0
      : subtotal > 0
        ? settings.delivery.flat_fee + Math.max(shopCount - 1, 0) * settings.delivery.per_shop_fee
        : 0;

  return {
    lines: active,
    savedForLater: saved,
    groups: [...groupMap.values()],
    itemCount: active.reduce((n, l) => n + l.quantity, 0),
    subtotal,
    deliveryFee,
    estimatedTotal: Number((subtotal + deliveryFee).toFixed(2)),
    hasIssues: active.some((l) => l.issue !== null),
    hasPriceChanges: active.some((l) => l.price_change !== null),
  };
}

/** Just the badge number — avoids loading the whole cart in the header. */
export async function getCartCount(): Promise<number> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 0;

  const { data } = await supabase
    .from('cart_items')
    .select('quantity')
    .eq('saved_for_later', false);

  return ((data ?? []) as { quantity: number }[]).reduce((n, r) => n + r.quantity, 0);
}

export async function getWishlist() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('wishlist_items')
    .select(
      `id, created_at,
       product:products!inner(
         id, name, slug, price, compare_at_price, stock_quantity, track_inventory,
         rating_average, rating_count, status,
         images:product_images(image_url, is_primary, sort_order),
         shop:shops!inner(id, name, slug, status))`,
    )
    .order('created_at', { ascending: false });

  if (error) {
    logError('queries.getWishlist', error);
    return [];
  }
  return data ?? [];
}

export async function getWishlistProductIds(): Promise<Set<string>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Set();

  const { data } = await supabase.from('wishlist_items').select('product_id');
  return new Set(((data ?? []) as { product_id: string }[]).map((r) => r.product_id));
}
