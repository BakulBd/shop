'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { rethrowFrameworkErrors } from '@/components/error-boundary-content';

/**
 * Route-level error boundary.
 *
 * Next.js gives us a digest rather than the raw message in production, which is
 * exactly what we want — internal errors never reach the browser.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // redirect() and notFound() are implemented by throwing; let them through.
  rethrowFrameworkErrors(error);

  React.useEffect(() => {
    console.error('[bazario] route error', { digest: error.digest });
  }, [error]);

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-16">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-destructive/12">
          <AlertTriangle className="size-7 text-destructive" aria-hidden="true" />
        </div>

        <h1 className="mt-5 font-display text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-muted-foreground">
          This page failed to load. It is usually temporary — try again, and if it keeps happening
          let us know.
        </p>

        {error.digest && (
          <p className="mt-3 text-xs text-muted-foreground">
            Reference <code className="font-mono">{error.digest}</code>
          </p>
        )}

        <div className="mt-7 flex flex-wrap justify-center gap-2">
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
    </main>
  );
}
