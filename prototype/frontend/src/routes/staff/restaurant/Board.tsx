// Restaurant: incoming-orders board grouped by status (FR4, FR7). Each row shows exactly one next-step primary
// (Accept, Start preparing, Mark ready). Reject is outlined in red, sits in the row's left column far from Accept,
// and asks for confirmation. Polling is silent; a row that changes group glides to its new place (useFlip).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../../components/Button";
import { Capsule } from "../../../components/Capsule";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { StatusLabel } from "../../../components/StatusLabel";
import { useToast } from "../../../components/Toast";
import { api, isApiError, type Order, type OrderStatus } from "../../../lib/api";
import { useUser } from "../../../lib/auth";
import { cn } from "../../../lib/cn";
import { formatDateTime, formatMoney, plural, shortOrderId } from "../../../lib/format";
import { useOrders } from "../../../lib/polling";
import { isStopped } from "../../../lib/status";
import { usePageTitle } from "../../../lib/usePageTitle";
import { focusOrderRow, useAnnouncer } from "../components/announce";
import { ListSkeleton, LoadFailed, RefreshNote, actionError, itemsCountLabel, itemsSummary } from "../components/parts";
import { useFlip } from "../components/useFlip";

type GroupKey = "new" | "accepted" | "preparing" | "ready" | "done";

const ACTIVE_GROUPS: { key: Exclude<GroupKey, "done">; title: string; empty: string }[] = [
  { key: "new", title: "New", empty: "No new orders." },
  { key: "accepted", title: "Accepted", empty: "Nothing accepted and waiting to start." },
  { key: "preparing", title: "Preparing", empty: "Nothing on the stove." },
  { key: "ready", title: "Ready for pickup", empty: "Nothing waiting for a courier." },
];

const DONE_LIMIT = 10;

function groupOf(status: OrderStatus): GroupKey {
  switch (status) {
    case "placed":
      return "new";
    case "accepted":
      return "accepted";
    case "preparing":
      return "preparing";
    case "ready_for_pickup":
      return "ready";
    default:
      return "done";
  }
}

/** The one forward move the restaurant can make from each status */
const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string; busy: string; done: string }>> = {
  placed: { to: "accepted", label: "Accept", busy: "Accepting…", done: "accepted. It's in Accepted" },
  accepted: { to: "preparing", label: "Start preparing", busy: "Starting…", done: "is now being prepared" },
  preparing: { to: "ready_for_pickup", label: "Mark ready", busy: "Marking…", done: "is ready for pickup" },
};

const byOldest = (a: Order, b: Order) => a.created_at.localeCompare(b.created_at);
const byNewest = (a: Order, b: Order) => b.updated_at.localeCompare(a.updated_at);

