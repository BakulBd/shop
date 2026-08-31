import type { MetadataRoute } from 'next';

import { siteConfig } from '@/lib/config/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        // The machine-readable half of the storefront is named explicitly
        // rather than left to the blanket '/'. A shopping agent reading this
        // file should be able to see that it is invited, not merely tolerated.
        allow: ['/', '/api/ai/', '/.well-known/', '/llms.txt'],
        // Private surfaces and infinite filter permutations.
        disallow: [
          '/account',
          '/account/',
          '/vendor',
          '/vendor/',
          '/admin',
          '/admin/',
          '/cart',
          '/checkout',
          '/wishlist',
          '/api/cart',
          '/api/products',
          '/api/cron/',
          '/api/assistant',
          '/auth/',
          '/forbidden',
          '/suspended',
          '/login',
          '/register',
          '/forgot-password',
          '/reset-password',
          '/products?*',
        ],
      },
    ],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
