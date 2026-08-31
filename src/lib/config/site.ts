/**
 * Site identity.
 *
 * Everything here reads from the environment so rebranding or moving to a new
 * domain is a `.env` change, not a code change. Runtime-editable business
 * configuration lives in the Supabase `settings` table instead — see
 * `src/lib/config/settings.ts`.
 */
export const siteConfig = {
  name: process.env.NEXT_PUBLIC_SITE_NAME || 'Bazario',
  description:
    process.env.NEXT_PUBLIC_SITE_DESCRIPTION ||
    'A curated multi-vendor marketplace for independent shops.',
  url: (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  locale: process.env.NEXT_PUBLIC_SITE_LOCALE || 'en_US',
  googleSiteVerification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
  ogImage: '/opengraph-image',
  twitterHandle: undefined as string | undefined,
} as const;

export type SiteConfig = typeof siteConfig;

/**
 * How many products can sit on the comparison shortlist at once. Four is what
 * fits a comparison table on a laptop without horizontal scrolling. It lives
 * here rather than in `lib/compare.ts` because the /compare page reads it on
 * the server, and that module is client-only.
 */
export const MAX_COMPARE = 4;

/** Public navigation shown in the header and footer. */
export const primaryNav = [
  { href: '/products', label: 'All products' },
  { href: '/categories', label: 'Categories' },
  { href: '/shops', label: 'Shops' },
  { href: '/products?sort=discount&on_sale=1', label: 'Deals' },
] as const;

export const footerNav = [
  {
    title: 'Shop',
    links: [
      { href: '/products', label: 'All products' },
      { href: '/categories', label: 'Categories' },
      { href: '/shops', label: 'Browse shops' },
      { href: '/products?sort=newest', label: 'New arrivals' },
      { href: '/products?on_sale=1&sort=discount', label: 'Deals' },
      { href: '/compare', label: 'Compare products' },
    ],
  },
  {
    title: 'Sell',
    links: [
      { href: '/vendor/apply', label: 'Become a vendor' },
      { href: '/vendor', label: 'Vendor dashboard' },
      { href: '/help/selling', label: 'Selling guide' },
    ],
  },
  {
    title: 'Account',
    links: [
      { href: '/account', label: 'My account' },
      { href: '/account/orders', label: 'My orders' },
      { href: '/wishlist', label: 'Wishlist' },
      { href: '/cart', label: 'Cart' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/help', label: 'Help centre' },
      { href: '/trust', label: 'Trust & AI' },
      { href: '/help/shipping', label: 'Shipping & returns' },
      { href: '/legal/privacy', label: 'Privacy' },
      { href: '/legal/terms', label: 'Terms' },
    ],
  },
] as const;
