// Top bar: wordmark, the role's sections, search (customers only), the signed-in role as a pill, Sign out,
// and one slot on the right for the screen's cart or next action. Screens fill the slot with <TopBarAction>.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router";
import type { Role, User } from "../lib/api";
import { ROLE_LABEL, homeFor } from "../lib/auth";
import { cn } from "../lib/cn";
import { IconSearch, IconSignOut } from "./icons";

const NAV: Record<Role, { to: string; label: string; end?: boolean }[]> = {
  customer: [
    { to: "/restaurants", label: "Restaurants" },
    { to: "/orders", label: "My orders" },
  ],
  restaurant: [{ to: "/restaurant", label: "Incoming orders", end: true }],
  courier: [
    { to: "/courier", label: "Available", end: true },
    { to: "/courier/deliveries", label: "My deliveries" },
  ],
  admin: [
    { to: "/admin/orders", label: "All orders" },
    { to: "/admin/users", label: "All users" },
  ],
};

// ---- Action slot ----
const SlotContext = createContext<HTMLElement | null>(null);

export function TopBarSlotProvider({ slot, children }: { slot: HTMLElement | null; children: ReactNode }) {
  return <SlotContext.Provider value={slot}>{children}</SlotContext.Provider>;
}

/** Renders its children in the top bar's right-hand slot (cart pill, next action) while the screen is mounted. */
export function TopBarAction({ children }: { children: ReactNode }) {
  const slot = useContext(SlotContext);
  return slot ? createPortal(children, slot) : null;
}

// ---- Wordmark ----
export function Wordmark({ to = "/" }: { to?: string }) {
  return (
    <Link
      to={to}
      className="-mx-2 inline-flex min-h-11 items-center rounded-lg px-2 text-[1.375rem] font-bold tracking-[-0.02em] text-ink no-underline"
    >
      Hatch
    </Link>
  );
}

function RolePill({ user }: { user: User }) {
  return (
    <span className="inline-flex min-h-11 max-w-[18rem] min-w-0 shrink-0 items-center gap-2 rounded-pill border border-grey-400 px-4 text-sm text-ink">
      <span className="font-medium">{ROLE_LABEL[user.role]}</span>
      <span aria-hidden="true" className="hidden text-grey-500 sm:inline">
        ·
      </span>
      <span className="hidden truncate sm:inline">{user.display_name}</span>
    </span>
  );
}

function Nav({ role, className }: { role: Role; className?: string }) {
  return (
    <ul className={cn("flex items-center gap-1", className)}>
      {NAV[role].map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                "inline-flex min-h-11 items-center rounded-pill px-4 text-base whitespace-nowrap no-underline transition-[background-color] duration-100",
                isActive ? "bg-ink text-white" : "text-ink hover:bg-grey-200",
              )
            }
          >
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** Customer search: filters the restaurant list through ?q= on /restaurants */
function Search({ className }: { className?: string }) {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onList = pathname === "/restaurants";
  const [value, setValue] = useState(onList ? (params.get("q") ?? "") : "");

  useEffect(() => {
    if (onList) setValue(params.get("q") ?? "");
  }, [onList, params]);

  const go = (q: string) => {
    const trimmed = q.trim();
    // Keep the list's other filters (for example ?cuisine=) when already on it; only q changes
    const next = new URLSearchParams(onList ? params : undefined);
    if (trimmed) next.set("q", trimmed);
    else next.delete("q");
    const qs = next.toString();
    navigate(qs ? `/restaurants?${qs}` : "/restaurants", { replace: onList });
  };

  return (
    <form
      role="search"
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
      }}
    >
      <label htmlFor="topbar-search" className="sr-only">
        Search restaurants or cuisines
      </label>
      <IconSearch className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-grey-600" />
      <input
        id="topbar-search"
        type="search"
        value={value}
        maxLength={60}
        placeholder="Search restaurants or cuisines"
        onChange={(e) => {
          setValue(e.target.value);
          if (onList) go(e.target.value);
        }}
        className="block min-h-11 w-full rounded-pill border border-grey-400 bg-surface pr-4 pl-11 text-base text-ink placeholder:text-grey-500 hover:border-grey-600"
      />
    </form>
  );
}

export interface TopBarProps {
  user: User;
  onSignOut: () => void;
  /** Receives the slot element that <TopBarAction> renders into */
  slotRef: (el: HTMLElement | null) => void;
}

export function TopBar({ user, onSignOut, slotRef }: TopBarProps) {
  const isCustomer = user.role === "customer";
  return (
    <header className="border-b border-hairline bg-canvas">
      <div className="mx-auto flex w-full max-w-[84rem] flex-col gap-3 px-4 py-3 sm:px-6 md:px-12 lg:min-h-18 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex items-center gap-2 sm:gap-3 lg:contents">
          <Wordmark to={homeFor(user.role)} />
          <nav aria-label="Main" className="hidden lg:block">
            <Nav role={user.role} />
          </nav>
          {isCustomer && <Search className="hidden w-full max-w-sm lg:block" />}
          {/* Wraps instead of squeezing: at 320px the cart or order pill drops below rather than overlapping the role pill */}
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-3">
            <RolePill user={user} />
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-pill px-3 text-base whitespace-nowrap text-ink transition-[background-color,scale] duration-100 ease-enter hover:bg-grey-200 active:scale-[0.97] motion-reduce:active:scale-100 sm:px-4"
            >
              <IconSignOut className="sm:hidden" />
              <span className="sr-only sm:not-sr-only">Sign out</span>
            </button>
            <div ref={slotRef} className="flex items-center empty:hidden" />
          </div>
        </div>
        {/* Below laptop width: sections and search get their own row */}
        <div className="flex flex-col gap-3 lg:hidden">
          <nav aria-label="Main" className="-mx-1 overflow-x-auto px-1">
            <Nav role={user.role} />
          </nav>
          {isCustomer && <Search className="w-full" />}
        </div>
      </div>
    </header>
  );
}
