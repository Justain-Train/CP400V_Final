// Order tracking, the capsule screen (FR6; sketch .impeccable/mocks/decision/model-pick.html). Route :orderId.
// Any signed-in role may open it; the backend answers 403 for someone else's order and 404 for no such order.
// First viewport: plain-words display headline, a quiet restaurant / items / arrival line, the hairline path
// with the capsule at the current stop and six timestamped stops. Below: courier, address, items and totals,
// the full history, and Cancel (destructive, set apart) only while the order is still "placed".
// Polling is silent (useOrder keeps old data on screen); only a real status change animates: the capsule
// slides (StatusPath) and the headline fades in, and the change is announced politely.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Button, ButtonLink } from "../../components/Button";
import { ErrorState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { Skeleton } from "../../components/Skeleton";
import { StatusLabel } from "../../components/StatusLabel";
import { StatusPath } from "../../components/StatusPath";
import { TopBarAction } from "../../components/TopBar";
import { useToast } from "../../components/Toast";
import { api, isApiError, type Order, type Role } from "../../lib/api";
import { homeFor, useUser } from "../../lib/auth";
import { formatDateTime, formatMoney, formatTime, formatTimeRange, plural, shortOrderId } from "../../lib/format";
import { useOrder } from "../../lib/polling";
import { STATUS_LABEL, STATUS_LABEL_LONG, isFinished, isStopped, stoppedReason } from "../../lib/status";
import { usePageTitle } from "../../lib/usePageTitle";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { firstName, trackingHeadline } from "./components/headline";
import { reveal } from "./components/motion";

export function Tracking() {
  const { orderId = "" } = useParams();
  const user = useUser();
  const { data: order, loading, error, forbidden, notFound, refresh, setData } = useOrder(orderId);

  usePageTitle(order ? `Order ${shortOrderId(order.id)}: ${STATUS_LABEL[order.status]}` : "Your order");

  if (!order) {
    if (loading) return <TrackingSkeleton />;
    const back = user.role === "customer" ? "/orders" : homeFor(user.role);
    const backLabel = user.role === "customer" ? "Go to my orders" : "Go back";
    if (forbidden || notFound) {
      return (
        <div className="flex flex-col gap-10">
          <PageHeader title={forbidden ? "This order isn't yours to see." : "We can't find that order."} />
          <ErrorState
            title={forbidden ? "This order belongs to someone else" : "Order not found"}
            action={<ButtonLink to={back}>{backLabel}</ButtonLink>}
          >
            {forbidden
              ? "Orders are only shown to the customer who placed them, the restaurant making them and the courier delivering them."
              : "The link may be old or mistyped."}
          </ErrorState>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-10">
        <PageHeader title="Your order didn't load." />
        <ErrorState title="Couldn't load this order" action={<Button onClick={() => void refresh()}>Try again</Button>}>
          {isApiError(error) ? error.message : "Something went wrong."}
        </ErrorState>
      </div>
    );
  }

  return <TrackingView order={order} viewer={{ role: user.role, id: user.id }} stale={Boolean(error)} onOrder={setData} refresh={refresh} />;
}

function OrderPill({ id }: { id: string }) {
  return (
    <TopBarAction>
      <span className="inline-flex min-h-11 items-center rounded-pill border border-ink px-5 text-base font-medium whitespace-nowrap text-ink">
        Order <span className="ml-1.5 font-mono">{shortOrderId(id)}</span>
      </span>
    </TopBarAction>
  );
}

function TrackingView({
  order,
  viewer,
  stale,
  onOrder,
  refresh,
}: {
  order: Order;
  viewer: { role: Role; id: number };
  stale: boolean;
  onOrder: (o: Order) => void;
  refresh: () => Promise<void>;
}) {
  const { toast } = useToast();
  const headRef = useRef<HTMLDivElement>(null);
  const prevStatus = useRef(order.status);
  const [announce, setAnnounce] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Only a real status change moves anything; same-status polls re-render nothing visible
  useEffect(() => {
    if (prevStatus.current === order.status) return;
    prevStatus.current = order.status;
    reveal(headRef.current);
    setAnnounce(`Status: ${STATUS_LABEL_LONG[order.status]}.`);
  }, [order.status]);

  const isOwner = viewer.role === "customer" && order.customer.id === viewer.id;
  const canCancel = isOwner && order.status === "placed";
  const stopped = isStopped(order.status);
  const count = order.items.reduce((n, l) => n + l.quantity, 0);
  const deliveredAt = order.status === "delivered" ? [...order.events].reverse().find((e) => e.to_status === "delivered")?.created_at : undefined;

  const cancel = async () => {
    setCancelling(true);
    try {
      onOrder(await api.cancelOrder(order.id));
      setConfirming(false);
      // The Cancel button is gone: land keyboard and screen-reader users on the new headline
      requestAnimationFrame(() => {
        const h = headRef.current?.querySelector<HTMLElement>("h1");
        if (!h) return;
        h.setAttribute("tabindex", "-1");
        h.focus();
      });
      toast("Order cancelled.", { tone: "success" });
    } catch (e) {
      setConfirming(false);
      if (isApiError(e) && e.status === 409) {
        toast("The restaurant already accepted this order, so it can't be cancelled now.", { tone: "error" });
      } else {
        toast(isApiError(e) ? `Couldn't cancel: ${e.message}` : "Couldn't cancel the order. Try again.", { tone: "error" });
      }
      void refresh();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="flex flex-col">
      <OrderPill id={order.id} />
      <p role="status" className="sr-only">
        {announce}
      </p>

      <div ref={headRef}>
        <PageHeader
          size="display"
          title={trackingHeadline(order, viewer.role, viewer.id)}
          lead={
            <>
              {order.restaurant.name} · {plural(count, "item")} ·{" "}
              {deliveredAt ? (
                <>
                  delivered <time dateTime={deliveredAt} className="font-mono">{formatTime(deliveredAt)}</time>
                </>
              ) : stopped ? (
                <>{stoppedReason(order.status, order.events, viewer.role)}</>
              ) : (
                <span className="whitespace-nowrap">
                  arrives <span className="font-mono">{formatTimeRange(order.eta_earliest, order.eta_latest)}</span>
                </span>
              )}
            </>
          }
        />
      </div>

      <StatusPath status={order.status} events={order.events} viewerRole={viewer.role} className="mt-8 md:mt-4" />

      <p className="mt-6 min-h-6 text-sm text-grey-600">
        {stale ? (
          <span className="text-danger">Can't refresh right now. Showing the last update; it will retry on its own.</span>
        ) : isFinished(order.status) ? (
          "This order is finished."
        ) : (
          "This page updates on its own every few seconds."
        )}
      </p>

      {/* Facts in hairline-separated columns */}
      <dl className="mt-10 grid grid-cols-1 border-t border-hairline sm:grid-cols-3 sm:divide-x sm:divide-hairline">
        <Fact label="Courier">
          {order.courier ? firstName(order.courier.display_name) : stopped ? "None" : "Not assigned yet"}
        </Fact>
        <Fact label={order.status === "delivered" ? "Delivered" : "Arrival"}>
          {deliveredAt ? (
            <time dateTime={deliveredAt} className="font-mono">{formatTime(deliveredAt)}</time>
          ) : stopped ? (
            "Not coming"
          ) : (
            <span className="font-mono">{formatTimeRange(order.eta_earliest, order.eta_latest)}</span>
          )}
        </Fact>
        <Fact label="Delivering to">{order.delivery_address}</Fact>
      </dl>

      <div className="mt-14 grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
        <section aria-labelledby="items-title" className="lg:col-span-7">
          <h2 id="items-title" className="text-xl font-medium">
            What you ordered
          </h2>
          <ul className="mt-4 border-t border-hairline">
            {order.items.map((l) => (
              <li key={l.menu_item_id} className="flex items-baseline gap-4 border-b border-hairline py-4 text-base">
                <span className="w-10 shrink-0 font-mono text-grey-600">{l.quantity}×</span>
                <span className="min-w-0 flex-1 break-words">{l.name}</span>
                <span className="shrink-0 font-mono">{formatMoney(l.line_total_cents)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 flex flex-col gap-1 text-base">
            <Total label="Subtotal" cents={order.subtotal_cents} />
            <Total label="Delivery fee" cents={order.delivery_fee_cents} />
            <Total label="HST (13%)" cents={order.tax_cents} />
            <div className="mt-2 flex items-baseline justify-between border-t border-hairline pt-3 text-lead font-medium">
              <dt>Total</dt>
              <dd className="font-mono">{formatMoney(order.total_cents)}</dd>
            </div>
          </dl>
          {order.note && (
            <div className="mt-8">
              <h3 className="text-sm font-medium text-grey-600">Note</h3>
              <p className="mt-1 max-w-[60ch] text-base break-words whitespace-pre-line">{order.note}</p>
            </div>
          )}
        </section>

        <section aria-labelledby="history-title" className="lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="history-title" className="text-xl font-medium">
              History
            </h2>
            <StatusLabel status={order.status} />
          </div>
          <ol className="mt-4 border-t border-hairline">
            {order.events.map((e, i) => (
              <li key={`${e.to_status}-${i}`} className="flex items-baseline gap-4 border-b border-hairline py-3 text-base">
                <time dateTime={e.created_at} className="w-28 shrink-0 font-mono text-sm text-grey-600">
                  {formatDateTime(e.created_at)}
                </time>
                <span className="min-w-0 flex-1">
                  {STATUS_LABEL_LONG[e.to_status]}
                  <span className="text-grey-600">
                    {" "}
                    · {e.actor.id === viewer.id ? "by you" : `by ${e.actor.role === "courier" ? firstName(e.actor.display_name) : e.actor.display_name}`}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-grey-600">
            Order <span className="font-mono">{shortOrderId(order.id)}</span> · placed {formatDateTime(order.created_at)}
          </p>

          {canCancel && (
            <div className="mt-12 rounded-panel border border-hairline p-6">
              <h3 className="text-base font-medium">Changed your mind?</h3>
              <p className="mt-1 text-base text-grey-600">You can cancel until the restaurant accepts the order.</p>
              <Button variant="destructive" className="mt-4" onClick={() => setConfirming(true)}>
                Cancel order
              </Button>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Cancel this order?"
        confirmLabel="Cancel order"
        cancelLabel="Keep my order"
        confirmVariant="destructive"
        busy={cancelling}
        busyLabel="Cancelling…"
        onClose={() => setConfirming(false)}
        onConfirm={() => void cancel()}
      >
        {order.restaurant.name} hasn't accepted it yet. Cancelling stops the order and it won't be made.
      </ConfirmDialog>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-hairline py-5 sm:border-b-0 sm:px-6 sm:first:pl-0">
      <dt className="text-sm text-grey-600">{label}</dt>
      <dd className="mt-1 text-lead break-words">{children}</dd>
    </div>
  );
}

function Total({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-grey-700">{label}</dt>
      <dd className="font-mono">{formatMoney(cents)}</dd>
    </div>
  );
}

/** Holds the first viewport's layout: headline, lead, path and stop row */
function TrackingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your order" className="flex flex-col">
      <h1 className="sr-only">Loading your order</h1>
      <Skeleton className="h-10 w-4/5 md:h-16" />
      <Skeleton className="mt-3 h-10 w-1/2 md:hidden" />
      <Skeleton className="mt-4 h-7 w-2/3 md:w-1/3" />
      <div className="mt-8 md:mt-4">
        <div className="hidden md:block">
          <div className="aspect-[5/1] w-full" />
          <div className="mt-6 grid grid-cols-6 gap-4 border-t border-hairline pt-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex flex-col items-center gap-2">
                <Skeleton className="size-5 rounded-pill" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-14" />
              </div>
            ))}
          </div>
        </div>
        <div className="md:hidden">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex h-14 items-center gap-3 pl-12">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="ml-auto h-4 w-14" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
