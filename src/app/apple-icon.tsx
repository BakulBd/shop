import { renderAppIcon } from '@/lib/seo/app-icon';

export const runtime = 'nodejs';
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/**
 * iOS home-screen icon. Safari applies its own rounding and does not honour
 * transparency, so this one is drawn opaque and unmasked.
 */
export default function AppleIcon() {
  return renderAppIcon(180);
}