export function RestaurantBoard() {
  usePageTitle("Incoming orders");
  const user = useUser();
  const { toast } = useToast();
  const { data, error, loading, refresh, setData } = useOrders({ kind: "restaurant" });
  const { announce, region } = useAnnouncer();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const focusAfter = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  useFlip(boardRef, data);

  const groups = useMemo(() => {
    const g: Record<GroupKey, Order[]> = { new: [], accepted: [], preparing: [], ready: [], done: [] };
    for (const o of data ?? []) g[groupOf(o.status)].push(o);
    for (const k of ["new", "accepted", "preparing", "ready"] as const) g[k].sort(byOldest);
    g.done.sort(byNewest);
    g.done = g.done.slice(0, DONE_LIMIT);
    return g;
  }, [data]);

  // Announce orders that arrive while the board is open (not the ones already there on first load)
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    if (seen.current === null) {
      seen.current = new Set(data.map((o) => o.id));
      return;
    }
    const fresh = data.filter((o) => !seen.current!.has(o.id) && o.status === "placed");
    for (const o of data) seen.current.add(o.id);
    if (fresh.length === 1) {
      const o = fresh[0];
      announce(`New order ${shortOrderId(o.id)}: ${itemsCountLabel(o)}, ${formatMoney(o.total_cents)}.`);
    } else if (fresh.length > 1) {
      announce(`${fresh.length} new orders.`);
    }
  }, [data, announce]);

  // After the user moved an order, focus follows the row to its new group
  useEffect(() => {
    if (focusAfter.current && focusOrderRow(focusAfter.current)) focusAfter.current = null;
  }, [data]);

  async function move(order: Order, to: OrderStatus, doneText: string) {
    setBusyId(order.id);
    try {
      const updated = await api.setStatus(order.id, to);
      setConfirmId(null);
      focusAfter.current = order.id;
      setData((prev) => (prev ?? []).map((o) => (o.id === updated.id ? updated : o)));
      announce(`Order ${shortOrderId(order.id)} ${doneText}.`);
    } catch (e) {
      toast(actionError(e, "That didn't go through. Try again."), { tone: "error" });
      if (isApiError(e) && e.status === 409) void refresh();
    } finally {
      setBusyId(null);
    }
  }

  const orders = data ?? [];
  const activeCount = orders.length - orders.filter((o) => groupOf(o.status) === "done").length;
  const restaurantName = orders[0]?.restaurant.name ?? user.display_name;

  let body;
  if (loading && !data) {
    body = <ListSkeleton label="Loading incoming orders" rows={4} />;
  } else if (!data) {
    body = <LoadFailed what="your orders" onRetry={() => void refresh()} />;
  } else {
    body = (
      <div ref={boardRef} className="flex flex-col gap-12">
        {activeCount === 0 ? (
          <EmptyState title={orders.length === 0 ? "No orders yet" : "No orders waiting"}>
            New orders show up here within a few seconds of being placed. Keep this page open; it refreshes on its
            own.
          </EmptyState>
        ) : (
          ACTIVE_GROUPS.map((g) => (
            <section key={g.key} aria-labelledby={`group-${g.key}`}>
              <GroupHeading id={`group-${g.key}`} title={g.title} count={groups[g.key].length} />
              {groups[g.key].length === 0 ? (
                <p className="flex min-h-14 items-center border-b border-hairline text-base text-grey-600">{g.empty}</p>
              ) : (
                <ol className="flex flex-col">
                  {groups[g.key].map((o) => (
                    <BoardRow
                      key={o.id}
                      order={o}
                      group={g.key}
                      busy={busyId === o.id}
                      anyBusy={busyId !== null}
                      confirming={confirmId === o.id}
                      onAdvance={(next) => void move(o, next.to, next.done)}
                      onAskReject={() => setConfirmId(o.id)}
                      onCancelReject={() => setConfirmId(null)}
                      onReject={() => void move(o, "rejected", "rejected. The customer has been told")}
                    />
                  ))}
                </ol>
              )}
            </section>
          ))
        )}

        {groups.done.length > 0 && (
          <section aria-labelledby="group-done">
            <details className="group/done">
              <summary
                id="group-done"
                className="flex min-h-12 cursor-pointer list-none items-center gap-3 border-b border-ink pb-3 text-xl font-medium [&::-webkit-details-marker]:hidden"
              >
                <span
                  aria-hidden="true"
                  className="inline-block size-0 border-y-[6px] border-l-[8px] border-y-transparent border-l-ink transition-[rotate] duration-200 ease-enter group-open/done:rotate-90 motion-reduce:transition-none"
                />
                Recently done
                <span className="font-mono text-base font-normal text-grey-600">{groups.done.length}</span>
                <span className="hidden text-base font-normal text-grey-600 sm:inline">Picked up, delivered, rejected or cancelled</span>
              </summary>
              <ol className="flex flex-col">
                {groups.done.map((o) => (
                  <BoardRow key={o.id} order={o} group="done" busy={false} anyBusy={false} confirming={false} />
                ))}
              </ol>
            </details>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-16">
      <PageHeader
        title="Incoming orders"
        lead={
          <>
            {restaurantName}. New orders appear here on their own. Accept or reject each one, then move it along.
          </>
        }
      />
      {region}
      <RefreshNote error={error} hasData={Boolean(data)} />
      {body}
    </div>
  );
}

function GroupHeading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <h2 id={id} className="flex min-h-12 items-center gap-3 border-b border-ink pb-3 text-xl font-medium">
      {title}
      <span className="font-mono text-base font-normal text-grey-600">
        <span className="sr-only">(</span>
        {count}
        <span className="sr-only"> {count === 1 ? "order" : "orders"})</span>
      </span>
    </h2>
  );
}

interface BoardRowProps {
  order: Order;
  group: GroupKey;
  busy: boolean;
  anyBusy: boolean;
  confirming: boolean;
  onAdvance?: (next: NonNullable<(typeof NEXT)[OrderStatus]>) => void;
  onAskReject?: () => void;
  onCancelReject?: () => void;
  onReject?: () => void;
}

