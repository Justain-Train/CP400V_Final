// Courier: my deliveries (FR5, FR7). Active claimed orders first, each with its one next step: Picked up (only
// once the restaurant marked it ready; before that the row says it is waiting for the restaurant), then
// Delivered. Finished deliveries are listed below.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button, ButtonLink } from "../../../components/Button";
import { Capsule } from "../../../components/Capsule";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { StatusLabel } from "../../../components/StatusLabel";
import { useToast } from "../../../components/Toast";
import { api, isApiError, type Order, type OrderStatus } from "../../../lib/api";
import { formatDateTime, formatMoney, formatTimeRange, shortOrderId } from "../../../lib/format";
import { useOrders } from "../../../lib/polling";
import { usePageTitle } from "../../../lib/usePageTitle";
import { focusOrderRow, useAnnouncer } from "../components/announce";
import { ListSkeleton, LoadFailed, RefreshNote, RestaurantSwatch, actionError, itemsCountLabel } from "../components/parts";
import { Route } from "./Route";

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string; busy: string; done: string }>> = {
  ready_for_pickup: { to: "picked_up", label: "Mark picked up", busy: "Saving…", done: "picked up. Next: deliver it" },
  picked_up: { to: "delivered", label: "Mark delivered", busy: "Saving…", done: "delivered. Nice work" },
};

