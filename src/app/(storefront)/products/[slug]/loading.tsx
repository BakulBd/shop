import { ProductGridSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="container py-6 sm:py-8">
      <Skeleton className="h-4 w-64" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
        <div>
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="space-y-3">
              <Skeleton className="aspect-square w-full rounded-xl" />
              <div className="flex gap-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="size-16 rounded-lg sm:size-20" />
                ))}
              </div>
            </div>
            <div className="space-y-4">
              <Skeleton className="h-9 w-40" />
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          </div>
          <Skeleton className="mt-10 h-10 w-80" />
          <Skeleton className="mt-4 h-32 w-full" />
        </div>
        <div className="hidden space-y-4 lg:block">
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      </div>
      <div className="mt-14">
        <ProductGridSkeleton count={5} />
      </div>
    </div>
  );
}
