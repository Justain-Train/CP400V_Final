// Courier: available deliveries (FR5). Unassigned orders the restaurant has accepted, oldest first. "Take this
// delivery" claims one; a 409 means another courier was first, which is a friendly toast plus a refresh. A taken
// order fades out of this list and is waiting in My deliveries.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button, ButtonLink } from "../../../components/Button";
import { Capsule } from "../../../components/Capsule";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { StatusLabel } from "../../../components/StatusLabel";
import { useToast } from "../../../components/Toast";
import { api, isApiError, type Order } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import { formatDateTime, formatMoney, shortOrderId } from "../../../lib/format";
import { useOrders } from "../../../lib/polling";
import { usePageTitle } from "../../../lib/usePageTitle";
import { focusOrderRow, useAnnouncer } from "../components/announce";
import { ListSkeleton, LoadFailed, RefreshNote, RestaurantSwatch, actionError, itemsCountLabel } from "../components/parts";
import { Route } from "./Route";

const LEAVE_MS = 150; // exits are faster than entrances (DIRECTION)

export function CourierAvailable() {
  usePageTitle("Available deliveries");
  const { toast } = useToast();
  const { data, error, loading, refresh, setData } = useOrders({ kind: "courier-available" });
  const { announce, region } = useAnnouncer();
  const [busyId, setBusyId] = useState<string | null>(null);
  // Rows on their way out (a Set so a second take during the first exit does not cancel it)
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const focusNext = useRef<string | null | undefined>(undefined);

  const orders = [...(data ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));

  // After a row leaves, focus the row that took its place (or the page heading when the list is empty)
  useEffect(() => {
    if (focusNext.current === undefined) return;
    const id = focusNext.current;
    focusNext.current = undefined;
    if (id && focusOrderRow(id)) return;
    document.querySelector<HTMLElement>("#main h1")?.focus({ preventScroll: true });
  }, [data]);

  async function take(order: Order) {
    const short = shortOrderId(order.id);
    setBusyId(order.id);
    try {
      await api.claim(order.id);
      const i = orders.findIndex((o) => o.id === order.id);
      const neighbour = orders[i + 1] ?? orders[i - 1] ?? null;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setLeaving((s) => new Set(s).add(order.id));
      window.setTimeout(
        () => {
          focusNext.current = neighbour?.id ?? null;
          setData((prev) => (prev ?? []).filter((o) => o.id !== order.id));
          setLeaving((s) => {
            const n = new Set(s);
            n.delete(order.id);
            return n;
          });
        },
        reduce ? 0 : LEAVE_MS,
      );
      toast(`Delivery ${short} is yours. Find it in My deliveries.`, { tone: "success" });
      announce(`Delivery ${short} taken.`);
    } catch (e) {
      if (isApiError(e) && e.status === 409) {
        toast("Another courier took that one first. The list is up to date now.");
        void refresh();
      } else {
        toast(actionError(e, "That didn't go through. Try again."), { tone: "error" });
      }
    } finally {
      setBusyId(null);
    }
  }

  let body;
  if (loading && !data) {
    body = <ListSkeleton label="Loading available deliveries" />;
  } else if (!data) {
    body = <LoadFailed what="available deliveries" onRetry={() => void refresh()} />;
  } else if (orders.length === 0) {
    body = (
      <EmptyState
        title="Nothing to deliver right now"
        action={
          <ButtonLink to="/courier/deliveries" variant="secondary">
            Go to My deliveries
          </ButtonLink>
        }
      >
        Orders appear here as soon as a restaurant accepts them. This page refreshes on its own.
      </EmptyState>
    );
  } else {
    body = (
      <ol className="flex flex-col border-t border-ink" aria-label="Available deliveries, oldest first">
        {orders.map((o) => (
          <li
            key={o.id}
            data-flip-id={o.id}
            className={cn(
              "border-b border-hairline transition-[opacity,translate] duration-150 ease-enter",
              leaving.has(o.id) && "translate-x-4 opacity-0 motion-reduce:translate-x-0",
            )}
          >
            <article
              data-row-focus
              tabIndex={-1}
              aria-labelledby={`avail-${o.id}`}
              className="grid gap-x-8 gap-y-4 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center lg:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)_auto_auto]"
            >
              <div className="flex min-w-0 flex-col gap-2">
                <h2 id={`avail-${o.id}`} className="flex items-center gap-2 text-lead font-medium break-words">
                  <RestaurantSwatch colour={o.restaurant.accent_colour} />
                  {o.restaurant.name}
                </h2>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-grey-600">
                  <Capsule size="xs" />
                  <span className="font-mono">
                    <span className="sr-only">Order </span>
                    {shortOrderId(o.id)}
                  </span>
                  <time dateTime={o.created_at}>
                    <span className="sr-only">Placed </span>
                    {formatDateTime(o.created_at)}
                  </time>
                </p>
              </div>
              <Route pickup={o.restaurant.address} dropoff={o.delivery_address} className="md:col-start-1 lg:col-start-2" />
              <dl className="flex flex-wrap items-center gap-x-4 gap-y-2 md:col-start-2 md:row-start-1 md:flex-col md:items-end lg:col-start-3">
                <div className="flex gap-2">
                  <dt className="sr-only">Items</dt>
                  <dd className="text-base">{itemsCountLabel(o)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-sm text-grey-600">Fee</dt>
                  <dd className="font-mono text-base">{formatMoney(o.delivery_fee_cents)}</dd>
                </div>
                <div>
                  <dt className="sr-only">Kitchen status</dt>
                  <dd>
                    <StatusLabel status={o.status} />
                  </dd>
                </div>
              </dl>
              <div className="flex md:col-start-2 md:row-start-2 md:justify-end lg:col-start-4 lg:row-start-1">
                <Button
                  className="w-full md:w-auto"
                  onClick={() => void take(o)}
                  busy={busyId === o.id}
                  busyLabel="Taking…"
                  disabled={(busyId !== null && busyId !== o.id) || leaving.has(o.id)}
                >
                  Take this delivery
                  <span className="sr-only"> from {o.restaurant.name}</span>
                </Button>
              </div>
            </article>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-16">
      <PageHeader
        title="Available deliveries"
        lead={
          <>
            Orders restaurants have accepted, oldest first. Take one and it moves to{" "}
            <Link to="/courier/deliveries" className="text-ink underline">My deliveries</Link>.
          </>
        }
      />
      {region}
      <RefreshNote error={error} hasData={Boolean(data)} />
      {body}
    </div>
  );
}
