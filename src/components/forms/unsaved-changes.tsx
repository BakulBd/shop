'use client';

import * as React from 'react';

/**
 * Warns before leaving a form with unsaved edits.
 *
 * Covers a real tab close or reload via `beforeunload`, and in-app navigation
 * by intercepting link clicks — Next.js gives no router-level cancel hook, so
 * catching the click is the reliable way to stop a half-finished product from
 * being lost.
 */
export function useUnsavedChanges(dirty: boolean) {
  React.useEffect(() => {
    if (!dirty) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Browsers show their own wording; the value only has to be set.
      event.returnValue = '';
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;

      const anchor = (event.target as HTMLElement | null)?.closest('a');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || anchor.target === '_blank') return;
      // Same-page links are harmless.
      if (href === window.location.pathname + window.location.search) return;

      const confirmed = window.confirm(
        'You have unsaved changes. Leave this page and discard them?',
      );
      if (!confirmed) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);
}

/** Small badge so the state is visible, not just enforced. */
export function UnsavedBadge({ dirty }: { dirty: boolean }) {
  if (!dirty) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-xs font-medium text-warning">
      <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
      Unsaved changes
    </span>
  );
}
