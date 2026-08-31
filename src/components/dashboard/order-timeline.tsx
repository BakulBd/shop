import { Check, Circle } from 'lucide-react';

import { cn, formatDateTime } from '@/lib/utils';
import { statusLabel } from '@/components/ui/status-badge';
import type { OrderEvent } from '@/types/database';

/** Chronological history of an order, newest at the bottom. */
export function OrderTimeline({ events }: { events: OrderEvent[] }) {
  if (!events.length) {
    return <p className="text-sm text-muted-foreground">No updates recorded yet.</p>;
  }

  return (
    <ol className="relative space-y-4 border-l pl-6">
      {events.map((event, i) => {
        const last = i === events.length - 1;
        return (
          <li key={event.id} className="relative">
            <span
              className={cn(
                'absolute -left-[1.9rem] flex size-5 items-center justify-center rounded-full border-2 border-background',
                last ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
              )}
              aria-hidden="true"
            >
              {last ? <Check className="size-2.5" /> : <Circle className="size-1.5 fill-current" />}
            </span>
            <p className="text-sm font-medium">{statusLabel(event.status)}</p>
            {event.message && <p className="text-sm text-muted-foreground">{event.message}</p>}
            <time className="text-xs text-muted-foreground" dateTime={event.created_at}>
              {formatDateTime(event.created_at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
