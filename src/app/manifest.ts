import type { MetadataRoute } from 'next';

import { siteConfig } from '@/lib/config/site';

/**
 * Web app manifest.
 *
 * This is what makes the marketplace installable — "Add to home screen" on
 * Android and iOS, and an installable app on desktop Chrome and Edge. Installed,
 * it opens without browser chrome and appears in the app switcher like any other
 * app, from the same codebase and the same URL.
 *
 * Everything here reads from `siteConfig`, so a rebrand or a domain move needs
 * no edit to this file.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${siteConfig.name} — ${siteConfig.description}`,
    short_name: siteConfig.name,
    description: siteConfig.description,
    id: '/',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#fdfcfa',
    theme_color: '#12564f',
    lang: siteConfig.locale.replace('_', '-'),
    dir: 'ltr',
    categories: ['shopping', 'business', 'lifestyle'],

    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Android crops this one to the launcher's shape, so it is drawn with a
      // safe-zone inset. Without a maskable icon, launchers letterbox the icon
      // inside a white circle, which looks broken.
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],

    // Long-press the installed icon to jump straight to a task. Only the four
    // that are genuinely one-tap destinations — a shortcut menu that lists
    // everything is just a worse home screen.
    shortcuts: [
      {
        name: 'Search products',
        short_name: 'Search',
        description: 'Search the whole marketplace',
        url: '/products?source=pwa-shortcut',
      },
      {
        name: 'My cart',
        short_name: 'Cart',
        description: 'Everything you have added',
        url: '/cart?source=pwa-shortcut',
      },
      {
        name: 'My orders',
        short_name: 'Orders',
        description: 'Track a delivery',
        url: '/account/orders?source=pwa-shortcut',
      },
      {
        name: 'Wishlist',
        short_name: 'Saved',
        description: 'Products you saved for later',
        url: '/wishlist?source=pwa-shortcut',
      },
    ],
  };
}
