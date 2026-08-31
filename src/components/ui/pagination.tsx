'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { cn, paginationRange } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

interface PaginationProps {
  page: number;
  totalPages: number;
  className?: string;
  /** Preserves every other filter in the URL when paging. */
  paramName?: string;
}

export function Pagination({ page, totalPages, className, paramName = 'page' }: PaginationProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  if (totalPages <= 1) return null;

  const hrefFor = (target: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (target <= 1) params.delete(paramName);
    else params.set(paramName, String(target));
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  const pages = paginationRange(page, totalPages);

  return (
    <nav className={cn('flex items-center justify-center gap-1', className)} aria-label="Pagination">
      <Link
        href={hrefFor(page - 1)}
        aria-label="Previous page"
        aria-disabled={page <= 1}
        tabIndex={page <= 1 ? -1 : undefined}
        className={cn(
          buttonVariants({ variant: 'outline', size: 'icon-sm' }),
          page <= 1 && 'pointer-events-none opacity-40',
        )}
      >
        <ChevronLeft className="size-4" />
      </Link>

      {pages.map((p, i) =>
        p === '…' ? (
          <span key={`gap-${i}`} className="px-2 text-sm text-muted-foreground" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={p}
            href={hrefFor(p)}
            aria-current={p === page ? 'page' : undefined}
            className={cn(
              buttonVariants({ variant: p === page ? 'default' : 'ghost', size: 'icon-sm' }),
              'tabular-nums',
            )}
          >
            {p}
          </Link>
        ),
      )}

      <Link
        href={hrefFor(page + 1)}
        aria-label="Next page"
        aria-disabled={page >= totalPages}
        tabIndex={page >= totalPages ? -1 : undefined}
        className={cn(
          buttonVariants({ variant: 'outline', size: 'icon-sm' }),
          page >= totalPages && 'pointer-events-none opacity-40',
        )}
      >
        <ChevronRight className="size-4" />
      </Link>
    </nav>
  );
}
