import { ImageResponse } from 'next/og';

import { getShopBySlug } from '@/lib/queries/catalog';
import { getSettings } from '@/lib/config/settings';
import { siteConfig } from '@/lib/config/site';

export const runtime = 'nodejs';
export const alt = 'Shop';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Per-shop social card.
 *
 * A shared shop link previously fell back to the generic marketplace card, so
 * every vendor looked identical on social. This shows the shop's own name,
 * rating and catalogue size — read live, so it is never out of date.
 */
export default async function ShopOgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [shop, settings] = await Promise.all([getShopBySlug(slug), getSettings()]);

  const wrapper = {
    width: '100%',
    height: '100%',
    display: 'flex' as const,
    flexDirection: 'column' as const,
    justifyContent: 'space-between' as const,
    padding: 72,
    background: 'linear-gradient(135deg, #12564f 0%, #0b3a35 100%)',
    color: '#fdfcfa',
    fontFamily: 'sans-serif',
  };

  if (!shop) {
    return new ImageResponse(
      (
        <div style={{ ...wrapper, alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontSize: 56, fontWeight: 800 }}>{settings.site.name}</div>
        </div>
      ),
      size,
    );
  }

  return new ImageResponse(
    (
      <div style={wrapper}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          {shop.logo_url ? (
            <img
              src={shop.logo_url}
              alt=""
              width={104}
              height={104}
              style={{ borderRadius: 24, objectFit: 'cover' }}
            />
          ) : (
            <div
              style={{
                width: 104,
                height: 104,
                borderRadius: 24,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(253,252,250,0.14)',
                fontSize: 52,
                fontWeight: 800,
              }}
            >
              {shop.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: 2,
              textTransform: 'uppercase',
              color: 'rgba(253,252,250,0.72)',
            }}
          >
            Independent shop on {settings.site.name}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, display: 'flex' }}>
            {shop.name.length > 40 ? `${shop.name.slice(0, 39)}…` : shop.name}
          </div>
          {shop.description && (
            <div
              style={{
                fontSize: 28,
                marginTop: 20,
                color: 'rgba(253,252,250,0.78)',
                lineHeight: 1.35,
                display: 'flex',
              }}
            >
              {shop.description.length > 130
                ? `${shop.description.slice(0, 129)}…`
                : shop.description}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 36, fontSize: 26 }}>
          {shop.rating_count > 0 && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: '#fbbf24' }}>★</span>
              {Number(shop.rating_average).toFixed(1)} · {shop.rating_count} reviews
            </span>
          )}
          <span style={{ display: 'flex' }}>{shop.product_count} products</span>
          <span style={{ display: 'flex', color: 'rgba(253,252,250,0.6)', marginLeft: 'auto' }}>
            {siteConfig.url.replace(/^https?:\/\//, '')}
          </span>
        </div>
      </div>
    ),
    size,
  );
}
