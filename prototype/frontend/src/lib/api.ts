// Same-origin API client: the browser only talks to Nginx, which proxies /api/ to the backend (R-COMM-1).
// The bearer token lives in sessionStorage (see session.ts). A 401 on an authenticated call clears the
// session and sends the user to sign-in (handled by AuthProvider via onUnauthorized).
import { clearSession, readSession } from "./session";

// ---------- Shapes (mirror prototype/backend/app) ----------
export type Role = "customer" | "restaurant" | "courier" | "admin";

export type OrderStatus =
  | "placed"
  | "accepted"
  | "rejected"
  | "cancelled"
  | "preparing"
  | "ready_for_pickup"
  | "picked_up"
  | "delivered";

export interface User {
  id: number;
  email: string;
  role: Role;
  display_name: string;
  restaurant_id: number | null;
}

export interface Session {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export interface Restaurant {
  id: number;
  name: string;
  cuisine: string;
  address: string;
  eta_min_minutes: number;
  eta_max_minutes: number;
  delivery_fee_cents: number;
  accent_colour: string;
  /** Same-origin bundled stock photo (/images/...), or null: the colour block stands alone */
  image_path?: string | null;
  image_alt?: string | null;
}

export interface MenuItem {
  id: number;
  name: string;
  description: string | null;
  price_cents: number;
  /** Same-origin bundled stock photo (/images/...), or null */
  image_path?: string | null;
  image_alt?: string | null;
}

export interface Menu {
  restaurant: Restaurant;
  items: MenuItem[];
}

export interface CartLineIn {
  menu_item_id: number;
  quantity: number;
}

export interface PricedLine {
  menu_item_id: number;
  name: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface Totals {
  subtotal_cents: number;
  delivery_fee_cents: number;
  tax_cents: number;
  total_cents: number;
}

export interface Quote extends Totals {
  restaurant_id: number;
  items: PricedLine[];
  eta_earliest: string;
  eta_latest: string;
}

export interface OrderEvent {
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  created_at: string;
  actor: { id: number; role: Role; display_name: string };
}

export interface Order extends Totals {
  id: string;
  status: OrderStatus;
  restaurant: Pick<Restaurant, "id" | "name" | "cuisine" | "address" | "accent_colour">;
  customer: { id: number; display_name: string };
  courier: { id: number; display_name: string } | null;
  delivery_address: string;
  note: string | null;
  items: PricedLine[];
  eta_earliest: string;
  eta_latest: string;
  created_at: string;
  updated_at: string;
  events: OrderEvent[];
}

export interface AdminUser {
  id: number;
  email: string;
  role: Role;
  display_name: string;
  restaurant_id: number | null;
  restaurant_name: string | null;
  created_at: string;
}

// ---------- Errors ----------
export class ApiError extends Error {
  readonly status: number;
  /** Field name (e.g. "email", "items.0.quantity") to message, from a 400 validation response */
  readonly fieldErrors: Record<string, string>;

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/** Status 0 means the request never reached the backend (offline, Nginx down). */
export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

let unauthorizedHandler: (() => void) | null = null;
/** AuthProvider registers this; called once per 401 on a call that sent a token. */
export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function cleanMessage(msg: string): string {
  // Pydantic prefixes custom validator messages with "Value error, "
  return msg.replace(/^Value error,\s*/i, "");
}

interface RequestOptions {
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Send without the bearer token (sign-in, create account) */
  anonymous?: boolean;
}

async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  const session = opts.anonymous ? null : readSession();
  if (session) headers.Authorization = `Bearer ${session.token}`;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
      credentials: "same-origin",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Can't reach Hatch right now. Check your connection and try again.");
  }

  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const obj = (data ?? {}) as { detail?: unknown; errors?: { field: string | null; message: string }[] };
    const fieldErrors: Record<string, string> = {};
    for (const err of obj.errors ?? []) {
      if (err.field && !fieldErrors[err.field]) fieldErrors[err.field] = cleanMessage(err.message);
    }
    const detail = typeof obj.detail === "string" ? obj.detail : `Request failed (${res.status})`;
    if (res.status === 401 && session) {
      clearSession();
      unauthorizedHandler?.();
    }
    throw new ApiError(res.status, detail, fieldErrors);
  }
  return data as T;
}

// ---------- Endpoints ----------
export const api = {
  health: () => request<{ status: string; db: string }>("GET", "/health", { anonymous: true }),

  // FR1
  login: (email: string, password: string) =>
    request<Session>("POST", "/auth/login", { body: { email, password }, anonymous: true }),
  register: (display_name: string, email: string, password: string) =>
    request<Session>("POST", "/auth/register", { body: { display_name, email, password }, anonymous: true }),
  me: (signal?: AbortSignal) => request<User>("GET", "/auth/me", { signal }),

  // FR2
  restaurants: (signal?: AbortSignal) => request<Restaurant[]>("GET", "/restaurants", { signal }),
  menu: (restaurantId: number, signal?: AbortSignal) =>
    request<Menu>("GET", `/restaurants/${encodeURIComponent(restaurantId)}/menu`, { signal }),

  // FR3, FR6 (customer)
  quote: (restaurant_id: number, items: CartLineIn[], signal?: AbortSignal) =>
    request<Quote>("POST", "/orders/quote", { body: { restaurant_id, items }, signal }),
  placeOrder: (
    body: { restaurant_id: number; items: CartLineIn[]; delivery_address: string; note?: string | null },
    idempotencyKey: string,
  ) => request<Order>("POST", "/orders", { body, idempotencyKey }),
  myOrders: (signal?: AbortSignal) => request<Order[]>("GET", "/orders/mine", { signal }),
  order: (orderId: string, signal?: AbortSignal) =>
    request<Order>("GET", `/orders/${encodeURIComponent(orderId)}`, { signal }),
  cancelOrder: (orderId: string) => request<Order>("POST", `/orders/${encodeURIComponent(orderId)}/cancel`),

  // FR4, FR7 (restaurant and courier status moves)
  setStatus: (orderId: string, status: OrderStatus) =>
    request<Order>("POST", `/orders/${encodeURIComponent(orderId)}/status`, { body: { status } }),
  restaurantOrders: (signal?: AbortSignal) => request<Order[]>("GET", "/restaurant/orders", { signal }),

  // FR5
  courierAvailable: (signal?: AbortSignal) => request<Order[]>("GET", "/courier/available", { signal }),
  courierOrders: (signal?: AbortSignal) => request<Order[]>("GET", "/courier/orders", { signal }),
  claim: (orderId: string) => request<Order>("POST", `/orders/${encodeURIComponent(orderId)}/claim`),

  // FR8
  adminOrders: (status?: OrderStatus | null, signal?: AbortSignal) =>
    request<Order[]>("GET", `/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ""}`, { signal }),
  adminUsers: (signal?: AbortSignal) => request<AdminUser[]>("GET", "/admin/users", { signal }),
};

/** Kept for the Phase A smoke check */
export const getHealth = api.health;
