import { getSession } from '@/lib/auth/session';
import { AuthProvider } from '@/components/auth-context';
import { GuestCartSync } from '@/components/storefront/guest-cart-sync';
import { SiteHeader } from '@/components/storefront/header';
import { SiteFooter } from '@/components/storefront/footer';
import { getSettings } from '@/lib/config/settings';
import { MaintenanceNotice } from '@/components/storefront/maintenance-notice';
import { CompareBar } from '@/components/storefront/compare-bar';
import { InstallPrompt } from '@/components/pwa/install-prompt';

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const [settings, session] = await Promise.all([getSettings(), getSession()]);

  return (
    <AuthProvider
      isAuthenticated={Boolean(session.user)}
      role={session.profile?.role ?? null}
    >
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        {settings.maintenance.enabled && <MaintenanceNotice message={settings.maintenance.message} />}
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </div>
      {/* Restores a basket filled before signing in. */}
      <GuestCartSync />
      {/* Shows itself only once something is on the comparison shortlist. */}
      <CompareBar />
      {/* Only where the browser says the app is actually installable. */}
      <InstallPrompt />
    </AuthProvider>
  );
}
