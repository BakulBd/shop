import Link from 'next/link';

import { cn } from '@/lib/utils';

const RANGES = [
  { days: 1, label: 'Today' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '1 year' },
];

/**
 * Date range as links rather than client state, so the selected window is part
 * of the URL — shareable, bookmarkable and server-rendered.
 */
export function DateRangeLinks({ basePath, active }: { basePath: string; active: number }) {
  return (
    <nav aria-label="Date range" className="inline-flex rounded-lg bg-muted p-1">
      {RANGES.map((range) => (
        <Link
          key={range.days}
          href={range.days === 30 ? basePath : `${basePath}?days=${range.days}`}
          aria-current={active === range.days ? 'true' : undefined}
          className={cn(
            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
            active === range.days
              ? 'bg-card text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {range.label}
        </Link>
      ))}
    </nav>
  );
}
