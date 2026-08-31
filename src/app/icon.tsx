import { ImageResponse } from 'next/og';

import { siteConfig } from '@/lib/config/site';

export const runtime = 'nodejs';
export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

/** Favicon, generated so a rebrand does not require replacing a binary file. */
export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          fontSize: 20,
          background: '#12564f',
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'white',
          borderRadius: 7,
          fontWeight: 700,
          fontFamily: 'sans-serif',
        }}
      >
        {siteConfig.name.charAt(0).toUpperCase()}
      </div>
    ),
    size,
  );
}
