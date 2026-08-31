'use client';

import * as React from 'react';

import { recordEvent } from '@/lib/actions/events';
import { getSessionId } from '@/lib/session-id';

type TrackedEvent = Parameters<typeof recordEvent>[0];

/**
 * Records one commerce event when the page is actually looked at.
 *
 * This runs in the browser rather than during the server render on purpose:
 * Next.js prefetches links on hover, and crawlers fetch pages constantly. Both
 * would inflate a server-side counter into a number no vendor could trust. A
 * mount, by contrast, means a real person opened the page.
 */
export function TrackEvent({
  type,
  entityType,
  entityId,
  value,
  metadata,
}: {
  type: TrackedEvent;
  entityType?: 'product' | 'shop' | 'category';
  entityId?: string;
  value?: number;
  metadata?: Record<string, unknown>;
}) {
  // A key of what makes this event distinct, so re-renders do not re-record but
  // navigating to a different product does.
  const key = `${type}:${entityId ?? ''}:${JSON.stringify(metadata ?? {})}`;
  const recorded = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (recorded.current === key) return;
    recorded.current = key;

    void recordEvent(type, {
      entityType,
      entityId,
      value,
      metadata,
      sessionId: getSessionId(),
    });
    // `key` already summarises every input that should trigger a new record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return null;
}
