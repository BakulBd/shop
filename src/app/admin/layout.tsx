import type { Metadata } from 'next';

import { getSession } from '@/lib/auth/session';
import { AuthProvider } from '@/components/auth-context';
import { SiteHeader } from '@/components/storefront/header';
import { SiteFooter } from '@/components/storefront/footer';

export const metadata: Metadata = {
  title: { default: 'Administration', template: '%s · Admin' },
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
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
