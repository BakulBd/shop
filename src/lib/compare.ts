'use client';

/**
 * The comparison shortlist.
 *
 * Like the guest cart, this holds references only — product ids and enough
 * label to render the tray without a round trip. Every figure on the compare
 * page itself comes from `ai_compare()` on the server, so a hand-edited entry
 * can change which products are shown but never what they cost.
 */

import { MAX_COMPARE } from '@/lib/config/site';

export { MAX_COMPARE };

const KEY = 'bazario.compare.v1';

export const COMPARE_EVENT = 'bazario:compare';

export interface CompareEntry {
  id: string;
  name: string;
  slug: string;
  image: string | null;
}

function isBrowser() {
  return typeof window !== 'undefined';
}

export function readCompare(): CompareEntry[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (entry): entry is CompareEntry =>
          typeof entry === 'object' &&
          entry !== null &&
          typeof (entry as CompareEntry).id === 'string' &&
          typeof (entry as CompareEntry).slug === 'string',
      )
      .map((entry) => ({
        id: entry.id,
        name: String(entry.name ?? 'Product'),
        slug: entry.slug,
        image: typeof entry.image === 'string' ? entry.image : null,
      }))
      .slice(0, MAX_COMPARE);
  } catch {
    return [];
  }
}

function write(entries: CompareEntry[]) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX_COMPARE)));
  } catch {
    // Blocked or full storage — the shortlist just will not persist.
  }
  window.dispatchEvent(new CustomEvent(COMPARE_EVENT));
}

/** Adds or removes, and reports whether the product is now in the list. */
export function toggleCompare(entry: CompareEntry): { inList: boolean; full: boolean } {
  const current = readCompare();
  const existing = current.findIndex((item) => item.id === entry.id);

  if (existing >= 0) {
    write(current.filter((item) => item.id !== entry.id));
    return { inList: false, full: false };
  }

  if (current.length >= MAX_COMPARE) return { inList: false, full: true };

  write([...current, entry]);
  return { inList: true, full: false };
}

export function removeFromCompare(id: string) {
  write(readCompare().filter((entry) => entry.id !== id));
}

export function clearCompare() {
  write([]);
}

export function compareHref(entries = readCompare()): string {
  return `/compare?ids=${entries.map((entry) => entry.id).join(',')}`;
}
