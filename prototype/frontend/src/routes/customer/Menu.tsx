// Customer: one restaurant's menu with a sticky cart (FR2, FR3). The API only returns available dishes.
// Cart rule (BRIEF 4): one restaurant per cart; adding from a second restaurant asks before replacing.
// Motion: an added dish travels as a small capsule into the cart (top-bar pill, or the cart panel when the
// pill is scrolled away) and the count settles. Reduced motion: the count only fades.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { Button, ButtonLink } from "../../components/Button";
import { Capsule } from "../../components/Capsule";
import { EmptyState, ErrorState } from "../../components/EmptyState";
import { IconArrowLeft, IconPlus } from "../../components/icons";
import { isPhotoPath, Photo } from "../../components/Photo";
import { Skeleton } from "../../components/Skeleton";
import { useToast } from "../../components/Toast";
import { cn } from "../../lib/cn";
import { api, isApiError, type Menu as MenuData, type MenuItem } from "../../lib/api";
import { MAX_QUANTITY, useCart } from "../../lib/cart";
import { formatEta, formatMoney, plural } from "../../lib/format";
import { usePageTitle } from "../../lib/usePageTitle";
import { CartPill } from "./components/CartPill";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { readableOn } from "./components/contrast";
import { flyToCart } from "./components/motion";
import { QuantityStepper } from "./components/QuantityStepper";

