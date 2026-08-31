import { ProductGridSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <div className="container py-6 sm:py-8">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="mt-2 h-4 w-72" />
      <div className="mt-6 flex gap-8">
        <div className="hidden w-64 shrink-0 space-y-4 lg:block">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <ProductGridSkeleton count={12} />
        </div>
      </div>
    </div>
  );
}
