import { NextResponse } from 'next/server';

import { siteConfig } from '@/lib/config/site';
import { getSettings } from '@/lib/config/settings';
import { AI_API_VERSION } from '@/lib/ai/api-response';

export const revalidate = 3600;

/**
 * Agent discovery manifest.
 *
 * A well-known location an AI shopping agent can fetch to learn what this
 * marketplace offers and how to query it, instead of inferring an API from
 * scraped HTML. Advertises only the public read surface — and states plainly
 * that purchasing requires the human account holder.
 */
export async function GET() {
  const settings = await getSettings();
  const base = siteConfig.url;

  return NextResponse.json(
    {
      schema_version: AI_API_VERSION,
      name: settings.site.name,
      description: settings.site.tagline || siteConfig.description,
      url: base,
      type: 'multi_vendor_marketplace',

      currency: {
        code: settings.currency.code,
        symbol: settings.currency.symbol,
      },

      capabilities: {
        search: true,
        product_detail: true,
        compare: true,
        recommendations: true,
        full_catalogue_feed: true,
        live_inventory: true,
        structured_reviews: true,
        // Deliberately false: this platform has no unattended purchase path.
        autonomous_purchase: false,
      },

      endpoints: {
        search: `${base}/api/ai/products/search?q={query}&min_price={n}&max_price={n}&in_stock=true&limit={n}`,
        product: `${base}/api/ai/products/{id_or_slug}`,
        compare: `${base}/api/ai/products/compare?ids={uuid},{uuid}`,
        recommendations: `${base}/api/ai/recommendations?product={uuid}&kind=also_bought|bundle|trending`,
        feed: `${base}/api/ai/feed?limit=200&offset=0`,
        sitemap: `${base}/sitemap.xml`,
      },

      authentication: {
        required: false,
        note: 'The endpoints above are public and read-only. Nothing here exposes customer, order or seller-private data.',
      },

      rate_limits: {
        search: '120 requests / minute / IP',
        product: '240 requests / minute / IP',
        compare: '60 requests / minute / IP',
        feed: '30 requests / minute / IP',
      },

      purchasing: {
        model: 'human_in_the_loop',
        description:
          'An agent may search, compare and prepare a basket. Completing an order requires the account holder to be signed in and to confirm. Prices, discounts and totals are always computed server-side from the catalogue; values supplied by a client are ignored.',
        checkout_url: `${base}/checkout`,
        payment_methods: ['cash_on_delivery'],
      },

      delivery: {
        base_fee: settings.delivery.flat_fee,
        free_over: settings.delivery.free_over,
        estimated_days: settings.delivery.estimated_days,
      },

      policies: {
        returns: `${base}/help/shipping`,
        privacy: `${base}/legal/privacy`,
        terms: `${base}/legal/terms`,
        trust: `${base}/trust`,
      },

      contact: settings.site.contact_email || undefined,
    },
    {
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
      },
    },
  );
}
