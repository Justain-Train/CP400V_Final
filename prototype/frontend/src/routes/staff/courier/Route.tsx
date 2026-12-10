// Pickup and drop-off as two stops joined by a hairline, the same language as the tracking path.
import { cn } from "../../../lib/cn";

export function Route({ pickup, dropoff, className }: { pickup: string; dropoff: string; className?: string }) {
  return (
    <dl className={cn("flex min-w-0 flex-col", className)}>
      <div>
        <dt className="flex items-center gap-3 text-sm text-grey-600">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-pill border border-ink bg-surface" />
          Pick up
        </dt>
        <dd className="ml-[0.3125rem] border-l border-grey-400 pb-3 pl-4 text-base break-words">{pickup}</dd>
      </div>
      <div>
        <dt className="flex items-center gap-3 text-sm text-grey-600">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-pill bg-ink" />
          Drop off
        </dt>
        <dd className="pl-[1.375rem] text-base break-words">{dropoff}</dd>
      </div>
    </dl>
  );
}
