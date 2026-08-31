import { ImageResponse } from 'next/og';

import { siteConfig } from '@/lib/config/site';

export const runtime = 'nodejs';
export const alt = siteConfig.name;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Default social card, generated at build/request time so it always reflects
 * the configured site name rather than a checked-in image.
 */
export default async function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #0d3b37 0%, #12564f 55%, #1b7a6d 100%)',
          padding: 72,
          color: 'white',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: 'rgba(255,255,255,0.16)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
            }}
          >
            🛍
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>{siteConfig.name}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, maxWidth: 900 }}>
            Every maker. One marketplace.
          </div>
          <div style={{ fontSize: 28, color: 'rgba(255,255,255,0.72)', maxWidth: 820 }}>
            {siteConfig.description}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 14, fontSize: 20, color: 'rgba(255,255,255,0.65)' }}>
          <div
            style={{
              padding: '8px 18px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.12)',
            }}
          >
            Verified vendors
          </div>
          <div
            style={{
              padding: '8px 18px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.12)',
            }}
          >
            One basket, many shops
          </div>
        </div>
      </div>
    ),
    size,
  );
}
