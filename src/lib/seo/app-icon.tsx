import { ImageResponse } from 'next/og';

/**
 * The installable-app icon, rendered rather than shipped as a binary.
 *
 * It draws the same basket-with-three-handles mark as `<Logomark>`, so the home
 * screen, the browser tab, the header and the social cards all show one brand
 * rather than four near-misses. Rendering it means a rebrand is a `.env` change,
 * not a trip through an image editor.
 *
 * `maskable` inflates the padding: Android crops a maskable icon to whatever
 * shape the launcher uses, and only what sits inside the safe zone — the middle
 * 80% — survives that crop.
 */
export function renderAppIcon(size: number, maskable = false): ImageResponse {
  const inset = maskable ? Math.round(size * 0.16) : 0;
  const inner = size - inset * 2;
  // The mark is drawn on a 32-unit grid; scale it into whatever box we have.
  const glyph = Math.round(inner * 0.62);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          // A maskable icon must paint edge to edge, or the launcher shows
          // transparent corners once it has cropped.
          background: '#0d3f3a',
        }}
      >
        <div
          style={{
            width: inner,
            height: inner,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: maskable ? 0 : Math.round(size * 0.22),
            background: 'linear-gradient(140deg, #17685f 0%, #0d3f3a 100%)',
          }}
        >
          <svg width={glyph} height={glyph} viewBox="0 0 32 32" fill="none">
            <path
              d="M7.6 13.5v-1.9a3.4 3.4 0 0 1 3.4-3.4"
              stroke="#fdfcfa"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M24.4 13.5v-1.9a3.4 3.4 0 0 0-3.4-3.4"
              stroke="#fdfcfa"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M11.2 13.5V10a4.8 4.8 0 0 1 9.6 0v3.5"
              stroke="#fdfcfa"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M4.9 13.5h22.2l-1.9 12.2a3.4 3.4 0 0 1-3.36 2.88H10.16A3.4 3.4 0 0 1 6.8 25.7L4.9 13.5Z"
              fill="#fdfcfa"
            />
            <path
              d="M9.4 18.4h13.2M10.2 22.6h11.6"
              stroke="#0d3f3a"
              strokeOpacity="0.35"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
