// Order status vocabulary shared by every role. Words always accompany the capsule and icons.
import type { OrderEvent, OrderStatus } from "./api";

/** The six stops of the path, in order */
export const PATH_STOPS = ["placed", "accepted", "preparing", "ready_for_pickup", "picked_up", "delivered"] as const;
export type PathStop = (typeof PATH_STOPS)[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: "Placed",
  accepted: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready",
  picked_up: "On the way",
  delivered: "Delivered",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** Longer label for boards and tables where "Ready" alone is ambiguous */
export const STATUS_LABEL_LONG: Record<OrderStatus, string> = {
  ...STATUS_LABEL,
  ready_for_pickup: "Ready for pickup",
  picked_up: "Picked up",
};

export function isStopped(status: OrderStatus): boolean {
  return status === "rejected" || status === "cancelled";
}

export function isFinished(status: OrderStatus): boolean {
  return status === "delivered" || isStopped(status);
}

/** Index on the six-stop path. Rejected/cancelled stay where the order was when it stopped (always "placed"). */
export function stopIndex(status: OrderStatus): number {
  const i = (PATH_STOPS as readonly string[]).indexOf(status);
  return i === -1 ? 0 : i;
}

/** First time the order reached each status, from its event history */
export function reachedAt(events: OrderEvent[]): Partial<Record<OrderStatus, string>> {
  const out: Partial<Record<OrderStatus, string>> = {};
  for (const e of events) if (!out[e.to_status]) out[e.to_status] = e.created_at;
  return out;
}

/** The plain-text reason for a stopped order (BRIEF 5; DECISIONS 2: derived from the status and who made the move) */
export function stoppedReason(status: OrderStatus, events: OrderEvent[], viewerRole?: string): string | null {
  if (!isStopped(status)) return null;
  const ev = [...events].reverse().find((e) => e.to_status === status);
  if (status === "rejected") return "Rejected by the restaurant";
  if (ev?.actor.role === "customer") return viewerRole === "customer" ? "Cancelled by you" : "Cancelled by the customer";
  return "Cancelled";
}
