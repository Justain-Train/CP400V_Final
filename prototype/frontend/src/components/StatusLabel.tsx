// Small boxed status label: icon plus word, never colour alone.
import type { OrderStatus } from "../lib/api";
import { cn } from "../lib/cn";
import { STATUS_LABEL_LONG } from "../lib/status";
import { IconArrowRight, IconBag, IconCheck, IconClock, IconDoor, IconPot, IconSlash, IconX } from "./icons";

const ICON: Record<OrderStatus, typeof IconCheck> = {
  placed: IconClock,
  accepted: IconCheck,
  preparing: IconPot,
  ready_for_pickup: IconBag,
  picked_up: IconArrowRight,
  delivered: IconDoor,
  rejected: IconX,
  cancelled: IconSlash,
};

const TONE: Partial<Record<OrderStatus, string>> = {
  delivered: "border-success text-success",
  rejected: "border-danger text-danger",
  cancelled: "border-grey-400 text-grey-600",
};

export function StatusLabel({ status, className }: { status: OrderStatus; className?: string }) {
  const Icon = ICON[status];
  return (
    <span
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium whitespace-nowrap",
        TONE[status] ?? "border-grey-400 text-ink",
        className,
      )}
    >
      <Icon size={16} />
      {STATUS_LABEL_LONG[status]}
    </span>
  );
}
