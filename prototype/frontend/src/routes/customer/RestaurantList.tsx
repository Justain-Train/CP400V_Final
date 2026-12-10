// Customer: restaurant list (FR2). Headline, cuisine chips, the top bar's ?q= search, and a grid of
// same-shape RestaurantCards. Skeleton cards hold the grid while loading; a filtered-out list says why and
// offers the way back. The chip choice is local state so typing in the top-bar search (which rewrites ?q=)
// keeps it.
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Button, ButtonLink } from "../../components/Button";
import { EmptyState, ErrorState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { RestaurantCard } from "../../components/RestaurantCard";
import { RestaurantCardSkeleton } from "../../components/Skeleton";
import { api, isApiError, type Restaurant } from "../../lib/api";
import { cn } from "../../lib/cn";
import { plural } from "../../lib/format";
import { usePageTitle } from "../../lib/usePageTitle";
import { CartPill } from "./components/CartPill";

const ALL = "All";

function matches(r: Restaurant, q: string): boolean {
  if (!q) return true;
  const needle = q.toLocaleLowerCase();
  return r.name.toLocaleLowerCase().includes(needle) || r.cuisine.toLocaleLowerCase().includes(needle);
}

export function RestaurantList() {
  usePageTitle("Restaurants");
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const [cuisine, setCuisine] = useState<string>(ALL);
  const [restaurants, setRestaurants] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setError(null);
    api
      .restaurants(ctrl.signal)
      .then(setRestaurants)
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(isApiError(e) ? e.message : "Something went wrong loading restaurants.");
      });
    return () => ctrl.abort();
  }, [attempt]);

  const cuisines = useMemo(
    () => [ALL, ...Array.from(new Set((restaurants ?? []).map((r) => r.cuisine))).sort((a, b) => a.localeCompare(b))],
    [restaurants],
  );
  const shown = useMemo(
    () => (restaurants ?? []).filter((r) => (cuisine === ALL || r.cuisine === cuisine) && matches(r, q)),
    [restaurants, cuisine, q],
  );

  const clearFilters = () => {
    setCuisine(ALL);
    if (q) setParams({}, { replace: true });
  };

  const loading = restaurants === null && !error;

  return (
    <div className="flex flex-col gap-10">
      <CartPill />
      <PageHeader
        title="What are you hungry for?"
        lead={
          restaurants
            ? `${plural(restaurants.length, "Toronto kitchen")} deliver here. Times and fees are shown up front.`
            : "Toronto kitchens, with times and fees shown up front."
        }
      />

      {/* Cuisine chips: toggle buttons, one pressed at a time. Placeholders keep the row's height while loading. */}
      <div role="group" aria-label="Filter by cuisine" className="-mx-1 flex min-h-11 flex-wrap gap-2 px-1">
        {loading
          ? [0, 1, 2, 3].map((i) => <span key={i} aria-hidden="true" className="h-11 w-24 rounded-pill bg-grey-200" />)
          : restaurants &&
            cuisines.map((c) => {
              const on = c === cuisine;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setCuisine(c)}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-pill border px-5 text-base whitespace-nowrap",
                    "transition-[scale,background-color,border-color,color] duration-200 ease-enter active:scale-[0.97] motion-reduce:active:scale-100",
                    on ? "border-ink bg-ink text-white" : "border-grey-400 bg-transparent text-ink hover:border-ink hover:bg-grey-200",
                  )}
                >
                  {c}
                </button>
              );
            })}
      </div>

      <section aria-labelledby="list-title" aria-busy={loading || undefined}>
        <div className="mb-5 flex min-h-11 flex-wrap items-center justify-between gap-3">
          <h2 id="list-title" className="text-xl font-medium">
            {cuisine === ALL ? "All restaurants" : cuisine}
            {q && <span className="font-normal text-grey-600"> matching “{q}”</span>}
          </h2>
          <p role="status" className="text-sm text-grey-600">
            {restaurants ? `Showing ${plural(shown.length, "restaurant")}` : ""}
          </p>
        </div>

        {error ? (
          <ErrorState title="Restaurants didn't load" action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            {error}
          </ErrorState>
        ) : loading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <RestaurantCardSkeleton key={i} />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <EmptyState
            title={q ? `No restaurants match “${q}”` : `No ${cuisine} restaurants right now`}
            action={
              restaurants && restaurants.length > 0 ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Show all restaurants
                </Button>
              ) : (
                <ButtonLink to="/orders" variant="secondary">
                  See my orders
                </ButtonLink>
              )
            }
          >
            {restaurants && restaurants.length > 0
              ? "Try another word, such as a cuisine like “noodles” or “Greek”."
              : "No restaurant is taking orders at the moment."}
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((r) => (
              <li key={r.id}>
                <RestaurantCard restaurant={r} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
