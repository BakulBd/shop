import Link from 'next/link';
import type { Metadata } from 'next';

import { getSession } from '@/lib/auth/session';
import { getSettings } from '@/lib/config/settings';
import { Button } from '@/components/ui/button';
import { Restricted } from '@/components/graphics/illustrations';

export const metadata: Metadata = {
  title: 'Account suspended',
  robots: { index: false, follow: false },
};

export default async function SuspendedPage() {
  const [session, settings] = await Promise.all([getSession(), getSettings()]);

  return (
    <div id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
      <Restricted className="h-36" />
      <h1 className="mt-3 font-display text-2xl font-bold">Your account is on hold</h1>
      <p className="mt-2 text-muted-foreground">
        {session.profile?.suspended_reason
          ? session.profile.suspended_reason
          : 'An administrator has paused this account. You can still browse the marketplace, but ordering and selling are disabled.'}
      </p>

      {settings.site.contact_email && (
        <p className="mt-4 text-sm text-muted-foreground">
          Think this is a mistake? Email{' '}
          <a href={`mailto:${settings.site.contact_email}`} className="font-medium text-foreground underline">
            {settings.site.contact_email}
          </a>
          .
        </p>
      )}

      <div className="mt-6 flex gap-3">
        <Button asChild variant="outline">
          <Link href="/">Back to the marketplace</Link>
        </Button>
      </div>
    </div>
  );
}
