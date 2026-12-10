// The cart pill in the top bar's action slot (BRIEF 6): outlined pill with the dish count in a solid badge.
// It is a link to checkout. The badge is a [data-cart-target] so added dishes travel into it.
import { Link } from "react-router";
import { IconBag } from "../../../components/icons";
import { TopBarAction } from "../../../components/TopBar";
import { useCart } from "../../../lib/cart";
import { plural } from "../../../lib/format";

export function CartPill() {
  const cart = useCart();
  return (
    <TopBarAction>
      <Link
        to="/checkout"
        aria-label={cart.count ? `Cart, ${plural(cart.count, "item")}` : "Cart, empty"}
        className={
          "inline-flex min-h-11 items-center gap-2 rounded-pill border border-ink pr-1.5 pl-4 text-base font-medium whitespace-nowrap " +
          "text-ink no-underline transition-[scale,background-color] duration-100 ease-enter hover:bg-grey-200 " +
          "active:scale-[0.97] motion-reduce:active:scale-100"
        }
      >
        <IconBag />
        <span className="hidden sm:inline">Cart</span>
        <span
          data-cart-target
          aria-hidden="true"
          className={
            "inline-flex h-8 min-w-8 items-center justify-center rounded-pill px-2 font-mono text-sm " +
            (cart.count ? "bg-ink text-white" : "border border-grey-400 text-grey-600")
          }
        >
          {cart.count}
        </span>
      </Link>
    </TopBarAction>
  );
}
