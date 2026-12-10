// Restaurant card with fixed furniture (BRIEF 6): the restaurant's solid colour block holding a small capsule
// (no food photos in the prototype), then name, and cuisine / time range / fee always in the same three slots.
import { Link } from "react-router";
import type { Restaurant } from "../lib/api";
import { formatEta, formatMoney } from "../lib/format";
import { Capsule } from "./Capsule";

const HEX = /^#[0-9a-f]{6}$/i;

export interface RestaurantCardProps {
  restaurant: Restaurant;
  /** Defaults to the restaurant's menu */
  to?: string;
}

export function RestaurantCard({ restaurant: r, to }: RestaurantCardProps) {
  const accent = HEX.test(r.accent_colour) ? r.accent_colour : "var(--color-grey-300)";
  return (
    <Link
      to={to ?? `/restaurants/${r.id}`}
      className={
        "group block overflow-hidden rounded-card border border-hairline bg-surface no-underline " +
        "transition-[scale,border-color] duration-100 ease-enter hover:border-ink active:scale-[0.98] motion-reduce:active:scale-100"
      }
    >
      <div className="relative h-36" style={{ backgroundColor: accent }} aria-hidden="true">
        <Capsule size="md" className="absolute bottom-5 left-5" />
      </div>
      <div className="p-5">
        <h3 className="truncate text-xl font-medium text-ink" title={r.name}>
          {r.name}
        </h3>
        <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 text-sm text-grey-600">
          <div className="min-w-0">
            <dt className="sr-only">Cuisine</dt>
            <dd className="truncate">{r.cuisine}</dd>
          </div>
          <div>
            <dt className="sr-only">Delivery time</dt>
            <dd className="font-mono whitespace-nowrap">{formatEta(r.eta_min_minutes, r.eta_max_minutes)}</dd>
          </div>
          <div className="text-right">
            <dt className="sr-only">Delivery fee</dt>
            <dd className="whitespace-nowrap">
              <span className="font-mono">{formatMoney(r.delivery_fee_cents)}</span> fee
            </dd>
          </div>
        </dl>
      </div>
    </Link>
  );
}
