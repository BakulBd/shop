'use client';

import * as React from 'react';
import { toast } from 'sonner';

/**
 * Registers the service worker, and handles the update it will eventually find.
 *
 * A silently-updating app is worse than one that asks: a shopper mid-checkout
 * should not have the page swapped underneath them. So a new version is offered,
 * never forced.
 *
 * Registration is deferred until the page has loaded so it never competes with
 * the first render for bandwidth.
 */
export function ServiceWorkerRegistrar() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let cancelled = false;

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        if (cancelled) return;

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;

          installing.addEventListener('statechange', () => {
            // `controller` is only set when a worker is already running, so this
            // distinguishes an update from a first install.
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              toast('A new version is ready', {
                description: 'Reload to get the latest prices and features.',
                duration: 12000,
                action: {
                  label: 'Reload',
                  onClick: () => {
                    installing.postMessage('skip-waiting');
                    window.location.reload();
                  },
                },
              });
            }
          });
        });
      } catch {
        // An unavailable service worker is not an error worth showing anyone —
        // the site works identically without one.
      }
    };

    if (document.readyState === 'complete') void register();
    else window.addEventListener('load', () => void register(), { once: true });

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
