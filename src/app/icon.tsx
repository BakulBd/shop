import { renderAppIcon } from '@/lib/seo/app-icon';

export const runtime = 'nodejs';
export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

/**
 * Favicon. Draws the same mark as everything else, generated so a rebrand does
 * not require replacing a binary file.
 */
export default function Icon() {
  return renderAppIcon(32);
}
