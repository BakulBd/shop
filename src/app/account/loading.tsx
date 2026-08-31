import { Skeleton, StatCardSkeleton, TableSkeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="container py-6">
      <div className="flex gap-8">
        <div className="hidden w-56 shrink-0 space-y-2 lg:block">
          <Skeleton className="h-5 w-32" />
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-2 h-4 w-72" />
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <StatCardSkeleton key={i} />
            ))}
          </div>
          <div className="mt-6">
            <TableSkeleton rows={5} />
          </div>
        </div>
      </div>
    </div>
  );
}
