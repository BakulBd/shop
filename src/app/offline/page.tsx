import type { Metadata } from 'next';

import { siteConfig } from '@/lib/config/site';
import { OfflineRetry } from '@/components/pwa/offline-retry';
import { Offline } from '@/components/graphics/illustrations';

export const metadata: Metadata = {
  title: 'You are offline',
  robots: { index: false, follow: false },
};

/**
 * The offline fallback.
 *
 * Precached by the service worker, so it must be completely static and contain
 * nobody's data — the same file is shown to every visitor to this browser.
 */
export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-6">
      <div className="w-full max-w-md text-center">
        <Offline className="mx-auto h-36" />

        <h1 className="font-display text-2xl font-bold tracking-tight">You are offline</h1>
        <p className="mt-3 text-muted-foreground">
          {siteConfig.name} needs a connection to show live prices and stock. We do not keep a copy
          of the catalogue on your device, because a cached price is a wrong price.
        </p>

        <OfflineRetry />

        <p className="mt-8 text-xs text-muted-foreground">
          Anything already in your basket is safe. It is stored on this device and will still be
          there when you reconnect.
        </p>
      </div>
    </div>
  );
}
