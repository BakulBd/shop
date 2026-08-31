'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { rethrowFrameworkErrors } from '@/components/error-boundary-content';

/**
 * Dashboard error boundary.
 *
 * Keeps the failure inside the page rather than blanking the whole shell, so
 * the sidebar stays usable and the person can navigate somewhere that works.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // A redirect from requireAdmin() is thrown, not returned — never swallow it.
  rethrowFrameworkErrors(error);

  React.useEffect(() => {
    console.error('[bazario] dashboard error', { digest: error.digest });
  }, [error]);

  return (
    <div className="container py-16">
      <div className="mx-auto max-w-md rounded-xl border bg-card p-8 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/12">
          <AlertTriangle className="size-6 text-destructive" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold">This page could not load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong fetching your data. Nothing has been changed — try again, and if it
          keeps happening let us know.
        </p>
        {error.digest && (
          <p className="mt-3 text-xs text-muted-foreground">
            Reference <code className="font-mono">{error.digest}</code>
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={reset}>
            <RotateCcw className="size-4" /> Try again
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <Home className="size-4" /> Go home
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
