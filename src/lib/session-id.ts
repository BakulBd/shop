'use client';

/**
 * A per-browser-session identifier for funnel measurement.
 *
 * Deliberately weak: random, stored in `sessionStorage` so it dies with the
 * tab, never joined to anything outside `commerce_events`, and never sent
 * anywhere else. It exists so a signed-out funnel ("how many people who
 * searched went on to add something?") can be measured at all — not so that
 * anyone can be followed around.
 */

const KEY = 'bazario.session.v1';

export function getSessionId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.sessionStorage.getItem(KEY);
    if (existing) return existing;
    const fresh = crypto.randomUUID();
    window.sessionStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    // Private mode or blocked storage: measurement degrades, nothing breaks.
    return '';
  }
}
