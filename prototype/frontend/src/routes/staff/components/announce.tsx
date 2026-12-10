// A polite live region that is always in the DOM (so the first message is read), plus a helper that moves focus
// to an order row after it changed place, without jumping the page.
import { useCallback, useState } from "react";

export function useAnnouncer() {
  const [message, setMessage] = useState("");
  const announce = useCallback((msg: string) => {
    // Clear first so the same sentence twice is still announced
    setMessage("");
    window.setTimeout(() => setMessage(msg), 50);
  }, []);
  const region = (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
  return { announce, region };
}

/** Focus the row (its <article tabIndex=-1>) for an order and bring it into view if needed */
export function focusOrderRow(orderId: string): boolean {
  const el = document.querySelector<HTMLElement>(`[data-flip-id="${CSS.escape(orderId)}"] [data-row-focus]`);
  if (!el) return false;
  el.focus({ preventScroll: true });
  const r = el.getBoundingClientRect();
  if (r.top < 80 || r.bottom > window.innerHeight) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  }
  return true;
}
