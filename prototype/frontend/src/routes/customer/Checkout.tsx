// Customer: checkout (FR3). Lines with quantity steppers, delivery address and note, and the server's quote
// (POST /orders/quote) for subtotal, delivery fee, 13% HST, total and the arrival range. The client never
// computes the total it shows here: every number in the summary comes from the quote.
// Place order sends cart.checkoutKey() as the Idempotency-Key: the same key is reused on every retry of this
// checkout, so a timeout followed by "Try again" can never create a second order. Changing the cart resets it.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button, ButtonLink } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { TextArea, TextField } from "../../components/Field";
import { IconAlert, IconArrowLeft } from "../../components/icons";
import { PageHeader } from "../../components/PageHeader";
import { isPhotoPath, Photo } from "../../components/Photo";
import { Skeleton } from "../../components/Skeleton";
import { useToast } from "../../components/Toast";
import { api, isApiError, type Quote } from "../../lib/api";
import { useCart } from "../../lib/cart";
import { cn } from "../../lib/cn";
import { formatMoney, formatTimeRange, plural } from "../../lib/format";
import { usePageTitle } from "../../lib/usePageTitle";
import { QuantityStepper } from "./components/QuantityStepper";

const ADDRESS_MAX = 200;
const NOTE_MAX = 500;
const ADDRESS_KEY = "hatch.lastAddress";

function addressError(v: string): string | null {
  const t = v.trim();
  if (!t) return "Enter the address we should deliver to.";
  if (t.length < 6) return "Enter the full address, with the street number and street, e.g. 123 Queen St W.";
  if (t.length > ADDRESS_MAX) return `Keep the address under ${ADDRESS_MAX} characters.`;
  return null;
}

function noteError(v: string): string | null {
  return v.trim().length > NOTE_MAX ? `Keep the note under ${NOTE_MAX} characters.` : null;
}

