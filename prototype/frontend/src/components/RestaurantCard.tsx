// Restaurant card with fixed furniture (BRIEF 6): a 16:9 hero (bundled stock photo over the restaurant's solid
// colour block and capsule, which show while it loads or if it is missing/fails), then name, and cuisine / time
// range / fee always in the same three slots. The hero box has a fixed aspect ratio, so nothing shifts.
import { Link } from "react-router";
import type { Restaurant } from "../lib/api";
import { formatEta, formatMoney } from "../lib/format";
import { Capsule } from "./Capsule";
import { Photo } from "./Photo";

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
      <div className="relative aspect-video overflow-hidden" style={{ backgroundColor: accent }}>
        <Capsule size="md" className="absolute bottom-5 left-5" />
        <Photo src={r.image_path} alt={r.image_alt ?? ""} width={1200} height={800} />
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
