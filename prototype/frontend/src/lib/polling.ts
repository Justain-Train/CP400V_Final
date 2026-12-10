// Silent polling (BRIEF 6): the first load shows a skeleton; later refreshes keep the old data on screen and
// never flash. Polling pauses while the tab is hidden and resumes (with an immediate refresh) when it returns.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, isApiError, type Order, type OrderStatus } from "./api";

export const POLL_MS = 5000;

export interface PollResult<T> {
  data: T | undefined;
  /** Last error; data from the previous good refresh stays in `data` */
  error: unknown;
  /** True only until the first response (success or error) */
  loading: boolean;
  /** Fetch now (e.g. after the user changed something); does not reset `data` */
  refresh: () => Promise<void>;
  /** Replace the data locally, e.g. with the order a POST returned, before the next poll */
  setData: (next: T | ((prev: T | undefined) => T)) => void;
}

export function usePolling<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: ReadonlyArray<unknown>,
  { intervalMs = POLL_MS, enabled = true }: { intervalMs?: number; enabled?: boolean } = {},
): PollResult<T> {
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const ctrlRef = useRef<AbortController | null>(null);

  const run = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    try {
      const next = await fetcherRef.current(ctrl.signal);
      if (ctrl.signal.aborted) return;
      setDataState(next);
      setError(null);
    } catch (e) {
      if (ctrl.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      setError(e);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    setLoading(true);
    setDataState(undefined);
    void run();
    let timer = window.setInterval(() => {
      if (!document.hidden) void run();
    }, intervalMs);
    const onVisible = () => {
      if (!document.hidden) {
        window.clearInterval(timer);
        void run();
        timer = window.setInterval(() => {
          if (!document.hidden) void run();
        }, intervalMs);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      ctrlRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, intervalMs, run, ...deps]);

  const setData = useCallback((next: T | ((prev: T | undefined) => T)) => {
    setDataState((prev) => (typeof next === "function" ? (next as (p: T | undefined) => T)(prev) : next));
  }, []);

  return { data, error, loading, refresh: run, setData };
}

export type OrdersSource =
  | { kind: "mine" }
  | { kind: "restaurant" }
  | { kind: "courier-available" }
  | { kind: "courier-mine" }
  | { kind: "admin"; status?: OrderStatus | null };

/** Polls a list of orders for one role's view. */
export function useOrders(source: OrdersSource, opts?: { intervalMs?: number; enabled?: boolean }): PollResult<Order[]> {
  const status = source.kind === "admin" ? (source.status ?? null) : null;
  return usePolling<Order[]>(
    (signal) => {
      switch (source.kind) {
        case "mine":
          return api.myOrders(signal);
        case "restaurant":
          return api.restaurantOrders(signal);
        case "courier-available":
          return api.courierAvailable(signal);
        case "courier-mine":
          return api.courierOrders(signal);
        case "admin":
          return api.adminOrders(status, signal);
      }
    },
    [source.kind, status],
    opts,
  );
}

/** Polls one order (tracking). Stops polling once the order is finished. 403/404 end up in `error`. */
export function useOrder(orderId: string, opts?: { intervalMs?: number }): PollResult<Order> & { forbidden: boolean; notFound: boolean } {
  const [finished, setFinished] = useState(false);
  const result = usePolling<Order>((signal) => api.order(orderId, signal), [orderId], {
    intervalMs: opts?.intervalMs,
    enabled: !finished,
  });
  const status = result.data?.status;
  useEffect(() => {
    if (status === "delivered" || status === "rejected" || status === "cancelled") setFinished(true);
  }, [status]);
  useEffect(() => setFinished(false), [orderId]);
  const e = result.error;
  return { ...result, forbidden: isApiError(e) && e.status === 403, notFound: isApiError(e) && e.status === 404 };
}