export function CourierDeliveries() {
  usePageTitle("My deliveries");
  const { toast } = useToast();
  const { data, error, loading, refresh, setData } = useOrders({ kind: "courier-mine" });
  const { announce, region } = useAnnouncer();
  const [busyId, setBusyId] = useState<string | null>(null);
  const focusAfter = useRef<string | null>(null);

  const all = data ?? [];
  const active = all.filter((o) => o.status !== "delivered").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const done = all.filter((o) => o.status === "delivered").sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  useEffect(() => {
    if (focusAfter.current && focusOrderRow(focusAfter.current)) focusAfter.current = null;
  }, [data]);

  async function move(order: Order, next: NonNullable<(typeof NEXT)[OrderStatus]>) {
    setBusyId(order.id);
    try {
      const updated = await api.setStatus(order.id, next.to);
      focusAfter.current = order.id;
      setData((prev) => (prev ?? []).map((o) => (o.id === updated.id ? updated : o)));
      announce(`Order ${shortOrderId(order.id)} ${next.done}.`);
      if (next.to === "delivered") toast(`Order ${shortOrderId(order.id)} delivered.`, { tone: "success" });
    } catch (e) {
      toast(actionError(e, "That didn't go through. Try again."), { tone: "error" });
      if (isApiError(e) && e.status === 409) void refresh();
    } finally {
      setBusyId(null);
    }
  }

  let body;
  if (loading && !data) {
    body = <ListSkeleton label="Loading your deliveries" />;
  } else if (!data) {
    body = <LoadFailed what="your deliveries" onRetry={() => void refresh()} />;
  } else {
    body = (
      <div className="flex flex-col gap-14">
        <section aria-labelledby="mine-active">
          <h2 id="mine-active" className="flex min-h-12 items-center gap-3 border-b border-ink pb-3 text-xl font-medium">
            In progress
            <span className="font-mono text-base font-normal text-grey-600">
              <span className="sr-only">(</span>
              {active.length}
              <span className="sr-only">)</span>
            </span>
          </h2>
          {active.length === 0 ? (
            <EmptyState
              as="h3"
              className="mt-6"
              title="No deliveries in progress"
              action={<ButtonLink to="/courier">See available deliveries</ButtonLink>}
            >
              Take a delivery from the available list and it shows up here.
            </EmptyState>
          ) : (
            <ol className="flex flex-col">
              {active.map((o) => (
                <ActiveRow
                  key={o.id}
                  order={o}
                  busy={busyId === o.id}
                  disabled={busyId !== null}
                  onNext={(n) => void move(o, n)}
                />
              ))}
            </ol>
          )}
        </section>

        {done.length > 0 && (
          <section aria-labelledby="mine-done">
            <h2 id="mine-done" className="flex min-h-12 items-center gap-3 border-b border-ink pb-3 text-xl font-medium">
              Completed
              <span className="font-mono text-base font-normal text-grey-600">
                <span className="sr-only">(</span>
                {done.length}
                <span className="sr-only">)</span>
              </span>
            </h2>
            <ol className="flex flex-col">
              {done.map((o) => (
                <li key={o.id} className="border-b border-hairline">
                  <div className="flex min-h-16 flex-wrap items-center gap-x-6 gap-y-2 py-3">
                    <span className="flex min-w-0 flex-1 items-center gap-2 text-base">
                      <RestaurantSwatch colour={o.restaurant.accent_colour} />
                      <span className="break-words">{o.restaurant.name}</span>
                      <span className="font-mono text-sm text-grey-600">
                        <span className="sr-only">order </span>
                        {shortOrderId(o.id)}
                      </span>
                    </span>
                    <span className="min-w-0 text-sm break-words text-grey-600">to {o.delivery_address}</span>
                    <time dateTime={o.updated_at} className="text-sm text-grey-600">
                      <span className="sr-only">Delivered </span>
                      {formatDateTime(o.updated_at)}
                    </time>
                    <StatusLabel status={o.status} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-16">
      <PageHeader
        title="My deliveries"
        lead={
          <>
            The orders you took. Mark each one picked up at the restaurant, then delivered at the door. Need more?{" "}
            <Link to="/courier" className="text-ink underline">See available deliveries</Link>.
          </>
        }
      />
      {region}
      <RefreshNote error={error} hasData={Boolean(data)} />
      {body}
    </div>
  );
}

function ActiveRow({
  order,
  busy,
  disabled,
  onNext,
}: {
  order: Order;
  busy: boolean;
  disabled: boolean;
  onNext: (next: NonNullable<(typeof NEXT)[OrderStatus]>) => void;
}) {
  const next = NEXT[order.status];
  const short = shortOrderId(order.id);
  const titleId = `mine-${order.id}`;
  return (
    <li data-flip-id={order.id} className="border-b border-hairline">
      <article
        data-row-focus
        tabIndex={-1}
        aria-labelledby={titleId}
        className="grid gap-x-8 gap-y-4 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center lg:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)_auto_minmax(11rem,auto)]"
      >
        <div className="flex min-w-0 flex-col gap-2">
          <h3 id={titleId} className="flex items-center gap-2 text-lead font-medium break-words">
            <RestaurantSwatch colour={order.restaurant.accent_colour} />
            {order.restaurant.name}
          </h3>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-grey-600">
            <Capsule size="xs" />
            <span className="font-mono">
              <span className="sr-only">Order </span>
              {short}
            </span>
            <span>for {order.customer.display_name}</span>
          </p>
          <p className="text-sm text-grey-600">
            Due{" "}
            <span className="font-mono text-ink">{formatTimeRange(order.eta_earliest, order.eta_latest)}</span>
          </p>
        </div>
        <Route pickup={order.restaurant.address} dropoff={order.delivery_address} className="md:col-start-1 lg:col-start-2" />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:col-start-2 md:row-start-1 md:flex-col md:items-end lg:col-start-3">
          <span className="text-base">{itemsCountLabel(order)}</span>
          <span className="flex gap-2">
            <span className="text-sm text-grey-600">Fee</span>
            <span className="font-mono text-base">{formatMoney(order.delivery_fee_cents)}</span>
          </span>
          <StatusLabel status={order.status} />
        </div>
        <div className="flex md:col-start-2 md:row-start-2 md:justify-end lg:col-start-4 lg:row-start-1">
          {next ? (
            <Button className="w-full md:w-auto" onClick={() => onNext(next)} busy={busy} busyLabel={next.busy} disabled={disabled}>
              {next.label}
              <span className="sr-only"> order {short}</span>
            </Button>
          ) : (
            <p className="max-w-[16rem] text-sm text-grey-700 md:text-right">
              Waiting for the restaurant. You can pick it up once it's marked ready.
            </p>
          )}
        </div>
      </article>
    </li>
  );
}
