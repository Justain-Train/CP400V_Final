// The customer's cart. One restaurant per cart (BRIEF 4): adding a dish from a second restaurant is refused
// with the current restaurant's name so the screen can offer "Start a new cart". Prices here are for display
// only; checkout totals always come from POST /orders/quote and the order itself (server-side pricing).
// One Idempotency-Key per checkout attempt: created on first use, reused on every retry, reset on clear().
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CartLineIn, MenuItem, Restaurant } from "./api";

const KEY = "hatch.cart";
export const MAX_QUANTITY = 20;
export const MAX_LINES = 20;

export interface CartLine {
  menuItemId: number;
  name: string;
  /** Display only; the server prices the order */
  unitPriceCents: number;
  quantity: number;
  /** Bundled dish photo for the checkout thumbnail (optional: carts saved before photos existed lack it) */
  imagePath?: string | null;
}

interface CartState {
  restaurant: Pick<Restaurant, "id" | "name" | "accent_colour"> | null;
  lines: CartLine[];
  checkoutKey: string | null;
}

export type AddResult =
  | { ok: true; count: number }
  | { ok: false; reason: "other-restaurant"; currentRestaurantName: string }
  | { ok: false; reason: "limit" };

export interface CartValue {
  restaurant: CartState["restaurant"];
  lines: CartLine[];
  /** Total number of dishes (sum of quantities) */
  count: number;
  /** Display-only estimate; never sent to the server */
  displaySubtotalCents: number;
  add: (restaurant: Pick<Restaurant, "id" | "name" | "accent_colour">, item: MenuItem) => AddResult;
  /** Empties the cart and adds this dish (after the customer agrees to start a new cart) */
  replaceWith: (restaurant: Pick<Restaurant, "id" | "name" | "accent_colour">, item: MenuItem) => void;
  /** 0 removes the line; capped at MAX_QUANTITY */
  setQuantity: (menuItemId: number, quantity: number) => void;
  remove: (menuItemId: number) => void;
  clear: () => void;
  /** Lines in the shape POST /orders and /orders/quote expect */
  toOrderItems: () => CartLineIn[];
  /** The Idempotency-Key for this checkout: stable across retries until clear() */
  checkoutKey: () => string;
}

const empty: CartState = { restaurant: null, lines: [], checkoutKey: null };

function load(): CartState {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? { ...empty, ...(JSON.parse(raw) as CartState) } : empty;
  } catch {
    return empty;
  }
}

function newKey(): string {
  if (typeof crypto.randomUUID === "function") return `checkout-${crypto.randomUUID()}`;
  const b = crypto.getRandomValues(new Uint8Array(16));
  return `checkout-${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CartState>(load);

  useEffect(() => {
    if (state.lines.length === 0 && !state.checkoutKey) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

  const add = useCallback<CartValue["add"]>(
    (restaurant, item) => {
      if (state.restaurant && state.restaurant.id !== restaurant.id && state.lines.length > 0) {
        return { ok: false, reason: "other-restaurant", currentRestaurantName: state.restaurant.name };
      }
      const existing = state.lines.find((l) => l.menuItemId === item.id);
      if ((existing && existing.quantity >= MAX_QUANTITY) || (!existing && state.lines.length >= MAX_LINES)) {
        return { ok: false, reason: "limit" };
      }
      setState((s) => {
        const found = s.lines.find((l) => l.menuItemId === item.id);
        const lines = found
          ? s.lines.map((l) => (l.menuItemId === item.id ? { ...l, quantity: Math.min(MAX_QUANTITY, l.quantity + 1) } : l))
          : [...s.lines, { menuItemId: item.id, name: item.name, unitPriceCents: item.price_cents, quantity: 1, imagePath: item.image_path ?? null }];
        return { restaurant: { id: restaurant.id, name: restaurant.name, accent_colour: restaurant.accent_colour }, lines, checkoutKey: null };
      });
      // The new total, computed from the same state the guard used (sameRestaurant lines + 1)
      const sameRestaurant = state.restaurant?.id === restaurant.id;
      const before = sameRestaurant ? state.lines.reduce((n, l) => n + l.quantity, 0) : 0;
      return { ok: true, count: before + 1 };
    },
    [state],
  );

  const replaceWith = useCallback<CartValue["replaceWith"]>((restaurant, item) => {
    setState({
      restaurant: { id: restaurant.id, name: restaurant.name, accent_colour: restaurant.accent_colour },
      lines: [{ menuItemId: item.id, name: item.name, unitPriceCents: item.price_cents, quantity: 1, imagePath: item.image_path ?? null }],
      checkoutKey: null,
    });
  }, []);

  const setQuantity = useCallback<CartValue["setQuantity"]>((menuItemId, quantity) => {
    setState((s) => {
      const q = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(quantity)));
      const lines = q === 0 ? s.lines.filter((l) => l.menuItemId !== menuItemId) : s.lines.map((l) => (l.menuItemId === menuItemId ? { ...l, quantity: q } : l));
      return { restaurant: lines.length ? s.restaurant : null, lines, checkoutKey: null };
    });
  }, []);

  const remove = useCallback((menuItemId: number) => setQuantity(menuItemId, 0), [setQuantity]);
  const clear = useCallback(() => setState(empty), []);

  const checkoutKey = useCallback(() => {
    if (state.checkoutKey) return state.checkoutKey;
    const k = newKey();
    // Write through immediately so a retry right after a failed request reuses the same key
    const next = { ...state, checkoutKey: k };
    sessionStorage.setItem(KEY, JSON.stringify(next));
    setState(next);
    return k;
  }, [state]);

  const value = useMemo<CartValue>(
    () => ({
      restaurant: state.restaurant,
      lines: state.lines,
      count: state.lines.reduce((n, l) => n + l.quantity, 0),
      displaySubtotalCents: state.lines.reduce((n, l) => n + l.unitPriceCents * l.quantity, 0),
      add,
      replaceWith,
      setQuantity,
      remove,
      clear,
      toOrderItems: () => state.lines.map((l) => ({ menu_item_id: l.menuItemId, quantity: l.quantity })),
      checkoutKey,
    }),
    [state, add, replaceWith, setQuantity, remove, clear, checkoutKey],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
