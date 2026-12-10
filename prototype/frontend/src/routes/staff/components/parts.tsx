// Small pieces shared by the restaurant, courier and admin screens (staff only; shared app components live in
// src/components).
import { Button } from "../../../components/Button";
import { ErrorState } from "../../../components/EmptyState";
import { RowSkeleton } from "../../../components/Skeleton";
import { IconAlert } from "../../../components/icons";
import type { Order } from "../../../lib/api";
import { isApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import { plural } from "../../../lib/format";

/** The restaurant's solid colour block (decorative; the name always sits beside it) */
export function RestaurantSwatch({ colour, className }: { colour: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-3 shrink-0 rounded-[0.25rem] border border-ink/10", className)}
      style={{ backgroundColor: colour }}
    />
  );
}

export function itemCount(order: Pick<Order, "items">): number {
  return order.items.reduce((n, l) => n + l.quantity, 0);
}

/** "2 × Dan dan noodles, 1 × Bok choy, +2 more" */
export function itemsSummary(order: Pick<Order, "items">, max = 3): string {
  const shown = order.items.slice(0, max).map((l) => `${l.quantity} × ${l.name}`);
  const rest = order.items.length - shown.length;
  return rest > 0 ? `${shown.join(", ")}, +${rest} more` : shown.join(", ");
}

export function itemsCountLabel(order: Pick<Order, "items">): string {
  return plural(itemCount(order), "item");
}

/** Plain message for a failed action */
export function actionError(e: unknown, fallback: string): string {
  if (isApiError(e)) {
    if (e.status === 0) return e.message;
    if (e.status === 409) return "This order changed in the meantime. The list is up to date now.";
    if (e.status === 403) return "You can't change this order.";
  }
  return fallback;
}

/** Loading placeholder that holds the row layout; the region carries aria-busy and a name */
export function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div aria-busy="true" aria-label={label} role="region">
      {Array.from({ length: rows }, (_, i) => (
        <RowSkeleton key={i} />
      ))}
    </div>
  );
}

/** First load failed and there is nothing to show */
export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <ErrorState title={`We couldn't load ${what}`} action={<Button variant="secondary" onClick={onRetry}>Try again</Button>}>
      Check your connection. Hatch keeps trying in the background.
    </ErrorState>
  );
}

/** A refresh failed but older data is still on screen. Fixed-height slot so nothing jumps when it appears. */
export function RefreshNote({ error, hasData }: { error: unknown; hasData: boolean }) {
  const show = Boolean(error) && hasData;
  return (
    <p role="status" className="flex min-h-6 items-center gap-2 text-sm text-grey-600">
      {show && (
        <>
          <IconAlert size={16} className="text-danger" />
          Couldn't refresh. Showing the last update; retrying in a few seconds.
        </>
      )}
    </p>
  );
}
