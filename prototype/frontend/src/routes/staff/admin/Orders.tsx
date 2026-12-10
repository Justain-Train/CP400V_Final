// Admin: all orders (FR8, read-only). Status filter lives in ?status= (server-side filter), the placed-time sort
// is a column-header toggle. Numbers are not animated; polling is silent.
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../../components/Button";
import { Capsule } from "../../../components/Capsule";
import { EmptyState } from "../../../components/EmptyState";
import { PageHeader } from "../../../components/PageHeader";
import { StatusLabel } from "../../../components/StatusLabel";
import type { OrderStatus } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import { formatDateTime, formatMoney, plural, shortOrderId } from "../../../lib/format";
import { useOrders } from "../../../lib/polling";
import { STATUS_LABEL_LONG, isStopped } from "../../../lib/status";
import { usePageTitle } from "../../../lib/usePageTitle";
import { ListSkeleton, LoadFailed, RefreshNote, RestaurantSwatch } from "../components/parts";
import { FilterSelect, TableScroller, stickyCell, td, th } from "../components/table";

const STATUSES: OrderStatus[] = [
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "delivered",
  "rejected",
  "cancelled",
];

type Filter = OrderStatus | "all";
const OPTIONS: { value: Filter; label: string }[] = [
  { value: "all", label: "All statuses" },
  ...STATUSES.map((s) => ({ value: s as Filter, label: STATUS_LABEL_LONG[s] })),
];

export function AdminOrders() {
  usePageTitle("All orders");
  const [params, setParams] = useSearchParams();
  const raw = params.get("status");
  const status = raw && (STATUSES as string[]).includes(raw) ? (raw as OrderStatus) : null;
  const [newestFirst, setNewestFirst] = useState(true);
  const { data, error, loading, refresh } = useOrders({ kind: "admin", status });

  const setStatus = (v: Filter) => {
    const next = new URLSearchParams(params);
    if (v === "all") next.delete("status");
    else next.set("status", v);
    setParams(next, { replace: true });
  };

  const rows = [...(data ?? [])].sort((a, b) =>
    newestFirst ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at),
  );
  const filterName = status ? STATUS_LABEL_LONG[status].toLowerCase() : null;

  const summary = (
    <>
      {status ? `${plural(rows.length, "order")} with status ${filterName}` : `All ${plural(rows.length, "order")}`},{" "}
      {newestFirst ? "newest first" : "oldest first"}
    </>
  );

  let body;
  if (loading && !data) {
    body = <ListSkeleton label="Loading orders" rows={6} />;
  } else if (!data) {
    body = <LoadFailed what="orders" onRetry={() => void refresh()} />;
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        title={status ? `No ${filterName} orders` : "No orders yet"}
        action={status ? <Button variant="secondary" onClick={() => setStatus("all")}>Show all orders</Button> : undefined}
      >
        {status ? "Try another status, or show every order." : "Orders show up here as soon as customers place them."}
      </EmptyState>
    );
  } else {
    body = (
      <TableScroller captionId="orders-caption" summary={summary}>
        <table className="w-full min-w-[60rem] border-collapse">
          <caption id="orders-caption" className="sr-only">
            {summary}
          </caption>
          <thead>
            <tr>
              <th scope="col" className={cn(th, stickyCell, "shadow-[1px_0_0_var(--color-hairline)]")}>
                Order
              </th>
              <th scope="col" className={cn(th, "p-0")} aria-sort={newestFirst ? "descending" : "ascending"}>
                <button
                  type="button"
                  onClick={() => setNewestFirst((v) => !v)}
                  className="inline-flex min-h-11 w-full items-center gap-2 rounded-lg px-4 text-left text-sm font-medium transition-[background-color] duration-100 hover:bg-grey-200"
                >
                  Placed
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    width={16}
                    height={16}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={cn(!newestFirst && "rotate-180")}
                  >
                    <path d="M10 4v12M5.5 11.5L10 16l4.5-4.5" />
                  </svg>
                  <span className="sr-only">, sorted {newestFirst ? "newest first" : "oldest first"}. Change sort order</span>
                </button>
              </th>
              <th scope="col" className={th}>Customer</th>
              <th scope="col" className={th}>Restaurant</th>
              <th scope="col" className={th}>Courier</th>
              <th scope="col" className={th}>Status</th>
              <th scope="col" className={cn(th, "text-right")}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <th scope="row" className={cn(td, stickyCell, "font-normal shadow-[1px_0_0_var(--color-hairline)]")}>
                  <Link
                    to={`/orders/${o.id}`}
                    className="-mx-2 inline-flex min-h-11 items-center gap-3 rounded-lg px-2 font-mono font-medium no-underline"
                  >
                    <Capsule size="xs" tone={isStopped(o.status) ? "stopped" : "live"} />
                    <span className="underline">
                      <span className="sr-only">Order </span>
                      {shortOrderId(o.id)}
                    </span>
                  </Link>
                </th>
                <td className={cn(td, "whitespace-nowrap")}>
                  <time dateTime={o.created_at} className="font-mono text-sm">
                    {formatDateTime(o.created_at)}
                  </time>
                </td>
                <td className={cn(td, "max-w-[14rem] break-words")}>{o.customer.display_name}</td>
                <td className={cn(td, "max-w-[16rem]")}>
                  <span className="inline-flex items-center gap-2 break-words">
                    <RestaurantSwatch colour={o.restaurant.accent_colour} />
                    {o.restaurant.name}
                  </span>
                </td>
                <td className={cn(td, "max-w-[14rem] break-words")}>
                  {o.courier ? o.courier.display_name : <span className="text-grey-600">Not assigned</span>}
                </td>
                <td className={td}>
                  <StatusLabel status={o.status} />
                </td>
                <td className={cn(td, "text-right font-mono whitespace-nowrap")}>{formatMoney(o.total_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-16">
      <PageHeader
        title="All orders"
        lead="Every order on Hatch, read-only. Open one to see its full path."
        actions={<FilterSelect label="Status" value={status ?? "all"} options={OPTIONS} onChange={setStatus} />}
      />
      <RefreshNote error={error} hasData={Boolean(data)} />
      {body}
    </div>
  );
}
