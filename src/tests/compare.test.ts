import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The comparison shortlist. Like the guest cart, it holds references only, so
 * what matters is that it survives a corrupted store, refuses to grow past the
 * cap, and produces a link the server can validate.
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

const { MAX_COMPARE, clearCompare, compareHref, readCompare, removeFromCompare, toggleCompare } =
  await import('@/lib/compare');

const product = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  name: `Product ${n}`,
  slug: `product-${n}`,
  image: null,
});

describe('comparison shortlist', () => {
  beforeEach(() => {
    storage.clear();
  });

  it('starts empty', () => {
    expect(readCompare()).toEqual([]);
  });

  it('adds and removes the same product with one control', () => {
    expect(toggleCompare(product(1))).toEqual({ inList: true, full: false });
    expect(readCompare()).toHaveLength(1);

    expect(toggleCompare(product(1))).toEqual({ inList: false, full: false });
    expect(readCompare()).toEqual([]);
  });

  it('never holds the same product twice', () => {
    toggleCompare(product(1));
    toggleCompare(product(1));
    toggleCompare(product(1));
    expect(readCompare()).toHaveLength(1);
  });

  it('refuses to grow past the cap and says so', () => {
    for (let n = 1; n <= MAX_COMPARE; n++) toggleCompare(product(n));
    expect(readCompare()).toHaveLength(MAX_COMPARE);

    const overflow = toggleCompare(product(MAX_COMPARE + 1));
    expect(overflow).toEqual({ inList: false, full: true });
    expect(readCompare()).toHaveLength(MAX_COMPARE);
  });

  it('preserves the order products were added in', () => {
    toggleCompare(product(2));
    toggleCompare(product(1));
    expect(readCompare().map((entry) => entry.slug)).toEqual(['product-2', 'product-1']);
  });

  it('survives a hand-edited store', () => {
    storage.setItem(
      'bazario.compare.v1',
      JSON.stringify([
        { id: 'a', slug: 'a', name: 'Kept' },
        { nonsense: true },
        'not-an-object',
        { id: 42, slug: 'numeric-id' },
      ]),
    );
    const entries = readCompare();
    expect(entries).toHaveLength(1);
    expect(entries[0].slug).toBe('a');
    expect(entries[0].image).toBeNull();
  });

  it('ignores a store that is not an array at all', () => {
    storage.setItem('bazario.compare.v1', '{"id":"a"}');
    expect(readCompare()).toEqual([]);
    storage.setItem('bazario.compare.v1', 'not json');
    expect(readCompare()).toEqual([]);
  });

  it('truncates an oversized store to the cap', () => {
    storage.setItem(
      'bazario.compare.v1',
      JSON.stringify(Array.from({ length: 20 }, (_, i) => product(i + 1))),
    );
    expect(readCompare()).toHaveLength(MAX_COMPARE);
  });

  it('builds a link the server can validate', () => {
    toggleCompare(product(1));
    toggleCompare(product(2));
    const href = compareHref();
    expect(href).toBe(
      '/compare?ids=00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002',
    );
  });

  it('removes one entry without disturbing the rest', () => {
    toggleCompare(product(1));
    toggleCompare(product(2));
    removeFromCompare(product(1).id);
    expect(readCompare().map((entry) => entry.slug)).toEqual(['product-2']);
  });

  it('clears everything', () => {
    toggleCompare(product(1));
    toggleCompare(product(2));
    clearCompare();
    expect(readCompare()).toEqual([]);
  });
});
