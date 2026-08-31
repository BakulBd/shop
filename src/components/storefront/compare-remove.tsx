'use client';

import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';

import { compareHref, readCompare, removeFromCompare } from '@/lib/compare';

/** Removes a column, then reloads the table without it. */
export function CompareRemove({ id, name }: { id: string; name: string }) {
  const router = useRouter();

  function remove() {
    removeFromCompare(id);
    const rest = readCompare();
    router.replace(rest.length ? compareHref(rest) : '/compare');
  }

  return (
    <button
      type="button"
      onClick={remove}
      aria-label={`Remove ${name} from the comparison`}
      className="absolute -right-1 -top-1 z-10 rounded-full border bg-background p-1 text-muted-foreground shadow-sm transition-colors hover:text-destructive"
    >
      <X className="size-3.5" />
    </button>
  );
}
