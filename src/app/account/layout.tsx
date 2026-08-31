import type { Metadata } from 'next';

import { requireUser } from '@/lib/auth/session';
import { getUnreadNotificationCount } from '@/lib/queries/orders';
import { AuthProvider } from '@/components/auth-context';
import { SiteHeader } from '@/components/storefront/header';
import { SiteFooter } from '@/components/storefront/footer';
import { AccountShell } from '@/components/dashboard/account-nav';

export const metadata: Metadata = {
  title: { default: 'My account', template: '%s · My account' },
  robots: { index: false, follow: false },
};

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const session = await requireUser('/account');
  const unread = await getUnreadNotificationCount();

  return (
    <AuthProvider isAuthenticated role={session.profile?.role ?? null}>
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="main" className="flex-1">
          <AccountShell
            name={session.profile?.full_name ?? session.profile?.email ?? undefined}
            unread={unread}
          >
            {children}
          </AccountShell>
        </main>
        <SiteFooter />
      </div>
    </AuthProvider>
  );
}
