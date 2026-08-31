'use client';

import * as React from 'react';
import { ThemeProvider } from 'next-themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import { TooltipProvider } from '@/components/ui/tooltip';

export function Providers({
  children,
  nonce,
}: {
  children: React.ReactNode;
  /**
   * next-themes writes an inline script that runs before paint so the page
   * never flashes the wrong theme. Under our CSP an un-nonced inline script is
   * blocked, so the nonce has to reach it from the middleware that issued it.
   */
  nonce?: string;
}) {
  // One client per browser session; created lazily so it is never shared
  // between requests during server rendering.
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) => {
              // Never retry an authorization failure — it will not change.
              const message = error instanceof Error ? error.message : '';
              if (/permission|denied|not authenticated/i.test(message)) return false;
              return failureCount < 2;
            },
          },
        },
      }),
  );

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={200}>
          {children}
          <Toaster
            position="bottom-right"
            richColors
            closeButton
            toastOptions={{
              classNames: {
                toast: 'rounded-lg border shadow-lg font-sans',
                description: 'text-muted-foreground',
              },
            }}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