export function Checkout() {
  usePageTitle("Checkout");
  const cart = useCart();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [address, setAddress] = useState(() => sessionStorage.getItem(ADDRESS_KEY) ?? "");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ address?: string | null; note?: string | null }>({});
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const addressRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  // ---- Server quote, refreshed (debounced) whenever the cart changes ----
  const items = cart.toOrderItems();
  const itemsKey = JSON.stringify(items);
  const restaurantId = cart.restaurant?.id ?? null;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteFor, setQuoteFor] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteAttempt, setQuoteAttempt] = useState(0);

  useEffect(() => {
    if (!restaurantId || items.length === 0) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      api
        .quote(restaurantId, items, ctrl.signal)
        .then((q) => {
          setQuote(q);
          setQuoteFor(itemsKey);
          setQuoteError(null);
        })
        .catch((e: unknown) => {
          if (ctrl.signal.aborted) return;
          setQuoteError(isApiError(e) ? e.message : "The price check failed.");
        });
    }, 200);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
    // itemsKey stands for items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId, itemsKey, quoteAttempt]);

  const quoteCurrent = quote !== null && quoteFor === itemsKey && !quoteError;
  const lineTotal = useMemo(() => new Map((quote?.items ?? []).map((l) => [l.menu_item_id, l.line_total_cents])), [quote]);

  if (cart.count === 0 || !cart.restaurant) {
    return (
      <div className="flex flex-col gap-10">
        <PageHeader title="Your cart is empty." lead="Pick a restaurant and add a dish or two, then come back here to order." />
        <EmptyState title="Nothing to check out yet" action={<ButtonLink to="/restaurants">Browse restaurants</ButtonLink>}>
          Dishes you add from a menu show up here with the delivery fee, HST and arrival time.
        </EmptyState>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (placing) return;
    const next = { address: addressError(address), note: noteError(note) };
    setErrors(next);
    setPlaceError(null);
    if (next.address) return addressRef.current?.focus();
    if (next.note) return noteRef.current?.focus();
    if (!quoteCurrent || !cart.restaurant) return;

    const key = cart.checkoutKey();
    setPlacing(true);
    try {
      const order = await api.placeOrder(
        { restaurant_id: cart.restaurant.id, items: cart.toOrderItems(), delivery_address: address.trim(), note: note.trim() || null },
        key,
      );
      sessionStorage.setItem(ADDRESS_KEY, address.trim());
      navigate(`/orders/${order.id}`, { replace: true });
      cart.clear();
      toast("Order placed. The restaurant has it now.", { tone: "success" });
    } catch (err) {
      setPlacing(false);
      if (isApiError(err) && (err.fieldErrors.delivery_address || err.fieldErrors.note)) {
        setErrors({ address: err.fieldErrors.delivery_address ?? null, note: err.fieldErrors.note ?? null });
        if (err.fieldErrors.delivery_address) addressRef.current?.focus();
        else noteRef.current?.focus();
        return;
      }
      if (isApiError(err) && err.status === 400) {
        // Prices or availability changed: re-quote so the customer sees the real numbers before retrying
        setQuoteAttempt((n) => n + 1);
        setPlaceError(`${err.message}. Check your cart and try again.`);
        return;
      }
      const why = isApiError(err) && err.status === 0 ? err.message : "Your order didn't go through.";
      setPlaceError(`${why} Trying again is safe: you won't get a second order.`);
    }
  };

  return (
    <div className="flex flex-col gap-10">
      <Link
        to={`/restaurants/${cart.restaurant.id}`}
        className="-mb-4 -ml-3 inline-flex min-h-11 w-fit items-center gap-2 rounded-pill px-3 text-base text-ink no-underline transition-[background-color] duration-100 hover:bg-grey-200"
      >
        <IconArrowLeft />
        Back to {cart.restaurant.name}
      </Link>
      <PageHeader title="Check your order." lead={`From ${cart.restaurant.name}. There's no payment step in this prototype.`} />

      <form noValidate onSubmit={submit} className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
        <div className="flex flex-col gap-10 lg:col-span-7">
          <section aria-labelledby="items-title">
            <h2 id="items-title" className="text-xl font-medium">
              {plural(cart.count, "item")}
            </h2>
            <ul className="mt-4 border-t border-hairline">
              {cart.lines.map((l) => (
                <li key={l.menuItemId} className="flex min-h-20 flex-wrap items-center gap-x-6 gap-y-3 border-b border-hairline py-4">
                  <span className="flex min-w-0 flex-1 basis-48 items-center gap-4">
                    {isPhotoPath(l.imagePath) && (
                      // Decorative: the dish name sits right beside it
                      <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-grey-200">
                        <Photo src={l.imagePath} alt="" width={640} height={640} />
                      </span>
                    )}
                    <span className="min-w-0 text-lead font-medium break-words">{l.name}</span>
                  </span>
                  <QuantityStepper name={l.name} quantity={l.quantity} disabled={placing} onChange={(n) => cart.setQuantity(l.menuItemId, n)} />
                  <span
                    className={cn(
                      "w-24 text-right font-mono text-base transition-opacity duration-200",
                      quoteCurrent ? "opacity-100" : "opacity-50",
                    )}
                  >
                    {formatMoney(lineTotal.get(l.menuItemId) ?? l.unitPriceCents * l.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="delivery-title" className="flex flex-col gap-6">
            <h2 id="delivery-title" className="text-xl font-medium">
              Delivery
            </h2>
            <TextField
              ref={addressRef}
              label="Delivery address"
              name="delivery_address"
              autoComplete="street-address"
              required
              maxLength={ADDRESS_MAX}
              placeholder="123 Queen St W, Apt 4, Toronto"
              value={address}
              error={errors.address}
              onChange={(e) => {
                setAddress(e.target.value);
                if (errors.address) setErrors((x) => ({ ...x, address: addressError(e.target.value) }));
              }}
              disabled={placing}
            />
            <TextArea
              ref={noteRef}
              label="Note for the restaurant or courier (optional)"
              name="note"
              maxLength={NOTE_MAX}
              hint={`For example: buzzer 204, no cilantro. ${note.length}/${NOTE_MAX} characters.`}
              value={note}
              error={errors.note}
              onChange={(e) => {
                setNote(e.target.value);
                if (errors.note) setErrors((x) => ({ ...x, note: noteError(e.target.value) }));
              }}
              disabled={placing}
            />
          </section>
        </div>

        <aside aria-labelledby="summary-title" className="lg:sticky lg:top-6 lg:col-span-5">
          <div className="rounded-panel border border-hairline bg-surface p-6 md:p-8">
            <h2 id="summary-title" className="text-xl font-medium">
              Summary
            </h2>
            <Summary quote={quote} current={quoteCurrent} />
            {quoteError && (
              <div role="alert" className="mt-5 flex flex-col gap-3 text-base text-danger">
                <p className="flex items-start gap-2">
                  <IconAlert className="mt-0.5 shrink-0" />
                  <span>{quoteError}. The total can't be shown until the price check works.</span>
                </p>
                <Button variant="secondary" className="w-fit" onClick={() => setQuoteAttempt((n) => n + 1)}>
                  Check prices again
                </Button>
              </div>
            )}
            <div role="alert">
              {placeError && (
                <p className="mt-5 flex items-start gap-2 text-base text-danger">
                  <IconAlert className="mt-0.5 shrink-0" />
                  <span>{placeError}</span>
                </p>
              )}
            </div>
            <Button
              type="submit"
              size="lg"
              className="mt-6 w-full"
              busy={placing}
              busyLabel="Placing order…"
              disabled={!quoteCurrent}
            >
              {placeError ? "Try again" : quoteCurrent ? `Place order · ${formatMoney(quote.total_cents)}` : "Place order"}
            </Button>
          </div>
        </aside>
      </form>
    </div>
  );
}

function Summary({ quote, current }: { quote: Quote | null; current: boolean }) {
  if (!quote) {
    return (
      <div aria-busy="true" aria-label="Checking prices" className="mt-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-10 items-center justify-between">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-5 w-16" />
          </div>
        ))}
        <div className="mt-3 flex min-h-12 items-center justify-between border-t border-hairline pt-3">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-6 w-24" />
        </div>
        <Skeleton className="mt-5 h-5 w-3/4" />
      </div>
    );
  }
  return (
    <div aria-busy={!current || undefined} className={cn("mt-5 transition-opacity duration-200", current ? "opacity-100" : "opacity-50")}>
      <dl>
        <Row label="Subtotal" cents={quote.subtotal_cents} />
        <Row label="Delivery fee" cents={quote.delivery_fee_cents} />
        <Row label="HST (13%)" cents={quote.tax_cents} />
        <div className="mt-3 flex min-h-12 items-center justify-between border-t border-hairline pt-3 text-lead font-medium">
          <dt>Total</dt>
          <dd className="font-mono">{formatMoney(quote.total_cents)}</dd>
        </div>
      </dl>
      <p className="mt-5 text-base text-grey-700">
        Arrives about <span className="font-mono">{formatTimeRange(quote.eta_earliest, quote.eta_latest)}</span> if you order now.
      </p>
    </div>
  );
}

function Row({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex min-h-10 items-center justify-between text-base">
      <dt className="text-grey-700">{label}</dt>
      <dd className="font-mono">{formatMoney(cents)}</dd>
    </div>
  );
}
