'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Scale, X } from 'lucide-react';

import {
  COMPARE_EVENT, MAX_COMPARE, clearCompare, compareHref, readCompare, removeFromCompare,
  type CompareEntry,
} from '@/lib/compare';
import { Button } from '@/components/ui/button';

/**
 * The floating comparison tray.
 *
 * Appears only once something is in it, and hides itself on the compare page —
 * a persistent bar over its own destination is just clutter.
 */
export function CompareBar() {
  const [entries, setEntries] = React.useState<CompareEntry[]>([]);
  const pathname = usePathname();

  React.useEffect(() => {
    const sync = () => setEntries(readCompare());
    sync();
    window.addEventListener(COMPARE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(COMPARE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (!entries.length || pathname === '/compare') return null;

  return (
    <>
      {/* The bar is fixed, so reserve its height or it covers the last row of
          the footer and any sticky action bar underneath it. */}
      <div className="h-[4.5rem]" aria-hidden="true" />

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="container flex items-center gap-3 py-3">
          <span className="hidden shrink-0 items-center gap-1.5 text-sm font-medium sm:flex">
            <Scale className="size-4 text-primary" aria-hidden="true" />
            Comparing
          </span>

          <ul className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-thin">
            {entries.map((entry) => (
              <li key={entry.id} className="relative shrink-0">
                <Link
                  href={`/products/${entry.slug}`}
                  title={entry.name}
                  className="flex items-center gap-2 rounded-lg border bg-card py-1 pl-1 pr-7 transition-colors hover:border-primary"
                >
                  {entry.image ? (
                    <Image
                      src={entry.image}
                      alt=""
                      width={32}
                      height={32}
                      className="size-8 rounded object-cover"
                    />
                  ) : (
                    <span className="size-8 rounded bg-muted" aria-hidden="true" />
                  )}
                  <span className="max-w-[8rem] truncate text-xs font-medium sm:max-w-[11rem]">
                    {entry.name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => removeFromCompare(entry.id)}
                  aria-label={`Remove ${entry.name} from comparison`}
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
            {entries.length < MAX_COMPARE && (
              <li className="hidden shrink-0 px-2 text-xs text-muted-foreground md:block">
                Add up to {MAX_COMPARE - entries.length} more
              </li>
            )}
          </ul>

          <div className="flex shrink-0 items-center gap-2">
            <Button variant="ghost" size="sm" onClick={clearCompare} className="hidden sm:inline-flex">
              Clear
            </Button>
            {/* `disabled` on an `asChild` Button lands on an anchor, which
                ignores it — so with one item, say what is needed instead. */}
            {entries.length < 2 ? (
              <span className="text-xs text-muted-foreground">Add one more to compare</span>
            ) : (
              <Button asChild size="sm">
                <Link href={compareHref(entries)}>Compare {entries.length}</Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
