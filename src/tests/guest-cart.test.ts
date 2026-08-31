import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The guest cart is browser-only, so the module is imported after a minimal
 * window/localStorage stub is installed. What is being tested is the logic that
 * has to survive a hand-edited or corrupted store — the prices themselves are
 * never held here, so they cannot be tested wrong.
 */
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

const storage = new MemoryStorage();

vi.stubGlobal('window', {
  localStorage: storage,
  dispatchEvent: () => true,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
});
vi.stubGlobal('CustomEvent', class {
  constructor(public type: string) {}
});

const {
  addToGuestCart, clearGuestCart, guestCartCount, readGuestCart, readRecentSearches,
  readRecentlyViewed, recordProductView, recordSearch, removeFromGuestCart, setGuestCartQuantity,
} = await import('@/lib/guest-cart');

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const V1 = '33333333-3333-4333-8333-333333333333';

describe('guest cart', () => {
  beforeEach(() => storage.clear());

  it('starts empty', () => {
    expect(readGuestCart()).toEqual([]);
    expect(guestCartCount()).toBe(0);
  });

  it('adds an item and counts it', () => {
    addToGuestCart(P1, null, 2);
    expect(readGuestCart()).toHaveLength(1);
    expect(guestCartCount()).toBe(2);
  });

  it('merges repeat adds of the same line rather than duplicating', () => {
    addToGuestCart(P1, null, 2);
    addToGuestCart(P1, null, 3);
    const items = readGuestCart();
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(5);
  });

  it('treats different variants of one product as separate lines', () => {
    addToGuestCart(P1, null, 1);
    addToGuestCart(P1, V1, 1);
    expect(readGuestCart()).toHaveLength(2);
  });

  it('clamps quantity to the same 999 ceiling the database enforces', () => {
    addToGuestCart(P1, null, 999);
    addToGuestCart(P1, null, 999);
    expect(readGuestCart()[0].quantity).toBe(999);
  });

  it('never stores a price', () => {
    addToGuestCart(P1, null, 1);
    const raw = storage.getItem('bazario.guest-cart.v1')!;
    expect(raw).not.toMatch(/price/i);
    expect(raw).not.toMatch(/total/i);
  });

  it('updates and removes a line', () => {
    addToGuestCart(P1, null, 5);
    setGuestCartQuantity(P1, null, 2);
    expect(readGuestCart()[0].quantity).toBe(2);

    setGuestCartQuantity(P1, null, 0);
    expect(readGuestCart()).toHaveLength(0);
  });

  it('removes only the matching variant line', () => {
    addToGuestCart(P1, null, 1);
    addToGuestCart(P1, V1, 1);
    removeFromGuestCart(P1, V1);
    const items = readGuestCart();
    expect(items).toHaveLength(1);
    expect(items[0].variant_id).toBeNull();
  });

  it('clears everything', () => {
    addToGuestCart(P1, null, 1);
    addToGuestCart(P2, null, 1);
    clearGuestCart();
    expect(readGuestCart()).toEqual([]);
  });

  it('survives a corrupted store rather than throwing', () => {
    storage.setItem('bazario.guest-cart.v1', 'not json at all');
    expect(readGuestCart()).toEqual([]);

    storage.setItem('bazario.guest-cart.v1', '{"not":"an array"}');
    expect(readGuestCart()).toEqual([]);
  });

  it('drops hand-edited entries that are not usable', () => {
    storage.setItem(
      'bazario.guest-cart.v1',
      JSON.stringify([
        { product_id: P1, variant_id: null, quantity: 2, added_at: 1 },
        { product_id: 123, quantity: 1 },
        { quantity: 'lots' },
        null,
      ]),
    );
    const items = readGuestCart();
    expect(items).toHaveLength(1);
    expect(items[0].product_id).toBe(P1);
  });

  it('normalises an out-of-range quantity from a hand-edited store', () => {
    storage.setItem(
      'bazario.guest-cart.v1',
      JSON.stringify([{ product_id: P1, variant_id: null, quantity: 999999, added_at: 1 }]),
    );
    expect(readGuestCart()[0].quantity).toBe(999);

    storage.setItem(
      'bazario.guest-cart.v1',
      JSON.stringify([{ product_id: P1, variant_id: null, quantity: -5, added_at: 1 }]),
    );
    expect(readGuestCart()[0].quantity).toBe(1);
  });
});

describe('recently viewed', () => {
  beforeEach(() => storage.clear());

  it('records most-recent-first without duplicates', () => {
    recordProductView(P1);
    recordProductView(P2);
    recordProductView(P1);
    expect(readRecentlyViewed()).toEqual([P1, P2]);
  });

  it('excludes the product currently being viewed', () => {
    recordProductView(P1);
    recordProductView(P2);
    expect(readRecentlyViewed(P2)).toEqual([P1]);
  });

  it('caps the history so it cannot grow without bound', () => {
    for (let i = 0; i < 40; i++) recordProductView(`id-${i}`);
    expect(readRecentlyViewed().length).toBeLessThanOrEqual(12);
  });

  it('ignores a corrupted history', () => {
    storage.setItem('bazario.recently-viewed.v1', '{}');
    expect(readRecentlyViewed()).toEqual([]);
  });
});

describe('recent searches', () => {
  beforeEach(() => storage.clear());

  it('keeps the newest first and de-duplicates case-insensitively', () => {
    recordSearch('headphones');
    recordSearch('linen');
    recordSearch('HEADPHONES');
    expect(readRecentSearches()).toEqual(['HEADPHONES', 'linen']);
  });

  it('ignores terms too short to be useful', () => {
    recordSearch('a');
    recordSearch(' ');
    expect(readRecentSearches()).toEqual([]);
  });

  it('caps the list', () => {
    for (let i = 0; i < 20; i++) recordSearch(`term-${i}`);
    expect(readRecentSearches().length).toBeLessThanOrEqual(6);
  });
});