export function Menu() {
  const { restaurantId } = useParams();
  const id = Number(restaurantId);
  const validId = Number.isInteger(id) && id > 0;
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const cart = useCart();
  const { toast } = useToast();
  const [pending, setPending] = useState<{ item: MenuItem; from: HTMLElement | null } | null>(null);
  const [announce, setAnnounce] = useState("");

  usePageTitle(menu?.restaurant.name ?? "Menu");

  useEffect(() => {
    if (!validId) {
      setError({ status: 404, message: "Restaurant not found" });
      return;
    }
    const ctrl = new AbortController();
    setMenu(null);
    setError(null);
    api
      .menu(id, ctrl.signal)
      .then(setMenu)
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(isApiError(e) ? { status: e.status, message: e.message } : { status: 0, message: "Something went wrong." });
      });
    return () => ctrl.abort();
  }, [id, validId, attempt]);

  if (error) {
    return (
      <div className="flex flex-col gap-8">
        <CartPill />
        <BackLink />
        <h1 className="text-2xl font-normal md:text-3xl">{error.status === 404 ? "We can't find that restaurant." : "The menu didn't load."}</h1>
        {error.status === 404 ? (
          <EmptyState title="Restaurant not found" action={<ButtonLink to="/restaurants">See all restaurants</ButtonLink>}>
            It may have closed, or the link is old.
          </EmptyState>
        ) : (
          <ErrorState title="Menu didn't load" action={<Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            {error.message}
          </ErrorState>
        )}
      </div>
    );
  }

  const r = menu?.restaurant;
  const quantityOf = (itemId: number) =>
    cart.restaurant?.id === r?.id ? (cart.lines.find((l) => l.menuItemId === itemId)?.quantity ?? 0) : 0;
  const cartIsOther = Boolean(cart.restaurant && r && cart.restaurant.id !== r.id && cart.count > 0);

  const add = (item: MenuItem, from: HTMLElement | null) => {
    if (!r) return;
    const res = cart.add(r, item);
    if (res.ok) {
      flyToCart(from);
      setAnnounce(`Added ${item.name}. Cart: ${plural(res.count, "item")}.`);
    } else if (res.reason === "other-restaurant") {
      setPending({ item, from });
    } else {
      toast(`You can order up to ${MAX_QUANTITY} of one dish and ${MAX_QUANTITY} different dishes.`, { tone: "error" });
    }
  };

  const setQty = (item: MenuItem, next: number) => {
    cart.setQuantity(item.id, next);
    setAnnounce(next === 0 ? `Removed ${item.name}.` : `${item.name}: ${next}.`);
  };

  return (
    <div className="flex flex-col gap-8">
      <CartPill />
      <BackLink />
      <p role="status" className="sr-only">
        {announce}
      </p>

      <RestaurantHeader menu={menu} />

      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
        <section aria-labelledby="menu-title" aria-busy={!menu || undefined} className="lg:col-span-8">
          <h2 id="menu-title" className="text-xl font-medium">
            Menu
          </h2>
          {!menu ? (
            <ul aria-hidden="true" className="mt-4 border-t border-hairline">
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="flex min-h-26 items-center gap-4 border-b border-hairline py-5 sm:gap-6">
                  <Skeleton className="size-18 shrink-0 rounded-field sm:size-26" />
                  <div className="flex-1">
                    <Skeleton className="h-6 w-1/2" />
                    <Skeleton className="mt-3 h-5 w-3/4" />
                  </div>
                  <Skeleton className="h-11 w-36 rounded-pill" />
                </li>
              ))}
            </ul>
          ) : menu.items.length === 0 ? (
            <EmptyState as="h3" className="mt-4" title="Nothing on the menu right now" action={<ButtonLink to="/restaurants" variant="secondary">See other restaurants</ButtonLink>}>
              {menu.restaurant.name} has no dishes available at the moment.
            </EmptyState>
          ) : (
            <ul className="mt-4 border-t border-hairline">
              {menu.items.map((item) => (
                <DishRow
                  key={item.id}
                  item={item}
                  quantity={quantityOf(item.id)}
                  onAdd={(from) => add(item, from)}
                  onQuantity={(n) => setQty(item, n)}
                />
              ))}
            </ul>
          )}
        </section>

        <CartPanel restaurantName={r?.name} cartIsOther={cartIsOther} />
      </div>

      <ConfirmDialog
        open={pending !== null}
        title="Start a new cart?"
        confirmLabel="Start a new cart"
        cancelLabel={`Keep my ${cart.restaurant?.name ?? ""} cart`}
        onClose={() => setPending(null)}
        onConfirm={() => {
          if (pending && r) {
            cart.replaceWith(r, pending.item);
            setAnnounce(`New cart started. Added ${pending.item.name}.`);
            const from = pending.from;
            setPending(null);
            flyToCart(from);
          }
        }}
      >
        Your cart has {plural(cart.count, "dish", "dishes")} from {cart.restaurant?.name}. A cart can only hold one restaurant,
        so starting a new one removes them and adds {pending?.item.name}.
      </ConfirmDialog>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/restaurants"
      className="-ml-3 inline-flex min-h-11 w-fit items-center gap-2 rounded-pill px-3 text-base text-ink no-underline transition-[background-color] duration-100 hover:bg-grey-200"
    >
      <IconArrowLeft />
      All restaurants
    </Link>
  );
}

/** The restaurant's colour block with its fixed facts (text colour picked for contrast on the block), beside its
 *  hero photo. Text never sits on the photo: on laptops the photo is its own panel to the right of the block, on
 *  phones it sits above it. Without a photo the block stands alone with the large capsule. */
