import type { MetadataRoute } from 'next';

import { createPublicClient } from '@/lib/supabase/public';
import { siteConfig } from '@/lib/config/site';
import { logError } from '@/lib/errors';

/**
 * Sitemap.
 *
 * Public routes only — dashboards, cart and checkout are excluded here and in
 * robots.txt. Uses the cookie-free client so this route stays static and is
 * regenerated hourly rather than rebuilt on every crawl.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: base, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/products`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/categories`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/shops`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${base}/vendor/apply`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/help`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/trust`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/assistant`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/help/shipping`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${base}/help/selling`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${base}/legal/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${base}/legal/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.2 },
  ];

  try {
    const supabase = createPublicClient();

    const [products, shops, categories] = await Promise.all([
      supabase
        .from('products')
        .select('slug, updated_at')
        .eq('status', 'active')
        .order('updated_at', { ascending: false })
        .limit(5000),
      supabase.from('shops').select('slug, updated_at').eq('status', 'active').limit(2000),
      supabase.from('categories').select('slug').eq('status', 'active').limit(500),
    ]);

    type Slug = { slug: string; updated_at?: string };

    return [
      ...staticRoutes,
      ...((categories.data ?? []) as unknown as Slug[]).map((category) => ({
        url: `${base}/categories/${category.slug}`,
        lastModified: now,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })),
      ...((shops.data ?? []) as unknown as Slug[]).map((shop) => ({
        url: `${base}/shops/${shop.slug}`,
        lastModified: shop.updated_at ? new Date(shop.updated_at) : now,
        changeFrequency: 'weekly' as const,
        priority: 0.6,
      })),
      ...((products.data ?? []) as unknown as Slug[]).map((product) => ({
        url: `${base}/products/${product.slug}`,
        lastModified: product.updated_at ? new Date(product.updated_at) : now,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      })),
    ];
  } catch (error) {
    // A database hiccup must not produce a broken sitemap.
    logError('sitemap', error);
    return staticRoutes;
  }
}
