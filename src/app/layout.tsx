import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';

import './globals.css';
import { Providers } from '@/components/providers';
import { siteConfig } from '@/lib/config/site';
import { ServiceWorkerRegistrar } from '@/components/pwa/service-worker';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const display = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  weight: ['500', '600', '700', '800'],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — ${siteConfig.description}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: [
    'marketplace', 'multi-vendor', 'online shopping', 'independent shops',
    'ecommerce', siteConfig.name,
  ],
  authors: [{ name: siteConfig.name }],
  creator: siteConfig.name,
  openGraph: {
    type: 'website',
    locale: siteConfig.locale,
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: siteConfig.name,
    description: siteConfig.description,
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.name,
    description: siteConfig.description,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  verification: siteConfig.googleSiteVerification
    ? { google: siteConfig.googleSiteVerification }
    : undefined,
  alternates: { canonical: '/' },
  formatDetection: { telephone: false },

  // Installed-app metadata. `manifest` points at src/app/manifest.ts.
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: siteConfig.name,
    // The status bar sits over the page, so the header's own colour shows
    // through instead of a black band.
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fdfcfa' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1517' },
  ],
  width: 'device-width',
  initialScale: 1,
  // Capped rather than locked: pinch-zoom must keep working for anyone who
  // needs it, but a 10x zoom on an accidental double-tap helps nobody.
  maximumScale: 5,
  // Paints the notch and home-indicator areas instead of leaving white bars.
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Set by the middleware that issued this request's Content-Security-Policy.
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${display.variable}`}>
      <body className="min-h-dvh font-sans">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <Providers nonce={nonce}>{children}</Providers>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
