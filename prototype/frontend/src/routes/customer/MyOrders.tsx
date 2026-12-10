// Customer: My orders (FR6). Active orders first, then past ones. Each row is one link to tracking with a
// small capsule marker (struck through when rejected or cancelled), the restaurant, what was ordered, when, the
// total and a boxed status label. Polls silently; rows never animate on refresh.
import { Link } from "react-router";
import { Button, ButtonLink } from "../../components/Button";
import { Capsule } from "../../components/Capsule";
import { EmptyState, ErrorState } from "../../components/EmptyState";
import { IconArrowRight } from "../../components/icons";
import { PageHeader } from "../../components/PageHeader";
import { RowSkeleton } from "../../components/Skeleton";
import { StatusLabel } from "../../components/StatusLabel";
import { isApiError, type Order } from "../../lib/api";
import { formatDateTime, formatMoney, formatTimeRange, plural, shortOrderId } from "../../lib/format";
import { useOrders } from "../../lib/polling";
import { isFinished, isStopped } from "../../lib/status";
import { usePageTitle } from "../../lib/usePageTitle";
import { CartPill } from "./components/CartPill";

function summary(o: Order): string {
  const names = o.items.map((l) => (l.quantity > 1 ? `${l.quantity}× ${l.name}` : l.name));
  return names.length <= 2 ? names.join(", ") : `${names.slice(0, 2).join(", ")} and ${plural(names.length - 2, "more")}`;
}

export function MyOrders() {
  usePageTitle("My orders");
  const { data, loading, error, refresh } = useOrders({ kind: "mine" });
  const orders = data ?? [];
  const active = orders.filter((o) => !isFinished(o.status));
  const past = orders.filter((o) => isFinished(o.status));

  return (
    <div className="flex flex-col gap-12">
      <CartPill />
      <PageHeader
        title="My orders"
        lead={data ? (active.length ? `${plural(active.length, "order")} in progress.` : "Nothing in progress right now.") : "Your orders, newest first."}
      />

      {loading ? (
        <section aria-busy="true" aria-label="Loading your orders">
          <div className="border-t border-hairline">
            <RowSkeleton />
            <RowSkeleton />
            <RowSkeleton />
          </div>
        </section>
      ) : !data && error ? (
        <ErrorState title="Your orders didn't load" action={<Button onClick={() => void refresh()}>Try again</Button>}>
          {isApiError(error) ? error.message : "Something went wrong."}
        </ErrorState>
      ) : orders.length === 0 ? (
        <EmptyState title="No orders yet" action={<ButtonLink to="/restaurants">Browse restaurants</ButtonLink>}>
          When you place an order it shows up here, and you can follow it from the kitchen to your door.
        </EmptyState>
      ) : (
        <>
          {active.length > 0 && <OrderGroup id="active" title="In progress" orders={active} />}
          {past.length > 0 && <OrderGroup id="past" title="Past orders" orders={past} />}
          {error && <p className="text-sm text-danger">Can't refresh right now. Showing the last update; it will retry on its own.</p>}
        </>
      )}
    </div>
  );
}

function OrderGroup({ id, title, orders }: { id: string; title: string; orders: Order[] }) {
  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-medium">
        {title}
      </h2>
      <ul className="mt-4 border-t border-hairline">
        {orders.map((o) => (
          <OrderRow key={o.id} order={o} />
        ))}
      </ul>
    </section>
  );
}

function OrderRow({ order: o }: { order: Order }) {
  const finished = isFinished(o.status);
  return (
    <li className="border-b border-hairline">
      <Link
        to={`/orders/${o.id}`}
        className="group -mx-3 grid min-h-18 grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 rounded-field px-3 py-4 text-ink no-underline transition-[background-color] duration-100 hover:bg-grey-100 md:grid-cols-[auto_minmax(0,1fr)_18rem_6rem_12rem]"
      >
        <Capsule size="xs" tone={isStopped(o.status) ? "stopped" : "live"} />
        <span className="min-w-0">
          <span className="block truncate text-lead font-medium">{o.restaurant.name}</span>
          <span className="block truncate text-sm text-grey-600">{summary(o)}</span>
        </span>
        <span className="col-start-2 text-sm text-grey-600 md:col-start-auto">
          <span className="font-mono">{shortOrderId(o.id)}</span> · {formatDateTime(o.created_at)}
          {!finished && (
            <>
              {" "}
              · arrives <span className="font-mono">{formatTimeRange(o.eta_earliest, o.eta_latest)}</span>
            </>
          )}
        </span>
        <span className="col-start-3 row-start-1 text-right font-mono text-base md:col-start-auto md:row-start-auto">
          {formatMoney(o.total_cents)}
        </span>
        <span className="col-start-2 flex items-center gap-2 md:col-start-auto md:justify-end">
          <StatusLabel status={o.status} />
          <IconArrowRight className="hidden text-grey-500 transition-[translate] duration-200 ease-enter group-hover:translate-x-0.5 motion-reduce:group-hover:translate-x-0 md:block" />
        </span>
      </Link>
    </li>
  );
}
