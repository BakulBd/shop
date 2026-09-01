import Link from 'next/link';
import type { Metadata } from 'next';
import { Home, PackageSearch, Search, Store } from 'lucide-react';

import { siteConfig } from '@/lib/config/site';
import { Button } from '@/components/ui/button';
import { NoResults } from '@/components/graphics/illustrations';

export const metadata: Metadata = {
  title: 'Page not found',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-16">
      <div className="w-full max-w-md text-center">
        <NoResults className="mx-auto h-36" />

        <p className="mt-2 font-display text-5xl font-extrabold text-primary/25">404</p>
        <h1 className="mt-1 font-display text-2xl font-bold">We could not find that page</h1>
        <p className="mt-2 text-muted-foreground">
          The link may be out of date, or the product or shop it pointed to is no longer listed.
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/">
              <Home className="size-4" /> Back to {siteConfig.name}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/products">
              <Search className="size-4" /> Browse products
            </Link>
          </Button>
        </div>

        <div className="mt-8 grid gap-2 text-left">
          {[
            { href: '/categories', label: 'Shop by category', icon: PackageSearch },
            { href: '/shops', label: 'Browse all shops', icon: Store },
            { href: '/account/orders', label: 'Track an order', icon: Home },
          ].map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-2.5 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/50"
            >
              <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
