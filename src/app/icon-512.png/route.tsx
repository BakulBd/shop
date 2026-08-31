import { renderAppIcon } from '@/lib/seo/app-icon';

export const runtime = 'nodejs';
// The icon only changes when the site name changes, so it is cached hard.
export const revalidate = 31536000;

export function GET() {
  return renderAppIcon(512, false);
}
