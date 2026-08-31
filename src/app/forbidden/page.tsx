import Link from 'next/link';
import type { Metadata } from 'next';
import { Home, LogIn, ShieldOff } from 'lucide-react';

import { getSession } from '@/lib/auth/session';
import { roleHome, roleLabels } from '@/lib/auth/permissions';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Access denied',
  robots: { index: false, follow: false },
};

export default async function ForbiddenPage() {
  const session = await getSession();
  const role = session.profile?.role;

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-16">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-warning/15">
          <ShieldOff className="size-7 text-warning" aria-hidden="true" />
        </div>

        <p className="mt-5 font-display text-5xl font-extrabold text-primary/20">403</p>
        <h1 className="mt-1 font-display text-2xl font-bold">You do not have access to that</h1>

        <p className="mt-2 text-muted-foreground">
          {role
            ? `You are signed in as a ${roleLabels[role].toLowerCase()}, and this area needs different permissions. If you think that is wrong, ask an administrator to grant them.`
            : 'You need to sign in with an account that has permission to view this page.'}
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-2">
          {role ? (
            <Button asChild>
              <Link href={roleHome[role]}>
                <Home className="size-4" /> Go to my dashboard
              </Link>
            </Button>
          ) : (
            <Button asChild>
              <Link href="/login">
                <LogIn className="size-4" /> Sign in
              </Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href="/">Back to the marketplace</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
