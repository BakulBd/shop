'use client';

/**
 * Next.js implements `redirect()` and `notFound()` by throwing. A custom
 * `error.tsx` sits in the same path, so unless it re-throws those signals it
 * silently swallows them — turning a 307 to /forbidden into a 200 that renders
 * an error page, and quietly disabling every permission redirect underneath it.
 *
 * Every boundary in this app calls this first.
 */
export function rethrowFrameworkErrors(error: Error & { digest?: string }): void {
  const digest = error?.digest;
  if (typeof digest !== 'string') return;

  // NEXT_REDIRECT;replace;/forbidden;307;  ·  NEXT_NOT_FOUND  ·  NEXT_HTTP_ERROR_FALLBACK;404
  if (
    digest.startsWith('NEXT_REDIRECT') ||
    digest === 'NEXT_NOT_FOUND' ||
    digest.startsWith('NEXT_HTTP_ERROR_FALLBACK')
  ) {
    throw error;
  }
}
