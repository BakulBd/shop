import { ImageResponse } from 'next/og';

import { siteConfig } from '@/lib/config/site';

/**
 * The installable-app icon, rendered rather than shipped as a binary.
 *
 * A marketplace that can be rebranded from `.env` should not need someone to
 * open an image editor to change its home-screen icon, so every size is drawn
 * from the same primitive at request time and cached for a year.
 *
 * `maskable` inflates the padding: Android crops a maskable icon to whatever
 * shape the launcher uses, and anything inside the safe zone (the middle 80%)
 * is what survives that crop.
 */
export function renderAppIcon(size: number, maskable = false): ImageResponse {
  const inset = maskable ? Math.round(size * 0.14) : 0;
  const glyph = Math.round((size - inset * 2) * 0.52);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          // A maskable icon must paint edge to edge or the launcher shows
          // transparent corners after cropping.
          background: '#12564f',
        }}
      >
        <div
          style={{
            width: size - inset * 2,
            height: size - inset * 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: maskable ? 0 : Math.round(size * 0.22),
            background: 'linear-gradient(140deg, #12564f 0%, #0d3f3a 100%)',
            color: '#fdfcfa',
            fontSize: glyph,
            fontWeight: 800,
            fontFamily: 'sans-serif',
            letterSpacing: -glyph * 0.04,
          }}
        >
          {siteConfig.name.charAt(0).toUpperCase()}
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
