// Static skeleton blocks that hold the final layout (no shimmer loop: nothing decorative keeps moving).
// Put aria-busy="true" on the region that is loading and give it an accessible name.
import { cn } from "../lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block rounded-lg bg-grey-200", className)} />;
}

/** Same outer size as RestaurantCard */
export function RestaurantCardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-card border border-hairline bg-surface">
      <div className="h-36 bg-grey-200" />
      <div className="p-5">
        <Skeleton className="h-7 w-3/5" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Skeleton className="h-5" />
          <Skeleton className="h-5" />
          <Skeleton className="h-5" />
        </div>
      </div>
    </div>
  );
}

/** One hairline row for boards and tables (min 72px, like a real row) */
export function RowSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-18 items-center gap-4 border-b border-hairline py-4">
      <Skeleton className="h-2.5 w-6 rounded-pill" />
      <Skeleton className="h-5 w-1/4" />
      <Skeleton className="h-5 w-1/5" />
      <Skeleton className="ml-auto h-11 w-36 rounded-pill" />
    </div>
  );
}
