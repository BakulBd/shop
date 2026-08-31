import { ImageResponse } from 'next/og';

import { getProductBySlug } from '@/lib/queries/products';
import { getSettings } from '@/lib/config/settings';
import { formatMoney } from '@/lib/config/currency';
import { siteConfig } from '@/lib/config/site';

export const runtime = 'nodejs';
export const alt = 'Product';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Per-product social card.
 *
 * Generated from live data, so a shared link always shows the real current
 * price and rating rather than whatever they were when someone last exported
 * a static image.
 */
export default async function ProductOgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([getProductBySlug(slug), getSettings()]);

  if (!product) {
    return new ImageResponse(
      (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#12564f',
            color: 'white',
            fontSize: 48,
            fontFamily: 'sans-serif',
          }}
        >
          {settings.site.name}
        </div>
      ),
      size,
    );
  }

  const image = product.images[0]?.image_url;
  const discount =
    product.compare_at_price && product.compare_at_price > product.price
      ? Math.round(((product.compare_at_price - product.price) / product.compare_at_price) * 100)
      : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: '#fdfcfa',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Product image */}
        <div
          style={{
            width: 520,
            height: '100%',
            display: 'flex',
            background: '#eeecE8',
          }}
        >
          {image ? (
            <img src={image} alt="" width={520} height={630} style={{ objectFit: 'cover' }} />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 96,
              }}
            >
              🛍
            </div>
          )}
        </div>

        {/* Detail */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: 56,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: 1.5,
                color: '#12564f',
                textTransform: 'uppercase',
              }}
            >
              {product.shop.name}
            </div>

            <div
              style={{
                fontSize: 52,
                fontWeight: 800,
                lineHeight: 1.1,
                marginTop: 18,
                color: '#14181a',
                display: 'flex',
              }}
            >
              {product.name.length > 64 ? `${product.name.slice(0, 63)}…` : product.name}
            </div>

            {product.rating_count > 0 && (
              <div
                style={{
                  fontSize: 26,
                  marginTop: 20,
                  color: '#5a6367',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <span style={{ color: '#f59e0b' }}>★</span>
                {Number(product.rating_average).toFixed(1)} · {product.rating_count} reviews
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
              <span style={{ fontSize: 60, fontWeight: 800, color: '#14181a' }}>
                {formatMoney(product.price, settings.currency)}
              </span>
              {discount !== null && (
                <>
                  <span
                    style={{
                      fontSize: 30,
                      color: '#8b9296',
                      textDecoration: 'line-through',
                    }}
                  >
                    {formatMoney(product.compare_at_price!, settings.currency)}
                  </span>
                  <span
                    style={{
                      fontSize: 26,
                      fontWeight: 700,
                      color: '#14181a',
                      background: '#fbbf24',
                      padding: '6px 14px',
                      borderRadius: 999,
                    }}
                  >
                    −{discount}%
                  </span>
                </>
              )}
            </div>

            <div style={{ fontSize: 24, color: '#5a6367', display: 'flex' }}>
              {settings.site.name} · {siteConfig.url.replace(/^https?:\/\//, '')}
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