function BoardRow({ order, group, busy, anyBusy, confirming, onAdvance, onAskReject, onCancelReject, onReject }: BoardRowProps) {
  const next = NEXT[order.status];
  const short = shortOrderId(order.id);
  const titleId = `order-${order.id}`;
  const canReject = order.status === "placed" && Boolean(onReject);
  const keepRef = useRef<HTMLButtonElement>(null);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Confirm step: focus lands on the safe choice; closing it returns focus to Reject
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (wasConfirming.current) rejectRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const onConfirmKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancelReject?.();
    }
  };

  return (
    <li data-flip-id={order.id} data-flip-group={group} className="relative border-b border-hairline bg-canvas">
      <article
        data-row-focus
        tabIndex={-1}
        aria-labelledby={titleId}
        className="grid gap-x-8 gap-y-4 py-5 md:grid-cols-[minmax(8rem,10rem)_minmax(0,1fr)_auto] md:items-start lg:grid-cols-[minmax(8rem,10rem)_minmax(0,1fr)_7rem_minmax(11rem,auto)]"
      >
        {/* Which order, when */}
        <div className="flex items-center gap-3 md:flex-col md:items-start md:gap-2">
          <Capsule size="xs" tone={isStopped(order.status) ? "stopped" : "live"} />
          <h3 id={titleId} className="font-mono text-base font-medium">
            <span className="sr-only">Order </span>
            {short}
          </h3>
          <time dateTime={order.created_at} className="text-sm text-grey-600">
            <span className="sr-only">Placed </span>
            {formatDateTime(order.created_at)}
          </time>
        </div>

        {/* What, for whom; Reject lives here, far from the primary */}
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-base break-words text-ink">{itemsSummary(order, 6)}</p>
          <p className="text-sm text-grey-600">
            {itemsCountLabel(order)} · for {order.customer.display_name}
          </p>
          {order.note && (
            <p className="max-w-[60ch] text-sm break-words text-grey-700">
              <span className="font-medium text-ink">Note:</span> {order.note}
            </p>
          )}
          {canReject && !confirming && (
            <div className="mt-2">
              <Button ref={rejectRef} variant="destructive" onClick={onAskReject} disabled={anyBusy}>
                Reject
                <span className="sr-only"> order {short}</span>
              </Button>
            </div>
          )}
          {canReject && confirming && (
            <div
              role="group"
              aria-labelledby={`${titleId}-confirm`}
              onKeyDown={onConfirmKey}
              className="mt-2 flex max-w-[34rem] flex-col gap-3 rounded-card border border-danger bg-danger-tint p-4"
            >
              <p id={`${titleId}-confirm`} className="text-base text-ink">
                Reject order {short}? The customer will see that the restaurant rejected it. This can't be undone.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button ref={keepRef} variant="secondary" onClick={onCancelReject} disabled={busy}>
                  Keep order
                </Button>
                <Button variant="destructive" className="bg-surface" onClick={onReject} busy={busy} busyLabel="Rejecting…">
                  Yes, reject
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Total and status */}
        <div className="flex flex-wrap items-center gap-3 md:col-start-3 md:row-start-1 md:flex-col md:items-end lg:col-start-3">
          <span className="font-mono text-base">
            <span className="sr-only">Total </span>
            {formatMoney(order.total_cents)}
          </span>
          <StatusLabel status={order.status} />
        </div>

        {/* The one next step */}
        <div
          className={cn(
            "flex md:col-start-3 md:justify-end lg:col-start-4 lg:row-start-1",
            group === "done" && "hidden lg:flex",
          )}
        >
          {next && onAdvance ? (
            <Button
              className="w-full md:w-auto"
              onClick={() => onAdvance(next)}
              busy={busy && !confirming}
              busyLabel={next.busy}
              disabled={anyBusy || confirming}
            >
              {next.label}
              <span className="sr-only"> order {short}</span>
            </Button>
          ) : order.status === "ready_for_pickup" ? (
            <p className="text-sm text-grey-700 md:text-right">
              {order.courier ? `${order.courier.display_name} is coming to collect it.` : "Waiting for a courier."}
            </p>
          ) : (
            <p className="text-sm text-grey-600 md:text-right">{doneLine(order)}</p>
          )}
        </div>
      </article>
    </li>
  );
}

function doneLine(order: Order): string {
  switch (order.status) {
    case "picked_up":
      return order.courier ? `With ${order.courier.display_name}` : "With the courier";
    case "delivered":
      return "Delivered to the customer";
    case "rejected":
      return "You rejected this order";
    case "cancelled":
      return "Cancelled by the customer";
    default:
      return plural(order.items.length, "line");
  }
}
