'use client';

/**
 * Guest cart.
 *
 * A signed-out visitor can fill a basket before they have an account. The
 * browser stores only *references* — product id, variant id, quantity — never
 * a price. Rendering goes through `guest_cart_preview()` so the figures a guest
 * sees come from the catalogue, and `merge_guest_cart()` re-validates every
 * line again at sign-in.
 *
 * Hand-editing localStorage therefore achieves nothing: the worst a tampered
 * entry can do is be silently dropped.
 */

const KEY = 'bazario.guest-cart.v1';
const MAX_LINES = 50;

/** Fired whenever the guest cart changes, so the header badge can react. */
export const GUEST_CART_EVENT = 'bazario:guest-cart';

export interface GuestCartItem {
  product_id: string;
  variant_id: string | null;
  quantity: number;
  /** Only used to sort the cart; never trusted for anything else. */
  added_at: number;
}

function isBrowser() {
  return typeof window !== 'undefined';
}

export function readGuestCart(): GuestCartItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (item): item is GuestCartItem =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as GuestCartItem).product_id === 'string' &&
          Number.isFinite((item as GuestCartItem).quantity),
      )
      .map((item) => ({
        product_id: item.product_id,
        variant_id: item.variant_id ?? null,
        quantity: Math.min(Math.max(Math.trunc(item.quantity), 1), 999),
        added_at: Number(item.added_at) || Date.now(),
      }))
      .slice(0, MAX_LINES);
  } catch {
    // Corrupt or unavailable storage (private mode, quota) — start clean.
    return [];
  }
}

function write(items: GuestCartItem[]) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX_LINES)));
  } catch {
    // Storage full or blocked; the cart simply will not persist.
  }
  window.dispatchEvent(new CustomEvent(GUEST_CART_EVENT));
}

const sameLine = (a: GuestCartItem, productId: string, variantId: string | null) =>
  a.product_id === productId && (a.variant_id ?? null) === (variantId ?? null);

export function addToGuestCart(productId: string, variantId: string | null, quantity = 1): number {
  const items = readGuestCart();
  const existing = items.find((i) => sameLine(i, productId, variantId));

  if (existing) {
    existing.quantity = Math.min(existing.quantity + quantity, 999);
  } else {
    if (items.length >= MAX_LINES) return guestCartCount(items);
    items.push({
      product_id: productId,
      variant_id: variantId ?? null,
      quantity: Math.min(Math.max(quantity, 1), 999),
      added_at: Date.now(),
    });
  }

  write(items);
  return guestCartCount(items);
}

export function setGuestCartQuantity(productId: string, variantId: string | null, quantity: number) {
  const items = readGuestCart();
  const next =
    quantity <= 0
      ? items.filter((i) => !sameLine(i, productId, variantId))
      : items.map((i) =>
          sameLine(i, productId, variantId) ? { ...i, quantity: Math.min(quantity, 999) } : i,
        );
  write(next);
}

export function removeFromGuestCart(productId: string, variantId: string | null) {
  write(readGuestCart().filter((i) => !sameLine(i, productId, variantId)));
}

export function clearGuestCart() {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing we can do */
  }
  window.dispatchEvent(new CustomEvent(GUEST_CART_EVENT));
}

export function guestCartCount(items = readGuestCart()): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

/* -------------------------------------------------------------------------- */
/* Recently viewed                                                             */
/*                                                                             */
/* Deliberately client-only. Browsing history is the kind of data that is much  */
/* better never sent to a server at all, and it works for signed-out visitors.  */
/* -------------------------------------------------------------------------- */

const VIEWED_KEY = 'bazario.recently-viewed.v1';
const VIEWED_MAX = 12;

export function recordProductView(productId: string) {
  if (!isBrowser()) return;
  try {
    const raw = window.localStorage.getItem(VIEWED_KEY);
    const existing: string[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(existing) ? existing.filter((id) => typeof id === 'string') : [];
    const next = [productId, ...list.filter((id) => id !== productId)].slice(0, VIEWED_MAX);
    window.localStorage.setItem(VIEWED_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

export function readRecentlyViewed(excludeId?: string): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(VIEWED_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === 'string' && id !== excludeId)
      .slice(0, VIEWED_MAX);
  } catch {
    return [];
  }
}

export function clearRecentlyViewed() {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(VIEWED_KEY);
  } catch {
    /* nothing we can do */
  }
}

/* -------------------------------------------------------------------------- */
/* Recent searches                                                             */
/* -------------------------------------------------------------------------- */

const SEARCH_KEY = 'bazario.recent-searches.v1';
const SEARCH_MAX = 6;

export function recordSearch(term: string) {
  if (!isBrowser()) return;
  const value = term.trim().slice(0, 80);
  if (value.length < 2) return;
  try {
    const raw = window.localStorage.getItem(SEARCH_KEY);
    const existing: string[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(existing) ? existing.filter((t) => typeof t === 'string') : [];
    const next = [value, ...list.filter((t) => t.toLowerCase() !== value.toLowerCase())].slice(
      0,
      SEARCH_MAX,
    );
    window.localStorage.setItem(SEARCH_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

export function readRecentSearches(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(SEARCH_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export function clearRecentSearches() {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(SEARCH_KEY);
  } catch {
    /* nothing we can do */
  }
}
