import type { Metadata } from 'next';

import { getSession } from '@/lib/auth/session';
import { AuthProvider } from '@/components/auth-context';
import { SiteHeader } from '@/components/storefront/header';
import { SiteFooter } from '@/components/storefront/footer';

export const metadata: Metadata = {
  title: { default: 'Vendor', template: '%s · Vendor' },
  robots: { index: false, follow: false },
};

/**
 * The vendor area shares the storefront chrome so a seller is never more than
 * one click from their own public shop page.
 *
 * Authorization is not done here — `/vendor/apply` must stay reachable by a
 * customer who has no shop yet. Each page guards itself with requireVendor(),
 * and RLS refuses cross-shop data regardless.
 */
export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  return (
    <AuthProvider isAuthenticated={Boolean(session.user)} role={session.profile?.role ?? null}>
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </div>
    </AuthProvider>
  );
}