function RestaurantHeader({ menu }: { menu: MenuData | null }) {
  if (!menu) {
    // Holds the photo layout (every seeded restaurant has one) so the menu below doesn't move when it arrives
    return (
      <div aria-hidden="true" className="grid overflow-hidden rounded-panel bg-grey-200 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-h-64 flex-col justify-end gap-5 p-6 md:min-h-72 md:p-10">
          <Skeleton className="h-12 w-2/3 bg-grey-300 md:h-16" />
          <Skeleton className="h-6 w-1/2 bg-grey-300" />
        </div>
        <div className="order-first aspect-video bg-grey-300 md:order-none md:aspect-auto" />
      </div>
    );
  }
  const r = menu.restaurant;
  const { background, text, muted } = readableOn(r.accent_colour);
  const hasPhoto = isPhotoPath(r.image_path);
  return (
    <header
      className={cn("grid overflow-hidden rounded-panel", hasPhoto && "md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}
      style={{ backgroundColor: background, color: text }}
    >
      <div className="relative flex min-h-64 flex-col justify-end gap-5 p-6 md:min-h-72 md:p-10">
        {hasPhoto ? (
          <Capsule size="md" className="absolute top-6 right-6 md:top-10 md:right-10" />
        ) : (
          <>
            <Capsule size="xl" className="absolute top-6 right-6 hidden md:inline-grid md:top-10 md:right-10" />
            <Capsule size="md" className="absolute top-6 right-6 md:hidden" />
          </>
        )}
        <h1 className={cn("max-w-[18ch] pr-20 text-3xl font-normal", hasPhoto ? "lg:text-display" : "md:pr-0 md:text-display")}>{r.name}</h1>
        <Facts r={r} muted={muted} />
      </div>
      {hasPhoto && (
        // The panel keeps the block colour, so a slow or failed photo leaves a calm solid block, not a hole
        <div className="relative order-first aspect-video md:order-none md:aspect-auto">
          <Photo src={r.image_path} alt={r.image_alt ?? ""} width={1200} height={800} priority />
        </div>
      )}
    </header>
  );
}

function Facts({ r, muted }: { r: MenuData["restaurant"]; muted: string }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-base sm:flex sm:flex-wrap">
      <Fact label="Cuisine" muted={muted}>
        {r.cuisine}
      </Fact>
      <Fact label="Delivery time" muted={muted}>
        <span className="font-mono">{formatEta(r.eta_min_minutes, r.eta_max_minutes)}</span>
      </Fact>
      <Fact label="Delivery fee" muted={muted}>
        <span className="font-mono">{formatMoney(r.delivery_fee_cents)}</span>
      </Fact>
      <Fact label="Address" muted={muted} className="col-span-2">
        {r.address}
      </Fact>
    </dl>
  );
}

function Fact({ label, muted, className, children }: { label: string; muted: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <dt className="text-sm" style={{ color: muted }}>
        {label}
      </dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function DishRow({
  item,
  quantity,
  onAdd,
  onQuantity,
}: {
  item: MenuItem;
  quantity: number;
  onAdd: (from: HTMLElement | null) => void;
  onQuantity: (n: number) => void;
}) {
  const addRef = useRef<HTMLButtonElement>(null);
  const stepperRef = useRef<HTMLDivElement>(null);
  const hadQuantity = useRef(quantity > 0);

  // When the Add button becomes a stepper (or back), keep keyboard focus on the control that replaced it
  useEffect(() => {
    const has = quantity > 0;
    if (has === hadQuantity.current) return;
    hadQuantity.current = has;
    const active = document.activeElement;
    if (has && (active === document.body || active === null)) stepperRef.current?.querySelector<HTMLButtonElement>("button:last-child")?.focus();
    if (!has && (active === document.body || active === null)) addRef.current?.focus();
  }, [quantity]);

  return (
    <li className="flex min-h-26 items-start gap-4 border-b border-hairline py-5 sm:items-center sm:gap-6">
      {isPhotoPath(item.image_path) && (
        // Fixed square so rows never shift; the neutral tile shows while loading or if the photo fails
        <div className="relative size-18 shrink-0 overflow-hidden rounded-field bg-grey-200 sm:size-26">
          <Photo src={item.image_path} alt={item.image_alt ?? ""} width={640} height={640} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-4 sm:justify-start">
            <h3 className="text-lead font-medium break-words">{item.name}</h3>
            <span className="shrink-0 font-mono text-base text-ink sm:hidden">{formatMoney(item.price_cents)}</span>
          </div>
          {item.description && <p className="mt-1 max-w-[60ch] text-base text-grey-600">{item.description}</p>}
        </div>
        <span className="hidden w-20 shrink-0 text-right font-mono text-base sm:block">{formatMoney(item.price_cents)}</span>
        <div className="w-36 shrink-0">
          {quantity > 0 ? (
            <QuantityStepper
              ref={stepperRef}
              name={item.name}
              quantity={quantity}
              onChange={onQuantity}
              onIncrease={(b) => flyToCart(b)}
            />
          ) : (
            <Button
              ref={addRef}
              variant="secondary"
              className="w-36"
              aria-label={`Add ${item.name}, ${formatMoney(item.price_cents)}`}
              onClick={(e) => onAdd(e.currentTarget)}
            >
              <IconPlus />
              Add
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

/** Sticky cart: a side panel on laptops, a bar that sticks to the bottom of the menu on phones. */
function CartPanel({ restaurantName, cartIsOther }: { restaurantName?: string; cartIsOther: boolean }) {
  const cart = useCart();
  const has = cart.count > 0;

  return (
    <>
      <aside aria-labelledby="cart-title" className="hidden lg:sticky lg:top-6 lg:col-span-4 lg:block">
        <div className="rounded-panel border border-hairline bg-surface p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="cart-title" className="text-xl font-medium">
              Your cart
            </h2>
            <span
              data-cart-target
              aria-hidden="true"
              className={
                "inline-flex h-8 min-w-8 items-center justify-center rounded-pill px-2 font-mono text-sm " +
                (has ? "bg-ink text-white" : "border border-grey-400 text-grey-600")
              }
            >
              {cart.count}
            </span>
          </div>

          {!has ? (
            <p className="mt-4 text-base text-grey-600">Your cart is empty. Add a dish{restaurantName ? ` from ${restaurantName}` : ""} to start.</p>
          ) : (
            <>
              {cartIsOther && (
                <p className="mt-4 rounded-field bg-grey-100 p-3 text-sm text-grey-700">
                  These dishes are from{" "}
                  <Link to={`/restaurants/${cart.restaurant?.id}`} className="font-medium text-ink underline">
                    {cart.restaurant?.name}
                  </Link>
                  . Adding a dish here starts a new cart.
                </p>
              )}
              <p className="mt-4 text-sm text-grey-600">From {cart.restaurant?.name}</p>
              <ul className="mt-2 divide-y divide-hairline">
                {cart.lines.map((l) => (
                  <li key={l.menuItemId} className="flex items-baseline gap-3 py-3 text-base">
                    <span className="w-8 shrink-0 font-mono text-grey-600">{l.quantity}×</span>
                    <span className="min-w-0 flex-1 break-words">{l.name}</span>
                    <span className="shrink-0 font-mono">{formatMoney(l.unitPriceCents * l.quantity)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-baseline justify-between border-t border-hairline pt-4 text-base">
                <span>Items</span>
                <span className="font-mono">{formatMoney(cart.displaySubtotalCents)}</span>
              </div>
              <p className="mt-1 text-sm text-grey-600">Delivery fee and 13% HST are added at checkout.</p>
            </>
          )}
          <ButtonLink
            to="/checkout"
            size="lg"
            className="mt-6 w-full"
            aria-disabled={!has || undefined}
            onClick={(e) => {
              if (!has) e.preventDefault();
            }}
          >
            Go to checkout
          </ButtonLink>
        </div>
      </aside>

      {/* Phone and tablet: sticks to the bottom of the screen while the menu scrolls, then rests under it */}
      <div className="sticky bottom-0 z-10 -mx-6 border-t border-hairline bg-canvas px-6 py-3 md:-mx-12 md:px-12 lg:hidden">
        <div className="flex items-center gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span
              data-cart-target
              aria-hidden="true"
              className={
                "inline-flex h-8 min-w-8 items-center justify-center rounded-pill px-2 font-mono text-sm " +
                (has ? "bg-ink text-white" : "border border-grey-400 text-grey-600")
              }
            >
              {cart.count}
            </span>
            <span className="min-w-0 truncate text-base">
              {has ? (
                <>
                  {plural(cart.count, "item")} · <span className="font-mono">{formatMoney(cart.displaySubtotalCents)}</span>
                </>
              ) : (
                "Your cart is empty"
              )}
            </span>
          </div>
          <ButtonLink
            to="/checkout"
            aria-disabled={!has || undefined}
            onClick={(e) => {
              if (!has) e.preventDefault();
            }}
          >
            Checkout
          </ButtonLink>
        </div>
      </div>
    </>
  );
}
